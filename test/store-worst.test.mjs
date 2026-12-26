// What can happen to the library file that should never happen.
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readFile, writeFile, readdir, rm, mkdir } from 'node:fs/promises';
import { spawn } from 'node:child_process';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { createStore } from '../lib/store.mjs';

const open = async dir => { const s = createStore(dir); return { s, problem: await s.load() }; };
const temp = async t => { const d = await mkdtemp(path.join(tmpdir(), 'rythme-')); t.after(() => rm(d, { recursive: true, force: true, maxRetries: 5 })); return d; };
const file = (dir, name = 'library.json') => path.join(dir, name);
const onDisk = async (dir, name) => JSON.parse(await readFile(file(dir, name), 'utf8'));
const song = id => ({ type: 'track', id, title: 'T' + id, artist: 'A' });

test('a library that has disappeared comes back from its backup', async t => {
  const dir = await temp(t);
  await writeFile(file(dir, 'library.bak.json'), JSON.stringify({ liked: [song('a')] }));
  const { s, problem } = await open(dir);
  assert.deepEqual(s.get('liked'), [song('a')]);
  assert.equal(problem.restored, true);
  assert.equal(problem.missing, true);
  assert.deepEqual((await onDisk(dir)).liked, [song('a')]);
});

test('one part of the wrong kind is taken from the backup, the rest stays, and the file is kept', async t => {
  const dir = await temp(t);
  await writeFile(file(dir, 'library.bak.json'), JSON.stringify({ liked: [song('old')], volume: 0.1 }));
  await writeFile(file(dir), JSON.stringify({ liked: 'oops', volume: 0.7, history: [song('h')], playlists: 5 }));
  const { s, problem } = await open(dir);
  assert.deepEqual(s.get('liked'), [song('old')]);
  assert.equal(s.get('volume'), 0.7);
  assert.deepEqual(s.get('history'), [song('h')]);
  assert.equal(s.get('playlists'), undefined);
  assert.deepEqual(problem.parts.sort(), ['liked', 'playlists']);
  assert.equal(JSON.parse(await readFile(problem.kept, 'utf8')).liked, 'oops');
  assert.deepEqual((await onDisk(dir, 'library.bak.json')).liked, [song('old')], 'the good backup is not written over');
  assert.equal((await open(dir)).problem, null, 'told once');
});

test('things in a list that no page can show are left out', async t => {
  const dir = await temp(t);
  const lists = {
    liked: [null, song('a'), 'x', { title: 'no id' }], history: [[], song('b')], localFolders: ['C:\\Musik', null, 3], searches: [{}, 'lagu'],
    plays: [null, { id: 'a', ts: 1, sec: 2 }, { id: 'a', ts: 'x', sec: 2 }], streakSaves: [null, 'Mon Dec 21 2026'],
    playlists: [null, { id: 'p', title: 'P', tracks: [null, song('c')] }, { id: 'q', title: 'Q' }], downloads: [{ id: 'x' }, null], wakes: [null, { id: 'w' }, { id: 'v', hour: 6, minute: 30, days: [1, 9, 'x'] }], routines: [5, { id: 'r', trigger: 'time' }, { id: 's', trigger: 'headset', actions: {} }, { id: 't', trigger: 'moon', actions: {} }],
    sounds: [{ id: 'a' }, { id: 'b', name: 'B', tone: [1, 2] }], podcasts: [{}, { id: 'c', title: 'C' }],
  };
  await writeFile(file(dir), JSON.stringify(lists));
  const { s, problem } = await open(dir);
  assert.deepEqual(s.get('liked'), [song('a')]);
  assert.deepEqual(s.get('history'), [song('b')]);
  assert.deepEqual(s.get('localFolders'), ['C:\\Musik']);
  assert.deepEqual(s.get('searches'), ['lagu']);
  assert.deepEqual(s.get('plays'), [{ id: 'a', ts: 1, sec: 2 }]);
  assert.deepEqual(s.get('streakSaves'), ['Mon Dec 21 2026']);
  assert.deepEqual(s.get('playlists'), [{ id: 'p', title: 'P', tracks: [song('c')] }, { id: 'q', title: 'Q', tracks: [] }]);
  assert.deepEqual(s.get('downloads'), []);
  assert.deepEqual(s.get('wakes'), [{ id: 'v', hour: 6, minute: 30, days: [1] }]); // one without a time would stop all alarms
  assert.deepEqual(s.get('routines').map(r => r.id), ['s']);
  assert.deepEqual([s.get('sounds').map(x => x.id), s.get('podcasts').map(x => x.id)], [['b'], ['c']]);
  assert.ok(problem.kept);
});

test('a song whose title is not text still opens', async t => {
  const dir = await temp(t);
  await writeFile(file(dir), JSON.stringify({ liked: [{ id: 'a', title: null, artist: 7 }, { id: 'b' }] }));
  const { s } = await open(dir);
  assert.deepEqual(s.get('liked').map(x => [x.title, x.artist]), [['', '7'], ['', '']]);
});

test('a file saved by Notepad (with a byte order mark) is read', async t => {
  const dir = await temp(t);
  await writeFile(file(dir), '\ufeff' + JSON.stringify({ volume: 0.3 }));
  const { s, problem } = await open(dir);
  assert.equal(problem, null);
  assert.equal(s.get('volume'), 0.3);
});

