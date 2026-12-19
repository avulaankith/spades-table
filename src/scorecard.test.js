import assert from "node:assert/strict";
import test from "node:test";
import { scorecardData, scorecardText, scorecardSvg, scorecardImage } from "./scorecard.js";
import { completeRound, renameGamePlayer } from "./gameLogic.js";

function game() {
  return completeRound({ phase: "trickComplete", roundIndex: 1, roundCards: 4, firstPlayer: 0, teams: [],
    players: [
      { name: "Same", score: -30, bags: 0, bid: 2, tricks: 4, hand: [{ id: "PRIVATE-CARD" }] },
      { name: "Same", score: 0, bags: 4, bid: 1, tricks: 0, blindBid: true, hand: [] }
    ], trickHistory: [{ winnerIndex: 0, winnerName: "Same", cards: [{ playerIndex: 0, playerName: "Same", card: {} }, { playerIndex: 1, playerName: "Same", card: {} }] }]
  });
}

test("renaming updates indexed history without changing another same-named player or scores", () => {
  const before = game();
  const result = renameGamePlayer(before, 0, " Alex ");
  assert.equal(result.players[0].name, "Alex");
  assert.equal(result.players[1].name, "Same");
  assert.equal(result.players[0].score, -10);
  assert.equal(result.players[0].bags, 2);
  assert.deepEqual(result.players[0].hand, before.players[0].hand);
  assert.equal(result.scoreHistory[0].entries[0].name, "Alex");
  assert.equal(result.scoreHistory[0].entries[1].name, "Same");
  assert.equal(result.trickHistory[0].winnerName, "Alex");
  assert.equal(result.trickHistory[0].cards[1].playerName, "Same");
  assert.equal(result.firstTurnName, "Alex");
  assert.equal(before.players[0].name, "Same");
  assert.equal(renameGamePlayer(before, 0, " "), before);
});

test("final scorecards handle negative-score ties and do not expose cards", () => {
  const finished = { ...game(), phase: "gameEnd", endedEarly: true };
  assert.equal(scorecardData(finished).winners.length, 2);
  assert.match(scorecardText(finished), /completed rounds only/);
  assert.match(scorecardText(finished), /score -30 → -10 \(\+20 points\)/);
  assert.ok(!scorecardText(finished).includes("PRIVATE-CARD"));
  assert.ok(!scorecardSvg(finished).includes("PRIVATE-CARD"));
  assert.match(scorecardSvg(finished), /SHARED VICTORY/);
});

test("shareable scorecards show each round's bid, sets, bags, and score change", () => {
  const finished = game();
  const svg = scorecardSvg(finished);
  assert.match(svg, /FINAL STANDINGS/);
  assert.match(svg, /ROUND BY ROUND/);
  assert.match(svg, /\+2 \/ 0 \/ 2/);
  assert.match(svg, /\+20 pts · -30 → -10/);
  assert.match(scorecardText(finished), /bid 2, 4 sets won, bags \+2 added · 2 left; score -30 → -10 \(\+20 points\)/);
});

test("SVG exports escape names while preserving score values", () => {
  const finished = renameGamePlayer(game(), 0, '<img>&"\'');
  const svg = scorecardSvg(finished);
  assert.ok(svg.includes("&lt;img&gt;&amp;&quot;&apos;"));
  assert.ok(!svg.includes("<img>"));
  assert.ok(svg.includes("-10 pts"));
});

test("team renaming updates members without changing team history or totals", () => {
  const before = { ...game(), teams: [{ name: "Team", score: 50, bags: 2 }], players: game().players.map(player => ({ ...player, teamIndex: 0 })),
    scoreHistory: [{ roundNumber: 1, entries: [{ name: "Team", points: 50, score: 50, bags: 2 }] }] };
  const result = renameGamePlayer(before, 1, "Jordan");
  assert.equal(result.scoreHistory[0].entries[0].name, "Team");
  assert.equal(scorecardData(result).ranked[0].score, 50);
  assert.equal(scorecardData(result).ranked[0].members, "Same · Jordan");
});


test("scorecards cover empty games, unique winners, team members and blind bid history", () => {
  const empty = { teams: [], players: [{ name: "A", score: 0, bags: 0 }], scoreHistory: [] };
  assert.match(scorecardSvg(empty), /NO SCORES YET/);
  assert.match(scorecardText(empty), /No recorded rounds/);
  const winner = { ...empty, players: [{ name: "A very long winning player name that wraps", score: 10, bags: 0 }] };
  assert.match(scorecardSvg(winner), /WINNER/);
  const legacy = { ...winner, scoreHistory: [{ roundNumber: 1, cards: 1, entries: [
    { name: "A", bid: 3, blindBid: true, points: 60, score: 60 },
    { name: "B", bid: 0, points: 0, score: 0, bags: 2 },
    { name: "C", bid: 1, points: 10, score: 10, bagsAdded: 5, bagsRemoved: 5, bags: 0 }
  ] }] };
  assert.match(scorecardText(legacy), /bid 3 \(blind\)/);
  assert.match(scorecardText(legacy), /no additional bid/);
  assert.match(scorecardText(legacy), /5 penalized/);
  assert.doesNotMatch(scorecardText(legacy), /Nil/);
  assert.match(scorecardSvg(legacy), /3 \(blind\)/);
  assert.match(scorecardSvg(legacy), /1 card/);
});

for (const failure of [null, "load", "blob"]) {
  test(`image export ${failure ?? "success"} releases its object URL`, async t => {
    const revoked = [];
    const draws = [];
    t.mock.method(URL, "createObjectURL", () => "blob:test-scorecard");
    t.mock.method(URL, "revokeObjectURL", url => revoked.push(url));
    const oldImage = Object.getOwnPropertyDescriptor(globalThis, "Image");
    const oldDocument = Object.getOwnPropertyDescriptor(globalThis, "document");
    t.after(() => {
      for (const [key, descriptor] of [["Image", oldImage], ["document", oldDocument]]) {
        if (descriptor) Object.defineProperty(globalThis, key, descriptor);
        else delete globalThis[key];
      }
    });
    globalThis.Image = class {
      naturalWidth = 1200;
      naturalHeight = 24000;
      set src(value) { queueMicrotask(() => failure === "load" ? this.onerror(new Error("load failed")) : this.onload()); }
    };
    const canvas = { getContext: () => ({ drawImage: (...args) => draws.push(args) }),
      toBlob: callback => callback(failure === "blob" ? null : new Blob(["png"], { type: "image/png" })) };
    globalThis.document = { createElement: tag => { assert.equal(tag, "canvas"); return canvas; } };
    if (failure) await assert.rejects(scorecardImage(game()), /failed/);
    else {
      const file = await scorecardImage(game());
      assert.equal(file.name, "spades-scorecard.png");
      assert.equal(file.type, "image/png");
      assert.equal(canvas.height, 12000);
      assert.equal(canvas.width, 600);
      assert.equal(draws.length, 1);
    }
    assert.deepEqual(revoked, ["blob:test-scorecard"]);
  });
}
