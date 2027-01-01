// The two faces of the full-screen view: ambient mode (calm) and stage mode (lively). One button opens the one used last; each has a
// small button to the other. Both let the covers of the queue be turned over with the mouse wheel.
import { state, setSetting } from './state.js';
import { jump, player } from './player.js';
import { iconBtn } from './ui.js';
import { say } from './i18n.js';

const FACES = { ambient: () => import('./ambient.js').then(m => m.ambient), stage: () => import('./stage-mode.js').then(m => m.stageMode) };
const face = k => (FACES[k] ? k : 'ambient');
export const bigOpen = () => (document.querySelector('#ambient') ? 'ambient' : document.querySelector('#stage') ? 'stage' : null);

/** Opens a face, or goes over to it from the other without leaving the full screen. */
export async function openBig(to = state.settings.bigMode) {
  const from = bigOpen(), next = face(to);
  if (from === next) return;
  const [show, hide] = await Promise.all([FACES[next](), from && FACES[from]()]);
  if (bigOpen() !== from) return; // pressed twice
  hide?.(false, true);
  if (show(true) !== false) setSetting('bigMode', next);
}
/** Back to the window. */
export const closeBig = async () => { const now = bigOpen(); if (now) (await FACES[now]())(false); };
/** For the key P: the stage, or away from it. */
export const toggleStage = async () => (bigOpen() === 'stage' ? (await FACES.stage())(false) : openBig('stage'));
export const otherFace = now => (now === 'stage' ? iconBtn('ambient', say('Ganti ke mode ambient'), () => openBig('ambient')) : iconBtn('stage', say('Ganti ke mode panggung'), () => openBig('stage')));

const STAY = 5000; // how long a cover that was turned to stays before the playing one is back
/** Turning over the covers of the queue with the wheel, while the song goes on. `draw(way)` shows the cover at `index`. */
export function browse(draw) {
  let to = null, back = 0, sum = 0, last = 0;
  const show = (i, silent) => {
    const from = to ?? player.index;
    clearTimeout(back);
    to = i === null || i === player.index || !player.queue[i] ? null : i;
    if (to !== null) back = setTimeout(show, STAY, null);
    if (!silent && (to ?? player.index) !== from) draw(Math.sign((to ?? player.index) - from));
  };
  return {
    get index() { return to ?? player.index; },
    /** The song turned to, or null while the playing one is in front. */
    get track() { return to === null ? null : player.queue[to]; },
    wheel(e) {
      e.preventDefault();
      const by = (e.deltaY || e.deltaX) * (e.deltaMode ? 33 : 1), now = performance.now();
      if (now - last > 250 || by * sum < 0) sum = 0;
      last = now; sum += by;
      if (Math.abs(sum) < 60) return; // a notch of the wheel is one cover; a touchpad sends many small steps
      show(Math.min(player.queue.length - 1, Math.max(0, (to ?? player.index) + Math.sign(sum))));
      sum = 0;
    },
    /** Plays the song turned to. False when there is none. */
    play() { const i = to; if (i === null) return false; show(null, true); jump(i); return true; },
    reset() { show(null, true); },
    stop() { clearTimeout(back); },
  };
}
