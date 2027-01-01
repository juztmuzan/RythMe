// Playback: YouTube's embedded player for online songs, an <audio> element for files on this PC.
// Owns the queue, shuffle/repeat, radio, history and listening stats. There are two "decks", so one
// song can run into the next; normally only one of them is at work.
import { rateOf, turnOf } from './styles.mjs';
import { state, save, setSetting, emit, on, slim } from './state.js';
import { toast } from './ui.js';
import { offline, checkNet } from './net.js';
import { smartOrder, withoutWaiting, levelGain, MAX_BOOST } from './timing.js';
import { say, relabel } from './i18n.js';
import { fourChannels, mixLag, mixSink } from './kara-mix.js';

const api = window.api;

// ---- Decks ------------------------------------------------------------------
const PRIME_AHEAD = 12; // seconds before it is needed, the next song gets ready on the other deck

class Deck {
  constructor(id, audio) {
    this.id = id;
    this.audio = this.own = audio;
    this.four = null;      // for karaoke files, made when first needed (kara-mix.js)
    this.plain = null;     // address of the song without its voice, when that is what plays
    this.silent = false;   // runs along unheard, until it takes over from the other deck
    this.turn = 0;         // counts what was put on and taken off
    this.going = false;    // asked to play; player.playing follows once sound comes out
    this.yt = null;        // YouTube player, made when first needed
    this.ready = false;
    this.track = null;
    this.gain = 1;         // fades between songs
    this.level = 1;        // evens out loudness
    this.primed = false;   // loaded and waiting for its turn
    this.fresh = false;    // loaded, but has not played yet
    this.startAt = 0;
    this.pending = null;   // what to load once YouTube's player is ready
    this.fade = 0;
    this.hear(audio);
  }
  hear(audio) {
    const mine = () => this.audio === audio && this.isLocal() && this === cur;
    audio.addEventListener('play', () => mine() && setPlaying(true));
    audio.addEventListener('pause', () => { if (!mine()) return; if (audio.paused) this.going = false; setPlaying(false); });
    audio.addEventListener('ended', () => mine() && ended());
    audio.addEventListener('playing', () => { if (this === cur) failures = 0; });
    audio.addEventListener('error', () => this.audio === audio && this.audioFailed());
    return audio;
  }
  /** Files with two channels and with four each have an element of their own. */
  useAudio(audio) {
    if (audio === this.audio) return;
    const old = this.audio;
    this.audio = audio;
    old.pause(); old.removeAttribute('src'); old.load();
  }
  /** Plays from a file here. Settled when the song is put on: a download that ends (or is removed) meanwhile must not switch it. */
  isLocal() { return this.file; }
  time() {
    if (this.fresh) return this.startAt;
    return this.isLocal() ? this.audio.currentTime : this.ready ? this.yt.getCurrentTime?.() ?? 0 : 0;
  }
  duration() { return this.isLocal() ? this.audio.duration : this.ready ? this.yt.getDuration?.() : 0; }

