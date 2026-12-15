import assert from "node:assert/strict";
import test from "node:test";
import { mkdtempSync, rmSync, statSync } from "node:fs";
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
