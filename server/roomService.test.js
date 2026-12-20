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

test("rooms accept two, three, four and larger even player counts up to sixteen", () => {
  for (let playerCount = 0; playerCount <= 16; playerCount += 1) {
    const service = createRoomService();
    const host = createSocket();
    service.handleMessage(host, {
      type: "createRoom",
      hostName: "Host",
      settings: { playerCount, deckCount: 1, startingCards: 3, teamNames: [] }
    });
    const valid = [2, 3, 4, 6, 8, 10, 12, 14, 16].includes(playerCount);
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
  assert.deepEqual(room.players, [{ name: "Host", connected: true, computer: false, expiresAt: null }, null]);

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

test("the server accepts zero normal and blind bids and rejects invalid bids", () => {
  const service = createRoomService();
  const host = createSocket();
  const guest = createSocket();
  createTwoPlayerRoom(service, host, guest);
  service.handleMessage(host, {
    type: "sync",
    game: {
      phase: "bidding", bidIndex: 1, roundCards: 3, teams: [],
      players: [{ teamIndex: 0, hand: [] }, { teamIndex: 1, hand: [] }]
    }
  });
  service.handleMessage(guest, { type: "action", action: { type: "bid", bid: 0, blindBid: false } });
  assert.deepEqual(host.messages.at(-1), {
    type: "playerAction", playerIndex: 1, action: { type: "bid", bid: 0, blindBid: false }
  });
  service.handleMessage(guest, { type: "action", action: { type: "bid", bid: 0, blindBid: true } });
  assert.deepEqual(host.messages.at(-1), {
    type: "playerAction", playerIndex: 1, action: { type: "bid", bid: 0, blindBid: true }
  });
  for (const bid of [-1, 1.5, 4, "0"]) {
    service.handleMessage(guest, { type: "action", action: { type: "bid", bid } });
    assert.equal(guest.messages.at(-1).type, "error");
  }
  service.handleMessage(guest, { type: "action", action: { type: "bid", bid: 2, blindBid: "yes" } });
  assert.equal(guest.messages.at(-1).type, "error");
  service.handleMessage(guest, { type: "action", action: { type: "bid", bid: 2, blindBid: true } });
  assert.equal(host.messages.at(-1).type, "playerAction");
  assert.equal(host.messages.at(-1).action.blindBid, true);
});

test("the server enforces the room's configured blind-bid round range", () => {
  const service = createRoomService();
  const host = createSocket();
  const guest = createSocket();
  service.handleMessage(host, {
    type: "createRoom", hostName: "Host",
    settings: {
      playerCount: 2, deckCount: 1, startingCards: 3, teamNames: [],
      blindBidFromCards: 4, blindBidThroughCards: 5
    }
  });
  const code = host.messages.at(-1).room.code;
  service.handleMessage(guest, { type: "joinRoom", code, name: "Guest" });
  service.handleMessage(host, {
    type: "sync",
    game: {
      phase: "bidding", bidIndex: 1, roundCards: 3, teams: [],
      players: [{ teamIndex: 0, hand: [] }, { teamIndex: 1, hand: [] }]
    }
  });

  service.handleMessage(guest, { type: "action", action: { type: "bid", bid: 1, blindBid: true } });
  assert.equal(guest.messages.at(-1).type, "error");
  service.handleMessage(guest, { type: "action", action: { type: "bid", bid: 1 } });
  assert.equal(host.messages.at(-1).type, "playerAction");
});

test("small team games forward each player contribution even when the team already has bids", () => {
  const service = createRoomService();
  const host = createSocket();
  const guest = createSocket();
  service.handleMessage(host, {
    type: "createRoom", hostName: "Host",
    settings: { playerCount: 4, deckCount: 1, startingCards: 3, teamNames: ["A", "B"] }
  });
  const code = host.messages.at(-1).room.code;
  service.handleMessage(guest, { type: "joinRoom", code, name: "Guest" });
  service.handleMessage(host, {
    type: "sync",
    game: {
      phase: "bidding", bidIndex: 1, roundCards: 3, teams: [{ score: 0, bid: 2 }, { score: 0, bid: 1 }],
      players: [{ teamIndex: 0, bid: null, hand: [] }, { teamIndex: 1, bid: null, hand: [] },
        { teamIndex: 0, bid: null, hand: [] }, { teamIndex: 1, bid: null, hand: [] }]
    }
  });

  service.handleMessage(guest, { type: "action", action: { type: "bid", bid: 2, blindBid: true } });
  assert.equal(guest.messages.at(-1).message, "Your team has already placed a bid and cannot bid blind.");
  service.handleMessage(guest, { type: "action", action: { type: "bid", bid: 0 } });
  assert.equal(host.messages.at(-1).type, "playerAction");
  assert.equal(host.messages.at(-1).action.bid, 0);
  service.handleMessage(guest, { type: "action", action: { type: "bid", bid: 3 } });
  assert.equal(host.messages.at(-1).type, "playerAction");
  assert.equal(host.messages.at(-1).action.bid, 3);
});

test("small team games accept a blind team bid before any teammate bids", () => {
  const service = createRoomService();
  const host = createSocket();
  const guest = createSocket();
  service.handleMessage(host, {
    type: "createRoom", hostName: "Host",
    settings: { playerCount: 4, deckCount: 1, startingCards: 3, teamNames: ["A", "B"] }
  });
  const code = host.messages.at(-1).room.code;
  service.handleMessage(guest, { type: "joinRoom", code, name: "Guest" });
  service.handleMessage(host, {
    type: "sync",
    game: {
      phase: "bidding", bidIndex: 1, roundCards: 3, teams: [{ bid: null }, { bid: null }],
      players: [{ teamIndex: 0, bid: null, hand: [] }, { teamIndex: 1, bid: null, hand: [] },
        { teamIndex: 0, bid: null, hand: [] }, { teamIndex: 1, bid: null, hand: [] }]
    }
  });
  service.handleMessage(guest, { type: "action", action: { type: "bid", bid: 2, blindBid: true } });
  assert.deepEqual(host.messages.at(-1), {
    type: "playerAction", playerIndex: 1, action: { type: "bid", bid: 2, blindBid: true }
  });
});

test("spectators can join started games and receive no private hands or game actions", () => {
  const service = createRoomService();
  const host = createSocket();
  const guest = createSocket();
  const spectator = createSocket();
  createTwoPlayerRoom(service, host, guest);
  const code = host.messages.at(-1).room.code;
  service.handleMessage(host, {
    type: "sync",
    game: {
      phase: "playing", turn: 1,
      players: [
        { name: "Host", hand: [{ id: "host-secret" }] },
        { name: "Guest", hand: [{ id: "guest-secret" }] }
      ]
    }
  });

  service.handleMessage(spectator, { type: "joinRoom", code, name: "Watcher", spectator: true });
  const state = spectator.messages.at(-1);
  assert.equal(state.type, "roomState");
  assert.equal(state.spectator, true);
  assert.equal(state.seatIndex, null);
  assert.equal(state.game.players[0].handCount, 1);
  assert.deepEqual(state.game.players.map(player => player.hand), [[], []]);
  assert.equal(state.room.players.length, 2);
  assert.deepEqual(state.room.spectators, [{ name: "Watcher", connected: true }]);

  service.handleMessage(spectator, { type: "action", action: { type: "playCard", cardId: "host-secret" } });
  assert.equal(spectator.messages.at(-1).type, "error");
  service.disconnect(spectator);
  assert.deepEqual(host.messages.at(-1).room.spectators, []);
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
      teams: [{ score: 0, bid: 2 }, { score: 0, bid: null }],
      players: [
        { teamIndex: 0, bid: null, hand: [] },
        { teamIndex: 1, bid: null, hand: [] },
        { teamIndex: 0, bid: null, hand: [] },
        { teamIndex: 1, bid: null, hand: [] }
      ]
    }
  });

  service.handleMessage(bidder, { type: "action", action: { type: "bid", bid: 4 } });
  assert.equal(bidder.messages.at(-1).type, "error");
  service.handleMessage(bidder, { type: "action", action: { type: "bid", bid: 3 } });
  assert.equal(host.messages.at(-1).type, "playerAction");
});

