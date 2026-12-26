// Servers and phones at their worst.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import net from 'node:net';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import * as Remote from '../lib/remote.mjs';
import * as Lyrics from '../lib/lyrics.mjs';
import * as Net from '../lib/net.mjs';

const dir = fileURLToPath(new URL('../renderer', import.meta.url));
const { fetch: fetchWithin, bytes, picture } = Net;
const lost = []; // nothing may be left unhandled: in the app that is a promise nobody hears of
process.on('unhandledRejection', e => lost.push(e));
after(() => { Remote.stop(); assert.deepEqual(lost, []); });

const start = more => Remote.start({ dir, state: {}, ip: '127.0.0.1', coverFile: async () => null, onCommand: () => ({ ok: true }), ...more });
/** Sends bytes as they are and gives what comes back within a moment. */
const raw = (port, text) => new Promise(done => {
  const s = net.connect(port, '127.0.0.1', () => s.write(text)); let got = '';
  s.on('data', d => { got += d; }); s.on('close', () => done(got)); s.on('error', () => done(got)); setTimeout(() => s.destroy(), 300);
});

test('addresses that are none are refused, with or without the key', async () => {
  const u = new URL((await start()).url);
  for (const target of ['//', '//?k=x', 'http://', '/%', '/%ff', '*', `//${u.search}`]) {
    const got = await raw(u.port, `GET ${target} HTTP/1.1\r\nHost: x\r\nConnection: close\r\n\r\n`);
    assert.match(got, /^HTTP\/1\.1 (400|403|404)/, target);
  }
  assert.deepEqual(lost, []);
});

test('a remote that could not start can be tried again', async () => {
  Remote.stop();
  await assert.rejects(start({ ip: '203.0.113.9' })); // not an address of this PC
  const info = await start();
  assert.ok(info?.url);
});

test('pressed twice, it starts once and both hear the address', async () => {
  Remote.stop();
  const [a, b] = await Promise.all([start(), start()]);
  assert.ok(a?.url);
  assert.equal(a.url, b?.url);
});

test('turned off while it is still starting, it stays off', async () => {
  Remote.stop();
  const starting = start().catch(() => null);
  Remote.stop();
  await starting;
  assert.equal(await Remote.info(), null);
});

test('a wrong key ten thousand times, huge and odd commands: refused, and still working', async () => {
  const u = new URL((await start()).url), agent = new http.Agent({ keepAlive: true, maxSockets: 50 });
  const ask = (p, { method = 'GET', body } = {}) => new Promise((ok, no) => { const r = http.request({ host: '127.0.0.1', port: u.port, path: p, method, agent }, res => { res.resume(); res.on('end', () => ok(res.statusCode)); }); r.on('error', no); r.end(body); });
  const codes = new Set(await Promise.all(Array.from({ length: 10000 }, (_, i) => ask('/api/cmd?k=' + String(i).padStart(32, '0'), { method: 'POST' }))));
  assert.deepEqual([...codes], [403]);
  for (const body of ['x'.repeat(20000), 'null', '[]', '{', '{"cmd":{}}', '"a"']) assert.ok([200, 400, 500].includes(await ask('/api/cmd' + u.search, { method: 'POST', body }).catch(() => 400)), body.slice(0, 10));
  assert.equal(await ask('/' + u.search), 200);
  agent.destroy();
});

test('words from a phone arrive whole, however they are cut on the way', async () => {
  Remote.stop();
  const heard = [], u = new URL((await start({ onCommand: (c, a) => { heard.push(a); } })).url);
  const body = Buffer.from(JSON.stringify({ cmd: 'search', arg: '夜に駆ける' }));
  await new Promise(done => { const r = http.request({ host: '127.0.0.1', port: u.port, path: '/api/cmd' + u.search, method: 'POST' }, res => { res.resume(); res.on('end', done); }); r.write(body.subarray(0, 25)); setTimeout(() => r.end(body.subarray(25)), 50); });
  assert.deepEqual(heard, ['夜に駆ける']);
});

test('a phone that stops reading is let go, and 100 phones are served', async () => {
  Remote.stop();
  let n = 0;
  const u = new URL((await start({ onCount: c => { n = c; } })).url);
  const phones = await Promise.all(Array.from({ length: 100 }, () => new Promise(ok => { const s = net.connect(u.port, '127.0.0.1', () => { s.write(`GET /api/events${u.search} HTTP/1.1\r\nHost: x\r\n\r\n`); s.once('data', () => { s.pause(); ok(s); }); }); s.on('error', () => {}); })));
  assert.equal(n, 100);
  phones.slice(1).forEach(s => s.resume());
  const big = 'x'.repeat(200000);
  for (let i = 0; i < 120 && n === 100; i++) { Remote.pushQueue({ list: [big + i] }); await new Promise(r => setTimeout(r, 5)); }
  assert.equal(n, 99);
  phones.forEach(s => s.destroy());
});

