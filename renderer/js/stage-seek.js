// The seek bar of the stage: the song as a row of fine bars that hang on a string between its two ends. The string really swings: the bass plucks
// it where the song is, the pointer pulls it and lets it go. The height of the bars is the song: first told from the lyrics (low where nobody
// sings, high in the chorus), then the loudness that was really heard, which stays while the app is open. Around the head they dance with what is
// heard now, the bass in the middle. The slider itself lies over it, unseen, so keys and screen readers work.
import { state } from './state.js';
import { seek } from './player.js';
import { lyr, reffs, sungEnd } from './lyrics.js';
import { moves } from './motion.js';
import { fx } from './perf.mjs';
import { el, fmt } from './ui.js';
import { say } from './i18n.js';

const BINS = 260, NODES = 84, STEP = 1 / 240;     // pieces of the song; points of the string; one step of its movement in seconds
const PULL = 26000, BACK = 55, DAMP = 2.7;        // how tight the string is, how strongly it goes home, how soon it rests
const GAP = 6.4, BAR = 2.6;                       // from one bar to the next, and how wide each is
const ABOVE = 44, BELOW = 46;                     // room around the string, for its swing
const KEEP = 60, heard = new Map();               // song -> its loudness, piece by piece
const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x)), rgba = (c, a) => `rgba(${c.map(Math.round).join(', ')}, ${a})`;