test("host can resume the same room after disconnecting to share an invite", () => {
  const service = createRoomService();
  const host = createSocket();
  service.handleMessage(host, {
    type: "createRoom", hostName: "Host",
    settings: { playerCount: 2, deckCount: 1, startingCards: 3, teamNames: [] }
  });
  const original = host.messages.at(-1);
  service.disconnect(host);
  const guest = createSocket();
  service.handleMessage(guest, { type: "joinRoom", code: original.room.code, name: "Friend" });
  assert.equal(guest.messages.at(-1).room.players[0].connected, false);
  assert.notEqual(guest.messages.at(-1).resumeToken, original.resumeToken);
  const resumed = createSocket();
  service.handleMessage(resumed, { type: "resumeRoom", code: original.room.code, resumeToken: original.resumeToken });
  assert.equal(resumed.messages.at(-1).isHost, true);
  assert.equal(resumed.messages.at(-1).room.code, original.room.code);
  assert.equal(guest.messages.at(-1).room.players[0].connected, true);
  service.handleMessage(resumed, { type: "randomStarter" });
  assert.equal(resumed.messages.at(-1).type, "starterSelected");
  service.handleMessage(resumed, { type: "leave" });
});

test("resuming replaces a stale socket without allowing its close event to delete the room", () => {
  const service = createRoomService();
  const host = createSocket();
  const guest = createSocket();
  const code = createTwoPlayerRoom(service, host, guest);
  const resumeToken = host.messages.at(-1).resumeToken;
  const replacement = createSocket();
  service.handleMessage(replacement, { type: "resumeRoom", code, resumeToken });
  assert.equal(host.messages.at(-1).type, "sessionReplaced");
  service.disconnect(host);
  service.handleMessage(replacement, { type: "randomStarter" });
  assert.equal(guest.messages.at(-1).type, "starterSelected");
  service.handleMessage(host, { type: "randomStarter" });
  assert.equal(host.messages.at(-1).type, "error");
  service.handleMessage(replacement, { type: "leave" });
});

