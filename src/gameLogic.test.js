import assert from "node:assert/strict";
import test from "node:test";
import {
  canPlay,
  completeRound,
  computerAction,
  createTrickHistoryEntry,
  getRoundPlayedSets,
  getScoreEntries,
  getBidHelp,
  getMaxBidForPlayer,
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

test("computer bids use the team's full combined allowance", () => {
  const game = { phase: "bidding", bidIndex: 1, roundCards: 3, teams: [{}], players: [
    { teamIndex: 0, bid: 2, hand: [] },
    { teamIndex: 0, bid: null, hand: [{ suit: "♠", value: 12 }, { suit: "♠", value: 10 }] }
  ] };
  assert.deepEqual(computerAction(game, 1), { type: "bid", bid: 2 });
});

test("round history captures score changes and bags once per completed round", () => {
  const game = {
    phase: "trickComplete", roundIndex: 1, roundCards: 4, teams: [],
    players: [{ name: "A", score: -30, bags: 0, bid: 2, tricks: 4 }]
  };
  const first = completeRound(game);
  assert.deepEqual(first.scoreHistory, [{ roundNumber: 1, cards: 4, entries: [{
    name: "A", previousScore: -30, points: 20, score: -10, bid: 2, tricks: 4, blindBid: false,
    bagsAdded: 2, bagsRemoved: 0, bags: 2
  }] }]);
  assert.equal(completeRound(first), first);
  assert.equal(game.scoreHistory, undefined);
  const next = completeRound({ ...first, phase: "trickComplete", roundIndex: 2, roundCards: 5,
    players: [{ ...first.players[0], bid: 2, tricks: 5 }] });
  assert.equal(next.scoreHistory.length, 2);
  assert.deepEqual(next.scoreHistory[0], first.scoreHistory[0]);
  assert.deepEqual(next.scoreHistory[1].entries[0], {
    name: "A", previousScore: -10, points: -30, score: -40, bid: 2, tricks: 5, blindBid: false,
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
    name: "Team", previousScore: 10, points: -40, score: -30, bid: 1, tricks: 2, blindBid: false,
    bagsAdded: 1, bagsRemoved: 5, bags: 0
  }]);
});

test("round history records blind bids and team totals", () => {
  const individual = completeRound({
    phase: "trickComplete", roundIndex: 1, roundCards: 2, teams: [],
    players: [{ name: "Player", score: 0, bags: 0, bid: 1, blindBid: true, tricks: 1 }]
  });
  assert.equal(individual.scoreHistory[0].entries[0].bid, 1);
  assert.equal(individual.scoreHistory[0].entries[0].blindBid, true);
  assert.equal(individual.players[0].score, 20);

  const team = completeRound({
    phase: "trickComplete", roundIndex: 1, roundCards: 2,
    teams: [{ name: "Team", score: 0, bags: 0 }],
    players: [
      { name: "A", teamIndex: 0, bid: 1, tricks: 1 },
      { name: "B", teamIndex: 0, bid: 1, blindBid: true, tricks: 1 }
    ]
  });
  assert.deepEqual(
    (({ bid, tricks, blindBid }) => ({ bid, tricks, blindBid }))(team.scoreHistory[0].entries[0]),
    { bid: 2, tricks: 2, blindBid: true }
  );
  assert.equal(team.teams[0].score, 40);
});