  /** Puts a song on this deck. With `hold` it waits, paused, for play(). */
  load(t, at = 0, { hold = false, silent = false } = {}) {
    this.cancelFade();
    this.turn++; this.silent = silent; this.going = !hold;
    this.track = t; this.played = clipFor(t) ?? t; this.plain = plainFor(t, at); this.file = !!this.plain || (this.played === t && onDisk(t));
    this.useAudio(this.plain ? this.four ??= this.hear(fourChannels()) : this.own);
    this.startAt = at; this.fresh = hold; this.gain = 1;
    this.setLevel();
    if (!hold) this.wakeEngine();
    if (this.isLocal()) {
      if (this.ready) this.yt.stopVideo();
      this.pending = null;
      this.loadFile(at, hold);
    } else {
      this.audio.pause(); this.audio.removeAttribute('src'); this.audio.load();
      if (this.ready) { if (hold) this.yt.cueVideoById(this.played.id, at); else this.yt.loadVideoById(this.played.id, at); }
      else { this.pending = { id: this.played.id, at, hold }; this.makeYt(); }
    }
    this.applyVolume();
    this.applyRate();
  }
  /** The sound engine sleeps while nothing plays (engine.js); it has to be up before the first sound. */
  wakeEngine() { if (state.engineOk) api.engine.set({ play: true }); }
  loadFile(at, hold) {
    this.audio.src = this.plain ?? localSrc(this.track);
    this.audio.currentTime = at;
    this.applyRate(); // loading a new source resets the speed
    if (!hold) this.audio.play().catch(() => {});
  }
  audioFailed() {
    const t = this.track;
    if (!this.isLocal() || !this.audio.error) return;
    if (this.plain) { // the song itself goes on
      const at = this.audio.currentTime || this.startAt;
      emit('plainFailed', t);
      if (this !== cur) { this.stop(); return; }
      this.load(t, at, { hold: !this.going });
      emit('version', player.version());
      return;
    }
    if (!needsDecode.has(t.id)) { needsDecode.add(t.id); this.loadFile(this.audio.currentTime || this.startAt, this.fresh); return; }
    if (this !== cur) { this.stop(); return; }
    if (this.fresh) return; // the queue from last time, still waiting: nobody asked for music yet. play() tries again
    toast(say`"${t.title}" tidak bisa dibaca: filenya rusak, terkunci, atau formatnya tidak dikenal. Lanjut ke berikutnya.`);
    passOver();
  }
  play() {
    this.going = true;
    this.wakeEngine();
    this.fresh = this.fresh && !this.isLocal(); // YouTube tells when it really starts
    if (this.isLocal()) { if (this.audio.error) this.loadFile(this.startAt); else this.audio.play().catch(() => {}); } else if (this.ready) this.yt.playVideo(); else if (this.pending) this.pending.hold = false;
  }
  pause() { this.going = false; if (this.isLocal()) this.audio.pause(); else if (this.ready) this.yt.pauseVideo(); else if (this.pending) this.pending.hold = true; }
  stop() {
    this.cancelFade();
    this.turn++; this.silent = this.going = false;
    this.track = this.played = this.plain = null; this.file = false; this.primed = false; this.fresh = false; this.pending = null;
    this.audio.pause(); this.audio.removeAttribute('src'); this.audio.load();
    if (this.ready) this.yt.stopVideo();
  }
  seek(s) {
    if (this.plain && !plainFor(this.track, s)) { this.load(this.track, s, { hold: !this.going }); emit('version', player.version()); } // not ready there yet
    else if (this.isLocal()) { this.audio.currentTime = s; if (this.fresh) this.startAt = s; }
    else if (this.fresh) { this.startAt = s; if (this.ready) this.yt.cueVideoById(this.played.id, s); else if (this.pending) this.pending.at = s; }
    else if (this.ready) this.yt.seekTo(s, true);
  }
  volume() { return this.silent ? 0.0001 : this.gain * this.level * (state.engineOk ? 1 : master()); } // silent is not quite 0: at 0 the clock of a four-channel element goes wrong
  applyVolume() {
    const v = Math.min(1, Math.max(0, this.volume()));
    this.audio.volume = v;
    if (this.ready) this.yt.setVolume(this.primed ? 0 : Math.round(v * 100));
  }
  applyRate() {
    const r = effectiveRate();
    if (this.isLocal()) { this.audio.preservesPitch = turnOf(state.settings) === 1; this.audio.playbackRate = r; return; }
    if (!this.ready) return;
    // YouTube rounds speeds to steps of 0.05 and keeps the pitch; the main process then sets both exactly on its video.
    if (Math.abs((this.yt.getPlaybackRate?.() ?? 1) - r) > 0.004) this.yt.setPlaybackRate(r);
    clearTimeout(this.exact);
    const set = async last => {
      const now = effectiveRate(), turn = turnOf(state.settings), ok = await window.api.ytSpeed(now, turn === 1).catch(() => false);
      if (last && this === cur && !this.isLocal() && player.playing && tapeWorks !== ok) { tapeWorks = ok; emit('tape'); }
    };
    set();
    this.exact = setTimeout(() => set(true), 500); // once more, after YouTube has settled
  }
  /** Moves this deck's gain along a quarter wave, so two decks crossing over keep one loudness. */
  fadeTo(to, seconds, then) {
    this.cancelFade();
    const from = this.gain, t0 = performance.now();
    const step = () => {
      const k = Math.min(1, (performance.now() - t0) / (seconds * 1000)), curve = to > from ? Math.sin(k * Math.PI / 2) : 1 - Math.cos(k * Math.PI / 2);
      this.gain = from + (to - from) * curve;
      this.applyVolume();
      if (k === 1) { this.cancelFade(); then?.(); }
    };
    this.fade = setInterval(step, 40);
    step();
  }
  cancelFade() { clearInterval(this.fade); this.fade = 0; }
  /** Evens out this song's loudness (Kenyaringan lagu), gliding when it becomes known mid-song. */
  async setLevel() {
    const t = this.played, now = levelFor(t, null);
    this.level = now;
    if (!t || loudnessTarget() == null) return;
    const facts = await factsFor(t), to = levelFor(t, facts);
    if (this.played !== t) return;
    clearInterval(this.glide);
    if (this.primed || this.silent || this.time() < 0.3) { this.level = to; this.applyVolume(); return; }
    let i = 0;
    const from = this.level;
    this.glide = setInterval(() => { this.level = from + (to - from) * (++i / 30); this.applyVolume(); if (i === 30 || this.played !== t) clearInterval(this.glide); }, 50);
  }

  makeYt() {
    if (this.yt || !window.YT?.Player) return;
    this.yt = new YT.Player(this.id, {
      width: '100%', height: '100%',
      playerVars: { autoplay: 1, controls: 0, disablekb: 1, playsinline: 1, rel: 0, iv_load_policy: 3, cc_load_policy: 0, fs: 0, origin: location.origin },
      events: {
        onReady: () => {
          this.ready = true;
          this.hideCaptions();
          this.applyVolume();
          showDeck();
          const p = this.pending;
          this.pending = null;
          if (p) { if (p.hold) this.yt.cueVideoById(p.id, p.at); else this.yt.loadVideoById(p.id, p.at); }
        },
        onApiChange: () => this.hideCaptions(), // the captions module announces itself here; switch it off
        onStateChange: e => this.ytState(e.data),
        onError: e => { if (this === cur) playAlternative(e); else if (this.primed) this.stop(); },
      },
    });
  }
  /** Made while there was no internet, the frame holds an error page and never gets ready. */
  remakeYt() {
    if (!this.yt || this.ready) return;
    this.yt.destroy();
    this.yt = null;
    this.makeYt();
  }
  ytState(s) {
    if (this.isLocal() || !this.track) return;
    if (s === YT.PlayerState.PLAYING) {
      this.hideCaptions();
      // Getting the next song ready: it starts silently, then waits at its beginning, already loaded.
      if (this.primed && this !== cur) { this.yt.pauseVideo(); this.yt.seekTo(this.startAt, true); return; }
      if (this === cur) failures = 0;
      this.fresh = false;
      this.applyVolume();
      this.applyRate();
      if (this === cur) { this.going = true; setPlaying(true); }
    } else if (this !== cur) return;
    else if (s === YT.PlayerState.PAUSED) { this.going = false; setPlaying(false); }
    else if (s === YT.PlayerState.ENDED) { setPlaying(false); ended(); }
  }
  // YouTube can draw its own (often auto-generated) subtitle track over the video. Unload the
  // caption modules whenever they load so none of YouTube's own text appears in our frame.
  hideCaptions() { for (const m of ['captions', 'cc']) try { this.yt.unloadModule(m); } catch { /* not loaded */ } }
}

