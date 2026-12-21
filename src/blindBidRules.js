export function blindBidRuleLabel(settings) {
  if (settings.blindBidEnabled === false) return "Standard play · See your cards before bidding. Normal scoring applies.";
  const start = settings.startingCards ?? 3;
  const from = (settings.blindBidFromCards ?? start) - start + 1;
  const max = settings.maxCards ?? Math.floor(52 * (settings.deckCount ?? 1) / (settings.playerCount ?? 2));
  const through = (settings.blindBidThroughCards ?? max) - start + 1;
  return `Blind bids · Rounds ${from}–${through}. Blind contract points and missed-bid penalties are doubled; bags score normally.`;
}