test("one blind team contract doubles once and is recorded as a single bid", () => {
  const game = {
    phase: "trickComplete", roundIndex: 1, roundCards: 2,
    teams: [{ name: "Team", score: 0, bags: 0, bid: 2, blindBid: true, setsWon: 0 }],
    players: [
      { name: "A", teamIndex: 0, bid: null, tricks: 1 },
      { name: "B", teamIndex: 0, bid: null, tricks: 1 }
    ]
  };
  const completed = completeRound(game);
  assert.equal(completed.teams[0].score, 40);
  assert.deepEqual(completed.scoreHistory[0].entries.map(({ bid, blindBid }) => ({ bid, blindBid })), [
    { bid: 2, blindBid: true }
  ]);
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

test("zero bids score no contract points and all wins become bags", () => {
  for (const tricks of [0, 1, 5]) {
    const [player] = scoreIndividualRound([{ name: "Player", score: 0, bags: 0, bid: 0, tricks }]);
    const { teams: [team] } = scoreTeamRound(
      [{ name: "Player", teamIndex: 0, bid: 0, tricks }],
      [{ name: "Team", score: 0, bags: 0, bid: 0 }]
    );
    assert.equal(player.score, tricks === 5 ? -50 : 0);
    assert.equal(player.bags, tricks % 5);
    assert.equal(team.score, player.score);
    assert.equal(team.bags, player.bags);
  }
});

test("bag penalties consume each group of five and carry only the remainder", () => {
  for (const [tricks, points, bags] of [[6, -50, 0], [8, -50, 2], [13, -100, 2]]) {
    const [player] = scoreIndividualRound([{ name: "Player", score: -10, bags: 0, bid: 1, tricks }]);
    assert.equal(player.score, points);
    assert.equal(player.bags, bags);
    const [next] = scoreIndividualRound([{ ...player, bid: 1, tricks: 1 }]);
    assert.equal(next.score, points + 10);
    assert.equal(next.bags, bags);
  }
});

test("team penalties consume bags once, including tricks from teammates with no additional bid", () => {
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

test("team bags are shared and teammates without an additional bid score no separate bonus", () => {
  const result = scoreTeamRound([
    { name: "Bidder", teamIndex: 0, bid: 1, tricks: 2 },
    { name: "Teammate", teamIndex: 0, bid: 0, tricks: 0 }
  ], [{ name: "Team", score: 0, bags: 4 }]);

  assert.equal(result.teams[0].score, -40);
  assert.equal(result.teams[0].bags, 0);
});

test("zero-bid teammates contribute tricks toward the shared contract", () => {
  const result = scoreTeamRound([
    { name: "Bidder", teamIndex: 0, bid: 3, tricks: 2 },
    { name: "Teammate", teamIndex: 0, bid: 0, tricks: 1 }
  ], [{ name: "Team", score: 0, bags: 0 }]);

  assert.equal(result.teams[0].score, 30);
  assert.equal(result.teams[0].bags, 0);
});

test("tricks from a teammate without an additional bid count toward the five-bag penalty", () => {
  const result = scoreTeamRound([
    { name: "Bidder", teamIndex: 0, bid: 1, tricks: 1 },
    { name: "Teammate", teamIndex: 0, bid: 0, tricks: 1 }
  ], [{ name: "Team", score: 0, bags: 4 }]);

  assert.equal(result.teams[0].score, -40);
  assert.equal(result.teams[0].bags, 0);
});

test("blind contracts double both successful points and failed penalties", () => {
  const success = scoreIndividualRound([
    { name: "Player", score: 0, bags: 0, bid: 2, tricks: 2, blindBid: true }
  ])[0];
  const failure = scoreIndividualRound([
    { name: "Player", score: 0, bags: 0, bid: 2, tricks: 1, blindBid: true }
  ])[0];
  assert.equal(success.roundPoints, 40);
  assert.equal(failure.roundPoints, -40);

  const teamSuccess = scoreTeamRound([
    { teamIndex: 0, bid: 1, tricks: 1, blindBid: true },
    { teamIndex: 0, bid: 1, tricks: 1 }
  ], [{ name: "Team", score: 0, bags: 0 }]);
  const teamFailure = scoreTeamRound([
    { teamIndex: 0, bid: 1, tricks: 1, blindBid: true },
    { teamIndex: 0, bid: 1, tricks: 0 }
  ], [{ name: "Team", score: 0, bags: 0 }]);
  assert.equal(teamSuccess.teams[0].score, 40);
  assert.equal(teamFailure.teams[0].score, -40);
});

test("a legacy mixed team contract doubles only its blind portion on a miss", () => {
  const members = [
    { teamIndex: 0, bid: 2, tricks: 1, blindBid: true },
    { teamIndex: 0, bid: 1, tricks: 0, blindBid: false }
  ];
  const { teams } = scoreTeamRound(members, [{ name: "Team", score: 0, bags: 4, bid: 3, blindBidTotal: 2 }]);
  assert.equal(teams[0].score, -50);
  assert.equal(teams[0].bags, 4);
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
      { name: "No additional bid", teamIndex: 0, bid: 0, tricks: 0 }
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
  assert.match(biddingTips[0], /made bid of 2 more sets to tie, or 3 to lead/);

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

test("each team submits one bid up to the number of cards dealt", () => {
  const game = {
    roundCards: 4,
    teams: [{ name: "A", bid: null }, { name: "B", bid: null }],
    players: [
      { teamIndex: 0, bid: 2 },
      { teamIndex: 0, bid: null },
      { teamIndex: 1, bid: 0 }
    ]
  };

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


test("a team may have no additional bid and still counts its tricks as bags", () => {
  const result = scoreTeamRound([
    { name: "A", teamIndex: 0, bid: 0, tricks: 2 },
    { name: "B", teamIndex: 0, bid: 0, tricks: 1 }
  ], [{ name: "Team", score: 40, bags: 0 }]);
  assert.equal(result.teams[0].score, 40);
  assert.equal(result.teams[0].bags, 3);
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
