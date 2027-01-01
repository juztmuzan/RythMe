// Runs the hidden program that takes voices out of songs (kara-process.mjs): starts it when there is work, puts away what it makes,
// and tells the page. The model holds over a gigabyte of graphics memory, so the page ends it as soon as there is nothing to do.
import { spawn } from 'node:child_process';

/** The graphics card a process draws with, as "maker:model", or '' when that can't be told.
 *  Only the complete answer says which one is in use. */
export async function cardOf(app) {
  const card = (await app.getGPUInfo('complete').catch(() => null))?.gpuDevice?.find(d => d.active);
  return card ? `${card.vendorId}:${card.deviceId}` : '';
}

/** Starts the program. `own`: arguments that make this executable run our code; `fast`: on the fast graphics card. */
export function openProgram({ own, dir, fast }) {
  return spawn(process.execPath, [...own, '--karaoke-work', ...(fast ? [] : ['--karaoke-any-card']), `--user-data-dir=${dir}`], { windowsHide: true, serialization: 'advanced', stdio: ['ignore', 'ignore', 'ignore', 'ipc'] });
}

/** `open(fast)` starts the program, `hello()` is the first thing it is told, `put(key, unit, pcm)` keeps a finished unit, `tell` goes to the page,
 *  `spare(pids)` hands the memory of its processes back. */
export function createEngine({ open, hello, put, tell, spare = () => {} }) {
  let child = null, job = null, fast = true, size = 0;
  const fail = why => { const { id } = job; job = null; tell({ id, failed: why }); };
  function start() {
    const me = child = open(fast);
    size = 0;
    const gone = e => { if (child !== me) return; child = null; console.error('karaoke program ended', e?.message ?? e); if (job) fail('ended'); };
    me.on('message', m => { if (!m.pids) hear(m); else if (child === me) { size = m.size; spare(m.pids); } }); me.on('error', gone); me.on('exit', gone);
    me.ready = hello().then(m => post(me, m));
  }
  const post = (to, m) => { if (to.connected) to.send(m, () => {}); };
  const give = m => { const to = child; to.ready.then(() => post(to, m)); };
  async function hear({ id, unit, pcm, speed, failed }) {
    if (id !== job?.id) return; // given up meanwhile
    if (failed === 'no-gpu' && fast) { fast = false; const again = job; end(); work(again); return; } // the fast card can't do it: perhaps the other one
    if (failed) { console.error('karaoke', failed); fail(failed); return; }
    if (!pcm) { tell({ id, speed }); return; }
    try { const whole = await put(job.key, unit, pcm); tell({ id, unit, whole }); }
    catch (e) { console.error('karaoke', e.message); if (id === job?.id) fail(e.code === 'ENOSPC' ? 'full' : 'error'); }
  }
  /** Works on this song from now on, { id, key, frames, order }; without one it stops and waits. */
  function work(next) {
    job = next;
    if (!child && !next) return;
    if (!child) start();
    give(next ?? { id: 0 });
  }
  function end() {
    job = null;
    const was = child;
    child = null;
    if (!was) return;
    if (was.connected) was.disconnect(); // it then ends by itself
    setTimeout(() => was.exitCode ?? was.kill(), 3000).unref();
  }
  /** `size`: the memory of the program in KB, counted like ROOM in steady.mjs. */
  return { work, end, size: () => (child ? size : 0) };
}
