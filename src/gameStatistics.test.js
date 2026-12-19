import test from 'node:test';
import assert from 'node:assert/strict';
import {getGameStatistics} from './gameStatistics.js';
for(const teamMode of [false,true]){
  test(`${teamMode?'team':'individual'} statistics use contracts, not score sign, and include penalties`,()=>{
    const entities=[{name:'North',score:-10,setsWon:7,bags:2},{name:'South',score:20,setsWon:4,bags:0}];
    const game={teams:teamMode?entities:[],players:teamMode?[]:entities,scoreHistory:[{entries:[
      {bid:2,tricks:3,points:-10,blindBid:true,bagsRemoved:5},
      {bid:2,tricks:1,points:-20,blindBid:false,bagsRemoved:0}
    ]},{entries:[{bid:3,tricks:1,blindBid:true,bagsRemoved:0},{bid:2,tricks:2,blindBid:false,bagsRemoved:0}]}]};
    const [south,north]=getGameStatistics(game);assert.equal(south.name,'South');assert.equal(north.name,'North');
    assert.equal(north.made,1);assert.equal(north.missed,1);assert.equal(north.blindMade,1);assert.equal(north.blindContracts,2);
    assert.equal(north.penalties,50);assert.equal(north.wins,7);assert.equal(north.bags,2);assert.equal(south.made,1);
  });
}
test('empty history reports zero completed contracts and keeps current wins',()=>{
  const [row]=getGameStatistics({teams:[],players:[{name:'Alex',score:0,setsWon:2,bags:0}],scoreHistory:[]});
  assert.equal(row.contracts,0);assert.equal(row.made,0);assert.equal(row.wins,2);
});
