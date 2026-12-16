import { useId, useLayoutEffect, useRef } from "react";
import { createPortal } from "react-dom";

export default function RoundScoreHistory({ game }) {
  const titleId = useId();
  const rounds = game.scoreHistory ?? [];
  const entries = game.teams.length ? game.teams : game.players;
  return (
    <section className="round-scores" aria-labelledby={titleId}>
      <h2 id={titleId}>Round scores</h2>
      <p>{rounds.length} completed {rounds.length === 1 ? "round" : "rounds"}. Each cell shows the round’s points and the score before → after. Penalties are included.</p>
      {rounds.length ? <>
        <p className="round-history-hint">Scroll sideways to see every {game.teams.length ? "team" : "player"}.</p>
        <div className="round-history-scroll" tabIndex={0} role="region" aria-label="Scores for all completed rounds">
          <table className="round-history-table">
            <thead><tr><th scope="col">Round</th>{entries.map((entry, index) => <th key={index} scope="col">{entry.name}</th>)}</tr></thead>
            <tbody>{rounds.map(round => <tr key={round.roundNumber}>
              <th scope="row">Round {round.roundNumber}<small>{round.cards} cards</small></th>
              {round.entries.map((entry, index) => <td key={index}>
                <strong className={entry.points < 0 ? "round-loss" : "round-gain"}>{entry.points > 0 ? "+" : ""}{entry.points}</strong>
                <span>{entry.previousScore ?? entry.score - entry.points} → {entry.score}</span>
                <small>{entry.bags % 5} bags left{entry.bagsRemoved ? ` · ${entry.bagsRemoved} used for penalty` : ""}</small>
              </td>)}
            </tr>)}</tbody>
          </table>
        </div>
      </> : <p>Scores will appear after the first completed round.</p>}
    </section>
  );
}

export function RoundScoresDialog({ game, onClose }) {
  const dialogRef = useRef(null);
  useLayoutEffect(() => {
    const dialog = dialogRef.current;
    dialog.showModal();
    return () => dialog.close();
  }, []);
  return createPortal(
    <dialog ref={dialogRef} className="confirm-dialog round-history-dialog" aria-label="Round score history"
      onCancel={event => { event.preventDefault(); onClose(); }}>
      <div className="round-history-dialog-actions"><button type="button" autoFocus className="text-button" onClick={onClose}>Back to game</button></div>
      <RoundScoreHistory game={game} />
    </dialog>, document.body
  );
}
