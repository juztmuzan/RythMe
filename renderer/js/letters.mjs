// Letters as pieces of glass: how far each pixel lies from their edge gives the bevel, how it bends what lies behind it, and its light.
// Only numbers, no page: the clock works it out where it stands, the lyrics beside the page (glass-worker.js).

/** Distance to the nearest empty pixel, exactly (Felzenszwalb and Huttenlocher). */
function depths(alpha, w, h) {
  const far = 1e9, f = new Float64Array(w * h), n = Math.max(w, h), v = new Int32Array(n), z = new Float64Array(n + 1), line = new Float64Array(n);
  for (let i = 0; i < f.length; i++) f[i] = alpha[i * 4 + 3] > 127 ? far : 0;
  const pass = (start, step, len) => {
    for (let i = 0; i < len; i++) line[i] = f[start + i * step];
    let k = 0; v[0] = 0; z[0] = -far; z[1] = far;
    for (let q = 1; q < len; q++) {
      let s;
      do { const p = v[k]; s = (line[q] + q * q - line[p] - p * p) / (2 * q - 2 * p); } while (s <= z[k] && --k >= 0);
      v[++k] = q; z[k] = s; z[k + 1] = far;
    }
    for (let q = 0, j = 0; q < len; q++) { while (z[j + 1] < q) j++; const p = v[j]; f[start + q * step] = (q - p) ** 2 + line[p]; }
  };
  for (let x = 0; x < w; x++) pass(x, w, h);
  for (let y = 0; y < h; y++) pass(y * w, 1, w);
  // The root, and a little smoother than pixels are
  let d = Float32Array.from(f, Math.sqrt);
  for (let n = 0; n < 2; n++) { const s = d.slice(); for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) { const i = y * w + x; if (d[i]) s[i] = (4 * d[i] + 2 * (d[i - 1] + d[i + 1] + d[i - w] + d[i + w]) + d[i - w - 1] + d[i - w + 1] + d[i + w - 1] + d[i + w + 1]) / 16; } d = s; }
  return d;
}

/** How large a bend map is drawn, as the side of a square with as many pixels. The browser prepares the map anew for every frame, at a cost
 *  per pixel, and it is smooth: a small one bends just as well (measured 2026-12-31: a fifth of the time). */
export const MAP = 340;

/** Clear glass: a flat, even body whose edge bends what lies behind it, with a hair of light all the way around, brightest where the lamp
 *  stands (top left) and where its light leaves again (bottom right). Nothing is darkened: shading made it look like embossed plastic.
 *  `px`: the letters' pixels. rim: how wide the bending edge is, k: pixels per CSS px, thin: only the outline.
 *  Returns the bend map (128 = straight on) and the light, both as RGBA. */
export function pane(px, w, h, { rim, k, thin = false }) {
  const d = depths(px, w, h), m = new Uint8ClampedArray(w * h * 4), s = new Uint8ClampedArray(w * h * 4);
  for (let y = 0, i = 0; y < h; y++) for (let X = 0; X < w; X++, i++) {
    const o = i * 4, deep = d[i], a = px[o + 3] / 255;
    m[o] = m[o + 1] = m[o + 2] = 128; m[o + 3] = 255;
    if (!a || !y || !X || y === h - 1 || X === w - 1) continue;
    let nx = d[i - 1] - d[i + 1], ny = d[i - w] - d[i + w]; // outwards
    const len = Math.hypot(nx, ny) || 1, t = Math.min(1, deep / rim), bend = (1 - Math.sqrt(1 - (1 - t) ** 2)) * Math.min(1, len);
    nx /= len; ny /= len;
    m[o] = 128 - 127 * bend * nx; m[o + 1] = 128 - 127 * bend * ny;
    const line = Math.exp(-(((deep - .9 * k) / (.8 * k)) ** 2)), faces = Math.abs(nx * .6 + ny * .8);
    s[o] = s[o + 1] = s[o + 2] = 255;
    s[o + 3] = 255 * a * Math.min(1, thin ? line : line * (.55 + .45 * faces ** 1.5) + .2 * (1 - t) ** 2);
  }
  return { map: m, light: s };
}
