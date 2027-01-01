import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

// A box with ::scroll-button()s that is itself `content-visibility: auto` makes Chromium lay it out without end: the window freezes.
test('a row with arrow buttons is never skipped itself', () => {
  const css = readFileSync(new URL('../renderer/css/glass.css', import.meta.url), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
  const lazy = [...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)].filter(m => /content-visibility:\s*auto/.test(m[2])).flatMap(m => m[1].split(',').map(s => s.trim()));
  assert.ok(lazy.length);
  assert.deepEqual(lazy.filter(s => /\.(row-scroll|text-tabs|slats|picks)[^\s>+~]*$/.test(s)), []);
});
