const SUITS = ["♣", "♦", "♥", "♠"];
const RANKS = ["2", "3", "4", "5", "6", "7", "8", "9", "10", "J", "Q", "K", "A"];

export function createDeck(count) {
  const cards = [];
  for (let deck = 0; deck < count; deck += 1) {
    SUITS.forEach((suit) => RANKS.forEach((rank, value) => {
      cards.push({ suit, rank, value, deck, id: `${deck}-${suit}-${value}` });
    }));
  }
  for (let i = cards.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    [cards[i], cards[j]] = [cards[j], cards[i]];
  }
  return cards;
}

export function dealRound(players, deckCount, roundCards, dealer, roundIndex = 1) {
  const dealtPlayers = players.map((player) => ({ ...player, bid: null, blindBid: false, tricks: 0, hand: [] }));
  const deck = createDeck(deckCount);
  const firstPlayer = (dealer + 1) % players.length;
  for (let card = 0; card < roundCards; card += 1) {
    for (let step = 0; step < players.length; step += 1) {
      dealtPlayers[(firstPlayer + step) % players.length].hand.push(deck.pop());
    }
  }
  dealtPlayers.forEach((player) => player.hand.sort((a, b) =>
    SUITS.indexOf(a.suit) - SUITS.indexOf(b.suit) || b.value - a.value || a.deck - b.deck
  ));
  return {
    players: dealtPlayers,
    dealer,
    roundIndex,
    turn: firstPlayer,
    bidIndex: firstPlayer,
    roundCards,
    trickNumber: 1,
    trick: [],
    leadSuit: null,
    phase: "bidding",
    bidReveal: false,
    bidRevealedTeamIndex: null,
    lastWinner: null,
    trickHistory: []
  };
}

export function freshGame(names, deckCount, teamNames = [], startingCards = 3, firstPlayer = 0, options = {}) {
  const maxCards = Math.floor((52 * deckCount) / names.length);
  const dealer = (firstPlayer - 1 + names.length) % names.length;
  const players = names.map((name, index) => ({
    name,
    teamIndex: teamNames.length ? index % teamNames.length : null,
    score: 0,
    bags: 0,
    setsWon: 0,
    bid: null,
    tricks: 0,
    hand: []
  }));
  const teams = teamNames.map((name) => ({
    name, score: 0, bags: 0, setsWon: 0, bid: null, blindBid: false
  }));
  return {
    ...dealRound(players, deckCount, startingCards, dealer),
    deckCount,
    startingCards,
    maxCards,
    firstPlayer,
    teams,
    bidHelpEnabled: Boolean(options.bidHelpEnabled),
    blindBidEnabled: options.blindBidEnabled !== false,
    blindBidFromCards: options.blindBidFromCards ?? startingCards,
    blindBidThroughCards: options.blindBidThroughCards ?? maxCards,
    scoreHistory: []
  };
}

