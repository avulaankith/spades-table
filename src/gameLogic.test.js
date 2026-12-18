import assert from "node:assert/strict";
import test from "node:test";
import {
  canPlay,
  canComebackBid,
  completeRound,
  computerAction,
  createTrickHistoryEntry,
  getRoundPlayedSets,
  getScoreEntries,
  getBidHelp,
  getMaxBidForPlayer,
  getRandomComebackBid,
  scoreIndividualRound,
  scoreTeamRound,
  winningPlayer
} from "./gameLogic.js";

test("computer takeover follows suit and only acts on its own turn", () => {
  const game = { phase: "playing", turn: 0, leadSuit: "♥", trick: [{ card: { suit: "♥", value: 5 } }],
    players: [{ hand: [{ id: "spade", suit: "♠", value: 0 }, { id: "heart", suit: "♥", value: 10 }] }] };
  assert.deepEqual(computerAction(game, 0), { type: "playCard", cardId: "heart" });
  assert.equal(computerAction(game, 1), null);
  assert.equal(computerAction({ ...game, phase: "roundEnd" }, 0), null);
  assert.equal(game.players[0].hand.length, 2);
});

test("computer bids respect the remaining team allowance", () => {
  const game = { phase: "bidding", bidIndex: 1, roundCards: 3, teams: [{}], players: [
    { teamIndex: 0, bid: 2, hand: [] },
    { teamIndex: 0, bid: null, hand: [{ suit: "♠", value: 12 }, { suit: "♠", value: 10 }] }
  ] };
  assert.deepEqual(computerAction(game, 1), { type: "bid", bid: 1 });
});

test("round history captures score changes and bags once per completed round", () => {
  const game = {
    phase: "trickComplete", roundIndex: 1, roundCards: 4, teams: [],
    players: [{ name: "A", score: -30, bags: 0, bid: 2, tricks: 4 }]
  };
  const first = completeRound(game);
  assert.deepEqual(first.scoreHistory, [{ roundNumber: 1, cards: 4, entries: [{
    name: "A", previousScore: -30, points: 20, score: -10, bid: 2, tricks: 4, blindNil: false,
    bagsAdded: 2, bagsRemoved: 0, bags: 2
  }] }]);
  assert.equal(completeRound(first), first);
  assert.equal(game.scoreHistory, undefined);
  const next = completeRound({ ...first, phase: "trickComplete", roundIndex: 2, roundCards: 5,
    players: [{ ...first.players[0], bid: 2, tricks: 5 }] });
  assert.equal(next.scoreHistory.length, 2);
  assert.deepEqual(next.scoreHistory[0], first.scoreHistory[0]);
  assert.deepEqual(next.scoreHistory[1].entries[0], {
    name: "A", previousScore: -10, points: -30, score: -40, bid: 2, tricks: 5, blindNil: false,
    bagsAdded: 3, bagsRemoved: 5, bags: 0
  });
});

test("team round history records shared totals and survives serialization", () => {
  const result = completeRound({
    phase: "trickComplete", roundIndex: 3, roundCards: 4,
    teams: [{ name: "Team", score: 10, bags: 4 }],
    players: [{ name: "A", teamIndex: 0, bid: 1, tricks: 2 },
      { name: "B", teamIndex: 0, bid: 0, tricks: 0 }]
  });
  assert.deepEqual(JSON.parse(JSON.stringify(result)).scoreHistory[0].entries, [{
    name: "Team", previousScore: 10, points: -40, score: -30, bid: 1, tricks: 2, blindNil: false,
    bagsAdded: 1, bagsRemoved: 5, bags: 0
  }]);
});

