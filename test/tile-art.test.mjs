import test from 'node:test';
import assert from 'node:assert/strict';
import fsp, { mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import { syncBuiltinESMExports } from 'node:module';
import os from 'node:os';
import path from 'node:path';
import { createTileArt } from '../lib/tile-art.mjs';

test('covers for a tile: asked once, kept over a restart, and the old ones when YouTube refuses', async () => {
  const dir = await mkdtemp(path.join(os.tmpdir(), 'tiles-'));
  try {
    let asked = 0, refuse = false, at = 1e12;
    const sources = { jazz: { hours: 24, ask: async () => { asked++; if (refuse) throw new Error('403'); return [{ thumb: 'https://a/1' }, { thumb: 'https://a/1' }, { thumb: '' }, { thumb: `https://a/${asked + 1}` }]; } } };
    let covers = createTileArt(dir, sources, () => at);
    const both = await Promise.all([covers('jazz'), covers('jazz')]);
    assert.deepEqual(both, [['https://a/1', 'https://a/2'], ['https://a/1', 'https://a/2']]);
    assert.equal(asked, 1);
    covers = createTileArt(dir, sources, () => at);
    assert.deepEqual(await covers('jazz'), ['https://a/1', 'https://a/2']);
    assert.equal(asked, 1, 'read from the file');
    at += 25 * 3600e3; refuse = true;
    assert.deepEqual(await covers('jazz'), ['https://a/1', 'https://a/2'], 'refused: the old ones');
    refuse = false;
    assert.deepEqual(await covers('jazz'), ['https://a/1', 'https://a/4'], 'and it asks again next time');
    assert.deepEqual(await covers('constructor'), []);
    await writeFile(path.join(dir, 'tile-art.json'), '{broken');
    assert.equal((await createTileArt(dir, sources, () => at)('jazz')).length, 2, 'a broken file is made anew');
  } finally { await rm(dir, { recursive: true, force: true }); }
});

test('no more than three tiles ask at the same time', async () => {
  const dir = await mkdtemp(path.join(os.tmpdir(), 'tiles-'));
  try {
    let now = 0, most = 0;
    const ask = async () => { most = Math.max(most, ++now); await new Promise(r => setTimeout(r, 5)); now--; return [{ thumb: 'https://a/1' }]; };
    const covers = createTileArt(dir, Object.fromEntries([...'abcdef'].map(k => [k, { hours: 1, ask }])));
    await Promise.all([...'abcdef'].map(k => covers(k)));
    assert.equal(most, 3);
  } finally { await rm(dir, { recursive: true, force: true }); }
});

test('covers of a chart go stale once another country is chosen, and a file from before counts as old', async () => {
  const dir = await mkdtemp(path.join(os.tmpdir(), 'tiles-'));
  try {
    let land = 'ID', asked = 0;
    const sources = { charts: { hours: 24, of: () => land, ask: async () => { asked++; return [{ thumb: `https://a/${land}` }]; } } };
    await writeFile(path.join(dir, 'tile-art.json'), JSON.stringify({ charts: { at: Date.now(), covers: ['https://a/old'] } }));
    const covers = createTileArt(dir, sources);
    assert.deepEqual(await covers('charts'), ['https://a/ID']);
    assert.deepEqual(await covers('charts'), ['https://a/ID']);
    assert.equal(asked, 1);
    land = 'JP';
    assert.deepEqual(await covers('charts'), ['https://a/JP']);
    assert.equal(asked, 2);
  } finally { await rm(dir, { recursive: true, force: true }); }
});

test('tiles that come in together write their file one after the other, and never half of it', async t => {
  const dir = await mkdtemp(path.join(os.tmpdir(), 'tiles-')), write = fsp.writeFile;
  let now = 0, most = 0, onto = [];
  t.mock.method(fsp, 'writeFile', async (f, d) => { most = Math.max(most, ++now); onto.push(path.basename(f)); await new Promise(r => setTimeout(r, 10)); await write(f, d); now--; });
  syncBuiltinESMExports();
  try {
    const covers = createTileArt(dir, Object.fromEntries([...'abcdef'].map(k => [k, { hours: 1, ask: async () => [{ thumb: `https://a/${k}` }] }])));
    await Promise.all([...'abcdef'].map(k => covers(k)));
    assert.equal(most, 1);
    assert.ok(!onto.includes('tile-art.json'), 'a file of its own, put in place once it is whole');
    assert.deepEqual(Object.keys(JSON.parse(await readFile(path.join(dir, 'tile-art.json'), 'utf8'))).sort(), [...'abcdef']);
    assert.deepEqual(await readdir(dir), ['tile-art.json']);
  } finally { t.mock.restoreAll(); syncBuiltinESMExports(); await rm(dir, { recursive: true, force: true }); }
});
