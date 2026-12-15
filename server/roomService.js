import { randomBytes } from "node:crypto";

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

export function createRoomService({ reconnectGraceMs = 2 * 60 * 60_000 } = {}) {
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

  function publish(room, resumedSocket = null) {
    const publicRoom = {
      code: room.code,
      settings: room.settings,
      status: room.status,
      players: room.seats.map((seat) => seat ? { name: seat.name, connected: seat.socket?.readyState === 1 } : null),
      draws: room.draws
    };
    room.seats.forEach((seat, seatIndex) => {
      if (!seat) return;
      send(seat.socket, {
        type: "roomState",
        room: publicRoom,
        seatIndex,
        isHost: seatIndex === 0,
        resumeToken: seat.resumeToken,
        game: room.game ? privateGame(room.game, seatIndex) : null,
        ...(seatIndex === 0 && seat.socket === resumedSocket ? { hostGame: room.game } : {})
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
      room.seats.forEach((seat) => send(seat.socket, { type: "starterSelected", ...room.starter }));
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
    room.seats.forEach((seat) => send(seat.socket, { type: "starterSelected", ...room.starter }));
  }

  function handleMessage(socket, message) {
    if (!message || typeof message !== "object") return fail(socket, "Invalid room message.");
    switch (message.type) {
      case "createRoom": return handleCreate(socket, message);
      case "joinRoom": return handleJoin(socket, message);
      case "resumeRoom": return handleResume(socket, message);
      case "action": return handleAction(socket, message);
      case "startDraw": return handleStartDraw(socket);
      case "drawCard": return handleDrawCard(socket);
      case "randomStarter": return handleRandomStarter(socket);
      case "sync": {
        const room = hostRoom(socket);
        if (!room || !message.game || !Array.isArray(message.game.players)) {
          return fail(socket, "Only the room host can update the game.");
        }
        room.game = message.game;
        room.status = "playing";
        publish(room);
        return;
      }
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
      return send(socket, { type: "roomClosed", reason: "This room session expired. Create or join a new room." });
    }
    const seat = room.seats[seatIndex];
    clearTimeout(seat.disconnectTimer);
    const previousSocket = seat.socket;
    connections.delete(previousSocket);
    seat.socket = socket;
    if (seatIndex === 0) room.host = socket;
    connections.set(socket, { code: room.code, seatIndex, isHost: seatIndex === 0 });
    previousSocket?.close?.();
    publish(room, socket);
    if (seatIndex === 0 && room.status === "starting") {
      send(socket, { type: "starterSelected", ...room.starter });
    }
  }

  function disconnect(socket, intentional = false) {
    const connection = connections.get(socket);
    if (!connection) return;
    connections.delete(socket);
    const room = rooms.get(connection.code);
    const seat = room?.seats[connection.seatIndex];
    if (!seat || seat.socket !== socket) return;
    seat.socket = null;
    if (connection.isHost) room.host = null;
    const expire = () => {
      if (connection.isHost || room.status !== "lobby") {
        removeRoom(room, connection.isHost ? "The host left the room." : "A player left the game.");
      } else {
        room.seats[connection.seatIndex] = null;
        room.draws[connection.seatIndex] = null;
        publish(room);
      }
    };
    if (intentional) expire();
    else {
      seat.disconnectTimer = setTimeout(expire, reconnectGraceMs);
      seat.disconnectTimer.unref?.();
      publish(room);
    }
  }

  return { handleMessage, disconnect };
}
