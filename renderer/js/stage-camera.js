// The stage is seen through a camera that glides after the pointer: what stands near passes further than what stands at the back. It never
// tilts. When the pointer has rested for a moment the camera goes home, slower than it came.
import { moves } from './motion.js';

export const REACH = [.0245, .0123]; // how far it goes to the side and up or down, in heights of the window
const CHASE = 3.4, HOME = 1.9;       // how fast it goes there and back, per second
const REST = 1300;                   // the pointer lies still for this long (ms) before the camera goes home

/** `layers()`: [[node, share]], share 1 on the stage itself and less behind it. `moved(x, y)`: where the camera is, each from -1 to 1. */
export function stageCamera(layers, moved) {
  const at = [0, 0], goal = [0, 0];
  let raf = 0, last = 0, rest = 0, speed = CHASE;
  const place = () => {
    const x = -at[0] * REACH[0] * innerHeight, y = -at[1] * REACH[1] * innerHeight;
    for (const [node, share] of layers()) node.style.translate = x || y ? `${(x * share).toFixed(2)}px ${(y * share).toFixed(2)}px` : '';
    moved(at[0], at[1]);
  };
  const step = now => {
    const k = 1 - Math.exp(-Math.min(.1, (now - last) / 1000) * speed);
    last = now; raf = 0;
    for (const i of [0, 1]) at[i] = Math.abs(goal[i] - at[i]) < .003 ? goal[i] : at[i] + (goal[i] - at[i]) * k;
    place();
    if (at[0] !== goal[0] || at[1] !== goal[1]) raf = requestAnimationFrame(step);
  };
  const go = (x, y, v) => {
    [goal[0], goal[1]] = [x, y]; speed = v;
    if (!raf) { last = performance.now(); raf = requestAnimationFrame(step); }
  };
  const home = () => go(0, 0, HOME);
  return {
    /** Where the pointer is on the window. */
    point(e) {
      if (!moves()) return;
      clearTimeout(rest); rest = setTimeout(home, REST);
      go(e.clientX / innerWidth * 2 - 1, e.clientY / innerHeight * 2 - 1, CHASE);
    },
    /** Other layers may be on the stage now. */
    place,
    still() { clearTimeout(rest); cancelAnimationFrame(raf); raf = 0; at.fill(0); goal.fill(0); place(); },
    stop() { clearTimeout(rest); cancelAnimationFrame(raf); },
  };
}
