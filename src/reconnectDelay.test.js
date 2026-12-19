import test from 'node:test';
import assert from 'node:assert/strict';
import { reconnectDelay } from './reconnectDelay.js';
test('mobile reconnect retries back off and remain bounded with jitter',()=>{
  assert.deepEqual([0,1,2,3,4,5,100].map(i=>reconnectDelay(i,()=>0)),[1000,2000,4000,8000,16000,30000,30000]);
  assert.equal(reconnectDelay(5,()=>0.998),30499);
});
