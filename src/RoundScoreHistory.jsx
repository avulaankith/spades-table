import { useId, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { getGameStatistics } from './gameStatistics.js';
import { blindBidRuleLabel } from './blindBidRules.js';

export default function RoundScoreHistory({ game }) {
  const titleId = useId();
  const [selectedNumber, setSelectedNumber] = useState(null);
  const rounds = game.scoreHistory ?? [];
  const index = selectedNumber === null ? rounds.length - 1 : Math.max(0, rounds.findIndex(round => round.roundNumber === selectedNumber));
  const round = rounds[index];
  return <section className="round-scores" aria-labelledby={titleId}>
    <h2 id={titleId}>Round breakdown</h2>
    {!round ? <p>Scores will appear after the first completed round.</p> : <>
      <div className="round-picker">
        <button type="button" className="text-button" aria-label="Previous round" disabled={index === 0} onClick={() => setSelectedNumber(rounds[index - 1].roundNumber)}>←</button>
        <label>Review round<select value={round.roundNumber} onChange={event => setSelectedNumber(Number(event.target.value))}>
          {rounds.map(item => <option key={item.roundNumber} value={item.roundNumber}>Round {item.roundNumber} · {item.cards} {item.cards === 1 ? 'card' : 'cards'}</option>)}
        </select></label>
        <button type="button" className="text-button" aria-label="Next round" disabled={index === rounds.length - 1} onClick={() => setSelectedNumber(index + 1 === rounds.length - 1 ? null : rounds[index + 1].roundNumber)}>→</button>
      </div>
      <p>Score changes include bag penalties. Totals are recorded at the end of this round.</p>
      <div className="round-result-grid" aria-label={`Round ${round.roundNumber} results`}>
        {round.entries.map((entry, i) => <article className="round-result-card" key={i}>
          <header><strong>{entry.name}</strong><span className={entry.points < 0 ? 'round-loss' : 'round-gain'}>{entry.points > 0 ? '+' : ''}{entry.points}</span></header>
          <p className="round-result-total">Total {entry.score} <small>was {entry.previousScore ?? entry.score - entry.points}</small></p>
          <dl>
            <div><dt>Bid</dt><dd>{entry.bid ?? '—'}{entry.blindBid ? entry.blindBidTotal !== undefined ? ` (${entry.blindBidTotal} blind ×2)` : ' ×2' : ''}</dd></div>
            <div><dt>Wins</dt><dd>{entry.tricks ?? '—'}</dd></div>
            <div><dt>Bags added</dt><dd>{entry.bagsAdded ?? '—'}</dd></div>
            <div><dt>Bags left</dt><dd>{entry.bags ?? '—'}</dd></div>
          </dl>
          <footer>{entry.bid > 0 && Number.isFinite(entry.tricks) ? entry.tricks >= entry.bid ? 'Contract made' : 'Contract missed' : 'Contract not recorded'}{entry.bagsRemoved ? ` · −${entry.bagsRemoved * 10} bag penalty` : ''}</footer>
        </article>)}
      </div>
    </>}
  </section>;
}

export function GameStatistics({ game }) {
  const rows = getGameStatistics(game);
  return <section className="game-statistics" aria-label="Standings and game statistics">
    <h2>Standings & stats</h2>
    <p>{game.scoreHistory?.length ?? 0} completed rounds · Scores settle at the end of each round. Wins include completed tricks.</p>
    <div className="stats-grid">{rows.map(row => <article className="stats-card" key={row.index}>
      <header><strong>{row.name}</strong><span>{row.score}<small>points</small></span></header>
      <dl>
        <div><dt>Wins</dt><dd>{row.wins}</dd></div><div><dt>Bags carried</dt><dd>{row.bags}</dd></div>
        <div><dt>Contracts made</dt><dd>{row.made} / {row.contracts}</dd></div><div><dt>Contracts missed</dt><dd>{row.missed}</dd></div>
        <div><dt>Blind bids made</dt><dd>{row.blindMade} / {row.blindContracts}</dd></div><div><dt>Bag penalties</dt><dd>{row.penalties ? `−${row.penalties}` : 0}</dd></div>
      </dl>
    </article>)}</div>
    {game.teams.length > 0 && <details className="player-stats"><summary>Player wins · {game.players.length} players</summary>
      <ul>{game.players.map((player,i) => <li key={i}><span>{player.name}<small>{game.teams[player.teamIndex]?.name}</small></span><strong>{player.setsWon ?? 0} wins</strong></li>)}</ul>
    </details>}
    <p>{blindBidRuleLabel(game)}</p>
  </section>;
}

export function RoundScoresDialog({ game, onClose }) {
  const dialogRef = useRef(null);
  useLayoutEffect(() => {
    const dialog = dialogRef.current;
    dialog.showModal();
    return () => dialog.close();
  }, []);
  return createPortal(
    <dialog ref={dialogRef} className="confirm-dialog round-history-dialog" aria-label="Scores and statistics"
      onCancel={event => { event.preventDefault(); onClose(); }}>
      <div className="round-history-dialog-actions"><h1>Scores & stats</h1><button type="button" autoFocus className="text-button" onClick={onClose}>Back to game</button></div>
      <GameStatistics game={game} />
      <RoundScoreHistory game={game} />
    </dialog>, document.body
  );
}
