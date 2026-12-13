import assert from "node:assert/strict";
import test from "node:test";
import {
  canPlay,
  createTrickHistoryEntry,
  getScoreEntries,
  getMaxBidForPlayer,
  scoreIndividualRound,
  scoreTeamRound,
  winningPlayer
} from "./gameLogic.js";

test("individual overtricks trigger a 50-point penalty at five bags", () => {
  const [player] = scoreIndividualRound([{
    name: "Player",
    score: 0,
    bags: 4,
    bid: 1,
    tricks: 2
  }]);

  assert.equal(player.score, -39);
  assert.equal(player.bags, 5);
});

test("bag tally stays cumulative after a five-bag penalty", () => {
  const [player] = scoreIndividualRound([{
    name: "Player",
    score: -50,
    bags: 5,
    bid: 1,
    tricks: 2
  }]);

  assert.equal(player.score, -39);
  assert.equal(player.bags, 6);
});

test("team bags are shared and nil is scored individually", () => {
  const result = scoreTeamRound([
    { name: "Bidder", teamIndex: 0, bid: 1, tricks: 2 },
    { name: "Nil", teamIndex: 0, bid: 0, tricks: 0 }
  ], [{ name: "Team", score: 0, bags: 4 }]);

  assert.equal(result.teams[0].score, 61);
  assert.equal(result.teams[0].bags, 5);
});

test("nil tricks do not count toward the team contract and are added as bags", () => {
  const result = scoreTeamRound([
    { name: "Bidder", teamIndex: 0, bid: 3, tricks: 2 },
    { name: "Nil", teamIndex: 0, bid: 0, tricks: 1 }
  ], [{ name: "Team", score: 0, bags: 0 }]);

  assert.equal(result.teams[0].score, -130);
  assert.equal(result.teams[0].bags, 1);
});

test("nil tricks count toward the cumulative five-bag penalty", () => {
  const result = scoreTeamRound([
    { name: "Bidder", teamIndex: 0, bid: 1, tricks: 1 },
    { name: "Nil", teamIndex: 0, bid: 0, tricks: 1 }
  ], [{ name: "Team", score: 0, bags: 4 }]);

  assert.equal(result.teams[0].score, -140);
  assert.equal(result.teams[0].bags, 5);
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
