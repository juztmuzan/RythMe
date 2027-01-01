// "Suasana konser": the hall around the stage, moved by nothing but the sound. The people in front of it are a visualizer: each group of them hops
// with its own band, the bass in the middle and the high tones at the sides. In a quiet passage they stand still; when the song gets full their
// hands and lights go up (hear.mjs tells how full it is). The lamps above follow the bass, the voices and the high tones in pairs. Three canvases
// on one clock: the beams, soft and small, and the lamps, sharp, behind the letters; the people in front, below the words. All of it in the song's one colour and white.
import { fx } from './perf.mjs';
import { moves } from './motion.js';
import { BANDS, excite } from './hear.mjs';

const TAU = Math.PI * 2, FRAME = 1000 / 31, LAMPS = 6, ZONES = BANDS * 2;
const PEOPLE = 34, EACH = 6, MOST = 110;       // lights in the hall: to begin with, more for each time the song was played, and at most
const frac = x => x - Math.floor(x), clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
const seed = (i, k) => frac(Math.sin(i * 127.1 + k * 311.7) * 43758.5453);
const page = (w, h, draw) => { const c = document.createElement('canvas'); c.width = Math.max(1, Math.round(w)); c.height = Math.max(1, Math.round(h)); draw(c.getContext('2d'), c.width, c.height); return c; };
const rgb = (c, a = 1) => `rgba(${c.map(Math.round).join(', ')}, ${a})`, blend = (a, b, k) => a.map((v, i) => v + (b[i] - v) * k), WHITE = [255, 255, 255];
const near = (from, to, k) => from + (to - from) * k, step = (a, b, x) => { const k = clamp((x - a) / (b - a)); return k * k * (3 - 2 * k); };

/** The rows of people, from the back to the front: how high (parts of the canvas), how large, how many, how much light falls on them, how soft. */
const ROWS = [{ y: .5, size: .125, n: 104, lit: .4, blur: 0 }, { y: .68, size: .175, n: 70, lit: .38, blur: 0 }, { y: .9, size: .255, n: 38, lit: .26, blur: .7 }];
/** A cone of light in haze: an even middle, clear edges, streaks along it, gone at the floor. The same for every colour, so worked out once. */
let mask = null;
const cone = () => mask ??= page(400, 860, (g, bw, bh) => {
  const px = g.createImageData(bw, bh);
  for (let y = 0; y < bh; y++) {
    const v = y / bh, half = bw * (.018 + .43 * v), far = (1 - v) ** 1.35 / (1 + 2.2 * v);
    for (let x = Math.max(0, Math.floor(bw / 2 - half * 1.12)); x < Math.min(bw, bw / 2 + half * 1.12); x++) {
      const u = (x + .5 - bw / 2) / half, ray = .84 + .07 * Math.sin(u * 9 + 1.3) + .06 * Math.sin(u * 23 + .4) + .03 * Math.sin(u * 51);
      px.data[(y * bw + x) * 4 + 3] = 255 * far * (1 - step(.72, 1.1, Math.abs(u))) * ray * (.5 + .5 * Math.exp(-5 * u * u)) + Math.random() - .5; // the grain hides the steps between shades
    }
  }
  g.putImageData(px, 0, 0);
});
/** Lower in the middle, where the controls are. */
const dip = u => .16 * Math.exp(-(((u - .5) / .2) ** 2));