test("round history records Blind Nil bids and team totals", () => {
  const individual = completeRound({
    phase: "trickComplete", roundIndex: 1, roundCards: 2, teams: [],
    players: [{ name: "Nil", score: 0, bags: 0, bid: 0, blindNil: true, tricks: 0 }]
  });
  assert.equal(individual.scoreHistory[0].entries[0].bid, 0);
  assert.equal(individual.scoreHistory[0].entries[0].blindNil, true);

  const team = completeRound({
    phase: "trickComplete", roundIndex: 1, roundCards: 2,
    teams: [{ name: "Team", score: 0, bags: 0 }],
    players: [
      { name: "A", teamIndex: 0, bid: 2, tricks: 1 },
      { name: "B", teamIndex: 0, bid: 0, blindNil: true, tricks: 0 }
    ]
  });
  assert.deepEqual(
    (({ bid, tricks, blindNil }) => ({ bid, tricks, blindNil }))(team.scoreHistory[0].entries[0]),
    { bid: 2, tricks: 1, blindNil: true }
  );
});

test("individual bags carry forward without adding points to negative or positive scores", () => {
  for (const score of [-30, 30]) {
    const [first] = scoreIndividualRound([{
      name: "Player", score, bags: 0, bid: 2, tricks: 4
    }]);
    assert.equal(first.score, score + 20);
    assert.equal(first.roundPoints, 20);
    assert.equal(first.bags, 2);

    const [second] = scoreIndividualRound([{ ...first, bid: 1, tricks: 2 }]);
    assert.equal(second.score, score + 30);
    assert.equal(second.bags, 3);
  }
});

test("team bags carry forward without adding points to negative or positive scores", () => {
  for (const score of [-30, 30]) {
    const players = [
      { name: "A", teamIndex: 0, bid: 1, tricks: 2 },
      { name: "B", teamIndex: 0, bid: 1, tricks: 2 }
    ];
    const first = scoreTeamRound(players, [{ name: "Team", score, bags: 0 }]);
    assert.equal(first.teams[0].score, score + 20);
    assert.equal(first.teams[0].bags, 2);

    const second = scoreTeamRound(players, first.teams);
    assert.equal(second.teams[0].score, score + 40);
    assert.equal(second.teams[0].bags, 4);

    const third = scoreTeamRound(players, second.teams);
    assert.equal(third.teams[0].score, score + 60 - 50);
    assert.equal(third.teams[0].bags, 1);
  }
});

test("individual overtricks trigger a 50-point penalty at five bags", () => {
  const [player] = scoreIndividualRound([{
    name: "Player",
    score: 0,
    bags: 4,
    bid: 1,
    tricks: 2
  }]);

  assert.equal(player.score, -40);
  assert.equal(player.bags, 0);
});

test("bag penalties consume each group of five and carry only the remainder", () => {
  for (const [tricks, points, bags] of [[5, -50, 0], [7, -50, 2], [12, -100, 2]]) {
    const [player] = scoreIndividualRound([{ name: "Nil", score: 0, bags: 0, bid: 0, tricks }]);
    assert.equal(player.score, points);
    assert.equal(player.bags, bags);
    const [next] = scoreIndividualRound([{ ...player, bid: 1, tricks: 1 }]);
    assert.equal(next.score, points + 10);
    assert.equal(next.bags, bags);
  }
});

test("team penalties consume bags once, including bags from nil players", () => {
  const players = [{ name: "A", teamIndex: 0, bid: 1, tricks: 4 }, { name: "B", teamIndex: 0, bid: 0, tricks: 5 }];
  const first = scoreTeamRound(players, [{ name: "Team", score: 100, bags: 4 }]);
  assert.equal(first.teams[0].score, 10);
  assert.equal(first.teams[0].bags, 2);
  const second = scoreTeamRound([{ ...players[0], tricks: 1 }, { ...players[1], tricks: 0 }], first.teams);
  assert.equal(second.teams[0].score, 20);
  assert.equal(second.teams[0].bags, 2);
});

test("legacy cumulative bags normalize without repeating a paid penalty", () => {
  const [player] = scoreIndividualRound([{
    name: "Player",
    score: -50,
    bags: 5,
    bid: 1,
    tricks: 2
  }]);

  assert.equal(player.score, -40);
  assert.equal(player.bags, 1);
});

