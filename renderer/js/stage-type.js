// The large lyric styles of the stage, drawn letter by letter in space on one canvas. Where a letter stands follows from the song's time
// alone, so seeking and pausing need no care, and a letter that moves is drawn at a few earlier moments too: that is its trail.
import { parts, wall } from './verse.mjs';
import { dryWindow, wetWindow } from './stage-wet.js';
import { REACH } from './stage-camera.js';

const EM = 200, TRACK = -.03, CAP = .727, FAR = 1.9; // letters are set at this size and scaled; FAR: from the eye to the stage, in heights
const AIR = 1.035; // Tetes: its letters are fatter and stand a little further apart
const LEAD = .06, SHUTTER = .055, TRAIL = 6;
const TAU = Math.PI * 2, UNSPLIT = /[\u0590-\u08ff\u0900-\u0dff\u0e00-\u0eff\u1000-\u109f\u1780-\u17ff]/; // scripts whose letters join
const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x)), mix = (a, b, p) => a + (b - a) * p, blend = (a, b, p) => a.map((x, i) => mix(x, b[i], p));
const glide = p => 1 - (1 - clamp(p)) ** 4;
const land = p => { p = clamp(p); return p === 1 ? 1 : 1 - Math.exp(-6.2 * p) * Math.cos(5.2 * p); }; // goes a little too far and comes back
const chance = n => { const x = Math.sin(n * 127.1 + 311.7) * 43758.5453; return x - Math.floor(x); };
const count = ws => ws.reduce((n, w) => n + w.text.length, 0);
const LITTLE = /^(a|an|and|are|as|at|be|but|by|do|for|from|i|if|in|is|it|me|my|no|of|on|or|so|that|the|this|to|we|was|with|you|your|aku|kamu|dan|yang|di|ke|dari|ini|itu|untuk|ku|mu)$/i;
const MILD = /^(all|akan|ada|can|cant|dont|get|gets|got|had|has|have|he|her|him|how|id|ill|im|its|ive|just|kan|lah|not|nya|pun|saat|she|sudah|tak|than|then|there|they|what|whats|when|will|wont|yg|youre)$/i;
export const TYPED = ['block', 'ring', 'beat', 'stack', 'tunnel', 'wheel', 'drops'];

const graphemes = new Intl.Segmenter(undefined, { granularity: 'grapheme' });
let ruler = null;
const cut = new Map();
/** A word as letters: { w, list: [{ c, x, w }] }, all when the letters are 1. */
function letters(text, weight) {
  const key = weight + text;
  let it = cut.get(key);
  if (it) return it;
  ruler ??= document.createElement('canvas').getContext('2d');
  ruler.font = `${weight} 100px Inter, 'Plus Jakarta Sans', sans-serif`;
  const long = s => ruler.measureText(s).width / 100, cs = UNSPLIT.test(text) ? [text] : [...graphemes.segment(text)].map(s => s.segment);
  let before = '';
  const list = cs.map((c, i) => { before += c; const w = long(c); return { c, x: long(before) - w + i * TRACK, w }; });
  it = { w: list.at(-1).x + list.at(-1).w, list };
  if (cut.size > 900) cut.clear();
  cut.set(key, it);
  return it;
}
const FEET = 60, stood = new Map();
/** Where ink can run from a letter: points [x, y] on its lower edge, y from the foot of the line down, with enough ink above and beside them. */
function feet(c) {
  let out = stood.get(c);
  if (out || !/[\p{L}\p{N}]/u.test(c)) return out ?? [];
  const w = Math.ceil((letters(c, 850).w + .4) * FEET), h = Math.ceil(FEET * 1.5), p = new OffscreenCanvas(w, h).getContext('2d', { willReadFrequently: true });
  p.font = `850 ${FEET}px Inter, 'Plus Jakarta Sans', sans-serif`; p.fillText(c, FEET * .2, FEET * 1.1);
  const d = p.getImageData(0, 0, w, h).data, on = (x, y) => y >= 0 && d[(y * w + x) * 4 + 3] > 127;
  const low = Array.from({ length: w }, (_, x) => { let y = h - 1; while (y >= 0 && !on(x, y)) y--; return y; }), floor = Math.max(...low), near = Math.round(FEET * .055);
  out = [];
  for (let x = near; x < w - near; x++) {
    const y = low[x];
    if (y < floor - FEET * .14 || !on(x, y - Math.round(FEET * .09))) continue;
    let fits = true;
    for (let k = -near; k <= near && fits; k++) fits = Math.abs(low[x + k] - y) < FEET * .035;
    if (fits) out.push([x / FEET - .2, (y + 1) / FEET - 1.1]);
  }
  stood.set(c, out);
  return out;
}
const upper = w => ({ ...w, text: w.text.toLocaleUpperCase() });
/** Words beside each other: each gets its letters (`type`) and its place (`x`). Returns the width. */
function setRow(ws, weight, gap = .24) {
  let x = 0;
  for (const w of ws) { w.type = letters(w.text, weight); w.x = x; x += w.type.w + gap; }
  return x - gap;
}