test('a player state that is no object is not fatal', () => {
  for (const v of [null, undefined, 5, 'x']) { Remote.push(v); Remote.pushQueue(v); }
});

// ---- Answers from the internet
const serve = (t, handler) => new Promise(ok => { const s = http.createServer(handler).listen(0, '127.0.0.1', () => ok(`http://127.0.0.1:${s.address().port}/`)); t.after(() => { s.closeAllConnections(); s.close(); }); });

test('an answer larger than expected is not taken into memory', async t => {
  let sent = 0;
  const url = await serve(t, (q, r) => { const chunk = Buffer.alloc(1e6); const more = () => { while (!r.destroyed && sent < 200e6) { sent += 1e6; if (!r.write(chunk)) { r.once('drain', more); return; } } r.end(); }; more(); });
  await assert.rejects(bytes(await fetchWithin(url), 5e6));
  assert.ok(sent < 40e6, `${sent}`);
});

test('pictures: only from known servers, also after being sent on, and only pictures', async t => {
  const pages = {
    'https://i.ytimg.com/ok': () => new Response('abc', { headers: { 'content-type': 'image/png' } }),
    'https://i.ytimg.com/on': () => new Response(null, { status: 302, headers: { location: 'https://i.ytimg.com/ok' } }),
    'https://i.ytimg.com/in': () => new Response(null, { status: 302, headers: { location: 'http://192.168.1.1/admin' } }),
    'https://i.ytimg.com/round': () => new Response(null, { status: 302, headers: { location: 'https://i.ytimg.com/round' } }),
    'https://i.ytimg.com/html': () => new Response('<script>', { headers: { 'content-type': 'text/html' } }),
    'https://i.ytimg.com/svg': () => new Response('<svg>', { headers: { 'content-type': 'image/svg+xml' } }),
  };
  const asked = []; t.mock.method(globalThis, 'fetch', async u => { asked.push(String(u)); return pages[u](); });
  assert.equal((await picture('https://i.ytimg.com/ok')).body.toString(), 'abc');
  assert.equal((await picture('https://i.ytimg.com/on')).body.toString(), 'abc');
  for (const p of ['in', 'round', 'html', 'svg']) await assert.rejects(picture('https://i.ytimg.com/' + p), p);
  for (const p of ['http://i.ytimg.com/ok', 'https://evil.com/i.ytimg.com', 'https://i.ytimg.com.evil.com/', 'file:///c:/x', 'x']) await assert.rejects(picture(p), p);
  assert.ok(asked.every(u => u.startsWith('https://i.ytimg.com/')), asked.join());
});

test('lyrics: one source with nonsense does not spoil the others', async t => {
  const good = { id: 7, trackName: 'Lagu', artistName: 'Orang', duration: 200, syncedLyrics: '[00:01.00]halo' };
  const nonsense = [() => new Response('<html>'), () => new Response('[[[[1]]]]'), () => new Response('{"ttml":5,"lyrics":7,"results":"x","hits":{},"candidates":[null],"lrc":{"a":1}}'), () => new Response('null'), () => new Response('', { status: 500 }), () => { throw new TypeError('fetch failed'); }];
  for (const [i, bad] of nonsense.entries()) {
    t.mock.method(globalThis, 'fetch', async u => (/lrclib\.net\/api\/search/.test(u) ? new Response(JSON.stringify([null, { ...good, id: 8, syncedLyrics: { x: 1 } }, good])) : bad()));
    const best = await Lyrics.best({ id: 'local:x' + i, title: 'Lagu', artist: 'Orang', duration: 200 });
    assert.equal(Lyrics.toLyrics(best).synced[0]?.text, 'halo', `nonsense ${i}`);
  }
});

test('lyrics: long and strange texts are read in a moment', () => {
  const t0 = performance.now();
  for (const text of ['['.repeat(20000), '[00:01.00]' + '<00:01.00>a '.repeat(5000), '[00:01.00]' + ' '.repeat(50000) + 'x', '[99999999999:1]x', ('[00:01.00]' + 'a'.repeat(300) + '\n').repeat(3000)]) Lyrics.parseLrc(text);
  assert.ok(performance.now() - t0 < 1500, `${performance.now() - t0}`);
});
