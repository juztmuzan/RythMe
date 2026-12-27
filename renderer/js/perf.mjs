// Performance: which effects are on. A mode picks them, or the listener does (Custom). Pure logic; perf-page.js applies it.

/** The effects, in the order the page lists them. */
export const EFFECTS = ['frost', 'lens', 'liquid', 'moving', 'motion', 'lyricBlur', 'highRefresh', 'pictures', 'video'];
export const LEVELS = ['auto', 'saver', 'balanced', 'max', 'custom'];

const all = on => Object.fromEntries(EFFECTS.map(k => [k, on]));
// Balanced leaves out what costs something all the time (measured: LOAD) and keeps the glass itself, which only works while it is touched.
const PRESETS = { saver: all(false), balanced: { ...all(true), lens: false, moving: false, highRefresh: false }, max: all(true) };
/** What an effect costs while it is on: 1 little, 2 some, 3 much of the graphics card or processor, 'ram' memory only. The video quality counts
 *  only while a video is made. */
export const LOAD = { frost: 2, lens: 2, liquid: 1, moving: 3, motion: 1, lyricBlur: 1, highRefresh: 3, pictures: 'ram' };

/** What is on right now. Everything that draws asks this. */
export const fx = all(true);

/** The mode that suits a PC. specs: { ram (MB), cores (threads), hz, software (no graphics card helps) }; tested: what the smoothness test
 *  found, which knows better than the numbers. */
export function autoLevel({ ram, cores, software }, lowBattery = false, tested = null) {
  if (lowBattery || software || ram < 5500 || cores < 4) return 'saver';
  if (tested in PRESETS) return tested;
  return ram >= 11000 && cores >= 8 ? 'max' : 'balanced';
}

/** Why an effect can't work here: 'glass' the flat style is chosen, 'frost' or 'motion' that effect is off, 'hz' the screen has no
 *  more to give. */
export function barred(k, e, { hz, glass = true }) {
  if (!glass && ['frost', 'lens', 'liquid'].includes(k)) return 'glass';
  if (k === 'lens' && !e.frost) return 'frost';
  if ((k === 'liquid' || k === 'moving') && !e.motion) return 'motion';
  return k === 'highRefresh' && hz <= 61 ? 'hz' : null;
}

/** { level: the mode in use (auto already decided), wanted: what the mode asks for, effects: what of it works here } */
export function decide({ level, custom, specs, glass = true, lowBattery = false, tested = null }) {
  const used = level === 'auto' || !LEVELS.includes(level) ? autoLevel(specs, lowBattery, tested) : level;
  const wanted = used === 'custom' ? { ...all(true), ...custom } : PRESETS[used];
  return { level: used, wanted, effects: Object.fromEntries(EFFECTS.map(k => [k, wanted[k] && !barred(k, wanted, { hz: specs.hz, glass })])) };
}

/** The result of the smoothness test, from the time each frame took (ms) with every effect on. */
export function judge(frames, hz) {
  const total = frames.reduce((a, b) => a + b, 0);
  if (!total) return { fps: 0, slow: 0, pick: 'saver' };
  const fps = frames.length * 1000 / total, slow = frames.filter(f => f > 1500 / hz).length / frames.length;
  return { fps: Math.round(fps), slow, pick: fps >= hz * .85 && slow <= .1 ? 'max' : fps >= 40 ? 'balanced' : 'saver' };
}
