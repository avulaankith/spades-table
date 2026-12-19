import { getTrickStatus } from "./trickStatus.js";

export default function TrickStatus({ game }) {
  const status = getTrickStatus(game);
  if (!status) return null;
  const isRed = suit => suit === "♥" || suit === "♦";
  return (
    <section className="trick-status" aria-label="Current trick" role="status" aria-live="polite" aria-atomic="true">
      <div className="trick-status-suit">
        <span className="trick-status-label">{status.complete ? "Suit led" : "Running suit · Suit to follow"}</span>
        <strong>
          {status.leadSuit
            ? <><span className={isRed(status.leadSuit) ? "red" : ""}>{status.leadSuit}</span> {status.leadSuitName}</>
            : "Any suit"}
        </strong>
        <small>{status.leadSuit ? "Follow this suit if you have it." : "The first card sets the suit. Spades may lead."}</small>
      </div>
      <div className="trick-status-winner">
        <span className="trick-status-label">{status.complete ? "Winning card" : "Current high card"}</span>
        {status.card ? (
          <>
            <strong className={`trick-status-card${isRed(status.card.suit) ? " red" : ""}`}>
              {status.card.rank}{status.card.suit}
              {game.deckCount > 1 && <small>Deck {status.card.deck + 1}</small>}
            </strong>
            <span className="trick-status-player">{status.playerName}{status.teamName && <> · {status.teamName}</>}</span>
          </>
        ) : <span>No cards played yet.</span>}
      </div>
      <span className="trick-status-count">{status.cardsPlayed} / {status.playerCount} cards played</span>
    </section>
  );
}
