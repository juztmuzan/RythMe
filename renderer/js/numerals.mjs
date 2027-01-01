// The numerals of the stage's clock: tall and narrow, with one width of stroke everywhere. A font that is stretched gets thin and thick
// strokes; these are drawn for the height they have.

/** Draws `c` with its top left corner at 0, 0. W, H: of a numeral, s: of the stroke. */
function numeral(g, c, W, H, s) {
  const L = s / 2, R = W - L, T = s / 2, B = H - L, r = (W - s) / 2, M = W / 2, mid = H * .485, { PI } = Math;
  const shape = (...p) => { g.beginPath(); p.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y))); g.closePath(); g.fill(); };
  const line = draw => { g.beginPath(); draw(); g.stroke(); };
  const ring = (top, low) => line(() => { g.arc(M, top + r, r, PI, 0); g.arc(M, low - r, r, 0, PI); g.closePath(); });
  const over = from => { g.moveTo(L, from); g.lineTo(L, T + r); g.arc(M, T + r, r, PI, 0); }; // up on the left and over to the right
  const under = to => { g.lineTo(R, B - r); g.arc(M, B - r, r, 0, PI); g.lineTo(L, to); }; // down on the right and back up on the left
  g.lineWidth = s; g.lineJoin = 'miter';
  if (c === '0') ring(T, B);
  else if (c === '1') { const x = W * .66 - s, v = s * 1.25, y = W * .34; shape([x, 0], [x + s, 0], [x + s, H], [x, H], [x, v], [0, y + v], [0, y]); }
  else if (c === '2') { line(() => { over(H * .25); g.lineTo(R, H * .27); g.bezierCurveTo(R, H * .5, L, H * .62, L, B - s * .4); }); shape([0, H - s], [W, H - s], [W, H], [0, H]); }
  else if (c === '3') line(() => { over(H * .25); g.lineTo(R, mid - r); g.arc(M, mid - r, r, 0, PI / 2); g.lineTo(W * .3, mid); g.moveTo(M, mid); g.arc(M, mid + r, r, -PI / 2, 0); under(H * .75); });
  else if (c === '4') { const y = H * .74, x = W * .9 - s, e = s * 1.06; shape([x, 0], [x + s, 0], [x + s, H], [x, H]); shape([0, y], [W, y], [W, y + s], [0, y + s]); shape([x - W * .12, 0], [x + s, 0], [x + s * .5, s], [e, y + s * .5], [0, y + s * .5], [0, y]); }
  else if (c === '5') { shape([0, 0], [W * .96, 0], [W * .96, s], [s, s], [s, H * .4 + r + 1], [0, H * .4 + r + 1]); line(() => { g.arc(M, H * .4 + r, r, PI, 0); under(H * .75); }); }
  else if (c === '7') { const e = s * 1.05, x = W * .1, at = W - e + (x + e - W) * (s / H); shape([0, 0], [W, 0], [x + e, H], [x, H], [at, s], [0, s]); }
  else if (c === '8') { ring(T, mid); ring(mid, B); }
  else if (c === '9') { ring(T, H * .58); line(() => { g.moveTo(R, T + r); under(H * .73); }); }
  else if (c === '6') { g.save(); g.translate(W, H); g.rotate(PI); numeral(g, '9', W, H, s); g.restore(); }
}

const wide = (c, W, s) => (c === ':' ? s * 1.3 : c === '1' ? W * .66 : W);
/** How a time of the height H is laid out: the size of its numerals and how wide it is. */
export function layout(time, H) {
  const W = H * .385, s = H * .102, gap = W * .19;
  return { W, s, gap, width: [...time].reduce((n, c) => n + wide(c, W, s) + gap, -gap) };
}
/** Draws `time` (numerals and colons) in the colour that is set, with its top left corner at x, y. */
export function drawTime(g, time, x, y, H) {
  const { W, s, gap } = layout(time, H);
  g.strokeStyle = g.fillStyle;
  for (const c of time) {
    g.save(); g.translate(x, y);
    if (c === ':') for (const at of [.3, .7]) { g.beginPath(); g.arc(s * .65, H * at, s * .65, 0, 7); g.fill(); } else numeral(g, c, W, H, s);
    g.restore(); x += wide(c, W, s) + gap;
  }
}
