import assert from "node:assert/strict";
import test from "node:test";
import { createRoomService } from "./roomService.js";

function createSocket() {
  return {
    readyState: 1,
    messages: [],
    send(message) {
      this.messages.push(JSON.parse(message));
    }
  };
}

function createTwoPlayerRoom(service, host, guest) {
  service.handleMessage(host, {
    type: "createRoom",
    hostName: "Host",
    settings: { playerCount: 2, deckCount: 1, startingCards: 3, teamNames: [] }
  });
  const code = host.messages.at(-1).room.code;
  service.handleMessage(guest, { type: "joinRoom", code, name: "Guest" });
  return code;
}

test("rooms accept only even player counts between two and fourteen", () => {
  for (let playerCount = 0; playerCount <= 16; playerCount += 1) {
    const service = createRoomService();
    const host = createSocket();
    service.handleMessage(host, {
      type: "createRoom",
      hostName: "Host",
      settings: { playerCount, deckCount: 1, startingCards: 3, teamNames: [] }
    });
    const valid = playerCount >= 2 && playerCount <= 14 && playerCount % 2 === 0;
    assert.equal(host.messages.at(-1).type, valid ? "roomState" : "error", `Player count: ${playerCount}`);
  }
});

test("a host can create an invite before a friend joins and start with exactly two players", () => {
  const service = createRoomService();
  const host = createSocket();
  const guest = createSocket();
  service.handleMessage(host, {
    type: "createRoom",
    hostName: "Host",
    settings: { playerCount: 2, deckCount: 1, startingCards: 3, teamNames: [] }
  });
  const { room } = host.messages.at(-1);
  assert.match(room.code, /^[A-Z2-9]{6}$/);
  assert.equal(room.status, "lobby");
  assert.deepEqual(room.players, [{ name: "Host", connected: true }, null]);

  service.handleMessage(host, { type: "randomStarter" });
  assert.equal(host.messages.at(-1).type, "error");
  service.handleMessage(guest, { type: "joinRoom", code: room.code, name: "Friend" });
  assert.equal(guest.messages.at(-1).room.players.filter(Boolean).length, 2);
  service.handleMessage(host, { type: "randomStarter" });
  const starter = host.messages.at(-1);
  assert.equal(starter.type, "starterSelected");
  assert.ok([0, 1].includes(starter.starterIndex));
  assert.deepEqual(guest.messages.at(-1), starter);
});

test("online snapshots keep each player's hand private", () => {
  const service = createRoomService();
  const host = createSocket();
  const guest = createSocket();
  createTwoPlayerRoom(service, host, guest);

  service.handleMessage(host, {
    type: "sync",
    game: {
      phase: "playing",
      turn: 1,
      trickHistory: [{
        roundNumber: 1,
        setNumber: 1,
        winnerName: "Guest",
        cards: [{ playerName: "Host", card: { rank: "A", suit: "♠" } }]
      }],
      players: [
        { name: "Host", hand: [{ id: "host-secret" }] },
        { name: "Guest", hand: [{ id: "guest-secret" }] }
      ]
    }
  });

  const guestGame = guest.messages.at(-1).game;
  assert.deepEqual(guestGame.players[0].hand, []);
  assert.equal(guestGame.players[0].handCount, 1);
  assert.equal(guestGame.players[1].hand[0].id, "guest-secret");
  assert.equal(guestGame.trickHistory[0].winnerName, "Guest");
  assert.equal(guestGame.trickHistory[0].cards[0].playerName, "Host");
});

test("only the player whose turn it is can send a game action", () => {
  const service = createRoomService();
  const host = createSocket();
  const guest = createSocket();
  createTwoPlayerRoom(service, host, guest);
  service.handleMessage(host, {
    type: "sync",
    game: {
      phase: "playing",
      turn: 1,
      players: [{ name: "Host", hand: [] }, { name: "Guest", hand: [] }]
    }
  });

  service.handleMessage(guest, { type: "action", action: { type: "playCard", cardId: "card-1" } });
  assert.equal(host.messages.at(-1).type, "playerAction");
  service.handleMessage(host, { type: "action", action: { type: "playCard", cardId: "card-1" } });
  assert.equal(host.messages.at(-1).type, "error");
});

test("a host can start the shared draw-to-lead flow", () => {
  const service = createRoomService();
  const host = createSocket();
  const guest = createSocket();
  createTwoPlayerRoom(service, host, guest);

  service.handleMessage(host, { type: "startDraw" });
  service.handleMessage(host, { type: "drawCard" });
  assert.equal(host.messages.at(-1).room.status, "drawing");
  service.handleMessage(guest, { type: "drawCard" });

  const selected = host.messages.find((message) => message.type === "starterSelected");
  assert.ok(selected);
  assert.ok([0, 1].includes(selected.starterIndex));
});

test("blind nil actions require the bidder's team to trail by 200 points", () => {
  const service = createRoomService();
  const host = createSocket();
  const guest = createSocket();
  service.handleMessage(host, {
    type: "createRoom",
    hostName: "Host",
    settings: { playerCount: 2, deckCount: 1, startingCards: 3, teamNames: ["A", "B"] }
  });
  const code = host.messages.at(-1).room.code;
  service.handleMessage(guest, { type: "joinRoom", code, name: "Guest" });
  const game = {
    phase: "bidding",
    bidIndex: 1,
    roundCards: 3,
    teams: [{ score: 0 }, { score: 0 }],
    players: [{ teamIndex: 0, hand: [] }, { teamIndex: 1, hand: [] }]
  };
  service.handleMessage(host, { type: "sync", game });
  service.handleMessage(guest, {
    type: "action",
    action: { type: "bid", bid: 0, blindNil: true }
  });
  assert.equal(guest.messages.at(-1).type, "error");

  service.handleMessage(host, { type: "sync", game: { ...game, teams: [{ score: 200 }, { score: 0 }] } });
  service.handleMessage(guest, {
    type: "action",
    action: { type: "bid", bid: 0, blindNil: true }
  });
  assert.equal(host.messages.at(-1).type, "playerAction");
});

test("online team bids cannot exceed the number of cards dealt per player", () => {
  const service = createRoomService();
  const host = createSocket();
  const teammate = createSocket();
  const opponent = createSocket();
  const bidder = createSocket();
  service.handleMessage(host, {
    type: "createRoom",
    hostName: "Host",
    settings: { playerCount: 4, deckCount: 1, startingCards: 3, teamNames: ["A", "B"] }
  });
  const code = host.messages.at(-1).room.code;
  service.handleMessage(teammate, { type: "joinRoom", code, name: "Teammate" });
  service.handleMessage(opponent, { type: "joinRoom", code, name: "Opponent" });
  service.handleMessage(bidder, { type: "joinRoom", code, name: "Bidder" });
  service.handleMessage(host, {
    type: "sync",
    game: {
      phase: "bidding",
      bidIndex: 3,
      roundCards: 3,
      teams: [{ score: 0 }, { score: 0 }],
      players: [
        { teamIndex: 0, bid: 2, hand: [] },
        { teamIndex: 1, bid: 1, hand: [] },
        { teamIndex: 0, bid: 0, hand: [] },
        { teamIndex: 1, bid: null, hand: [] }
      ]
    }
  });

  service.handleMessage(bidder, { type: "action", action: { type: "bid", bid: 3 } });
  assert.equal(bidder.messages.at(-1).type, "error");
  service.handleMessage(bidder, { type: "action", action: { type: "bid", bid: 2 } });
  assert.equal(host.messages.at(-1).type, "playerAction");
});
