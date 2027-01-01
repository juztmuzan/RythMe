// Karaoke files hold four channels: music left and right, voice left and right. Here they become two again, with as much of the voice as
// is wanted. Made when the first such file plays; asleep while none does.
import { LEVEL } from './kara-dsp.mjs';

let ctx = null, level = 0, sink = '', rest = 0;
const voices = []; // the gain of the voice, for each element
const playing = new Set();

/** An <audio> element whose four channels come out as two. */
export function fourChannels() {
  if (!ctx) {
    ctx = new AudioContext();
    if (sink) ctx.setSinkId(sink).catch(() => {});
  }
  const audio = new Audio(), split = ctx.createChannelSplitter(4), out = ctx.createChannelMerger(2), up = ctx.createGain();
  audio.preload = 'auto';
  ctx.createMediaElementSource(audio).connect(split);
  for (const side of [0, 1]) {
    const voice = ctx.createGain();
    voice.gain.value = level;
    voices.push(voice);
    split.connect(out, side, side);
    split.connect(voice, 2 + side).connect(out, 0, side);
  }
  up.gain.value = 1 / LEVEL;
  out.connect(up).connect(ctx.destination);
  const now = on => () => {
    if (on) playing.add(audio); else playing.delete(audio);
    clearTimeout(rest);
    if (playing.size) ctx.resume(); else rest = setTimeout(() => ctx.suspend(), 5000);
  };
  audio.addEventListener('play', now(true));
  for (const ev of ['pause', 'ended', 'emptied', 'error']) audio.addEventListener(ev, now(false));
  return audio;
}
/** Seconds between the clock of such an element and what is heard: unlike with a plain one, the clock doesn't count the way out. */
export const mixLag = () => (ctx ? ctx.baseLatency + ctx.outputLatency : 0);
/** How much of the voice is heard, 0 to 1. At 1 it is the song as it was. */
export function setVoice(v) {
  level = v;
  for (const g of voices) g.gain.setTargetAtTime(v, ctx.currentTime, .03);
}
/** The device to play on, when the sound engine isn't there to do it. */
export function mixSink(id) { sink = id; ctx?.setSinkId(id).catch(() => {}); }
