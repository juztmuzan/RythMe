import test from 'node:test';
import assert from 'node:assert/strict';
import { WEATHERS, weatherAt, weatherOf, weathers } from '../renderer/js/imagery.mjs';

test('a word calls its weather, whatever stands around it', () => {
  assert.equal(weatherOf('RAIN,'), 'rain');
  assert.equal(weatherOf('"fire"'), 'fire');
  assert.equal(weatherOf("winter's"), 'snow');
  assert.equal(weatherOf('hujan'), 'rain');
  assert.equal(weatherOf('bintang...'), 'stars');
  assert.equal(weatherOf('桜が'), 'petals');
  assert.equal(weatherOf('바다'), 'sea');
});
test('parts of other words do not count', () => {
  for (const w of ['train', 'brain', 'price', 'firefighter', 'started', 'season', 'slight', 'apinya?', 'love', '', '...', "I'm"]) assert.equal(weatherOf(w), null, w);
});
test('it begins a moment before the word is sung, not when the line begins', () => {
  const [w] = weathers([{ time: 10, end: 14, text: 'standing in the rain', words: [{ time: 10, text: 'standing' }, { time: 11, text: 'in' }, { time: 11.5, text: 'the' }, { time: 12.4, text: 'rain' }] }]);
  assert.ok(w.start < 12.4 && w.start > 10.8); assert.equal(w.kind, 'rain'); assert.equal(w.word, 'rain');
});
test('without times for the words, the place in the line decides', () => {
  const [w] = weathers([{ time: 10, end: 14, text: 'aa aa aa rain' }]);
  assert.ok(w.start > 11 && w.start < 12.8);
  assert.equal(weathers([{ time: .4, end: 3, text: 'rain' }])[0].start, 0);
});
test('the same word again keeps it, another must wait, and two never overlap', () => {
  const at = (time, text) => ({ time, end: time + 1, text }), list = weathers([at(1, 'rain'), at(5, 'rain'), at(6, 'fire'), at(7, 'snow'), at(40, 'stars')]);
  assert.deepEqual(list.map(w => w.kind), ['rain', 'fire', 'stars']);
  for (let i = 1; i < list.length; i++) assert.ok(list[i - 1].end <= list[i].start);
  assert.equal(weatherAt([{ start: 1, end: 2, kind: 'rain' }], .5), null); assert.equal(weatherAt(list, 4), 'rain'); assert.equal(weatherAt(list, 5.5), 'fire'); assert.equal(weatherAt(list, 30), null); assert.equal(weatherAt(list, 39.5), 'stars'); assert.equal(weatherAt(list, 41), 'stars');
});
test('empty lyrics and lines without an end do no harm', () => {
  assert.deepEqual(weathers([]), []); assert.equal(weatherAt([], 3), null);
  assert.equal(weathers([{ time: 2, text: 'ocean' }, { time: 9 }]).length, 1);
  assert.equal(WEATHERS.length, 7);
});
