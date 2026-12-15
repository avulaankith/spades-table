import { createReadStream, promises as fs } from "node:fs";
import { createServer } from "node:http";
import { extname, resolve, sep } from "node:path";
import { WebSocketServer } from "ws";
import { createRoomService } from "./server/roomService.js";
import { createRoomStore } from "./server/roomStore.js";

const port = Number(process.env.PORT) || 5173;
const production = process.env.NODE_ENV === "production" ||
  process.env.PORT !== undefined || process.argv.includes("--production");
const distDirectory = resolve("dist");
const roomStore = createRoomStore(process.env.ROOM_STATE_PATH || resolve(".data/rooms.json"));
const roomService = createRoomService({
  initialRooms: roomStore.load(),
  onRoomsChanged: (rooms) => roomStore.save(rooms)
});
const mimeTypes = {
  ".css": "text/css; charset=utf-8",
  ".html": "text/html; charset=utf-8",
  ".ico": "image/x-icon",
  ".js": "text/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".png": "image/png",
  ".svg": "image/svg+xml",
  ".woff": "font/woff",
  ".woff2": "font/woff2"
};

async function serveStatic(request, response) {
  if (request.method !== "GET" && request.method !== "HEAD") {
    response.writeHead(405).end("Method not allowed");
    return;
  }
  let pathname;
  try {
    pathname = decodeURIComponent(new URL(request.url, "http://localhost").pathname);
  } catch {
    response.writeHead(400).end("Invalid URL");
    return;
  }
  let filePath = resolve(distDirectory, `.${pathname}`);
  if (filePath !== distDirectory && !filePath.startsWith(`${distDirectory}${sep}`)) {
    response.writeHead(403).end("Forbidden");
    return;
  }
  try {
    const info = await fs.stat(filePath);
    if (info.isDirectory()) filePath = resolve(filePath, "index.html");
  } catch (error) {
    if (error.code !== "ENOENT") throw error;
    if (extname(filePath)) {
      response.writeHead(404).end("Not found");
      return;
    }
    filePath = resolve(distDirectory, "index.html");
  }
  response.setHeader("Content-Type", mimeTypes[extname(filePath)] ?? "application/octet-stream");
  if (request.method === "HEAD") {
    response.writeHead(200).end();
    return;
  }
  createReadStream(filePath).pipe(response);
}

const vite = production
  ? null
  : await import("vite").then(({ createServer }) =>
    createServer({ server: { middlewareMode: true }, appType: "spa" })
  );
const server = createServer((request, response) => {
  if (vite) vite.middlewares(request, response, () => response.writeHead(404).end("Not found"));
  else void serveStatic(request, response);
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

for (const signal of ["SIGINT", "SIGTERM"]) {
  process.on(signal, async () => {
    webSocketServer.close();
    await vite?.close();
    server.close(() => process.exit(0));
  });
}
