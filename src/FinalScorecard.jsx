import { useEffect, useState } from "react";
import { scorecardData, scorecardText, scorecardImage } from "./scorecard.js";
import RoundScoreHistory from "./RoundScoreHistory.jsx";

export default function FinalScorecard({ game, onRename, onNewGame, onViewCards, showShareOptions = false, onDismissShareOptions }) {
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
      onDismissShareOptions?.();
    } catch (error) {
      if (error.name !== "AbortError") setStatus("Sharing wasn’t available. Try Download image or Copy scores.");
    }
  }
  async function copy() {
    try {
      await navigator.clipboard.writeText(scorecardText(game));
      setStatus("Scores copied. Paste them into your group chat.");
      onDismissShareOptions?.();
    }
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
    onDismissShareOptions?.();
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
      <p>{onNewGame ? "Play another game with the same players and teams?" : "Waiting for the host to start a new game with the same players."}</p>
      <div className="scorecard-actions">
        <button type="button" className="primary-button compact-button" onClick={share}>Share scorecard</button>
        <button type="button" className="text-button" disabled={!file} onClick={download}>Download image</button>
        <button type="button" className="text-button" onClick={copy}>Copy scores</button>
        <button type="button" className="text-button" onClick={() => window.print()}>Print / PDF</button>
        <button type="button" className="text-button" onClick={onViewCards}>View cards from last round</button>
        <button type="button" className="text-button" onClick={onRename}>Rename players</button>
        {onNewGame && <button type="button" className="text-button" onClick={onNewGame}>New game with same players</button>}
      </div>
      {!showShareOptions && <p className="scorecard-status" role="status">{status}</p>}
      {showShareOptions && (
        <div className="modal-backdrop">
          <section className="confirm-modal share-options" role="dialog" aria-modal="true" aria-labelledby="share-options-title">
            <p className="eyebrow">GAME FINISHED</p>
            <h2 id="share-options-title">Play again with the same players?</h2>
            {onNewGame && <button type="button" className="primary-button compact-button" onClick={onNewGame}>Start new game</button>}
            <p>Choose how you’d like to share the final scores.</p>
            <div className="share-options-actions">
              <button type="button" autoFocus className="primary-button compact-button" onClick={share}>Share scorecard</button>
              <button type="button" className="text-button" onClick={copy}>Copy scores</button>
              <button type="button" className="text-button" disabled={!file} onClick={download}>
                {file ? "Download image" : "Preparing image…"}
              </button>
              <button type="button" className="text-button" onClick={() => {
                onDismissShareOptions?.();
                window.print();
              }}>Print / PDF</button>
            </div>
            <p className="share-options-status" role="status">{status}</p>
            <button type="button" className="text-button share-options-dismiss" onClick={onDismissShareOptions}>Not now</button>
          </section>
        </div>
      )}
      <div className="scorecard-table-wrap" tabIndex={0} role="region" aria-label="Final standings">
        <table className="standings-table">
          <thead><tr><th scope="col">Place</th><th scope="col">{game.teams.length ? "Team / players" : "Player"}</th><th scope="col">Score</th><th scope="col">Bags</th></tr></thead>
          <tbody>{ranked.map(entry => (
            <tr key={entry.index} className={entry.score === winners[0]?.score && hasScores ? "scorecard-winner" : ""}>
              <td className="scorecard-place">{1 + ranked.filter(other => other.score > entry.score).length}</td>
              <th scope="row">{entry.name}{entry.members && <small>{entry.members}</small>}</th>
              <td className="standings-score"><strong>{entry.score}</strong></td><td>{entry.bags}</td>
            </tr>
          ))}</tbody>
        </table>
      </div>
      <RoundScoreHistory game={game} />
    </section>
  );
}
