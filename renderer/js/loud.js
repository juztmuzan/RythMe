// How loud the music is right now, thirty times a second (ears() in hear.mjs), for whoever shows it. The engine only measures while somebody asks
// and the window can be seen.
import { on } from './state.js';

const users = new Set();
let away = false, asked = false;
const ask = () => { const want = users.size > 0 && !away; if (want !== asked) window.api.engine.set({ hear: asked = want }); };
on('away', v => { away = v; ask(); });
window.api.engine.onLevel(v => users.forEach(fn => fn(v)));
/** hearing(fn) -> stop(). fn([bass, voices, high tones, loudness, ...]) */
export function hearing(fn) {
  users.add(fn);
  ask();
  return () => { users.delete(fn); ask(); };
}