test("guest resumes their reserved seat and private hand; invalid tokens cannot take seats", () => {
  const service = createRoomService();
  const host = createSocket();
  const guest = createSocket();
  const code = createTwoPlayerRoom(service, host, guest);
  const resumeToken = guest.messages.at(-1).resumeToken;
  service.handleMessage(host, { type: "sync", game: {
    phase: "playing", turn: 1,
    players: [{ hand: [{ id: "host-card" }] }, { hand: [{ id: "guest-card" }] }]
  } });
  service.disconnect(guest);
  const stranger = createSocket();
  service.handleMessage(stranger, { type: "resumeRoom", code, resumeToken: "invalid" });
  assert.equal(stranger.messages.at(-1).type, "roomClosed");
  service.handleMessage(stranger, { type: "joinRoom", code, name: "Stranger" });
  assert.equal(stranger.messages.at(-1).type, "error");
  const resumed = createSocket();
  service.handleMessage(resumed, { type: "resumeRoom", code, resumeToken });
  const snapshot = resumed.messages.at(-1);
  assert.equal(snapshot.seatIndex, 1);
  assert.deepEqual(snapshot.game.players[0].hand, []);
  assert.equal(snapshot.game.players[1].hand[0].id, "guest-card");
  service.handleMessage(resumed, { type: "action", action: { type: "playCard", cardId: "guest-card" } });
  assert.equal(host.messages.at(-1).type, "playerAction");
  service.handleMessage(host, { type: "leave" });
});

test("a returning former host rejoins while the promoted host starts the game", () => {
  const service = createRoomService();
  const host = createSocket();
  const guest = createSocket();
  const code = createTwoPlayerRoom(service, host, guest);
  const resumeToken = host.messages.at(-1).resumeToken;
  service.handleMessage(host, { type: "startDraw" });
  service.handleMessage(host, { type: "drawCard" });
  service.disconnect(host);
  service.handleMessage(guest, { type: "drawCard" });
  const resumed = createSocket();
  service.handleMessage(resumed, { type: "resumeRoom", code, resumeToken });
  assert.equal(resumed.messages.at(-1).type, "roomState");
  assert.equal(resumed.messages.at(-1).isHost, false);
  assert.ok(guest.messages.some((message) => message.type === "starterSelected"));
  service.handleMessage(resumed, { type: "leave" });
});

test("default sessions allow reconnecting for two hours and expire at the deadline", (t) => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const service = createRoomService();
  const host = createSocket();
  const guest = createSocket();
  const code = createTwoPlayerRoom(service, host, guest);
  const resumeToken = host.messages.at(-1).resumeToken;
  service.disconnect(host);
  t.mock.timers.tick(2 * 60 * 60_000 - 1);
  assert.equal(guest.messages.at(-1).type, "roomState");
  const resumed = createSocket();
  service.handleMessage(resumed, { type: "resumeRoom", code, resumeToken });
  assert.equal(resumed.messages.at(-1).seatIndex, 0);
  service.disconnect(resumed);
  t.mock.timers.tick(2 * 60 * 60_000);
  assert.equal(guest.messages.at(-1).type, "roomState");
  assert.equal(guest.messages.at(-1).room.players[0], null);
  const expired = createSocket();
  service.handleMessage(expired, { type: "resumeRoom", code, resumeToken });
  assert.equal(expired.messages.at(-1).type, "roomClosed");
});

test("expired or departing hosts release their lobby seat without closing the room", async () => {
  const service = createRoomService({ reconnectGraceMs: 10 });
  const host = createSocket();
  const guest = createSocket();
  const code = createTwoPlayerRoom(service, host, guest);
  const resumeToken = host.messages.at(-1).resumeToken;
  service.disconnect(host);
  assert.equal(guest.messages.at(-1).type, "roomState");
  await new Promise((resolve) => setTimeout(resolve, 30));
  assert.equal(guest.messages.at(-1).type, "roomState");
  assert.equal(guest.messages.at(-1).room.players[0], null);
  const resumed = createSocket();
  service.handleMessage(resumed, { type: "resumeRoom", code, resumeToken });
  assert.equal(resumed.messages.at(-1).type, "roomClosed");
  const anotherHost = createSocket();
  const anotherGuest = createSocket();
  createTwoPlayerRoom(service, anotherHost, anotherGuest);
  service.handleMessage(anotherHost, { type: "leave" });
  assert.equal(anotherGuest.messages.at(-1).isHost, true);
  assert.equal(anotherGuest.messages.at(-1).room.players[0], null);
});

test("only the authenticated host receives a complete game when restoring a reloaded tab", () => {
  const service = createRoomService();
  const host = createSocket();
  const guest = createSocket();
  const code = createTwoPlayerRoom(service, host, guest);
  const hostToken = host.messages.at(-1).resumeToken;
  const guestToken = guest.messages.at(-1).resumeToken;
  const game = { phase: "playing", turn: 1, players: [{ hand: [{ id: "host-secret" }] }, { hand: [{ id: "guest-secret" }] }] };
  service.handleMessage(host, { type: "sync", game });
  assert.equal(host.messages.at(-1).hostGame, undefined);
  service.disconnect(host);
  const restoredHost = createSocket();
  service.handleMessage(restoredHost, { type: "resumeRoom", code, resumeToken: hostToken });
  assert.equal(restoredHost.messages.at(-1).hostGame, undefined);
  assert.equal(restoredHost.messages.at(-1).isHost, false);
  assert.ok(guest.messages.some((message) => message.isHost && message.hostGame));
  assert.deepEqual(guest.messages.at(-1).game.players[0].hand, []);
  const restoredGuest = createSocket();
  service.handleMessage(restoredGuest, { type: "resumeRoom", code, resumeToken: guestToken });
  assert.deepEqual(restoredGuest.messages.at(-1).hostGame, game);
  assert.deepEqual(restoredGuest.messages.at(-1).game.players[0].hand, []);
  service.handleMessage(restoredHost, { type: "leave" });
});

