import test from 'node:test';
import assert from 'node:assert/strict';
import { freshGame, dealRound } from './gameSetup.js';
import { applyBid, completeRound, isTeamBlindBidAvailable, usesIndividualTeamBids } from './gameLogic.js';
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
  test(`${count} players: a normal bid prevents teammates bidding blind`, () => {
    let game = freshGame(Array.from({length:count}, (_,i) => `P${i}`),1,['A','B'],5);
    game.bidReveal = true;
    assert.equal(isBidHandHidden(game,0),false);
    assert.equal(isBidHandHidden(game,2),true);
    game = applyBid(game,0);
    assert.equal(isBidHandHidden(game,0),false);
    assert.equal(isBidHandHidden(game,2),false);
    assert.equal(isTeamBlindBidAvailable(game,2),false);
    assert.equal(isTeamBlindBidAvailable(game,1),true);
    game = applyBid(game,1);
    assert.equal(applyBid(game,2,true),game);
    game = applyBid(game,2);
    assert.equal(game.teams[0].bid,2);
  });
  for (const made of [true,false]) {
    test(`${count} players: a ${made ? 'made' : 'missed'} team blind bid skips teammates and scores the whole contract`, () => {
    let game = freshGame(Array.from({length:count}, (_,i) => `P${i}`),1,['A','B'],5);
    game = applyBid(game,2,true);
    assert.equal(game.bidIndex,1);
    assert.equal(game.teams[0].bid,2);
    assert.equal(isBidHandHidden(game,2),false);
    game = applyBid(game,1);
    assert.equal(game.bidIndex,3);
    while (game.phase === 'bidding') game = applyBid(game,1);
    assert.ok(game.players.filter(player => player.teamIndex === 0 && player.name !== 'P0').every(player => player.bid === null));
    game.teams[0].bags=4;
    game.players[2].tricks=made ? 3 : 1;
    game.phase='trickComplete';
    const scored=completeRound(game);
    assert.equal(scored.teams[0].score,made ? -10 : -40);
    assert.equal(scored.teams[0].bags,made ? 0 : 4);
    assert.equal(scored.scoreHistory[0].entries[0].bid,2);
    assert.equal(scored.scoreHistory[0].entries[0].points,made ? -10 : -40);
    assert.equal(scored.scoreHistory[0].entries[0].blindBidTotal,2);
    assert.equal(scored.scoreHistory[0].entries[0].bagsRemoved,made ? 5 : 0);
    const next=dealRound(scored.players,1,9,0,2);
    assert.ok(next.players.every(p=>p.bid===null && p.blindBid===false));
    });
  }
}

test('a blind zero is the whole team bid and has no bonus', () => {
  let game = freshGame(['A','B','C','D'],1,['AC','BD'],3);
  game = applyBid(game,0,true);
  game = applyBid(game,1);
  game = applyBid(game,1);
  assert.equal(game.phase,'playing');
  assert.equal(game.teams[0].blindBid,true);
  assert.equal(game.teams[0].blindBidTotal,0);
  game.players[2].tricks=1;
  game.phase='trickComplete';
  const scored=completeRound(game);
  assert.equal(scored.teams[0].score,0);
  assert.equal(scored.teams[0].bags,1);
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
