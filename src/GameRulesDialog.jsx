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
            <li>In team play, teammates combine their bids and tricks into one contract. The combined non-Nil bid cannot exceed the cards dealt to each player. Tricks won by any teammate count toward the contract.</li>
            <li>Regular Nil is a bid of 0 with no bonus or failure penalty. In individual play, tricks taken on Nil add bags; in team play, those tricks count toward the shared contract.</li>
            <li>Every 5 bags costs 50 points and removes those 5 bags. Remaining bags carry forward, as do scores. For example, 7 bags cause a 50-point penalty and leave 2 bags.</li>
          </ul>
        </section>
        <section>
          <h3>Optional bidding variants</h3>
          <ul>
            <li><strong>Standard Spades</strong> disables Blind Nil. In the optional <strong>Blind Nil variant</strong>, a player or team at least 200 points behind may bid 0 before seeing that bidder’s hand. Success earns 200 points; taking any trick loses 200. A team may have one Blind Nil bidder per round. Reveal the hidden hand to switch to a normal bid.</li>
            <li><strong>Comeback Bid</strong> is a separate optional rule. A player or team at least 200 points behind may use one per round after seeing the hand. The game assigns a random bid from 1 through the maximum legal bid minus 2. A successful contract earns 1.5 times its usual contract points; missed bids and bags use normal scoring. It is unavailable when the maximum legal bid is below 3.</li>
            <li>Optional bid tips can show score targets and how many tricks are needed to meet a contract.</li>
          </ul>
        </section>
        <section>
          <h3>Rounds and online rooms</h3>
          <ul>
            <li>Scores, bags, and set totals carry across rounds and reset for a new game. Finish early if you like; an unfinished round is not scored. The game also ends after the maximum-card round.</li>
            <li>Spectators can join an online game to follow scores and played cards, but cannot bid or play and never see private hands.</li>
            <li>After a game, the host can start a rematch in the same room and change teams before play resumes.</li>
          </ul>
        </section>
      </div>
    </dialog>,
    document.body
  );
}
