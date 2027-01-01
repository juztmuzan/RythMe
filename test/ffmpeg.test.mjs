import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, readdirSync, rmSync, utimesSync, writeFileSync } from 'node:fs';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { ffmpegPath, NEEDS, setUserData, trial, update } from '../lib/ffmpeg.mjs';

const DAY = 864e5, skip = process.platform !== 'win32' && 'the packages are for Windows';
const TAR = path.join(process.env.SystemRoot ?? '', 'System32', 'tar.exe');

/** Copies are text files that say their version. `offer`: what the builder and GitHub have. */
async function setup(t, offer) {
  const root = await mkdtemp(path.join(tmpdir(), 'rythme-ff-')), dir = path.join(root, 'ffmpeg'), builtIn = path.join(root, 'shipped.exe');
  t.after(() => { setUserData(''); return rm(root, { recursive: true, force: true }); });
  writeFileSync(builtIn, '9.1');
  setUserData(root);
  const { version, age = 30, holds = version, file = 'ffmpeg.exe' } = offer, top = path.join(root, `ffmpeg-${version}`), packed = {};
  mkdirSync(path.join(top, 'bin'), { recursive: true });
  writeFileSync(path.join(top, 'bin', file), holds); writeFileSync(path.join(top, 'bin', 'ffprobe.exe'), 'x');
  for (const ext of ['7z', 'zip']) {
    const at = path.join(root, `p.${ext}`);
    execFileSync(TAR, ['-cf', at, '--format', ext === '7z' ? '7zip' : 'zip', '-C', root, path.basename(top)]);
    packed[ext] = readFileSync(at);
  }
  const asked = [], sum = b => 'sha256:' + createHash('sha256').update(b).digest('hex');
  t.mock.method(globalThis, 'fetch', async url => {
    asked.push(url);
    if (url.endsWith('release-version')) return new Response(version + '\n');
    if (url.includes('api.github.com')) return Response.json({ published_at: new Date(Date.now() - age * DAY).toISOString(), assets: Object.entries(packed).map(([ext, b]) => {
      const name = `ffmpeg-${version}-essentials_build.${ext}`;
      return { name, size: b.length, digest: 'digest' in offer ? offer.digest : sum(b), browser_download_url: `${offer.from ?? 'https://github.com/GyanD/codexffmpeg/releases/download/'}${version}/${name}` };
    }) });
    return new Response(packed[url.split('.').at(-1)]);
  });
  const fetched = () => asked.splice(0).filter(u => u.startsWith('https://github.com/')).length;
  return { dir, builtIn, fetched, go: (tryOut = async () => null) => update({ builtIn, tryOut, says: async f => readFileSync(f, 'utf8') }) };
}

test('a newer release is unpacked, tried and used at once; the one before goes', { skip }, async t => {
  const { dir, go } = await setup(t, { version: '9.2' });
  mkdirSync(dir); writeFileSync(path.join(dir, 'ffmpeg-9.1.1.exe'), '9.1.1');
  assert.equal(ffmpegPath(), path.join(dir, 'ffmpeg-9.1.1.exe'));
  assert.match(await go(), /^9\.2 is used/);
  assert.deepEqual(readdirSync(dir), ['ffmpeg-9.2.exe']);
  assert.equal(ffmpegPath(), path.join(dir, 'ffmpeg-9.2.exe'));
  assert.match(await go(), /up to date/);
});

test('one that is young, or not newer, is not fetched', { skip }, async t => {
  const young = await setup(t, { version: '9.2', age: 6 });
  assert.match(await young.go(), /not a week old/); assert.equal(young.fetched(), 0);
  const same = await setup(t, { version: '9.1' });
  assert.match(await same.go(), /^9\.1 is up to date/); assert.equal(same.fetched(), 0);
});

test('one that fails is not used, and not fetched again before a week is over', { skip }, async t => {
  for (const [offer, tryOut] of [[{ version: '9.2' }, async () => 'no decoders: ape'], [{ version: '9.2', holds: '9.3' }], [{ version: '9.2', file: 'other.exe' }]]) {
    const { dir, go, fetched, builtIn } = await setup(t, offer);
    assert.match(await go(tryOut), /^9\.1 stays; 9\.2 failed/); assert.equal(fetched(), 1);
    assert.deepEqual(readdirSync(dir), ['refused-9.2']);
    assert.notEqual(ffmpegPath(), path.join(dir, 'ffmpeg-9.2.exe'));
    assert.match(await go(), /a few days ago/); assert.equal(fetched(), 0);
    const ahead = (Date.now() + 5000) / 1000; utimesSync(path.join(dir, 'refused-9.2'), ahead, ahead);
    assert.match(await go(), /a few days ago/); assert.equal(fetched(), 0);
    const old = (Date.now() - 8 * DAY) / 1000; utimesSync(path.join(dir, 'refused-9.2'), old, old);
    await go(); assert.equal(fetched(), 1);
    assert.ok(existsSync(builtIn));
  }
});

test('a package with another checksum, or from elsewhere, is never opened', { skip }, async t => {
  for (const offer of [{ version: '9.2', digest: 'sha256:' + '0'.repeat(64) }, { version: '9.2', digest: null }, { version: '9.2', from: 'https://example.com/' }]) {
    const { dir, go } = await setup(t, offer);
    await assert.rejects(go(() => assert.fail('tried')), /checksum|not there/);
    assert.deepEqual(readdirSync(dir), []);
  }
});

test('a copy that a new RythMe has overtaken, or that does not run, makes way for the shipped one', { skip }, async t => {
  const { dir, go } = await setup(t, { version: '9.1' });
  mkdirSync(dir);
  for (const [name, says] of [['ffmpeg-9.0.1.exe', '9.0.1'], ['ffmpeg-9.5.exe', '']]) {
    writeFileSync(path.join(dir, name), says);
    assert.match(await go(), /^9\.1 is up to date/);
    assert.ok(!existsSync(path.join(dir, name)), name);
  }
});

test('leftovers go, and a copy that disappears is not missed', { skip }, async t => {
  const { dir, go } = await setup(t, { version: '9.3' });
  mkdirSync(path.join(dir, 'work'), { recursive: true });
  for (const v of ['9.2', '9.3']) writeFileSync(path.join(dir, `ffmpeg-${v}.exe`), v);
  for (const v of ['9.2', '9.4']) writeFileSync(path.join(dir, `refused-${v}`), '');
  assert.match(await go(), /^9\.3 is up to date/);
  assert.deepEqual(readdirSync(dir).sort(), ['ffmpeg-9.3.exe', 'refused-9.4']);
  assert.equal(ffmpegPath(), path.join(dir, 'ffmpeg-9.3.exe'));
  rmSync(ffmpegPath());
  assert.notEqual(ffmpegPath(), path.join(dir, 'ffmpeg-9.3.exe'));
});

test('the trial passes the ffmpeg in use, and notices a missing format', { skip: !ffmpegPath() && 'ffmpeg is not installed' }, async t => {
  const work = await mkdtemp(path.join(tmpdir(), 'rythme-fft-'));
  t.after(() => rm(work, { recursive: true, force: true }));
  assert.equal(await trial(ffmpegPath(), work), null);
  const ours = new URL('../build/ffmpeg/ffmpeg.exe', import.meta.url); // the one that ships, when it is here
  if (process.platform === 'win32' && existsSync(ours)) assert.equal(await trial(fileURLToPath(ours), work), null);
  NEEDS.decoders.push('nosuchthing');
  t.after(() => NEEDS.decoders.pop());
  assert.equal(await trial(ffmpegPath(), work), 'no decoders: nosuchthing');
});