export function stageSeek() {
  const canvas = el('canvas', { attrs: { 'aria-hidden': 'true' } }), g = canvas.getContext('2d'), cur = el('span.sg-t'), all = el('span.sg-t'), tip = el('span.sg-tip', { attrs: { 'aria-hidden': 'true' } });
  const pos = el('input', { type: 'range', min: 0, max: 0, step: 0.1, value: 0, attrs: { 'aria-label': say('Posisi lagu') } });
  const root = el('div.sg-seek', {}, canvas, pos, cur, all, tip);
  const guess = new Float32Array(BINS), shape = new Float32Array(BINS), at = new Float32Array(NODES), speed = new Float32Array(NODES), dance = new Float32Array(6);
  let known = new Float32Array(BINS).fill(-1), W = 0, sag = 0, d = 0, t = 0, dragging = false, on = false, hue = [160, 180, 220], ink = [255, 255, 255];
  let raf = 0, last = 0, drawnAt = 0, grow = 0, lift = 0, bass = 0, hit = 0, finger = null, bands = [], told = '', told2 = null, spans = [], loudAt = -1, over = false;
  const put = (n, text) => { if (n.textContent !== text) n.textContent = text; }, lively = () => moves() && fx.moving;

  /** What the lyrics tell about the song's shape. Without them it is even. */
  const read = () => {
    const lines = lyr.data.synced, key = `${d}|${state.settings.reffMarks}|${lines.length}|${reffs().map(s => s.start)}`;
    if (key === told && lines === told2) return;
    told = key; told2 = lines;
    spans = d && state.settings.reffMarks ? reffs().filter(s => s.start < d) : [];
    const raw = new Float32Array(BINS).fill(lines.length ? .1 : .3);
    const fill = (from, to, v) => { for (let i = Math.max(0, Math.floor(from / d * BINS)); i <= Math.min(BINS - 1, Math.floor(to / d * BINS)); i++) raw[i] = Math.max(raw[i], v); };
    if (d) { lines.forEach((l, i) => l.text?.trim() && fill(l.time, l.end ?? sungEnd(lines, i), .34)); for (const s of spans) fill(s.start, s.end, .72); }
    for (let i = 0; i < BINS; i++) { let sum = 0, n = 0; for (let k = -4; k <= 4; k++) if (raw[i + k] !== undefined) { const w = 5 - Math.abs(k); sum += raw[i + k] * w; n += w; } guess[i] = sum / n; }
    wake();
  };
  const curve = u => ABOVE + sag * 4 * u * (1 - u);
  const swing = u => { const x = u * (NODES - 1), i = Math.min(NODES - 2, Math.floor(x)); return at[i] + (at[i + 1] - at[i]) * (x - i); };
  const thick = u => { const x = clamp(u) * (BINS - 1), i = Math.min(BINS - 2, Math.floor(x)); return shape[i] + (shape[i + 1] - shape[i]) * (x - i); };

  /** The bars from the first to the last, as one path. */
  const bars = (from, to, n, head, big) => {
    g.beginPath();
    for (let i = from; i < to; i++) {
      const u = (i + .5) / n, off = Math.abs(u - head) * W / GAP;
      if (off < .95) continue; // the head stands free of them
      const calm = Math.min(1, .12 + Math.min(u, 1 - u) * W / 70); // low at the ends, above the times
      const live = off < 13 ? dance[Math.min(5, off / 2 | 0)] * Math.exp(-((off / 6.5) ** 2)) * 15 : 0;
      const h = (1.5 + (15 * thick(u) ** 1.25 * (.2 + .8 * grow) * (.86 + .28 * (i * .618 % 1)) + live) * calm) * big, y = curve(u) + swing(u);
      g.roundRect(u * W - BAR / 2, y - h, BAR, h * 2, BAR / 2);
    }
    g.fill();
  };
  const paint = () => {
    if (!W) return;
    const k = Math.min(2, devicePixelRatio), w = Math.round((W + 40) * k), h = Math.round((ABOVE + BELOW + sag) * k), u = d ? clamp(t / d) : 0, dark = ink[0] < 128, big = finger || dragging ? 1.14 : 1;
    if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }
    g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, w, h); g.setTransform(k, 0, 0, k, 20 * k, 0);
    const n = Math.floor(W / GAP), at = Math.round(u * n), x = u * W, y = curve(u) + swing(u);
    // What is still to come: the chorus shines a little, and its light fades out on both sides
    const f = g.createLinearGradient(0, 0, W, 0), soft = 9 / W; let edge = 0;
    f.addColorStop(0, rgba(ink, .34));
    for (const s of spans) for (const [x, a] of [[s.start / d - soft, .34], [s.start / d + soft, .62], [s.end / d - soft, .62], [s.end / d + soft, .34]]) f.addColorStop(edge = clamp(x, edge, 1), rgba(ink, a));
    g.fillStyle = f; bars(at, n, n, u, big);
    if (at) { // and what was heard: in the song's colour, white towards the head
      const f = g.createLinearGradient(0, 0, x, 0), near = clamp(1 - 170 / Math.max(171, x));
      f.addColorStop(0, rgba(dark ? ink : hue, .78)); f.addColorStop(near, rgba(dark ? ink : hue, .96)); f.addColorStop(1, rgba(ink, 1));
      if (!dark) { g.shadowColor = rgba(hue, .75); g.shadowBlur = (7 + 6 * bass) * k; }
      g.fillStyle = f; bars(0, at, n, u, big); g.shadowBlur = 0;
    }
    // The head: a bright upright pill with a halo
    const wide = finger || dragging ? 7 : 5, tall = ((finger || dragging ? 19 : 15) + 4 * bass) * Math.min(1, .5 + Math.min(u, 1 - u) * W / 110);
    if (!dark) {
      const r = 30 + 10 * bass, f = g.createRadialGradient(x, y, 0, x, y, r);
      f.addColorStop(0, rgba(hue, .6)); f.addColorStop(.4, rgba(hue, .2)); f.addColorStop(1, rgba(hue, 0));
      g.fillStyle = f; g.fillRect(x - r, y - r, r * 2, r * 2);
    }
    g.fillStyle = rgba(ink, 1); g.beginPath(); g.roundRect(x - wide / 2, y - tall, wide, tall * 2, wide / 2); g.fill();
  };

  /** A tug at the place u, `wide` points across. */
  const pluck = (u, by, wide = 3) => { if (lively()) for (let i = 1; i < NODES - 1; i++) speed[i] += by * Math.exp(-(((i - u * (NODES - 1)) / wide) ** 2)); };
  const frame = now => {
    raf = 0;
    if (over || !root.isConnected) return;
    if (now - drawnAt < 1000 / (finger || dragging || lift > 260 ? 60 : 31) - 3) { ask(); return; } // it swings slowly: only a strong pull needs more pictures
    const dt = Math.min(.05, (now - last) / 1000 || .016);
    last = drawnAt = now;
    let busy = 0;
    if (lively()) {
      let most = 0;
      for (let n = Math.min(14, Math.ceil(dt / STEP)); n > 0; n--) {
        for (let i = 1; i < NODES - 1; i++) {
          let a = PULL * (at[i - 1] - 2 * at[i] + at[i + 1]) - BACK * at[i] - DAMP * speed[i];
          if (finger) { const k = Math.exp(-(((i - finger.u * (NODES - 1)) / 4) ** 2)); a += k * (2600 * (finger.y - at[i]) - 40 * speed[i]); }
          speed[i] += a * STEP;
        }
        for (let i = 1; i < NODES - 1; i++) at[i] += speed[i] * STEP;
      }
      for (const v of speed) most = Math.max(most, Math.abs(v));
      lift = most; busy = most > 1.6; // pixels per second; also at rest under a finger that holds it
      bass += ((on ? hit : 0) - bass) * Math.min(1, dt * (hit > bass ? 30 : 7));
      for (let i = 0; i < 6; i++) dance[i] += ((on ? bands[i] ?? 0 : 0) - dance[i]) * Math.min(1, dt * ((bands[i] ?? 0) > dance[i] ? 26 : 8));
    } else { at.fill(0); speed.fill(0); dance.fill(0); bass = 0; }
    const quick = lively() ? Math.min(1, dt * 4) : 1;
    if (Math.abs(1 - grow) > .003) { grow += (1 - grow) * Math.min(1, quick * .7); busy = 1; }
    const full = i => (known[i = clamp(i, 0, BINS - 1)] >= 0 ? .12 + .8 * known[i] : guess[i]);
    for (let i = 0; i < BINS; i++) { const to = (full(i - 2) + 2 * full(i - 1) + 3 * full(i) + 2 * full(i + 1) + full(i + 2)) / 9, by = to - shape[i]; if (Math.abs(by) > .004) { shape[i] += by * quick; busy = 1; } }
    paint();
    if (busy || lively() && (on && bass > .03 || Math.max(...dance) > .02)) ask();
  };
  const ask = () => { if (!raf && !over) raf = requestAnimationFrame(frame); };
  const wake = () => { if (!raf) { last = performance.now() - 16; ask(); } };

  const measure = () => {
    const box = getComputedStyle(root);
    W = root.clientWidth; sag = parseFloat(box.getPropertyValue('--sag')) / 100 * innerHeight || 0;
    canvas.style.width = `${W + 40}px`; canvas.style.height = `${ABOVE + BELOW + sag}px`;
    wake();
  };
  const sized = new ResizeObserver(measure);
  sized.observe(root);

  const point = e => {
    const r = pos.getBoundingClientRect(), u = clamp((e.clientX - r.left) / r.width), then = u * d;
    finger = { u, y: clamp(e.clientY - r.top - (curve(u) - ABOVE + 14), -15, 15) * (dragging ? 1 : .7) };
    let i = -1;
    while (lyr.data.synced[i + 1]?.time <= then) i++;
    const inReff = spans.some(s => then >= s.start && then <= s.end), words = lyr.data.synced[i]?.text;
    tip.replaceChildren(el('b', { textContent: fmt(then) }), ...(words && /[\p{L}\p{N}]/u.test(words) ? [words] : inReff ? [say('Reff')] : []).map(textContent => el('span', { textContent })));
    const half = tip.offsetWidth / 2, x = Math.min(innerWidth - r.left - half - 12, Math.max(half + 12 - r.left, u * W));
    tip.style.transform = `translate(calc(${x.toFixed(1)}px - 50%), ${(curve(u) - ABOVE - 15).toFixed(1)}px)`;
    wake();
  };
  const letGo = () => { finger = null; wake(); };
  pos.addEventListener('pointermove', point);
  pos.addEventListener('pointerenter', point);
  pos.addEventListener('pointerleave', letGo);
  pos.addEventListener('pointercancel', letGo);
  pos.addEventListener('input', () => { dragging = true; t = Number(pos.value); put(cur, fmt(t)); wake(); });
  pos.addEventListener('change', () => { dragging = false; loudAt = -1; seek(Number(pos.value)); pluck(d ? t / d : 0, 340, 4); wake(); });
  return {
    root,
    /** Four times a second. */
    draw(time, duration) {
      if (d !== duration) { d = duration; pos.max = d || 0; put(all, fmt(d || 0)); }
      const c = getComputedStyle(root).color.match(/[\d.]+/g).slice(0, 3).map(Number);
      if (String(c) !== String(ink)) { ink = c; wake(); }
      read();
      if (dragging) return;
      if (Math.abs(t - time) > 0) { t = time; wake(); }
      put(cur, fmt(t)); pos.value = t; pos.setAttribute('aria-valuetext', fmt(t));
    },
    /** What is heard now: [bass, voices, high tones, all of it], each 0 to 1. */
    loud(v) {
      if (!on || !d) return;
      const beat = v[0] - hit;
      hit = v[0]; bands = v.slice(5);
      const i = Math.min(BINS - 1, Math.floor(t / d * BINS)), now = v[3] ?? 0;
      if (i !== loudAt) { loudAt = i; known[i] = now; } else known[i] += (now - known[i]) * .12;
      if (beat > .2) {
        pluck(t / d, (Math.random() < .5 ? -1 : 1) * 210 * beat, 2.4);
      }
      if (beat > .1 || Math.max(...bands) > .1) wake();
    },
    song(id) {
      known = heard.get(id) ?? new Float32Array(BINS).fill(-1);
      heard.delete(id); heard.set(id, known);
      if (heard.size > KEEP) heard.delete(heard.keys().next().value);
      loudAt = -1; grow = 0; told = ''; wake();
    },
    tint(css) { const c = css.match(/[\d.]+/g).slice(0, 3).map(Number), top = Math.max(...c, 1); hue = c.map(v => v * Math.max(1, 235 / top)); wake(); },
    playing(p) { on = p; if (!p) hit = 0; wake(); },
    stop() { over = true; cancelAnimationFrame(raf); sized.disconnect(); },
  };
}
