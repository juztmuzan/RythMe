import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { again, choose, logged, nextVersion } from '../build/choose.mjs';

const NOW = Date.parse('2027-06-01'), ago = days => new Date(NOW - days * 864e5).toISOString();

test('the newest Electron that others have tried for a while comes first, the one before it stands by', () => {
  const times = { created: ago(9999), modified: ago(0), '44.0.0': ago(300), '44.99.0': ago(20), '45.0.0': ago(200), '45.8.2': ago(150), '45.8.3': ago(30), '45.10.0': ago(8), '45.10.1': ago(6),
    '46.0.0': ago(100), '46.2.0': ago(40), '46.3.0': ago(10), '47.0.0-beta.3': ago(40), '47.0.0': ago(27), '47.0.1': ago(9) };
  assert.deepEqual(choose(times, '45.8.2', NOW), ['46.3.0', '45.10.0']);
  assert.deepEqual(choose(times, '46.3.0', NOW), []);
  assert.deepEqual(choose({ ...times, '47.0.0': ago(28) }, '46.3.0', NOW), ['47.0.1']);
});

test('a renewal is a repair, written on top of the changelog', () => {
  assert.equal(nextVersion('1.9.9'), '1.9.10');
  const log = '# Changelog\n\n## 1.9.0 (2027-01-02)\n\n- New.\n';
  assert.equal(logged(log, '1.9.1', '2027-02-05', ['Renewed: $& Electron.']), '# Changelog\n\n## 1.9.1 (2027-02-05)\n\n- Renewed: $& Electron.\n\n## 1.9.0 (2027-01-02)\n\n- New.\n');
  assert.equal(logged(log.replace('## ', '## Not released yet\n\n- Half done.\n\n## '), '1.9.1', '2027-02-05', []), null);
});

test('the schedule leans on nobody else\'s actions', () => {
  assert.doesNotMatch(readFileSync(new URL('../.github/workflows/renew.yml', import.meta.url), 'utf8'), /^\s*-?\s*uses:/m);
});

test('a connection that broke is asked again, one that stays broken is told', async t => {
  t.mock.method(console, 'warn', () => {});
  let asked = 0;
  assert.equal(await again(async () => { if (++asked < 3) throw new TypeError('fetch failed'); return 'there'; }, 0), 'there');
  asked = 0;
  await assert.rejects(again(async () => { asked++; throw new TypeError('fetch failed'); }, 0), /fetch failed/);
  assert.equal(asked, 3);
});
