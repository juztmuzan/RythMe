// Edge refraction for liquid glass.
// The rim of a glass shape bends what lies behind it towards the middle, so things passing under the edge curve. It is an SVG
// displacement filter used as a backdrop-filter; its map depends on the shape's size, so there is one filter per size.
// The shape, the bend and the measures of the panels, the drops and the knobs are adapted from Glasmio (Copyright 2026 NEORUAA) and
// AndroidLiquidGlass (Kyant), both Apache License 2.0; rewritten for this app, with less movement and light.
import { on, state } from './state.js';
import { fx } from './perf.mjs';

const NS = 'http://www.w3.org/2000/svg';
const KEEP = 32; // filters kept; the least recently used one goes first
const made = new Map();
const fitted = new Map(); // element (fitLens) or property (the knobs) → the filter it keeps on; these are never dropped
let host = null;
const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));

const node = (tag, attrs, ...kids) => {
  const n = document.createElementNS(NS, tag);
  for (const [k, v] of Object.entries(attrs)) n.setAttribute(k, v);
  n.append(...kids);
  return n;
};

/** A picture of a round bevel along the edge of a w×h shape with corner radius r. `paint(d, i, bend, nx, ny, t)` fills one pixel: bend is
 *  how steep the glass is there (1 at the rim, 0 inside), nx and ny point outwards, and t runs from the rim (0) to the flat part (1). */
function bevel(w, h, r, bezel, paint) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  const g = c.getContext('2d'), img = g.createImageData(w, h), d = img.data;
  for (let y = 0, i = 0; y < h; y++) {
    for (let x = 0; x < w; x++, i += 4) {
      const px = x + .5 - w / 2, py = y + .5 - h / 2;
      const qx = Math.abs(px) - (w / 2 - r), qy = Math.abs(py) - (h / 2 - r);
      const ox = Math.max(qx, 0), oy = Math.max(qy, 0), out = Math.hypot(ox, oy);
      const depth = r - out - Math.min(Math.max(qx, qy), 0);
      const t = Math.min(1, Math.max(0, depth / bezel));
      const bend = 1 - Math.sqrt(1 - (1 - t) ** 2); // a round bevel: steep at the rim, flat inside
      const nx = out ? ox / out : qx > qy ? 1 : 0, ny = out ? oy / out : qx > qy ? 0 : 1;
      paint(d, i, bend, nx * Math.sign(px), ny * Math.sign(py), t);
    }
  }
  g.putImageData(img, 0, 0);
  return c.toDataURL();
}

/** Which way, and how strongly, each pixel looks aside (red = x, green = y). */
const edgeMap = (w, h, r, bezel) => bevel(w, h, r, bezel, (d, i, bend, nx, ny) => {
  d[i] = 128 - 127 * bend * nx;
  d[i + 1] = 128 - 127 * bend * ny;
  d[i + 2] = 128;
  d[i + 3] = 255;
});

/** The light on that bevel, from the top left: bright where the glass faces it, a weaker gleam across, and shade where it turns away and
 *  where it meets the flat part. The shade is what makes the glass show on a white picture. `force` 0-1. */
const edgeLight = (w, h, r, bezel, force) => bevel(w, h, r, bezel, (d, i, bend, nx, ny, t) => {
  if (t >= 1) return;
  const faces = -(nx * .55 + ny * .84), foot = Math.exp(-(((t - .8) / .2) ** 2)) * (1 - t) * 5, body = bend ** .75;
  const white = force * body * (.14 + (faces > 0 ? .82 * faces ** 1.3 : .5 * faces ** 2));
  const black = force * (.16 * foot * (.6 + .4 * Math.max(0, faces)) + .24 * Math.sin(Math.PI * t) * Math.max(0, -faces));
  const all = white + black * (1 - white);
  if (!all) return;
  d[i] = d[i + 1] = d[i + 2] = 255 * white / all;
  d[i + 3] = 255 * Math.min(1, all);
});

const inUse = () => new Set([...fitted.values(), ...[...document.querySelectorAll('.glass')].map(n => n.style.getPropertyValue('--lens'))]);
/** The filter of that name as a CSS url(#…), made when it is not there yet. `parts` returns what goes into it. */
function filterFor(name, w, h, parts) {
  const id = 'lens-' + name.join('-').replace(/\./g, '_'), url = `url(#${id})`, old = made.get(id);
  if (old) { made.delete(id); made.set(id, old); return url; }
  if (!host) {
    host = node('svg', { width: 0, height: 0, 'aria-hidden': 'true', style: 'position:absolute' });
    document.body.append(host);
  }
  const filter = node('filter', { id, x: 0, y: 0, width: w, height: h, filterUnits: 'userSpaceOnUse', primitiveUnits: 'userSpaceOnUse', 'color-interpolation-filters': 'sRGB' }, ...parts());
  host.append(filter);
  made.set(id, filter);
  if (made.size > KEEP) {
    const used = inUse(), k = [...made.keys()].find(k => k !== id && !used.has(`url(#${k})`));
    if (k) { made.get(k).remove(); made.delete(k); }
  }
  return url;
}
const picture = (href, w, h) => node('feImage', { href, x: 0, y: 0, width: w, height: h, preserveAspectRatio: 'none', result: 'map' });
/** `from` moved by the map. All colours move alike: split apart they turned every sharp picture behind the glass into a rainbow. */
const bent = (from, scale) => node('feDisplacementMap', { in: from, in2: 'map', scale, xChannelSelector: 'R', yChannelSelector: 'G' });