test("team bags are shared and regular nil adds no bonus", () => {
  const result = scoreTeamRound([
    { name: "Bidder", teamIndex: 0, bid: 1, tricks: 2 },
    { name: "Nil", teamIndex: 0, bid: 0, tricks: 0 }
  ], [{ name: "Team", score: 0, bags: 4 }]);

  assert.equal(result.teams[0].score, -40);
  assert.equal(result.teams[0].bags, 0);
});

test("zero-bid teammates contribute tricks toward the shared contract", () => {
  const result = scoreTeamRound([
    { name: "Bidder", teamIndex: 0, bid: 3, tricks: 2 },
    { name: "Nil", teamIndex: 0, bid: 0, tricks: 1 }
  ], [{ name: "Team", score: 0, bags: 0 }]);

  assert.equal(result.teams[0].score, 30);
  assert.equal(result.teams[0].bags, 0);
});

test("nil tricks count toward the cumulative five-bag penalty", () => {
  const result = scoreTeamRound([
    { name: "Bidder", teamIndex: 0, bid: 1, tricks: 1 },
    { name: "Nil", teamIndex: 0, bid: 0, tricks: 1 }
  ], [{ name: "Team", score: 0, bags: 4 }]);

  assert.equal(result.teams[0].score, -40);
  assert.equal(result.teams[0].bags, 0);
});

test("blind nil is worth plus or minus 200 points", () => {
  const players = [
    { name: "Bidder", teamIndex: 0, bid: 1, tricks: 1 },
    { name: "Nil", teamIndex: 0, bid: 0, blindNil: true, tricks: 0 }
  ];
  const made = scoreTeamRound(players, [{ name: "Team", score: 0, bags: 0 }]);
  const failed = scoreTeamRound(
    players.map((player) => player.name === "Nil" ? { ...player, tricks: 1 } : player),
    [{ name: "Team", score: 0, bags: 0 }]
  );

  assert.equal(made.teams[0].score, 210);
  assert.equal(failed.teams[0].score, -190);
  assert.equal(failed.teams[0].bags, 1);
});

test("comeback bids require a 200-point lead gap and draw only from 1 to max bid minus 2", () => {
  const game = {
    phase: "bidding",
    roundCards: 6,
    comebackBidEnabled: true,
    teams: [],
    players: [
      { score: 200, teamIndex: null, bid: null },
      { score: 0, teamIndex: null, bid: null }
    ]
  };
  assert.equal(canComebackBid(game, 1), true);
  assert.equal(getRandomComebackBid(game, 1, () => 0), 1);
  assert.equal(getRandomComebackBid(game, 1, () => 0.999999), 4);
  assert.equal(canComebackBid({ ...game, players: [{ score: 199 }, { score: 0 }] }, 1), false);
  assert.equal(canComebackBid({ ...game, roundCards: 2 }, 1), false);

  const teamGame = {
    ...game,
    teams: [{ score: 200 }, { score: 0 }],
    players: [
      { teamIndex: 0, bid: null },
      { teamIndex: 1, bid: null },
      { teamIndex: 1, bid: null, comebackBid: true }
    ]
  };
  assert.equal(canComebackBid(teamGame, 1), false);
});

test("a successful comeback bid multiplies contract points, but failure keeps the normal penalty", () => {
  const success = scoreIndividualRound([
    { name: "Player", score: 0, bags: 0, bid: 2, tricks: 2, comebackBid: true }
  ])[0];
  const failure = scoreIndividualRound([
    { name: "Player", score: 0, bags: 0, bid: 2, tricks: 1, comebackBid: true }
  ])[0];
  assert.equal(success.roundPoints, 30);
  assert.equal(failure.roundPoints, -20);

  const teamSuccess = scoreTeamRound([
    { teamIndex: 0, bid: 1, tricks: 1, comebackBid: true },
    { teamIndex: 0, bid: 1, tricks: 1 }
  ], [{ name: "Team", score: 0, bags: 0 }]);
  const teamFailure = scoreTeamRound([
    { teamIndex: 0, bid: 1, tricks: 1, comebackBid: true },
    { teamIndex: 0, bid: 1, tricks: 0 }
  ], [{ name: "Team", score: 0, bags: 0 }]);
  assert.equal(teamSuccess.teams[0].score, 30);
  assert.equal(teamFailure.teams[0].score, -20);
});

