import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { autoLevel, barred, decide, judge, EFFECTS, LOAD } from '../renderer/js/perf.mjs';

const strong = { ram: 14000, cores: 16, hz: 144, software: false }, office = { ram: 8000, cores: 8, hz: 60, software: false }, old = { ram: 3900, cores: 4, hz: 60, software: false };
const count = e => EFFECTS.filter(k => e[k]).length;

test('the automatic mode follows the PC and the battery', () => {
  assert.deepEqual([strong, office, old].map(s => autoLevel(s)), ['max', 'balanced', 'saver']);
  assert.equal(autoLevel({ ...strong, software: true }), 'saver');
  assert.equal(autoLevel(strong, true), 'saver');
  assert.deepEqual([autoLevel(strong, false, 'balanced'), autoLevel(office, false, 'max'), autoLevel(strong, true, 'max')], ['balanced', 'max', 'saver']); // a test knows better
  assert.equal(decide({ level: 'max', specs: strong, lowBattery: true }).level, 'max'); // a mode picked by hand stays
});

test('modes switch their effects, and only what can work here counts', () => {
  assert.equal(count(decide({ level: 'max', specs: strong }).effects), EFFECTS.length);
  assert.equal(count(decide({ level: 'saver', specs: strong }).effects), 0);
  assert.equal(decide({ level: 'max', specs: office }).effects.highRefresh, false);
  const flat = decide({ level: 'max', specs: strong, glass: false }).effects;
  assert.deepEqual([flat.frost, flat.lens, flat.liquid, flat.motion], [false, false, false, true]);
  const own = decide({ level: 'custom', custom: { frost: false }, specs: strong }).effects;
  assert.deepEqual([own.frost, own.lens, own.motion], [false, false, true]);
  const still = decide({ level: 'custom', custom: { motion: false }, specs: strong });
  assert.deepEqual([still.effects.liquid, still.effects.moving, still.wanted.liquid], [false, false, true]); // back again as soon as motion is
  assert.equal(decide({ level: 'nonsense', specs: office }).level, 'balanced');
});

test('Balanced leaves out what costs much, and keeps the glass that only works while touched', () => {
  const { wanted } = decide({ level: 'balanced', specs: office });
  assert.deepEqual(EFFECTS.filter(k => !wanted[k]), ['lens', 'moving', 'highRefresh']);
  assert.deepEqual(EFFECTS.filter(k => LOAD[k] === 3 && wanted[k]), []);
});

test('an effect that cannot work says why', () => {
  const on = Object.fromEntries(EFFECTS.map(k => [k, true])), why = (k, off = {}, here = {}) => barred(k, { ...on, ...off }, { hz: 144, ...here });
  assert.deepEqual(EFFECTS.map(k => why(k)), EFFECTS.map(() => null));
  assert.deepEqual([why('lens', { frost: false }), why('liquid', { motion: false }), why('highRefresh', {}, { hz: 60 }), why('lens', {}, { glass: false })],
    ['frost', 'motion', 'hz', 'glass']);
});

test('the test judges smoothness against the screen', () => {
  const run = (ms, n = 300) => Array(n).fill(ms);
  assert.deepEqual([judge(run(6.94), 144).pick, judge(run(16.7), 60).pick], ['max', 'max']);
  assert.equal(judge(run(14), 144).pick, 'balanced');
  assert.equal(judge(run(40), 60).pick, 'saver');
  assert.equal(judge([...run(16.7, 80), ...run(33.4, 20)], 60).pick, 'balanced');
  assert.equal(judge([], 60).pick, 'saver');
});

test('without motion nothing has a transition, not even a very short one', async () => {
  // `transition-duration: .01ms` on everything made each new letter size a transition: Dynamic lyrics measured the old size and grew out of their panel.
  const css = await readFile(new URL('../renderer/css/glass.css', import.meta.url), 'utf8');
  const [, rule] = css.match(/body\.no-motion :not\(\.mq\)[^{]*\{([^}]*)\}/);
  assert.match(rule, /transition: none !important/);
  assert.doesNotMatch(rule, /transition-duration/);
});

test('no style rule looks at the style attribute', async () => {
  // `.box:has(i[style*="…"])` made every change of any style, so every frame of every animation, work the style of 160 elements out again: 2 ms instead of 0.03.
  const css = await readFile(new URL('../renderer/css/glass.css', import.meta.url), 'utf8');
  assert.deepEqual(css.split('\n').filter(l => /\[style\b/.test(l.replace(/\/\*.*?\*\//g, ''))), []);
});