// ---- The cover of ambient mode: a round bevel cut into the picture itself ---------------------------
/** bezel: width of the bent rim, bend: how far it looks (px), res: how fine its map is. */
function lensFor(w, h, r, { bezel, bend, res = 1 }) {
  w = Math.round(w); h = Math.round(h); r = Math.min(r, w / 2, h / 2);
  if (w < 2 || h < 2) return 'none';
  return filterFor(['bevel', w, h, r, bezel, bend, res], w, h, () => [
    picture(edgeMap(Math.round(w * res), Math.round(h * res), r * res, bezel * res), w, h), bent('SourceGraphic', 2 * bend)]);
}

/** Keep --lens on an element fitted to its size while it is on screen. `opts` may be a function (null: no lens now); `radius` is the corner
 *  (a capsule without one) and `shine` (0-1) also keeps the light on the bevel in --shine. Returns { fit, stop }. */
export function fitLens(el, opts) {
  let timer = 0, lit = '';
  const fit = () => {
    const o = typeof opts === 'function' ? opts() : opts, lens = !o ? 'none' : lensFor(el.offsetWidth, el.offsetHeight, o.radius ?? el.offsetHeight / 2, o);
    fitted.set(el, lens);
    el.style.setProperty('--lens', lens);
    const w = el.offsetWidth, h = el.offsetHeight, k = o?.res ?? 1, shine = o?.shine && w ? [w, h, o.radius, o.bezel, o.shine].join() : '';
    if (shine !== lit) { lit = shine; el.style.setProperty('--shine', shine ? `url(${edgeLight(Math.round(w * k), Math.round(h * k), o.radius * k, o.bezel * k, o.shine)})` : 'none'); }
  };
  const size = new ResizeObserver(() => { clearTimeout(timer); timer = setTimeout(fit, 80); });
  size.observe(el);
  fit();
  return { fit, stop() { size.disconnect(); clearTimeout(timer); fitted.delete(el); } };
}

// ---- Panels, drops and knobs ------------------------------------------------------------------------
const GROW = 1.5286649465560913, mix = (a, b, t) => a + (b - a) * t, at = { d: 0, x: 0, y: 0 };
/** How deep a point lies in a shape with a continuous corner (at.d, negative inside) and which way is out (at.x, at.y). hw, hh: half its size. */
function field(px, py, hw, hh, r) {
  const R = r * GROW, ax = Math.abs(px) - hw, ay = Math.abs(py) - hh;
  const kx = clamp(2.8915570351735034 - 1.4457785175867517 * hw * 2 / R), ky = clamp(2.8915570351735034 - 1.4457785175867517 * hh * 2 / R);
  const base = mix(R, r, Math.max(kx, ky)), cx = ax + base, cy = ay + base;
  const zx = Math.max((ax + R) / R, 0), zy = Math.max((ay + R) / R, 0), big = Math.max(zx, zy);
  const t = big > 0 ? clamp(Math.min(zx, zy) / big) : 0, d = Math.hypot(zx, zy);
  const poly = ((((-.926054 * t + 3.15601) * t - 3.64122) * t + 1.26803) * t + .268531) * t * t;
  const raw = d + 1 - 1 / (1 - poly * clamp(d));
  const round = .3458344340324402 + .6541655659675598 * Math.hypot(Math.max(GROW * zx - .528665, 0), Math.max(GROW * zy - .528665, 0));
  const pick = clamp((zy > zx ? 1 : -1) * (t - 1) + .5);
  at.d = Math.min(Math.max(cx, cy), 0) + R * (mix(mix(raw, round, kx), mix(raw, round, ky), pick) - 1);
  let nx = Math.max(cx, 0), ny = Math.max(cy, 0);
  const n = Math.hypot(nx, ny);
  if (n < 1e-6) { nx = cx > cy ? 1 : 0; ny = 1 - nx; } else { nx /= n; ny /= n; }
  at.x = px < 0 ? -nx : nx; at.y = py < 0 ? -ny : ny;
}
/** How strongly a ray is bent at depth 0-1 of the rim: most at the edge, not at all inside. */
const bow = u => { u = clamp(u); return 1 - Math.sqrt(u * (2 - u)); };

