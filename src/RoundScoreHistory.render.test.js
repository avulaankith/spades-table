import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { transformWithEsbuild } from "vite";
const url = new URL("./RoundScoreHistory.jsx", import.meta.url);
const { code } = await transformWithEsbuild(await readFile(url, "utf8"), url.pathname, { loader: "jsx", jsx: "automatic" });
const resolved = code.replace(/from "([^"]+)"/g, (_, name) => `from ${JSON.stringify(import.meta.resolve(name))}`);
const { default: History } = await import(`data:text/javascript;base64,${Buffer.from(resolved).toString("base64")}`);
const render = game => renderToStaticMarkup(createElement(History, { game }));
const game = { teams: [{ name: "North" }, { name: "South" }], scoreHistory: [{ roundNumber: 1, cards: 3, entries: [
  { name: "North", bid: 2, tricks: 3, blindBid: true, points: -10, previousScore: 20, score: 10, bagsAdded: 1, bagsRemoved: 5, bags: 0 },
  { name: "South", bid: 1, tricks: 0, points: -10, previousScore: 0, score: -10, bagsAdded: 0, bagsRemoved: 0, bags: 0 }
] }] };
test("restored team history retains bids, wins, blind labels, bag penalties and score changes", () => {
  const html = render(game);
  assert.equal((html.match(/<tr>/g) ?? []).length, 3);
  assert.match(html, />North<.*>South</);
  assert.match(html, /20 → 10/);
  assert.match(html, /0 → -10/);
  assert.match(html, /Blind · double if made/);
  assert.match(html, /\+1 \/ 5 \/ 0/);
  assert.match(html, /rowspan="2"/);
});
test("individual history and empty team history still render", () => {
  assert.match(render({ ...game, teams: [] }), /Score change/);
  assert.match(render({ ...game, scoreHistory: [] }), /first completed round/);
});

test("round history displays zero bids as zero", () => {
  const html = render({ teams: [], scoreHistory: [{ ...game.scoreHistory[0], entries: [
    { ...game.scoreHistory[0].entries[0], bid: 0, blindBid: false }
  ] }] });
  assert.match(html, /<td>0<\/td>/);
  assert.doesNotMatch(html, /No additional bid/);
});
