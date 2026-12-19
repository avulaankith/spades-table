import { createServer } from "node:http";
import { resolve } from "node:path";
import { serveStatic } from "./server/staticServer.js";
import { WebSocketServer } from "ws";
import { createRoomService } from "./server/roomService.js";
import { createRoomStore } from "./server/roomStore.js";

import { createCheckpointWriter } from "./server/checkpointWriter.js";

const port = Number(process.env.PORT) || 5173;
const production = process.env.NODE_ENV === "production" ||
  process.env.PORT !== undefined || process.argv.includes("--production");
const distDirectory = resolve("dist");
const roomStore = createRoomStore(process.env.ROOM_STATE_PATH || resolve(".data/rooms.json"));
const checkpointWriter = createCheckpointWriter(rooms => roomStore.saveAsync(rooms), {
  onError: error => console.error("Room checkpoint failed:", error.message)
});
const roomService = createRoomService({
  initialRooms: roomStore.load(),
  onRoomsChanged: (rooms) => checkpointWriter.save(rooms)
});

const vite = production
  ? null
  : await import("vite").then(({ createServer }) =>
    createServer({ server: { middlewareMode: true }, appType: "spa" })
  );
const server = createServer((request, response) => {
  if (vite) vite.middlewares(request, response, () => response.writeHead(404).end("Not found"));
  else void serveStatic(request, response, distDirectory).catch(() => {
    if (response.headersSent) response.destroy();
    else response.writeHead(500).end("Internal server error");
  });
});
const webSocketServer = new WebSocketServer({ noServer: true, maxPayload: 1_000_000 });

server.on("upgrade", (request, socket, head) => {
  let pathname;
  try {
    pathname = new URL(request.url, "http://localhost").pathname;
  } catch {
    socket.destroy();
    return;
  }
  if (pathname !== "/ws") {
    socket.destroy();
    return;
  }
  webSocketServer.handleUpgrade(request, socket, head, (webSocket) => {
    webSocketServer.emit("connection", webSocket, request);
  });
});

webSocketServer.on("connection", (socket) => {
  socket.isAlive = true;
  socket.on("pong", () => {
    socket.isAlive = true;
  });
  socket.on("message", (data) => {
    let message;
    try {
      message = JSON.parse(data.toString());
    } catch {
      socket.send(JSON.stringify({ type: "error", message: "Invalid room message." }));
      return;
    }
    roomService.handleMessage(socket, message);
  });
  socket.on("error", () => socket.terminate());
  socket.on("close", () => roomService.disconnect(socket));
});

const heartbeat = setInterval(() => {
  webSocketServer.clients.forEach((socket) => {
    if (socket.isAlive === false) {
      socket.terminate();
      return;
    }
    socket.isAlive = false;
    socket.ping();
  });
}, 30_000);
webSocketServer.on("close", () => clearInterval(heartbeat));

server.listen(port, "0.0.0.0", () => {
  console.log(`Spades Table listening on http://localhost:${port}`);
});

let shuttingDown = false;
for (const signal of ["SIGINT", "SIGTERM"]) {
  process.on(signal, async () => {
    if (shuttingDown) return;
    shuttingDown = true;
    clearInterval(heartbeat);
    for (const socket of webSocketServer.clients) {
      roomService.disconnect(socket);
      socket.terminate();
    }
    webSocketServer.close();
    try { await checkpointWriter.flush(); }
    catch (error) { console.error("Final room checkpoint failed:", error.message); process.exitCode = 1; }
    await vite?.close();
    server.close(() => process.exit(process.exitCode ?? 0));
    server.closeIdleConnections();
  });
}