test("repeated resumes cancel old expiry timers and stale sockets cannot close the room", async () => {
  const service = createRoomService({ reconnectGraceMs: 15 });
  let host = createSocket();
  const guest = createSocket();
  const code = createTwoPlayerRoom(service, host, guest);
  const resumeToken = host.messages.at(-1).resumeToken;
  for (let attempt = 0; attempt < 3; attempt += 1) {
    const previous = host;
    service.disconnect(previous);
    host = createSocket();
    service.handleMessage(host, { type: "resumeRoom", code, resumeToken });
    service.handleMessage(previous, { type: "leave" });
  }
  await new Promise(resolve => setTimeout(resolve, 35));
  service.handleMessage(guest, { type: "randomStarter" });
  assert.equal(guest.messages.at(-1).type, "starterSelected");
  assert.ok(!guest.messages.some(message => message.type === "roomClosed"));
  service.handleMessage(host, { type: "leave" });
});

test("an expired lobby guest frees only their seat; their old token cannot take a replacement's seat", async () => {
  const service = createRoomService({ reconnectGraceMs: 10 });
  const host = createSocket();
  const guest = createSocket();
  const code = createTwoPlayerRoom(service, host, guest);
  const resumeToken = guest.messages.at(-1).resumeToken;
  service.disconnect(guest);
  service.handleMessage(host, { type: "randomStarter" });
  assert.equal(host.messages.at(-1).type, "error");
  await new Promise(resolve => setTimeout(resolve, 30));
  assert.equal(host.messages.at(-1).room.players[1], null);
  const replacement = createSocket();
  service.handleMessage(replacement, { type: "joinRoom", code, name: "New guest" });
  service.handleMessage(guest, { type: "resumeRoom", code, resumeToken });
  assert.equal(guest.messages.at(-1).type, "roomClosed");
  service.handleMessage(host, { type: "randomStarter" });
  assert.equal(replacement.messages.at(-1).type, "starterSelected");
  service.handleMessage(host, { type: "leave" });
});

test("a departing host transfers the full game and becomes a computer without ending play", () => {
  const service = createRoomService();
  const host = createSocket();
  const guest = createSocket();
  const code = createTwoPlayerRoom(service, host, guest);
  const token = host.messages.at(-1).resumeToken;
  const game = { phase: "playing", turn: 0, scoreHistory: [{ roundNumber: 1 }], players: [
    { hand: [{ id: "a" }] }, { hand: [{ id: "b" }] }
  ] };
  service.handleMessage(host, { type: "sync", game });
  service.handleMessage(host, { type: "leave" });
  const promoted = guest.messages.at(-1);
  assert.deepEqual(guest.messages.find((message) => message.isHost)?.hostGame, game);
  assert.equal(promoted.isHost, true);
  assert.deepEqual(promoted.hostGame, game);
  assert.equal(promoted.room.players[0].computer, true);
  assert.ok(!guest.messages.some((message) => message.type === "roomClosed"));
  service.handleMessage(host, { type: "sync", game });
  assert.equal(host.messages.at(-1).type, "error");
  const returned = createSocket();
  service.handleMessage(returned, { type: "resumeRoom", code, resumeToken: token });
  assert.equal(returned.messages.at(-1).type, "roomClosed");
  service.handleMessage(guest, { type: "sync", game: { ...game, turn: 1 } });
  assert.equal(guest.messages.at(-1).game.turn, 1);
  service.handleMessage(guest, { type: "leave" });
  service.handleMessage(createSocket(), { type: "joinRoom", code, name: "Late" });
});

test("a guest leaving mid-game becomes a computer and does not disconnect the host", () => {
  const service = createRoomService();
  const host = createSocket();
  const guest = createSocket();
  createTwoPlayerRoom(service, host, guest);
  service.handleMessage(host, { type: "sync", game: { phase: "bidding", players: [{ hand: [] }, { hand: [] }] } });
  service.handleMessage(guest, { type: "leave" });
  assert.equal(host.messages.at(-1).isHost, true);
  assert.equal(host.messages.at(-1).room.players[1].computer, true);
  service.handleMessage(host, { type: "leave" });
});

test("extending a session replaces the old disconnect deadline", (t) => {
  t.mock.timers.enable({ apis: ["setTimeout", "Date"] });
  const service = createRoomService();
  const host = createSocket();
  const guest = createSocket();
  const code = createTwoPlayerRoom(service, host, guest);
  const token = guest.messages.at(-1).resumeToken;
  service.disconnect(guest);
  t.mock.timers.tick(60 * 60_000);
  service.handleMessage(host, { type: "extendSession", hours: 4 });
  const extended = host.messages.at(-1).room;
  assert.equal(extended.reconnectGraceMs, 4 * 60 * 60_000);
  assert.equal(extended.players[1].expiresAt, Date.now() + 4 * 60 * 60_000);
  t.mock.timers.tick(3 * 60 * 60_000);
  const resumed = createSocket();
  service.handleMessage(resumed, { type: "resumeRoom", code, resumeToken: token });
  assert.equal(resumed.messages.at(-1).seatIndex, 1);
  service.handleMessage(host, { type: "extendSession", hours: 99 });
  assert.equal(host.messages.at(-1).type, "error");
  service.handleMessage(host, { type: "leave" });
  service.handleMessage(resumed, { type: "leave" });
});

