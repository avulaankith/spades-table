import { useId, useLayoutEffect, useRef } from "react";
import { createPortal } from "react-dom";

export default function GameRulesDialog({ onClose }) {
  const titleId = useId();
  const dialogRef = useRef(null);

  useLayoutEffect(() => {
    const dialog = dialogRef.current;
    dialog.showModal();
    return () => dialog.close();
  }, []);

  return createPortal(
    <dialog
      ref={dialogRef}
      className="confirm-dialog rules-dialog"
      aria-labelledby={titleId}
      onCancel={(event) => {
        event.preventDefault();
        onClose();
      }}
    >
      <div className="rules-dialog-heading">
        <div>
          <p className="eyebrow">QUICK REFERENCE</p>
          <h2 id={titleId}>Spades rules</h2>
        </div>
        <button type="button" className="text-button" autoFocus onClick={onClose}>Close</button>
      </div>
      <div className="rules-dialog-content">
        <section>
          <h3>Players, cards, and turns</h3>
          <ul>
            <li>Play with 2, 3, 4, 6, 8, 10, 12, 14, or 16 players and 1–6 standard 52-card decks. Choose a starting hand; each round adds one card until the maximum deal.</li>
            <li>Draw a card to choose who starts: highest rank wins, suits break rank ties, and exact duplicate ties are random. You can also choose a random starter.</li>
            <li>Spades are trump and may be led from the first trick. Follow the suit led if you can. The highest spade wins; if no spade is played, the highest card of the led suit wins. The trick winner leads next. Identical duplicate cards tie, with the later play winning.</li>
          </ul>
        </section>
        <section>
          <h3>Bids and scoring</h3>
          <ul>
            <li>With 2–3 players, scoring is individual. From 4 players, choose individual scoring or two equal teams seated in alternating order.</li>
            <li>A successful bid earns 10 points per bid trick. A missed bid loses 10 points per bid trick. Tricks above the bid earn no points; each is one bag.</li>
            <li>You may bid zero normally or blind. It earns no contract points; any tricks above the bid count as bags. There is no separate nil bonus or penalty.</li>
            <li>In 4- and 6-player team games, teammates normally bid individually and their bids add up to the team contract. The first teammate may instead place one blind bid for the whole team. Once a teammate bids normally, the team cannot bid blind. In larger team games, one teammate bids for the team. Each bid can be from zero to the cards dealt to each player. Every teammate’s tricks count toward the contract.</li>
            <li>Every 5 bags costs 50 points and removes those 5 bags. Remaining bags carry forward, as do scores. For example, 7 bags cause a 50-point penalty and leave 2 bags.</li>
          </ul>
        </section>
        <section>
          <h3>Blind bids</h3>
          <ul>
            <li>The host chooses standard play or enables blind bids when creating the room. If enabled, the host chooses the first and last round that allow blind bids. On those rounds, a player (or team representative) chooses to bid before seeing their hand or reveal their cards and bid normally.</li>
            <li>If a blind contract is made, its blind contract points are doubled. If it is missed, the usual penalty applies. A blind zero still earns zero contract points. Bags are scored normally.</li>
            <li>Optional bid tips can show score targets and how many tricks are needed to meet a contract.</li>
          </ul>
        </section>
        <section>
          <h3>Rounds and online rooms</h3>
          <ul>
            <li>Scores and bags carry across rounds. Displayed wins count only the current round. Finish early if you like; an unfinished round is not scored. The game also ends after the maximum-card round.</li>
            <li>Spectators can join an online game to follow scores and played cards, but cannot bid or play and never see private hands.</li>
            <li>After a game, the host can start a rematch in the same room and change teams before play resumes.</li>
          </ul>
        </section>
      </div>
    </dialog>,
    document.body
  );
}
