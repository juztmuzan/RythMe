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
  for (let y = 0; y < h; y++) { let sum = 0, n = 0; for (let x = -r; x < w; x++) { if (x + r < w) { sum += src[y * w + x + r]; n++; } if (x - r - 1 >= 0) { sum -= src[y * w + x - r - 1]; n--; } if (x >= 0) tmp[y * w + x] = sum / n; } }
  for (let x = 0; x < w; x++) { let sum = 0, n = 0; for (let y = -r; y < h; y++) { if (y + r < h) { sum += tmp[(y + r) * w + x]; n++; } if (y - r - 1 >= 0) { sum -= tmp[(y - r - 1) * w + x]; n--; } if (y >= 0) out[y * w + x] = sum / n; } }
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
export function fromPerson(photo, { data: seen, w: sw, h: sh }) {
  const { w, h, data } = photo, k = Math.min(1, 560 / Math.max(w, h)), mw = Math.max(1, Math.round(w * k)), mh = Math.max(1, Math.round(h * k)), r = 7;
  const light = new Float32Array(w * h);
  for (let i = 0; i < light.length; i++) light[i] = (data[i * 4] * .3 + data[i * 4 + 1] * .59 + data[i * 4 + 2] * .11) / 255;
  const I = between(light, w, h, mw, mh), P = between(seen, sw, sh, mw, mh), times = (a, b) => a.map((v, i) => v * b[i]);
  const mI = box(I, mw, mh, r), mP = box(P, mw, mh, r), mII = box(times(I, I), mw, mh, r), mIP = box(times(I, P), mw, mh, r);
  const a = mI.map((m, i) => (mIP[i] - m * mP[i]) / (mII[i] - m * m + .0025)), b = mP.map((m, i) => m - a[i] * mI[i]);
  const A = between(box(a, mw, mh, r), mw, mh, w, h), B = between(box(b, mw, mh, r), mw, mh, w, h), mask = alphaOf(photo);
  for (let i = 0; i < mask.length; i++) { const t = Math.min(1, Math.max(0, (A[i] * light[i] + B[i] - .3) / .45)); mask[i] = Math.min(mask[i], t * t * (3 - 2 * t) * 255); }
  return withoutCrumbs(mask, w, h);
}

/** Tap on a part: what is there goes, what is gone comes back, as far as the tapped colour reaches. */
export function tap(photo, mask, x, y) {
  const { w, h, data } = photo, at = y * w + x, own = data.slice(at * 4, at * 4 + 3), back = mask[at] < KEPT, out = mask.slice();
  const part = flood(w, h, [at], i => apart(data, i * 4, own) <= TAPPED);
  for (let i = 0; i < out.length; i++) if (part[i]) out[i] = back ? data[i * 4 + 3] : 0;
  return out;
}

/** Keep only what is inside the loop [[x, y], …]. A loop around something that was gone brings it back. */
export function lasso(photo, mask, loop) {
  const { w, h, data } = photo, inside = new Uint8Array(w * h);
  for (let y = 0; y < h; y++) {
    const cuts = [];
    for (let i = 0, j = loop.length - 1; i < loop.length; j = i++) { const [ax, ay] = loop[i], [bx, by] = loop[j]; if ((ay > y + .5) !== (by > y + .5)) cuts.push((bx - ax) * (y + .5 - ay) / (by - ay) + ax); }
    cuts.sort((a, b) => a - b);
    for (let i = 0; i + 1 < cuts.length; i += 2) for (let x = Math.max(0, Math.ceil(cuts[i] - .5)); x < Math.min(w, cuts[i + 1] - .5); x++) inside[y * w + x] = 1;
  }
  let area = 0, there = 0;
  for (let i = 0; i < inside.length; i++) if (inside[i]) { area++; if (mask[i] >= KEPT) there++; }
  if (!area) return mask;
  const empty = there < area * .02, out = new Uint8Array(w * h);
  for (let i = 0; i < out.length; i++) if (inside[i]) out[i] = empty ? data[i * 4 + 3] : mask[i];
  return soften(out, w, h);
}

/** A stroke of the brush. It takes away, or brings back when it starts where the photo is gone. */
export function stroke(photo, mask, x, y) {
  const { w, h, data } = photo, before = mask.slice(), done = new Uint8Array(w * h);
  const inPhoto = x >= 0 && y >= 0 && x < w && y < h, back = inPhoto && mask[Math.floor(y) * w + Math.floor(x)] < KEPT;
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

/** The finished cut-out. Pixels of the edge still hold some of the old background: they take the colour of the
 *  solid ones beside them, so that no pale rim is left. */
export function finish(photo, mask) {
  const { w, h, data } = photo, out = new Uint8ClampedArray(data), known = new Uint8Array(w * h);
  let edge = [];
  for (let i = 0; i < known.length; i++) { out[i * 4 + 3] = mask[i]; if (mask[i] >= 250) known[i] = 1; else if (mask[i]) edge.push(i); }
  for (let round = 0; round < 4 && edge.length; round++) {
    const left = [], solved = [];
    for (const i of edge) {
      const x = i % w, y = (i - x) / w; let n = 0, r = 0, g = 0, b = 0;
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) { const X = x + dx, Y = y + dy, j = Y * w + X; if (X < 0 || Y < 0 || X >= w || Y >= h || !known[j]) continue; n++; r += out[j * 4]; g += out[j * 4 + 1]; b += out[j * 4 + 2]; }
      if (n) solved.push([i, r / n, g / n, b / n]); else left.push(i);
    }
    for (const [i, r, g, b] of solved) { out[i * 4] = r; out[i * 4 + 1] = g; out[i * 4 + 2] = b; known[i] = 1; }
    edge = left;
  }
  return out;
}
