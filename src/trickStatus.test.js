import test from "node:test";
import assert from "node:assert/strict";
import { getTrickStatus } from "./trickStatus.js";

function table(count = 8, teams = true) {
  return {
    phase: "playing", deckCount: 2, leadSuit: "♥", trick: [],
    players: Array.from({ length: count }, (_, index) => ({ name: `Player ${index + 1}`, teamIndex: teams ? index % 2 : null })),
    teams: teams ? [{ name: "North" }, { name: "South" }] : []
  };
}
const play = (playerIndex, suit, rank, value, deck = 0) => ({ playerIndex, card: { suit, rank, value, deck } });

test("empty tricks allow any suit and never display the previous winner", () => {
  const game = table();
  game.lastWinner = 3;
  const status = getTrickStatus(game);
  assert.equal(status.leadSuit, null);
  assert.equal(status.card, null);
  assert.equal(status.playerName, null);
  assert.equal(status.cardsPlayed, 0);
  for (const phase of ["bidding", "gameEnd"]) assert.equal(getTrickStatus({ ...game, phase }), null);
  assert.equal(getTrickStatus(null), null);
});

for (const count of [8, 10, 12, 14, 16]) {
  for (const teams of [false, true]) {
    test(`${count} players / ${teams ? "teams" : "individual"}: high card follows trump, led suit, and duplicate ties`, () => {
      const game = table(count, teams);
      const sequence = [play(count - 1, "♥", "K", 11), play(0, "♣", "A", 12),
        play(1, "♥", "A", 12), play(2, "♠", "2", 0), play(3, "♠", "2", 0, 1)];
      const expectedWinners = [count - 1, count - 1, 1, 2, 3];
      sequence.forEach((entry, index) => {
        game.trick.push(entry);
        const before = structuredClone(game);
        const status = getTrickStatus(game);
        const winner = expectedWinners[index];
        assert.equal(status.playerIndex, winner);
        assert.equal(status.playerName, `Player ${winner + 1}`);
        assert.equal(status.teamName, teams ? game.teams[winner % 2].name : null);
        assert.deepEqual(status.card, game.trick.find(item => item.playerIndex === winner).card);
        assert.equal(status.leadSuit, "♥");
        assert.equal(status.leadSuitName, "Hearts");
        assert.equal(status.cardsPlayed, index + 1);
        assert.equal(status.playerCount, count);
        assert.equal(status.complete, false);
        assert.deepEqual(game, before);
      });
      assert.equal(getTrickStatus({ ...game, phase: "trickComplete" }).complete, true);
      assert.equal(getTrickStatus({ ...game, phase: "roundEnd" }).complete, true);
    });
  }
}

test("every lead suit has an accessible name, including spades on the first play", () => {
  for (const [suit, name] of [["♠", "Spades"], ["♥", "Hearts"], ["♦", "Diamonds"], ["♣", "Clubs"]]) {
    const game = table();
    game.trick = [play(0, suit, "Q", 10)];
    assert.equal(getTrickStatus(game).leadSuitName, name);
  }
});
