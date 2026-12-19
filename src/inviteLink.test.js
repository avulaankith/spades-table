import test from 'node:test';
import assert from 'node:assert/strict';
import { createInviteLink } from './inviteLink.js';
for (const base of ['https://example.com/', 'https://example.com/play?room=OLD&spectator=1#old', 'https://example.com/?spectator=0']) {
  test(`invite roles remain distinct from ${base}`, () => {
    const player = new URL(createInviteLink(base, 'ABC123', false));
    const spectator = new URL(createInviteLink(base, 'ABC123', true));
    assert.notEqual(player.href, spectator.href);
    assert.equal(player.searchParams.get('room'), 'ABC123');
    assert.equal(spectator.searchParams.get('room'), 'ABC123');
    assert.equal(player.searchParams.get('spectator'), '0');
    assert.equal(spectator.searchParams.get('spectator'), '1');
    assert.equal(player.hash, '');
    assert.equal(new URL(createInviteLink(base, 'ABC123', { type: 'click' })).searchParams.get('spectator'), '0');
  });
}
