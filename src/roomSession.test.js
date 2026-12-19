import assert from "node:assert/strict";
import test from "node:test";
import { readRoomSession, saveRoomSession } from "./roomSession.js";

function storage() {
  let value = null;
  return { getItem: () => value, setItem: (_, next) => { value = next; }, removeItem: () => { value = null; } };
}
const host = { code: "ABC234", resumeToken: "host-secret", isHost: true, name: "Host name" };

test("saved room restores name and credentials on the matching room URL", () => {
  const saved = storage();
  saveRoomSession(saved, host);
  assert.deepEqual(readRoomSession(saved), host);
  assert.deepEqual(readRoomSession(saved, host.code), host);
  assert.equal(readRoomSession(saved, "DEF234"), null);
});

test("guests resume only their own invite and leaving clears the saved session", () => {
  const saved = storage();
  const guest = { ...host, isHost: false, resumeToken: "guest-secret" };
  saveRoomSession(saved, guest);
  assert.deepEqual(readRoomSession(saved, guest.code), guest);
  assert.equal(readRoomSession(saved, "DEF234"), null);
  saveRoomSession(saved, null);
  assert.equal(readRoomSession(saved), null);
});

test("blocked storage and malformed sessions do not break room setup", () => {
  const blocked = { getItem() { throw new Error("blocked"); }, setItem() { throw new Error("blocked"); }, removeItem() { throw new Error("blocked"); } };
  assert.equal(readRoomSession(blocked), null);
  assert.doesNotThrow(() => saveRoomSession(blocked, host));
  assert.doesNotThrow(() => saveRoomSession(blocked, null));
  for (const value of ['{', '{}', 'null', '{"code":"ABC234","isHost":true}']) {
    assert.equal(readRoomSession({ getItem: () => value }), null);
  }
});

test('spectator invites never automatically restore a saved player seat', () => {
  const storage = {getItem:()=>JSON.stringify({code:'ABC234',resumeToken:'saved-seat',isHost:true})};
  assert.equal(readRoomSession(storage,'ABC234',true),null);
  assert.equal(readRoomSession(storage,'ABC234',false).isHost,true);
});
