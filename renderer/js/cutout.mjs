// Cutting a sticker out of a photo: arithmetic on pixels, nothing of the page. A photo is { w, h, data } with
// four bytes per pixel; a mask is one byte per pixel, 0 where the photo is gone and 255 where it stays.

const CLUSTER = 28;  // colours this close count as one
const NEAR = 50;     // a background pixel is this close to a colour of the border
const SHADE = 17;    // or this close to the pixel beside it, while still near enough (a gradient, a soft shadow)
const TAPPED = 55;   // what a tap takes along
const KEPT = 128;    // from here on a pixel counts as there

const apart = (d, i, c) => Math.hypot(d[i] - c[0], d[i + 1] - c[1], d[i + 2] - c[2]);

/** How much of a point is shown, from how sure the segmenter is of it. */
export const sure = v => { const t = Math.min(1, Math.max(0, (v - .3) / .45)); return t * t * (3 - 2 * t); };

export function alphaOf({ w, h, data }) {
  const out = new Uint8Array(w * h);
  for (let i = 0; i < out.length; i++) out[i] = data[i * 4 + 3];
  return out;
}

/** Places of all pixels on the border. */
function border(w, h) {
  const out = [];
  for (let x = 0; x < w; x++) out.push(x, (h - 1) * w + x);
  for (let y = 1; y < h - 1; y++) out.push(y * w, y * w + w - 1);
  return out;
}

/** Whether a picture comes without its background already. */
export function alreadyCut(photo) {
  const clear = i => photo.data[i * 4 + 3] < 250, edge = border(photo.w, photo.h), all = photo.w * photo.h;
  let n = 0;
  for (let i = 0; i < all; i++) if (clear(i)) n++;
  return n >= all / 64 || edge.filter(clear).length >= edge.length / 8;
}

/** The colours most of the border has, most common first: [[r, g, b, share]]. */
function borderColours({ w, h, data }) {
  const edge = border(w, h).filter(i => data[i * 4 + 3] >= KEPT), found = [];
  for (const i of edge) {
    const c = found.find(f => apart(data, i * 4, f.map(v => v / f[3])) <= CLUSTER);
    if (c) { c[0] += data[i * 4]; c[1] += data[i * 4 + 1]; c[2] += data[i * 4 + 2]; c[3]++; } else if (found.length < 48) found.push([data[i * 4], data[i * 4 + 1], data[i * 4 + 2], 1]);
  }
  return found.filter(f => f[3] >= edge.length / 16).sort((a, b) => b[3] - a[3]).slice(0, 6).map(([r, g, b, n]) => [r / n, g / n, b / n, n / edge.length]);
}
/** One colour all around: cutting by colour beats looking for a person. */
export const plainGround = photo => (borderColours(photo)[0]?.[3] ?? 0) >= .75;

const beside = (d, i, j) => Math.hypot(d[i] - d[j], d[i + 1] - d[j + 1], d[i + 2] - d[j + 2]);
/** Walk from `starts` over all neighbours that `take(place, from)` accepts, each at most once. */
function flood(w, h, starts, take, seen = new Uint8Array(w * h), stack = new Int32Array(w * h)) {
  let n = 0;
  const go = (i, from) => { if (!seen[i] && take(i, from)) { seen[i] = 1; stack[n++] = i; } };
  for (const i of starts) go(i, i);
  while (n) {
    const i = stack[--n], x = i % w;
    if (x) go(i - 1, i);
    if (x < w - 1) go(i + 1, i);
    if (i >= w) go(i - w, i);
    if (i < (h - 1) * w) go(i + w, i);
  }
  return seen;
}

/** Take away crumbs: pieces much smaller than the largest one. */
export function withoutCrumbs(mask, w, h) {
  const part = new Int32Array(w * h), sizes = [0], seen = new Uint8Array(w * h), stack = new Int32Array(w * h);
  for (let i = 0; i < mask.length; i++) {
    if (part[i] || mask[i] < 16) continue;
    const id = sizes.length; let n = 0;
    flood(w, h, [i], j => { if (mask[j] < 16) return false; part[j] = id; n++; return true; }, seen, stack);
    sizes.push(n);
  }
  const least = sizes.reduce((a, b) => Math.max(a, b)) / 200, out = mask.slice();
  for (let i = 0; i < out.length; i++) if (part[i] && sizes[part[i]] < least) out[i] = 0;
  return out;
}