/** A song that needs no internet: a file on this PC, or a YouTube song that was downloaded (served under its video id). */
export const onDisk = t => t?.kind === 'local' || !!state.downloads?.has(t?.id);
/** The songs of a list that can be played now: without internet only those on this PC. */
export const playable = list => (offline() ? list.filter(onDisk) : list);
// Files Chromium refuses are asked for again as a decoded copy (lib/decode.mjs).
const needsDecode = new Set();
const localSrc = t => `/local/${encodeURIComponent(t.id)}${needsDecode.has(t.id) ? '?decode' : ''}`;

let cur = new Deck('yt', document.getElementById('localAudio')), other = null;
/** The second deck, made the first time two songs have to meet. */
function spare() {
  if (!other) {
    const audio = new Audio();
    audio.preload = 'auto';
    if (state.engineOk === false) audio.setSinkId?.(sink).catch(() => {});
    const box = document.createElement('div');
    box.id = 'yt2';
    document.getElementById('yt').after(box);
    other = new Deck('yt2', audio);
  }
  return other;
}
/** Only the working deck's video may show in video mode. */
function showDeck() {
  document.getElementById(cur.id)?.classList.add('front');
  if (other) document.getElementById(other.id)?.classList.remove('front');
}
window.onYouTubeIframeAPIReady = () => cur.makeYt();

// ---- Without internet ------------------------------------------------------------------
// Songs from YouTube wait for the connection, unless a song on this PC comes later in the queue.
let waiting = null; // { track, at }: starts once the connection is back
function noInternet(t, at) {
  const i = player.queue.findIndex((x, k) => k > player.index && onDisk(x));
  if (i > 0) {
    toast(say('Tidak ada internet. Lanjut ke lagu berikutnya yang ada di PC.'));
    player.index = i;
    start();
    return;
  }
  waiting = { track: t, at };
  if (other?.track) other.stop();
  cur.stop();
  setPlaying(false);
  announce(t);
  toast(say('Tidak ada internet. Lagu ini diputar begitu tersambung lagi.'));
}
on('net', ok => {
  if (!ok) return;
  for (const d of [cur, other]) d?.remakeYt();
  const w = waiting;
  waiting = null;
  if (w && player.current() === w.track && !player.playing) start(w.at);
});

// The download that is playing was removed: go on from YouTube at the same place.
on('downloads', () => {
  for (const d of [cur, other]) {
    if (!d?.track || !d.isLocal() || d.plain || onDisk(d.track)) continue;
    if (d === cur) d.load(d.track, d.time(), { hold: !player.playing }); else d.stop();
  }
});

export const player = {
  queue: [],
  index: -1,
  shuffle: false,
  repeat: 'off', // off | all | one
  playing: false,
  source: '',    // what started this queue (for "Playing from ...")
  stopAtEnd: null, // set by the sleep timer: called instead of going on when this song ends
  current() { return this.queue[this.index]; },
  isLocal() { return cur.track ? cur.isLocal() : onDisk(this.current()); },
  /** Whether the song plays without its voice. */
  plain() { return !!cur.plain; },
  /** What sounds for the current song: the song itself, or its video. */
  version() { return cur?.track?.id === this.current()?.id && cur.played || this.current(); },
  time() { return cur.track ? cur.time() : 0; },
  duration() {
    const t = this.current(), d = cur.track ? cur.duration() : 0;
    return Number.isFinite(d) && d > 0 ? d : t?.duration ?? 0;
  },
};

// Check the next file early, so one that needs decoding is ready before it's its turn.
const probe = new Audio();
probe.preload = 'metadata';
const decodeEarly = t => fetch(localSrc(t), { method: 'HEAD' }).catch(() => {});
function prepareLocal(t) {
  if (needsDecode.has(t.id)) { decodeEarly(t); return; }
  probe.onerror = () => { needsDecode.add(t.id); decodeEarly(t); };
  probe.src = localSrc(t);
}

// ---- How a song sounds: loudness, silence at its ends --------------------------
const facts = new Map(); // id -> facts, or a promise while they are being worked out
function factsFor(t) {
  if (!facts.has(t.id)) facts.set(t.id, api.sound.facts(t.id).then(f => { facts.set(t.id, f); return f; }, () => { facts.delete(t.id); return null; }));
  return facts.get(t.id);
}
const known = t => { const f = facts.get(t?.id); return f instanceof Promise ? null : f ?? null; };
const TARGETS = { std: -16, calm: -20, night: -23 };
let onSpeaker = false; // sound comes out of the PC's own speakers
const loudnessTarget = () => (!state.settings.loudnessOnSpeaker && onSpeaker ? null : TARGETS[state.settings.loudness] ?? null);
/** This song's own share of the volume. Songs not measured yet are taken to be as loud as most are.
 *  Quiet songs may go up a little, into the room the engine keeps (see engineBoost), unless they'd clip. */
