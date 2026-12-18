import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import {
  canPlay,
  completeRound,
  computerAction,
  renameGamePlayer,
  createTrickHistoryEntry,
  getScoreEntries,
  getMaxBidForPlayer
} from "./gameLogic.js";

import { createDeck, dealRound, freshGame } from "./gameSetup.js";
import FinalScorecard from "./FinalScorecard.jsx";
import RoundScoreHistory, { RoundScoresDialog } from "./RoundScoreHistory.jsx";
import { readRoomSession, saveRoomSession } from "./roomSession.js";

const SUITS = ["♣", "♦", "♥", "♠"];

const DEFAULT_NAMES = ["You", "Alex", "Jordan", "Sam", "Taylor", "Morgan", "Riley", "Casey"];
const PLAYER_COUNTS = [2, 3, 4, 6, 8, 10, 12, 14];

function normalizeRoomCode(value) {
  const inviteCode = value.match(/[?&]room=([^&#\s]+)/i)?.[1];
  return (inviteCode ?? value).replace(/[^a-z\d]/gi, "").toUpperCase().slice(0, 6);
}

function compareDrawCards(first, second) {
  return first.value - second.value || SUITS.indexOf(first.suit) - SUITS.indexOf(second.suit);
}

function getRoundPlan(startingCards, maxCards) {
  if (startingCards === maxCards) return `One round: ${startingCards} cards each`;
  if (startingCards + 1 === maxCards) return `Rounds: ${startingCards} → ${maxCards} cards each`;
  return `Rounds: ${startingCards} → ${startingCards + 1} → … → ${maxCards} cards each`;
}

function App() {
  const initialRoomCode = new URLSearchParams(window.location.search).get("room") ?? "";
  const [names, setNames] = useState(DEFAULT_NAMES.slice(0, 2));
  const [deckCount, setDeckCount] = useState(1);
  const [startingCards, setStartingCards] = useState(3);
  const [teamNames, setTeamNames] = useState(["Team 1", "Team 2"]);
  const [scoringMode, setScoringMode] = useState("teams");
  const [playMode, setPlayMode] = useState(initialRoomCode ? "join" : "local");
  const [joinCode, setJoinCode] = useState(normalizeRoomCode(initialRoomCode));
  const [joinName, setJoinName] = useState("");
  const [game, setGame] = useState(null);
  const [room, setRoom] = useState(null);
  const [roomError, setRoomError] = useState("");
  const [savedRoomSession, setSavedRoomSession] = useState(() => {
    try { return readRoomSession(window.sessionStorage); } catch { return null; }
  });
  const [drawSetup, setDrawSetup] = useState(null);
  const [error, setError] = useState("");
  const [confirmEnd, setConfirmEnd] = useState(false);
  const [renaming, setRenaming] = useState(false);
  const [showShareOptions, setShowShareOptions] = useState(false);
  const [showRoundScores, setShowRoundScores] = useState(false);
  const [sessionPrompt, setSessionPrompt] = useState(false);
  const [sessionHours, setSessionHours] = useState(2);
  useEffect(() => {
    setSessionHours((room?.reconnectGraceMs ?? 7_200_000) / 3_600_000);
  }, [room?.reconnectGraceMs]);
  const socketRef = useRef(null);
  const resumeRef = useRef(null);
  const reconnectTimerRef = useRef(null);
  const reconnectRef = useRef(null);
  const gameRef = useRef(null);
  const roomReadyRef = useRef(false);
  const restoredSessionRef = useRef(false);
  function persistRoomSession(session) {
    setSavedRoomSession(session);
    try { saveRoomSession(window.sessionStorage, session); } catch { /* Storage may be blocked. */ }
  }
  useEffect(() => {
    if (restoredSessionRef.current) return;
    restoredSessionRef.current = true;
    let saved;
    try { saved = readRoomSession(window.sessionStorage, normalizeRoomCode(initialRoomCode)); } catch { return; }
    if (!saved) return;
    setJoinName(saved.name ?? "");
    setJoinCode(saved.code);
    resumeRef.current = { type: "resumeRoom", code: saved.code, resumeToken: saved.resumeToken };
    roomRef.current = { isHost: saved.isHost, players: [], status: "reconnecting" };
    setPlayMode(saved.isHost ? "create" : "join");
    connectToRoom(resumeRef.current);
  }, []);
  gameRef.current = game;

  useEffect(() => {
    const resume = () => {
      if (document.visibilityState === "visible") reconnectRef.current?.();
    };
    document.addEventListener("visibilitychange", resume);
    window.addEventListener("online", resume);
    window.addEventListener("pageshow", resume);
    return () => {
      document.removeEventListener("visibilitychange", resume);
      window.removeEventListener("online", resume);
      window.removeEventListener("pageshow", resume);
      clearTimeout(reconnectTimerRef.current);
    };
  }, []);
  useEffect(() => {
    if (!room?.isHost || !roomReadyRef.current || !game || !["bidding", "playing"].includes(game.phase)) return;
    const index = game.phase === "bidding" ? game.bidIndex : game.turn;
    if (room.players[index]?.connected) return;
    const timer = window.setTimeout(() => {
      if (!roomRef.current?.isHost || roomRef.current.players[index]?.connected) return;
      const current = gameRef.current;
      if (!current || current.phase !== game.phase) return;
      const action = computerAction(current, index);
      if (action) remoteActionRef.current?.(index, action);
    }, 3000);
    return () => window.clearTimeout(timer);
  }, [game, room]);

  useEffect(() => {
    if (!room) return;
    const deadlines = room.players?.flatMap((seat) => seat?.expiresAt ? [seat.expiresAt] : []) ?? [];
    if (!deadlines.length) return;
    const timer = window.setTimeout(() => setSessionPrompt(true), Math.max(0, Math.min(...deadlines) - Date.now() - 5 * 60_000));
    return () => window.clearTimeout(timer);
  }, [room?.players?.map((seat) => seat?.expiresAt ?? "").join(",")]);

  const tableSeatsRef = useRef(null);
  const roomRef = useRef(null);
  const roomSetupRef = useRef(null);
  const remoteActionRef = useRef(null);

  useEffect(() => {
    const socket = socketRef.current;
    if (!roomReadyRef.current || !room?.isHost || !game || !socket || socket.readyState !== WebSocket.OPEN) return;
    socket.send(JSON.stringify({ type: "sync", game }));
  }, [game, room?.isHost]);

  const maxCards = Math.floor((52 * deckCount) / names.length);
  const teamMode = names.length >= 4 && scoringMode === "teams";

  useEffect(() => {
    setStartingCards((current) => Math.min(current, maxCards));
  }, [maxCards]);

  useEffect(() => {
    if (!game || game.phase !== "trickComplete" || room && !room.isHost) return undefined;
    const timer = window.setTimeout(() => {
      setGame((current) => {
        if (!current || current.phase !== "trickComplete") return current;
        if (current.players.every((player) => player.hand.length === 0)) {
          return completeRound(current);
        }
        return {
          ...current,
          phase: "playing",
          turn: current.lastWinner,
          trickNumber: current.trickNumber + 1,
          trick: [],
          leadSuit: null
        };
      });
    }, 1000);
    return () => window.clearTimeout(timer);
  }, [game?.phase, room?.isHost]);

  function updateName(index, value) {
    setNames((current) => current.map((name, i) => i === index ? value : name));
  }

  function startGame() {
    const cleanNames = names.map((name, i) => name.trim() || `Player ${i + 1}`);
    const cardsEach = Math.floor((52 * deckCount) / cleanNames.length);
    if (cardsEach < 3) {
      setError("Choose more card sets to deal at least three cards to everyone.");
      return;
    }
    const cleanTeamNames = teamMode
      ? teamNames.map((name, i) => name.trim() || `Team ${i + 1}`)
      : [];
    if (new Set(cleanTeamNames.map((name) => name.toLocaleLowerCase())).size !== cleanTeamNames.length) {
      setError("Give each team a different name.");
      return;
    }
    setError("");
    setNames(cleanNames);
    setTeamNames(cleanTeamNames.length ? cleanTeamNames : teamNames);
    setDrawSetup({
      names: cleanNames,
      deckCount,
      teamNames: cleanTeamNames,
      startingCards: Math.min(startingCards, cardsEach),
      participants: cleanNames.map((_, index) => index),
      currentDraws: {},
      drawIndex: 0,
      deck: createDeck(deckCount)
    });
  }

  function startWithFirstPlayer(setup, firstPlayer, card = null, randomTieBreak = false) {
    const nextGame = freshGame(
      setup.names,
      setup.deckCount,
      setup.teamNames,
      setup.startingCards,
      firstPlayer
    );
    nextGame.firstTurnCard = card;
    nextGame.firstTurnName = setup.names[firstPlayer];
    nextGame.firstTurnMethod = card === null ? "random" : randomTieBreak ? "draw-tie-random" : "draw";
    setGame(nextGame);
    setDrawSetup(null);
  }

  function pickFirstTurnCard() {
    const current = drawSetup;
    if (!current) return;
    const playerIndex = current.participants[current.drawIndex];
    const deck = current.deck.length ? [...current.deck] : createDeck(current.deckCount);
    const card = deck.pop();
    const currentDraws = { ...current.currentDraws, [playerIndex]: card };
    const nextDrawIndex = current.drawIndex + 1;
    if (nextDrawIndex < current.participants.length) {
      setDrawSetup({ ...current, deck, currentDraws, drawIndex: nextDrawIndex });
      return;
    }

    const highestCard = current.participants
      .map((index) => currentDraws[index])
      .reduce((highest, drawn) => compareDrawCards(drawn, highest) > 0 ? drawn : highest);
    const winners = current.participants.filter((index) =>
      compareDrawCards(currentDraws[index], highestCard) === 0
    );
    const firstPlayer = winners[Math.floor(Math.random() * winners.length)];
    startWithFirstPlayer(current, firstPlayer, currentDraws[firstPlayer], winners.length > 1);
  }

  function pickRandomStarter() {
    if (!drawSetup) return;
    const firstPlayer = Math.floor(Math.random() * drawSetup.names.length);
    startWithFirstPlayer(drawSetup, firstPlayer);
  }

  function sendRoomMessage(message) {
    const socket = socketRef.current;
    if (!roomReadyRef.current || !socket || socket.readyState !== WebSocket.OPEN) {
      setRoomError("The room connection is not available. Reconnect and try again.");
      return;
    }
    socket.send(JSON.stringify(message));
  }

  function startOnlineGame(starter) {
    const setup = roomSetupRef.current;
    const currentRoom = roomRef.current;
    if (!setup || !currentRoom) return;
    const onlineNames = currentRoom.players.map((seat, index) =>
      seat?.name ?? setup.names[index] ?? `Player ${index + 1}`
    );
    startWithFirstPlayer({ ...setup, names: onlineNames }, starter.starterIndex, starter.card, starter.randomTieBreak);
  }

  function connectToRoom(message, setup = null) {
    setRoomError("");
    roomReadyRef.current = false;
    clearTimeout(reconnectTimerRef.current);
    const resuming = message.type === "resumeRoom";
    if (!resuming) roomSetupRef.current = setup;
    const isHost = resuming ? roomRef.current?.isHost : message.type === "createRoom";
    const connectingRoom = resuming
      ? { ...roomRef.current, status: "reconnecting" }
      : { status: "connecting", isHost, players: [], settings: message.settings ?? null };
    roomRef.current = connectingRoom;
    setRoom(connectingRoom);
    const protocol = window.location.protocol === "https:" ? "wss:" : "ws:";
    const socketUrl = import.meta.env.VITE_WS_URL || `${protocol}//${window.location.host}/ws`;
    const previousSocket = socketRef.current;
    const socket = new WebSocket(socketUrl);
    socketRef.current = socket;
    previousSocket?.close();
    const connectionTimeout = window.setTimeout(() => {
      if (socketRef.current !== socket) return;
      handleDisconnect();
      socket.close();
    }, 10_000);
    socket.addEventListener("open", () => {
      if (socketRef.current === socket) socket.send(JSON.stringify(message));
    });
    socket.addEventListener("message", (event) => {
      if (socketRef.current !== socket) return;
      let response;
      try {
        response = JSON.parse(event.data);
      } catch {
        setRoomError("The room server sent an invalid response.");
        return;
      }
      if (response.type === "roomState") {
        clearTimeout(connectionTimeout);
        roomReadyRef.current = true;
        const nextRoom = {
          ...response.room,
          seatIndex: response.seatIndex,
          isHost: response.isHost
        };
        resumeRef.current = { type: "resumeRoom", code: response.room.code, resumeToken: response.resumeToken };
        persistRoomSession({ code: response.room.code, resumeToken: response.resumeToken, isHost: response.isHost, name: response.room.players[response.seatIndex]?.name });
        if (response.isHost && !roomSetupRef.current) {
          roomSetupRef.current = {
            ...response.room.settings,
            names: response.room.players.map((seat, index) => seat?.name ?? `Player ${index + 1}`)
          };
        }
        if (response.isHost && response.hostGame) {
          gameRef.current = response.hostGame;
          setGame(response.hostGame);
        }
        roomRef.current = nextRoom;
        setRoom(nextRoom);
        setRoomError("");
        if (!response.isHost && response.game) { gameRef.current = response.game; setGame(response.game); }
      } else if (response.type === "playerRenamed") {
        setGame(current => current ? renameGamePlayer(current, response.playerIndex, response.name) : current);
      } else if (response.type === "playerAction" && roomRef.current?.isHost) {
        remoteActionRef.current?.(response.playerIndex, response.action);
      } else if (response.type === "starterSelected" && roomRef.current?.isHost) {
        if (!gameRef.current) startOnlineGame(response);
      } else if (response.type === "roomClosed") {
        resumeRef.current = null;
        roomReadyRef.current = false;
        persistRoomSession(null);
        clearTimeout(reconnectTimerRef.current);
        socket.close();
        socketRef.current = null;
        roomRef.current = null;
        setRoom(null);
        setGame(null);
        setRoomError(response.reason);
      } else if (response.type === "error") {
        setRoomError(response.message);
        if (!roomReadyRef.current) {
          clearTimeout(connectionTimeout);
          socketRef.current = null;
          socket.close();
          resumeRef.current = null;
          persistRoomSession(null);
          roomRef.current = null;
          setRoom(null);
          setGame(null);
        }
      }
    });
    socket.addEventListener("error", () => {
      if (socketRef.current !== socket) return;
      setRoomError("Could not connect to the room server.");
    });
    function handleDisconnect() {
      clearTimeout(connectionTimeout);
      if (socketRef.current !== socket) return;
      socketRef.current = null;
      roomReadyRef.current = false;
      if (roomRef.current) {
        roomRef.current = { ...roomRef.current, status: resumeRef.current ? "reconnecting" : "disconnected" };
        setRoom(roomRef.current);
        setRoomError(resumeRef.current ? "Reconnecting to your room…" : "Disconnected from the room server.");
        if (resumeRef.current) {
          reconnectTimerRef.current = window.setTimeout(() => reconnectRef.current?.(), 2000);
        }
      }
    }
    socket.addEventListener("close", handleDisconnect);
  }

  reconnectRef.current = () => {
    if (!resumeRef.current || [WebSocket.CONNECTING, WebSocket.OPEN].includes(socketRef.current?.readyState)) return;
    connectToRoom(resumeRef.current);
  };

  function createOnlineRoom() {
    const cleanNames = names.map((name, index) => name.trim() || `Player ${index + 1}`);
    const cardsEach = Math.floor((52 * deckCount) / cleanNames.length);
    if (cardsEach < 3) {
      setError("Choose more card sets to deal at least three cards to everyone.");
      return;
    }
    const cleanTeamNames = teamMode
      ? teamNames.map((name, index) => name.trim() || `Team ${index + 1}`)
      : [];
    if (new Set(cleanTeamNames.map((name) => name.toLocaleLowerCase())).size !== cleanTeamNames.length) {
      setError("Give each team a different name.");
      return;
    }
    const setup = {
      names: cleanNames,
      deckCount,
      teamNames: cleanTeamNames,
      startingCards: Math.min(startingCards, cardsEach)
    };
    setError("");
    connectToRoom({
      type: "createRoom",
      hostName: cleanNames[0],
      settings: {
        playerCount: cleanNames.length,
        deckCount,
        startingCards: setup.startingCards,
        teamNames: cleanTeamNames
      }
    }, setup);
  }

  function rejoinSavedRoom() {
    let saved;
    try { saved = readRoomSession(window.sessionStorage); } catch { /* Use the in-memory session. */ }
    saved ??= savedRoomSession;
    if (!saved) return;
    resumeRef.current = { type: "resumeRoom", code: saved.code, resumeToken: saved.resumeToken };
    roomRef.current = { isHost: saved.isHost, players: [], status: "reconnecting" };
    connectToRoom(resumeRef.current);
  }

  function joinOnlineRoom() {
    let saved;
    try { saved = readRoomSession(window.sessionStorage, normalizeRoomCode(joinCode)); } catch { /* Storage unavailable. */ }
    if (saved) { rejoinSavedRoom(); return; }
    if (!joinCode.trim() || !joinName.trim()) {
      setRoomError("Enter both a room code and your name.");
      return;
    }
    connectToRoom({
      type: "joinRoom",
      code: normalizeRoomCode(joinCode),
      name: joinName
    });
  }

  function startRoomDraw() {
    sendRoomMessage({ type: "startDraw" });
  }

  function drawRoomCard() {
    sendRoomMessage({ type: "drawCard" });
  }

  function chooseRoomRandomStarter() {
    sendRoomMessage({ type: "randomStarter" });
  }

  function submitBid(bid, blindNil = false) {
    if (room && !room.isHost) {
      sendRoomMessage({ type: "action", action: { type: "bid", bid, blindNil } });
    } else {
      setBid(bid, blindNil);
    }
  }

  function submitCard(cardId) {
    if (room && !room.isHost) {
      sendRoomMessage({ type: "action", action: { type: "playCard", cardId } });
    } else {
      playCard(cardId);
    }
  }

  async function copyRoomLink() {
    if (!room?.code) return;
    const link = `${window.location.origin}${window.location.pathname}?room=${room.code}`;
    try {
      await navigator.clipboard.writeText(link);
      setRoomError("Invite link copied.");
    } catch {
      setRoomError("Copy failed. Share this room code instead: " + room.code);
    }
  }

  function extendSession() {
    if (socketRef.current?.readyState !== WebSocket.OPEN) {
      setRoomError("Reconnect before extending the session.");
      return;
    }
    sendRoomMessage({ type: "extendSession", hours: sessionHours });
    setSessionPrompt(false);
  }

  function leaveRoom() {
    setShowShareOptions(false);
    setShowRoundScores(false);
    setRenaming(false);
    setSessionPrompt(false);
    resumeRef.current = null;
    setJoinCode(room?.code ?? "");
    setJoinName(room?.players[room.seatIndex]?.name ?? "");
    setPlayMode("join");
    clearTimeout(reconnectTimerRef.current);
    const socket = socketRef.current;
    if (socket?.readyState === WebSocket.OPEN) sendRoomMessage({ type: "pause" });
    roomReadyRef.current = false;
    socketRef.current = null;
    socket?.close();
    roomRef.current = null;
    roomSetupRef.current = null;
    setRoom(null);
    setGame(null);
    setRoomError("");
    setConfirmEnd(false);
  }

  function goHome() {
    setShowShareOptions(false);
    setShowRoundScores(false);
    if (room) { setSessionPrompt(true); return; }
    setGame(null);
    setDrawSetup(null);
    setPlayMode("local");
    setJoinCode("");
    setJoinName("");
    setError("");
    setRoomError("");
    setConfirmEnd(false);
    window.history.replaceState(null, "", window.location.pathname);
    window.scrollTo(0, 0);
  }

  function setBid(bid, blindNil = false, requestedPlayer = null) {
    setGame((current) => {
      if (!current || requestedPlayer !== null && current.bidIndex !== requestedPlayer) return current;
      if (bid > getMaxBidForPlayer(current, current.bidIndex)) return current;
      const next = structuredClone(current);
      next.players[next.bidIndex].bid = bid;
      next.players[next.bidIndex].blindNil = blindNil;
      next.bidReveal = false;
      if (next.players.every((player) => player.bid !== null)) {
        next.phase = "playing";
        next.turn = (next.dealer + 1) % next.players.length;
      } else {
        let nextBidder = (next.bidIndex + 1) % next.players.length;
        while (next.players[nextBidder].bid !== null) {
          nextBidder = (nextBidder + 1) % next.players.length;
        }
        next.bidIndex = nextBidder;
      }
      return next;
    });
  }

  function revealBidHand() {
    setGame((current) => current ? { ...current, bidReveal: true } : current);
  }

  function playCard(cardId, requestedPlayer = null) {
    setGame((current) => {
      if (requestedPlayer !== null && current.turn !== requestedPlayer) return current;
      const next = structuredClone(current);
      const player = next.players[next.turn];
      const index = player.hand.findIndex((card) => card.id === cardId);
      if (index < 0 || !canPlay(player.hand[index], player, next.trick, next.leadSuit)) return current;
      const [card] = player.hand.splice(index, 1);
      if (next.trick.length === 0) next.leadSuit = card.suit;
      next.trick.push({ playerIndex: next.turn, card });
      if (next.trick.length === next.players.length) {
        const historyEntry = createTrickHistoryEntry(
          next.trick,
          next.leadSuit,
          next.players,
          next.roundIndex,
          next.trickNumber
        );
        const winner = historyEntry.winnerIndex;
        next.trickHistory = [...(next.trickHistory ?? []), historyEntry];
        next.players[winner].tricks += 1;
        const winnerTeamIndex = next.players[winner].teamIndex;
        if (winnerTeamIndex !== null) {
          next.teams[winnerTeamIndex].setsWon = (next.teams[winnerTeamIndex].setsWon ?? 0) + 1;
        }
        next.lastWinner = winner;
        next.phase = "trickComplete";
      } else {
        next.turn = (next.turn + 1) % next.players.length;
      }
      return next;
    });
  }

  remoteActionRef.current = (playerIndex, action) => {
    if (action.type === "bid") setBid(action.bid, Boolean(action.blindNil), playerIndex);
    if (action.type === "playCard") playCard(action.cardId, playerIndex);
  };

  function nextRound() {
    setGame((current) => {
      if (current.roundCards >= current.maxCards) return { ...current, phase: "gameEnd" };
      const roundCards = Math.min(current.roundCards + 1, current.maxCards);
      const dealer = (current.dealer + 1) % current.players.length;
      return {
        ...current,
        ...dealRound(current.players, current.deckCount, roundCards, dealer, current.roundIndex + 1)
      };
    });
  }

  function newGame() {
    setShowShareOptions(false);
    setShowRoundScores(false);
    setRenaming(false);
    if (game?.phase === "gameEnd") {
      if (room && (!room.isHost || !roomReadyRef.current)) {
        setRoomError("Wait for the host to reconnect before starting a new game.");
        return;
      }
      startWithFirstPlayer({
        names: game.players.map(player => player.name),
        deckCount: game.deckCount,
        teamNames: game.teams.map(team => team.name),
        startingCards: game.startingCards ?? room?.settings?.startingCards ?? startingCards
      }, (game.firstPlayer + 1) % game.players.length);
      return;
    }
    if (room) { setSessionPrompt(true); return; }
    setGame(null);
    setDrawSetup(null);
    setError("");
    setConfirmEnd(false);
  }

  function savePlayerName(index, name) {
    if (room) {
      if (!roomReadyRef.current) { setRoomError("Reconnect before renaming a player."); return; }
      sendRoomMessage({ type: "renamePlayer", playerIndex: index, name });
    } else {
      setGame(current => renameGamePlayer(current, index, name));
    }
    setRenaming(false);
  }
  const renameDialog = renaming && game && <RenamePlayersDialog
    players={game.players} ownSeat={room && !room.isHost ? room.seatIndex : null}
    onSave={savePlayerName} onCancel={() => setRenaming(false)} />;

  const sessionControls = room && (
    <section className="session-controls" aria-label="Room session">
      <span>Seats reserved for {(room.reconnectGraceMs ?? 7_200_000) / 3_600_000} hours after disconnecting.</span>
      <button type="button" className="text-button" onClick={() => setSessionPrompt(true)}>Session options</button>
      {sessionPrompt && (
        <div className="modal-backdrop">
          <section className="confirm-dialog" role="dialog" aria-modal="true" aria-labelledby="session-title">
            <h2 id="session-title">Leave or extend your session?</h2>
            <p>Stay connected as long as you like. Extend the time reserved for disconnected players. If you leave, a computer covers your seat. Rejoin from this tab within the reconnect window to keep your name and seat.</p>
            <label htmlFor="session-hours">Reconnect window</label>
            <select id="session-hours" autoFocus value={sessionHours} onChange={(event) => setSessionHours(Number(event.target.value))}>
              {[2, 4, 8].map((hours) => <option key={hours} value={hours} disabled={hours * 3_600_000 < (room.reconnectGraceMs ?? 0)}>{hours} hours</option>)}
            </select>
            <div className="room-actions">
              <button type="button" className="text-button" onClick={() => setSessionPrompt(false)}>Keep playing</button>
              <button type="button" className="text-button" onClick={leaveRoom}>Leave room</button>
              <button type="button" className="primary-button" onClick={extendSession}>Extend session</button>
            </div>
          </section>
        </div>
      )}
    </section>
  );

  if (drawSetup) {
    return (
      <DrawFirstTurnView
        setup={drawSetup}
        onHome={goHome}
        onPickCard={pickFirstTurnCard}
        onPickRandom={pickRandomStarter}
        onCancel={() => setDrawSetup(null)}
      />
    );
  }

  function finishGame() {
    setGame((current) => current
      ? { ...current, phase: "gameEnd", endedEarly: current.phase !== "roundEnd" }
      : current);
    setConfirmEnd(false);
    setShowShareOptions(true);
  }

  if (room && !game) {
    return (
      <RoomLobbyView
        room={room}
        error={roomError}
        onHome={goHome}
        onDrawCard={drawRoomCard}
        onStartDraw={startRoomDraw}
        onRandomStarter={chooseRoomRandomStarter}
        onSwapTeams={(firstIndex, secondIndex) => sendRoomMessage({ type: "swapTeams", firstIndex, secondIndex })}
        onCopyLink={copyRoomLink}
        onLeave={() => setSessionPrompt(true)}
        sessionControls={sessionControls}
      />
    );
  }

  if (!game) {
    return (
      <div className="app-shell">
        <Header label={playMode === "local" ? "PASS & PLAY" : "ONLINE PLAY"} onHome={goHome} />
        <main>
          <section className="setup-view">
            <div className="intro">
              <p className="eyebrow">YOUR TABLE, YOUR RULES</p>
              <h1>A good hand.<br /><em>Better company.</em></h1>
              <p className="intro-copy">Set the table, deal the cards, and see who can read the room.</p>
            </div>
            <section className="setup-card" aria-labelledby="setup-title">
              <div className="section-heading">
                <div><p className="eyebrow">NEW GAME</p><h2 id="setup-title">Set up your table</h2></div>
                <span className="step-label">01 <span>/ 01</span></span>
              </div>
              {savedRoomSession && <button type="button" className="text-button" onClick={rejoinSavedRoom}>Rejoin {savedRoomSession.code} as {savedRoomSession.name ?? "your saved player"}</button>}
              <fieldset className="mode-choice play-mode-choice">
                <legend>Play mode</legend>
                <label>
                  <input type="radio" name="play-mode" checked={playMode === "local"} onChange={() => setPlayMode("local")} />
                  <span>Pass &amp; play</span>
                </label>
                <label>
                  <input type="radio" name="play-mode" checked={playMode === "create"} onChange={() => setPlayMode("create")} />
                  <span>Create online room</span>
                </label>
                <label>
                  <input type="radio" name="play-mode" checked={playMode === "join"} onChange={() => setPlayMode("join")} />
                  <span>Join a room</span>
                </label>
              </fieldset>
              {playMode === "join" ? (
                <section className="join-room-form" aria-label="Join an online room">
                  <label>
                    <span>Room code</span>
                    <input
                      value={joinCode}
                      placeholder="ABC234"
                      autoCapitalize="characters"
                      autoComplete="off"
                      aria-label="Room code"
                      onChange={(event) => setJoinCode(normalizeRoomCode(event.target.value))}
                    />
                  </label>
                  <label>
                    <span>Your name</span>
                    <input
                      value={joinName}
                      maxLength={18}
                      aria-label="Your name"
                      onChange={(event) => setJoinName(event.target.value)}
                    />
                  </label>
                  <p className="join-room-help">Enter the six-character code or paste the invite link.</p>
                  <button type="button" className="primary-button" onClick={joinOnlineRoom}>Join room <span>→</span></button>
                  <p className="error-message" role="alert">{roomError}</p>
                </section>
              ) : (
                <>
              <div className="players-heading">
                <label>Players <span className="subtle">(2, 3, 4, then even numbers to 14)</span></label>
                <span className="subtle">{names.length} {names.length === 1 ? "player" : "players"}</span>
              </div>
                  <label className="setting-control">
                    <span>{playMode === "create" ? "Total players, including you" : "Number of players"}</span>
                    <span className="select-wrap">
                      <select value={names.length} onChange={(event) => {
                        const count = Number(event.target.value);
                        setNames((current) => Array.from({ length: count }, (_, index) =>
                          current[index] ?? DEFAULT_NAMES[index] ?? `Player ${index + 1}`
                        ));
                      }}>
                        {PLAYER_COUNTS.map((count) => (
                          <option value={count} key={count}>{count} players{count === 2 && playMode === "create" ? " · you + 1 friend" : ""}</option>
                        ))}
                      </select>
                      <span className="select-arrow">⌄</span>
                    </span>
                  </label>
              {playMode === "create" && (
                  <p className="mode-note">Enter your name, then create the room to get an invite link. {names.length === 2 ? "Invite one friend to play together." : `Invite ${names.length - 1} friends to fill the remaining seats.`}</p>
              )}
              <div className="player-list">
                {(playMode === "create" ? names.slice(0, 1) : names).map((name, index) => (
                  <div className="player-input-wrap" key={index}>
                    <span className="player-number">{String(index + 1).padStart(2, "0")}</span>
                    <input
                      className="player-input"
                      maxLength={18}
                      aria-label={playMode === "create" ? "Your name" : `Player ${index + 1} name`}
                      value={name}
                      onChange={(event) => updateName(index, event.target.value)}
                    />
                    {teamMode && <span className={`team-assignment team-${index % 2}`}>{teamNames[index % 2]}</span>}
                  </div>
                ))}
              </div>
              {names.length >= 4 && (
                <fieldset className="mode-choice">
                  <legend>Scoring mode</legend>
                  <label>
                    <input
                      type="radio"
                      name="scoring-mode"
                      checked={scoringMode === "teams"}
                      onChange={() => setScoringMode("teams")}
                    />
                    <span>Alternating teams</span>
                  </label>
                  <label>
                    <input
                      type="radio"
                      name="scoring-mode"
                      checked={scoringMode === "individual"}
                      onChange={() => setScoringMode("individual")}
                    />
                    <span>Individual</span>
                  </label>
                </fieldset>
              )}
              {teamMode ? (
                <section className="teams-setup" aria-label="Team setup">
                  <div className="teams-heading">
                    <span>Teams</span>
                    <span className="subtle">Players alternate between teams</span>
                  </div>
                  <div className="team-name-list">
                    {teamNames.map((name, index) => (
                      <label className="team-name-row" key={index}>
                        <span className={`team-dot team-${index}`} />
                        <input
                          aria-label={`Team ${index + 1} name`}
                          value={name}
                          maxLength={18}
                          onChange={(event) => setTeamNames((current) =>
                            current.map((team, i) => i === index ? event.target.value : team)
                          )}
                        />
                      </label>
                    ))}
                  </div>
                  <p className="team-score-note">All teammates’ bids and tricks combine into one team contract. Only tricks above the combined bid count as team bags. Blind Nil is available when a team trails by 200 points.</p>
                </section>
              ) : (
                <p className="mode-note">
                  {names.length >= 4
                    ? "Individual scoring selected. Nil scores 0; sets won add bags only. Teams are also available for this player count."
                    : "Individual scoring for 2–3 players. Nil scores 0; sets won add bags only. Teams are available from 4 players."}
                </p>
              )}
              <div className="settings-grid">
                <label className="setting-control">
                  <span>Card sets</span>
                  <span className="select-wrap">
                    <select value={deckCount} onChange={(event) => setDeckCount(Number(event.target.value))}>
                      {[1, 2, 3, 4, 5, 6].map((count) => (
                        <option value={count} key={count}>{count} {count === 1 ? "set" : "sets"} · {count * 52} cards</option>
                      ))}
                    </select>
                    <span className="select-arrow">⌄</span>
                  </span>
                </label>
                <label className="setting-control">
                  <span>Starting cards each</span>
                  <span className="select-wrap">
                    <select value={Math.min(startingCards, maxCards)} onChange={(event) => setStartingCards(Number(event.target.value))}>
                      {Array.from({ length: maxCards }, (_, index) => index + 1).map((count) => (
                        <option value={count} key={count}>{count} {count === 1 ? "card" : "cards"}</option>
                      ))}
                    </select>
                    <span className="select-arrow">⌄</span>
                  </span>
                </label>
              </div>
              <div className="rule-note">
                <span className="note-icon">♠</span>
                <span><strong>Spades are always in play.</strong> Lead with a spade from the first trick. Identical duplicate cards tie; the later play wins.</span>
              </div>
              <div className="setup-footer">
                <span className="max-note">{getRoundPlan(Math.min(startingCards, maxCards), maxCards)}</span>
                <button
                  type="button"
                  className="primary-button"
                  onClick={playMode === "create" ? createOnlineRoom : startGame}
                >
                  {playMode === "create" ? "Create online room" : "Draw for first turn"} <span>→</span>
                </button>
              </div>
              <p className="error-message" role="alert">{error || roomError}</p>
                </>
              )}
            </section>
            <p className="fine-print">A pass-and-play card table for the people in the room.</p>
          </section>
        </main>
        <Footer />
      </div>
    );
  }

  const isGameEnd = game.phase === "gameEnd";
  const isRoundEnd = game.phase === "roundEnd";
  const activeIndex = game.phase === "bidding" ? game.bidIndex : game.turn;
  const activePlayer = game.players[activeIndex];
  const maxBid = getMaxBidForPlayer(game, activeIndex);
  const isMyTurn = !room || activeIndex === room.seatIndex;
  const handPlayer = room ? game.players[room.seatIndex] : activePlayer;
  const activeTeam = game.teams[activePlayer.teamIndex];
  const canBlindNil = Boolean(game.teams.length && activeTeam &&
    game.teams.some((team, index) => index !== activePlayer.teamIndex && team.score - activeTeam.score >= 200) &&
    !game.players.some((player) => player.teamIndex === activePlayer.teamIndex && player.blindNil));
  const hideHandForBlindChoice = game.phase === "bidding" && isMyTurn && canBlindNil && !game.bidReveal;
  const turnPlayer = game.phase === "bidding" || game.phase === "playing" ? activePlayer : null;
  const roundNumber = game.roundIndex;
  const winner = game.phase === "trickComplete" ? game.players[game.lastWinner] : null;
  const scoreEntries = getScoreEntries(game);

  if (isGameEnd) return (
    <div className="app-shell final-scorecard-page">
      <Header online={Boolean(room)} onHome={goHome} />
      <main>
        {sessionControls}
        {roomError && <p role="status">{roomError}</p>}
        <FinalScorecard
          game={game}
          onRename={() => setRenaming(true)}
          onNewGame={!room || room.isHost ? newGame : null}
          showShareOptions={showShareOptions}
          onDismissShareOptions={() => setShowShareOptions(false)}
        />
      </main>
      {renameDialog}
      <Footer />
    </div>
  );

  return (
    <div className="app-shell">
      <Header online={Boolean(room)} onHome={goHome} />
      <main>
        <section className="game-view">
          {sessionControls}
          {room && (roomError || room.players?.some((player) => player && !player.connected)) && (
            <p className="mode-note" role="status">{roomError || "A player is away. A computer plays their seat until they return."}</p>
          )}
          <div className="game-header">
            <div>
              <p className="eyebrow">{isGameEnd ? "GAME COMPLETE" : `ROUND ${String(roundNumber).padStart(2, "0")} · ${game.roundCards} CARDS`}</p>
              <h1>{isGameEnd ? "Final scores." : isRoundEnd ? "Round in the books." : "The table is yours."}</h1>
              {game.roundIndex === 1 && game.firstTurnCard && (
                <p className="first-turn-note">
                  First turn: {game.firstTurnName} drew {game.firstTurnCard.rank}{game.firstTurnCard.suit}
                  {game.firstTurnMethod === "draw-tie-random" ? " · random tie-break" : ""}.
                </p>
              )}
              {game.roundIndex === 1 && game.firstTurnMethod === "random" && (
                <p className="first-turn-note">First turn randomly selected: {game.firstTurnName}.</p>
              )}
            </div>
            <div className="game-header-actions">
              {turnPlayer && (
                <span className="turn-badge" aria-live="polite">
                  <small>{game.phase === "bidding" ? "BIDDING TURN" : "PLAY TURN"}</small>
                  <strong>{turnPlayer.name}</strong>
                </span>
              )}
              <button type="button" className="text-button" onClick={() => setShowRoundScores(true)}>Round scores ({game.scoreHistory?.length ?? 0})</button>
              <button type="button" className="text-button" onClick={() => setRenaming(true)}>Rename players</button>
              {!isGameEnd && (!room || room.isHost) && <button type="button" className="text-button" onClick={() => setConfirmEnd(true)}>Finish game</button>}
              {(!room || room.isHost) && <button type="button" className="text-button" onClick={newGame}>＋ New game</button>}
              {room && <button type="button" className="text-button" onClick={() => setSessionPrompt(true)}>Leave room</button>}
            </div>
          </div>
          <div className="game-layout">
            <aside className="score-card">
              <div className="card-title-row"><h2>Scoreboard</h2><span className="live-pill"><i /> {isGameEnd ? "FINAL" : "LIVE"}</span></div>
              <div className="score-round">{isGameEnd ? "FINAL SCORES" : game.teams.length ? `TEAM SCORES · ROUND ${roundNumber}` : `ROUND ${roundNumber} · ${game.roundCards} cards each`}</div>
              <div className="score-legend">
                <span>{game.teams.length ? "Team" : "Player"}</span>
                <span title="Current bid">Bid</span>
                <span title={game.teams.length ? "Sets won in the current game" : "Tricks taken this round"}>
                  {game.teams.length ? "Sets" : "Tricks"}
                </span>
                <span title="Bags carried forward; pending bags are shown during play">Bags</span>
                <span title="Completed-round score">Score</span>
                <span title="Completed score; updates when the round is scored">Live</span>
              </div>
              <div className="score-list">
                {scoreEntries.map((entry, index) => (
                  <div className={`score-row${entry.active ? " winner" : ""}`} key={`${entry.name}-${index}`}>
                    <span className={`score-name${entry.active ? " active" : ""}`} title={entry.members.join(", ")}>{entry.name}</span>
                    <span className="score-value bid-value" title="Combined team bid or individual bid">{entry.bid}</span>
                    <span
                      className="score-value"
                      title={game.teams.length ? "Sets won in the current game" : "Tricks taken this round"}
                    >
                      {game.teams.length ? entry.setsWon : entry.tricks}
                    </span>
                    <span className="score-value" title="Bags carried forward; pending bags are shown during play">{entry.bags}</span>
                    <span className="score-total" title="Score from completed rounds">{entry.score}</span>
                    <span className="score-live" title="Completed score; updates when the round is scored">{entry.liveScore ?? "—"}</span>
                  </div>
                ))}
              </div>
              <div className="score-footnote">{game.endedEarly
                ? "Game ended early. Final scores include completed rounds only."
                : game.teams.length
                ? "Non-Nil tricks count toward the contract. Regular Nil scores 0; sets won add bags only. Every 5 bags costs 50 points and removes those 5 bags. Live updates after the round is scored."
                : "Regular Nil scores 0; sets won add bags only. Every 5 bags costs 50 points and removes those 5 bags. Live updates after the round is scored."}</div>
              <RoundScoreHistory game={game} />
            </aside>
            <section className="table-area">
              <div className="table-meta">
                <span>{game.phase === "bidding" ? "BIDDING" : isRoundEnd || isGameEnd ? "ROUND COMPLETE" : `TRICK ${game.trickNumber} OF ${game.roundCards}`}</span>
                <span className="trump-label"><span>♠</span> SPADES ARE TRUMP</span>
              </div>
              {game.players.length > 4 && (
                <div className="group-table-heading">
                  <div aria-live="polite">
                    <strong>{turnPlayer ? `${turnPlayer.name}'s turn` : winner ? `${winner.name} wins` : "Round complete"}</strong>
                    <span>{game.players.length} players · {game.phase === "bidding"
                      ? `${game.players.filter((player) => player.bid !== null).length} bids placed`
                      : `${game.trick.length} cards played`} · Scroll to see every seat</span>
                  </div>
                  {turnPlayer && <button type="button" className="text-button" onClick={() => {
                    const seats = tableSeatsRef.current;
                    const activeSeat = seats?.querySelector(".player-seat.active");
                    if (activeSeat) seats.scrollTo({ top: activeSeat.offsetTop - (seats.clientHeight - activeSeat.offsetHeight) / 2 });
                  }}>Show turn</button>}
                </div>
              )}
              <div className={`felt-table${game.players.length > 4 ? " group-table" : ""}`}>
                <div className="table-glow" />
                <div className="table-center">
                  <span>♠</span>
                  <strong>{game.phase === "bidding" ? "PLACE YOUR BIDS"
                    : game.phase === "playing" ? `${game.trick.length} / ${game.players.length} CARDS`
                      : game.phase === "trickComplete" ? `${winner?.name} WINS`
                        : isGameEnd ? "FINAL SCORES" : "ROUND COMPLETE"}</strong>
                </div>
                <div className="table-seats" ref={tableSeatsRef} role="region" tabIndex={game.players.length > 4 ? 0 : undefined} aria-label="Player seats in seating order; scroll to see all players">
                  {game.players.map((player, index) => {
                    const playIndex = game.trick.findIndex((entry) => entry.playerIndex === index);
                    const played = game.trick[playIndex];
                    const isTurn = game.phase === "playing" && index === game.turn ||
                      game.phase === "bidding" && index === game.bidIndex;
                    return (
                      <div
                        key={index}
                        className={`player-seat${isTurn ? " active" : ""}`}
                        style={game.players.length <= 4 ? getSeatPosition(index, game.players.length) : { gridRow: Math.floor(index / 2) + 1, gridColumn: Math.floor(index / 2) % 2 ? 2 - index % 2 : index % 2 + 1 }}
                        aria-current={isTurn ? "true" : undefined}
                      >
                        <div className="seat-details">
                          <span className="seat-name" title={player.name}>{game.players.length > 4 && <b className="seat-number">{index + 1}. </b>}{player.name}{room?.seatIndex === index ? " (you)" : ""}</span>
                          {room && !room.players[index]?.connected && <span className="seat-tag">Computer{room.players[index]?.computer ? "" : " · covering"}</span>}
                          {game.teams.length > 0 && <span className={`seat-team team-${player.teamIndex}`}>{game.teams[player.teamIndex]?.name}</span>}
                          <span className="seat-tags" aria-label={`${player.name}: bid ${
                            player.bid === null ? "not set" : player.bid === 0 ? "Nil" : player.bid
                          }, sets won ${player.tricks}`}>
                            <span className="seat-tag bid-value" title="Current round bid">
                              Bid {player.bid === null ? "—" : player.bid === 0 ? "Nil" : player.bid}
                            </span>
                            <span className="seat-tag" title="Sets won this round">{player.tricks} won</span>
                          </span>
                          {game.players.length > 4 && <span className={`seat-status${isTurn ? " current" : ""}`}>
                            {isTurn ? "Turn to " + (game.phase === "bidding" ? "bid" : "play")
                              : played ? `Played #${playIndex + 1}`
                                : game.phase === "bidding" ? player.bid !== null ? "Bid placed" : "Waiting to bid"
                                  : game.phase === "playing" ? "Waiting to play" : "Ready"}
                          </span>}
                        </div>
                        {played
                          ? <PlayedCard card={played.card} winner={game.trick.length === game.players.length && index === game.lastWinner} showDeck={game.deckCount > 1} />
                          : <span className="seat-card-slot" aria-label="Waiting for card">·</span>}
                      </div>
                    );
                  })}
                </div>
              </div>
              <section className="action-panel">
                {game.phase === "bidding" && (
                  <div className="action-box">
                    {isMyTurn ? (
                      <>
                        <ActionInfo
                          icon="◉"
                          title={`Pass to ${activePlayer.name}`}
                          detail={game.teams.length
                            ? `Choose your bid. Team limit: ${game.roundCards} sets total; ${maxBid} remaining.`
                            : "Choose how many tricks you think you'll take."}
                        />
                        <BidControl
                          key={`${game.roundCards}-${game.bidIndex}`}
                          roundCards={game.roundCards}
                          maxBid={maxBid}
                          playerName={activePlayer.name}
                          canBlindNil={canBlindNil}
                          handRevealed={game.bidReveal}
                          onRevealHand={revealBidHand}
                          onBid={submitBid}
                        />
                      </>
                    ) : (
                      <ActionInfo icon="◉" title={`Waiting for ${activePlayer.name}`} detail="They are choosing their bid." />
                    )}
                  </div>
                )}
                {game.phase === "playing" && (
                  <div className="action-box">
                    {isMyTurn ? (
                      <>
                        <ActionInfo icon="♠" title={`Pass to ${activePlayer.name}`} detail={game.trick.length === 0 ? "Lead any card, including a spade." : `Follow ${game.leadSuit}; play any card if you can't follow.`} />
                        <span className="subtle">Select a card below</span>
                      </>
                    ) : (
                      <ActionInfo icon="♠" title={`Waiting for ${activePlayer.name}`} detail="They are choosing a card." />
                    )}
                  </div>
                )}
                {game.phase === "trickComplete" && (
                  <div className="action-box"><ActionInfo icon="✓" title={`${winner?.name} wins the trick`} detail="Next hand is coming up." /></div>
                )}
                {isRoundEnd && (
                  <div className="action-box">
                    <ActionInfo icon="✓" title="Round complete" detail={`Next round: ${Math.min(game.roundCards + 1, game.maxCards)} cards each.`} />
                    {room && !room.isHost
                      ? <span className="subtle">Waiting for the host to continue.</span>
                      : <button type="button" className="primary-button compact-button" onClick={nextRound}>{game.roundCards >= game.maxCards ? "Final scores" : "Next round"}</button>}
                  </div>
                )}
                {isGameEnd && (
                  <div className="action-box">
                    <ActionInfo
                      icon="♠"
                      title="That's the game"
                      detail={game.endedEarly ? "Final scores include completed rounds only." : "The highest score takes the table."}
                    />
                    {(!room || room.isHost) && <button type="button" className="primary-button compact-button" onClick={newGame}>Play again</button>}
                  </div>
                )}
              </section>
              <div className="hand-section">
                <div className="hand-heading"><span>{handPlayer.name.toUpperCase()}'S HAND</span><span>{hideHandForBlindChoice ? "HIDDEN FOR BLIND NIL" : (handPlayer.handCount ?? handPlayer.hand.length)} {(handPlayer.handCount ?? handPlayer.hand.length) === 1 ? "CARD" : "CARDS"}</span></div>
                <div className="hand-cards" tabIndex={0} role="region" aria-label="Your cards, four per row">
                  {hideHandForBlindChoice
                    ? <span className="empty-hand">Choose blind nil or reveal your cards to bid normally.</span>
                    : handPlayer.hand.length === 0
                    ? <span className="empty-hand">{isRoundEnd || isGameEnd ? "All cards played this round." : room && handPlayer.handCount > 0 ? "Your cards are private to your seat." : "No cards in hand."}</span>
                    : handPlayer.hand.map((card) => {
                      const legal = game.phase === "playing" && isMyTurn && canPlay(card, handPlayer, game.trick, game.leadSuit);
                      return (
                        <button
                          type="button"
                          className={`playing-card${isRed(card.suit) ? " red" : ""}`}
                          key={card.id}
                          disabled={!legal}
                          aria-label={`${card.rank} of ${suitName(card.suit)}${game.deckCount > 1 ? `, set ${card.deck + 1}` : ""}${legal ? "" : ", cannot play"}`}
                          onClick={() => submitCard(card.id)}
                        >
                          <small>{card.rank}</small><strong>{card.rank}</strong><span className="suit">{card.suit}</span>
                          {game.deckCount > 1 && <b className="deck-tag">#{card.deck + 1}</b>}
                        </button>
                      );
                    })}
                </div>
              </div>
              <section className="trick-history" aria-labelledby="trick-history-title">
                <div className="trick-history-heading">
                  <h2 id="trick-history-title">Set history</h2>
                  <span>{game.trickHistory?.length ?? 0} this round</span>
                </div>
                {game.trickHistory?.length
                  ? <ol className="trick-history-list">
                    {[...game.trickHistory].reverse().map((entry) => (
                      <li className="trick-history-entry" key={`${entry.roundNumber}-${entry.setNumber}`}>
                        <div className="trick-history-result">
                          <strong>Round {entry.roundNumber} · Set {entry.setNumber}</strong>
                          <span>{entry.winnerName} won</span>
                        </div>
                        <ol className="trick-sequence" aria-label={`Cards played in round ${entry.roundNumber}, set ${entry.setNumber}`}>
                          {entry.cards.map(({ playerName, card }, cardIndex) => (
                            <li
                              className={`trick-sequence-play${isRed(card.suit) ? " red" : ""}`}
                              key={`${cardIndex}-${card.id}`}
                              title={`${playerName} played ${card.rank} of ${suitName(card.suit)}${game.deckCount > 1 ? ` from set ${card.deck + 1}` : ""}`}
                            >
                              <span>{playerName}</span>
                              <strong>{card.rank}{card.suit}{game.deckCount > 1 ? ` #${card.deck + 1}` : ""}</strong>
                            </li>
                          ))}
                        </ol>
                      </li>
                    ))}
                  </ol>
                  : <p className="trick-history-empty">Completed sets from this round will appear here in play order.</p>}
              </section>
            </section>
          </div>
        </section>
      </main>
      {renameDialog}
      {showRoundScores && <RoundScoresDialog game={game} onClose={() => setShowRoundScores(false)} />}
      {confirmEnd && (
        <div className="modal-backdrop">
          <section className="confirm-modal" role="dialog" aria-modal="true" aria-labelledby="finish-game-title">
            <p className="eyebrow">FINAL SCORES</p>
            <h2 id="finish-game-title">Finish this game?</h2>
            <p>{game.phase === "roundEnd"
              ? "This round is complete, and its score is already included."
              : "Only completed rounds count. The current round will not be added to the scores."}</p>
            <div className="modal-actions">
              <button type="button" className="text-button" onClick={() => setConfirmEnd(false)}>Keep playing</button>
              <button type="button" className="primary-button compact-button" onClick={finishGame}>Finish game</button>
            </div>
          </section>
        </div>
      )}
      <Footer />
    </div>
  );
}

function Header({ online = false, label, onHome }) {
  return (
    <header className="topbar">
      <a
        className="brand"
        href="/"
        aria-label="Spades Table home"
        onClick={(event) => {
          event.preventDefault();
          onHome();
        }}
      >
        <span className="brand-mark">♠</span>
        <span>spades<span className="brand-light"> table</span></span>
      </a>
      <div className="topbar-right"><span className="local-badge"><span /> {label ?? (online ? "ONLINE ROOM" : "PASS & PLAY")}</span></div>
    </header>
  );
}

function DrawFirstTurnView({ setup, onHome, onPickCard, onPickRandom, onCancel }) {
  const playerIndex = setup.participants[setup.drawIndex];
  const playerName = setup.names[playerIndex];
  return (
    <div className="app-shell">
      <Header onHome={onHome} />
      <main>
        <section className="draw-view">
          <p className="eyebrow">DRAW FOR FIRST TURN</p>
          <h1>Who leads?</h1>
          <p className="draw-instructions">
            Pass to <strong>{playerName}</strong> to pick a card. Highest rank wins; spades break rank ties.
            Exact duplicate ties are decided randomly.
          </p>
          <div className={`draw-player-list${setup.participants.length > 8 ? " crowded" : ""}`}>
            {setup.participants.map((index) => {
              const card = setup.currentDraws[index];
              return (
                <div className={`draw-player${index === playerIndex ? " active" : ""}`} key={index}>
                  <span className="draw-player-name">{setup.names[index]}</span>
                  {card ? (
                    <div className={`drawn-card${isRed(card.suit) ? " red" : ""}`}>
                      <strong>{card.rank}</strong>
                      <span>{card.suit}</span>
                      {setup.deckCount > 1 && <small>#{card.deck + 1}</small>}
                    </div>
                  ) : <div className="draw-card-back"><span>♠</span></div>}
                </div>
              );
            })}
          </div>
          <div className="draw-actions">
            <button type="button" className="text-button" onClick={onCancel}>Back to setup</button>
            <button type="button" className="text-button" onClick={onPickRandom}>Choose random starter</button>
            <button type="button" className="primary-button" onClick={onPickCard}>Pick a card <span>♠</span></button>
          </div>
        </section>
      </main>
      <Footer />
    </div>
  );
}

function RoomLobbyView({ room, error, onHome, onDrawCard, onStartDraw, onRandomStarter, onCopyLink, onLeave, onSwapTeams, sessionControls }) {
  const playerCount = room.settings?.playerCount ?? room.players?.length ?? 0;
  const players = room.players ?? [];
  const connectedCount = players.filter((player) => player?.connected).length;
  const full = playerCount > 0 && connectedCount === playerCount;
  const hasDrawn = Boolean(room.draws?.[room.seatIndex]);
  const statusText = {
    connecting: "Connecting to the room…",
    lobby: full
      ? room.isHost
        ? "Everyone joined. Choose a starter method below to start the game."
        : "Everyone joined. Waiting for the host to start the game."
      : `Waiting for players · ${connectedCount} of ${playerCount} joined`,
    drawing: hasDrawn ? "Card drawn. Waiting for the other players…" : "Draw one card to decide who leads.",
    starting: "Starter selected. Dealing the first hand…",
    playing: "Game is syncing…",
    reconnecting: "Reconnecting to your room… Your seat is reserved for the selected reconnect window.",
    disconnected: "Connection lost. Check that the room server is running."
  }[room.status] ?? "Online room";
  return (
    <div className="app-shell">
      <Header online onHome={onHome} />
      <main>
        <section className="room-lobby-card">
          <p className="eyebrow">ONLINE ROOM · {room.status.toUpperCase()}</p>
          <h1>{room.isHost ? "Invite your players." : "You’re in the room."}</h1>
          {sessionControls}
          <p className="draw-instructions">{statusText}</p>
          {room.code && (
            <div className="room-invite">
              <span>ROOM CODE</span>
              <strong>{room.code}</strong>
              <button type="button" className="text-button" onClick={onCopyLink}>Copy invite link</button>
            </div>
          )}
          {room.settings?.teamNames?.length > 0 && <p className="team-score-note">{room.isHost && room.status === "lobby"
            ? "Choose your teams by swapping players below. Teams stay equal in size and seats always alternate."
            : "The host chooses teams before starting. Players sit in alternating team order."}</p>}
          <div className={`room-player-list${playerCount > 4 ? " large-lobby" : ""}`} aria-label="Room seats" tabIndex={playerCount > 4 ? 0 : undefined}>
            {Array.from({ length: playerCount }, (_, index) => {
              const player = players[index];
              const card = room.draws?.[index];
              return (
                <div className="room-player-row" key={index}>
                  <span className="room-seat-number">{String(index + 1).padStart(2, "0")}</span>
                  <span>{player ? `${player.name}${player.connected ? "" : " · reconnecting…"}` : "Waiting for a player…"}</span>
                  {room.settings.teamNames?.length > 0 && <span className={`seat-team team-${index % 2}`}>{room.settings.teamNames[index % 2]}</span>}
                  {index === room.seatIndex && <b>YOU</b>}
                  {room.isHost && room.status === "lobby" && room.settings.teamNames?.length === 2 && player?.connected && (
                    <select className="team-player-swap" value="" aria-label={`Swap ${player.name} to ${room.settings.teamNames[1 - index % 2]}`}
                      disabled={!players.some((other, otherIndex) => other?.connected && otherIndex % 2 !== index % 2)}
                      onChange={event => { if (event.target.value !== "") onSwapTeams(index, Number(event.target.value)); }}>
                      <option value="" disabled>Swap teams with…</option>
                      {players.map((other, otherIndex) => other?.connected && otherIndex % 2 !== index % 2
                        ? <option key={otherIndex} value={otherIndex}>{other.name} · {room.settings.teamNames[otherIndex % 2]}</option>
                        : null)}
                    </select>
                  )}
                  {card && <span className={`room-drawn-card${isRed(card.suit) ? " red" : ""}`}>{card.rank}{card.suit}</span>}
                </div>
              );
            })}
          </div>
          {room.isHost && room.status === "lobby" && (
            <div className="room-actions">
              <button type="button" className="text-button" disabled={!full} onClick={onRandomStarter}>Start with random player</button>
              <button type="button" className="primary-button" disabled={!full} onClick={onStartDraw}>Draw to choose first player <span>♠</span></button>
            </div>
          )}
          {room.status === "drawing" && !hasDrawn && (
            <div className="room-actions">
              <button type="button" className="primary-button" onClick={onDrawCard}>Draw your card <span>♠</span></button>
            </div>
          )}
          <p className="error-message" role="alert">{error}</p>
          <div className="room-actions room-leave-actions">
            <button type="button" className="text-button" onClick={onLeave}>Leave room</button>
          </div>
        </section>
      </main>
      <Footer />
    </div>
  );
}

function Footer() {
  return <footer className="site-footer"><span>♠</span> GOOD CARDS. GOOD COMPANY. <span>♠</span></footer>;
}

function ActionInfo({ icon, title, detail }) {
  return (
    <div className="action-info">
      <span className="action-icon">{icon}</span>
      <span className="action-copy"><strong>{title}</strong><span>{detail}</span></span>
    </div>
  );
}

function BidControl({ roundCards, maxBid = roundCards, playerName, onBid, canBlindNil, handRevealed, onRevealHand }) {
  const [bid, setBid] = useState(0);
  if (canBlindNil && !handRevealed) {
    return (
      <div className="blind-nil-choice">
        <p>Your team is at least 200 points behind. Choose Blind Nil before viewing your hand.</p>
        <button type="button" className="primary-button compact-button" onClick={() => onBid(0, true)}>Bid Blind Nil</button>
        <button type="button" className="text-button" onClick={onRevealHand}>View hand and bid normally</button>
      </div>
    );
  }
  return (
    <div className="action-actions">
      <select
        className="bid-select"
        aria-label={`${playerName}'s bid`}
        value={bid}
        onChange={(event) => setBid(Number(event.target.value))}
      >
        {Array.from({ length: maxBid + 1 }, (_, value) => (
          <option value={value} key={value}>{value === 0 ? "0 · Nil" : `${value} ${value === 1 ? "trick" : "tricks"}`}</option>
        ))}
      </select>
      <button type="button" className="primary-button compact-button" onClick={() => onBid(bid)}>Lock bid</button>
    </div>
  );
}

function PlayedCard({ card, winner, showDeck }) {
  return (
    <div className={`played-card${isRed(card.suit) ? " red" : ""}${winner ? " winning" : ""}`}>
      <strong>{card.rank}</strong><span>{card.suit}</span>
      {showDeck && <b className="deck-tag">#{card.deck + 1}</b>}
    </div>
  );
}

function getSeatPosition(index, count) {
  const angle = 2 * Math.PI * index / count - Math.PI / 2;
  return {
    left: `${50 + Math.cos(angle) * 35}%`,
    top: `${50 + Math.sin(angle) * 31}%`
  };
}

function isRed(suit) {
  return suit === "♥" || suit === "♦";
}

function suitName(suit) {
  return ({ "♠": "spades", "♥": "hearts", "♦": "diamonds", "♣": "clubs" })[suit];
}

export default App;

function RenamePlayersDialog({ players, ownSeat, onSave, onCancel }) {
  const [index, setIndex] = useState(ownSeat ?? 0);
  const [name, setName] = useState(players[ownSeat ?? 0].name);
  const dialogRef = useRef(null);
  const inputRef = useRef(null);
  useLayoutEffect(() => {
    const dialog = dialogRef.current;
    dialog.showModal();
    inputRef.current.focus();
    inputRef.current.select();
    return () => dialog.close();
  }, []);
  return createPortal(
    <dialog ref={dialogRef} className="confirm-dialog rename-dialog" aria-labelledby="rename-title"
      onCancel={event => { event.preventDefault(); onCancel(); }}>
      <form onSubmit={event => { event.preventDefault(); if (name.trim()) onSave(index, name.trim()); }}>
        <h2 id="rename-title">Rename a player</h2>
        <p>Scores and bags stay with the same seat. Recorded rounds will show the updated name.</p>
        <label htmlFor="rename-seat">Player</label>
        <select id="rename-seat" value={index} onChange={event => {
          const next = Number(event.target.value);
          setIndex(next);
          setName(players[next].name);
          inputRef.current.focus();
        }}>
          {players.map((player, i) => (ownSeat == null || ownSeat === i) && <option key={i} value={i}>{i + 1}. {player.name}</option>)}
        </select>
        <label htmlFor="rename-name">New name</label>
        <input ref={inputRef} id="rename-name" autoFocus autoComplete="off" required maxLength={18} value={name} onChange={event => setName(event.target.value)} />
        <div className="room-actions">
          <button type="button" className="text-button" onClick={onCancel}>Cancel</button>
          <button type="submit" className="primary-button compact-button" disabled={!name.trim()}>Save name</button>
        </div>
      </form>
    </dialog>, document.body
  );
}
