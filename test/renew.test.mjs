import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { later } from '../lib/daily.mjs';
import { again, choose, due, leftover, logged, nextBeta, nextVersion } from '../build/choose.mjs';

const NOW = Date.parse('2027-06-01'), ago = days => new Date(NOW - days * 864e5).toISOString();

test('the newest Electron that others have tried for a while comes first, the one before it stands by', () => {
  const times = { created: ago(9999), modified: ago(0), '44.0.0': ago(300), '44.99.0': ago(20), '45.0.0': ago(200), '45.8.2': ago(150), '45.8.3': ago(30), '45.10.0': ago(8), '45.10.1': ago(6),
    '46.0.0': ago(100), '46.2.0': ago(40), '46.3.0': ago(10), '47.0.0-beta.3': ago(40), '47.0.0': ago(27), '47.0.1': ago(9) };
  assert.deepEqual(choose(times, '45.8.2', NOW), ['46.3.0', '45.10.0']);
  assert.deepEqual(choose(times, '46.3.0', NOW), []);
  assert.deepEqual(choose({ ...times, '47.0.0': ago(28) }, '46.3.0', NOW), ['47.0.1']);
});

test('a beta may take a younger Electron, never a younger major', () => {
  const times = { '45.0.0': ago(200), '45.8.2': ago(20), '45.8.3': ago(4), '45.8.4': ago(2), '46.0.0': ago(10), '46.0.1': ago(5) };
  assert.deepEqual(choose(times, '45.8.2', NOW), []);
  assert.deepEqual(choose(times, '45.8.2', NOW, 3), ['45.8.3']);
});

test('betas are counted, and the version they lead to comes after all of them', () => {
  assert.equal(nextBeta('1.9.0', ['v1.8.1', 'v1.9.0']), '1.9.1-beta.1');
  assert.equal(nextBeta('1.9.0', ['v1.9.0', 'v1.9.1-beta.1', 'v1.9.1-beta.9', 'v1.9.1-beta.10', 'v1.9.10-beta.20', '']), '1.9.1-beta.11');
  const inOrder = ['1.9.0', '1.9.1-beta.1', '1.9.1-beta.2', '1.9.1-beta.10', '1.9.1', '1.9.2-beta.1'];
  for (const [i, a] of inOrder.entries()) for (const [j, b] of inOrder.entries()) assert.equal(later(a, b), i > j, `${a} after ${b}`);
});

test('a renewal is a repair, written on top of the changelog', () => {
  assert.equal(nextVersion('1.9.9'), '1.9.10');
  const log = '# Changelog\n\n## 1.9.0 (2027-01-02)\n\n- New.\n';
  assert.equal(logged(log, '1.9.1', '2027-02-05', ['Renewed: $& Electron.']), '# Changelog\n\n## 1.9.1 (2027-02-05)\n\n- Renewed: $& Electron.\n\n## 1.9.0 (2027-01-02)\n\n- New.\n');
  assert.equal(logged(log.replace('## ', '## Not released yet\n\n- Half done.\n\n## '), '1.9.1', '2027-02-05', []), null);
});

test('what was tried out but not published is found again, and nothing else is', () => {
  const sha = 'ab'.repeat(32), file = { name: 'RythMe-Setup.exe', state: 'uploaded', digest: `sha256:${sha}` };
  const release = (tag_name, o = {}) => ({ tag_name, draft: true, author: { login: 'github-actions[bot]' }, body: `SHA-256 \`${sha}\``, assets: [file], ...o });
  const old = release('v1.9.0', { draft: false });
  assert.equal(leftover([release('v1.9.1'), old], '1.9.1', false)?.tag_name, 'v1.9.1');
  assert.equal(leftover([release('v1.9.1-beta.2'), old], '1.9.0', true)?.tag_name, 'v1.9.1-beta.2');
  for (const [why, r, beta] of [['published', release('v1.9.1', { draft: false })], ['of a person', release('v1.9.1', { author: { login: 'somebody' } })], ['half there', release('v1.9.1', { assets: [{ ...file, state: 'starter' }] })],
    ['another file', release('v1.9.1', { assets: [{ ...file, digest: `sha256:${'cd'.repeat(32)}` }] })], ['no file', release('v1.9.1', { assets: [] })], ['no notes', release('v1.9.1', { body: null })],
    ['another version', release('v1.9.2')], ['a beta for everybody', release('v1.9.1-beta.1')], ['not a beta', release('v1.9.1'), true], ['a beta of long ago', release('v1.9.1-beta.1'), true]]) {
    assert.equal(leftover([r, old], '1.9.1', !!beta), undefined, why);
  }
});

test('looked for often, released once in a while', () => {
  const out = (days, o = {}) => ({ draft: false, prerelease: false, published_at: ago(days), ...o });
  assert.equal(due([out(24), out(90)], NOW), false);
  assert.equal(due([out(25), out(90)], NOW), true);
  assert.equal(due([out(1, { prerelease: true }), out(1, { draft: true, published_at: null }), out(40)], NOW), true, 'a beta or a draft is nobody\'s update');
  assert.equal(due([], NOW), true);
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
  asked = 0;
  await assert.rejects(again(() => { asked++; throw new Error('HTTP 500'); }, 0, 5), /HTTP 500/, 'also when it throws at once');
  assert.equal(asked, 6);
});
