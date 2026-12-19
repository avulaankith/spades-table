import { useState } from "react";

export default function BidControl({ roundCards, maxBid = roundCards, teamMode, blindBidEnabled = true, blindBidAvailable, playerName, onBid, handRevealed, onRevealHand }) {
  const [bid, setBid] = useState(Math.min(1, maxBid));
  const blindChoiceAvailable = blindBidEnabled && blindBidAvailable && !handRevealed;
  const canBidBlind = blindChoiceAvailable && bid > 0;
  return (
    <div className="bid-controls">
      <label className="bid-amount-label">
        {teamMode ? "Team bid" : "Your bid"}
        <select className="bid-select" aria-label={`${playerName}'s bid`} value={bid}
          onChange={event => setBid(Number(event.target.value))}>
          {Array.from({ length: maxBid + 1 }, (_, index) => index).map(value => (
            <option value={value} key={value}>{value} {value === 1 ? "trick" : "tricks"}</option>
          ))}
        </select>
      </label>
      {blindBidEnabled && <div className="blind-bid-option">
        <strong>Blind bid · Double score</strong>
        <p>{bid === 0 ? "Blind bids must be at least 1. A zero bid is scored normally." : `Set your bid before seeing the cards. Make your ${bid}-trick contract to earn ${bid * 20} points instead of ${bid * 10}, before bag penalties. A missed bid loses ${bid * 10} points.`}</p>
        <button type="button" className="primary-button compact-button" disabled={!canBidBlind}
          onClick={() => onBid(bid, true)}>
          Set bid without seeing cards · ×2
        </button>
        {!blindChoiceAvailable && <p className="blind-bid-unavailable" role="status">
          {handRevealed ? "Cards already revealed — place a normal bid this turn." : "Blind bids are outside the round range selected for this game."}
        </p>}
      </div>}
      {blindChoiceAvailable ? (
        <>
          <span className="blind-bid-note">{teamMode ? "Agree on one team bid. " : ""}Your cards stay hidden until you set the bid or reveal them.</span>
          <button type="button" className="text-button" onClick={onRevealHand}>Reveal cards and bid normally</button>
        </>
      ) : (
        <button type="button" className="primary-button compact-button" onClick={() => onBid(bid, false)}>Lock normal bid</button>
      )}
    </div>
  );
}
