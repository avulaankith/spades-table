import { winningPlayer } from "./gameLogic.js";

const SUIT_NAMES = { "♠": "Spades", "♥": "Hearts", "♦": "Diamonds", "♣": "Clubs" };

export function getTrickStatus(game) {
  if (!game || !["playing", "trickComplete", "roundEnd"].includes(game.phase)) return null;
  const trick = game.trick ?? [];
  const leadSuit = trick[0]?.card.suit ?? null;
  const playerIndex = trick.length ? winningPlayer(trick, leadSuit) : null;
  const play = trick.find(entry => entry.playerIndex === playerIndex);
  const player = playerIndex === null ? null : game.players[playerIndex];
  const team = player ? game.teams?.[player.teamIndex] : null;
  return {
    leadSuit,
    leadSuitName: SUIT_NAMES[leadSuit] ?? null,
    playerIndex,
    playerName: player?.name ?? null,
    teamName: team?.name ?? null,
    card: play?.card ?? null,
    complete: game.phase !== "playing",
    cardsPlayed: trick.length,
    playerCount: game.players.length
  };
}
