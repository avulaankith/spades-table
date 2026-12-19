import { useId, useLayoutEffect, useRef } from "react";
import { createPortal } from "react-dom";

export default function RoundScoreHistory({ game }) {
  const titleId = useId();
  const rounds = game.scoreHistory ?? [];
  const teamGame = game.teams.length > 0;
  if (teamGame) return (
    <section className="round-scores team-round-scores" aria-labelledby={titleId}>
      <h2 id={titleId}>Round scores</h2>
      <p>Round points and running totals. Bag penalties are already included.</p>
      {rounds.length ? <div className="team-round-scroll" tabIndex={0} role="region" aria-label="Team scores by round">
        <table className="team-round-table">
          <thead><tr><th scope="col">Round</th>{game.teams.map((team, index) => <th scope="col" key={index}>{team.name}</th>)}</tr></thead>
          <tbody>{rounds.map(round => <tr key={round.roundNumber}>
            <th scope="row">{round.roundNumber}<small>{round.cards} {round.cards === 1 ? "card" : "cards"}</small></th>
            {game.teams.map((_, index) => {
              const entry = round.entries[index];
              return <td key={index}>{entry ? <>
                <strong className={entry.points < 0 ? "round-loss" : "round-gain"}>{entry.points > 0 ? "+" : ""}{entry.points}</strong>
                <span className="team-round-total">Total {entry.score}</span>
                <small>Bid {entry.bid ?? "—"}{entry.blindBid ? " ×2" : ""} · Wins {entry.tricks ?? "—"}</small>
                <small>Bags {entry.bags ?? "—"}{entry.bagsRemoved ? ` · −${entry.bagsRemoved * 10} penalty` : ""}</small>
              </> : "—"}</td>;
            })}
          </tr>)}</tbody>
        </table>
      </div> : <p>Scores will appear after the first completed round.</p>}
    </section>
  );
  return (
    <section className="round-scores" aria-labelledby={titleId}>
      <h2 id={titleId}>Round scores</h2>
      <p>{rounds.length} completed {rounds.length === 1 ? "round" : "rounds"}. Rows show the bid, wins, bags, and score change. Penalties are included.</p>
      {rounds.length ? <>
        <p className="round-history-hint">Scroll sideways to see all round details.</p>
        <div className="round-history-scroll" tabIndex={0} role="region" aria-label="Round-by-round bids, wins, bags, and score changes">
          <table className="round-history-table">
            <thead><tr>
              <th scope="col">Round</th>
              <th scope="col">{teamGame ? "Team" : "Player"}</th>
              <th scope="col">Bid</th>
              <th scope="col">Wins</th>
              <th scope="col">Bags{teamGame && <small>add / pen / left</small>}</th>
              <th scope="col">Score change</th>
            </tr></thead>
            <tbody>{rounds.map(round => round.entries.map((entry, index) => (
              <tr key={`${round.roundNumber}-${index}`}>
                {(!teamGame || index === 0) && (
                  <td rowSpan={teamGame ? round.entries.length : undefined}>
                    Round {round.roundNumber}<small>{round.cards} {round.cards === 1 ? "card" : "cards"}</small>
                  </td>
                )}
                <th scope="row">{entry.name}</th>
                <td>
                  {entry.bid == null ? "—" : entry.bid === 0 ? "No additional bid" : entry.bid}
                  {entry.blindBid && <small>Blind · double if made</small>}
                </td>
                <td>{entry.tricks ?? "—"}</td>
                <td>
                  {teamGame
                    ? `${entry.bagsAdded == null ? "—" : `+${entry.bagsAdded}`} / ${entry.bagsRemoved == null ? "—" : entry.bagsRemoved} / ${entry.bags ?? "—"}`
                    : entry.bagsAdded == null ? "—" : `+${entry.bagsAdded} added`}
                  {!teamGame && <small>
                    {entry.bagsRemoved ? `${entry.bagsRemoved} penalized · ` : ""}
                    {entry.bags == null ? "remainder unavailable" : `${entry.bags} left`}
                  </small>}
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