/** A picture of directions. push(depth): px along the outward normal. */
function dirMap(w, h, r, push, res) {
  const W = Math.max(1, Math.round(w * res)), H = Math.max(1, Math.round(h * res)), c = document.createElement('canvas');
  c.width = W; c.height = H;
  const g = c.getContext('2d'), img = g.createImageData(W, H), d = img.data;
  let max = .01;
  for (let i = 0; i <= 200; i++) max = Math.max(max, Math.abs(push(i / 200 * Math.min(w, h) / 2)));
  for (let y = 0, i = 0; y < H; y++) for (let x = 0; x < W; x++, i += 4) {
    field((x + .5) / res - w / 2, (y + .5) / res - h / 2, w / 2, h / 2, r);
    const deep = Math.max(0, -at.d), p = push(deep) / max;
    d[i] = 127.5 + 127.5 * p * at.x; d[i + 1] = 127.5 + 127.5 * p * at.y; d[i + 2] = 128; d[i + 3] = 255;
  }
  g.putImageData(img, 0, 0);
  return { href: c.toDataURL(), scale: 2 * max };
}

/** Where the clear rim of a panel lies: solid at the edge, gone at the depth `rim`. */
function edgeBand(w, h, r, rim, res) {
  const W = Math.max(1, Math.round(w * res)), H = Math.max(1, Math.round(h * res)), c = document.createElement('canvas');
  c.width = W; c.height = H;
  const g = c.getContext('2d'), img = g.createImageData(W, H);
  for (let y = 0, i = 3; y < H; y++) for (let x = 0; x < W; x++, i += 4) { field((x + .5) / res - w / 2, (y + .5) / res - h / 2, w / 2, h / 2, r); img.data[i] = 255 * (1 - clamp(-at.d / rim) ** 1.6); }
  g.putImageData(img, 0, 0);
  return c.toDataURL();
}

// ---- Words on clear glass: no veil lies over what is behind. What is dark enough for white words stays as it is, and only what is too
// bright is held back, along a soft curve and with its colour kept. On the light theme the other way round, for dark words.
const KNEE = .12, MOST = { dark: .27, light: .24 }; // up to KNEE nothing changes; nothing comes further than MOST from the dark (or light) end
const held = y => (y <= KNEE ? y : KNEE + (MOST[tone()] - KNEE) * (1 - Math.exp((KNEE - y) / (MOST[tone()] - KNEE))));
const tone = () => (document.body.classList.contains('theme-light') ? 'light' : 'dark');
const RANGE = .75, STEPS = [...Array(33).keys()].map(i => i / 32);
/** The end of a panel's filter: `from` made calm enough for words, by laying it thinner over black (white on the light theme) the brighter
 *  (darker) it is. Every step has one input and one use: what is used twice, the graphics card works out twice. */
function calmParts(from) {
  const light = tone() === 'light', k = light ? RANGE : -RANGE;
  const table = STEPS.map(a => { const y = Math.min(1, (1 - a) / RANGE); return (y ? held(y) / y : 1).toFixed(4); }).join(' ');
  return [node('feColorMatrix', { in: from, values: `1 0 0 0 0 0 1 0 0 0 0 0 1 0 0 ${.2126 * k} ${.7152 * k} ${.0722 * k} 0 ${light ? 1 - RANGE : 1}` }),
    node('feComponentTransfer', { result: 'thin' }, node('feFuncA', { type: 'table', tableValues: table })),
    node('feFlood', { 'flood-color': light ? '#fff' : '#000', result: 'ground' }), node('feComposite', { in: 'thin', in2: 'ground', operator: 'over' })];
}
const CLEAR = { clear: .35, frosted: 2.2 }; // "Kejernihan kaca": how much softer or sharper than usual the page behind is seen
const frost = s => (s < 72 ? 3.5 : 7) * (CLEAR[state.settings.glassBlur] ?? 1); // the menu's capsule and the small ones at the top; what carries words
/** A panel: softly frosted in the middle and clear along the rim, where it looks inwards, so what passes the edge is seen to bend. A small
 *  panel is clearer than a large one. */
