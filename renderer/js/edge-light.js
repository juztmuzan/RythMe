// The light around the edge of the stage: flames, a curtain or a string, in the colour of the cover. It follows the sound: the bass
// starts at the middle of the lower edge and runs up both sides, voices light the sides and high tones the top.
// One small WebGL shader that only adds light; without WebGL there is simply none.
import { moves } from './motion.js';
import { fx } from './perf.mjs';

const FRAME = 1000 / 31, WIDE = 960, PAST = 64; // PAST: how many moments of sound are remembered
const KINDS = { fire: 0, aurora: 1, line: 2 };
const VERTEX = 'attribute vec2 p; void main() { gl_Position = vec4(p, 0., 1.); }';
const FRAGMENT = `precision highp float;
uniform vec2 size; uniform float t, force; uniform vec3 tint; uniform int kind; uniform sampler2D past;
float hash(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float noise(vec2 p) { vec2 i = floor(p), f = fract(p); f *= f * (3. - 2. * f); return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y); }
float cloud(vec2 p) { return .52 * noise(p) + .28 * noise(p * 2.1 + 7.) + .2 * noise(p * 4.3 + 19.); }
void main() {
  vec2 p = gl_FragCoord.xy / size.y, far = vec2(size.x / size.y, 1.) - p;
  vec4 e = exp(-64. * vec4(p, far));
  float d = max(0., -log(e.x + e.y + e.z + e.w) / 64.), v = 0., hot = 0.; // how far to the edge, round in the corners
  if (d < .34) {
    vec2 q = (gl_FragCoord.xy / size - .5) * 2.;
    float s = atan(abs(q.x), -q.y) / 3.1416; // the way along the edge: 0 at the middle below, 1 at the middle above
    vec3 now = texture2D(past, vec2(.008, .5)).rgb;
    float loud = min(1.15, texture2D(past, vec2(.008 + s * .2, .5)).r * (1. - .35 * s) + .5 * now.g * exp(-pow((s - .5) / .24, 2.)) + .6 * now.b * smoothstep(.55, 1., s));
    if (kind == 0) { // glowing smears that rise all around, out of focus, with dark between them
      float low = smoothstep(.5, 0., p.y), sway = noise(vec2(p.x * 3., p.y * 2. - t * .5)) - .5;
      float n = .7 * noise(vec2(p.x * 9. + sway * 1.8, p.y * 2.2 - t * .75)) + .3 * noise(vec2(p.x * 23. + sway * 3., p.y * 4. - t * 1.3));
      float on = smoothstep(.5 - .36 * loud, .92 - .22 * loud, n), reach = .009 + (.05 + .1 * low) * (.3 + .7 * n) * (.16 + 1.75 * loud);
      v = exp(-pow(d / reach, 1.5)) * (.1 + .9 * on) * (.34 + .92 * loud) + .2 * loud * loud * exp(-d * 11.);
      hot = .22 * v * on;
    } else if (kind == 1) { // soft folds that hang inwards
      float n = cloud(vec2(p.x * 2.6 + t * .10, p.y * 2.6 - t * .07)), ray = noise(vec2((p.x + p.y) * 17. + n * 5., t * .22)), reach = .035 + .27 * n * (.3 + 1.3 * loud);
      v = pow(clamp(1. - d / reach, 0., 1.), 1.7) * (.55 + .6 * ray) * (.4 + .95 * loud); hot = .25 * v;
    } else { // a string that trembles
      float n = cloud(p * 11. + vec2(t * 1.7, -t * 1.3)) - .5, off = abs(d - .022 - n * (.005 + .085 * loud));
      v = .0032 / (off + .0018) * (.4 + .5 * loud); hot = smoothstep(.55, 1.4, v); v = min(v, 1.4) + .16 * exp(-off * 30.);
    }
  }
  vec3 deep = kind == 0 ? max(vec3(0.), mix(vec3(dot(tint, vec3(.3, .55, .15))), tint, 1.75)) * .92 : tint;
  vec3 light = mix(deep, vec3(1.), .62 * hot) * v * force;
  gl_FragColor = vec4(light, 0.); // adds to what lies below, and hides nothing
}`;