export function stageLive(rig, bridge, hall) {
  const back = rig.getContext('2d'), steel = bridge.getContext('2d'), front = hall.getContext('2d');
  let W = 0, H = 0, hue = [150, 160, 190], art = null, crowd = null, work = null, on = false, shown = false, over = false;
  let raf = 0, pause = 0, last = 0, t = 0, opened = 0, lights = PEOPLE, waves = [], next = excite(-19), heardAt = 0, full = 0, heat = 0, up = 0, bands = new Array(BANDS).fill(0), three = [0, 0, 0];
  const beat = new Float32Array(BANDS), lamp = [0, 0, 0];
  const lively = () => moves() && fx.moving, runs = () => shown && lively() && !over;

  /** Painted once for each colour and size, in small pieces between the frames: until the last one is done, the hall keeps its old colour. */
  const paint = function* () {
    const dot = hall.width / W; // pixels of the canvas for one of the page
    const pale = blend(hue, WHITE, .5), h = hall.height, w = hall.width;
    const ball = (r, stops) => page(r * 2, r * 2, g => { const f = g.createRadialGradient(r, r, 0, r, r, r); for (const [at, c] of stops) f.addColorStop(at, c); g.fillStyle = f; g.fillRect(0, 0, r * 2, r * 2); });
    const made = {
      beam: page(400, 860, (g, bw, bh) => {
        g.drawImage(cone(), 0, 0); g.globalCompositeOperation = 'source-in';
        const f = g.createLinearGradient(0, 0, 0, bh); f.addColorStop(0, rgb(blend(hue, WHITE, .62))); f.addColorStop(.53, rgb(hue)); g.fillStyle = f; g.fillRect(0, 0, bw, bh);
      }),
      head: page(256, 256, (g, s) => { // a moving lamp, seen from the hall: its body with cooling ribs, the ring and the lens
        const edge = blend(hue, WHITE, .45), metal = (x0, x1, a = 1) => { const f = g.createLinearGradient(x0, 0, x1, 0); for (const [at, k] of [[0, .3], [.12, .07], [.5, .15], [.88, .05], [1, .22]]) f.addColorStop(at, rgb(blend([6, 7, 11], edge, k), a)); return f; };
        g.translate(s / 2, s * .3);
        g.fillStyle = metal(-46, 46); g.beginPath(); g.moveTo(-34, -62); g.quadraticCurveTo(0, -78, 34, -62); g.lineTo(46, 34); g.quadraticCurveTo(46, 48, 38, 50); g.lineTo(-38, 50); g.quadraticCurveTo(-46, 48, -46, 34); g.closePath(); g.fill();
        g.strokeStyle = rgb(edge, .5); g.lineWidth = 2; g.stroke();
        for (let y = -48; y <= -8; y += 10) { g.strokeStyle = 'rgba(0, 0, 0, .75)'; g.lineWidth = 4; g.beginPath(); g.moveTo(-32, y); g.quadraticCurveTo(0, y - 7, 32, y); g.stroke(); g.strokeStyle = rgb(edge, .2); g.lineWidth = 1.4; g.beginPath(); g.moveTo(-32, y + 3); g.quadraticCurveTo(0, y - 4, 32, y + 3); g.stroke(); }
        g.fillStyle = metal(-54, 54); g.beginPath(); g.roundRect(-54, 40, 108, 26, 10); g.fill(); g.strokeStyle = rgb(edge, .6); g.lineWidth = 2; g.stroke();
        const f = g.createRadialGradient(0, 62, 2, 0, 62, 44); f.addColorStop(0, rgb(WHITE)); f.addColorStop(.5, rgb(blend(hue, WHITE, .7), .95)); f.addColorStop(1, rgb(hue, .35)); g.fillStyle = f; g.beginPath(); g.ellipse(0, 64, 42, 9, 0, 0, TAU); g.fill();
      }),
      yoke: page(256, 256, (g, s) => { // the arm it turns in, fixed to the bridge
        const edge = blend(hue, WHITE, .45); g.translate(s / 2, s * .3); g.lineCap = 'round';
        for (const [wide, colour] of [[15, rgb(blend([6, 7, 11], edge, .42))], [11, rgb([10, 11, 16])]]) { g.strokeStyle = colour; g.lineWidth = wide; g.beginPath(); g.moveTo(-60, 14); g.lineTo(-60, -44); g.quadraticCurveTo(-60, -74, -32, -74); g.lineTo(32, -74); g.quadraticCurveTo(60, -74, 60, -44); g.lineTo(60, 14); g.stroke(); }
        g.fillStyle = rgb([10, 11, 16]); g.beginPath(); g.roundRect(-26, -76, 52, 18, 4); g.fill(); g.fillStyle = rgb(edge, .3); g.fillRect(-26, -76, 52, 2);
      }),
      haze: page(256, 256, (g, s) => { const f = g.createRadialGradient(s / 2, s * .8, 0, s / 2, s * .8, s * .5); f.addColorStop(0, rgb(hue, .8)); f.addColorStop(.5, rgb(hue, .3)); f.addColorStop(1, rgb(hue, 0)); g.fillStyle = f; g.fillRect(0, 0, s, s); }),
      phone: page(48, 84, (g, pw, ph) => {
        g.fillStyle = 'rgb(8, 9, 13)'; g.beginPath(); g.roundRect(0, 0, pw, ph, 9); g.fill();
        const f = g.createLinearGradient(0, 0, pw, ph); f.addColorStop(0, rgb(WHITE)); f.addColorStop(.5, rgb(blend(hue, WHITE, .55))); f.addColorStop(1, rgb(blend(hue, WHITE, .2))); g.fillStyle = f; g.beginPath(); g.roundRect(4, 5, pw - 8, ph - 10, 5); g.fill();
      }),
      lamp: ball(128, [[0, rgb(WHITE)], [.14, rgb(blend(hue, WHITE, .8), .9)], [.3, rgb(hue, .34)], [1, rgb(hue, 0)]]),
      light: ball(96, [[0, rgb(WHITE)], [.1, rgb(WHITE)], [.17, rgb(blend(hue, WHITE, .55), .6)], [.5, rgb(hue, .2)], [1, rgb(hue, 0)]]),
    };
    const u = innerWidth / innerHeight / 1.78; // as many people as there is room for
    yield;
    const rows = [];
    for (const [r, row] of ROWS.entries()) {
      const n = Math.round(row.n * u), size = row.size * h, extra = Math.ceil(size), list = Array.from({ length: n }, (_, i) => {
        const at = (i + .5 + 1.2 * (seed(i, r + 1) - .5)) / n, s = size * (.84 + .32 * seed(i, r + 11)), side = seed(i, r + 61) < .5 ? -1 : 1, reach = .5 + .34 * seed(i, r + 71);
        return { at, s, side, zone: clamp(Math.floor(at * ZONES + (seed(i, r + 121) - .5) * .9), 0, ZONES - 1), y: (row.y + dip(at)) * h + (seed(i, r + 21) - .5) * size * .7, lean: (seed(i, r + 101) - .5) * .2, hair: seed(i, r + 81), both: seed(i, r + 111) < .3, hand: seed(i, r + 31) < (r === 2 ? .34 : .54) ? [side * s * (.26 + .24 * seed(i, r + 91)), -s * reach] : null };
      });
      /** An arm from the shoulder over the elbow to a hand: a phone, a fist or open fingers. */
      const arm = (g, p, side, hx, hy, phone) => {
        const s = p.s, ex = side * s * .44, ey = s * .12 + hy * .12, tx = hx, ty = hy, turn = Math.atan2(tx - ex, ey - ty);
        // The sleeve up to the elbow, then the forearm, thinner towards the wrist
        const limb = (ax, ay, bx, by, from, to) => { const a = Math.atan2(by - ay, bx - ax), c = Math.cos(a), d = Math.sin(a); g.beginPath(); g.arc(ax, ay, from, a + Math.PI / 2, a - Math.PI / 2); g.lineTo(bx + d * to, by - c * to); g.arc(bx, by, to, a - Math.PI / 2, a + Math.PI / 2); g.closePath(); g.fill(); };
        limb(side * s * .3, s * .5, ex, ey, s * .115, s * .088); limb(ex, ey, tx, ty + s * .05, s * .086, s * .046);
        g.save(); g.translate(tx, ty); g.rotate(turn * .8);
        g.beginPath(); g.ellipse(0, 0, s * .062, s * .078, 0, 0, TAU); g.fill();
        if (phone) { g.beginPath(); g.roundRect(-s * .062, -s * .2, s * .124, s * .22, s * .02); g.fill(); }
        else if (p.hair < .7) { g.lineCap = 'round'; g.lineWidth = s * .03; g.beginPath(); for (const a of [-.42, -.14, .14, .4]) { g.moveTo(Math.sin(a) * s * .05, -s * .04); g.lineTo(Math.sin(a) * s * .15, -Math.cos(a) * s * .15); } g.moveTo(-side * s * .04, 0); g.lineTo(-side * s * .11, -s * .05); g.stroke(); }
        g.restore();
      };
      const hands = (g, p) => { arm(g, p, p.side, ...p.hand, true); if (p.both) arm(g, p, -p.side, -p.hand[0] * 1.15, p.hand[1] * .82, false); };
      const body = (g, p) => {
        const s = p.s, r = s * .165, kind = p.hair, oval = (dx, dy, a, b2, turn = 0) => { g.beginPath(); g.ellipse(dx * r, dy * r, a * r, b2 * r, turn, 0, TAU); g.fill(); };
        const way = (a, b2) => [a * s, b2 * s];
        // Neck, sloping shoulders and arms that widen down into the crowd
        g.beginPath(); g.moveTo(...way(-.075, .06));
        g.bezierCurveTo(...way(-.08, .22), ...way(-.13, .235), ...way(-.23, .275)); g.bezierCurveTo(...way(-.36, .32), ...way(-.4, .43), ...way(-.43, .66)); g.bezierCurveTo(...way(-.45, .85), ...way(-.48, 1.05), ...way(-.5, 1.5)); g.lineTo(-s * .5, h * 1.4);
        g.lineTo(s * .5, h * 1.4); g.lineTo(...way(.5, 1.5)); g.bezierCurveTo(...way(.48, 1.05), ...way(.45, .85), ...way(.43, .66)); g.bezierCurveTo(...way(.4, .43), ...way(.36, .32), ...way(.23, .275)); g.bezierCurveTo(...way(.13, .235), ...way(.08, .22), ...way(.075, .06)); g.fill();
        g.rotate(p.lean);
        oval(0, 0, .82, 1.08); // the head, from behind
        if (kind < .16) { oval(0, -.12, 1.02, 1.12); g.beginPath(); g.moveTo(-r * 1.02, -r * .1); g.bezierCurveTo(-r * 1.2, r * 1.2, -r * 1.35, r * 1.9, -r * 1.05, r * 2.4); g.lineTo(r * 1.05, r * 2.4); g.bezierCurveTo(r * 1.35, r * 1.9, r * 1.2, r * 1.2, r * 1.02, -r * .1); g.fill(); } // long hair
        else if (kind < .3) { oval(0, -.05, .98, 1.18); g.beginPath(); g.moveTo(-r * .97, 0); g.bezierCurveTo(-r, r * 1.2, -r * 1.7, r * 1.7, -r * 2.1, r * 2.3); g.lineTo(r * 2.1, r * 2.3); g.bezierCurveTo(r * 1.7, r * 1.7, r, r * 1.2, r * .97, 0); g.fill(); } // a scarf
        else if (kind < .4) { oval(0, -.16, .95, 1); oval(p.side * .12, -1.28, .42, .38); } // a bun
        else if (kind < .5) { oval(0, -.16, .95, 1); g.beginPath(); g.moveTo(p.side * r * .3, -r * .8); g.bezierCurveTo(p.side * r * 1.7, -r * .9, p.side * r * 1.5, r * .9, p.side * r * 1.05, r * 1.5); g.bezierCurveTo(p.side * r * 1.1, r * .4, p.side * r * .9, 0, p.side * r * .3, -r * .1); g.fill(); } // a ponytail
        else if (kind < .6) { oval(0, -.34, .92, .84); oval(p.side * .72, -.3, .72, .17, p.side * .12); } // a cap
        else if (kind < .68) { oval(0, -.2, 1.08, 1.06); for (let i = 0; i < 15; i++) { const a = -Math.PI * (1.12 - i / 14 * 1.24); oval(Math.cos(a) * (1.02 + .1 * seed(i, p.hair * 99)), -.2 + Math.sin(a) * (1 + .12 * seed(i, p.hair * 77)), .24 + .08 * seed(i, p.hair * 55), .24); } } // curls
        else { // short hair in tufts, and the ears
          oval(0, -.22, .91, .98); oval(-.85, .12, .13, .24); oval(.85, .12, .13, .24); g.beginPath();
          for (let i = 0; i < 13; i++) { const a = -Math.PI * (1.02 - i / 12 * 1.04), out = 1.03 + .13 * seed(i, p.hair * 97), to = a + p.side * .16, at = (k, b2) => [Math.cos(b2) * .92 * k * r, (-.22 + Math.sin(b2) * k) * r]; g.moveTo(...at(.8, a - .2)); g.quadraticCurveTo(...at(1.02, a - .06), ...at(out, to)); g.lineTo(...at(.8, a + .2)); }
          g.fill();
        }
      };
      /** Hair that falls in strands, the seam of a collar, a hood: only for those who stand near enough to see it. */
      const detail = (g, p, r) => {
        const s = p.s, q = s * .165, kind = p.hair, line = (a, wide) => { g.strokeStyle = rgb(blend(hue, WHITE, .4), a * row.lit); g.lineWidth = Math.max(.6, s * wide); };
        g.lineCap = 'round';
        if (kind >= .3 && kind < .5 || kind >= .6) { // hair lies dark on the head down to the nape, in strands from the crown; the ears and the neck stay lighter
          g.save(); g.beginPath(); g.ellipse(0, -q * .22, q * (kind < .68 && kind >= .6 ? 1.12 : .9), q * .98, 0, 0, TAU); g.clip();
          const f = g.createLinearGradient(0, -q * 1.2, 0, q * .7); f.addColorStop(0, rgb([3, 4, 7], .12)); f.addColorStop(.4, rgb([3, 4, 7], .45)); f.addColorStop(1, rgb([3, 4, 7], .7)); g.fillStyle = f; g.fillRect(-q * 1.3, -q * 1.4, q * 2.6, q * 2.4);
          for (let i = 0; i < 70; i++) {
            const own = p.hair * 500, a = seed(i, own + 1) * TAU, bend = p.side * (.25 + .45 * seed(i, own + 2)), from = .1 + .5 * seed(i, own + 3), at = (k, b2) => [p.side * q * (.3 * p.hair - .05) + Math.cos(b2) * q * 1.05 * k, -q * .75 + Math.sin(b2) * q * 1.5 * k];
            g.strokeStyle = rgb(blend(hue, WHITE, .3), row.lit * (.2 + .3 * seed(i, own + 4)) * (1 - .75 * Math.max(0, Math.sin(a)))); g.lineWidth = Math.max(.5, s * .005);
            g.beginPath(); g.moveTo(...at(from, a)); g.quadraticCurveTo(...at(from + .25, a + bend * .4), ...at(Math.min(1.05, from + .55), a + bend)); g.stroke();
          }
          g.restore();
        }
        line(.42, .008);
        if (kind < .16) for (let i = -5; i <= 5; i++) { const long = 1.7 + .5 * seed(i + 9, p.hair * 91); g.beginPath(); g.moveTo(i * q * .06, -q * 1.12); g.bezierCurveTo(i * q * .24, -q * .8, i * q * .27, q * .1, i * q * .25, q * long); g.stroke(); }
        else if (kind < .3) for (const i of [-1, .1, 1]) { g.beginPath(); g.moveTo(i * q * .5, q * .3); g.bezierCurveTo(i * q * .7, q * 1.1, i * q * 1.1, q * 1.5, i * q * 1.4 + q * .1, q * 2.1); g.stroke(); }
        else if (kind >= .5 && kind < .6) { g.beginPath(); g.moveTo(0, -q * 1.12); g.lineTo(0, -q * .3); g.moveTo(-q * .8, -q * .28); g.quadraticCurveTo(0, -q * .1, q * .8, -q * .28); g.stroke(); }
        line(.6, .01);
        if (kind >= .3) { g.beginPath(); g.moveTo(-s * .13, s * .235); g.quadraticCurveTo(0, s * .3, s * .13, s * .235); g.stroke(); } // the collar
        if (p.both) { line(.3, .012); g.beginPath(); g.moveTo(-s * .2, s * .28); g.quadraticCurveTo(0, s * .56, s * .2, s * .28); g.stroke(); } // a hood
      };
      // Each group is a picture of its own, and so are its raised hands: they come up from behind the shoulders. Everybody is painted one by one,
      // who stands further back first, with the light of the stage on the hair and the shoulders, so heads stand out against the people behind them
      const wide = w / ZONES * 1.9 + extra * 2.4, left = w / ZONES * .45 + extra * 1.2, dark = blend([4, 5, 9], hue, .022 * (3 - r));
      const head = Math.max(0, (row.y - row.size * 1.8) * h), tall = h * (1 + .72 * row.size) - head;
      const picture = (some, draw, rise) => some.length ? page(wide, tall, g => {
        g.translate(left - some[0].zone * w / ZONES, -head); g.filter = row.blur ? `blur(${row.blur * dot}px)` : 'none';
        for (const p of [...some].sort((a, b) => a.y - b.y)) {
          const shade = (lit, foot) => { const f = g.createLinearGradient(0, -p.s * rise, 0, p.s * .6); f.addColorStop(0, rgb(blend(dark, blend(hue, WHITE, .25), lit * (.8 + .4 * p.hair)))); for (const [at, a] of [[.13, .42], [.34, .13], [.56, .2], [.74, .04]]) f.addColorStop(at, rgb(blend(dark, hue, lit * a * foot))); f.addColorStop(1, rgb(dark)); return f; }; // the crown, then the shoulders
          g.save(); g.translate(p.at * w, p.y);
          g.fillStyle = g.strokeStyle = shade(Math.min(1, row.lit * 2.1), 1.5); draw(g, p); // a fine bright edge on everything that looks up
          g.translate(0, (.7 + .35 * r) * dot); g.fillStyle = g.strokeStyle = shade(row.lit, 1); draw(g, p);
          if (r && draw === body) detail(g, p, r);
          g.restore();
        }
      }) : null;
      const zones = [];
      for (let z = 0; z < ZONES; z++) {
        const some = list.filter(p => p.zone === z), heads = picture(some, body, .2);
        yield;
        zones.push({ x: z * w / ZONES - left, heads, hands: picture(some.filter(p => p.hand), hands, .95) });
        yield;
      }
      rows.push({ ...row, zones, list, head });
    }
    // Whoever has a hand up holds a light; when there are more lights than hands, others lift theirs above their heads
    const all = rows.flatMap((row, r) => row.list.map((p, i) => ({ p, r, first: (p.hand ? 0 : 1) + seed(i, r + 41) }))).sort((a, b) => a.first - b.first);
    rows.lights = Array.from({ length: Math.min(MOST, all.length) }, (_, i) => { const { p, r } = all[i]; return { r, zone: p.zone, held: !!p.hand, at: p.at + (p.hand?.[0] ?? 0) / w, y: p.y + (p.hand ? p.hand[1] - p.s * .12 : -p.s * .42), s: p.s, rank: seed(i, 54), beat: seed(i, 55) }; });
    // The bridge the lamps hang from
    made.truss = page(bridge.width, H * dot * .062, (g, bw, bh) => {
      const y = u => bh * (.08 + .3 * (1 - (2 * u - 1) ** 2)), deep = bh * .46, n = 52, metal = blend(hue, WHITE, .35), tube = bh * .085;
      g.lineCap = g.lineJoin = 'round';
      // Each tube: dark, a lit side, a bright line along it
      const pipe = (path, wide) => { for (const [k, colour, off] of [[1, rgb([7, 8, 12]), 0], [.62, rgb(blend([7, 8, 12], metal, .3)), .08], [.2, rgb(metal, .42), .2]]) { g.strokeStyle = colour; g.lineWidth = Math.max(.7, wide * k); g.save(); g.translate(0, wide * off); g.beginPath(); path(); g.stroke(); g.restore(); } };
      const chord = d => () => { for (let i = 0; i <= n * 2; i++) g.lineTo(i / n / 2 * bw, y(i / n / 2) + d); };
      pipe(chord(deep * .3), tube * .6); // the far chord
      pipe(() => { for (let i = 0; i < n; i++) { g.moveTo(i / n * bw, y(i / n) + (i % 2 ? deep : 0)); g.lineTo((i + 1) / n * bw, y((i + 1) / n) + (i % 2 ? 0 : deep)); } }, tube * .62);
      pipe(chord(0), tube); pipe(chord(deep), tube);
    });
    art = made; crowd = rows;
  };
  const size = () => {
    W = innerWidth; H = innerHeight;
    const k = Math.min(devicePixelRatio, 2560 / W); // the screen's own pixels
    const soft = Math.min(.6, 1100 / W); // light in haze has no edges to lose
    rig.width = Math.round(W * soft); rig.height = Math.round(H * soft);
    bridge.width = Math.round(W * k); bridge.height = Math.round(H * .14 * k);
    hall.width = Math.round((hall.clientWidth || W) * k); hall.height = Math.round((hall.clientHeight || H * .25) * k);
    art = null; work = paint(); ask();
  };

  const drawRig = dt => {
    const g = back, w = rig.width, h = rig.height;
    g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, w, h);
    g.globalCompositeOperation = 'lighter';
    const s = steel, bk = bridge.width / W, bw = bridge.width, bh = H * bk;
    s.setTransform(1, 0, 0, 1, 0, 0); s.clearRect(0, 0, bw, bridge.height);
    for (let i = 0; i < LAMPS; i++) {
      const side = i / (LAMPS - 1) * 2 - 1, pair = i < LAMPS / 2 ? LAMPS / 2 - 1 - i : i - LAMPS / 2; // the bass in the middle, the high tones outside
      const power = clamp((opened - .2 * pair - .1) * 2) * (.13 + (on ? .1 + heat * (.16 + .52 * lamp[pair]) : 0));
      const angle = side * (.2 + .1 * heat) + (.05 + .07 * heat) * Math.sin(t * .42 + pair * .9) * Math.sign(side), x = w * (.5 + side * .45), long = h * 1.12;
      g.setTransform(1, 0, 0, 1, x, h * (.034 + .018 * (1 - side * side))); g.rotate(angle);
      g.globalAlpha = power * .8; g.drawImage(art.beam, -long * .21, h * .001, long * .42, long);
      const r = bh * (.028 + .014 * lamp[pair] * heat), size = bh * .066, seen = clamp(opened * 1.2);
      s.setTransform(1, 0, 0, 1, bw * (.5 + side * .45), bh * (.034 + .018 * (1 - side * side)));
      s.globalCompositeOperation = 'source-over'; s.globalAlpha = seen; s.drawImage(art.yoke, -size / 2, -size * .52, size, size); s.rotate(angle); s.drawImage(art.head, -size / 2, -size * .52, size, size);
      s.globalCompositeOperation = 'lighter'; s.globalAlpha = Math.min(1, .25 + power * 1.1); s.drawImage(art.lamp, -r, -r + size * .04, r * 2, r * 2);
      s.globalAlpha *= .5; s.drawImage(art.lamp, -r * 3.4, size * .04 - r * .07, r * 6.8, r * .14); // the glint of the lens
    }
    // The haze behind the people glows with the song, so they stand dark against it
    g.setTransform(1, 0, 0, 1, 0, 0); g.globalAlpha = clamp(opened - .3) * (.1 + (on ? .2 * heat + .24 * heat * lamp[0] : 0)); g.drawImage(art.haze, 0, h * .62, w, h * .38);
    s.setTransform(1, 0, 0, 1, 0, 0); s.globalCompositeOperation = 'destination-over'; s.globalAlpha = clamp(opened * 1.2) * (.55 + .3 * heat); s.drawImage(art.truss, 0, 0);
    g.globalAlpha = 1;
  };
  /** How far a wave that runs through the hall lifts what stands at u. */
  const lifted = u => { let sum = 0; for (const v of waves) { const d = Math.abs(u - v.at) * W / H - v.age * 1.5; sum += Math.exp(-((d / .11) ** 2)) * clamp(1.5 - v.age); } return Math.min(1, sum); };
  const drawHall = dt => {
    const g = front, w = hall.width, h = hall.height, sink = h * .1 * (1 - up) + h * .1 * (1 - clamp(opened / 1.2));
    waves = waves.filter(v => (v.age += dt) < 1.6);
    g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, w, h);
    /** How high the group in a zone is in the air: hardly in a quiet passage, a real hop in a full one. */
    const hop = (row, z) => (.05 + .56 * heat * heat) * beat[z < BANDS ? BANDS - 1 - z : z - BANDS] * row.size * h;
    crowd.forEach((row, r) => {
      const dx = Math.sin(t * .9 + r * 1.3) * h * .008 * (1 + r), low = (1 - up) * row.size * h * 1.25, dy = z => sink - hop(row, z);
      const foot = row.y * h + row.size * h * .4, lean = z => up * .15 * Math.sin(t * 1.7 + z * .55 + r * .8);
      if (up > .02) row.zones.forEach((q, z) => { if (!q.hands) return; const l = lean(z); g.setTransform(1, 0, l, 1, q.x + dx - l * foot, dy(z) * 1.25 + low); g.drawImage(q.hands, 0, row.head); });
      g.setTransform(1, 0, 0, 1, 0, 0);
      row.zones.forEach((q, z) => q.heads && g.drawImage(q.heads, q.x + dx, dy(z) + row.head));
      for (let i = 0; i < (waves.length ? crowd.lights.length : Math.min(lights, crowd.lights.length)); i++) { // for a wave everybody joins in
        const l = crowd.lights[i];
        if (l.r !== r) continue;
        const b = beat[l.zone < BANDS ? BANDS - 1 - l.zone : l.zone - BANDS], wave = lifted(l.at), few = l.held ? 0 : clamp((.12 - l.rank) * 30) * .5; // a few are always there
        const a = clamp((i < lights ? Math.max(few, clamp((up * 1.1 - l.rank) * 6) * (.42 + .58 * b)) : 0) + wave) * clamp((opened - .5) * 1.4);
        if (a < .02) continue;
        const s = h * (l.held ? .058 : .075) * (.6 + .5 * r) * (1 + .3 * wave + .22 * b * heat), x = l.at * w + dx - (l.held ? lean(l.zone) * (foot - l.y) : 0), y = l.y + (l.held ? dy(l.zone) * 1.25 + low : dy(l.zone));
        if (l.held) { const pw = l.s * .13, ph = pw * 1.75; g.globalAlpha = Math.min(1, a * 1.5); g.drawImage(art.phone, x - pw / 2, y - ph / 2, pw, ph); }
        g.globalAlpha = a * (l.held ? .6 : .85); g.drawImage(art.light, x - s, y - s, s * 2, s * 2);
      }
      g.globalAlpha = 1;
    });
  };
  const frame = at => {
    raf = 0;
    if (!runs()) return;
    if (!W) size();
    if (work) for (const end = performance.now() + (art ? 4 : 10); performance.now() < end;) if (work.next().done) { work = null; break; }
    if (!art || at - last < FRAME - 4) { raf = requestAnimationFrame(frame); return; }
    const dt = Math.min(.08, (at - last) / 1000 || .03);
    last = at;
    opened += dt;
    if (on) t += dt;
    heat = near(heat, on ? full : 0, 1 - Math.exp(-dt * (full > heat && on ? 9 : 2.4)));
    up = near(up, step(.52, .8, heat), 1 - Math.exp(-dt * 6));
    const follow = (now, to) => near(now, on ? to : 0, 1 - Math.exp(-dt * (to > now ? 34 : 8)));
    for (let i = 0; i < BANDS; i++) beat[i] = follow(beat[i], bands[i]);
    for (let i = 0; i < 3; i++) lamp[i] = follow(lamp[i], three[i]);
    drawRig(dt); drawHall(dt);
    if (work || on || opened < 3 || waves.length || heat > .004 || up > .004 || lamp[0] + beat[0] > .01) pause = setTimeout(() => { pause = 0; ask(); }, FRAME - 11);
  };
  const ask = () => { if (!raf && !pause && runs()) raf = requestAnimationFrame(frame); };
  const show = () => { rig.hidden = bridge.hidden = hall.hidden = !(shown && lively()); if (!rig.hidden && !W) size(); ask(); };
  return {
    /** Whether there is a hall at all: some styles have a picture of their own. */
    on(yes) { if (yes !== shown) { shown = yes; show(); } },
    perf: show,
    /** The hall answers to a click: a wave of lights runs away from there. */
    wave(u) { if (runs()) { waves.push({ at: u, age: 0 }); if (waves.length > 4) waves.shift(); ask(); } },
    /** Another song: how loud it is as a whole, and how often it was played before. */
    song(lufs, n) { lights = Math.min(MOST, PEOPLE + EACH * n); next = excite(lufs); },
    tint(css) { const c = css.match(/[\d.]+/g).slice(0, 3).map(Number), top = Math.max(...c, 1); hue = c.map(v => v * Math.max(1, 225 / top)); if (W) work = paint(); ask(); },
    /** What ears() heard. */
    loud(v) {
      const now = performance.now(), dt = Math.min(.25, (now - heardAt) / 1000);
      heardAt = now; three = v; bands = v.slice(5); full = next(v[4], dt);
    },
    /** 0 to 1: how lively it is now. */
    heat: () => heat,
    playing(p) { on = p; ask(); },
    size,
    stop() { over = true; cancelAnimationFrame(raf); clearTimeout(pause); },
  };
}