function levelFor(t, f) {
  const target = loudnessTarget();
  if (!t || target == null) return 1;
  let db = levelGain(f?.lufs ?? (t.kind === 'local' ? -11 : -14), target);
  if (db > 0) db = state.engineOk && f?.peak != null ? Math.min(db, Math.max(0, -f.peak)) : 0;
  return 10 ** ((db - (state.engineOk ? MAX_BOOST : 0)) / 20);
}
/** How loud the playing song reaches the engine, in LUFS. */
export const loudnessHeard = () => { const t = player.version(), f = known(t); return (f?.lufs ?? (t?.kind === 'local' ? -11 : -14)) + 20 * Math.log10(levelFor(t, f)); };
export const engineBoost = () => (loudnessTarget() == null ? 1 : 10 ** (MAX_BOOST / 20));
/** After a change to Kenyaringan lagu or to where the sound comes out. */
export function applyLoudness() { for (const d of [cur, other]) if (d?.track) d.setLevel(); applyVolume(); }

function setPlaying(v) {
  if (player.playing === v) return;
  player.playing = v;
  emit('playing', v);
}

// 101/150: the owner blocked embedding; 100: removed. Try other uploads of the
// same song, then skip.
let fallback = { track: null, ids: [] };
async function playAlternative(e) {
  const t = player.current();
  if (!t || player.isLocal()) return;
  await checkNet();
  if (player.current() !== t) return;
  if (offline()) { noInternet(t, Math.floor(player.time())); return; } // not the song's fault
  if (cur.played !== t) { // the video may not be shown here: the song itself goes on
    clips.set(t.id, null);
    toast(say('Video lagu ini tidak bisa diputar di sini. Lagunya tetap diputar.'));
    change();
    return;
  }
  if (fallback.track !== t) {
    fallback = { track: t, ids: [] };
    fallback.ids = await api.yt.alternatives(t).catch(() => []);
    if (player.current() !== t) return;
  }
  const id = fallback.ids.shift();
  fallback.id = id;
  if (id) { cur.yt.loadVideoById(id); return; }
  toast(say`"${t.title}" tidak bisa diputar di sini (kode ${e.data}). Lanjut ke lagu berikutnya.`);
  passOver();
}

let failures = 0; // songs in a row that could not be played
/** On to the next song after one that can't be played. A folder that is gone, repeated, would go round for ever. */
function passOver() {
  failures++;
  if (failures < 20 && !(player.repeat === 'all' && failures >= player.queue.length)) { next(); return; }
  failures = 0;
  cur.stop();
  setPlaying(false);
  toast(say('Lagu-lagu di antrean ini tidak bisa diputar. Musik dihentikan.'));
}

/** The upload that is heard for `t`: another one than its own when YouTube refused that. */
export const heardId = t => (fallback.id && fallback.track?.id === t.id ? fallback.id : player.current()?.id === t.id ? player.version().id : t.id);

// ---- A song and its video --------------------------------------------------------
// They are one entry here: likes, history and the queue only know the song. In video mode its video sounds in its place.
let wantClip = false;
const clips = new Map(); // song id -> its video, null when it has none, or a promise of that
/** The song's own video, or null. A video from the search is its own. */
export async function clipOf(t) {
  if (!t || t.kind === 'episode') return null;
  if (t.kind === 'video') return t;
  if (!clips.has(t.id)) {
    const looking = api.yt.video(t).then(v => (v ? slim(v) : null));
    clips.set(t.id, looking);
    looking.then(v => { if (clips.get(t.id) === looking) clips.set(t.id, v); }, () => clips.delete(t.id)); // asked again next time
  }
  return clips.get(t.id);
}
const clipFor = t => { const v = wantClip ? clips.get(t.id) : null; return v instanceof Promise ? null : v; };
/** Whether a deck holds this song, in the version that is wanted now. */
const holdsRight = (d, t) => d.track.id === t.id && d.played.id === (clipFor(t) ?? t).id && !!d.plain === !!plainFor(t, d.startAt);
/** Puts on the other version of the current song, at the same place. */
function change() {
  const t = player.current();
  if (!t || !cur.track || cur.track.id !== t.id) return;
  const next = clipFor(t) ?? t, at = cur.time(), playing = player.playing;
  if (next === cur.played && !(wantClip && cur.plain)) return;
  if (other?.track) other.stop(); // it may hold the next song in the version from before
  cur.load(t, next.duration ? Math.max(0, Math.min(at, next.duration - 10)) : at, { hold: !playing && !cur.going });
  emit('version', player.version());
}
/** Video mode opened or closed. A video that plays is not interrupted when it closes: the next song is a song again. */
export async function wantVideo(on) {
  wantClip = on;
  const t = player.current();
  if (!on || !t) return;
  await clipOf(t).catch(() => null);
  if (wantClip && player.current() === t) change();
}

// ---- Karaoke ------------------------------------------------------------------------
// karaoke.js knows which songs there are without their voice. Here they are only another version of the same song.
let voiceless = () => null;
/** `of(track, seconds)` gives the address of the song without its voice, or null when it can't be played from there on. */
export const useVoiceless = of => { voiceless = of; };
const plainFor = (t, at) => (wantClip ? null : voiceless(t, at));
export const inVideo = () => wantClip;
/** The sound of its video gives way to the song itself: only that can lose its voice. */
export const songItself = () => { if (!wantClip && cur?.played !== cur?.track) change(); };
/** The song after this one, if the queue goes on. */
export const upNext = () => player.queue[nextIndex()];