export function stageType(canvas) {
  let g = canvas.getContext('2d');
  const settled = { key: '', page: null };
  const pen = () => { const font = `${weight} ${EM}px Inter, 'Plus Jakarta Sans', sans-serif`; if (g.font !== font) { g.font = font; g.textBaseline = 'alphabetic'; g.lineJoin = 'round'; } };
  let W = 1, H = 1, dpr = 1, kind = '', lines = [], show = null, lean = [0, 0], weight = 800;
  let white = [244, 248, 255], hue = [120, 190, 255], pale = [200, 220, 255], hub = null, ground = null;

  // ---- Space: a row stands somewhere, turned; a letter stands in it
  const row = { x: 0, y: 0, z: 0, size: 100, c: 1, s: 0, cy: 1, sy: 0, cx: 1, sx: 0 };
  const eye = { x: 0, y: 0, zoom: 1, cy: .37 };
  let cosX = 1, sinX = 0, cosY = 1, sinY = 0, slideX = 0, slideY = 0;
  const stand = (x, y, z, size, rz = 0, ry = 0, rx = 0) => Object.assign(row, { x, y, z, size, c: Math.cos(rz), s: Math.sin(rz), cy: Math.cos(ry), sy: Math.sin(ry), cx: Math.cos(rx), sx: Math.sin(rx) });
  const seen = [0, 0];
  const project = (X, Y, Z) => {
    X = (X - eye.x) * eye.zoom - slideX; Y = (Y - eye.y) * eye.zoom - slideY; Z *= eye.zoom;
    const x = X * cosY + Z * sinY, z0 = Z * cosY - X * sinY, y = Y * cosX - z0 * sinX, z = z0 * cosX + Y * sinX, F = FAR * H, k = F / Math.max(F * .12, F - z);
    seen[0] = W / 2 + x * k; seen[1] = H * eye.cy + y * k;
  };
  /** The point (u, v) of the row, in letters. */
  const at = (u, v) => {
    u *= row.size; v *= row.size;
    const x = u * row.c - v * row.s, y = u * row.s + v * row.c, z = -x * row.sy, y2 = y * row.cx - z * row.sx, z2 = z * row.cx + y * row.sx;
    project(row.x + x * row.cy, row.y + y2, row.z + z2);
  };
  /** The page is put where a letter's foot (u, v) is, turned by `turn` round its middle and `grow` times as large. */
  const lay = (u, v, w, turn = 0, grow = 1) => {
    const c = Math.cos(turn) * grow, s = Math.sin(turn) * grow, mx = u + w / 2, my = v - CAP / 2;
    const ax = mx - w / 2 * c - CAP / 2 * s, ay = my - w / 2 * s + CAP / 2 * c;
    at(ax, ay); const x = seen[0], y = seen[1];
    at(ax + c, ay + s); const x1 = seen[0], y1 = seen[1];
    at(ax - s, ay + c); const x2 = seen[0], y2 = seen[1];
    const k = dpr / EM;
    g.setTransform((x1 - x) * k, (y1 - y) * k, (x2 - x) * k, (y2 - y) * k, x * dpr, y * dpr);
  };
  const ink = (c, a = 1) => `rgba(${c[0] | 0}, ${c[1] | 0}, ${c[2] | 0}, ${a.toFixed(3)})`;
  const fill = (c, colour, alpha) => { if (alpha < .01) return; g.fillStyle = ink(colour, alpha); g.fillText(c, 0, 0); };
  /** A letter from the sheet it was printed on once: for styles with hundreds of letters that turn at every moment. */
  let sheet = null;
  const stamp = (c, colour, alpha, px) => {
    if (alpha < .01) return;
    const key = `${weight}|${px}|${ink(colour)}`;
    if (sheet?.key !== key) {
      const page = document.createElement('canvas'); page.width = 2048; page.height = 1024;
      const p = page.getContext('2d'); p.font = `${weight} ${px}px Inter, 'Plus Jakarta Sans', sans-serif`; p.fillStyle = ink(colour);
      sheet = { page, p, key, x: 0, y: 0, at: new Map() };
    }
    let spot = sheet.at.get(c);
    if (!spot) {
      const w = Math.ceil((letters(c, weight).w + .3) * px), h = Math.ceil(px * 1.45);
      if (sheet.x + w > 2048) { sheet.x = 0; sheet.y += h; }
      if (sheet.y + h > 1024) { fill(c, colour, alpha); return; } // a full sheet: the rest is drawn as usual
      spot = { x: sheet.x, y: sheet.y, w, h }; sheet.x += w; sheet.at.set(c, spot);
      sheet.p.fillText(c, spot.x + px * .15, spot.y + px * 1.08);
    }
    const k = EM / px;
    g.globalAlpha = alpha; g.drawImage(sheet.page, spot.x, spot.y, spot.w, spot.h, -EM * .15, -EM * 1.08, spot.w * k, spot.h * k); g.globalAlpha = 1;
  };
  /** Only the outer edge of a letter: the font's shapes overlap, so each is outlined once on its own page and its inside cleared. */
  const edges = new Map(), PAGE = 1.5;
  const outline = (c, alpha) => {
    if (alpha < .01) return;
    const thick = Math.max(1, Math.round(1.25 * EM * PAGE / row.size * 4) / 4), key = `${weight}|${thick}|${c}`;
    let page = edges.get(key);
    if (!page) {
      page = document.createElement('canvas'); page.width = (letters(c, weight).w + .3) * EM * PAGE; page.height = EM * PAGE * 1.4;
      const p = page.getContext('2d');
      p.font = `${weight} ${EM * PAGE}px Inter, 'Plus Jakarta Sans', sans-serif`; p.lineJoin = 'round'; p.lineWidth = thick * 2; p.strokeStyle = '#fff';
      p.translate(EM * PAGE * .15, EM * PAGE * 1.05); p.strokeText(c, 0, 0); p.globalCompositeOperation = 'destination-out'; p.fillText(c, 0, 0);
      if (edges.size > 260) edges.clear();
      edges.set(key, page);
    }
    g.globalAlpha = alpha; g.drawImage(page, -EM * .15, -EM * 1.05, page.width / PAGE, page.height / PAGE); g.globalAlpha = 1;
  };
  /** draw(moment, share): once when nothing moves between `from` and `to`, else with its trail. */
  const trail = (t, from, to, draw) => {
    if (t < from || t > to + SHUTTER) { draw(t, 1); return; }
    for (let k = TRAIL - 1; k >= 0; k--) { const then = t - k * SHUTTER / TRAIL; if (then >= from) draw(then, k ? .26 : .62); }
  };

  // ---- The styles: set(lines) arranges the song once, draw(t) shows a moment
  /** The moment the piece at `i` makes way: when the next one comes, or a while into a break. */
  const leaves = (list, i, stay = 1.1) => { const next = list[i + 1]?.start ?? Infinity, end = list[i].end; return next - end > 3 ? end + stay : next; };
  const lastBegun = (list, t) => { let a = 0, b = list.length; while (a < b) { const m = (a + b) >> 1; if (list[m].start <= t) a = m + 1; else b = m; } return a - 1; };

  const STYLES = {
    // Tumpuk: one word is the star, the words around it are small and stand on its edges; every letter flies in, grows into a block in the
    // colour of the cover, and the whole pile bursts towards the eye
    stack: {
      weight: 850,
      set() {
        const worth = w => { const bare = w.text.replace(/[^\p{L}\p{N}]/gu, ''); return bare.length + Math.min(3, (w.end - w.time) * 2.4) - (LITTLE.test(bare) || MILD.test(bare) ? 5 : 0); };
        return lines.flatMap(l => parts(l.sung.map(upper), 6, 24)).map((ws, n) => {
          let star = ws.reduce((b, w, i) => { const v = worth(w); return v > b.v ? { v, i } : b; }, { v: -99, i: 0 }).i, to = star + 1;
          if (ws[star].text.length < 5 && ws[to] && ws[to].text.length < 4 && ws.length - to < 3) to++;
          const rows = [...star ? parts(ws.slice(0, star), 3, 13) : [], ws.slice(star, to), ...to < ws.length ? parts(ws.slice(to), 3, 13) : []].map((words, i) => ({ words, big: words[0] === ws[star], wide: setRow(words, 850), hand: (n + i) % 2 ? 1 : -1 }));
          const main = rows.find(r => r.big), large = Math.min(W * .64 / main.wide, H * .35), half = main.wide * large / 2;
          rows.forEach((r, i) => {
            // A short word alone would be lost: it may be larger, up to a third of the star's width
            r.size = r.big ? large : Math.min(clamp(half * .66 / r.wide, clamp(large * .44, H * .085, H * .14), Math.min(large * .62, H * .19)), W * .5 / r.wide);
            r.rz = r.hand * (r.big ? .07 : .06); r.ry = r.hand * (r.big ? .34 : .24); r.half = r.wide * r.size / 2;
            r.x = r.big ? 0 : (chance(n * 3 + i) > .5 ? 1 : -1) * Math.max(0, half - r.half) * (.5 + .4 * chance(n + i * 5));
            // As high as the rows above allow, where they overlap
            r.y = 0;
            if (i) r.y = Math.max(...rows.slice(0, i).map(o => { const a = Math.max(o.x - o.half, r.x - r.half), b = Math.min(o.x + o.half, r.x + r.half); return Math.max(...(a < b ? [a, b] : [(a + b) / 2]).map(x => o.y + (x - o.x) * Math.tan(o.rz) - (x - r.x) * Math.tan(r.rz) + r.size * CAP + Math.min(o.size, r.size) * .17)); }));
          });
          // Where the eye looks once a row is there
          rows.forEach((r, i) => {
            const all = rows.slice(0, i + 1), top = Math.min(...all.map(o => o.y - o.size * CAP - o.half * .12)), low = Math.max(...all.map(o => o.y + o.half * .12)), a = Math.min(...all.map(o => o.x - o.half)), b = Math.max(...all.map(o => o.x + o.half));
            r.eye = [(a + b) / 2, (top + low) / 2, Math.min(1, H * .5 / (low - top), W * .86 / (b - a))]; r.start = r.words[0].time - LEAD;
          });
          return { rows, start: rows[0].start, end: ws.at(-1).end, n };
        });
      },
      draw(t) {
        const i = lastBegun(show, t), side = hue.map(v => v * .5);
        for (const k of [i - 1, i]) if (show[k]) {
          const s = show[k], off = Math.min(leaves(show, k) - .13, Math.max(s.end - .05, leaves(show, k) - .13)), q = (t - off) / .2;
          if (q > 1) continue;
          const bursting = q > 0, sway = .05 * Math.sin(t * .85 + s.n * 2);
          /** What has landed gives way a little when the next row lands on it. */
          const push = (r, then) => s.rows.reduce((sum, o) => { const x = then - o.start - .1; return o === r || x < 0 || x > .7 || o.start < r.start ? sum : sum - Math.exp(-x * 7) * Math.sin(x * 15) * o.size * (o.big ? .1 : .06); }, 0);
          const all = (then, share, moment) => {
            const p = clamp((then - off) / .2), look = [...s.rows[0].eye];
            s.rows.slice(1).forEach((r, j) => { const m = glide((then - r.start + .1) / .5); r.eye.forEach((v, c) => { look[c] += (v - s.rows[j].eye[c]) * m; }); });
            Object.assign(eye, { x: look[0] + W * .006 * Math.sin(then * .7 + s.n), y: look[1] + H * .006 * Math.sin(then * .95 + s.n * 3), zoom: look[2] * (1 + .5 * p * p + .3 * p + .024 * Math.min(4, then - s.start)) });
            for (const r of s.rows) {
              const lift = push(r, then), ry = r.ry + sway * (r.big ? 1 : -.7);
              // The sides of the blocks, from the back to the front
              if (!moment || share > .3) r.words.forEach(w => {
                const deep = glide((then - w.time - .1) / .45) * (1 - clamp(p * 4)) * (r.big ? .085 : .11), n = r.big ? 7 : 4;
                if (deep < .004) return;
                for (let k = n; k; k--) {
                  const d = deep * r.size * k / n;
                  stand(r.x - Math.sin(ry) * d, r.y + lift + d * .3, -Math.cos(ry) * d, r.size, r.rz, ry);
                  for (const l of w.type.list) { lay(w.x + l.x - r.wide / 2, 0, l.w); stamp(l.c, side, 1, 200); }
                }
              });
              r.words.forEach((w, wi) => {
                const n = w.type.list.length, step = Math.min(.045, (w.end - w.time) * .7 / n), colour = r.big ? white : pale;
                if (t < w.time - LEAD) return;
                w.type.list.forEach((l, j) => {
                  const from = w.time - LEAD + j * step, spin = (s.n + wi) % 3 === 2;
                  (moment ? (a, b, c, f) => f(then, share) : trail)(t, from, from + .24, (when, part) => {
                    const p2 = (when - from) / .24;
                    if (p2 < 0) return;
                    const e = land(p2), o = 1 - e;
                    stand(r.x, r.y + lift, 0, r.size, r.rz, ry);
                    lay(w.x + l.x - r.wide / 2 + (spin ? -.75 : .95) * o, spin ? .3 * o : .04 * o, l.w, spin ? -1.15 * o : .1 * o, 1 + .25 * Math.max(0, o) + (bursting ? .12 * p * (j - n / 2) / n : 0));
                    fill(l.c, colour, clamp(p2 * 3) * part * (1 - p));
                  });
                });
              });
            }
          };
          if (bursting) for (let m = TRAIL; m >= 0; m--) all(t - m * SHUTTER / TRAIL, m ? .2 : .4, true); else all(t, 1);
        }
        Object.assign(eye, { x: 0, y: 0, zoom: 1 });
      },
    },

    // Lorong: words come out of the depth from both sides; the sung one stands large and then flies past
    tunnel: {
      weight: 850,
      set() {
        const out = [];
        for (const l of lines) for (let ws = l.sung.map(upper), i = 0; i < ws.length; i++) {
          const words = [ws[i]];
          if (ws[i].text.length <= 2 && ws[i + 1] && ws[i + 1].text.length <= 6) words.push(ws[++i]);
          const wide = setRow(words, 850), n = out.length, side = n % 2 ? 1 : -1;
          out.push({ words, wide, start: words[0].time - LEAD, end: words.at(-1).end, size: Math.min(H * .235, W * .66 / wide), lane: side * (.12 + .1 * chance(n)), rz: -side * (.02 + .05 * chance(n + 9)), ry: side * .22 });
        }
        return out;
      },
      draw(t) {
        const SIZE = [.235, .076, .058, .046, .037, .03, .026, .022], UP = [0, -.185, -.225, -.25, -.275, -.29, -.3, -.31], OUT = [0, .8, 1.5, 1.5, .85, 2, 1.7, 1], CLEAR = [1, 1, .85, .62, .42, .28, .16, 0];
        const of = (list, d) => { const i = clamp(Math.floor(d), 0, 6); return mix(list[i], list[i + 1], clamp(d - i)); };
        const i = lastBegun(show, t), gone = i >= 0 ? clamp((t - leaves(show, i, .8)) / .3) : 0, resting = show[i + 1] && show[i + 1].start - t > 3.2;
        for (let j = Math.min(show.length - 1, i + 7); j >= Math.max(0, i - 1); j--) {
          const s = show[j];
          const place = (then, part) => {
            const now = i < 0 ? -1 : i - 1 + glide((then - show[i].start) / .3), d = j - now;
            let size, up, x, clear = 1, tone = white;
            if (d >= 0) {
              size = Math.exp(d < 1 ? mix(Math.log(s.size), Math.log(H * SIZE[1]), d) : Math.log(H * of(SIZE, d))); up = of(UP, d) * H; x = s.lane * W * of(OUT, d); clear = of(CLEAR, d) * (resting || i < 0 ? 0 : 1);
              tone = d < 1 ? blend(white, hue, clamp(d * 1.6)) : blend(hue, pale, clamp(d - 1));
            } else { const p = -d; size = s.size * (1 + 1.5 * p * p + .25 * p); up = .2 * p * H; x = 0; clear = 1 - clamp(p * 1.25); }
            clear *= j === i ? 1 - gone : 1;
            if (clear < .01) return;
            const k = Math.min(1, Math.sqrt(size / s.size)), z = d < 0 ? 0 : FAR * H * (1 - 1 / k) * .8, real = size / (FAR * H / (FAR * H - z)), f = real / size;
            stand(x * f, (up + CAP * size / 2) * f, z, real, s.rz * Math.min(1, 1.5 - Math.min(1, d)), d < 1 ? s.ry : 0);
            for (const w of s.words) for (const l of w.type.list) { lay(w.x + l.x - s.wide / 2, 0, l.w); fill(l.c, tone, clear * part); }
          };
          if (j === i || j === i - 1) trail(t, show[i].start, show[i].start + .26, place); else place(t, 1);
        }
      },
    },

    // Hentak: every word strikes; the last three still ring above it as outlines
    beat: {
      weight: 800,
      set() { return lines.flatMap(l => l.sung.map(upper)).map(w => { const wide = setRow([w], 800); return { w, wide, start: w.time - LEAD, end: w.end, size: Math.min(H * .32, W * .72 / wide) }; }); },
      draw(t) {
        const i = lastBegun(show, t);
        if (i < 0) return;
        const age = t - show[i].start, gone = 1 - clamp((t - leaves(show, i)) / .3);
        for (let j = Math.max(0, i - 3); j <= i; j++) {
          const s = show[j], m = i - j - 1 + glide(age / .2);
          if (j < i && s.end < t - 6) continue; // from before a break
          const size = s.size * (j < i ? .87 ** m : 1 + .2 * (1 - glide(age / .15))), up = j < i ? -m * .088 * H : 0;
          stand(0, H * .055 + up + CAP * size / 2, j < i ? -m * H * .12 : 0, size);
          const alpha = gone * (j < i ? .62 * (1 - m / 3.5) : clamp(.35 + age / .08));
          for (const l of s.w.type.list) { lay(l.x - s.wide / 2, 0, l.w); if (j < i) outline(l.c, alpha); else fill(l.c, j % 4 === 2 ? hue : white, alpha); }
        }
      },
    },

    // Blok: a wall of outlined capitals that fills with light as it is sung
    block: {
      weight: 760,
      set() {
        return lines.map(l => {
          const ws = l.sung.map(upper), long = count(ws);
          setRow(ws, 760);
          const rows = wall(ws.map(w => w.type.w), W * clamp(.36 + long * .011, .42, .6), H * .47, { rows: long > 34 ? 4 : 3, gap: .24, tall: .86, most: .3 }).map(r => ({ ...r, words: ws.slice(r.from, r.to) }));
          let y = 0;
          for (const r of rows) { r.wide = setRow(r.words, 760); y += r.size * CAP; r.y = y; y += r.size * .15; }
          return { rows, high: y, start: l.time - LEAD, end: l.end };
        });
      },
      draw(t) {
        const i = lastBegun(show, t);
        for (const k of [i - 1, i]) if (show[k]) {
          const s = show[k], off = Math.max(s.start + .3, leaves(show, k) - .06), q = clamp((t - off) / .18), come = glide((t - s.start) / .38);
          if (q === 1) continue;
          eye.zoom = (1 + .13 * (1 - come)) * (1 - .2 * q * q);
          const clear = clamp((t - s.start) / .12) * (1 - q);
          for (const r of s.rows) {
            stand(0, r.y - s.high / 2, 0, r.size);
            for (const w of r.words) {
              const p = (t + .03 - w.time) / Math.max(.12, w.end - w.time), n = w.type.w * EM, tone = blend(hue, white, clamp((p - .35) * 1.5));
              if (p < 1) for (const l of w.type.list) { lay(w.x + l.x - r.wide / 2, 0, l.w); outline(l.c, .36 * clear); }
              if (p <= 0) continue;
              const edge = clamp(p) * (w.type.w + .5) * EM;
              for (const l of w.type.list) {
                const x = l.x * EM;
                if (p < 1 && x > edge) break;
                lay(w.x + l.x - r.wide / 2, 0, l.w);
                if (p >= 1 || x + l.w * EM < edge - .5 * EM) fill(l.c, tone, clear);
                else { const shade = g.createLinearGradient(edge - x - .5 * EM, 0, edge - x, 0); shade.addColorStop(0, ink(tone, clear)); shade.addColorStop(1, ink(tone, 0)); g.fillStyle = shade; g.fillText(l.c, 0, 0); }
              }
            }
          }
        }
        eye.zoom = 1;
      },
    },

    // Roda: phrases on a wheel that turns with the song; words light up in the cover's colour and cool to white
    wheel: {
      weight: 800,
      set() { return lines.flatMap(l => parts(l.sung.map(upper), 5, 20)).map(words => { const wide = setRow(words, 800); return { words, wide, start: words[0].time - LEAD, end: words.at(-1).end, size: Math.min(H * .118, W * .7 / wide) }; }); },
      draw(t) {
        const i = lastBegun(show, t), now = i < 0 ? -.6 : i - 1 + land((t - show[i].start + .05) / .62), R = H * .27, resting = i >= 0 && t > leaves(show, i) ? 1 - clamp((t - leaves(show, i)) / .4) : 1;
        for (let j = Math.min(show.length - 1, i + 3); j >= Math.max(0, i - 3); j--) {
          const s = show[j], a = (j - now) * .47, clear = resting * clamp(1.32 - Math.abs(a) * .86);
          if (Math.abs(a) > 1.45 || clear <= 0) continue;
          stand(0, Math.sin(a) * R + s.size * CAP / 2 + H * .01, (Math.cos(a) - 1) * R, s.size, 0, 0, -a);
          tiltAll(-.075, -.3, () => {
            for (const w of s.words) {
              const on = clamp((t - w.time + LEAD) / .13), cool = clamp((t - (s.words[s.words.indexOf(w) + 1]?.time ?? w.end)) / .32), tone = blend(hue, white, cool);
              for (const l of w.type.list) { lay(w.x + l.x - s.wide / 2, 0, l.w); if (on < 1) outline(l.c, .5 * clear * (1 - on)); fill(l.c, tone, on * clear); }
            }
          });
        }
      },
    },

    // Cincin: the song as one long ribbon wound round the cover, always turning; what was sung climbs behind it
    ring: {
      weight: 680,
      set() {
        const size = H * .069, R = Math.min(W * .275, H * .56);
        const intro = canvas.dataset.title ? [{ sung: canvas.dataset.title.split(' ').map(text => ({ text, time: -9, end: -9 })) }] : [];
        let x = 0;
        const first = lines[0]?.time ?? 0, all = [...intro, ...lines].flatMap((l, n) => {
          const out = l.sung.map(w => ({ ...w, type: letters(w.text, 680), x: 0 }));
          for (const w of out) { w.x = x; x += w.type.w + .27; }
          if (intro.length && !n) out.forEach((w, i) => { w.time = Math.min(-.1, first - 2) * (1 - i / out.length); w.end = w.time; }); // read before the song begins
          x += .55;
          return out;
        });
        const stops = all.flatMap(w => [[w.time, w.x], [Math.max(w.time + .01, w.end), w.x + w.type.w]]);
        return { all, stops, size, R, start: -Infinity };
      },
      draw(t) {
        const { all, stops, size, R } = show, print = Math.round(size * dpr * 1.3), pitch = H * .21, tilt = .15;
        const pos = t => { let a = 0, b = stops.length; while (a < b) { const m = (a + b) >> 1; if (stops[m][0] <= t) a = m + 1; else b = m; } const p = stops[a - 1] ?? stops[0], q = stops[a] ?? p; return p === q ? p[1] : mix(p[1], q[1], clamp((t - p[0]) / (q[0] - p[0]))); };
        let now = 0;
        for (let k = -4; k <= 4; k++) now += pos(t + k * .11) * (5 - Math.abs(k)) / 25; // never stops and never jerks
        const sung = pos(t + .03), near = now - (TAU * 1.22) * R / size, far = now + 3.9 * R / size;
        const part = (front, past) => {
          let a = 0, b = all.length;
          while (a < b) { const m = (a + b) >> 1; if (all[m].x < near) a = m + 1; else b = m; }
          for (let i = Math.max(0, a - 1); i < all.length && all[i].x < far; i++) for (const l of all[i].type.list) {
            const at = all[i].x + l.x, turn = (at + l.w / 2 - now) * size / R + .2, c = Math.cos(turn);
            if (c > 0 !== front || turn < -TAU * 1.22 || turn > 3.9) continue;
            const old = turn < -1.7;
            if (front && old !== past) continue;
            const edge = clamp((Math.abs(c) + .04) * 3.2);
            let clear = front ? old ? .085 : 1 : .22 * (turn < 0 ? clamp((turn + 5.2) / 1.6) * .9 + .1 : clamp((3.9 - turn) / 1.2));
            if (front && !old) clear *= mix(.42, 1, clamp((sung - at) / l.w)) * mix(.55, 1, edge);
            const z = c * R, y = pitch * turn / TAU;
            // the ribbon is seen a little from above
            stand(Math.sin(turn) * R, H * .1 + y + z * Math.sin(tilt), z, size, 0, turn);
            lay(-l.w / 2, 0, l.w);
            stamp(l.c, white, clear * edge, print);
          }
        };
        part(true, true); part(false);
        if (hub) {
          const s = H * .3; stand(0, H * .135, 0, s); lay(-.5, 0, 1);
          g.scale(EM, EM); g.save(); g.beginPath(); g.roundRect(0, -1, 1, 1, .035);
          g.shadowColor = 'rgba(0, 0, 0, .45)'; g.shadowBlur = H * .05 * dpr; g.shadowOffsetY = H * .015 * dpr; g.fillStyle = '#111'; g.fill(); g.shadowColor = 'transparent'; g.clip();
          const k = Math.max(1 / hub.naturalWidth, 1 / hub.naturalHeight) * (hub.zoom ?? 1), w = hub.naturalWidth * k, h = hub.naturalHeight * k;
          g.drawImage(hub, (1 - w) / 2, -1 + (1 - h) / 2, w, h); g.restore();
        }
        part(true, false);
      },
    },

    // Tetes: wet ink on a window in the rain; paper and night change places with every line. The letters are only a mask here: how much ink
    // (red) and how deep its sides already are (green). The window itself is stage-wet.js.
    drops: {
      weight: 850,
      set() {
        return lines.map((l, n) => {
          const rows = parts(l.sung.map(upper), 3, 13).slice(0, 5).map(words => ({ words, wide: setRow(words, 850, .34) })), size = Math.min(W * .6 / Math.max(...rows.map(r => r.wide)), H * .52 / rows.length / 1.03, H * .23);
          rows.forEach((r, i) => {
            r.size = size; r.y = (i - (rows.length - 1) / 2) * size * 1.03 + size * CAP / 2;
            for (const w of r.words) {
              const drips = w.type.list.map((l, j) => ({ l, j, feet: feet(l.c) })).filter(d => d.feet.length).sort((a, b) => chance(w.time * 3 + a.j) - chance(w.time * 3 + b.j)).slice(0, w.type.list.length > 4 && rows.length < 4 ? 2 : 1);
              w.drips = drips.map(({ l, j, feet }) => { const k = w.time * 7 + j, [u, v] = feet[Math.floor(chance(k) * feet.length)]; return { x: l.x, u, v, long: .16 + .34 * chance(k + 2), thick: .026 + .014 * chance(k + 5), slow: .5 + .7 * chance(k + 8) }; });
            }
          });
          return { rows, start: l.time - LEAD, end: l.end, light: n % 2 === 1, n };
        });
      },
      draw(t) {
        const i = lastBegun(show, t), s = show[i], on = s && t < leaves(show, i), light = !!(on && s.light), screen = g;
        ground = light ? 'light' : 'dark';
        // At rest only the water moves, slowly: every other picture will do
        const all = on ? s.rows.flatMap(r => r.words.map(w => [w, r])) : [], age = w => t - w.time + LEAD, now = performance.now(), stands = `${on && s.n}|${lean}|${canvas.width}`;
        if (settled.glass?.canvas && stands === settled.stands && now - settled.drawn < 30 && !all.some(([w]) => age(w) >= 0 && age(w) < 1.2)) { g.setTransform(1, 0, 0, 1, 0, 0); g.drawImage(settled.glass.canvas, 0, 0); return; }
        settled.stands = stands; settled.drawn = now;
        const page = settled.mask ??= document.createElement('canvas'), still = settled.page ??= document.createElement('canvas');
        for (const c of [page, still]) if (c.width !== canvas.width || c.height !== canvas.height) { c.width = canvas.width; c.height = canvas.height; settled.key = ''; }
        const tone = (ink, deep) => `rgb(${Math.round(ink * 255)}, ${Math.round(ink * deep * 255)}, 0)`;
        /** A word stands on a curve round the eye: its middle in place, its outer end further away. */
        const place = (w, r) => { const x = w.x + w.type.w / 2 - r.wide / 2, bow = W * .78, turn = x * r.size / bow; stand(Math.sin(turn) * bow, r.y, (Math.cos(turn) - 1) * bow, r.size, 0, turn); };
        const word = (w, r, age) => {
          const m = w.type.w / 2, pop = 1 + .28 * (1 - glide(age / .24)), ink = clamp(age / .05), colour = tone(ink, glide((age - .02) / .55));
          place(w, r);
          for (const l of w.type.list) { lay((l.x - m) * pop * AIR, .1 * (pop - 1), l.w, 0, pop); g.fillStyle = g.strokeStyle = colour; g.lineWidth = EM * .022; g.strokeText(l.c, 0, 0); g.fillText(l.c, 0, 0); } // the stroke rounds the corners, as ink does
        };
        // Words that have come to rest are kept on a page of their own, as long as the stage does not lean
        const calm = all.filter(([w]) => age(w) > .62), key = `${on && s.n}|${calm.length}|${lean}`;
        if (key !== settled.key) {
          g = still.getContext('2d'); g.setTransform(1, 0, 0, 1, 0, 0); g.fillStyle = '#000'; g.fillRect(0, 0, still.width, still.height); pen();
          for (const [w, r] of calm) word(w, r, 9);
          settled.key = key;
        }
        g = page.getContext('2d'); g.setTransform(1, 0, 0, 1, 0, 0); g.drawImage(still, 0, 0); pen();
        g.globalCompositeOperation = 'lighten';
        const box = [1, 1, 0, 0];
        for (const [w, r] of all) if (age(w) >= 0) {
          if (age(w) <= .62) word(w, r, age(w));
          place(w, r);
          for (const [x, y] of [[-.75, -1.05], [.75, -1.05], [-.75, .62], [.75, .62]]) { at(x * w.type.w, y); const X = seen[0] / W, Y = seen[1] / H; box[0] = Math.min(box[0], X); box[1] = Math.min(box[1], Y); box[2] = Math.max(box[2], X); box[3] = Math.max(box[3], Y); }
          // Ink that gathers at the foot of a letter and runs
          for (const d of w.drips) {
            const run = 1 - Math.exp(-Math.max(0, age(w) - .3) * d.slow), y = d.long * run * EM, h = d.thick * EM * (.6 + .4 * run), fat = h * (1.15 + .55 * run);
            if (run < .02) continue;
            lay((d.x - w.type.w / 2) * AIR + d.u, d.v, 0); g.fillStyle = tone(1, Math.min(1, run * 2)); g.beginPath();
            g.moveTo(-h * 2.1, -h * 1.5); g.quadraticCurveTo(-h * .8, -h * .1, -h * .62, y * .45); g.quadraticCurveTo(-h * .6, y - fat * 1.4, -fat, y); g.arc(0, y, fat, Math.PI, 0, true);
            g.quadraticCurveTo(h * .6, y - fat * 1.4, h * .62, y * .45); g.quadraticCurveTo(h * .8, -h * .1, h * 2.1, -h * 1.5); g.fill();
          }
        }
        g.globalCompositeOperation = 'source-over';
        g = screen; g.setTransform(1, 0, 0, 1, 0, 0);
        settled.glass ??= wetWindow() ?? dryWindow();
        g.drawImage(settled.glass.draw(page, { t, light, box, eye: [.5 - lean[0] * .16, .4 - lean[1] * .14] }), 0, 0);
      },
    },
  };
  /** Turns everything drawn inside. */
  const tiltAll = (rz, ry, draw) => {
    const was = [cosY, sinY], a = Math.atan2(sinY, cosY) + ry, keep = { ...row };
    [cosY, sinY] = [Math.cos(a), Math.sin(a)]; row.c = Math.cos(rz); row.s = Math.sin(rz);
    draw();
    [cosY, sinY] = was; Object.assign(row, keep);
  };
  const arrange = () => { sheet = null; settled.key = ''; show = kind && lines.length ? STYLES[kind].set() : null; };
  const readColour = (() => { let c; return css => { c ??= new OffscreenCanvas(1, 1).getContext('2d', { willReadFrequently: true }); c.clearRect(0, 0, 1, 1); c.fillStyle = css; c.fillRect(0, 0, 1, 1); return [...c.getImageData(0, 0, 1, 1).data.slice(0, 3)]; }; })();

  return {
    get ground() { return kind === 'drops' ? ground : null; },
    size() {
      const w = canvas.clientWidth, h = canvas.clientHeight, d = Math.min(1.5, devicePixelRatio);
      if (!w || w === W && h === H && d === dpr && show) return;
      [W, H, dpr] = [w, h, d]; canvas.width = w * d; canvas.height = h * d;
      arrange();
    },
    style(k) { if (k === kind) return; kind = k; weight = STYLES[k]?.weight ?? 800; ground = null; if (k !== 'drops') { settled.glass?.stop(); settled.glass = settled.page = settled.mask = null; } arrange(); },
    lines(list) { lines = list; arrange(); },
    tint(css) { hue = readColour(css); pale = blend(hue, [255, 255, 255], .5); white = blend(hue, [255, 255, 255], .93); sheet = null; },
    hub(img) { hub = img; },
    /** Where the pointer is, from -1 to 1. */
    lean(x, y) { lean = [x, y]; },
    /** Draws the moment t. The camera slides (stage-camera.js); only the ring, which is one thing in the round, turns a little as well. */
    draw(t) {
      const ry = kind === 'ring' ? lean[0] * .12 : 0, rx = kind === 'ring' ? -lean[1] * .07 : 0;
      slideX = lean[0] * REACH[0] * H; slideY = lean[1] * REACH[1] * H;
      cosY = Math.cos(ry); sinY = Math.sin(ry); cosX = Math.cos(rx); sinX = Math.sin(rx);
      g.setTransform(1, 0, 0, 1, 0, 0);
      g.clearRect(0, 0, canvas.width, canvas.height);
      if (show) {
        pen();
        STYLES[kind].draw(t);
      }
    },
    clear() { g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, canvas.width, canvas.height); },
  };
}
