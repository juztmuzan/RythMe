// A menu or popover that grows out of its button as a drop of glass, and runs back into it. Its glass is a layer of its own (.grow-body with
// the frost and the tint, .grow-rim with the light and the shadow), because clipping the panel itself would leave the glass empty.
import { glassPanel } from './liquid.js';
import { GLIDE, flows, moves } from './motion.js';
import { Spring, response, wake } from './spring.js';

const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v)), mix = (a, b, t) => a + (b - a) * t;
const LATER = 84;  // ms before the content comes: the drop goes first
const ROUND = 19;  // px the corners are rounder on the way than on arrival
const FOG = 8;     // px the content is blurred while it comes and goes
const CORNER = 1.8; // --corner in glass.css; 1 is a plain round corner

/** `panel` stands where it ends up and holds `content`; `button` is where it comes from. close(done) runs it back and then calls done. */
export function unfold(panel, content, button) {
  const layer = cls => { const n = document.createElement('i'); n.className = cls; return n; };
  const body = layer('grow-body'), rim = layer('grow-rim');
  panel.prepend(body, rim);
  glassPanel(panel);
  const radius = parseFloat(getComputedStyle(panel).borderTopLeftRadius) || 0;
  const edges = Array.from({ length: 4 }, () => new Spring(0, 1, 300)), seen = new Spring(0, 1, 300), fog = new Spring(1, 1, 300); // left, top, right, bottom
  let open = true, timer = 0, done = null, last = null;

  /** The button, seen from the panel's corner. A button that is gone keeps its last place. */
  const start = () => {
    const b = button.getBoundingClientRect();
    if (b.width) last = [b.left, b.top, b.right, b.bottom];
    const [l, t, r, m] = last ?? [0, 0, 0, 0], x = panel.offsetLeft, y = panel.offsetTop;
    return [l - x, t - y, r - x, m - y];
  };
  const rest = () => { for (const n of [body, rim, content]) n.style.cssText = ''; };

  const frame = dt => {
    for (const s of [...edges, seen, fog]) s.step(dt);
    const W = panel.offsetWidth, H = panel.offsetHeight, from = start(), goal = open ? [0, 0, W, H] : from;
    edges.forEach((s, i) => { s.to = goal[i]; });
    if (open && edges.every(s => Math.abs(s.x - s.to) < .4 && Math.abs(s.v) < 4) && seen.x > .995 && fog.x < .01) { rest(); return false; }
    const [l, t, r, b] = edges.map(s => s.x), w = Math.max(8, r - l), h = Math.max(8, b - t), w0 = from[2] - from[0], h0 = from[3] - from[1];
    const k = clamp((w - w0 + h - h0) / Math.max(1, W - w0 + H - h0)), shown = clamp(k * 6);
    const rad = Math.min(mix(h0 / 2, radius, k) + Math.sin(Math.PI * Math.sqrt(k)) * ROUND, w / 2, h / 2), corner = `superellipse(${mix(1, CORNER, k).toFixed(2)})`;
    // The frost is drawn for the full size and shrunk; its corners are stretched the other way, so they stay round.
    body.style.cssText = `transform-origin:0 0;transform:translate(${l.toFixed(2)}px,${t.toFixed(2)}px) scale(${(w / W).toFixed(4)},${(h / H).toFixed(4)});border-radius:${(rad * W / w).toFixed(1)}px/${(rad * H / h).toFixed(1)}px;corner-shape:${corner};opacity:${shown.toFixed(3)}`;
    rim.style.cssText = `inset:auto;left:${l.toFixed(2)}px;top:${t.toFixed(2)}px;width:${w.toFixed(2)}px;height:${h.toFixed(2)}px;border-radius:${rad.toFixed(1)}px;corner-shape:${corner};opacity:${shown.toFixed(3)}`;
    const small = mix(.8, 1, k);
    content.style.cssText = `opacity:${clamp(seen.x).toFixed(3)};clip-path:inset(${t.toFixed(1)}px ${(W - r).toFixed(1)}px ${(H - b).toFixed(1)}px ${l.toFixed(1)}px round ${rad.toFixed(1)}px);`
      + `transform:translate(${((l + r - W) * .3).toFixed(1)}px,${((t + b - H) * .3).toFixed(1)}px) scale(${small.toFixed(3)});${fog.x > .01 ? `filter:blur(${(fog.x * FOG).toFixed(1)}px)` : ''}`;
    if (!open && k < .02 && edges.every(s => Math.abs(s.v) < 60)) { done(); return false; }
    return true;
  };

  /** Without the drop it only fades, a little out of the way of its button. */
  const fade = (from, to, ms) => {
    const how = { duration: ms, easing: GLIDE, fill: to ? 'none' : 'forwards' };
    content.animate([{ transform: from ? 'none' : 'translateY(-6px)' }, { transform: to ? 'none' : 'translateY(-4px)' }], how);
    return Promise.all([body, rim, content].map(n => n.animate([{ opacity: from }, { opacity: to }], how).finished));
  };

  if (flows()) {
    edges.forEach((s, i) => { s.set(start()[i]); s.tune(...response(.82, .35)); });
    timer = setTimeout(() => { seen.go(1, ...response(1, .21)); fog.go(0, ...response(1, .42)); }, LATER);
    frame(0);
    wake(frame);
  } else if (moves()) fade(0, 1, 200);
  return {
    close(then) {
      clearTimeout(timer);
      if (!moves()) { then(); return; }
      if (!flows()) { fade(1, 0, 130).then(then, then); return; }
      if (open) for (const [i, s] of edges.entries()) if (!body.style.transform) s.set([0, 0, panel.offsetWidth, panel.offsetHeight][i]); // it may have grown since it came to rest
      if (!body.style.transform) { seen.set(1); fog.set(0); }
      open = false; done = then;
      for (const s of edges) s.tune(...response(1, .28));
      seen.go(0, ...response(1, .14)); fog.go(1, ...response(1, .21));
      wake(frame);
    },
  };
}
