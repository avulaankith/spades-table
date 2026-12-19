import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { transformWithEsbuild } from "vite";
const url = new URL("./RoundScoreHistory.jsx", import.meta.url);
const { code } = await transformWithEsbuild(await readFile(url, "utf8"), url.pathname, { loader: "jsx", jsx: "automatic" });
const resolved = code.replace(/from "([^"]+)"/g, (_, name) => `from ${JSON.stringify(import.meta.resolve(name))}`);
const { default: History, GameStatistics } = await import(`data:text/javascript;base64,${Buffer.from(resolved).toString("base64")}`);
const render = game => renderToStaticMarkup(createElement(History, { game }));
const game = { teams: [{ name: "North" }, { name: "South" }], scoreHistory: [{ roundNumber: 1, cards: 3, entries: [
  { name: "North", bid: 2, tricks: 3, blindBid: true, points: -10, previousScore: 20, score: 10, bagsAdded: 1, bagsRemoved: 5, bags: 0 },
  { name: "South", bid: 1, tricks: 0, points: -10, previousScore: 0, score: -10, bagsAdded: 0, bagsRemoved: 0, bags: 0 }
] }] };
test("team round cards show totals, bids, wins and bag penalties without wide tables", () => {
  const html = render(game);
  assert.equal((html.match(/class="round-result-card"/g) ?? []).length, 2);
  assert.match(html, /North/); assert.match(html, /South/);
  assert.match(html, /Total 10/); assert.match(html, /Total -10/);
  assert.match(html, /2 ×2/); assert.match(html, /Contract made/); assert.match(html, /Contract missed/);
  assert.match(html, /−50 bag penalty/);
  assert.doesNotMatch(html, /<table|rowspan/);
});
test("round selector defaults to the latest completed round and keeps earlier rounds accessible", () => {
  const latest = { ...game.scoreHistory[0], roundNumber: 2, cards: 4 };
  const html = render({ ...game, teams: [], scoreHistory: [...game.scoreHistory, latest] });
  assert.match(html, /Round 2 results/);
  assert.match(html, /value="1"/); assert.match(html, /value="2" selected/);
  assert.equal((html.match(/class="round-result-card"/g) ?? []).length, 2);
  assert.match(render({ ...game, scoreHistory: [] }), /first completed round/);
});

test("team statistics include player wins and individual statistics have no team-only section", () => {
  const players = [{name:"Alex",teamIndex:0,score:10,setsWon:3,bags:1},{name:"Sam",teamIndex:1,score:20,setsWon:4,bags:0}];
  const teams = [{name:"North",score:10,setsWon:3,bags:1},{name:"South",score:20,setsWon:4,bags:0}];
  const teamHtml = renderToStaticMarkup(createElement(GameStatistics,{game:{...game,players,teams}}));
  assert.match(teamHtml,/Standings &amp; stats/);assert.match(teamHtml,/Contracts made/);assert.match(teamHtml,/Bag penalties/);
  assert.match(teamHtml,/Player wins · 2 players/);assert.match(teamHtml,/Alex/);assert.match(teamHtml,/3 wins/);
  const individual = renderToStaticMarkup(createElement(GameStatistics,{game:{...game,players,teams:[]}}));
  assert.doesNotMatch(individual,/Player wins ·/);assert.match(individual,/Alex/);assert.match(individual,/Sam/);
});
