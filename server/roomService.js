import { randomBytes } from "node:crypto";
import { renameGamePlayer } from "../src/gameLogic.js";

const CODE_CHARS = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
const SUITS = ["♣", "♦", "♥", "♠"];
const RANKS = ["2", "3", "4", "5", "6", "7", "8", "9", "10", "J", "Q", "K", "A"];

function safeName(value) {
  return typeof value === "string" ? value.trim().slice(0, 18) : "";
}

function shuffledDeck(count) {
  const cards = [];
  for (let deck = 0; deck < count; deck += 1) {
    SUITS.forEach((suit) => RANKS.forEach((rank, value) => {
      cards.push({ suit, rank, value, deck });
    }));
  }
  for (let index = cards.length - 1; index > 0; index -= 1) {
    const swap = randomBytes(4).readUInt32BE() % (index + 1);
    [cards[index], cards[swap]] = [cards[swap], cards[index]];
  }
  return cards;
}

function compareCards(first, second) {
  return first.value - second.value || SUITS.indexOf(first.suit) - SUITS.indexOf(second.suit);
}

export function createRoomService({ reconnectGraceMs = 2 * 60 * 60_000, initialRooms = [], onRoomsChanged = () => {} } = {}) {
  const rooms = new Map();
  const connections = new Map();

  function send(socket, message) {
    if (socket?.readyState === 1) socket.send(JSON.stringify(message));
  }

  function createCode() {
    let code;
    do {
      code = Array.from(randomBytes(6), (byte) => CODE_CHARS[byte % CODE_CHARS.length]).join("");
    } while (rooms.has(code));
    return code;
  }

  function privateGame(game, seatIndex) {
    return {
      ...game,
      players: game.players.map((player, index) => ({
        ...player,
        handCount: player.hand.length,
        hand: index === seatIndex ? player.hand : []
      }))
    };
  }

  function saveRooms() {
    onRoomsChanged([...rooms.values()].map((room) => ({
      code: room.code, hostIndex: room.hostIndex, settings: room.settings,
      status: room.status, draws: room.draws, drawDeck: room.drawDeck,
      starter: room.starter, game: room.game, reconnectGraceMs: room.reconnectGraceMs,
      seats: room.seats.map((seat) => seat ? {
        name: seat.name, resumeToken: seat.resumeToken, computer: Boolean(seat.computer),
        expiresAt: seat.expiresAt ?? Date.now() + room.reconnectGraceMs
      } : null)
    })));
  }

  function publish(room, resumedSocket = null) {
    saveRooms();
    const publicRoom = {
      code: room.code,
      settings: room.settings,
      status: room.status,
      reconnectGraceMs: room.reconnectGraceMs,
      players: room.seats.map((seat) => seat ? { name: seat.name, connected: seat.socket?.readyState === 1, computer: Boolean(seat.computer), expiresAt: seat.expiresAt ?? null } : null),
      draws: room.draws
    };
    room.seats.forEach((seat, seatIndex) => {
      if (!seat) return;
      send(seat.socket, {
        type: "roomState",
        room: publicRoom,
        seatIndex,
        isHost: seatIndex === room.hostIndex,
        resumeToken: seat.resumeToken,
        game: room.game ? privateGame(room.game, seatIndex) : null,
        ...(seatIndex === room.hostIndex && seat.socket === resumedSocket ? { hostGame: room.game } : {})
      });
    });
  }

  function fail(socket, message) {
    send(socket, { type: "error", message });
  }

  function hostRoom(socket) {
    const connection = connections.get(socket);
    if (!connection?.isHost) return null;
    return rooms.get(connection.code) ?? null;
  }

  function removeRoom(room, reason) {
    rooms.delete(room.code);
    saveRooms();
    room.seats.forEach((seat) => {
      if (!seat) return;
      clearTimeout(seat.disconnectTimer);
      send(seat.socket, { type: "roomClosed", reason });
      connections.delete(seat.socket);
    });
  }

  function handleCreate(socket, message) {
    if (connections.has(socket)) return fail(socket, "You are already in a room.");
    const settings = message.settings ?? {};
    const playerCount = Number(settings.playerCount);
    const deckCount = Number(settings.deckCount);
    const startingCards = Number(settings.startingCards);
    const maxCards = Math.floor((52 * deckCount) / playerCount);
    const hostName = safeName(message.hostName);
    const teamNames = Array.isArray(settings.teamNames)
      ? settings.teamNames.map(safeName).filter(Boolean).slice(0, 2)
      : [];
    if (!hostName) return fail(socket, "Enter your name before creating a room.");
    if (!Number.isInteger(playerCount) || playerCount < 2 || playerCount > 14 || (playerCount !== 3 && playerCount % 2 !== 0)) {
      return fail(socket, "Choose 2, 3, 4, 6, 8, 10, 12, or 14 player seats.");
    }
    if (!Number.isInteger(deckCount) || deckCount < 1 || deckCount > 6 ||
        !Number.isInteger(startingCards) || startingCards < 1 || startingCards > maxCards) {
      return fail(socket, "Those card settings cannot be dealt to every player.");
    }
    if (teamNames.length !== 0 && teamNames.length !== 2) {
      return fail(socket, "Use either individual scoring or two teams.");
    }

    const code = createCode();
    const seats = Array(playerCount).fill(null);
    seats[0] = { name: hostName, socket, resumeToken: randomBytes(24).toString("hex") };
    const room = {
      code,
      host: socket,
      hostIndex: 0,
      reconnectGraceMs,
      seats,
      settings: { playerCount, deckCount, startingCards, teamNames },
      status: "lobby",
      draws: Array(playerCount).fill(null),
      drawDeck: [],
      game: null
    };
    rooms.set(code, room);
    connections.set(socket, { code, seatIndex: 0, isHost: true });
    publish(room);
  }

  function handleJoin(socket, message) {
    if (connections.has(socket)) return fail(socket, "You are already in a room.");
    const code = typeof message.code === "string" ? message.code.trim().toUpperCase() : "";
    const name = safeName(message.name);
    const room = rooms.get(code);
    if (!name) return fail(socket, "Enter your name to join.");
    if (!room) return fail(socket, "Room not found. Check the code and try again.");
    if (room.status !== "lobby") return fail(socket, "This game has already started.");
    const seatIndex = room.seats.findIndex((seat) => seat === null);
    if (seatIndex < 0) return fail(socket, "This room is full.");
    room.seats[seatIndex] = { name, socket, resumeToken: randomBytes(24).toString("hex") };
    connections.set(socket, { code, seatIndex, isHost: false });
    publish(room);
  }

  function handleAction(socket, message) {
    const connection = connections.get(socket);
    const room = connection && rooms.get(connection.code);
    if (!room?.game || connection.isHost) return fail(socket, "That action is not available.");
    if (room.host?.readyState !== 1) return fail(socket, "The host is reconnecting. Try again when they return.");
    const action = message.action;
    const expectedSeat = room.game.phase === "bidding"
      ? room.game.bidIndex
      : room.game.phase === "playing"
        ? room.game.turn
        : null;
    if (connection.seatIndex !== expectedSeat) return fail(socket, "It is not your turn.");
    if (!action || !["bid", "playCard"].includes(action.type)) {
      return fail(socket, "That game action is not supported.");
    }
    if (action.type === "bid" &&
        (!Number.isInteger(action.bid) || action.bid < 0 || action.bid > room.game.roundCards)) {
      return fail(socket, "Choose a valid bid.");
    }
    if (action.type === "bid" && room.game.teams?.length) {
      const teamIndex = room.game.players[connection.seatIndex]?.teamIndex;
      const existingTeamBid = room.game.players.reduce((total, player, index) =>
        index !== connection.seatIndex && player.teamIndex === teamIndex
          ? total + (player.bid || 0)
          : total, 0
      );
      if (existingTeamBid + action.bid > room.game.roundCards) {
        return fail(socket, `Your team's total bid cannot exceed ${room.game.roundCards} sets.`);
      }
    }
    if (action.type === "bid" && action.blindNil) {
      const teamIndex = room.game.players[connection.seatIndex]?.teamIndex;
      const team = room.game.teams?.[teamIndex];
      const eligible = action.bid === 0 && team &&
        room.game.teams.some((other, index) => index !== teamIndex && other.score - team.score >= 200) &&
        !room.game.players.some((player) => player.teamIndex === teamIndex && player.blindNil);
      if (!eligible) return fail(socket, "Blind Nil is only available to a team trailing by 200 points or more.");
    }
    if (action.type === "playCard" &&
        (typeof action.cardId !== "string" || action.cardId.length > 100)) {
      return fail(socket, "Choose a valid card.");
    }
    send(room.host, {
      type: "playerAction",
      playerIndex: connection.seatIndex,
      action
    });
  }

  function handleStartDraw(socket) {
    const room = hostRoom(socket);
    if (!room || room.status !== "lobby") return fail(socket, "The room is not ready to start.");
    if (room.seats.some((seat) => seat?.socket?.readyState !== 1)) return fail(socket, "Wait for every player to join first.");
    room.status = "drawing";
    room.drawDeck = shuffledDeck(room.settings.deckCount);
    room.draws = Array(room.settings.playerCount).fill(null);
    publish(room);
  }

  function handleDrawCard(socket) {
    const connection = connections.get(socket);
    const room = connection && rooms.get(connection.code);
    if (!room || room.status !== "drawing") return fail(socket, "The card draw is not active.");
    if (room.draws[connection.seatIndex]) return fail(socket, "You already drew a card.");
    room.draws[connection.seatIndex] = room.drawDeck.pop();
    if (room.draws.every(Boolean)) {
      const highest = room.draws.reduce((best, card) => compareCards(card, best) > 0 ? card : best);
      const tiedPlayers = room.draws.flatMap((card, index) =>
        compareCards(card, highest) === 0 ? [index] : []
      );
      const starterIndex = tiedPlayers[randomBytes(4).readUInt32BE() % tiedPlayers.length];
      room.status = "starting";
      room.starter = {
        starterIndex,
        card: room.draws[starterIndex],
        randomTieBreak: tiedPlayers.length > 1
      };
      saveRooms();
      room.seats.forEach((seat) => send(seat?.socket, { type: "starterSelected", ...room.starter }));
    } else {
      publish(room);
    }
  }

  function handleRandomStarter(socket) {
    const room = hostRoom(socket);
    if (!room || room.status !== "lobby") return fail(socket, "The room is not ready to start.");
    if (room.seats.some((seat) => seat?.socket?.readyState !== 1)) return fail(socket, "Wait for every player to join first.");
    const starterIndex = randomBytes(4).readUInt32BE() % room.settings.playerCount;
    room.status = "starting";
    room.starter = { starterIndex, card: null, randomTieBreak: false };
    saveRooms();
    room.seats.forEach((seat) => send(seat?.socket, { type: "starterSelected", ...room.starter }));
  }

  function handleSwapTeams(socket, message) {
    const room = hostRoom(socket);
    if (!room || room.status !== "lobby" || room.settings.teamNames.length !== 2) {
      return fail(socket, "Only the host can choose teams before the game starts.");
    }
    const { firstIndex, secondIndex } = message;
    if (![firstIndex, secondIndex].every(index => Number.isInteger(index) && index >= 0 && index < room.seats.length) ||
        firstIndex % 2 === secondIndex % 2) {
      return fail(socket, "Choose two players from opposite teams.");
    }
    if ([firstIndex, secondIndex].some(index => room.seats[index]?.socket?.readyState !== 1)) {
      return fail(socket, "Wait for both players to connect before changing their teams.");
    }
    // Move the complete seat so credentials and names stay with their player.
    // Only connected seats can move, so no reservation timer refers to an old index.
    [room.seats[firstIndex], room.seats[secondIndex]] = [room.seats[secondIndex], room.seats[firstIndex]];
    for (const index of [firstIndex, secondIndex]) {
      const connection = connections.get(room.seats[index].socket);
      connection.seatIndex = index;
      if (connection.isHost) room.hostIndex = index;
    }
    publish(room);
  }

  function handleMessage(socket, message) {
    if (!message || typeof message !== "object") return fail(socket, "Invalid room message.");
    switch (message.type) {
      case "createRoom": return handleCreate(socket, message);
      case "joinRoom": return handleJoin(socket, message);
      case "resumeRoom": return handleResume(socket, message);
      case "action": return handleAction(socket, message);
      case "swapTeams": return handleSwapTeams(socket, message);
      case "startDraw": return handleStartDraw(socket);
      case "drawCard": return handleDrawCard(socket);
      case "randomStarter": return handleRandomStarter(socket);
      case "sync": {
        const room = hostRoom(socket);
        if (!room || !message.game || !Array.isArray(message.game.players)) {
          return fail(socket, "Only the room host can update the game.");
        }
        room.game = room.seats.reduce((game, seat, index) => seat && game.players[index]?.name && game.players[index].name !== seat.name
          ? renameGamePlayer(game, index, seat.name) : game, message.game);
        room.status = "playing";
        publish(room);
        return;
      }
      case "extendSession": {
        const connection = connections.get(socket);
        const room = connection && rooms.get(connection.code);
        if (!room) return fail(socket, "Join a room first.");
        if (![2, 4, 8].includes(message.hours)) return fail(socket, "Choose 2, 4, or 8 hours.");
        room.reconnectGraceMs = Math.max(room.reconnectGraceMs, message.hours * 60 * 60_000);
        for (const [index, seat] of room.seats.entries()) {
          if (seat && !seat.socket && !seat.computer) reserveSeat(room, index);
        }
        publish(room);
        return;
      }
      case "renamePlayer": {
        const connection = connections.get(socket);
        const room = connection && rooms.get(connection.code);
        const index = message.playerIndex;
        const name = safeName(message.name);
        if (!room || !Number.isInteger(index) || !room.seats[index] || !name ||
            (!connection.isHost && connection.seatIndex !== index)) {
          return fail(socket, "You can rename your own seat; the host can rename any player.");
        }
        room.seats[index].name = name;
        if (room.game) room.game = renameGamePlayer(room.game, index, name);
        send(room.host, { type: "playerRenamed", playerIndex: index, name });
        publish(room);
        return;
      }
      case "pause": return disconnect(socket);
      case "leave": return disconnect(socket, true);
      default: return fail(socket, "Unknown room message.");
    }
  }

  function handleResume(socket, message) {
    if (connections.has(socket)) return fail(socket, "You are already in a room.");
    const room = rooms.get(message.code);
    const seatIndex = room?.seats.findIndex((seat) => seat &&
      typeof message.resumeToken === "string" && seat.resumeToken === message.resumeToken) ?? -1;
    if (seatIndex < 0) {
      return send(socket, { type: "roomClosed", reason: room
        ? "Your seat reservation ended. The other players can continue their game."
        : "This room is no longer available. It may have ended or the server lost its saved session." });
    }
    const seat = room.seats[seatIndex];
    clearTimeout(seat.disconnectTimer);
    const previousSocket = seat.socket;
    connections.delete(previousSocket);
    seat.socket = socket;
    if (!room.host || room.host.readyState !== 1) room.hostIndex = seatIndex;
    if (seatIndex === room.hostIndex) room.host = socket;
    seat.expiresAt = null;
    seat.computer = false;
    connections.set(socket, { code: room.code, seatIndex, isHost: seatIndex === room.hostIndex });
    room.seats.forEach((member, index) => {
      const connection = connections.get(member?.socket);
      if (connection) connection.isHost = index === room.hostIndex;
    });
    previousSocket?.close?.();
    publish(room, socket);
    if (seatIndex === room.hostIndex && room.status === "starting") {
      send(socket, { type: "starterSelected", ...room.starter });
    }
  }

  function transferHost(room) {
    const index = room.seats.findIndex((seat) => seat?.socket?.readyState === 1);
    if (index < 0) { room.host = null; return null; }
    room.hostIndex = index;
    room.host = room.seats[index].socket;
    room.seats.forEach((seat, seatIndex) => {
      const connection = connections.get(seat?.socket);
      if (connection) connection.isHost = seatIndex === index;
    });
    return room.host;
  }

  function expireSeat(room, index, publishChange = true) {
    const seat = room.seats[index];
    if (!seat) return;
    clearTimeout(seat.disconnectTimer);
    seat.resumeToken = null;
    seat.expiresAt = null;
    if (room.status === "lobby" || room.status === "drawing") {
      room.seats[index] = null;
      room.draws[index] = null;
      // Restart an unfinished draw so a replacement can join.
      room.status = "lobby";
      room.draws.fill(null);
    } else {
      seat.computer = true;
    }
    if (!room.seats.some((entry) => entry && !entry.computer)) {
      removeRoom(room, "Everyone has left the room.");
      return;
    }
    if (publishChange) publish(room);
  }

  function reserveSeat(room, index) {
    const seat = room.seats[index];
    clearTimeout(seat.disconnectTimer);
    seat.expiresAt = Date.now() + room.reconnectGraceMs;
    seat.disconnectTimer = setTimeout(() => expireSeat(room, index), room.reconnectGraceMs);
    seat.disconnectTimer.unref?.();
  }

  function disconnect(socket, intentional = false) {
    const connection = connections.get(socket);
    if (!connection) return;
    connections.delete(socket);
    const room = rooms.get(connection.code);
    const seat = room?.seats[connection.seatIndex];
    if (!seat || seat.socket !== socket) return;
    seat.socket = null;
    const promoted = connection.isHost ? transferHost(room) : null;
    if (intentional) expireSeat(room, connection.seatIndex, false);
    else reserveSeat(room, connection.seatIndex);
    if (rooms.has(room.code)) {
      publish(room, promoted);
      if (promoted && room.status === "starting") send(promoted, { type: "starterSelected", ...room.starter });
    }
  }

  for (const saved of initialRooms) {
    if (!saved?.code || !Array.isArray(saved.seats)) continue;
    const room = { ...saved, host: null, reconnectGraceMs: saved.reconnectGraceMs ?? reconnectGraceMs,
      seats: saved.seats.map((seat) => seat ? { ...seat, socket: null } : null) };
    rooms.set(room.code, room);
    room.seats.forEach((seat, index) => {
      if (!seat || seat.computer) return;
      const remaining = Math.max(0, seat.expiresAt - Date.now());
      seat.disconnectTimer = setTimeout(() => expireSeat(room, index), remaining);
      seat.disconnectTimer.unref?.();
    });
  }

  return { handleMessage, disconnect };
}