test("a saved room restores game history and tokens after a service restart", () => {
  let checkpoint;
  const service = createRoomService({ onRoomsChanged: (rooms) => { checkpoint = structuredClone(rooms); } });
  const host = createSocket();
  const guest = createSocket();
  const code = createTwoPlayerRoom(service, host, guest);
  const hostToken = host.messages.at(-1).resumeToken;
  const guestToken = guest.messages.at(-1).resumeToken;
  const game = { phase: "playing", scoreHistory: [{ roundNumber: 1 }], players: [{ hand: [{ id: "a" }] }, { hand: [{ id: "b" }] }] };
  service.handleMessage(host, { type: "sync", game });
  const restored = createRoomService({ initialRooms: checkpoint });
  const newHost = createSocket();
  restored.handleMessage(newHost, { type: "resumeRoom", code, resumeToken: guestToken });
  assert.equal(newHost.messages.at(-1).isHost, true);
  assert.deepEqual(newHost.messages.at(-1).hostGame, game);
  const formerHost = createSocket();
  restored.handleMessage(formerHost, { type: "resumeRoom", code, resumeToken: hostToken });
  assert.equal(formerHost.messages.at(-1).isHost, false);
  assert.equal(formerHost.messages.at(-1).hostGame, undefined);
  assert.deepEqual(formerHost.messages.at(-1).game.players[1].hand, []);
  restored.handleMessage(newHost, { type: "leave" });
  restored.handleMessage(formerHost, { type: "leave" });
});

test("online rename permissions preserve scores, names survive stale host sync, and resumes use the new name", () => {
  const service = createRoomService();
  const host = createSocket();
  const guest = createSocket();
  const code = createTwoPlayerRoom(service, host, guest);
  const guestToken = guest.messages.at(-1).resumeToken;
  const game = { phase: "playing", teams: [], players: [{ name: "Host", score: 20, bags: 1, hand: [] }, { name: "Guest", score: -10, bags: 2, hand: [] }] };
  service.handleMessage(host, { type: "sync", game });
  service.handleMessage(guest, { type: "renamePlayer", playerIndex: 0, name: "Unauthorized" });
  assert.equal(guest.messages.at(-1).type, "error");
  service.handleMessage(guest, { type: "renamePlayer", playerIndex: 1, name: "Jordan" });
  assert.equal(guest.messages.at(-1).game.players[1].name, "Jordan");
  assert.ok(host.messages.some(message => message.type === "playerRenamed" && message.name === "Jordan"));
  service.handleMessage(host, { type: "sync", game });
  assert.equal(guest.messages.at(-1).game.players[1].name, "Jordan");
  assert.equal(guest.messages.at(-1).game.players[1].score, -10);
  service.handleMessage(host, { type: "renamePlayer", playerIndex: 1, name: "Alex" });
  assert.equal(guest.messages.at(-1).room.players[1].name, "Alex");
  const resumed = createSocket();
  service.handleMessage(resumed, { type: "resumeRoom", code, resumeToken: guestToken });
  assert.equal(resumed.messages.at(-1).game.players[1].name, "Alex");
  service.handleMessage(host, { type: "leave" });
  service.handleMessage(resumed, { type: "leave" });
});

test("pausing preserves a renamed seat and credentials for same-tab rejoining", () => {
  const service = createRoomService();
  const host = createSocket();
  const guest = createSocket();
  const code = createTwoPlayerRoom(service, host, guest);
  service.handleMessage(guest, { type: "renamePlayer", playerIndex: 1, name: "Returning player" });
  const resumeToken = guest.messages.at(-1).resumeToken;
  service.handleMessage(guest, { type: "pause" });
  const reserved = host.messages.at(-1).room.players[1];
  assert.equal(reserved.name, "Returning player");
  assert.equal(reserved.connected, false);
  assert.ok(reserved.expiresAt > Date.now());
  const resumed = createSocket();
  service.handleMessage(resumed, { type: "resumeRoom", code, resumeToken });
  assert.equal(resumed.messages.at(-1).seatIndex, 1);
  assert.equal(resumed.messages.at(-1).room.players[1].name, "Returning player");
  assert.equal(resumed.messages.at(-1).resumeToken, resumeToken);
});