test('a library that cannot be opened now is not called damaged', async t => {
  const dir = await temp(t);
  await mkdir(file(dir)); // reading it fails, but not because of what is in it
  await writeFile(file(dir, 'library.bak.json'), JSON.stringify({ volume: 0.3 }));
  await assert.rejects(open(dir));
  assert.deepEqual((await readdir(dir)).sort(), ['library.bak.json', 'library.json']);
});

test('cut off at any place, the library or its backup is used', async t => {
  const dir = await temp(t), good = JSON.stringify({ liked: [song('a'), song('b')], volume: 0.5, settings: { lang: 'id' } });
  for (let n = 0; n < good.length; n += 7) {
    await writeFile(file(dir), good.slice(0, n));
    await writeFile(file(dir, 'library.bak.json'), good);
    const { s, problem } = await open(dir);
    assert.equal(s.get('liked').length, 2, `cut at ${n}`);
    assert.equal(problem.restored, true);
    await rm(problem.kept);
  }
});

test('a save waits for another program to let go of the file', async t => {
  if (process.platform !== 'win32') return;
  const dir = await temp(t), { s } = await open(dir);
  await s.set('ytdlpLastCheck', 0.1);
  const lock = spawn('powershell', ['-NoProfile', '-Command', `$f=[IO.File]::Open('${file(dir)}','Open','Read','Read'); 'held'; Start-Sleep -Milliseconds 250; $f.Close()`]);
  await new Promise(r => lock.stdout.once('data', r));
  await s.set('ytdlpLastCheck', 0.2);
  assert.equal((await onDisk(dir)).ytdlpLastCheck, 0.2);
});

test('what could not be written is written when the app closes', async t => {
  const dir = await temp(t), { s } = await open(dir);
  await mkdir(file(dir, 'library.json.tmp'));
  await assert.rejects(s.set('volume', 0.9));
  await rm(file(dir, 'library.json.tmp'), { recursive: true });
  await s.flush();
  assert.equal((await onDisk(dir)).volume, 0.9);
});

for (const [name, bad] of [['null', null], ['a list', []], ['nothing', {}], ['nothing this app knows', { foo: 1 }], ['text', 'x']]) {
  test(`a backup file that holds ${name} does not empty the library`, async t => {
    const { s } = await open(await temp(t));
    await s.set('liked', [song('a')]);
    await assert.rejects(s.replaceAll(bad));
    assert.deepEqual(s.get('liked'), [song('a')]);
  });
}

test('a backup that cannot be written leaves the library as it was', async t => {
  const dir = await temp(t), { s } = await open(dir);
  await s.set('liked', [song('a')]);
  await mkdir(file(dir, 'library.json.tmp'));
  await assert.rejects(s.replaceAll({ liked: [song('b')] }));
  assert.deepEqual(s.get('liked'), [song('a')]);
});

test('a backup nested ten thousand deep, or with __proto__, does no harm', async t => {
  const dir = await temp(t), { s } = await open(dir);
  await s.set('liked', [song('a')]);
  const deep = JSON.parse('{"settings":{"x":' + '['.repeat(10000) + ']'.repeat(10000) + '}}');
  await s.replaceAll(deep).catch(() => {});
  await s.set('ytdlpLastCheck', 0.4); // saving still works
  assert.equal((await onDisk(dir)).ytdlpLastCheck, 0.4);
  await s.replaceAll(JSON.parse('{"__proto__":{"evil":1},"liked":[{"id":"z","title":"","artist":"","__proto__":{"evil":1}}],"settings":{"__proto__":{"evil":1}}}'));
  assert.equal({}.evil, undefined);
  assert.equal(s.get('evil'), undefined);
});

test('killed while saving, again and again: the library always opens', { timeout: 120000 }, async t => {
  const dir = await temp(t);
  await (await open(dir)).s.set('liked', [song('a')]);
  const code = `import { createStore } from ${JSON.stringify(new URL('../lib/store.mjs', import.meta.url).href)};
    const s = createStore(process.argv[1]); await s.load(); console.log('go');
    for (let i = 0; ; i++) await s.set('history', Array.from({ length: 20000 }, (_, n) => ({ id: 's' + n, title: 't' + i, artist: '' })));`;
  for (let n = 0; n < Number(process.env.KILLS ?? 12); n++) {
    const p = spawn(process.execPath, ['--input-type=module', '-e', code, dir], { stdio: ['ignore', 'pipe', 'inherit'] });
    await new Promise(r => p.stdout.once('data', r));
    await new Promise(r => setTimeout(r, 5 + (n * 37) % 90));
    p.kill('SIGKILL'); await new Promise(r => p.once('exit', r));
    const v = await onDisk(dir);
    assert.deepEqual(v.liked, [song('a')], `kill ${n}`);
  }
});

test('the file holds exactly what JSON would write', async t => {
  const dir = await temp(t), { s } = await open(dir);
  await s.set('liked', [{ id: 'a', title: '"kutip" \\ \u2028 \u{1F525}', artist: 'x', album: undefined }]);
  await s.set('settings', { theme: 'dark', none: null });
  assert.equal(await readFile(file(dir), 'utf8'), JSON.stringify(s.all()));
  assert.equal(s.text(), JSON.stringify(s.all()));
});
