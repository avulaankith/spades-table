import test from "node:test";
import assert from "node:assert/strict";
import { scoreIndividualRound, scoreTeamRound } from "./gameLogic.js";
import { freshGame, dealRound } from "./gameSetup.js";
import { getSquareSeatPosition } from "./seatLayout.js";

function expectedScore(bid, tricks, priorBags, blindBid) {
  const pending = priorBags + Math.max(0, tricks - bid);
  const penalty = Math.floor(pending / 5) * 50;
  return { points: (tricks >= bid ? bid * 10 * (blindBid ? 2 : 1) : -bid * 10) - penalty, bags: pending % 5 };
}

test("scoring matches contract and bag rules across positive bids, blind bids and multiple bag penalties", () => {
  for (const bid of [1, 2, 3, 5, 13, 26, 52, 156]) {
    for (const tricks of [0, bid - 1, bid, bid + 1, bid + 5, bid + 12]) {
      for (let bags = 0; bags < 5; bags++) {
        for (const blindBid of [false, true]) {
          const expected = expectedScore(bid, tricks, bags, blindBid);
          for (const score of [-200, 0, 150]) {
            const player = { name: "A", bid, tricks, bags, score, blindBid };
            const before = structuredClone(player);
            const [individual] = scoreIndividualRound([player]);
            assert.equal(individual.score, score + expected.points);
            assert.equal(individual.bags, expected.bags);
            assert.deepEqual(player, before);
            // One contract per team: member tricks combine, member bids do not duplicate it.
            const members = [{ ...player, teamIndex: 0, bid: null, tricks: Math.floor(tricks / 2), blindBid: false },
              { ...player, teamIndex: 0, bid: null, tricks: tricks - Math.floor(tricks / 2), blindBid: false }];
            const [team] = scoreTeamRound(members, [{ name: "Team", score, bags, bid, blindBid }]).teams;
            assert.equal(team.score, individual.score);
            assert.equal(team.bags, individual.bags);
          }
        }
      }
    }
  }
});

for (const count of [4, 6, 8, 10, 12, 14, 16]) {
  test(`${count} seats: teams stay equal and alternate around the table and across rounds`, () => {
    const names = Array.from({ length: count }, (_, i) => `Seat ${i + 1}`);
    for (let starter = 0; starter < count; starter++) {
      const game = freshGame(names, 2, ["A", "B"], 3, starter);
      assert.equal(game.players.filter(p => p.teamIndex === 0).length, count / 2);
      assert.equal(game.players.filter(p => p.teamIndex === 1).length, count / 2);
      const grid = new Set();
      game.players.forEach((player, index) => {
        assert.notEqual(player.teamIndex, game.players[(index + 1) % count].teamIndex);
        const position = getSquareSeatPosition(index, count >= 8 ? 4 : 2);
        grid.add(`${position.gridRow}:${position.gridColumn}`);
      });
      assert.equal(grid.size, count);
      const next = dealRound(game.players, 2, 4, (game.dealer + 1) % count, 2);
      assert.equal(next.turn, (starter + 1) % count);
      assert.deepEqual(next.players.map(p => [p.name, p.teamIndex]), game.players.map(p => [p.name, p.teamIndex]));
    }
  });
}
