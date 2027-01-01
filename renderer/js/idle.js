// "Layar santai": music plays and nobody touches the PC for a while, so the full-screen view opens by itself. The first touch closes it again.
import { state } from './state.js';
import { player } from './player.js';
import { bigOpen, openBig, closeBig } from './big.js';

const MOVED = 12; // px on the screen: a table that shakes is not a hand
let last = performance.now(), mine = false, at = null; // `mine`: this opened the view, not the user

const busy = () => !player.playing || !document.hasFocus() || bigOpen() || document.querySelector('.overlay') || document.body.matches('.video-mode, .video-full, .away');

/** A wheel that may be stopped makes every scroll wait until the page has time. So it can only be stopped while this view is open. */
function own(on) {
  mine = on;
  removeEventListener('wheel', touched, true);
  addEventListener('wheel', touched, { capture: true, passive: !on });
}

function touched(e) {
  if (e.type === 'pointermove') { // opening the view also sends moves, without the mouse having gone anywhere
    if (at && Math.hypot(e.screenX - at.x, e.screenY - at.y) < MOVED) return;
    at = { x: e.screenX, y: e.screenY };
  }
  last = performance.now();
  if (!mine) return;
  own(false);
  if (!bigOpen()) return;
  if (e.type !== 'pointermove') { e.preventDefault(); e.stopImmediatePropagation(); } // it only wakes the app, it presses nothing
  closeBig();
}

export function startIdle() {
  own(false);
  for (const type of ['pointermove', 'pointerdown', 'keydown']) addEventListener(type, touched, true);
  setInterval(async () => {
    const { idleScreen } = state.settings;
    if (!idleScreen || performance.now() - last < idleScreen * 60e3 || busy()) return;
    own(true);
    await openBig();
    if (!bigOpen()) { own(false); last = performance.now(); }
  }, 3000);
}
