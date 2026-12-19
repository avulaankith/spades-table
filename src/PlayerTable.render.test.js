import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {createElement} from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
import {transformWithEsbuild} from 'vite';
import {freshGame} from './gameSetup.js';
import {advanceCompletedTrick, applyPlayCard} from './gameLogic.js';
import {getTrickStatus} from './trickStatus.js';
const source=new URL('./PlayerTable.jsx',import.meta.url);
const {code}=await transformWithEsbuild(await readFile(source,'utf8'),source.pathname,{loader:'jsx',jsx:'automatic'});
const resolved=code.replace(/from "([^"]+)"/g,(_,name)=>`from ${JSON.stringify(import.meta.resolve(name))}`);
const {default:PlayerTable}=await import(`data:text/javascript;base64,${Buffer.from(resolved).toString('base64')}`);
const render=game=>renderToStaticMarkup(createElement(PlayerTable,{game}));
const table=()=>freshGame(Array.from({length:16},(_,i)=>`Player ${i+1}`),2,['North','South'],3);

test('all 16 played cards are visible with their player and team beside their owners on the felt table',()=>{
  const game=table();game.phase='trickComplete';game.trick=game.players.map((p,i)=>({playerIndex:i,card:p.hand[0]}));
  const html=render(game);
  assert.equal((html.match(/<article /g)??[]).length,16);
  assert.equal((html.match(/class="tile-played-card/g)??[]).length,16);
  for(let i=0;i<16;i++) assert.ok(html.includes(`Player ${i+1} played`));
  assert.match(html,/North/);assert.match(html,/South/);assert.match(html,/Team wins/);assert.equal((html.match(/tile-high-label/g)??[]).length,1);
});
test('partial tricks show only played cards and never expose an unplayed hand',()=>{
  const game=table();game.phase='playing';game.trick=[{playerIndex:0,card:game.players[0].hand[0]}];
  const html=render(game);assert.equal((html.match(/class="tile-played-card/g)??[]).length,1);
  assert.equal((html.match(/<article /g)??[]).length,16);
  assert.match(html,/simple-felt-table[^]*simple-player-seat[^]*tile-played-card/);
  assert.doesNotMatch(html,/played-card-tray/);
  assert.doesNotMatch(html,/Player 2 played/);
});
test('new trick clears every old card, suit, winner, and team; first new play creates a fresh summary',()=>{
  let game=table();game.phase='trickComplete';game.lastWinner=3;
  game.trick=game.players.map((p,i)=>({playerIndex:i,card:p.hand[0]}));game.leadSuit=game.trick[0].card.suit;
  const next=advanceCompletedTrick(game);assert.equal(next.turn,3);assert.equal(next.lastWinner,null);assert.equal(next.leadSuit,null);
  assert.equal(next.trickNumber,2);assert.equal(next.trick.length,0);assert.equal(game.trick.length,16);
  const empty=render(next);assert.doesNotMatch(empty,/class="tile-played-card|tile-high-label/);
  const cleared=getTrickStatus(next);assert.equal(cleared.card,null);assert.equal(cleared.teamName,null);assert.equal(cleared.leadSuit,null);
  const card=next.players[3].hand[0];const played=applyPlayCard(next,card.id,3);const status=getTrickStatus(played);
  assert.equal(status.cardsPlayed,1);assert.equal(status.playerName,'Player 4');assert.equal(status.teamName,'South');assert.equal(status.leadSuit,card.suit);assert.equal(status.card.id,card.id);
});
test('advancing the final trick scores the round once and unrelated phases stay unchanged',()=>{
  const game=table();assert.equal(advanceCompletedTrick(game),game);
  game.phase='trickComplete';game.players.forEach(p=>{p.hand=[];p.bid=1;p.tricks=0;});game.teams.forEach(t=>t.bid=1);
  const next=advanceCompletedTrick(game);assert.equal(next.phase,'roundEnd');assert.equal(next.scoreHistory.length,1);assert.equal(advanceCompletedTrick(next),next);
});

test('small team seats show personal bids and the combined team total', () => {
  const game=freshGame(['A','B','C','D'],1,['AC','BD'],5);
  game.players[0].bid=2;game.players[2].bid=1;game.teams[0].bid=3;
  const html=render(game);
  assert.match(html,/Bid 2<small> · Team 3/);
  assert.match(html,/Bid 1<small> · Team 3/);
});
