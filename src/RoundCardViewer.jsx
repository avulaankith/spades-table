import { useLayoutEffect, useRef } from "react";
import { createPortal } from "react-dom";

export default function RoundCardViewer({ sets, playerCount, deckCount, onClose }) {
  const dialogRef = useRef(null);
  const cardCount = sets.reduce((total, set) => total + set.cards.length, 0);

  useLayoutEffect(() => {
    const dialog = dialogRef.current;
    dialog.showModal();
    return () => dialog.close();
  }, []);

  return createPortal(
    <dialog
      ref={dialogRef}
      className="confirm-dialog round-card-dialog"
      aria-labelledby="round-card-dialog-title"
      onCancel={event => { event.preventDefault(); onClose(); }}
    >
      <div className="round-card-dialog-heading">
        <div>
          <h2 id="round-card-dialog-title">Cards played this round</h2>
          <p>{cardCount} cards across {sets.length} {sets.length === 1 ? "trick" : "tricks"}. Cards are shown in play order.</p>
        </div>
        <button type="button" autoFocus className="text-button" onClick={onClose}>Close</button>
      </div>
      {sets.length ? (
        <div className="round-card-sets">
          {sets.map(set => (
            <section className="round-card-set" key={`${set.roundNumber}-${set.setNumber}`}>
              <div className="round-card-set-heading">
                <h3>Trick {set.setNumber}</h3>
                <span>{set.inProgress ? "In progress" : `${set.winnerName} won`} · {set.cards.length} of {playerCount} cards</span>
              </div>
              <ol className="round-card-grid" aria-label={`Cards played in trick ${set.setNumber}`}>
                {set.cards.map(({ playerName, card }, index) => (
                  <li className="round-play-card" key={`${set.setNumber}-${card.id ?? index}-${index}`}>
                    <span className="round-play-card-player">{playerName}</span>
                    <strong className={card.suit === "♥" || card.suit === "♦" ? "red" : ""}>
                      {card.rank}{card.suit}
                    </strong>
                    {deckCount > 1 && <small>Deck {card.deck + 1}</small>}
                  </li>
                ))}
              </ol>
            </section>
          ))}
        </div>
      ) : (
        <p className="trick-history-empty">Cards will appear here as players play each trick.</p>
      )}
    </dialog>,
    document.body
  );
}