test("a paused host rejoins its named seat after host transfer and a rematch", () => {
  const service = createRoomService();
  const host = createSocket();
  const guest = createSocket();
  const code = createTwoPlayerRoom(service, host, guest);
  const token = host.messages.at(-1).resumeToken;
  const game = { phase: "gameEnd", teams: [], players: [
    { name: "Host", hand: [], score: 40 }, { name: "Guest", hand: [], score: 10 }
  ] };
  service.handleMessage(host, { type: "sync", game });
  service.handleMessage(host, { type: "pause" });
  assert.equal(guest.messages.at(-1).isHost, true);
  assert.deepEqual(guest.messages.at(-1).hostGame, game);
  const rematch = { ...game, phase: "bidding", players: game.players.map((player, index) => ({
    ...player, score: 0, bid: null, hand: [{ id: `private-${index}` }]
  })) };
  service.handleMessage(guest, { type: "sync", game: rematch });
  const resumed = createSocket();
  service.handleMessage(resumed, { type: "resumeRoom", code, resumeToken: token });
  const state = resumed.messages.at(-1);
  assert.equal(state.seatIndex, 0);
  assert.equal(state.isHost, false);
  assert.equal(state.room.players[0].name, "Host");
  assert.equal(state.game.phase, "bidding");
  assert.equal(state.game.players[0].score, 0);
  assert.deepEqual(state.game.players[0].hand, [{ id: "private-0" }]);
  assert.deepEqual(state.game.players[1].hand, []);
  assert.equal(state.hostGame, undefined);
});

function createTeamLobby(service) {
  const sockets = Array.from({ length: 4 }, createSocket);
  service.handleMessage(sockets[0], { type: "createRoom", hostName: "Host",
    settings: { playerCount: 4, deckCount: 1, startingCards: 3, teamNames: ["Red", "Blue"] } });
  const code = sockets[0].messages.at(-1).room.code;
  for (let index = 1; index < 4; index++) {
    service.handleMessage(sockets[index], { type: "joinRoom", code, name: `Player ${index}` });
  }
  return { sockets, code };
}

test("host chooses teammates while identity, host control and reconnects follow the new seats", () => {
  let saved;
  const service = createRoomService({ onRoomsChanged: rooms => { saved = rooms; } });
  const { sockets, code } = createTeamLobby(service);
  const tokens = sockets.map(socket => socket.messages.at(-1).resumeToken);
  service.handleMessage(sockets[0], { type: "swapTeams", firstIndex: 0, secondIndex: 1 });
  assert.deepEqual(sockets[0].messages.at(-1).room.players.map(player => player.name),
    ["Player 1", "Host", "Player 2", "Player 3"]);
  assert.equal(sockets[0].messages.at(-1).isHost, true);
  assert.equal(sockets[0].messages.at(-1).seatIndex, 1);
  assert.equal(sockets[1].messages.at(-1).isHost, false);
  assert.equal(sockets[1].messages.at(-1).seatIndex, 0);
  sockets.forEach((socket, index) => assert.equal(socket.messages.at(-1).resumeToken, tokens[index]));
  assert.equal(saved[0].hostIndex, 1);
  assert.equal(saved[0].seats[1].resumeToken, tokens[0]);
  service.handleMessage(sockets[0], { type: "swapTeams", firstIndex: 2, secondIndex: 3 });
  assert.equal(sockets[2].messages.at(-1).seatIndex, 3);
  service.disconnect(sockets[2]);
  const resumed = createSocket();
  service.handleMessage(resumed, { type: "resumeRoom", code, resumeToken: tokens[2] });
  assert.equal(resumed.messages.at(-1).seatIndex, 3);
  assert.equal(resumed.messages.at(-1).room.players[3].name, "Player 2");
  service.handleMessage(sockets[0], { type: "startDraw" });
  assert.equal(sockets[0].messages.at(-1).room.status, "drawing");
  service.handleMessage(sockets[0], { type: "drawCard" });
  assert.ok(sockets[0].messages.at(-1).room.draws[1]);
  assert.equal(sockets[0].messages.at(-1).room.draws[0], null);
});

test("team selection rejects guests, invalid seats, disconnected players, and changes after starting", () => {
  const service = createRoomService();
  const { sockets, code } = createTeamLobby(service);
  const original = sockets[0].messages.at(-1).room.players.map(player => player.name);
  service.handleMessage(sockets[1], { type: "swapTeams", firstIndex: 0, secondIndex: 1 });
  assert.equal(sockets[1].messages.at(-1).type, "error");
  for (const [firstIndex, secondIndex] of [[0, 0], [0, 2], [-1, 0], [0, 5], [0, 1.5], ["0", 1]]) {
    service.handleMessage(sockets[0], { type: "swapTeams", firstIndex, secondIndex });
    assert.equal(sockets[0].messages.at(-1).type, "error");
  }
  const token = sockets[1].messages.find(message => message.resumeToken)?.resumeToken;
  service.disconnect(sockets[1]);
  service.handleMessage(sockets[0], { type: "swapTeams", firstIndex: 0, secondIndex: 1 });
  assert.equal(sockets[0].messages.at(-1).type, "error");
  const resumed = createSocket();
  service.handleMessage(resumed, { type: "resumeRoom", code, resumeToken: token });
  assert.deepEqual(resumed.messages.at(-1).room.players.map(player => player.name), original);
  service.handleMessage(sockets[0], { type: "randomStarter" });
  service.handleMessage(sockets[0], { type: "swapTeams", firstIndex: 0, secondIndex: 1 });
  assert.equal(sockets[0].messages.at(-1).type, "error");
});

test("individual rooms do not allow team swaps", () => {
  const service = createRoomService();
  const host = createSocket();
  createTwoPlayerRoom(service, host, createSocket());
  service.handleMessage(host, { type: "swapTeams", firstIndex: 0, secondIndex: 1 });
  assert.equal(host.messages.at(-1).type, "error");
});

