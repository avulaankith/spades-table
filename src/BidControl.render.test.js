import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { transformWithEsbuild } from "vite";
import { freshGame } from "./gameSetup.js";
import { applyBid, completeRound } from "./gameLogic.js";
import { isBidHandHidden } from "./bidVisibility.js";

const sourceUrl = new URL("./BidControl.jsx", import.meta.url);
const { code } = await transformWithEsbuild(await readFile(sourceUrl, "utf8"), sourceUrl.pathname, { loader: "jsx", jsx: "automatic" });
const resolved = code.replace(/from "([^"]+)"/g, (_, name) => `from ${JSON.stringify(import.meta.resolve(name))}`);
const { default: BidControl } = await import(`data:text/javascript;base64,${Buffer.from(resolved).toString("base64")}`);
const render = props => renderToStaticMarkup(createElement(BidControl, {
  roundCards: 3, playerName: "Alex", blindBidAvailable: true, handRevealed: false,
  onBid() {}, onRevealHand() {}, ...props
}));

for (const teamMode of [false, true]) {
  test(`${teamMode ? "team" : "individual"} bidding exposes the double-score action and bid selector immediately`, () => {
    const html = render({ teamMode });
    assert.match(html, /Set bid without seeing cards · ×2/);
    assert.match(html, /Double score/);
    assert.match(html, /20 points instead of 10/);
    assert.match(html, /A missed bid loses 20 points/);
    assert.match(html, /Reveal cards and bid normally/);
    assert.match(html, /<select/);
    assert.match(html, /<option value="0">0 tricks<\/option>/);
    assert.doesNotMatch(html, /disabled/);
  });
}

test("zero remains available when it is the only allowed bid", () => {
  const html = render({ maxBid: 0, blindBidEnabled: false });
  assert.match(html, /<option value="0" selected="">/);
});

test("a blind zero bid is available and explains its scoring", () => {
  const html = render({ maxBid: 0 });
  assert.match(html, /<option value="0" selected="">/);
  assert.match(html, /A blind zero bid earns no contract points/);
  assert.doesNotMatch(html, /disabled/);
});

test("small-team blind bidding explains the team contract and why it can be unavailable", () => {
  const available = render({ teamBlindBid: true });
  assert.match(available, /A blind bid is the whole team/);
  assert.match(available, /Set team bid without seeing cards/);
  const unavailable = render({
    teamBlindBid: true,
    blindBidAvailable: false,
    blindBidUnavailableReason: "Your team has already bid normally; place a normal bid."
  });
  assert.match(unavailable, /Your team has already bid normally/);
  assert.match(unavailable, /Lock normal bid/);
});

test("unavailable blind bids stay visible with a reason and a normal-bid action", () => {
  const revealed = render({ handRevealed: true });
  assert.match(revealed, /disabled=""[^>]*>Set bid without seeing cards/);
  assert.match(revealed, /Cards already revealed/);
  assert.match(revealed, /Lock normal bid/);
  const outsideRange = render({ blindBidAvailable: false });
  assert.match(outsideRange, /Blind bids are outside the round range/);
  assert.match(outsideRange, /Lock normal bid/);
});

test("waiting individual players cannot see their cards before their blind-bid choice", () => {
  const game = freshGame(["A", "B", "C"], 1, [], 3);
  assert.ok(game.players.every((_, index) => isBidHandHidden(game, index)));
  game.bidReveal = true;
  assert.equal(isBidHandHidden(game, 0), false);
  assert.equal(isBidHandHidden(game, 1), true);
  const next = applyBid(game, 1);
  assert.equal(isBidHandHidden(next, 0), false);
  assert.equal(isBidHandHidden(next, 1), true);
  assert.equal(isBidHandHidden({ ...next, phase: "playing" }, 1), false);
  assert.equal(isBidHandHidden({ ...next, blindBidFromCards: 4 }, 1), false);
  assert.equal(isBidHandHidden(game, null), false);
});

test("teams keep hands hidden until their team reveals or places its contract", () => {
  const game = freshGame(["A", "B", "C", "D", "E", "F", "G", "H"], 1, ["AC", "BD"], 3);
  game.bidRevealedTeamIndex = 0;
  assert.equal(isBidHandHidden(game, 0), false);
  assert.equal(isBidHandHidden(game, 2), false);
  assert.equal(isBidHandHidden(game, 1), true);
  const next = applyBid(game, 2);
  assert.equal(isBidHandHidden(next, 0), false);
  assert.equal(isBidHandHidden(next, 1), true);
});

for (const teams of [[], ["AC", "BD"]]) {
  test(`${teams.length ? "team" : "individual"} blind bids score double and are recorded in round history`, () => {
    let game = freshGame(teams.length ? ["A", "B", "C", "D", "E", "F", "G", "H"] : ["A", "B"], 1, teams, 3);
    game = applyBid(game, 2, true);
    while (game.phase === "bidding") game = applyBid(game, 1);
    game.players[0].tricks = 2;
    game.players[1].tricks = 1;
    game.phase = "trickComplete";
    const result = completeRound(game);
    const score = teams.length ? result.teams[0].score : result.players[0].score;
    assert.equal(score, 40);
    assert.equal(result.scoreHistory[0].entries[0].blindBid, true);
    assert.equal(result.scoreHistory[0].entries[0].points, 40);
  });
}

test('standard play hides the special mode entirely', () => {
  const html = render({ blindBidEnabled: false, blindBidAvailable: false });
  assert.doesNotMatch(html, /Double score|Set bid without|Reveal cards/);
  assert.match(html, /Lock normal bid/);
});
