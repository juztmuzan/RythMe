// The weather of "Lirik hidup" (imagery.mjs): rain, embers, snow, stars, petals, waves or rays of light behind the letters. Every piece
// is a function of the weather's own clock, so nothing has to be kept. All of it in the song's one colour and white. Nothing is drawn, and
// nothing costs anything, while no word has called.
import { fx } from './perf.mjs';
import { moves } from './motion.js';
import { REACH } from './stage-camera.js';

const TAU = Math.PI * 2, IN = 1.1, OUT = 2.2; // seconds to come and to go
const frac = x => x - Math.floor(x);
/** The same number for the same piece, always. */
const seed = (i, k) => frac(Math.sin(i * 127.1 + k * 311.7) * 43758.5453);
const page = (w, h, draw) => { const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d'), w, h); return c; };
const rgb = (c, a = 1) => `rgba(${c.map(Math.round).join(', ')}, ${a})`;
const blend = (a, b, k) => a.map((v, i) => v + (b[i] - v) * k);
const WHITE = [255, 255, 255];

/** The pieces, painted once for each colour. */
function paint(hue) {
  const pale = blend(hue, WHITE, .62), soft = blend(hue, WHITE, .3);
  const ball = (r, stops) => page(r * 2, r * 2, g => { const f = g.createRadialGradient(r, r, 0, r, r, r); for (const [at, c] of stops) f.addColorStop(at, c); g.fillStyle = f; g.fillRect(0, 0, r * 2, r * 2); });
  const petal = blur => page(96, 96, g => {
    g.filter = blur ? `blur(${blur}px)` : 'none'; g.translate(48, 48);
    const f = g.createLinearGradient(0, -34, 0, 34); f.addColorStop(0, rgb(blend(hue, WHITE, .72))); f.addColorStop(.55, rgb(soft)); f.addColorStop(1, rgb(blend(hue, [40, 20, 30], .22)));
    g.fillStyle = f; g.beginPath(); g.moveTo(0, 34); g.bezierCurveTo(-34, 14, -26, -28, -5, -33); g.quadraticCurveTo(0, -24, 5, -33); g.bezierCurveTo(26, -28, 34, 14, 0, 34); g.fill();
    g.strokeStyle = rgb(WHITE, .28); g.lineWidth = 1.2; g.beginPath(); g.moveTo(0, 30); g.quadraticCurveTo(3, 0, 0, -20); g.stroke();
  });
  return {
    drop: page(4, 128, (g, w, h) => { const f = g.createLinearGradient(0, 0, 0, h); f.addColorStop(0, rgb(pale, 0)); f.addColorStop(.75, rgb(pale, .55)); f.addColorStop(1, rgb(WHITE)); g.fillStyle = f; g.fillRect(1, 0, 2, h); }),
    spark: ball(32, [[0, rgb(WHITE)], [.12, rgb(blend(hue, WHITE, .7))], [.3, rgb(hue, .42)], [1, rgb(hue, 0)]]),
    flake: ball(32, [[0, rgb(WHITE)], [.42, rgb(blend(hue, WHITE, .9), .9)], [1, rgb(pale, 0)]]),
    haze: ball(128, [[0, rgb(hue, .6)], [.5, rgb(hue, .2)], [1, rgb(hue, 0)]]),
    tail: page(256, 8, (g, w, h) => { const f = g.createLinearGradient(0, 0, w, 0); f.addColorStop(0, rgb(pale, 0)); f.addColorStop(1, rgb(WHITE)); g.fillStyle = f; g.beginPath(); g.moveTo(0, h / 2); g.lineTo(w - 3, h / 2 - 2); g.arc(w - 4, h / 2, 2, -Math.PI / 2, Math.PI / 2); g.fill(); }),
    ray: page(128, 256, (g, w, h) => {
      const f = g.createLinearGradient(0, 0, w, 0); f.addColorStop(0, rgb(pale, 0)); f.addColorStop(.5, rgb(pale, .8)); f.addColorStop(1, rgb(pale, 0)); g.fillStyle = f; g.fillRect(0, 0, w, h);
      g.globalCompositeOperation = 'destination-in'; const v = g.createLinearGradient(0, 0, 0, h); v.addColorStop(0, '#000'); v.addColorStop(1, 'transparent'); g.fillStyle = v; g.fillRect(0, 0, w, h);
    }),
    tongue: page(96, 256, (g, w, h) => { // a flame: hot at the foot, thin at the tip
      g.filter = 'blur(7px)';
      for (const [wide, tall, c, a] of [[.8, .92, hue, .5], [.52, .7, blend(hue, WHITE, .3), .55], [.26, .44, blend(hue, WHITE, .75), .7]]) {
        const f = g.createLinearGradient(0, h * (1 - tall), 0, h); f.addColorStop(0, rgb(c, 0)); f.addColorStop(.6, rgb(c, a)); f.addColorStop(.8, rgb(c, a * .7)); f.addColorStop(1, rgb(c, 0)); g.fillStyle = f;
        const x = w / 2, r = w * wide / 2 * .8, y = h * (1 - tall); g.beginPath(); g.moveTo(x, y); g.bezierCurveTo(x + r * .25, y + h * tall * .4, x + r, h * .72, x + r * .8, h); g.lineTo(x - r * .8, h); g.bezierCurveTo(x - r, h * .72, x - r * .1, y + h * tall * .45, x, y); g.fill();
      }
    }),
    petal: [petal(0), petal(3)], hue, pale,
  };
}

/** One painter for each weather: (g, pieces, tau, strength, { W, H, near }). near(d) moves the page to where a layer at depth d (1 in front) is. */
const SKY = {
  rain(g, p, t, k, { W, H, near }) {
    const slant = .13, fall = i => { const d = .3 + .7 * seed(i, 1); return [d, 1.15 + 1.35 * d]; };
    for (let i = 0; i < 300; i++) {
      const [d, v] = fall(i), long = (.035 + .1 * d) * H, y = frac(seed(i, 2) + t * v / 1.3) * 1.3 * H - long, x = (seed(i, 3) * 1.25 - .02) * W - y * slant;
      if (seed(i, 6) > k * 1.05) continue; // it begins with a few drops
      near(d, x, y); g.transform(1, 0, -slant, 1, 0, 0);
      g.globalAlpha = k * (.13 + .42 * d * d); g.drawImage(p.drop, 0, 0, 1.6 + 2.2 * d, long);
    }
    for (let i = 0; i < 34; i++) { // where it lands
      const life = frac(seed(i, 7) + t * 1.7), n = Math.floor(seed(i, 7) + t * 1.7), d = .4 + .6 * seed(i + n * 41, 8), r = (.006 + .022 * d) * H * life ** .6;
      near(d, seed(i + n * 41, 9) * W, (.84 + .15 * d) * H);
      g.globalAlpha = k * (1 - life) ** 1.6 * .55; g.strokeStyle = rgb(p.pale); g.lineWidth = 1.2; g.beginPath(); g.ellipse(0, 0, r, r * .27, 0, 0, TAU); g.stroke();
    }
  },
  fire(g, p, t, k, { W, H, near, floor }) {
    g.globalCompositeOperation = 'lighter';
    for (let i = 0; i < 9; i++) { near(.4, (i + .5) / 9 * W, (1.02 - floor) * H); const s = H * (.42 + .1 * Math.sin(t * (1.6 + seed(i, 1)) + i * 2)); g.globalAlpha = k * (.42 + .12 * Math.sin(t * 2.3 + i * 1.7)); g.drawImage(p.haze, -s * .8, -s * .62, s * 1.6, s * 1.24); }
    for (let i = 0; i < 44; i++) { // the fire itself stays low, under the words
      const d = .3 + .5 * seed(i, 21), beat = .62 + .24 * Math.sin(t * (3.1 + 3 * seed(i, 22)) + i * 2.6) + .14 * Math.sin(t * (7 + 4 * seed(i, 23)) + i), long = H * (.13 + .2 * seed(i, 24)) * beat * k, wide = H * (.06 + .06 * seed(i, 25));
      near(d, (i + .5 + .8 * (seed(i, 26) - .5)) / 44 * W, (1.03 - floor) * H); g.transform(1, 0, Math.sin(t * (1.3 + seed(i, 27)) + i) * .16, 1, 0, 0);
      g.globalAlpha = k * (.34 + .3 * beat); g.drawImage(p.tongue, -wide / 2, -long, wide, long);
    }
    for (let i = 0; i < 170; i++) {
      const d = .25 + .75 * seed(i, 1) ** 1.6, v = .1 + .2 * seed(i, 2), up = frac(seed(i, 3) + t * v), sway = Math.sin(t * (1 + seed(i, 4) * 1.6) + i) * .02 + Math.sin(t * .5 + i * 2.1) * .035 * up;
      const flick = .55 + .45 * Math.sin(t * (7 + 9 * seed(i, 5)) + i * 3), s = (.008 + .026 * d) * H * (1.15 - .75 * up);
      near(d, (seed(i, 6) * 1.1 - .05) * W + sway * H, (1.04 - up * (.55 + .55 * seed(i, 7))) * H);
      g.globalAlpha = k * flick * Math.min(1, up * 9) * (1 - up) ** 1.1; g.drawImage(p.spark, -s, -s * 1.25, s * 2, s * 2.5);
    }
  },
  snow(g, p, t, k, { W, H, near }) {
    for (let i = 0; i < 170; i++) {
      const d = .15 + .85 * seed(i, 1) ** 2.2, y = frac(seed(i, 2) + t * (.035 + .085 * d)) * 1.14 - .07, s = (.0022 + .011 * d) * H;
      near(d, (frac(seed(i, 3) + t * .008 * d) * 1.1 - .05) * W + (Math.sin(t * (.5 + seed(i, 4)) + i) * .014 + Math.sin(t * .23 + i) * .02) * H, y * H);
      g.globalAlpha = k * (.8 - .42 * d) * Math.min(1, k * 1.8 * (.5 + seed(i, 5))); g.drawImage(p.flake, -s, -s, s * 2, s * 2);
    }
  },
  stars(g, p, t, k, { W, H, near }) {
    g.globalCompositeOperation = 'lighter';
    for (let i = 0; i < 230; i++) {
      const d = .12 + .55 * seed(i, 1) ** 2, big = i % 19 === 0, x = seed(i, 2), y = seed(i, 3) ** 1.35 * .92, tw = .5 + .5 * Math.sin(t * (.7 + 2.6 * seed(i, 4)) + i * 2.4), s = (big ? .011 : .0024 + .0036 * d) * H * (.75 + .35 * tw);
      const born = Math.min(1, Math.max(0, k * 2 - seed(i, 5))); // they come out one after the other
      if (!born) continue;
      near(d, x * W, y * H); g.globalAlpha = born * (1 - y * .55) * (.3 + .7 * tw); g.drawImage(p.spark, -s, -s, s * 2, s * 2);
      if (big) { g.globalAlpha *= .55; for (const a of [0, 1]) g.drawImage(p.flake, a ? -s * .06 : -s * 2, a ? -s * 2 : -s * .06, a ? s * .12 : s * 4, a ? s * 4 : s * .12); }
    }
    for (const j of [0, 1]) { // now and then one falls
      const n = Math.floor(t / 2.7 + j * .47), life = frac(t / 2.7 + j * .47) * 2.7 / .85, i = n * 7 + j * 131;
      if (life > 1 || n + j < 1) continue;
      const go = 1 - (1 - life) ** 2, turn = .38 + .3 * seed(i, 2), long = H * .34, from = [(.08 + .7 * seed(i, 3)) * W, (.03 + .28 * seed(i, 4)) * H];
      near(.5, from[0] + Math.cos(turn) * go * H * .62, from[1] + Math.sin(turn) * go * H * .62); g.rotate(turn);
      g.globalAlpha = k * Math.sin(Math.PI * life) ** .7; g.drawImage(p.tail, -long, -2.4, long, 4.8);
    }
  },
  petals(g, p, t, k, { W, H, near }) { drift(g, p.petal, 84, t, k, W, H, near); },
  sea(g, p, t, k, { W, H, near }) {
    const rise = 1 - (1 - k) ** 2;
    for (let n = 0; n < 5; n++) {
      const d = .25 + n * .18, base = H * (1.06 - rise * (.335 - n * .05)), high = H * (.009 + .008 * n), y = x => base + Math.sin(x / H * (5.2 - n * .55) + t * (.55 + n * .13) * (n % 2 ? 1 : -1) + n * 2) * high + Math.sin(x / H * (11 - n) - t * .9 + n) * high * .4;
      near(d, 0, 0);
      const f = g.createLinearGradient(0, base - high * 1.5, 0, base + H * .34);
      f.addColorStop(0, rgb(blend(p.hue, WHITE, .25), .3)); f.addColorStop(.25, rgb(p.hue, .2)); f.addColorStop(1, rgb(blend(p.hue, [0, 0, 0], .6), .3));
      g.beginPath(); g.moveTo(-60, H * 1.1); for (let x = -60; x <= W + 60; x += 22) g.lineTo(x, y(x)); g.lineTo(W + 60, H * 1.1); g.closePath();
      g.globalAlpha = k; g.fillStyle = f; g.fill();
      g.beginPath(); for (let x = -60; x <= W + 60; x += 22) g[x < -59 ? 'moveTo' : 'lineTo'](x, y(x)); for (const [wide, a] of [[9, .05], [4, .09], [1.2, .2]]) { g.strokeStyle = rgb(p.pale, a); g.lineWidth = wide; g.stroke(); } // a soft crest
      g.globalCompositeOperation = 'lighter';
      for (let i = 0; i < 13; i++) { const a = frac(seed(i + n * 50, 1) + t * .012 * (n % 2 ? 1 : -1)) * W, on = Math.max(0, Math.sin(t * (1 + seed(i, 2)) + i * 2.7 + n)) ** 3, s = H * (.008 + .016 * seed(i, 4)); g.globalAlpha = k * on * .85; g.drawImage(p.spark, a - s * 2.6, y(a) - s * .35 + H * .012, s * 5.2, s * .9); }
      g.globalCompositeOperation = 'source-over';
    }
    g.globalCompositeOperation = 'lighter';
    for (let i = 0; i < 26; i++) { const up = frac(seed(i, 11) + t * (.05 + .07 * seed(i, 12))), s = H * (.003 + .006 * seed(i, 13)); near(.8, seed(i, 14) * W + Math.sin(t + i) * H * .01, H * (1.02 - up * .3 * rise)); g.globalAlpha = k * .3 * Math.sin(Math.PI * up); g.strokeStyle = rgb(p.pale); g.lineWidth = 1; g.beginPath(); g.arc(0, 0, s, 0, TAU); g.stroke(); }
  },
  light(g, p, t, k, { W, H, near }) {
    g.globalCompositeOperation = 'lighter';
    near(.2, W * .16, -H * .04); g.globalAlpha = k * .75; g.drawImage(p.haze, -H * .75, -H * .75, H * 1.5, H * 1.5);
    for (let i = 0; i < 9; i++) {
      const wide = H * (.1 + .16 * seed(i, 1)), long = H * (1.15 + .5 * seed(i, 2)), turn = -.98 + i * .125 + Math.sin(t * (.13 + .1 * seed(i, 3)) + i * 1.9) * .06;
      near(.3, W * .16, -H * .16); g.rotate(turn); g.globalAlpha = k * (.2 + .17 * Math.sin(t * (.35 + .4 * seed(i, 4)) + i * 2.3)); g.drawImage(p.ray, -wide / 2, 0, wide, long);
    }
    for (let i = 0; i < 70; i++) { const d = .2 + .8 * seed(i, 5) ** 2, s = (.0025 + .0065 * d) * H, on = .5 + .5 * Math.sin(t * (.5 + seed(i, 6)) + i * 3); near(d, (frac(seed(i, 7) + t * .008) * 1.1 - .05) * W, (frac(seed(i, 8) - t * .012 * (1 + d)) * 1.1 - .05) * H + Math.sin(t * .4 + i) * H * .012); g.globalAlpha = k * on * .62; g.drawImage(p.spark, -s, -s, s * 2, s * 2); }
  },
};
/** Petals that sail down, turning over: near ones are out of focus. */
function drift(g, [clear, soft], many, t, k, W, H, near) {
  for (let i = 0; i < many; i++) {
    const d = .18 + .82 * seed(i, 1) ** 1.5, v = .075 * (.55 + .75 * d), y = frac(seed(i, 2) + t * v) * 1.3 - .15, sway = Math.sin(t * (.55 + .5 * seed(i, 3)) + i * 2.1), s = .052 * H * (.35 + .95 * d);
    near(d, (frac(seed(i, 4) + t * .018 * (.4 + d)) * 1.2 - .1) * W + sway * H * .035, y * H + Math.cos(t * 1.1 + i) * H * .008);
    g.rotate(seed(i, 5) * TAU + t * (.25 + .5 * seed(i, 6)) * (i % 2 ? 1 : -1));
    g.scale(Math.cos(t * (.7 + seed(i, 7)) + i) * .8 + .25, 1);
    g.globalAlpha = k * (d > .72 ? .6 : .4 + .6 * d) * Math.min(1, k * 1.6 * (.5 + seed(i, 8)));
    g.drawImage(d > .72 ? soft : clear, -s / 2, -s / 2, s, s);
  }
}

export function stageWeather(canvas) {
  const g = canvas.getContext('2d'), eye = [0, 0];
  let W = 1, H = 1, pieces = null, colour = [150, 170, 210], playing = true, raf = 0, last = 0, floor = 0;
  let kind = null, wanted = null, k = 0, t = 0; // the weather on the stage, the one that is called for, how much there is of it, its clock
  const near = (d, x, y) => g.setTransform(1, 0, 0, 1, x - eye[0] * REACH[0] * H * d * 2, y - eye[1] * REACH[1] * H * d * 2);
  const draw = dt => {
    t += dt;
    const coming = wanted === kind && wanted; // another weather waits until this one has gone, which then goes faster
    k = coming ? Math.min(1, k + dt / IN) : Math.max(0, k - dt / (wanted ? OUT / 3 : OUT));
    if (!k && wanted && !coming) { kind = wanted; t = 0; k = .001; }
    g.setTransform(1, 0, 0, 1, 0, 0); g.globalAlpha = 1; g.globalCompositeOperation = 'source-over'; g.clearRect(0, 0, W, H);
    if (k) SKY[kind](g, pieces ??= paint(colour), t, k * k * (3 - 2 * k), { W, H, near, floor });
    else { kind = null; canvas.hidden = true; }
  };
  const step = now => {
    raf = 0;
    if (now - last >= 1000 / 60 - 3) { draw(Math.min(.1, (now - last) / 1000)); last = now; }
    if (kind && playing) raf = requestAnimationFrame(step);
  };
  const run = () => { if (!raf && playing && (kind || wanted)) { last = performance.now(); raf = requestAnimationFrame(step); } };
  const api = {
    /** The weather called for now, or null. */
    call(next) {
      if (next && (!moves() || !fx.moving)) next = null;
      if (next === wanted) return;
      wanted = next;
      if (next && !kind) { kind = next; t = 0; k = .001; canvas.hidden = false; api.size(); }
      run();
    },
    tint(css) { const c = new OffscreenCanvas(1, 1).getContext('2d'); c.fillStyle = css; c.fillRect(0, 0, 1, 1); colour = [...c.getImageData(0, 0, 1, 1).data.slice(0, 3)]; pieces = null; },
    /** The camera of the stage; while the song is paused the picture stands still and only this moves it. */
    lean(x, y) { eye[0] = x; eye[1] = y; if (kind && !raf) draw(0); },
    /** How much of the page, from below, people stand in front of: the fire burns behind them, not under them. */
    floor(f) { floor = f; },
    playing(p) { playing = p; run(); },
    size() { const w = canvas.clientWidth, h = canvas.clientHeight; if (w && h && (w !== W || h !== H)) { canvas.width = W = w; canvas.height = H = h; if (kind && !raf) draw(0); } },
    stop() { cancelAnimationFrame(raf); raf = 1; },
  };
  return api;
}
