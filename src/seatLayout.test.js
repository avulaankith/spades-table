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

for (const count of [2,3,4,6,8,10,12,14,16]) {
  test(`${count} felt-table seats follow clockwise order, alternate teams, and do not overlap`, async()=>{
    const {getTableSeatLayout,getTableSeatPosition}=await import('./seatLayout.js');
    const {width,height}=getTableSeatLayout(count);
    const seats=Array.from({length:count},(_,i)=>{
      const p=getTableSeatPosition(i,count);return {x:parseFloat(p.left)*width/100,y:parseFloat(p.top)*height/100};
    });
    seats.forEach((seat,i)=>{
      assert.ok(seat.x>=52 && seat.x<=width-52);assert.ok(seat.y>=50 && seat.y<=height-50);
      if(count%2===0) assert.notEqual(i%2,((i+1)%count)%2);
      seats.slice(i+1).forEach(other=>assert.ok(Math.abs(seat.x-other.x)>=104 || Math.abs(seat.y-other.y)>=100,`overlap at seat ${i+1}`));
      if(i<count-1){const next=seats[i+1];const cross=(seat.x-width/2)*(next.y-height/2)-(seat.y-height/2)*(next.x-width/2);assert.ok(cross>=-0.00001);}
    });
  });
}
