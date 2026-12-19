import test from 'node:test';
import assert from 'node:assert/strict';
import {getSquareSeatPosition} from './seatLayout.js';
for (const count of [2,3,4,6,8,10,12,14,16]) {
  test(`${count} square seats remain unique and adjacent team seats alternate`,()=>{
    const columns=count>=8 ? 4 : 2;
    const seats=Array.from({length:count},(_,i)=>getSquareSeatPosition(i,columns));
    assert.equal(new Set(seats.map(s=>`${s.gridRow},${s.gridColumn}`)).size,count);
    seats.forEach((seat,i)=>{
      assert.ok(seat.gridColumn>=1 && seat.gridColumn<=columns);
      assert.ok(seat.gridRow>=1 && seat.gridRow<=Math.ceil(count/columns));
      if(i<count-1){const next=seats[i+1];assert.equal(Math.abs(seat.gridRow-next.gridRow)+Math.abs(seat.gridColumn-next.gridColumn),1);}
      if(count%2===0) seats.forEach((other,j)=>{
        if(Math.abs(seat.gridRow-other.gridRow)+Math.abs(seat.gridColumn-other.gridColumn)===1) assert.notEqual(i%2,j%2);
      });
    });
  });
}
