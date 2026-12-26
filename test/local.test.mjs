// Music files on this PC, in bad shape or in a bad place.
import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtemp, writeFile, rm, mkdir } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { ffmpegPath } from '../lib/decode.mjs';
import * as Local from '../lib/local.mjs';
import { decodeText, parseCsv, parseM3u, appleLink, spotifyLink } from '../lib/importers.mjs';

const temp = async t => { const d = await mkdtemp(path.join(tmpdir(), 'rythme-')); t.after(() => rm(d, { recursive: true, force: true, maxRetries: 5 })); return d; };

test('a cover that cannot be written does not stop the scan', { skip: !ffmpegPath() }, async t => {
  const dir = await temp(t), music = path.join(dir, 'm'), covers = path.join(dir, 'covers');
  await mkdir(music);
  execFileSync(ffmpegPath(), ['-v', 'error', '-f', 'lavfi', '-i', 'sine=d=1', '-f', 'lavfi', '-i', 'color=red:s=64x64:d=1', '-map', '0', '-map', '1', '-frames:v', '1', '-c:v', 'mjpeg', '-disposition:v', 'attached_pic', '-metadata', 'title=Satu', path.join(music, 'a.mp3')]);
  await writeFile(covers, 'a file where the folder should be');
  const [song] = await Local.scan([music], covers, null, []);
  assert.equal(song.title, 'Satu');
  assert.equal(song.thumb, '');
});

test('empty, false and oddly named files are listed, not fatal', async t => {
  const dir = await temp(t);
  await writeFile(path.join(dir, 'kosong.mp3'), '');
  await writeFile(path.join(dir, 'palsu.flac'), 'this is text');
  await writeFile(path.join(dir, '👩‍👩‍👧 ' + 'x'.repeat(200) + '.mp3'), Buffer.from('ID3\x04\0\0\x7f\x7f\x7f\x7f garbage'));
  await mkdir(path.join(dir, 'folder.mp3'));
  assert.equal((await Local.scan([dir], path.join(dir, 'c'), null, [])).length, 3);
});

test('a file named "Artist - Title - Live" keeps its whole title', async t => {
  const dir = await temp(t);
  await writeFile(path.join(dir, 'Tulus - Hati-Hati di Jalan - Live.mp3'), '');
  const [s] = await Local.scan([dir], null, null, []);
  assert.deepEqual([s.artist, s.title], ['Tulus', 'Hati-Hati di Jalan - Live']);
});

test('playlist files: long titles, and commas or semicolons in one', () => {
  const m = parseM3u('#EXTM3U\n#EXTINF:10,A - B - Remix\nC - D - E.mp3\nF - G - H.mp3', 'x.m3u', 'C:\\');
  assert.deepEqual(m.items.map(i => [i.artist, i.title]), [['A', 'B - Remix'], ['F', 'G - H']]);
  assert.deepEqual(parseCsv('title,artist\nOne; Two,Abc', 'x.csv').items[0], { title: 'One; Two', artist: 'Abc', duration: 0 });
  assert.deepEqual(parseCsv('judul;artis\nSatu, Dua;Abc', 'x.csv').items[0], { title: 'Satu, Dua', artist: 'Abc', duration: 0 });
  assert.deepEqual(parseCsv('title,artist\n"Two\nlines",Abc\nB,C', 'x.csv').items.map(i => [i.title, i.artist]), [['Two lines', 'Abc'], ['B', 'C']]);
  for (const bad of ['', '\n\n', '"', '"""', ',,,', '\0\0', 'title\n']) assert.ok(Array.isArray(parseCsv(bad, 'x').items));
});

test('a link page that has changed says so in words', async t => {
  const real = globalThis.fetch;
  t.after(() => { globalThis.fetch = real; });
  const page = html => { globalThis.fetch = async () => new Response(html); };
  page('<script id="__NEXT_DATA__" type="application/json">{"props":{}}</script>');
  await assert.rejects(spotifyLink('https://open.spotify.com/playlist/abc'), /Spotify tidak mengirim/);
  page('<script id="__NEXT_DATA__" type="application/json">{oops</script>');
  await assert.rejects(spotifyLink('https://open.spotify.com/playlist/abc'), /Spotify tidak mengirim/);
  page('<script id="serialized-server-data">{oops</script>');
  await assert.rejects(appleLink('https://music.apple.com/id/album/x/1'), /Tidak menemukan lagu/);
  globalThis.fetch = async () => assert.fail('asked another server');
  await assert.rejects(appleLink('http://127.0.0.1/?music.apple.com/'), /tidak dikenali/);
});

test('playlist files in older alphabets are read', () => {
  assert.equal(decodeText(Buffer.from('Beyoncé', 'latin1')), 'Beyoncé');
  assert.equal(decodeText(Buffer.from('\ufeffBeyoncé', 'utf8')), 'Beyoncé');
  assert.equal(decodeText(Buffer.from('\ufeffBeyoncé', 'utf16le')), 'Beyoncé');
});
