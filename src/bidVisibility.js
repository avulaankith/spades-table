import { isBlindBidAllowed } from "./gameLogic.js";

export function isBidHandHidden(game, playerIndex) {
  const player = game?.players[playerIndex];
  if (!player || game.phase !== "bidding" || !isBlindBidAllowed(game)) return false;
  if (game.teams.length) {
    const team = game.teams[player.teamIndex];
    return team?.bid == null && game.bidRevealedTeamIndex !== player.teamIndex;
  }
  return player.bid === null && !(game.bidIndex === playerIndex && game.bidReveal);
}
