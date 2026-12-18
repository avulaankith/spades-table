import { useId, useLayoutEffect, useRef } from "react";
import { createPortal } from "react-dom";

export default function RoundScoreHistory({ game }) {
  const titleId = useId();
  const rounds = game.scoreHistory ?? [];
  return (
    <section className="round-scores" aria-labelledby={titleId}>
      <h2 id={titleId}>Round scores</h2>
      <p>{rounds.length} completed {rounds.length === 1 ? "round" : "rounds"}. Each row shows the bid, sets won, bags, score change, and score before → after. Penalties are included.</p>
      {rounds.length ? <>
        <p className="round-history-hint">Scroll sideways to see all round details.</p>
        <div className="round-history-scroll" tabIndex={0} role="region" aria-label="Round-by-round bids, sets, bags, and score changes">
          <table className="round-history-table">
            <thead><tr>
              <th scope="col">Round</th>
              <th scope="col">{game.teams.length ? "Team" : "Player"}</th>
              <th scope="col">Bid</th>
              <th scope="col">Sets won</th>
              <th scope="col">Bags</th>
              <th scope="col">Score change</th>
            </tr></thead>
            <tbody>{rounds.flatMap(round => round.entries.map((entry, index) => (
              <tr key={`${round.roundNumber}-${index}`}>
                <td>Round {round.roundNumber}<small>{round.cards} {round.cards === 1 ? "card" : "cards"}</small></td>
                <th scope="row">{entry.name}</th>
                <td>
                  {entry.bid == null ? "—" : entry.bid === 0 ? entry.blindNil ? "Blind Nil" : "Nil" : entry.bid}
                  {entry.blindNil && entry.bid > 0 && <small>+ Blind Nil</small>}
                </td>
                <td>{entry.tricks ?? "—"}</td>
                <td>
                  {entry.bagsAdded == null ? "—" : `+${entry.bagsAdded} added`}
                  <small>
                    {entry.bagsRemoved ? `${entry.bagsRemoved} penalized · ` : ""}
                    {entry.bags == null ? "remainder unavailable" : `${entry.bags} left`}
                  </small>
                </td>
                <td>
                  <strong className={entry.points < 0 ? "round-loss" : "round-gain"}>{entry.points > 0 ? "+" : ""}{entry.points}</strong>
                  <small>{entry.previousScore ?? entry.score - entry.points} → {entry.score}</small>
                </td>
              </tr>
            )))}</tbody>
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
