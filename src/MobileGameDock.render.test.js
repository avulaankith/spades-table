import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { transformWithEsbuild } from 'vite';
import { freshGame } from './gameSetup.js';
const source = new URL('./MobileGameDock.jsx',import.meta.url);
const {code} = await transformWithEsbuild(await readFile(source,'utf8'),source.pathname,{loader:'jsx',jsx:'automatic'});
const resolved=code.replace(/from "([^"]+)"/g,(_,name)=>`from ${JSON.stringify(import.meta.resolve(name))}`);
const {default:Dock}=await import(`data:text/javascript;base64,${Buffer.from(resolved).toString('base64')}`);
const game=freshGame(['Alex','Sam','Jordan','Pat'],1,['North','South']);
const render=props=>renderToStaticMarkup(createElement(Dock,{game,isMyTurn:true,isSpectator:false,connected:true,onScores(){},...props}));
test('mobile shortcuts provide bidding, scores, and the active player',()=>{
  const html=render({}); assert.match(html,/Your turn/); assert.match(html,/>Bid</); assert.match(html,/>Scores</);
});
test('playing dock preserves lead suit, high card, player and team',()=>{
  const playing={...game,phase:'playing',leadSuit:'♥',trick:[{playerIndex:0,card:{suit:'♥',rank:'A',value:12}}]};
  const html=render({game:playing}); assert.match(html,/Follow ♥ Hearts/);assert.match(html,/High A♥ · Alex \(North\)/);assert.match(html,/>My cards</);
});
test('spectators have no private-hand action and disconnects show reconnection state',()=>{
  assert.doesNotMatch(render({isSpectator:true}),/>Bid<|My cards|Your turn/);
  assert.match(render({connected:false}),/Reconnecting/);
});
