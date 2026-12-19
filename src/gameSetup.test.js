import test from "node:test";
import assert from "node:assert/strict";
import { freshGame, dealRound } from "./gameSetup.js";

test("same-player rematches reset scores, bags, bids and histories while preserving settings", () => {
  for (const count of [2, 3, 4, 6, 8, 10, 12, 14, 16]) {
    const names = Array.from({ length: count }, (_, index) => `Renamed ${index}`);
    const teamNames = count >= 4 ? ["North", "South"] : [];
    const old = freshGame(names, 2, teamNames, 5, count - 1, {
      bidHelpEnabled: true,
      blindBidFromCards: 6,
      blindBidThroughCards: Math.floor(104 / count)
    });
    old.players.forEach(player => Object.assign(player, { score: 90, bags: 4, bid: 2, tricks: 3, blindBid: true }));
    old.teams.forEach(team => Object.assign(team, { score: 120, bags: 3, setsWon: 20 }));
    old.scoreHistory.push({ roundNumber: 1 });
    old.trickHistory.push({ setNumber: 1 });
    const next = freshGame(old.players.map(player => player.name), old.deckCount,
      old.teams.map(team => team.name), old.startingCards, (old.firstPlayer + 1) % count,
      {
        bidHelpEnabled: old.bidHelpEnabled,
        blindBidFromCards: old.blindBidFromCards,
        blindBidThroughCards: old.blindBidThroughCards
      });
    assert.deepEqual(next.players.map(player => player.name), names);
    assert.deepEqual(next.teams.map(team => team.name), teamNames);
    assert.equal(next.phase, "bidding");
    assert.equal(next.turn, 0);
    assert.equal(next.bidIndex, 0);
    assert.equal(next.roundIndex, 1);
    assert.equal(next.roundCards, 5);
    assert.equal(next.deckCount, 2);
    assert.equal(next.bidHelpEnabled, true);
    assert.equal(next.blindBidFromCards, 6);
    assert.equal(next.blindBidThroughCards, Math.floor(104 / count));
    assert.deepEqual(next.scoreHistory, []);
    assert.deepEqual(next.trickHistory, []);
    next.players.forEach((player, index) => {
      assert.equal(player.score, 0);
      assert.equal(player.bags, 0);
      assert.equal(player.bid, null);
      assert.equal(player.tricks, 0);
      assert.equal(player.blindBid, false);
      assert.equal(player.setsWon, 0);
      assert.equal(player.hand.length, 5);
      assert.equal(player.teamIndex, teamNames.length ? index % 2 : null);
    });
    next.teams.forEach(team => {
      assert.equal(team.score, 0);
      assert.equal(team.bags, 0);
      assert.equal(team.setsWon, 0);
    });
    assert.equal(new Set(next.players.flatMap(player => player.hand.map(card => card.id))).size, count * 5);
    assert.equal(old.players[0].score, 90);
  }
});

test("dealing the next round retains scores and alternating team seats", () => {
  const game = freshGame(["A", "B", "C", "D"], 1, ["AC", "BD"], 3);
  game.players[0].score = 40;
  game.players[0].blindBid = true;
  const next = dealRound(game.players, 1, 4, 0, 2);
  assert.equal(next.players[0].score, 40);
  assert.equal(next.players[0].blindBid, false);
  game.players[0].setsWon = 4;
  assert.equal(dealRound(game.players, 1, 4, 0, 2).players[0].setsWon, 4);
  assert.deepEqual(next.players.map(player => player.teamIndex), [0, 1, 0, 1]);
  assert.equal(next.roundIndex, 2);
  assert.equal(next.turn, 1);
});