test("live individual score stays at the completed score until the round ends", () => {
  const [entry] = getScoreEntries({
    phase: "playing",
    turn: 0,
    teams: [],
    players: [{ name: "Player", score: 10, bags: 4, bid: 1, tricks: 2 }]
  });

  assert.equal(entry.score, 10);
  assert.equal(entry.liveScore, 10);
  assert.equal(entry.bags, 5);
});

test("live team score stays at the completed score until the round ends", () => {
  const [entry] = getScoreEntries({
    phase: "playing",
    turn: 0,
    teams: [{ name: "Team", score: 20, bags: 4 }],
    players: [
      { name: "Bidder", teamIndex: 0, bid: 1, tricks: 2 },
      { name: "Nil", teamIndex: 0, bid: 0, tricks: 0 }
    ]
  });

  assert.equal(entry.bid, 1);
  assert.equal(entry.tricks, 2);
  assert.equal(entry.bags, 5);
  assert.equal(entry.score, 20);
  assert.equal(entry.liveScore, 20);
});

test("live score updates when a round is scored", () => {
  const [entry] = getScoreEntries({
    phase: "roundEnd",
    turn: 0,
    teams: [{ name: "Team", score: -30, bags: 0 }],
    players: [
      { name: "Bidder", teamIndex: 0, bid: 3, tricks: 1 },
      { name: "Teammate", teamIndex: 0, bid: 0, tricks: 0 }
    ]
  });

  assert.equal(entry.score, -30);
  assert.equal(entry.liveScore, -30);
});

test("team set wins stay cumulative when set history contains only the current round", () => {
  const entries = getScoreEntries({
    phase: "playing",
    turn: 0,
    teams: [
      { name: "A", score: 0, bags: 0, setsWon: 1 },
      { name: "B", score: 0, bags: 0, setsWon: 2 }
    ],
    players: [
      { name: "A1", teamIndex: 0, bid: null, tricks: 0 },
      { name: "B1", teamIndex: 1, bid: null, tricks: 0 },
      { name: "B2", teamIndex: 1, bid: null, tricks: 0 }
    ],
    trickHistory: [{ roundNumber: 2, setNumber: 1, winnerIndex: 1 }]
  });

  assert.equal(entries[0].setsWon, 1);
  assert.equal(entries[1].setsWon, 2);
});

test("individual scoreboard shows cumulative sets won separately from round tricks", () => {
  const [entry] = getScoreEntries({
    phase: "playing", turn: 0, teams: [],
    players: [{ name: "Player", score: 0, bags: 0, bid: 1, tricks: 2, setsWon: 7 }]
  });
  assert.equal(entry.setsWon, 7);
  assert.equal(entry.tricks, 2);
});

test("optional bid tips explain score targets and how to set a team contract", () => {
  const game = {
    bidHelpEnabled: true,
    phase: "bidding",
    roundCards: 5,
    teams: [{ name: "Red", score: 100 }, { name: "Blue", score: 120 }],
    players: [
      { name: "A", teamIndex: 0, bid: 1, tricks: 0 },
      { name: "B", teamIndex: 1, bid: 1, tricks: 0 },
      { name: "C", teamIndex: 0, bid: null, tricks: 0 },
      { name: "D", teamIndex: 1, bid: 2, tricks: 0 }
    ]
  };
  const biddingTips = getBidHelp(game, 2);
  assert.match(biddingTips[0], /made bid of 1 more set to tie, or 2 to lead/);

  const playingTips = getBidHelp({
    ...game,
    phase: "playing",
    players: game.players.map((player, index) => ({ ...player, bid: [1, 1, 1, 2][index], tricks: index === 1 ? 1 : 0 }))
  }, 2);
  assert.ok(playingTips.some(tip => tip.includes("Set Blue by holding them below 3 sets")));
  assert.deepEqual(getBidHelp({ ...game, bidHelpEnabled: false }, 2), []);
});