export function edgeLight(canvas) {
  const gl = canvas.getContext('webgl', { alpha: true, premultipliedAlpha: true, antialias: false, depth: false, powerPreference: 'low-power' });
  if (!gl) { canvas.hidden = true; return { look() {}, tint() {}, loud() {}, lift() {}, playing() {}, visible() {}, stop() {} }; }
  const program = gl.createProgram();
  for (const [type, source] of [[gl.VERTEX_SHADER, VERTEX], [gl.FRAGMENT_SHADER, FRAGMENT]]) { const s = gl.createShader(type); gl.shaderSource(s, source); gl.compileShader(s); gl.attachShader(program, s); }
  gl.bindAttribLocation(program, 0, 'p'); gl.linkProgram(program); gl.useProgram(program);
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
  gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
  gl.bindTexture(gl.TEXTURE_2D, gl.createTexture()); gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
  for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, v);
  const past = new Uint8Array(PAST * 3), where = Object.fromEntries(['size', 't', 'force', 'tint', 'kind'].map(n => [n, gl.getUniformLocation(program, n)]));
  let kind = 'off', force = .7, lift = 1, lifted = 1, now = [1, 1, 1], goal = now, heard = [.2, .2, .2], loud = [.2, .2, .2], on = true, shown = true, raf = 0, pause = 0, last = 0, t = Math.random() * 90, over = false;

  const frame = at => {
    raf = 0;
    if (over) return;
    if (at - last < FRAME - 4) { ask(); return; }
    const dt = Math.min(.1, (at - last) / 1000), lively = moves() && fx.moving;
    last = at;
    if (lively) t += dt * (on ? .6 + 1.3 * loud[0] : .25);
    loud = loud.map((v, i) => { const to = on ? heard[i] : .06; return lively ? v + (to - v) * Math.min(1, dt * (to > v ? 28 : 6 + 3 * i)) : .3; }); // leaps up with a beat and sinks after it
    if (lively) past.copyWithin(3, 0); else for (let i = 3; i < past.length; i++) past[i] = loud[i % 3] * 255;
    loud.forEach((v, i) => { past[i] = v * 255; });
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGB, PAST, 1, 0, gl.RGB, gl.UNSIGNED_BYTE, past);
    lifted += (lift * (on ? 1 : .5) - lifted) * (lively ? Math.min(1, dt * 2.4) : 1);
    now = now.map((v, i) => v + (goal[i] - v) * (lively ? Math.min(1, dt * 3) : 1));
    const k = Math.min(.5, WIDE / canvas.clientWidth), w = Math.round(canvas.clientWidth * k), h = Math.round(canvas.clientHeight * k); // soft light needs few pixels
    if (!w || !h) return;
    if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; gl.viewport(0, 0, w, h); }
    gl.uniform2f(where.size, w, h); gl.uniform1f(where.t, t); gl.uniform1f(where.force, force * lifted); gl.uniform3fv(where.tint, now); gl.uniform1i(where.kind, KINDS[kind] ?? 0);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    if (lively && kind !== 'off') pause = setTimeout(() => { pause = 0; ask(); }, FRAME - 11);
  };
  const ask = () => { if (!raf && !pause && !over && shown && kind !== 'off') raf = requestAnimationFrame(frame); };
  const again = new ResizeObserver(ask);
  again.observe(canvas);
  canvas.addEventListener('webglcontextlost', () => { over = true; canvas.hidden = true; });
  return {
    look(k, strength) { kind = k; force = strength; canvas.hidden = over || k === 'off'; ask(); },
    /** The cover's colour, as 'rgb(…)'. A dark one is made bright enough to be light. */
    tint(css) { const c = css.match(/\d+/g).slice(0, 3).map(v => v / 255), top = Math.max(.05, ...c); goal = c.map(v => v * Math.max(1, .95 / top)); ask(); },
    /** [bass, voices, high tones], each 0 to 1. */
    loud(v) { heard = v; },
    /** The light of a scene: 1 is the usual one. */
    lift(v) { lift = v; ask(); },
    playing(p) { on = p; ask(); },
    /** Hidden, it costs nothing. */
    visible(v) { shown = v; ask(); },
    stop() { over = true; cancelAnimationFrame(raf); clearTimeout(pause); again.disconnect(); gl.getExtension('WEBGL_lose_context')?.loseContext(); },
  };
}
