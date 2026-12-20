import test from "node:test";
import assert from "node:assert/strict";
import { freshGame, createDeck } from "./gameSetup.js";
import { applyBid, applyPlayCard, computerAction, completeRound } from "./gameLogic.js";

for (const count of [2, 3, 4, 6, 8, 10, 12, 14, 16]) {
  for (const decks of [1, 2, 3, 4, 5, 6]) {
    test(`${count} players / ${decks} decks: complete maximum-size rounds in all scoring modes`, () => {
      const deck = createDeck(decks);
      assert.equal(deck.length, decks * 52);
      assert.equal(new Set(deck.map(card => card.id)).size, deck.length);
      for (const teams of count >= 4 ? [[], ["A", "B"]] : [[]]) {
        const cards = Math.floor(decks * 52 / count);
        let game = freshGame(Array.from({ length: count }, (_, i) => `P${i}`), decks, teams, cards, count - 1);
        const original = structuredClone(game);
        const dealt = new Set(game.players.flatMap(player => player.hand.map(card => card.id)));
        assert.equal(dealt.size, cards * count);
        while (game.phase === "bidding") {
          const index = game.bidIndex;
          game = applyBid(game, computerAction(game, index).bid, false, index);
        }
        assert.equal(game.phase, "playing");
        for (let set = 1; set <= cards; set++) {
          for (let i = 0; i < count; i++) {
            const index = game.turn;
            const action = computerAction(game, index);
            assert.ok(action);
            game = applyPlayCard(game, action.cardId, index);
          }
          assert.equal(game.phase, "trickComplete");
          assert.equal(game.trickHistory.length, set);
          assert.equal(game.players.reduce((sum, player) => sum + player.tricks, 0), set);
          assert.equal(game.players.reduce((sum, player) => sum + player.setsWon, 0), set);
          if (teams.length) assert.equal(game.teams.reduce((sum, team) => sum + team.setsWon, 0), set);
          if (set < cards) game = { ...game, phase: "playing", turn: game.lastWinner, trickNumber: set + 1, trick: [], leadSuit: null };
        }
        assert.deepEqual(new Set(game.trickHistory.flatMap(set => set.cards.map(entry => entry.card.id))), dealt);
        assert.ok(game.players.every(player => player.hand.length === 0));
        game = completeRound(game);
        assert.equal(game.phase, "roundEnd");
        assert.equal(game.scoreHistory.length, 1);
        assert.strictEqual(completeRound(game), game);
        assert.ok((teams.length ? game.teams : game.players).every(entry => Number.isFinite(entry.score) && entry.bags >= 0 && entry.bags < 5));
        assert.ok(original.players.every(player => player.hand.length === cards && player.bid === null));
      }
    });
  }
}

test("actions reject invalid bids, wrong turns, wrong phases and duplicate card plays", () => {
  let game = freshGame(["A", "B"], 1, [], 3);
  for (const bid of [-1, 1.5, NaN, Infinity, "1", 4]) assert.strictEqual(applyBid(game, bid), game);
  assert.strictEqual(applyBid(game, 1, false, 1), game);
  assert.strictEqual(applyPlayCard(game, game.players[0].hand[0].id), game);
  game = applyBid(applyBid(game, 1), 1);
  assert.strictEqual(applyBid(game, 0), game);
  assert.strictEqual(applyPlayCard(game, "missing"), game);
  assert.strictEqual(applyPlayCard(game, game.players[1].hand[0].id, 1), game);
  const cardId = game.players[0].hand[0].id;
  game = applyPlayCard(game, cardId, 0);
  assert.strictEqual(applyPlayCard(game, cardId, 0), game);
  const next = computerAction(game, 1);
  game = applyPlayCard(game, next.cardId, 1);
  assert.strictEqual(applyPlayCard(game, game.players[1].hand[0]?.id), game);
  assert.equal(applyPlayCard(null, "missing"), null);
});

test("team contracts are submitted once, and blind bids obey the configured round range", () => {
  const individual = freshGame(["A", "B"], 1, [], 5);
  assert.equal(applyBid(individual, 0).players[0].bid, 0);
  assert.equal(applyBid(individual, 0, true).players[0].blindBid, true);
  assert.equal(applyBid(individual, 2, true).players[0].blindBid, true);

  const outsideRange = freshGame(["A", "B"], 1, [], 2, 0, {
    blindBidFromCards: 3,
    blindBidThroughCards: 4
  });
  assert.strictEqual(applyBid(outsideRange, 1, true), outsideRange);
  assert.strictEqual(applyBid(outsideRange, 0, true), outsideRange);
  assert.equal(applyBid(outsideRange, 1).players[0].bid, 1);

  const base = freshGame(["A", "B", "C", "D", "E", "F", "G", "H"], 1, ["AC", "BD"], 5);
  assert.equal(applyBid(base, 0, true).teams[0].blindBid, true);
  const first = applyBid(base, 3, true);
  assert.equal(first.teams[0].bid, 3);
  assert.equal(first.teams[0].blindBid, true);
  assert.equal(first.players[2].bid, null);
  assert.equal(first.bidIndex, 1);
  const second = applyBid(first, 2);
  assert.equal(second.phase, "playing");
  assert.equal(second.teams[1].bid, 2);
});

test("zero blind bids advance bidding and score normally in individual and team games", () => {
  for (const [names, teams] of [
    [["A", "B"], []],
    [["A", "B", "C", "D"], ["AC", "BD"]],
    [["A", "B", "C", "D", "E", "F", "G", "H"], ["ACEG", "BDFH"]]
  ]) {
    let game = freshGame(names, 1, teams, 3);
    while (game.phase === "bidding") game = applyBid(game, 0, true);
    assert.equal(game.phase, "playing");
    assert.ok((teams.length ? game.teams : game.players).every(entry => entry.bid === 0));
    assert.ok((teams.length ? game.teams : game.players).every(entry => entry.blindBid));
    game.players[0].tricks = 1;
    game.phase = "trickComplete";
    const result = completeRound(game);
    assert.equal(result.scoreHistory[0].entries[0].points, 0);
    assert.equal(result.scoreHistory[0].entries[0].bagsAdded, 1);
    assert.equal(result.scoreHistory[0].entries[0].blindBid, true);
  }
});

test("playing rejects a revoke and leaves the original hand intact", () => {
  let game = freshGame(["A", "B"], 1, [], 2);
  game = applyBid(applyBid(game, 1), 1);
  game.players[0].hand = [{ id: "lead", suit: "♥", value: 2 }];
  game.players[1].hand = [{ id: "follow", suit: "♥", value: 3 }, { id: "trump", suit: "♠", value: 12 }];
  game = applyPlayCard(game, "lead");
  assert.strictEqual(applyPlayCard(game, "trump"), game);
  const played = applyPlayCard(game, "follow");
  assert.equal(played.lastWinner, 1);
  assert.equal(game.players[1].hand.length, 2);
});
