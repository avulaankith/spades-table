import { getTrickStatus } from './trickStatus.js';

export default function MobileGameDock({ game, isMyTurn, isSpectator, connected, onScores }) {
  const status = getTrickStatus(game);
  const player = game.players[game.phase === 'bidding' ? game.bidIndex : game.turn];
  const bidding = game.phase === 'bidding';
  const acting = bidding || game.phase === 'playing';
  const title = !connected ? 'Reconnecting… Your seat is reserved.'
    : acting ? `${player.name} · ${isMyTurn && !isSpectator ? "Your turn to" : "Waiting to"} ${bidding ? "bid" : "play"}`
      : game.phase === 'trickComplete' ? 'Trick complete' : 'Round complete';
  const jump = id => {
    const target = document.getElementById(id);
    target?.scrollIntoView({ block: 'start', behavior: 'auto' });
    target?.focus({ preventScroll: true });
  };
  return <nav className="mobile-game-dock" aria-label="Game shortcuts">
    <div className="dock-status" role="status"><strong>{title}</strong>
      {status && <span>{status.leadSuit ? `Follow ${status.leadSuit} ${status.leadSuitName}` : 'Lead any suit'}
        {status.card && ` · High ${status.card.rank}${status.card.suit} · ${status.playerName}${status.teamName ? ` (${status.teamName})` : ''}`}</span>}
    </div>
    <div className="dock-buttons">
      <button type="button" onClick={() => jump('game-table')}>Table</button>
      {!isSpectator && <button type="button" className={isMyTurn && connected ? 'dock-primary' : ''}
        onClick={() => jump(bidding || game.phase === 'roundEnd' ? 'turn-controls' : 'player-hand')}>{bidding ? 'Bid' : game.phase === 'roundEnd' ? 'Next round' : 'My cards'}</button>}
      <button type="button" onClick={onScores}>Scores</button>
    </div>
  </nav>;
}
