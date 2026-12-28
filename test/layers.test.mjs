import { test } from 'node:test';
import assert from 'node:assert/strict';
import { PERSON as P, place, relay, step, tidy } from '../renderer/js/layers.mjs';

test('what is new finds its place, what is gone leaves', () => {
  assert.deepEqual(tidy(null, ['k1', 'k2'], ['ia']), ['k1', 'k2', P, 'ia']);
  assert.deepEqual(tidy(['ia', 'k1', P, 'ib', 'k9'], ['k1', 'k2'], ['ia', 'ic']), ['ia', 'k1', 'k2', P, 'ic']);
  assert.deepEqual(tidy(['k1', P, 'k1'], ['k1'], []), ['k1', P]);
  assert.deepEqual(tidy([P, 'k2'], ['k1', 'k2'], []), [P, 'k2', 'k1']); // in front of the person like the card it joins
});
test('a new layout keeps stickers between the cards', () => assert.deepEqual(relay(['k1', 'ia', 'k2', P, 'k3'], ['k3', 'k1', 'k2']), ['k3', 'ia', 'k1', P, 'k2']));
test('moving to a place', () => {
  assert.deepEqual(place(['k1', 'k2', 'ia'], 'ia', 'k1'), ['k1', 'ia', 'k2']);
  assert.deepEqual(place(['k1', 'k2', 'ia'], 'ia'), ['ia', 'k1', 'k2']);
  assert.deepEqual(place(['k1', 'k2', 'ia'], 'k1', 'ia'), ['k2', 'ia', 'k1']);
});
test('a step goes past the next one it lies on', () => {
  const all = ['k1', 'k2', 'k3', 'ia'], on = (...keys) => k => keys.includes(k);
  assert.deepEqual(step(all, 'ia', -1, on('k1')), ['ia', 'k1', 'k2', 'k3']);
  assert.deepEqual(step(all, 'k1', 1, on('k3')), ['k2', 'k3', 'k1', 'ia']);
  assert.deepEqual(step(all, 'ia', -1, on()), ['k1', 'k2', 'ia', 'k3']);
  assert.deepEqual(step(all, 'ia', 1, on('k1')), all);
  assert.deepEqual(step(all, 'k1', -1, on('k2')), all);
});