/** Soften the edge of a hard mask by one pixel, inwards: the background never comes back. */
function soften(mask, w, h) {
  const out = mask.slice();
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const i = y * w + x;
    if (!mask[i]) continue;
    let sum = 0, n = 0;
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) { const X = x + dx, Y = y + dy; if (X >= 0 && Y >= 0 && X < w && Y < h) { sum += mask[Y * w + X]; n++; } }
    out[i] = Math.min(mask[i], sum / n);
  }
  return out;
}

/** Everything goes that hangs together with the border and has its colours. */
export function byColour(photo) {
  const { w, h, data } = photo, ground = borderColours(photo), mask = alphaOf(photo);
  if (!ground.length) return mask;
  const off = i => { let best = Infinity; for (const c of ground) best = Math.min(best, apart(data, i * 4, c)); return best; };
  const gone = flood(w, h, border(w, h), (i, from) => { const d = off(i); return d <= NEAR || (from !== i && d <= NEAR * 1.6 && beside(data, i * 4, from * 4) <= SHADE); });
  for (let i = 0; i < mask.length; i++) if (gone[i]) mask[i] = 0;
  return soften(withoutCrumbs(mask, w, h), w, h);
}

/** Mean over a square of `r` pixels to each side. */
function box(src, w, h, r) {
  const tmp = new Float32Array(w * h), out = new Float32Array(w * h);
  for (let y = 0; y < h; y++) {
    const at = y * w, first = Math.min(r, w), last = Math.max(first, w - r); let sum = 0, n = 0, x = 0;
    for (; n < first; n++) sum += src[at + n];
    const step = () => { if (x + r < w) { sum += src[at + x + r]; n++; } if (x > r) { sum -= src[at + x - r - 1]; n--; } tmp[at + x] = sum / n; };
    for (; x <= r && x < w; x++) step();
    for (; x < last; x++) { sum = sum + src[at + x + r] - src[at + x - r - 1]; tmp[at + x] = sum / n; }
    for (; x < w; x++) step();
  }
  const sums = new Float64Array(w); // the columns all at once, row after row: far quicker than one after the other
  for (let y = -r, n = 0; y < h; y++) {
    if (y + r < h) { const at = (y + r) * w; n++; for (let x = 0; x < w; x++) sums[x] += tmp[at + x]; }
    if (y - r - 1 >= 0) { const at = (y - r - 1) * w; n--; for (let x = 0; x < w; x++) sums[x] -= tmp[at + x]; }
    if (y >= 0) { const at = y * w; for (let x = 0; x < w; x++) out[at + x] = sums[x] / n; }
  }
  return out;
}
/** Read a small picture of numbers in between its points. */
function between(src, sw, sh, w, h) {
  const out = new Float32Array(w * h);
  for (let y = 0; y < h; y++) {
    const v = Math.min(sh - 1, Math.max(0, (y + .5) * sh / h - .5)), y0 = Math.floor(v), y1 = Math.min(sh - 1, y0 + 1), fy = v - y0;
    for (let x = 0; x < w; x++) {
      const u = Math.min(sw - 1, Math.max(0, (x + .5) * sw / w - .5)), x0 = Math.floor(u), x1 = Math.min(sw - 1, x0 + 1), fx = u - x0;
      out[y * w + x] = (src[y0 * sw + x0] * (1 - fx) + src[y0 * sw + x1] * fx) * (1 - fy) + (src[y1 * sw + x0] * (1 - fx) + src[y1 * sw + x1] * fx) * fy;
    }
  }
  return out;
}
/** A person as the segmenter sees them (`seen`: 0 to 1, small) as a mask for the whole photo. Its edges are
 *  drawn to those of the photo with a guided filter, worked out small and applied large. */
export const fromPerson = (photo, seen) => drawnTo(photo, seen, 560, 7, .3, .45);
/** The same with what a finer model sees: it has the edge and the hair already, so only little is moved. */
export const fromMatte = (photo, seen) => drawnTo(photo, seen, 1024, 3, .04, .9);
function drawnTo(photo, { data: seen, w: sw, h: sh }, most, r, from, span) {
  const { w, h, data } = photo, k = Math.min(1, most / Math.max(w, h)), mw = Math.max(1, Math.round(w * k)), mh = Math.max(1, Math.round(h * k));
  const light = new Float32Array(w * h);
  for (let i = 0; i < light.length; i++) light[i] = (data[i * 4] * .3 + data[i * 4 + 1] * .59 + data[i * 4 + 2] * .11) / 255;
  const I = between(light, w, h, mw, mh), P = between(seen, sw, sh, mw, mh), times = (a, b) => a.map((v, i) => v * b[i]);
  const mI = box(I, mw, mh, r), mP = box(P, mw, mh, r), mII = box(times(I, I), mw, mh, r), mIP = box(times(I, P), mw, mh, r);
  const a = mI.map((m, i) => (mIP[i] - m * mP[i]) / (mII[i] - m * m + .0025)), b = mP.map((m, i) => m - a[i] * mI[i]);
  const A = between(box(a, mw, mh, r), mw, mh, w, h), B = between(box(b, mw, mh, r), mw, mh, w, h), mask = alphaOf(photo);
  for (let i = 0; i < mask.length; i++) { const t = Math.min(1, Math.max(0, (A[i] * light[i] + B[i] - from) / span)); mask[i] = Math.min(mask[i], t * t * (3 - 2 * t) * 255); }
  return withoutCrumbs(mask, w, h);
}