test("the host can reopen a finished team room, reshuffle teams, and start a rematch", () => {
  const service = createRoomService();
  const host = createSocket();
  const guests = [createSocket(), createSocket(), createSocket()];
  service.handleMessage(host, {
    type: "createRoom", hostName: "Host",
    settings: { playerCount: 4, deckCount: 1, startingCards: 3, teamNames: ["Red", "Blue"] }
  });
  const code = host.messages.at(-1).room.code;
  guests.forEach((guest, index) => service.handleMessage(guest, { type: "joinRoom", code, name: `Guest ${index + 1}` }));
  service.handleMessage(host, { type: "sync", game: {
    phase: "gameEnd",
    players: ["Host", "Guest 1", "Guest 2", "Guest 3"].map(name => ({ name, hand: [] }))
  } });
  service.handleMessage(guests[0], { type: "rematch" });
  assert.equal(guests[0].messages.at(-1).type, "error");

  service.handleMessage(host, { type: "rematch" });
  const lobby = host.messages.at(-1);
  assert.equal(lobby.type, "roomState");
  assert.equal(lobby.room.status, "lobby");
  assert.equal(lobby.room.rematch, true);
  assert.equal(lobby.game, null);
  assert.equal(lobby.room.code, code);
  assert.equal(lobby.room.reconnectGraceMs, 3 * 60 * 60_000);
  assert.equal(lobby.room.lastRematchExtensionMs, 60 * 60_000);

  service.handleMessage(host, { type: "swapTeams", firstIndex: 0, secondIndex: 1 });
  const swapped = host.messages.at(-1);
  assert.equal(swapped.isHost, true);
  assert.equal(swapped.seatIndex, 1);
  assert.deepEqual(swapped.room.players.slice(0, 2).map(player => player.name), ["Guest 1", "Host"]);
  service.handleMessage(host, { type: "randomStarter" });
  assert.equal(host.messages.at(-1).type, "starterSelected");
});

test("a rematch adds an hour to an absent player's reservation and respects the session maximum", () => {
  const service = createRoomService();
  const host = createSocket();
  const guest = createSocket();
  const code = createTwoPlayerRoom(service, host, guest);
  const resumeToken = guest.messages.at(-1).resumeToken;
  service.handleMessage(host, { type: "sync", game: {
    phase: "gameEnd",
    players: [{ name: "Host", hand: [] }, { name: "Guest", hand: [] }]
  } });
  service.disconnect(guest);
  const originalExpiry = host.messages.at(-1).room.players[1].expiresAt;

  service.handleMessage(host, { type: "rematch" });
  const rematchState = host.messages.at(-1);
  assert.equal(rematchState.room.reconnectGraceMs, 3 * 60 * 60_000);
  assert.equal(rematchState.room.players[1].expiresAt, originalExpiry + 60 * 60_000);
  assert.equal(rematchState.room.players[1].name, "Guest");
  service.handleMessage(host, { type: "extendSession", hours: 3 });
  assert.equal(host.messages.at(-1).room.reconnectGraceMs, 3 * 60 * 60_000);
  service.handleMessage(host, { type: "extendSession", hours: 2 });
  assert.equal(host.messages.at(-1).type, "error");

  const resumedGuest = createSocket();
  service.handleMessage(resumedGuest, { type: "resumeRoom", code, resumeToken });
  assert.equal(resumedGuest.messages.at(-1).room.status, "lobby");
  assert.equal(resumedGuest.messages.at(-1).seatIndex, 1);

  const cappedService = createRoomService({ reconnectGraceMs: 8 * 60 * 60_000 });
  const cappedHost = createSocket();
  const cappedGuest = createSocket();
  createTwoPlayerRoom(cappedService, cappedHost, cappedGuest);
  cappedService.handleMessage(cappedHost, { type: "sync", game: {
    phase: "gameEnd",
    players: [{ name: "Host", hand: [] }, { name: "Guest", hand: [] }]
  } });
  cappedService.handleMessage(cappedHost, { type: "rematch" });
  assert.equal(cappedHost.messages.at(-1).room.reconnectGraceMs, 8 * 60 * 60_000);
  assert.equal(cappedHost.messages.at(-1).room.lastRematchExtensionMs, 0);
});

test("room actions cannot cross bidding and playing phases", () => {
  const service = createRoomService();
  const host = createSocket();
  const guest = createSocket();
  createTwoPlayerRoom(service, host, guest);
  for (const [phase, action] of [["bidding", { type: "playCard", cardId: "x" }], ["playing", { type: "bid", bid: 1 }]]) {
    service.handleMessage(host, { type: "sync", game: { phase, bidIndex: 1, turn: 1, roundCards: 3,
      players: [{ name: "Host", hand: [] }, { name: "Guest", hand: [] }] } });
    const before = host.messages.length;
    service.handleMessage(guest, { type: "action", action });
    assert.equal(guest.messages.at(-1).type, "error");
    assert.equal(host.messages.length, before);
  }
});

test("malformed host snapshots are rejected without corrupting the room", () => {
  const service = createRoomService();
  const host = createSocket();
  const guest = createSocket();
  createTwoPlayerRoom(service, host, guest);
  for (const players of [[], [null, null], [{ name: "Host" }, { name: "Guest", hand: [] }]]) {
    assert.doesNotThrow(() => service.handleMessage(host, { type: "sync", game: { players } }));
    assert.equal(host.messages.at(-1).type, "error");
  }
  service.handleMessage(host, { type: "randomStarter" });
  assert.equal(host.messages.at(-1).type, "starterSelected");
});

