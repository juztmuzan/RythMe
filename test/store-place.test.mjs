// What changes every minute while music plays (the place in the song) must not make the whole library be written again.
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, readFile, writeFile, stat, rm, utimes } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createStore } from '../lib/store.mjs';

const folder = async t => { const d = await mkdtemp(path.join(os.tmpdir(), 'rythme-place-')); t.after(() => rm(d, { recursive: true, force: true })); return d; };
const read = async (d, f = 'library.json') => JSON.parse(await readFile(path.join(d, f), 'utf8'));
const open = async d => { const s = createStore(d); await s.load(); return s; };
const song = { id: 'a', title: 'A', artist: 'B' };

test('the place in a song is kept without writing the library again', async t => {
  const d = await folder(t), s = await open(d);
  await s.set('liked', [song]);
  const before = (await stat(path.join(d, 'library.json'))).mtimeMs;
  await s.set('playAt', 61); await s.set('positions', { a: 40 }); await s.set('volume', .3);
  assert.equal((await stat(path.join(d, 'library.json'))).mtimeMs, before);
  const again = await open(d);
  assert.equal(again.get('playAt'), 61); assert.deepEqual(again.get('positions'), { a: 40 }); assert.equal(again.get('volume'), .3);
  assert.deepEqual(again.get('liked'), [song]);
});
test('the library takes the place along at its next write, and an older place can not come back', async t => {
  const d = await folder(t), s = await open(d);
  await s.set('liked', [song]); await s.set('playAt', 61);
  await Promise.all([s.set('playAt', 0), s.set('liked', [])]);
  await s.flush();
  assert.equal((await read(d)).playAt, 0);
  assert.equal(existsSync(path.join(d, 'library.place.json')), false);
  assert.equal((await open(d)).get('playAt'), 0);
});
test('a damaged place file, or one with wrong values, does no harm', async t => {
  const d = await folder(t);
  await writeFile(path.join(d, 'library.json'), JSON.stringify({ liked: [song], playAt: 5, volume: .8 }));
  await writeFile(path.join(d, 'library.place.json'), '{"playAt":');
  assert.equal((await open(d)).get('playAt'), 5);
  await writeFile(path.join(d, 'library.place.json'), JSON.stringify({ playAt: 'x', volume: .4, liked: [] }));
  const s = await open(d);
  assert.equal(s.get('playAt'), 5); assert.equal(s.get('volume'), .4); assert.deepEqual(s.get('liked'), [song]);
});
test('a backup that is put back wins over the place from before', async t => {
  const d = await folder(t), s = await open(d);
  await s.set('liked', [song]); await s.set('playAt', 61);
  await s.replaceAll({ liked: [song], playAt: 7 });
  assert.equal((await open(d)).get('playAt'), 7);
});
test('a place file older than the library is not used: a power cut between the two, or an older RythMe in between', async t => {
  const d = await folder(t), old = new Date(Date.now() - 60000);
  await writeFile(path.join(d, 'library.place.json'), JSON.stringify({ playAt: 61 }));
  await utimes(path.join(d, 'library.place.json'), old, old);
  await writeFile(path.join(d, 'library.json'), JSON.stringify({ liked: [song], playAt: 3 }));
  assert.equal((await open(d)).get('playAt'), 3);
});
test('a place that could not be written is written when the app closes', async t => {
  const d = await folder(t), s = await open(d);
  await s.set('liked', [song]);
  await mkdir(path.join(d, 'library.place.json.tmp'));
  await assert.rejects(s.set('playAt', 9));
  await s.flush();
  assert.equal((await open(d)).get('playAt'), 9);
});
test('what a new song changes comes a few milliseconds apart and is written once', async t => {
  const d = await folder(t), s = await open(d);
  const first = s.set('history', [song]);
  await new Promise(r => setTimeout(r, 40));
  const second = s.set('session', { queue: [song], index: 0 });
  assert.equal(first, second);
  await s.flush();
  assert.deepEqual((await read(d)).session, { queue: [song], index: 0 });
});