/** Two views of a photo, point by point: how many points both have, only `a`, only `b`, or neither.
 *  `b` shows all of a photo, `a` the part [x, y, w, h] (0 to 1) of it. */
function compare(a, b, [x, y, w, h] = [0, 0, 1, 1]) {
  const n = { both: 0, a: 0, b: 0, neither: 0 }, at = (s, X, Y) => s.data[Math.min(s.h - 1, Math.floor(Y * s.h)) * s.w + Math.min(s.w - 1, Math.floor(X * s.w))] > .5;
  for (let v = 0; v < 128; v++) for (let u = 0; u < 128; u++) {
    const p = (u + .5) / 128, q = (v + .5) / 128, one = at(a, p, q), two = at(b, x + p * w, y + q * h);
    n[one ? (two ? 'both' : 'a') : two ? 'b' : 'neither']++;
  }
  return n;
}
/** How far two views mean the same thing, 0 to 1: the part both have, of what either has, and the same for what both leave out, or two
 *  that take in everything would agree. */
export function agree(a, b, part) {
  const n = compare(a, b, part), either = n.both + n.a + n.b;
  return either ? Math.min(n.both / either, n.neither / (n.neither + n.a + n.b || 1)) : 0;
}
/** How much of what `b` sees is in `a` too, 0 to 1. */
export function holds(a, b, part) { const n = compare(a, b, part); return n.both / (n.both + n.b || 1); }
/** A faint view made firm: what it is as sure of as it mostly is, counts as sure. */
export function firm({ data, w, h }) {
  let sum = 0, n = 0;
  for (const v of data) if (v > .5) { sum += v; n++; }
  return { data: n ? data.map(v => Math.min(1, v * n / sum)) : data, w, h };
}
/** How much of what is seen (more than `from`) is seen without a doubt, 0 to 1. */
export function clear({ data }, from) {
  let sure = 0, all = 0;
  for (const v of data) if (v > from) { all++; if (v > .9) sure++; }
  return sure / (all || 1);
}

/** Tap on a part: what is there goes, what is gone comes back, as far as the tapped colour reaches. `add` settles which of the two. */
export function tap(photo, mask, x, y, add) {
  const { w, h, data } = photo, at = y * w + x, own = data.slice(at * 4, at * 4 + 3), back = add ?? mask[at] < KEPT, out = mask.slice();
  const part = flood(w, h, [at], i => apart(data, i * 4, own) <= TAPPED);
  for (let i = 0; i < out.length; i++) if (part[i]) out[i] = back ? data[i * 4 + 3] : 0;
  return out;
}

/** What lies inside the loop [[x, y], …], as a mask. */
export function within({ w, h }, loop) {
  const inside = new Uint8Array(w * h);
  for (let y = 0; y < h; y++) {
    const cuts = [];
    for (let i = 0, j = loop.length - 1; i < loop.length; j = i++) { const [ax, ay] = loop[i], [bx, by] = loop[j]; if ((ay > y + .5) !== (by > y + .5)) cuts.push((bx - ax) * (y + .5 - ay) / (by - ay) + ax); }
    cuts.sort((a, b) => a - b);
    for (let i = 0; i + 1 < cuts.length; i += 2) for (let x = Math.max(0, Math.ceil(cuts[i] - .5)); x < Math.min(w, cuts[i + 1] - .5); x++) inside[y * w + x] = 255;
  }
  return inside;
}
/** Keep only what is inside the loop. A loop around something that was gone brings it back. */
export function lasso(photo, mask, loop) {
  const { w, h, data } = photo, inside = within(photo, loop);
  let area = 0, there = 0;
  for (let i = 0; i < inside.length; i++) if (inside[i]) { area++; if (mask[i] >= KEPT) there++; }
  if (!area) return mask;
  const empty = there < area * .02, out = new Uint8Array(w * h);
  for (let i = 0; i < out.length; i++) if (inside[i]) out[i] = empty ? data[i * 4 + 3] : mask[i];
  return soften(out, w, h);
}
/** Put the part `area` (a mask) to what is kept, or take it away. */
export function join({ w, h, data }, mask, area, add) {
  const part = soften(area, w, h), out = mask.slice();
  for (let i = 0; i < out.length; i++) if (part[i]) out[i] = add ? Math.max(out[i], Math.min(part[i], data[i * 4 + 3])) : Math.min(out[i], 255 - part[i]);
  return out;
}