let sliding = false;
/** Goes over to the version of the current song that is wanted now, with or without its voice. True when it plays that one. */
export async function refit() {
  const t = player.current();
  if (!t || !cur.track || cur.track.id !== t.id || cur.played !== cur.track) return false;
  const at = cur.time();
  if (!!plainFor(t, at) === !!cur.plain) return true;
  if (sliding) return false;
  if (!player.playing && cur.going) return false; // just starting
  if (!player.playing) { cur.load(t, at, { hold: true }); emit('version', player.version()); return true; }
  if (cur.fade || other?.fade || other?.primed) return false; // busy with the next song: asked again
  sliding = true;
  try { return await slide(t); } finally { sliding = false; }
}
/** Without a break: the other version starts unheard on the spare deck, is brought in step, and takes over. */
async function slide(t) {
  const old = cur, nw = spare(), wait = ms => new Promise(r => setTimeout(r, ms));
  const heard = d => d.time() - (d.plain ? mixLag() : 0);
  const apart = async () => { const all = []; for (let i = 0; i < 9; i++) { all.push(heard(nw) - heard(old)); await wait(8); } return all.sort((a, b) => a - b)[4]; }; // these clocks tremble a little
  let lead = 0.15; // seconds it takes to start at a given place
  nw.load(t, old.time() + lead, { silent: true });
  const turn = nw.turn, still = () => cur === old && nw.turn === turn && player.current() === t && player.playing && !old.fade;
  const running = async () => { // until its clock moves
    for (let i = 0, was = nw.time(); i < 160 && still(); i++) { await wait(50); const now = nw.time(); if (now > was && now - was < 0.3) return true; was = now; }
    return false;
  };
  for (let tries = 0; ; tries++) {
    if (!await running()) break;
    let off = await apart();
    for (let i = 0, was; i < 12 && still(); i++) { was = off; await wait(200); off = await apart(); if (Math.abs(off - was) < 0.006) break; } // just after starting they are still wrong
    if (!still()) break;
    if (Math.abs(off) < (tries < 5 ? 0.012 : 0.25)) {
      nw.silent = false;
      swap(nw);
      nw.gain = 0;
      nw.fadeTo(1, 0.12); old.fadeTo(0, 0.12, () => old.stop());
      emit('version', player.version());
      return true;
    }
    if (tries === 7) break;
    lead = Math.min(2, Math.max(0, lead - off));
    if (nw.isLocal()) nw.audio.currentTime = old.time() + lead; else nw.yt.seekTo(old.time() + lead, true);
  }
  if (nw.turn === turn) nw.stop();
  return false;
}

// ---- Volume and speed ----------------------------------------------------------
// What you hear is your volume times whatever else turns it down for a while.
const turned = { sleep: 1, wake: 1, screen: 1 };
const master = () => state.volume * turned.sleep * turned.wake * turned.screen;
const ramps = {};
/** Glides one of those factors ('sleep' | 'wake' | 'screen') to a value between 0 and 1. */
export function turnDown(name, to, seconds = 0) {
  clearInterval(ramps[name]);
  const from = turned[name], t0 = performance.now();
  const step = () => {
    const k = seconds ? Math.min(1, (performance.now() - t0) / (seconds * 1000)) : 1;
    turned[name] = from + (to - from) * k;
    applyVolume();
    if (k === 1) clearInterval(ramps[name]);
  };
  if (seconds) ramps[name] = setInterval(step, 100);
  step();
}
export function applyVolume() {
  if (state.engineOk) api.engine.set({ volume: master(), boost: engineBoost() });
  cur.applyVolume();
  other?.applyVolume();
}
export function setVolume(v) {
  if (!Number.isFinite(v)) return;
  state.volume = Math.min(1, Math.max(0, v));
  save('volume');
  applyVolume();
  emit('volume', state.volume);
}

export const effectiveRate = () => rateOf(state.settings);
/** Whether the source can play like a record (pitch moving along). If YouTube ever refuses, the pitch engine does it. */
export let tapeWorks = true;
export function applyRate() { cur.applyRate(); other?.applyRate(); }

// ---- Loading --------------------------------------------------------------------
let listened = 0; // seconds of real listening for the current track
let lastTick = performance.now();

function logPlay() {
  const t = player.current();
  if (t && listened >= 15 && state.settings.keepHistory) {
    state.plays.push({ id: t.id, title: t.title, artist: t.artist, thumb: t.thumb, ts: Date.now(), sec: Math.round(listened) });
    if (state.plays.length > 20000) state.plays.splice(0, state.plays.length - 20000);
    save('plays', 1500); // together with the history and the queue: one write per song
    emit('plays');
  }
  listened = 0;
}

// Songs from Spotify and from extensions carry only title, artist and length: find the YouTube Music copy just before they play.
const spotifyMatches = new Map(); // 'sp:<id>' -> Promise<track | null>
/** Songs that say what they are, not where they play: saved from a Spotify account (up to 1.3.1), or found by an extension. */
export const unmatched = t => t?.kind === 'spotify';
export function findSpotifySong(t) {
  if (!spotifyMatches.has(t.id)) {
    const p = api.yt.match(t.title, t.artist, t.duration).then(hit => hit && {
      ...slim(hit), title: t.title, artist: t.artist, album: t.album || hit.album, thumb: t.thumb || hit.thumb, duration: hit.duration || t.duration,
    });
    p.catch(() => spotifyMatches.delete(t.id)); // try again next time
    spotifyMatches.set(t.id, p);
  }
  return spotifyMatches.get(t.id);
}
function startSpotify(t, resumeAt) {
  const i = player.index;
  emit('queue');
  findSpotifySong(t).then(hit => {
    if (player.queue[i] !== t) return; // the listener moved on meanwhile
    if (hit) { player.queue[i] = hit; start(resumeAt); return; }
    toast(say`"${t.title}" tidak ada di YouTube Music. Lanjut ke lagu berikutnya.`);
    player.queue.splice(i, 1);
    if (player.queue[i]) start(); else { player.index = Math.max(0, i - 1); setPlaying(false); emit('queue'); }
  }, err => toast(say`Gagal mencari "${t.title}": ${err.message}`));
}

