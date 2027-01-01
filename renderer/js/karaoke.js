// Karaoke: songs without their voice. Keeps the song that plays, and then the one after it, worked on by a hidden program
// (lib/kara-engine.mjs), and tells the player what is ready (useVoiceless). Nothing of it runs while the setting is off.
import { state, setSetting, on, emit } from './state.js';
import { player, heardId, useVoiceless, refit, songItself, upNext, inVideo, unmatched, onDisk } from './player.js';
import { RATE, UNIT, unitsOf, partsOf, orderOf, readyTo, mayStart } from './kara-dsp.mjs';
import { setVoice } from './kara-mix.js';
import { offline } from './net.js';
import { say } from './i18n.js';

const api = window.api;
const LONGEST = 20 * 60;  // seconds, as in lib/karaoke.mjs
const REST = 20e3;        // ms without work after which the program ends: its model holds over a gigabyte
const LINGER = 15e3;      // ms a song's files stay after it: it may still be fading out

const jobs = new Map();   // song id -> { src, key, frames, units, ready: Set, whole, speed, failed }
let model = null;         // whether the model is on this PC; null until asked
let loading = null;       // share of it that has come in
let clearing = false;     // the kept songs are being deleted
let awake = false;        // something has played since the app opened: until then there is no hurry
let running = false, busy = null, turn = 0, rest = 0; // the program, and the job it is on

const active = () => state.settings.karaoke && model === true && !clearing;
/** Why a song can't be had without its voice, or ''. */
function unfit(t) {
  if (t.kind === 'episode') return say('Podcast diputar apa adanya.');
  if ((t.duration ?? 0) > LONGEST) return say('Lagu lebih dari 20 menit diputar apa adanya.');
  return '';
}

// ---- The work --------------------------------------------------------------------------------------
function endWork() { if (running) api.karaoke.end(); running = false; busy = null; turn++; clearTimeout(rest); rest = 0; }
function stopWork() { busy = null; turn++; api.karaoke.work(null); }
function letGo(id) {
  const job = jobs.get(id);
  jobs.delete(id);
  if (busy === job) stopWork();
  if (job.failed) return;
  if (job.key) setTimeout(() => { if (jobs.get(id)?.src !== job.src) api.karaoke.close(job.key); }, LINGER); else api.karaoke.close(job.src);
}
function fail(job, why) {
  if (jobs.get(job.id) !== job || job.failed) return;
  job.failed = why;
  if (busy === job) stopWork();
  api.karaoke.close(job.key ?? job.src);
  emit('karaoke');
  tend();
}
const placeIn = job => (player.current()?.id === job.id ? Math.floor(player.time() * RATE / UNIT) : 0);

/** Sees to it that the right song is being worked on. Called whenever something changes. */
function tend() {
  if (active() && awake) songItself();
  const t = player.current(), now = active() && awake && t && !inVideo() ? [t, upNext()].filter(x => x && !unmatched(x) && !unfit(x)) : [];
  for (const [id, job] of jobs) if (!now.some(x => x.id === id) || (id === t.id && job.src !== heardId(t))) letGo(id);
  for (const x of now) {
    const job = jobs.get(x.id) ?? begin(x);
    if (job.whole || job.failed) continue;
    if (job.key) work(job); // while it is still being fetched, the next one waits as well
    return;
  }
  if (!active()) endWork(); else if (running && !rest) rest = setTimeout(endWork, REST);
}
function begin(t) {
  const job = { id: t.id, src: t === player.current() ? heardId(t) : t.id, ready: new Set(), speed: 0 };
  jobs.set(t.id, job);
  if (offline() && !onDisk(t)) { fail(job, say('Tidak ada internet')); return job; }
  api.karaoke.begin(job.src).then(({ key, frames, whole, ready = [] }) => {
    if (jobs.get(t.id) !== job) { api.karaoke.close(key); return; }
    Object.assign(job, { key, frames, whole, units: whole ? 0 : unitsOf(frames), ready: new Set(ready) });
    emit('karaoke');
    tend();
    refit();
  }).catch(e => fail(job, /too long/.test(e.message) ? say('Lagu lebih dari 20 menit diputar apa adanya.') : say('Lagu ini tidak bisa diambil untuk karaoke.')));
  emit('karaoke');
  return job;
}
function work(job) {
  if (busy === job) return;
  busy = job;
  clearTimeout(rest); rest = 0;
  const lead = !player.playing || player.current()?.id !== job.id ? 0 : running ? 1 : 3; // units that will have gone by when the first part is there
  running = true;
  const has = u => u < 0 || u >= job.units || job.ready.has(u);
  const done = new Set(Array.from({ length: partsOf(job.frames) }, (_, k) => k).filter(k => [-1, 0, 1, 2].every(i => has(3 * k + i))));
  api.karaoke.work({ id: ++turn, key: job.key, frames: job.frames, order: orderOf(partsOf(job.frames), placeIn(job) + lead, done) });
}
function hear({ id, unit, whole, speed, failed }) {
  const job = busy;
  if (id !== turn || !job) return;
  if (speed) job.speed = speed;
  if (failed) {
    endWork(); // a graphics card that gave up needs a fresh start
    fail(job, failed === 'no-gpu' ? say('Kartu grafis PC ini tidak didukung.') : failed === 'full' ? say('Penyimpanan penuh') : say('Karaoke berhenti karena kesalahan.'));
    return;
  }
  if (unit == null) return;
  job.ready.add(unit);
  if (whole) { job.whole = true; busy = null; tend(); }
  emit('karaoke');
  if (player.current()?.id === job.id) refit();
}

