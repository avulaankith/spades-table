import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { transformWithEsbuild } from "vite";

// Exercise actual JSX output without a browser or a listening development server.
const sourceUrl = new URL("./TrickStatus.jsx", import.meta.url);
const { code } = await transformWithEsbuild(await readFile(sourceUrl, "utf8"), sourceUrl.pathname, { loader: "jsx", jsx: "automatic" });
const resolved = code.replace(/from "([^"]+)"/g, (_, specifier) =>
  `from ${JSON.stringify(specifier.startsWith(".") ? new URL(specifier, sourceUrl).href : import.meta.resolve(specifier))}`);
const { default: TrickStatus } = await import(`data:text/javascript;base64,${Buffer.from(resolved).toString("base64")}`);
const render = game => renderToStaticMarkup(createElement(TrickStatus, { game }));
const table = { phase: "playing", deckCount: 2, teams: [{ name: "North & South" }],
  players: Array.from({ length: 8 }, (_, i) => ({ name: i ? `Player ${i + 1}` : "Alex <A>", teamIndex: 0 })),
  trick: [{ playerIndex: 0, card: { rank: "K", suit: "♥", value: 11, deck: 1 } }] };

test("large-table summary renders winning card, player, team and lead suit accessibly", () => {
  const html = render(table);
  assert.match(html, /role="status"/);
  assert.match(html, /aria-live="polite"/);
  assert.match(html, /Suit to follow/);
  assert.match(html, /♥.*Hearts/);
  assert.match(html, /Follow this suit if you have it/);
  assert.match(html, /trick-status-card red/);
  assert.match(html, /K♥/);
  assert.match(html, /Deck 2/);
  assert.match(html, /Alex &lt;A&gt;.*North &amp; South/);
  assert.match(html, /1 \/ 8 cards played/);
});

test("summary resets, omits team in individual games, and labels completed tricks", () => {
  const individual = render({ ...table, teams: [], deckCount: 1 });
  assert.doesNotMatch(individual, /North|Deck 2|undefined/);
  const empty = render({ ...table, trick: [] });
  assert.match(empty, /Any suit/);
  assert.match(empty, /No cards played yet/);
  assert.doesNotMatch(empty, /K♥|Alex/);
  const complete = render({ ...table, phase: "trickComplete" });
  assert.match(complete, /Winning card/);
  assert.match(complete, /Suit led/);
  assert.equal(render({ ...table, phase: "bidding" }), "");
});