/** Starts queue[index]. A song already waiting on the other deck starts at once. */
function start(resumeAt, { hold = false } = {}) {
  const t = player.current();
  if (!t) return;
  waiting = null;
  if (!onDisk(t) && !hold && offline()) { noInternet(t, resumeAt); return; }
  if (unmatched(t)) { startSpotify(t, resumeAt); return; }
  fallback = { track: null, ids: [] };
  const saved = state.positions[t.id];
  const at = resumeAt ?? (saved && saved > 30 && (!t.duration || saved < t.duration - 30) ? saved : 0);
  const ready = other?.primed && holdsRight(other, t) && resumeAt == null && !saved && !hold;
  const old = cur;
  if (ready || (state.settings.between === 'blend' && player.playing && !hold)) {
    const nw = spare();
    if (!ready) nw.load(t, at);
    swap(nw);
    if (ready) nw.play();
    old.fadeTo(0, state.settings.between === 'blend' ? 0.3 : 0.05, () => old.stop());
  } else {
    if (other?.track) other.stop();
    cur.load(t, at, { hold });
  }
  if (!hold) remember(t);
  announce(t, { restored: hold });
}
/** Puts a song at the head of the history, unless the listener wants none kept. */
function remember(t) {
  if (!state.settings.keepHistory) return;
  state.history = [slim(t), ...state.history.filter(h => h.id !== t.id)].slice(0, 200);
  save('history', 1500);
}
function swap(nw) {
  other = cur;
  cur = nw;
  cur.primed = false;
  cur.gain = 1;
  cur.applyVolume();
  cur.applyRate();
  showDeck();
}
function announce(t, how = {}) {
  radioTried = null;
  emit('track', t, how);
  emit('queue');
  const upcoming = player.queue[nextIndex()];
  if (unmatched(upcoming)) findSpotifySong(upcoming).catch(() => {}); // ready before it's needed
  else if (wantClip) clipOf(upcoming).catch(() => {});
  if (wantClip) wantVideo(true);
  if (onDisk(upcoming)) prepareLocal(upcoming);
  if (upcoming && !unmatched(upcoming) && loudnessTarget() != null) factsFor(upcoming);
  if (state.settings.between === 'tight' && player.isLocal()) factsFor(t);
}

// ---- Between songs (Di antara lagu) -----------------------------------------------
/** Where the queue goes by itself after this song, or -1. */
const nextIndex = () => (player.repeat === 'one' ? -1 : player.index + 1 < player.queue.length ? player.index + 1 : player.repeat === 'all' && player.queue.length > 1 ? 0 : -1);
let quietNow = false; // the engine hears that the song has gone silent
api.engine.onQuiet(q => { quietNow = q; });
let listening = false;
const listenForQuiet = on => { if (on !== listening) { listening = on; quietNow = false; api.engine.set({ listen: on }); } };

setInterval(() => {
  const mode = state.settings.between, t = player.current();
  if (mode === 'gap' || !player.playing || player.stopAtEnd || !t || t.kind === 'episode' || cur.track?.id !== t.id) { listenForQuiet(false); return; }
  const rate = effectiveRate(), now = cur.time(), full = cur.duration();
  if (!(full > 0)) return;
  const left = (full - now) / rate; // seconds of real time
  const blend = mode === 'blend' ? Math.min(state.settings.blendSec, full / 3 / rate) : 0;
  if (left > blend + PRIME_AHEAD + 8) { listenForQuiet(false); return; }
  if (nextIndex() < 0) { if (canRadio(t) && player.repeat !== 'one') moreSongs(t).catch(() => {}); return; }
  const n = nextIndex(), up = player.queue[n];
  if (unmatched(up)) { findSpotifySong(up).then(hit => { if (hit && player.queue[n] === up) player.queue[n] = hit; }, () => {}); return; }
  if (up.kind === 'episode' || left > blend + PRIME_AHEAD) return;
  if (!(other?.primed && holdsRight(other, up))) prime(up);
  if (!other.primed) return;
  if (mode === 'blend') { if (blend >= 1 && left <= blend) meet(n, blend); return; }
  const f = cur.isLocal() ? known(t) : null;
  listenForQuiet(!f && left < 10);
  if ((f?.tail && now >= f.tail - 0.05) || (!f && quietNow) || left < 0.12) meet(n, 0);
}, 100);

/** Loads the next song on the spare deck, silent and paused at its first sound. */
function prime(t) {
  const d = spare(), f = known(t);
  if (d.fade) return; // still fading out the song before this one
  const saved = state.positions[t.id];
  d.primed = true;
  d.load(t, saved > 30 ? saved : state.settings.between === 'tight' ? f?.head ?? 0 : 0, { hold: onDisk(t) });
  d.primed = true;
}
/** Goes on to queue[n] on the spare deck while this song still sounds for `seconds`. */
function meet(n, seconds) {
  const old = cur, nw = other;
  logPlay();
  player.index = n;
  fallback = { track: null, ids: [] };
  swap(nw);
  if (seconds) { nw.gain = 0; nw.fadeTo(1, seconds); old.fadeTo(0, seconds, () => old.stop()); } else old.fadeTo(0, 0.03, () => old.stop());
  nw.play();
  const t = player.current();
  remember(t);
  announce(t);
}
/** Ends a crossing early: only the current song is left. */
function settle() {
  if (other?.fade) other.stop();
  if (cur.fade) { cur.cancelFade(); cur.gain = 1; cur.applyVolume(); }
}

export function playList(tracks, index = 0, source = '') {
  if (!tracks?.length) return;
  logPlay();
  player.queue = tracks.map(slim);
  failures = 0;
  player.index = Math.max(0, Math.min(index, tracks.length - 1));
  player.source = source;
  if (player.shuffle) shuffleRest();
  start();
}
export const playTrack = (t, source) => playList([t], 0, source);