useVoiceless((t, at) => {
  const job = active() ? jobs.get(t?.id) : null;
  if (!job?.key || job.failed) return null;
  const unit = Math.floor(at * RATE / UNIT), units = job.units;
  return job.whole || job.ready.has(0) && mayStart({ to: readyTo(u => job.ready.has(u), unit, units), unit, units, speed: job.speed }) ? `/karaoke/song/${job.key}` : null;
});

on('playing', p => { if (p) { awake = true; tend(); } });
for (const ev of ['track', 'queue', 'version', 'modes', 'videoMode']) on(ev, () => { if (active()) tend(); });
on('seek', () => { // work goes on where the song is now
  const job = jobs.get(player.current()?.id);
  if (!job || busy !== job || job.ready.has(placeIn(job))) return;
  busy = null;
  work(job);
});
on('net', ok => { if (ok) { for (const [id, job] of jobs) if (job.failed) jobs.delete(id); tend(); } });
on('plainFailed', t => { const job = jobs.get(t.id); if (job) { job.whole = false; fail(job, say('Karaoke berhenti karena kesalahan.')); } });
setInterval(() => { if ((active() || player.plain()) && player.playing) refit(); }, 700); // when the spare deck was busy with the next song

// ---- On and off --------------------------------------------------------------------------------------
api.karaoke.onNews(news => { if (news.work) hear(news.work); else if (news.loading != null) { loading = news.loading; emit('karaoke'); } });
/** Whether the model is there and how large it is. */
export async function modelInfo() { const info = await api.karaoke.info(); model = info.model; return info; }
export const hasGpu = async () => !!await navigator.gpu?.requestAdapter().catch(() => null);
/** Fetches the model, which happens once. */
export async function fetchModel() {
  loading = 0; emit('karaoke');
  try { await api.karaoke.getModel(); model = true; } finally { loading = null; emit('karaoke'); }
}
export const stopFetch = () => api.karaoke.stopModel();
export function setKaraoke(v) {
  awake = true;
  setSetting('karaoke', v);
  tend();
  refit();
  emit('karaoke');
}
export function setKaraokeVoice(v) { setSetting('karaokeVoice', v); setVoice(v); }
/** Another try at the song that plays. */
export function again() { const id = player.current()?.id; if (jobs.get(id)?.failed) jobs.delete(id); tend(); }

export const songsKept = () => api.karaoke.size();
/** Deletes the songs that were kept. One that plays goes back to how it was first, and is then made again if karaoke is on. */
export async function clearSongs() {
  clearing = true;
  try {
    tend();
    for (let i = 0; i < 20 && player.plain(); i++) { await refit(); await new Promise(r => setTimeout(r, 150)); }
    return await api.karaoke.clear();
  } finally { clearing = false; tend(); }
}

/** What to say about it now: { text, again, loading }. */
export function karaokeState() {
  const t = player.current(), job = jobs.get(t?.id), share = job?.units ? job.ready.size / job.units : 0;
  if (loading != null) return { loading: true, text: say`Mengunduh karaoke: ${Math.round(loading * 100)}%` };
  if (!active() || !t) return { text: '' };
  if (inVideo() || player.version().id !== t.id) return { text: say('Mode video memakai suara asli.') };
  if (unfit(t)) return { text: unfit(t) };
  if (job?.failed) return { text: job.failed, again: true };
  if (player.plain() || job?.whole) return { text: '' };
  return { text: !job?.key ? say('Mengambil lagunya…') : say`Memisahkan vokal: ${Math.round(share * 100)}%` };
}

/** At start: the model may have been deleted meanwhile. */
export async function startKaraoke() {
  api.karaoke.end(); // a page that was reloaded may have left work behind
  setVoice(state.settings.karaokeVoice);
  if (!state.settings.karaoke) return;
  await modelInfo().catch(() => {});
  if (!model) { setSetting('karaoke', false); return; }
  if (player.playing) { awake = true; tend(); }
}
