import test from 'node:test';
import assert from 'node:assert/strict';
import { freshGame, dealRound } from './gameSetup.js';
import { applyBid, completeRound, usesIndividualTeamBids } from './gameLogic.js';
import { isBidHandHidden } from './bidVisibility.js';

for (const count of [4, 6]) {
  test(`${count} teammates bid separately in clockwise order and build a single contract`, () => {
    let game = freshGame(Array.from({length: count}, (_, i) => `P${i}`), 1, ['A','B'], 5, count - 1);
    const initial = structuredClone(game);
    for (let step = 0; step < count; step++) {
      const index = (count - 1 + step) % count;
      assert.equal(game.bidIndex, index);
      assert.equal(game.phase, 'bidding');
      assert.equal(applyBid(game, 1, false, (index + 1) % count), game);
      game = applyBid(game, index % 2 + 1, false, index);
      for (let t = 0; t < 2; t++) {
        const members = game.players.filter(p => p.teamIndex === t && p.bid !== null);
        assert.equal(game.teams[t].bid, members.length ? members.reduce((n,p) => n+p.bid,0) : null);
      }
    }
    assert.equal(game.phase, 'playing');
    assert.equal(game.turn, count - 1);
    assert.ok(game.players.every(p => p.bid !== null));
    assert.equal(game.teams[0].bid, count / 2);
    assert.equal(game.teams[1].bid, count);
    assert.ok(initial.players.every(p => p.bid === null));
  });
  test(`${count} players retain independent blind decisions after a teammate bids or reveals`, () => {
    let game = freshGame(Array.from({length:count}, (_,i) => `P${i}`),1,['A','B'],5);
    game.bidReveal = true;
    assert.equal(isBidHandHidden(game,0),false);
    assert.equal(isBidHandHidden(game,2),true);
    game = applyBid(game,1);
    assert.equal(isBidHandHidden(game,0),false);
    assert.equal(isBidHandHidden(game,2),true);
    game = applyBid(game,1);
    game = applyBid(game,2,true);
    assert.equal(game.players[2].blindBid,true);
    assert.equal(game.teams[0].bid,3);
    assert.equal(game.teams[0].blindBidTotal,2);
  });
}

for (const made of [true,false]) {
  test(`mixed normal/blind contributions ${made ? 'make' : 'miss'} the team contract with exact scoring and one bag penalty`, () => {
    let game = freshGame(['A','B','C','D'],1,['AC','BD'],8);
    game = applyBid(game,2,true);
    game = applyBid(game,1);
    game = applyBid(game,1);
    game = applyBid(game,1);
    game.teams[0].bags=4;
    game.players[0].tricks=made ? 1 : 0;
    game.players[2].tricks=2;
    // A made contract with one overtrick crosses the shared five-bag threshold.
    if (made) game.players[2].tricks=3;
    game.phase='trickComplete';
    const scored=completeRound(game);
    assert.equal(scored.teams[0].score,made ? 0 : -30);
    assert.equal(scored.teams[0].bags,made ? 0 : 4);
    assert.equal(scored.scoreHistory[0].entries[0].bid,3);
    assert.equal(scored.scoreHistory[0].entries[0].blindBidTotal,2);
    assert.equal(scored.scoreHistory[0].entries[0].bagsRemoved,made ? 5 : 0);
    const next=dealRound(scored.players,1,9,0,2);
    assert.ok(next.players.every(p=>p.bid===null && p.blindBid===false));
  });
}

test('a blind zero contribution does not double a teammate’s normal bid', () => {
  let game = freshGame(['A','B','C','D'],1,['AC','BD'],3);
  game = applyBid(game,0,true);
  game = applyBid(game,1);
  game = applyBid(game,2);
  game = applyBid(game,1);
  assert.equal(game.teams[0].blindBid,true);
  assert.equal(game.teams[0].blindBidTotal,0);
  game.players[2].tricks=2;
  game.phase='trickComplete';
  const scored=completeRound(game);
  assert.equal(scored.teams[0].score,20);
  assert.equal(scored.scoreHistory[0].entries[0].blindBid,true);
});

test('larger team games and individual games retain their bidding mode',()=>{
  let large=freshGame(Array.from({length:8},(_,i)=>`P${i}`),1,['A','B'],3);
  assert.equal(usesIndividualTeamBids(large),false);
  large=applyBid(applyBid(large,1),2);
  assert.equal(large.phase,'playing');
  assert.deepEqual(large.teams.map(t=>t.bid),[1,2]);
  assert.equal(usesIndividualTeamBids(freshGame(['A','B','C','D'],1,[],3)),false);
});
