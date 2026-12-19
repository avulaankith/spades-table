import test from 'node:test';
import assert from 'node:assert/strict';
import { freshGame } from './gameSetup.js';
import { isBlindBidAllowed, applyBid } from './gameLogic.js';
import { isBidHandHidden } from './bidVisibility.js';
import { blindBidRuleLabel } from './blindBidRules.js';
for (const teams of [[], ['A', 'B']]) {
  test(`standard mode disables blind actions and reveals cards: ${teams.length ? 'teams' : 'individual'}`, () => {
    const game = freshGame(['A', 'B', 'C', 'D'], 1, teams, 3, 0, { blindBidEnabled: false });
    assert.equal(isBlindBidAllowed(game), false);
    assert.equal(isBidHandHidden(game, 0), false);
    assert.equal(applyBid(game, 1, true), game);
    assert.notEqual(applyBid(game, 1, false), game);
    assert.match(blindBidRuleLabel(game), /Standard play/);
  });
}
test('blind range represents inclusive round numbers even when starting cards differ', () => {
  const game = freshGame(['A', 'B'], 1, [], 5, 0, {blindBidEnabled: true, blindBidFromCards: 6, blindBidThroughCards: 9});
  assert.match(blindBidRuleLabel(game), /Rounds 2–5/);
  for (let cards = 5; cards <= 10; cards++) assert.equal(isBlindBidAllowed({...game, roundCards: cards}), cards >= 6 && cards <= 9);
});
