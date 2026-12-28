import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import * as Send from '../lib/send.mjs';

const dir = fileURLToPath(new URL('../renderer', import.meta.url));
const jpg = Uint8Array.from({ length: 300_000 }, (_, i) => i * 7), mov = Uint8Array.of(9, 8, 7);
let taken = 0;
const start = (more = {}) => Send.start({ dir, name: 'poster-rythme-bergerak.MP', jpg, mov, ip: '127.0.0.1', onTaken: () => taken++, ...more });
const bytes = async res => new Uint8Array(await res.arrayBuffer());
after(() => Send.stop());

test('the phone gets the photo exactly as it is, under a name galleries know', async () => {
  const { url, qr } = await start(), u = new URL(url);
  assert.match(qr, /^data:image\/png/);
  const page = await (await fetch(url)).text();
  assert.doesNotMatch(page, /%KEY%|\{\{/);
  assert.deepEqual(await bytes(await fetch(`${u.origin}/photo${u.search}`)), jpg); // the picture on the page
  assert.equal(taken, 0); // looking is not taking
  await fetch(`${u.origin}/photo${u.search}&save`, { method: 'HEAD' });
  assert.equal(taken, 0);
  const res = await fetch(`${u.origin}/photo${u.search}&save`);
  assert.equal(res.headers.get('content-type'), 'image/jpeg');
  assert.match(res.headers.get('content-disposition'), /^attachment; filename="poster-rythme-bergerak\.MP\.jpg"/);
  assert.deepEqual(await bytes(res), jpg);
  assert.equal(taken, 1);
  const film = await fetch(`${u.origin}/video${u.search}&save`);
  assert.match(film.headers.get('content-disposition'), /bergerak\.MP\.mov"/);
  assert.deepEqual(await bytes(film), mov);
});

test('nothing without the key, nothing but the photo with it', async () => {
  const { url } = await start(), u = new URL(url);
  for (const p of ['/', '/photo', '/video', '/icon']) for (const k of ['', '?k=', '?k=' + '0'.repeat(32)]) assert.equal((await fetch(u.origin + p + k)).status, 403, p + k);
  for (const p of ['/api/cmd', '/api/events', '/remote.html', '/js/main.js', '/toString', '/..%2Fmain.mjs']) assert.equal((await fetch(u.origin + p + u.search)).status, 404, p);
  assert.equal((await fetch(u.origin + '/photo' + u.search, { method: 'POST', body: 'x' })).status, 405);
});

test('a name in any script arrives whole and cannot add a header', async () => {
  const name = 'ポスター "a"\r\nX-Evil: 1', { url } = await start({ name }), u = new URL(url);
  const res = await fetch(`${u.origin}/photo${u.search}&save`), said = res.headers.get('content-disposition');
  assert.equal(res.headers.get('x-evil'), null);
  assert.equal(decodeURIComponent(said.split("filename*=UTF-8''")[1]), name + '.jpg');
});

test('a closed window or a newer photo ends the old link', async () => {
  const old = (await start()).url, now = (await start()).url;
  assert.notEqual(old, now);
  await assert.rejects(fetch(old));
  assert.equal((await fetch(now)).status, 200);
  Send.stop();
  await assert.rejects(fetch(now));
  const early = start(); // closed before it listens
  Send.stop();
  await assert.rejects(early);
  await assert.rejects(start({ ip: null }), /jaringan lokal|local network/);
});