function panelGlass(w, h, r) {
  const s = Math.min(w, h), rim = Math.min(s / 3.2, 26), look = Math.min(s * .4, 44), res = clamp(200 / Math.max(w, h), .25, .5);
  return filterFor(['panel', tone(), frost(s), w, h, r], w, h, () => {
    const map = dirMap(w, h, r, d => -look * bow(d / rim), res), band = node('feImage', { href: edgeBand(w, h, r, rim, res), x: 0, y: 0, width: w, height: h, preserveAspectRatio: 'none', result: 'band' });
    // The bend squeezes the page together at the rim: without this blur a thin line behind it breaks up into dots.
    return [node('feGaussianBlur', { in: 'SourceGraphic', stdDeviation: 2.4, result: 'src' }), picture(map.href, w, h), band,
      bent('src', map.scale), node('feComposite', { in2: 'band', operator: 'in', result: 'edge' }), node('feGaussianBlur', { in: 'SourceGraphic', stdDeviation: frost(s), result: 'frost' }),
      node('feComposite', { in: 'edge', in2: 'frost', operator: 'over', result: 'seen' }), ...calmParts('seen')];
  });
}
/** The same glass without its rim: while a panel changes its size, and where the lens is switched off. */
const plainGlass = () => filterFor(['plain', tone(), frost(100)], 4096, 2304, () => [node('feGaussianBlur', { in: 'SourceGraphic', stdDeviation: frost(100), result: 'seen' }), ...calmParts('seen')]);
/** A clear drop: things in it look a little smaller and fold back at the very rim. It never looks past its own edge. `zoom`: how much larger than w x h it is shown. */
function drop(name, w, h, r, [far, fold, rim], zoom = 1) {
  const H = h * zoom, mid = bow(H / 72);
  return filterFor([name, w, h, r], w, h, () => {
    const map = dirMap(w, h, r, d => { d *= zoom; return Math.min(d * .85 - .4, H * far * (bow(d / 36) - mid) - H * fold * bow(d / (H * rim))) / zoom; }, w > 130 ? 1 : 2);
    return [node('feGaussianBlur', { in: 'SourceGraphic', stdDeviation: .4 / zoom, result: 'src' }), picture(map.href, w, h), bent('src', map.scale)];
  });
}
/** The drop over a tab group, and the knob of a slider or a switch. The drop passes over words: without a fold, which showed letters and lines twice. */
export const dropGlass = (w, h, r) => drop('drop', w, h, r, [.035, 0, .1]);
/** Glass in the shape of letters (glass-clock.js, stage-glass.js), from a map that is already drawn. One at a time of each `name`: the time changes and the old one goes. */
export function lettersGlass(w, h, map, scale, name = 'letters') {
  const id = `lens-${name}`, old = made.get(id);
  if (old) { old.id = ''; made.delete(id); setTimeout(() => old.remove(), 600); }
  fitted.set(name, `url(#${id})`);
  return filterFor([name], w, h, () => [node('feGaussianBlur', { in: 'SourceGraphic', stdDeviation: 1.6, result: 'src' }), picture(map, w, h), bent('src', scale)]);
}
const knobGlass = (w, h) => drop('knob', w, h, h / 2, [.2, .24, .16], 1.4);

const panels = new WeakMap(); // panel → the size its glass is made for, and the timer of its next fit
const sized = new ResizeObserver(all => { for (const { target } of all) {
  const fit = panels.get(target);
  if (!target.offsetWidth) continue; // closed: it comes back at the size it had
  if (!fit.w) { fitPanel(target); continue; }
  if (fit.w === target.offsetWidth && fit.h === target.offsetHeight) continue; // a sheet filled right after it opened comes here for the first time with another size
  clearTimeout(fit.timer);
  target.style.removeProperty('--lens'); // plain frost while the size changes: a filter covers one size only
  fit.timer = setTimeout(fitPanel, 120, target);
} });
function fitPanel(el) {
  const w = el.offsetWidth, h = el.offsetHeight;
  panels.set(el, { w, h, timer: 0 });
  if (fx.lens && w > 1 && h > 1) el.style.setProperty('--lens', panelGlass(w, h, Math.min(parseFloat(getComputedStyle(el).borderTopLeftRadius) || 0, w / 2, h / 2)));
  else el.style.removeProperty('--lens');
}
/** Keeps the refraction of a .glass panel fitted to its size (--lens, used in glass.css). */
export function glassPanel(el) { fitPanel(el); sized.observe(el); }

const knobs = () => { for (const [name, w, h] of [['--knob', 30, 22], ['--thumb', 30, 20]]) {
  const lens = fx.liquid ? knobGlass(w, h) : 'none';
  fitted.set(name, lens); document.body.style.setProperty(name, lens);
} };
const plain = () => { if (fx.frost) { const url = plainGlass(); fitted.set('plain', url); document.body.style.setProperty('--plain', url); } else document.body.style.removeProperty('--plain'); };
export const refit = () => { plain(); for (const el of document.querySelectorAll('.glass')) if (panels.has(el)) fitPanel(el); }; // the theme decides the tone
on('perf', () => { knobs(); refit(); });
