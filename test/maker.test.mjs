import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { MAKER } from '../renderer/js/maker.mjs';

// Money goes where this picture says. It was read from the maker's own QRIS on 2026-12-31: replace it only with a code that was read and compared again.
test('the QRIS picture is the one that was checked', async () => {
  const svg = (await readFile(new URL('../renderer' + MAKER.qris.code, import.meta.url), 'utf8')).replace(/\r/g, '');
  assert.equal(createHash('sha256').update(svg).digest('hex'), '45ddffc137fa465b59ed282e6447563dfc8475ab10be5d0ef376c7d0112355c6');
});
test('the links of the maker are whole', () => {
  for (const [icon, label, url] of MAKER.links) assert.ok(icon && label && new URL(url).protocol === 'https:', label);
});
