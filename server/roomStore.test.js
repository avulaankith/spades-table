import assert from "node:assert/strict";
import test from "node:test";
import { mkdtempSync, rmSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createRoomStore } from "./roomStore.js";

test("room checkpoints can be read by a new store and removed rooms stay removed", (t) => {
  const dir = mkdtempSync(join(tmpdir(), "spades-store-"));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const path = join(dir, "private", "rooms.json");
  const store = createRoomStore(path);
  assert.deepEqual(store.load(), []);
  store.save([{ code: "ABC234", seats: [{ resumeToken: "private-token" }] }]);
  assert.deepEqual(createRoomStore(path).load(), [{ code: "ABC234", seats: [{ resumeToken: "private-token" }] }]);
  assert.equal(statSync(path).mode & 0o777, 0o600);
  store.save([]);
  assert.deepEqual(createRoomStore(path).load(), []);
});


test("corrupt checkpoints fail explicitly instead of silently losing rooms", t => {
  const dir = mkdtempSync(join(tmpdir(), "spades-corrupt-"));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const path = join(dir, "rooms.json");
  const store = createRoomStore(path);
  for (const value of ["not JSON", "{}", "null"]) {
    writeFileSync(path, value);
    assert.throws(() => store.load());
  }
});

test('async checkpoints persist the latest snapshot atomically with private file permissions', async t => {
  const dir = mkdtempSync(join(tmpdir(), 'spades-async-store-'));
  t.after(() => rmSync(dir, {recursive:true,force:true}));
  const path = join(dir, 'rooms.json'); const store = createRoomStore(path);
  await store.saveAsync([{code:'ABC234'}]);
  assert.deepEqual(store.load(), [{code:'ABC234'}]);
  await store.saveAsync([]);
  assert.deepEqual(store.load(), []);
  assert.equal(statSync(path).mode & 0o777, 0o600);
});