/** A stroke of the brush. It takes away, or brings back when it starts where the photo is gone; `add` settles which. */
export function stroke(photo, mask, x, y, add) {
  const { w, h, data } = photo, before = mask.slice(), done = new Uint8Array(w * h);
  const inPhoto = x >= 0 && y >= 0 && x < w && y < h, back = add ?? (inPhoto && mask[Math.floor(y) * w + Math.floor(x)] < KEPT);
  /** One dab of `r` pixels; going over a place twice in one stroke changes nothing. Returns the part that changed. */
  const dab = (cx, cy, r) => {
    const x0 = Math.max(0, Math.floor(cx - r)), y0 = Math.max(0, Math.floor(cy - r)), x1 = Math.min(w, Math.ceil(cx + r) + 1), y1 = Math.min(h, Math.ceil(cy + r) + 1), soft = Math.max(.5, r * .25);
    for (let Y = y0; Y < y1; Y++) for (let X = x0; X < x1; X++) {
      const i = Y * w + X, much = Math.min(255, Math.max(0, (r - Math.hypot(X + .5 - cx, Y + .5 - cy)) / soft * 255));
      if (much <= done[i]) continue;
      done[i] = much;
      const to = back ? data[i * 4 + 3] : 0;
      mask[i] = Math.round(before[i] + (to - before[i]) * done[i] / 255);
    }
    return [x0, y0, x1, y1];
  };
  return { back, dab };
}

/** The part of a mask that holds anything: [x, y, width, height], or null. */
export function bounds(mask, w, h) {
  let x0 = w, y0 = h, x1 = -1, y1 = -1;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (mask[y * w + x] > 8) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; y1 = y; }
  return x1 < 0 ? null : [x0, y0, x1 - x0 + 1, y1 - y0 + 1];
}

/** The finished cut-out. Pixels of the edge, hair above all, still hold some of the old background. What the things on both sides
 *  look like nearby tells how much, and that is taken out again, so that no pale rim is left. Only around the edge. */
export function finish(photo, mask) {
  const { w, h, data } = photo, out = new Uint8ClampedArray(data), half = i => mask[i] && mask[i] < 250, R = Math.max(4, Math.round(Math.max(w, h) / 160));
  let x0 = w, y0 = h, x1 = -1, y1 = -1;
  for (let y = 0, i = 0; y < h; y++) for (let x = 0; x < w; x++, i++) { out[i * 4 + 3] = mask[i]; if (half(i)) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; y1 = y; } }
  if (x1 < 0) return out;
  // Only the part with the edge, and what counts for it.
  x0 = Math.max(0, x0 - R); y0 = Math.max(0, y0 - R);
  const W = Math.min(w, x1 + R + 1) - x0, H = Math.min(h, y1 + R + 1) - y0, n = W * H, at = new Int32Array(n), wf = new Float32Array(n), wb = new Float32Array(n), one = new Float32Array(n);
  // Sure points count far more than half-covered ones, which are used only where there are no others.
  for (let y = 0, j = 0; y < H; y++) for (let x = 0; x < W; x++, j++) { const i = at[j] = (y + y0) * w + x + x0, a = mask[i] / 255; wf[j] = (a >= .98 ? 1 : 0) + a * .002; wb[j] = (a <= .02 ? 1 : 0) + (1 - a) * .002; }
  const nf = box(wf, W, H, R), nb = box(wb, W, H, R);
  for (let c = 0; c < 3; c++) {
    for (let j = 0; j < n; j++) one[j] = data[at[j] * 4 + c] * wf[j];
    const F = box(one, W, H, R);
    for (let j = 0; j < n; j++) one[j] = data[at[j] * 4 + c] * wb[j];
    const B = box(one, W, H, R);
    for (let j = 0; j < n; j++) {
      const i = at[j];
      if (!half(i)) continue;
      const a = mask[i] / 255, f = F[j] / (nf[j] || 1), g = nb[j] ? B[j] / nb[j] : f;
      out[i * 4 + c] = f + a * (data[i * 4 + c] - a * f - (1 - a) * g); // the clamped array rounds and limits it
    }
  }
  return out;
}