test("invalid room settings and unsupported messages return errors", () => {
  for (const settings of [
    { deckCount: 0 }, { deckCount: 7 }, { startingCards: 0 }, { startingCards: 27 },
    { startingCards: 1.5 }, { teamNames: ["Only one"] },
    { blindBidFromCards: 2 }, { blindBidFromCards: 5, blindBidThroughCards: 4 },
    { blindBidThroughCards: 27 }
  ]) {
    const service = createRoomService();
    const host = createSocket();
    service.handleMessage(host, { type: "createRoom", hostName: "Host", settings: {
      playerCount: 2, deckCount: 1, startingCards: 3, ...settings
    } });
    assert.equal(host.messages.at(-1).type, "error");
  }
  const service = createRoomService();
  const socket = createSocket();
  for (const message of [null, 4, {}, { type: "unknown" }, { type: "unsupported" }]) {
    service.handleMessage(socket, message);
    assert.equal(socket.messages.at(-1).type, "error");
  }
});

test('room creation preserves standard bidding and rejects blind actions server-side', () => {
  const service = createRoomService(); const host = createSocket(); const guest = createSocket();
  service.handleMessage(host, {type:'createRoom',hostName:'Host',settings:{playerCount:2,deckCount:1,startingCards:3,teamNames:[],blindBidEnabled:false,blindBidFromCards:4,blindBidThroughCards:6}});
  const room = host.messages.at(-1).room;
  assert.equal(room.settings.blindBidEnabled, false);
  service.handleMessage(guest, {type:'joinRoom',code:room.code,name:'Guest'});
  service.handleMessage(host, {type:'sync',game:{phase:'bidding',bidIndex:1,roundCards:4,teams:[],players:[{name:'Host',hand:[]},{name:'Guest',hand:[]}]}});
  service.handleMessage(guest,{type:'action',action:{type:'bid',bid:1,blindBid:true}});
  assert.equal(guest.messages.at(-1).type, 'error');
  service.handleMessage(guest,{type:'action',action:{type:'bid',bid:1,blindBid:false}});
  assert.equal(host.messages.at(-1).type, 'playerAction');
});

test('generated invitations join a player seat or spectator view according to role', async () => {
  const { createInviteLink } = await import('../src/inviteLink.js');
  const service = createRoomService(); const host = createSocket();
  service.handleMessage(host, {type:'createRoom',hostName:'Host',settings:{playerCount:2,deckCount:1,startingCards:3,teamNames:[]}});
  const code = host.messages.at(-1).room.code;
  for (const spectator of [true, false]) {
    const url = new URL(createInviteLink('https://example.com/?spectator=1',code,spectator));
    const socket = createSocket();
    service.handleMessage(socket,{type:'joinRoom',code:url.searchParams.get('room'),name:spectator?'Watcher':'Player',spectator:url.searchParams.get('spectator')==='1'});
    const message=socket.messages.at(-1);
    assert.equal(message.type,'roomState');
    assert.equal(Boolean(message.spectator),spectator);
    assert.equal(message.seatIndex,spectator ? null : 1);
  }
});

test('blind-enabled rooms enforce both range boundaries for remote bids', () => {
  const service = createRoomService(); const host = createSocket(); const guest = createSocket();
  service.handleMessage(host, {type:'createRoom',hostName:'Host',settings:{playerCount:2,deckCount:1,startingCards:3,teamNames:[],blindBidEnabled:true,blindBidFromCards:4,blindBidThroughCards:6}});
  service.handleMessage(guest, {type:'joinRoom',code:host.messages.at(-1).room.code,name:'Guest'});
  for (const roundCards of [3,4,6,7]) {
    service.handleMessage(host, {type:'sync',game:{phase:'bidding',bidIndex:1,roundCards,teams:[],players:[{name:'Host',hand:[]},{name:'Guest',hand:[]}]}});
    service.handleMessage(guest,{type:'action',action:{type:'bid',bid:1,blindBid:true}});
    if (roundCards === 4 || roundCards === 6) assert.equal(host.messages.at(-1).type, 'playerAction');
    else assert.equal(guest.messages.at(-1).type, 'error');
  }
});
test('room bidding mode rejects non-boolean settings', () => {
  const service = createRoomService(); const host = createSocket();
  service.handleMessage(host, {type:'createRoom',hostName:'Host',settings:{playerCount:2,deckCount:1,startingCards:3,teamNames:[],blindBidEnabled:'false'}});
  assert.equal(host.messages.at(-1).type, 'error');
});

test('stalled sockets are disconnected before more snapshots can grow the send queue', () => {
  const service=createRoomService();const host=createSocket();const guest=createSocket();
  createTwoPlayerRoom(service,host,guest);
  let terminated=false;host.bufferedAmount=2_000_001;host.terminate=()=>{terminated=true;};
  const previous=host.messages.length;
  service.handleMessage(guest,{type:'renamePlayer',playerIndex:1,name:'Renamed'});
  assert.equal(terminated,true); assert.equal(host.messages.length,previous);
  assert.equal(guest.messages.at(-1).room.players[1].name,'Renamed');
});