test("optional individual bid tips compare the player with the leader", () => {
  const tips = getBidHelp({
    bidHelpEnabled: true,
    phase: "bidding",
    roundCards: 4,
    teams: [],
    players: [
      { name: "Behind", score: 10, bid: null, tricks: 0 },
      { name: "Leader", score: 30, bid: null, tricks: 0 }
    ]
  }, 0);
  assert.match(tips[0], /Behind needs a made bid of 2 more sets to tie, or 3 to lead/);
});

test("the later player wins a clash between identical cards from multiple sets", () => {
  const winner = winningPlayer([
    { playerIndex: 2, card: { suit: "♠", value: 9, deck: 0 } },
    { playerIndex: 5, card: { suit: "♠", value: 9, deck: 1 } }
  ], "♥");

  assert.equal(winner, 5);
});

test("set history keeps the full card sequence and records the winner", () => {
  const players = [{ name: "Riley" }, { name: "Casey" }];
  const trick = [
    { playerIndex: 0, card: { id: "1", suit: "♥", rank: "A", value: 12, deck: 0 } },
    { playerIndex: 1, card: { id: "2", suit: "♠", rank: "2", value: 0, deck: 1 } }
  ];

  const entry = createTrickHistoryEntry(trick, "♥", players, 2, 4);

  assert.equal(entry.roundNumber, 2);
  assert.equal(entry.setNumber, 4);
  assert.equal(entry.winnerName, "Casey");
  assert.deepEqual(entry.cards.map(({ playerName, card }) => `${playerName}:${card.rank}${card.suit}`), [
    "Riley:A♥",
    "Casey:2♠"
  ]);
});

test("played-card viewer includes completed and in-progress sets without duplicating a completed trick", () => {
  const game = {
    roundIndex: 2,
    trickNumber: 2,
    players: [{ name: "Riley" }, { name: "Casey" }],
    trickHistory: [
      { roundNumber: 1, setNumber: 9, cards: [] },
      { roundNumber: 2, setNumber: 1, cards: [{ playerIndex: 0, playerName: "Riley", card: { rank: "A", suit: "♠" } }] }
    ],
    trick: [{ playerIndex: 1, card: { rank: "K", suit: "♥" } }]
  };
  const sets = getRoundPlayedSets(game);
  assert.deepEqual(sets.map(set => [set.setNumber, set.inProgress]), [[1, false], [2, true]]);
  assert.equal(sets[1].cards[0].playerName, "Casey");

  const completed = getRoundPlayedSets({
    ...game,
    trickHistory: [...game.trickHistory, { roundNumber: 2, setNumber: 2, cards: game.trick }],
    trickNumber: 2
  });
  assert.equal(completed.length, 2);
  assert.equal(completed[1].inProgress, false);
});

test("team bids share a cap equal to the cards dealt while Nil leaves the cap untouched", () => {
  const game = {
    roundCards: 4,
    teams: [{ name: "A" }, { name: "B" }],
    players: [
      { teamIndex: 0, bid: 2 },
      { teamIndex: 0, bid: null },
      { teamIndex: 1, bid: 0 }
    ]
  };

  assert.equal(getMaxBidForPlayer(game, 1), 2);
  game.players[0].bid = 0;
  assert.equal(getMaxBidForPlayer(game, 1), 4);
  assert.equal(getMaxBidForPlayer({ ...game, teams: [] }, 1), 4);
});