/** "Lagu yang sudah menunggu: Pindahkan" takes songs out of the queue before they are put back in elsewhere. */
function makeRoom(list) {
  if (state.settings.waiting === 'move') Object.assign(player, withoutWaiting(player.queue, player.index, list));
}
export function playNext(t) {
  if (!player.current()) { playTrack(t); return; }
  makeRoom([t]);
  player.queue.splice(player.index + 1, 0, slim(t));
  emit('queue');
  toast(say`"${t.title}" diputar berikutnya.`);
}
export function addToQueue(tracks) {
  const list = [tracks].flat();
  if (!player.current()) { playList(list, 0); return; }
  makeRoom(list);
  player.queue.push(...list.map(slim));
  emit('queue');
  toast(list.length === 1 ? say`"${list[0].title}" ditambahkan ke antrean.` : say`${list.length} lagu ditambahkan ke antrean.`);
}
export function jump(i) { if (!player.queue[i]) return; logPlay(); player.index = i; start(); }
export function removeAt(i) {
  if (i === player.index || !player.queue[i]) return;
  player.queue.splice(i, 1);
  if (i < player.index) player.index--;
  emit('queue');
}
export function move(from, to) {
  if (!player.queue[from] || !player.queue[to]) return;
  const [t] = player.queue.splice(from, 1);
  player.queue.splice(to, 0, t);
  if (player.index === from) player.index = to;
  else if (from < player.index && to >= player.index) player.index--;
  else if (from > player.index && to <= player.index) player.index++;
  emit('queue');
}

// "Saat antrean habis: Lanjut lagu sejenis"
const canRadio = t => state.settings.autoRadio && t.kind !== 'local' && t.kind !== 'episode';
let radioTried = null; // promise of the songs being added after this one
function moreSongs(t) {
  return (radioTried ??= api.yt.radio(t.id).then(list => {
    const have = new Set(player.queue.map(q => q.id)), more = list.filter(m => !have.has(m.id));
    if (player.current() !== t) return false;
    player.queue.push(...more.map(slim));
    emit('queue');
    return more.length > 0;
  }).catch(e => { radioTried = null; throw e; }));
}
let waitingRadio = false;
export async function next(auto = false) {
  if (auto && player.repeat === 'one') { logPlay(); start(0); return; }
  const t = player.current();
  if (player.index + 1 < player.queue.length) { logPlay(); player.index++; start(); return; }
  if (player.repeat === 'all' && player.queue.length) { logPlay(); player.index = 0; start(); return; }
  if (auto) logPlay();
  if (!t || waitingRadio || t.kind === 'local' || t.kind === 'episode' || (auto && !state.settings.autoRadio)) { if (auto) setPlaying(false); return; }
  waitingRadio = true;
  try {
    if (await moreSongs(t) && player.current() === t) { logPlay(); player.index++; start(); }
  } catch (err) {
    toast(say('Tidak bisa memuat lagu berikutnya: ') + err.message);
  } finally {
    waitingRadio = false;
  }
}
function ended() {
  setPlaying(false);
  if (player.stopAtEnd) { logPlay(); player.stopAtEnd(); return; }
  next(true);
}

export function prev() {
  if (player.time() > 3 || player.index <= 0) { seek(0); return; }
  logPlay();
  player.index--;
  start(0);
}
export function play() { if (!player.current()) return; if (cur.track) cur.play(); else start(state.playAt); }
export function pause() { settle(); cur.pause(); rememberPlace(); }
export function toggle() { if (!player.current()) return; player.playing ? pause() : play(); }
export function seek(s) {
  if (!cur.track) return;
  s = Math.max(0, Number(s) || 0);
  if (s === Infinity) return;
  settle();
  cur.seek(s);
  emit('seek', s);
}

export async function startRadio(t) {
  try {
    const more = await api.yt.radio(t.id);
    playList([t, ...more], 0, say`Radio ${t.title}`);
    toast(say`Radio dari "${t.title}" dimulai.`);
  } catch (e) { toast(say('Radio gagal dimuat: ') + e.message); }
}

/** The list in random order, the way "Urutan acak" says. */
export function shuffled(list, before = null) {
  if (state.settings.shuffleKind === 'smart' && list.length >= 3) {
    const last = new Map(state.plays.map(p => [p.id, p.ts]));
    const genre = new Map(state.localTracks.filter(t => t.genre?.length).map(t => [t.id, String(t.genre[0]).toLowerCase()]));
    return smartOrder(list, { before, last, genre });
  }
  const a = [...list];
  for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
  return a;
}
const shuffleRest = () => player.queue.push(...shuffled(player.queue.splice(player.index + 1), player.current()));
export function toggleShuffle() {
  player.shuffle = !player.shuffle;
  if (player.shuffle) shuffleRest();
  emit('queue');
  emit('modes');
}
export function cycleRepeat() {
  player.repeat = { off: 'all', all: 'one', one: 'off' }[player.repeat];
  emit('modes');
}

// ---- Tick: listening time, podcast resume points ----------------------------------
let posSaveAt = 0;
setInterval(() => {
  const now = performance.now();
  const dt = (now - lastTick) / 1000;
  lastTick = now;
  const t = player.current();
  if (!t || !player.playing) return;
  listened += Math.min(dt, 5); // more than that and the PC was asleep
  if ((t.kind === 'episode' || (t.duration ?? 0) > 1200) && now - posSaveAt > 10000) {
    posSaveAt = now;
    state.positions[t.id] = Math.floor(player.time());
    save('positions', 2000);
  }
  if (now - placeAt > 60000) rememberPlace();
}, 500);

