import test from 'node:test';
import assert from 'node:assert/strict';
import { createCheckpointWriter } from './checkpointWriter.js';

test('bursts retain only the newest snapshot and flush before shutdown', async () => {
  const writes = [];
  const writer = createCheckpointWriter(async value => writes.push(value));
  for (let revision = 0; revision < 500; revision++) writer.save({ revision });
  await writer.flush();
  assert.deepEqual(writes, [{ revision: 499 }]);
});
test('updates arriving during disk IO are serialized and the newest update wins', async () => {
  let release; const writes = [];
  const writer = createCheckpointWriter(async value => {
    writes.push(value);
    if (value === 1) await new Promise(resolve => { release = resolve; });
  });
  writer.save(1); const flushing = writer.flush();
  writer.save(2); writer.save(3); release();
  await flushing;
  assert.deepEqual(writes, [1, 3]);
});
test('failed checkpoints retain the pending snapshot for a later retry', async () => {
  let fail = true; const writes = [];
  const writer = createCheckpointWriter(async value => { if (fail) throw Error('disk unavailable'); writes.push(value); });
  writer.save(1); await assert.rejects(writer.flush(), /disk unavailable/);
  fail = false; await writer.flush();
  assert.deepEqual(writes, [1]);
});