test("players must follow the led suit when possible, but may play any suit otherwise", () => {
  const player = { hand: [{ suit: "♥" }, { suit: "♠" }] };
  const trick = [{ playerIndex: 0, card: { suit: "♥" } }];

  assert.equal(canPlay({ suit: "♥" }, player, trick, "♥"), true);
  assert.equal(canPlay({ suit: "♠" }, player, trick, "♥"), false);
  assert.equal(canPlay({ suit: "♣" }, { hand: [{ suit: "♠" }] }, trick, "♥"), true);
});


test("regular nil scores zero and counts won tricks only as bags", () => {
  for (const tricks of [0, 1, 4]) {
    const [player] = scoreIndividualRound([{ name: "Nil", score: 20, bags: 0, bid: 0, tricks }]);
    assert.equal(player.score, 20);
    assert.equal(player.roundPoints, 0);
    assert.equal(player.bags, tricks);
  }
});

test("individual nil bags apply each five-bag penalty only once", () => {
  const [first] = scoreIndividualRound([{ name: "Nil", score: 100, bags: 4, bid: 0, tricks: 1 }]);
  assert.equal(first.score, 50);
  assert.equal(first.bags, 0);
  const [second] = scoreIndividualRound([{ ...first, tricks: 1 }]);
  assert.equal(second.score, 50);
  assert.equal(second.bags, 1);
  const [third] = scoreIndividualRound([{ ...second, tricks: 9 }]);
  assert.equal(third.score, -50);
  assert.equal(third.bags, 0);
});

test("an all-nil team earns no points for tricks and shares their bags", () => {
  const result = scoreTeamRound([
    { name: "A", teamIndex: 0, bid: 0, tricks: 2 },
    { name: "B", teamIndex: 0, bid: 0, tricks: 1 }
  ], [{ name: "Team", score: 40, bags: 0 }]);
  assert.equal(result.teams[0].score, 40);
  assert.equal(result.teams[0].bags, 3);
});

test("regular nil and blind nil keep separate scoring rules on the same team", () => {
  const result = scoreTeamRound([
    { name: "Regular Nil", teamIndex: 0, bid: 0, tricks: 1 },
    { name: "Blind Nil", teamIndex: 0, bid: 0, blindNil: true, tricks: 0 }
  ], [{ name: "Team", score: 0, bags: 0 }]);
  assert.equal(result.teams[0].score, 200);
  assert.equal(result.teams[0].bags, 1);
});

test("nil bags show during play but their penalty applies only after scoring", () => {
  const player = { name: "Nil", score: 80, bags: 4, bid: 0, tricks: 1 };
  const game = { phase: "playing", turn: 0, teams: [], players: [player] };
  const [live] = getScoreEntries(game);
  assert.equal(live.bags, 5);
  assert.equal(live.liveScore, 80);
  const [completed] = getScoreEntries({ ...game, phase: "roundEnd", players: scoreIndividualRound([player]) });
  assert.equal(completed.bags, 0);
  assert.equal(completed.liveScore, 30);
});

test("team members cover each other's bids and share just one bag penalty", () => {
  const players = [
    { name: "A", teamIndex: 0, bid: 3, tricks: 1 },
    { name: "B", teamIndex: 1, bid: 2, tricks: 0 },
    { name: "C", teamIndex: 0, bid: 1, tricks: 4 },
    { name: "D", teamIndex: 1, bid: 1, tricks: 2 }
  ];
  const teams = [{ name: "AC", score: 100, bags: 4 }, { name: "BD", score: 0, bags: 0 }];
  const result = completeRound({ phase: "trickComplete", roundIndex: 1, roundCards: 7, players, teams });
  assert.equal(result.teams[0].score, 90);
  assert.equal(result.teams[0].bags, 0);
  assert.equal(result.teams[1].score, -30);
  assert.equal(result.scoreHistory[0].entries[0].bagsRemoved, 5);
  assert.deepEqual(result.players, players);
});
