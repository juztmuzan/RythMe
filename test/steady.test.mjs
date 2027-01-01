import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { EventEmitter } from 'node:events';
import { createSteady, createSpare, ROOM } from '../lib/steady.mjs';

const wait = ms => new Promise(r => setTimeout(r, ms));
/** Helpers that never really start. */
function fakes() {
  const made = [];
  return { made, spawn: () => { const c = Object.assign(new EventEmitter(), { alive: true, asked: [], stdin: { on() {}, write(l) { c.asked.push(l.trim()); } }, kill() { this.alive = false; this.emit('exit'); } }); made.push(c); return c; } };
}

test('one helper runs while music plays, through short pauses, and is gone some time after the last sound', async () => {
  const f = fakes(), s = createSteady({ spawn: f.spawn, rest: 40, platform: 'win32' });
  s.set(false);
  assert.equal(f.made.length, 0);
  s.set(true); s.set(true);
  assert.equal(f.made.length, 1);
  s.set(false); await wait(10); s.set(true); await wait(60);
  assert.deepEqual(f.made.map(c => c.alive), [true]);
  s.set(false); s.set(false); await wait(70);
  assert.deepEqual(f.made.map(c => c.alive), [false]);
  s.set(true);
  assert.equal(f.made.length, 2);
  s.stop();
  assert.equal(f.made[1].alive, false);
});

test('a helper that Windows refuses is not tried over and over', () => {
  const f = fakes(), s = createSteady({ spawn: f.spawn, rest: 40, platform: 'win32' });
  for (let i = 0; i < 10; i++) { s.set(true); f.made.at(-1).emit('error', new Error('no')); f.made.at(-1).emit('exit'); }
  assert.ok(f.made.length <= 3, `${f.made.length} started`);
  s.stop();
});

test('a PC that forbids the helper outright does not disturb what else the player tells', () => {
  let tries = 0;
  const s = createSteady({ spawn: () => { tries++; throw Object.assign(new Error('spawn UNKNOWN'), { code: 'UNKNOWN' }); }, platform: 'win32' });
  for (let i = 0; i < 10; i++) { s.set(true); s.spare([1]); }
  assert.equal(tries, 3);
  s.set(false); s.stop();
});

test('other systems need no helper', () => {
  const f = fakes(), s = createSteady({ spawn: f.spawn, platform: 'linux' });
  s.set(true);
  assert.equal(f.made.length, 0);
});

test('the real helper gets the precision from Windows and ends with the app', { skip: process.platform !== 'win32' }, async () => {
  let child, said = '';
  const s = createSteady({ spawn: (cmd, args, o) => { child = spawn(cmd, args, { ...o, stdio: ['pipe', 'pipe', 'ignore'] }); child.stdout.on('data', d => { said += d; }); return child; } });
  s.set(true);
  for (let i = 0; i < 200 && !said.includes('\n'); i++) await wait(100);
  assert.match(said, /held True/);
  const gone = new Promise(r => child.on('exit', r));
  child.stdin.end(); // what happens to it when the app is gone, however it went
  await Promise.race([gone, wait(5000).then(() => assert.fail('still running'))]);
  s.stop();
});

test('memory is handed back by the helper that runs already, or by one that is started for it and leaves again', async () => {
  const f = fakes(), s = createSteady({ spawn: f.spawn, rest: 30, platform: 'win32' });
  s.set(true); s.spare([12, 34]);
  assert.deepEqual(f.made.map(c => c.asked), [['12,34']]);
  await wait(60);
  assert.equal(f.made[0].alive, true, 'music still needs it');
  s.stop(); s.spare([56]);
  assert.deepEqual(f.made[1].asked, ['56']);
  await wait(60);
  assert.equal(f.made[1].alive, false);
});

test('memory is only handed back while nobody uses the app: soon after, then now and then as long as music plays', () => {
  let now = 0, resting = false, playing = true, times = 0;
  const s = createSpare({ resting: () => resting, playing: () => playing, spare: () => times++, now: () => now, paused: () => true, size: () => ROOM });
  const pass = sec => { for (let i = 0; i < sec; i += 5) { now += 5000; s.tick(); } };
  pass(600); assert.equal(times, 0);
  resting = true; pass(10); assert.equal(times, 0);
  pass(10); assert.equal(times, 1);
  pass(100); assert.equal(times, 1);
  pass(30); assert.equal(times, 2);
  playing = false; pass(1200); assert.equal(times, 2);
  resting = false; pass(5); resting = true; pass(20); assert.equal(times, 3);
  for (let i = 0; i < 3; i++) { resting = false; pass(5); resting = true; pass(20); }
  assert.equal(times, 3, 'going back and forth does not start it each time');
});

test('while the app is used, memory goes back only above the limit, in a pause, and at most twice a minute', () => {
  let now = 0, times = 0, paused = false, size = ROOM + 1;
  const s = createSpare({ resting: () => false, playing: () => true, spare: () => times++, now: () => now, paused: () => paused, size: () => size });
  const pass = sec => { for (let i = 0; i < sec; i += 2) { now += 2000; s.tick(); } };
  pass(600); assert.equal(times, 0, 'not under the hands');
  paused = true; pass(2); assert.equal(times, 1);
  pass(26); assert.equal(times, 1);
  pass(10); assert.equal(times, 2);
  size = ROOM; pass(600); assert.equal(times, 2, 'small enough');
});
test('opening the app is left in peace', () => {
  let now = 0, times = 0;
  const s = createSpare({ resting: () => false, playing: () => false, spare: () => times++, now: () => now, paused: () => true, size: () => ROOM + 1 });
  for (now = 0; now < 15000; now += 2000) s.tick();
  assert.equal(times, 0);
  now = 15000; s.tick(); assert.equal(times, 1);
});

test('the real helper empties a process and leaves it working', { skip: process.platform !== 'win32' }, async () => {
  const other = spawn(process.execPath, ['-e', 'const a=Buffer.alloc(9e7,1);process.stdin.on("data",()=>console.log("sum",a[8e7],process.memoryUsage().rss));console.log("up",process.memoryUsage().rss)'], { stdio: ['pipe', 'pipe', 'ignore'] });
  let said = ''; other.stdout.on('data', d => { said += d; });
  while (!said.includes('up')) await wait(50);
  const s = createSteady({ rest: 60000 });
  s.spare([other.pid]);
  await wait(6000); other.stdin.write('x');
  while (!said.includes('sum')) await wait(50);
  s.stop(); other.kill();
  const [, before, one, after] = said.match(/up (\d+)\s+sum (\d+) (\d+)/).map(Number);
  assert.equal(one, 1);
  assert.ok(after < before / 2, `${before} -> ${after}`);
});
