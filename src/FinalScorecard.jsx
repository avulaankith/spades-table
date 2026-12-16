import { useEffect, useState } from "react";
import { scorecardData, scorecardText, scorecardImage } from "./scorecard.js";

export default function FinalScorecard({ game, onRename, onNewGame }) {
  const { ranked, winners, rounds, note } = scorecardData(game);
  const [file, setFile] = useState(null);
  const [status, setStatus] = useState("");
  useEffect(() => {
    let active = true;
    setFile(null);
    scorecardImage(game).then(value => { if (active) setFile(value); }).catch(() => {
      if (active) setStatus("Image export is unavailable. You can copy the scores or print them instead.");
    });
    return () => { active = false; };
  }, [game]);
  async function share() {
    try {
      if (!navigator.share) return await copy();
      if (file && navigator.canShare?.({ files: [file] })) {
        await navigator.share({ title: "Spades Table scorecard", files: [file] });
      } else {
        await navigator.share({ title: "Spades Table scorecard", text: scorecardText(game) });
      }
      setStatus("Scorecard shared.");
    } catch (error) {
      if (error.name !== "AbortError") setStatus("Sharing wasn’t available. Try Download image or Copy scores.");
    }
  }
  async function copy() {
    try { await navigator.clipboard.writeText(scorecardText(game)); setStatus("Scores copied. Paste them into your group chat."); }
    catch { setStatus("Copy wasn’t available. Try Download image or Print / PDF."); }
  }
  function download() {
    if (!file) return;
    const url = URL.createObjectURL(file);
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = file.name;
    anchor.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    setStatus("Scorecard image downloaded.");
  }
  const hasScores = rounds.length || ranked.some(entry => entry.score !== 0 || entry.bags !== 0);
  return (
    <section className="final-scorecard" aria-labelledby="scorecard-title">
      <div className="scorecard-heading">
        <p className="eyebrow">♠ SPADES TABLE · FINAL SCORECARD</p>
        <h1 id="scorecard-title">{!hasScores ? "No completed rounds yet." : winners.length > 1 ? "A shared victory." : `${winners[0]?.name} wins!`}</h1>
        {hasScores && winners.length > 1 && <p>{winners.map(entry => entry.name).join(" · ")}</p>}
        <p>{note}</p>
      </div>
      <div className="scorecard-actions">
        <button type="button" className="primary-button compact-button" onClick={share}>Share scorecard</button>
        <button type="button" className="text-button" disabled={!file} onClick={download}>Download image</button>
        <button type="button" className="text-button" onClick={copy}>Copy scores</button>
        <button type="button" className="text-button" onClick={() => window.print()}>Print / PDF</button>
        <button type="button" className="text-button" onClick={onRename}>Rename players</button>
        {onNewGame && <button type="button" className="text-button" onClick={onNewGame}>New game</button>}
      </div>
      <p className="scorecard-status" role="status">{status}</p>
      <div className="scorecard-table-wrap" tabIndex={0} role="region" aria-label="Final standings">
        <table>
          <thead><tr><th scope="col">Place</th><th scope="col">{game.teams.length ? "Team / players" : "Player"}</th><th scope="col">Score</th><th scope="col">Bags</th></tr></thead>
          <tbody>{ranked.map(entry => (
            <tr key={entry.index} className={entry.score === winners[0]?.score && hasScores ? "scorecard-winner" : ""}>
              <td>{1 + ranked.filter(other => other.score > entry.score).length}</td>
              <th scope="row">{entry.name}{entry.members && <small>{entry.members}</small>}</th>
              <td><strong>{entry.score}</strong></td><td>{entry.bags}</td>
            </tr>
          ))}</tbody>
        </table>
      </div>
      <h2>Round-by-round scores</h2>
      <p>Each cell shows the round’s change and the total after it. Penalties are included; bags carry separately.</p>
      {rounds.length ? <div className="scorecard-table-wrap" tabIndex={0} role="region" aria-label="Scores by round">
        <table>
          <thead><tr><th scope="col">Round</th>{(game.teams.length ? game.teams : game.players).map((entry, index) => <th scope="col" key={index}>{entry.name}</th>)}</tr></thead>
          <tbody>{rounds.map(round => <tr key={round.roundNumber}>
            <th scope="row">{round.roundNumber}<small>{round.cards} cards</small></th>
            {round.entries.map((entry, index) => <td key={index}><strong>{entry.points > 0 ? "+" : ""}{entry.points}</strong><small>Total {entry.score} · {entry.bags % 5} bags{entry.bagsRemoved ? ` · ${entry.bagsRemoved} used for penalty` : ""}</small></td>)}
          </tr>)}</tbody>
        </table>
      </div> : <p>No recorded rounds to display.</p>}
    </section>
  );
}
