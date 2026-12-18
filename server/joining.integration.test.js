import assert from "node:assert/strict";
import { before, after, test } from "node:test";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import WebSocket from "ws";
import { freshGame } from "../src/gameSetup.js";

let url = process.env.SPADES_TEST_WS_URL;
let server;
let directory;
before(async () => {
  if (url) return;
  directory = await mkdtemp(join(tmpdir(), "spades-joining-"));
  const port = 18000 + process.pid % 10000;
  url = `ws://127.0.0.1:${port}/ws`;
  server = spawn(process.execPath, ["server.js", "--production"], {
    env: { ...process.env, PORT: String(port), ROOM_STATE_PATH: join(directory, "rooms.json") },
    stdio: ["ignore", "pipe", "pipe"]
  });
  let startupError = "";
  server.stderr.on("data", chunk => { startupError += chunk.toString(); });
  await new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error("Test server did not start")), 10000);
    server.stdout.on("data", chunk => {
      if (chunk.toString().includes("listening")) { clearTimeout(timer); resolve(); }
    });
    server.once("error", error => { clearTimeout(timer); reject(error); });
    server.once("exit", code => { clearTimeout(timer); reject(new Error(`Test server exited: ${code}: ${startupError}`)); });
  });
});
after(async () => {
  if (server && server.exitCode === null) {
    const exited = once(server, "exit");
    server.kill("SIGTERM");
    await exited;
  }
  if (directory) await rm(directory, { recursive: true, force: true });
});

async function client() {
  const socket = new WebSocket(url);
  const messages = [];
  const listeners = new Set();
  socket.on("message", data => {
    messages.push(JSON.parse(data.toString()));
    for (const listener of listeners) listener();
  });
  await once(socket, "open");
  return {
    socket, messages,
    send(message) { socket.send(JSON.stringify(message)); },
    wait(predicate, from = 0) {
      return new Promise((resolve, reject) => {
        const timer = setTimeout(() => { listeners.delete(check); reject(new Error("Timed out waiting for server message")); }, 15000);
        const check = () => {
          const found = messages.slice(from).find(predicate);
          if (found) { clearTimeout(timer); listeners.delete(check); resolve(found); }
        };
        listeners.add(check);
        check();
      });
    },
    async request(message, predicate = message => message.type === "roomState") {
      const from = messages.length;
      this.send(message);
      return this.wait(predicate, from);
    },
    async close() {
      if (socket.readyState === WebSocket.CLOSED) return;
      const closed = once(socket, "close");
      socket.close();
      await closed;
    }
  };
}

for (const count of [2, 3, 4, 6, 8, 10, 12, 14, 16]) {
  for (const teams of count >= 4 ? [false, true] : [false]) {
    test(`${count} players, ${teams ? "teams" : "individual"}: real WebSocket joining, start, private hands and rejoining`, { timeout: 90000 }, async () => {
      const clients = [];
      const connect = async () => { const value = await client(); clients.push(value); return value; };
      try {
        const host = await connect();
        const created = await host.request({ type: "createRoom", hostName: "QA Host", settings: {
          playerCount: count, deckCount: 1, startingCards: 3, teamNames: teams ? ["QA Red", "QA Blue"] : []
        } });
        const code = created.room.code;
        const hostToken = created.resumeToken;
        assert.equal((await host.request({ type: "randomStarter" }, m => m.type === "error")).message,
          "Wait for every player to join first.");
        const players = [host];
        for (let index = 1; index < count; index++) {
          const guest = await connect();
          const joined = await guest.request({ type: "joinRoom", code, name: `QA Player ${index}` });
          assert.equal(joined.seatIndex, index);
          assert.equal(joined.room.players.filter(Boolean).length, index + 1);
          players.push(guest);
        }
        const full = m => m.type === "roomState" && m.room.players.filter(p => p?.connected).length === count;
        await Promise.all(players.map(player => player.wait(full)));
        const overflow = await connect();
        assert.match((await overflow.request({ type: "joinRoom", code, name: "QA Overflow" }, m => m.type === "error")).message, /full/);
        if (teams) {
          assert.equal((await players[1].request({ type: "swapTeams", firstIndex: 0, secondIndex: 1 }, m => m.type === "error")).type, "error");
          const swapped = await host.request({ type: "swapTeams", firstIndex: 0, secondIndex: 1 });
          assert.equal(swapped.isHost, true);
          assert.equal(swapped.seatIndex, 1);
          assert.equal(swapped.room.players[1].name, "QA Host");
          await Promise.all(players.map(player => player.wait(m => full(m) && m.room.players[1].name === "QA Host")));
        }
        const roster = host.messages.filter(full).at(-1).room.players.map(player => player.name);
        const startFrom = host.messages.length;
        if (teams) {
          await host.request({ type: "startDraw" });
          await Promise.all(players.map(player => player.wait(m => m.type === "roomState" && m.room.status === "drawing")));
          players.forEach(player => player.send({ type: "drawCard" }));
        } else host.send({ type: "randomStarter" });
        const starter = await host.wait(m => m.type === "starterSelected", startFrom);
        const game = freshGame(roster, 1, created.room.settings.teamNames, 3, starter.starterIndex);
        host.send({ type: "sync", game });
        for (const player of players) {
          const state = await player.wait(m => m.type === "roomState" && m.game?.phase === "bidding");
          assert.equal(state.game.players.length, count);
          state.game.players.forEach((entry, index) => {
            assert.equal(entry.handCount, 3);
            assert.equal(entry.hand.length, index === state.seatIndex ? 3 : 0);
            if (teams) assert.equal(entry.teamIndex, index % 2);
          });
        }
        const guest = players.at(-1);
        const oldState = guest.messages.filter(m => m.type === "roomState" && m.game).at(-1);
        const renamed = await guest.request({ type: "renamePlayer", playerIndex: oldState.seatIndex, name: "QA Returning" });
        const beforeClose = host.messages.length;
        await guest.close();
        await host.wait(m => m.type === "roomState" && !m.room.players[oldState.seatIndex].connected, beforeClose);
        const returning = await connect();
        const resumed = await returning.request({ type: "resumeRoom", code, resumeToken: oldState.resumeToken });
        assert.equal(resumed.seatIndex, oldState.seatIndex);
        assert.equal(resumed.room.players[resumed.seatIndex].name, "QA Returning");
        assert.deepEqual(resumed.game.players[resumed.seatIndex].hand, renamed.game.players[resumed.seatIndex].hand);
        const beforeHostPause = returning.messages.length;
        host.send({ type: "pause" });
        await returning.wait(m => m.type === "roomState" && !m.room.players[teams ? 1 : 0].connected, beforeHostPause);
        await host.close();
        const returnedHost = await connect();
        const hostState = await returnedHost.request({ type: "resumeRoom", code, resumeToken: hostToken });
        assert.equal(hostState.seatIndex, teams ? 1 : 0);
        assert.equal(hostState.room.players[hostState.seatIndex].name, "QA Host");
        assert.equal(hostState.game.phase, "bidding");
        assert.equal(hostState.game.players[hostState.seatIndex].hand.length, 3);
      } finally {
        for (const connection of clients) {
          if (connection.socket.readyState === WebSocket.OPEN) connection.send({ type: "leave" });
          await connection.close();
        }
      }
    });
  }
}
