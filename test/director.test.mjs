import test from 'node:test';
import assert from 'node:assert/strict';
import { plan, sceneAt } from '../renderer/js/director.mjs';

const song = (from, n, each = 4) => Array.from({ length: n }, (_, i) => ({ time: from + i * each, end: from + i * each + each - .5, text: `line ${from} ${i}` }));

test('the show opens with a title card, and a chorus gets a style of its own', () => {
  const lines = [...song(12, 6), ...song(36, 4), ...song(52, 6), ...song(76, 4)];
  const show = plan(lines, [{ start: 36, end: 52 }, { start: 76, end: 92 }], 'abc');
  assert.deepEqual(show.map(s => s.kind), ['title', 'verse', 'reff', 'verse', 'reff', 'break']);
  assert.notEqual(show[1].style, show[3].style);
  assert.notEqual(show[2].style, show[4].style);
  assert.equal(sceneAt(show, 5).kind, 'title');
  assert.equal(sceneAt(show, 40).kind, 'reff');
});
test('the last of three choruses is the loudest', () => {
  const lines = [...song(10, 4), ...song(26, 4), ...song(42, 4), ...song(58, 4), ...song(74, 4), ...song(90, 4)];
  const show = plan(lines, [26, 58, 90].map(start => ({ start, end: start + 16 })), 'x');
  assert.equal(show.at(-2).style, 'beat');
  assert.ok(show.filter(s => s.style === 'beat').length === 1);
});
test('a long break is a scene, a short pause is not', () => {
  const show = plan([...song(1, 5), ...song(24, 3), ...song(50, 5)], [], 'x');
  assert.deepEqual(show.map(s => s.kind), ['verse', 'break', 'verse', 'break']);
  assert.equal(show[0].start, 0); // no card for an intro of a second
});
test('no scene is over in a moment, and a song always gets the same show', () => {
  const lines = [...song(5, 30, 3)], reffs = [{ start: 23, end: 35 }, { start: 38, end: 50 }];
  const show = plan(lines, reffs, 'song');
  assert.deepEqual(show, plan(lines, reffs, 'song'));
  show.forEach((s, i) => { if (show[i + 1] && s.kind !== 'title') assert.ok(show[i + 1].start - s.start >= 7, `${s.kind} at ${s.start}`); });
});
test('no lyrics, no show', () => { assert.deepEqual(plan([]), []); assert.equal(sceneAt([], 3), null); });
