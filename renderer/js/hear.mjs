// What the stage hears. `ears()` measures the sound thirty times a second: how strong the bass, the voices and the high tones are, how loud all of
// it is, how full it sounds, and six bands from the deepest to the highest, for the people of the hall. `excite()` tells from the fullness how
// lively the song is right now, compared with the rest of this song: no lyrics and no guess where the chorus is. Pure logic.
const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x)), db = p => 10 * Math.log10(p + 1e-9);
const EDGES = [110, 260, 620, 1500, 4000];     // Hz: where the six bands meet
export const BANDS = EDGES.length + 1;
export const TICK = .033;                      // seconds between two measurements

/** Follows one band between its quietest and loudest of the last seconds, so that it goes dark between two beats, in a quiet song as well. */
const follower = () => {
  let top = 0, floor = 0;
  return p => {
    const now = Math.sqrt(p);
    top = Math.max(now, top * .995, 1.5e-3); floor += (now - floor) * (now < floor ? .3 : .012);
    return Math.round(clamp((now - floor * .85) / Math.max(top - floor * .85, top * .3)) ** 1.2 * 50) / 50;
  };
};

/** hear(samples, from) -> [bass, voices, high tones, loudness, fullness in dB, band 1 .. 6]; all but the fullness from 0 to 1. */
export function ears(rate = 48000) {
  const pole = f => 1 - Math.exp(-2 * Math.PI * f / rate), k = EDGES.map(pole), K1 = pole(150), K2 = pole(300), K3 = pole(2500), K4 = pole(4000);
  const three = [follower(), follower(), follower()], six = Array.from({ length: BANDS }, follower), low = new Float64Array(EDGES.length), sums = new Float64Array(BANDS);
  return (x, from = 0) => {
    const n = x.length - from; let a = 0, b = 0, c = 0, d = 0, e = 0, whole = 0, s0 = 0, s1 = 0, s2 = 0;
    low.fill(0); sums.fill(0);
    for (let i = from; i < x.length; i++) {
      const v = x[i];
      whole += v * v;
      a += (v - a) * K1; b += (a - b) * K1; c += (v - c) * K2; d += (v - d) * K3; e += (v - e) * K4;
      s0 += b * b; s1 += (d - c) ** 2; s2 += (v - e) ** 2;
      let under = 0;
      for (let j = 0; j < low.length; j++) { low[j] += (v - low[j]) * k[j]; sums[j] += (low[j] - under) ** 2; under = low[j]; }
      sums[low.length] += (v - under) ** 2;
    }
    const full = .35 * db(s0 / n) + .3 * db(s1 / n) + .35 * db(s2 / n);
    return [three[0](s0 / n), three[1](s1 / n), three[2](s2 / n), Math.round(clamp(1.25 + db(whole / n) / 24) ** 1.5 * 50) / 50, Math.round(full * 10) / 10, ...six.map((f, j) => f(sums[j] / n))];
  };
}

const PEAK = -7.6 - 3.2;                       // dB: the fullest passage of a song, against its loudness in LUFS (24 songs: within 1 dB), and what is lost on the way to the engine
/** next(fullness, dt) -> 0 (hardly anything) to 1 (the fullest this song gets). Rises within half a second and falls in about one; what stays
 *  loud for long wears off a little, so that the next peak still stands out. `lufs`: how loud the song is as a whole; it corrects itself. */
export function excite(lufs) {
  let power = 0, top = lufs + PEAK, best = -90, used = 0, heat = 0;
  return (full, dt = TICK) => {
    const p = 10 ** (full / 10);
    power += (p - power) * Math.min(1, dt / (p > power ? .45 : 1.4));
    const now = db(power);
    best = Math.max(now, best - .02 * dt); // the fullest it has been, forgotten slowly
    top = now > top ? top + (now - top) * Math.min(1, dt * 3) : top - dt * Math.min(.05, Math.max(0, top - best) / 80);
    const raw = Math.exp(-((Math.max(0, top - now) / 3.8) ** 1.3));
    used += (raw - used) * Math.min(1, dt / 22);
    const to = raw * (1 - .24 * used);
    heat += (to - heat) * Math.min(1, dt / (to > heat ? .25 : .9));
    return heat;
  };
}