// ---- The queue, kept for next time (Saat aplikasi dibuka: Lanjutkan antrean) ----------
let placeAt = 0;
function rememberPlace() {
  placeAt = performance.now();
  state.playAt = player.current() ? Math.floor(player.time()) : 0;
  save('playAt', 1000);
}
let sessionTimer;
function rememberQueue() {
  clearTimeout(sessionTimer);
  sessionTimer = setTimeout(writeQueue, 1500);
}
function writeQueue() {
  clearTimeout(sessionTimer);
  if (!player.current()) return;
  const from = Math.max(0, player.index - 200); // a long list keeps the part around the current song
  state.session = { queue: player.queue.slice(from, from + 1500), index: player.index - from, shuffle: player.shuffle, repeat: player.repeat, source: player.source };
  save('session', 0);
}
on('queue', rememberQueue);
on('modes', rememberQueue);
on('track', (t, { restored } = {}) => { if (!restored) { state.playAt = 0; save('playAt', 1500); placeAt = performance.now(); } });
/** Puts back the queue from last time, paused where it was. */
export function restoreQueue({ playing = false, always = false } = {}) {
  const s = state.session, queue = Array.isArray(s?.queue) ? s.queue.filter(t => t?.id && t.title) : [];
  if ((state.settings.onOpen !== 'resume' && !always) || !queue[s?.index] || queue.length !== s.queue.length) return;
  Object.assign(player, { queue, index: s.index, shuffle: !!s.shuffle, repeat: ['all', 'one'].includes(s.repeat) ? s.repeat : 'off', source: relabel(String(s.source ?? '')) });
  if (!unmatched(player.current())) start(state.playAt || 0, { hold: !playing });
  emit('modes');
}
/** Before the app closes: keep the listening time and the place in the queue. */
export function beforeClose() {
  logPlay();
  rememberPlace();
  writeQueue();
}

// ---- Where the sound comes out ---------------------------------------------------------
let outputs = []; // audio output devices, as Windows names them
let sink = '';    // the one in use; '' follows Windows
export const isUsb = d => /\([0-9a-f]{4}:[0-9a-f]{4}\)/i.test(d.label);
export const isBluetooth = d => /bluetooth/i.test(d.label);
export const isHeadset = d => isBluetooth(d) || /head|ear|buds|airpods|hands-?free/i.test(d.label);
/** The id of the device RythMe sends its sound to; '' is the one Windows uses. */
export const outputSink = () => sink;
/** The device in use. Windows lists its default one twice: once by name, once as "Default - <name>". */
export function outputNow() {
  const chosen = outputs.find(d => d.deviceId === sink);
  if (sink && chosen) return chosen;
  const def = outputs.find(d => d.deviceId === 'default');
  return outputs.find(d => !['default', 'communications'].includes(d.deviceId) && def?.label.endsWith(d.label)) ?? def;
}
export const outputName = (d = outputNow()) => (d?.label ?? '').replace(/^(Default|Communications) - /, '').replace(/ \([0-9a-f]{4}:[0-9a-f]{4}\)| \(Bluetooth\)/gi, '');

const realOutputs = () => outputs.filter(d => !['default', 'communications'].includes(d.deviceId));
export const usbDac = () => realOutputs().find(isUsb);
/** The user picks a device by hand ('' follows Windows). That also counts while a USB DAC is preferred, until the DAC is connected anew. */
export function chooseOutput(id) {
  const dac = usbDac()?.deviceId ?? '';
  setSetting('outputSinkId', id);
  setSetting('passedDac', id === dac ? '' : dac);
  return applyOutput();
}
/** Sends the sound to the chosen device, or to a connected USB DAC when that is preferred. The engine (when
 *  on) replays the whole mix, so its sink moves all audio; otherwise only files can be moved. */
export async function applyOutput() {
  const before = outputs;
  try { outputs = (await navigator.mediaDevices.enumerateDevices()).filter(d => d.kind === 'audiooutput'); } catch { /* none readable */ }
  const real = realOutputs(), { usbDac: prefer, passedDac, outputSinkId: chosen } = state.settings;
  if (passedDac && outputs.length && !real.some(d => d.deviceId === passedDac)) setSetting('passedDac', '');
  const dac = prefer && real.find(d => isUsb(d) && d.deviceId !== passedDac);
  sink = dac ? dac.deviceId : real.some(d => d.deviceId === chosen) ? chosen : '';
  if (state.engineOk) api.engine.set({ sinkId: sink, gone: before.some(d => !outputs.some(o => o.deviceId === d.deviceId)) }); // one was unplugged: start afresh
  else { for (const d of [cur, other]) d?.own.setSinkId?.(sink).catch(() => {}); mixSink(sink); }
  const wasOn = onSpeaker;
  onSpeaker = /speaker|pengeras/i.test(outputNow()?.label ?? '') && !isBluetooth(outputNow());
  if (wasOn !== onSpeaker) applyLoudness();
  emit('output');
  return outputs;
}
let lastOutputs = null;
navigator.mediaDevices.addEventListener('devicechange', async () => {
  const was = outputNow(), before = lastOutputs ?? outputs, now = lastOutputs = await applyOutput();
  if (was && (isHeadset(was) || isUsb(was)) && now.length && !now.some(d => d.deviceId === was.deviceId)) emit('outputGone', was);
  const added = now.filter(d => !['default', 'communications'].includes(d.deviceId) && !before.some(b => b.deviceId === d.deviceId));
  if (added.length) emit('outputAdded', added);
});

// Keep YouTube volume/speed right when the engine comes or goes.
api.engine.onStatus(ok => { state.engineOk = ok; applyLoudness(); applyOutput(); emit('engine', ok); });
applyOutput();
