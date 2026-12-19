import test from 'node:test';
import assert from 'node:assert/strict';
import {freshGame} from './gameSetup.js';
import {applyBid,applyPlayCard,advanceCompletedTrick,canPlay} from './gameLogic.js';

for(const teams of [false,true]){
  test(`16-player ${teams?'team':'individual'} round enforces single turns, clockwise play, winner leads, and exact scores`,()=>{
    let game=freshGame(Array.from({length:16},(_,i)=>`Player ${i+1}`),2,teams?['North','South']:[],3,5,{blindBidEnabled:true});
    const entities=teams?game.teams:game.players;
    entities.forEach(entity=>{entity.bags=4;entity.score=30;});
    while(game.phase==='bidding'){
      const bidder=game.bidIndex;
      assert.equal(applyBid(game,1,true,(bidder+1)%16),game,'out-of-turn bids must not apply');
      game=applyBid(game,1,bidder%2===0,bidder);
    }
    let plays=0;
    while(game.phase==='playing' || game.phase==='trickComplete'){
      if(game.phase==='trickComplete'){
        const winner=game.lastWinner;const next=advanceCompletedTrick(game);
        if(next.phase==='playing'){assert.equal(next.turn,winner);assert.deepEqual(next.trick,[]);assert.equal(next.leadSuit,null);}
        game=next;continue;
      }
      const actor=game.turn, player=game.players[actor];
      const card=player.hand.find(c=>canPlay(c,player,game.trick,game.leadSuit));
      assert.ok(card);
      assert.equal(applyPlayCard(game,card.id,(actor+1)%16),game,'only the active player may play');
      const before=game.trick.length;
      const next=applyPlayCard(game,card.id,actor);
      assert.notEqual(next,game);assert.equal(next.trick.length,before+1);
      assert.equal(next.players[actor].hand.length,player.hand.length-1);
      if(next.phase==='playing')assert.equal(next.turn,(actor+1)%16);
      else assert.equal(next.trick.length,16);
      game=next;plays++;
    }
    assert.equal(plays,48);assert.equal(game.phase,'roundEnd');assert.equal(game.scoreHistory.length,1);
    const completed=teams?game.teams:game.players;
    completed.forEach((entity,index)=>{
      const tricks=teams?game.players.filter(p=>p.teamIndex===index).reduce((sum,p)=>sum+p.tricks,0):entity.tricks;
      const made=tricks>=entity.bid;const added=made?tricks-entity.bid:0;
      const bags=4+added;const penalty=Math.floor(bags/5)*50;
      const points=(made?entity.bid*10*(entity.blindBid?2:1):-entity.bid*10)-penalty;
      assert.equal(entity.score,30+points);assert.equal(entity.bags,bags%5);
      assert.equal(game.scoreHistory[0].entries[index].points,points);
    });
    assert.equal(game.players.reduce((sum,p)=>sum+p.setsWon,0),3);
    if(teams)assert.equal(game.teams.reduce((sum,t)=>sum+t.setsWon,0),3);
  });
}
