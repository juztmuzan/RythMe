// The style Tetes: a wet window with ink on it. The letters and the ink that runs from them come in as a picture (`mask`); it
// finds how far behind the glass the letters' sides are, and then what the water on the glass bends. One WebGL shader in three steps:
// the resting drops (once), the sides (on a smaller sheet, they are soft anyway), the whole window.
const VERTEX = 'attribute vec2 p; void main() { gl_Position = vec4(p, 0., 1.); }';
const FRAGMENT = `precision highp float;
uniform sampler2D mask; uniform vec2 size, eye; uniform vec4 box; uniform float t, light; uniform sampler2D still, sides; uniform int step_;
// box: where letters and their sides can be
const float DEPTH = .165; const int STEPS = 20;
float hash(vec2 p) { vec3 q = fract(vec3(p.xyx) * vec3(.1031, .1030, .0973)); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
float noise(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f); return mix(mix(hash(i), hash(i + vec2(1., 0.)), f.x), mix(hash(i + vec2(0., 1.)), hash(i + 1.), f.x), f.y); }

// ---- The water. A drop is a lens: it shows what lies around it upside down
vec2 bend = vec2(0.), face = vec2(0.); float wet = 0., wide_ = 0.;
void lens(vec2 q, float r, float force) {
  float d = length(q), on = smoothstep(1., .9, d);
  if (on > wet) { wet = on; face = q; wide_ = r; bend = -q * r * force * (.55 + .45 * d); }
}
void resting(vec2 a, float cell, float share, float big, float seed) {
  vec2 id = floor(a / cell); float h = hash(id + seed);
  if (h > share) return;
  float r = cell * big * (.3 + .7 * pow(hash(id + seed + 5.), 2.)), room = cell * .5 - r * 1.25;
  vec2 c = (id + .5) * cell + (vec2(hash(id + seed + 9.), hash(id + seed + 13.)) - .5) * 2. * room, q = (a - c) / r;
  if (dot(q, q) > 2.2) return;
  q += .22 * (vec2(noise(a / r * .9 + h * 40.), noise(a / r * .9 + h * 70.)) - .5); // never quite round
  q.x *= 1.08 + .22 * q.y * -1.; q.y *= .9;
  lens(q, r, 4.6);
}
void running(vec2 a, float cell, float seed) {
  float id = floor(a.x / cell), h = hash(vec2(id, seed)), time = t * mix(.035, .075, h) + h * 9., turn = floor(time), f = time - turn;
  if (hash(vec2(id, turn + seed)) > .42) return;
  f -= sin(f * 25.13) / 25.13 * .85; // it halts, gathers and goes on
  float at = -.08 + 1.35 * f;
  if (a.y > at + .02 || a.y < at - .36) return;
  float k = hash(vec2(turn, id + seed)) * 6.28;
  float x = (id + .5) * cell + cell * .2 * (sin(a.y * 7. + k) + .5 * sin(a.y * 19. + k * 3.)), r = mix(.0065, .011, hash(vec2(id + 3., turn)));
  float up = at - a.y;
  if (up > 0. && up < .34) { // the wet way it came
    float thin = r * .5 * (1. - up / .34) * (.75 + .5 * noise(vec2(a.y * 60., k)));
    vec2 q = vec2((a.x - x) / thin, 0.);
    if (abs(q.x) < 1.) lens(q, thin, 2.6);
  }
  float hx = (id + .5) * cell + cell * .2 * (sin(at * 7. + k) + .5 * sin(at * 19. + k * 3.));
  vec2 q = (a - vec2(hx, at)) / r; q.y *= .74; q.x *= 1. - .36 * min(0., q.y);
  lens(q, r, 4.6);
}

// ---- What is behind the glass
vec2 at(vec2 p) { return texture2D(mask, p).rg; }
/** The side of a letter seen at p: its light times how much of it there is, and how much. It fades with the depth. */
vec2 side(vec2 p) {
  float deep = DEPTH, before = 0., found = 0.;
  if (p.x < box.x || p.x > box.z || p.y < box.y || p.y > box.w || at(p).r > .98) return vec2(0.);
  for (int i = 1; i <= STEPS; i++) {
    float d = DEPTH * float(i) / float(STEPS);
    vec2 s = at(eye + (p - eye) / (1. - d));
    float on = s.r * step(d * .999, DEPTH * s.g / max(s.r, .004));
    found = max(found, on);
    if (on > .5) {
      float a = before, b = d; // exactly where the side begins
      for (int k = 0; k < 4; k++) { float m = (a + b) * .5; if (at(eye + (p - eye) / (1. - m)).r > .5) b = m; else a = m; }
      deep = b; break;
    }
    before = d;
  }
  float cover = smoothstep(.12, .6, found);
  if (cover <= 0.) return vec2(0.);
  vec2 x = eye + (p - eye) / (1. - deep), e = 1.6 / size;
  vec2 slope = vec2(at(x + vec2(e.x, 0.)).r - at(x - vec2(e.x, 0.)).r, at(x + vec2(0., e.y)).r - at(x - vec2(0., e.y)).r), out_ = -slope / max(length(slope), .001);
  float k = deep / DEPTH, lamp = dot(out_, normalize(vec2(-.55, .8))), grain = noise(vec2(dot(x, vec2(-out_.y, out_.x)) * size.y * .7, 3.)) - .5;
  cover *= light > .5 ? 1. - pow(k, 1.35) * .96 : 1. - pow(k, .8);
  return vec2((light > .5 ? .26 + .2 * lamp + .07 * grain : .5 + .24 * lamp + .08 * grain) * cover, cover);
}
vec3 scene(vec2 p) {
  float far = length((p - vec2(.5, .44)) * vec2(1., .92));
  float paper = light > .5 ? mix(.985, .52, smoothstep(.34, .8, far)) : mix(.052, 0., smoothstep(.1, .62, far));
  vec2 s = texture2D(sides, vec2(p.x, 1. - p.y)).rg;
  return vec3(mix(paper * (1. - s.g) + s.r, light > .5 ? .03 : .985, smoothstep(.3, .7, at(p).r)));
}
void main() {
  vec2 p = vec2(gl_FragCoord.x, size.y - gl_FragCoord.y) / size, wide = vec2(size.x / size.y, 1.), a = p * wide;
  if (step_ == 0) { // the drops that stay where they are are printed once: how far from their middle, how large, how much there
    resting(a, .024, .3, .16, 1.); resting(a + .011, .07, .34, .17, 21.); resting(a + .03, .17, .3, .085, 47.);
    gl_FragColor = vec4(face * .45 + .5, wide_ / .02, wet); return;
  }
  if (step_ == 1) { gl_FragColor = vec4(side(p), 0., 1.); return; }
  vec4 s = texture2D(still, gl_FragCoord.xy / size);
  if (s.a > .02) { face = (s.xy - .5) / .45; wet = s.a; bend = -face * s.z * .02 * 4.6 * (.55 + .45 * length(face)); }
  running(a, .13, 5.); running(a + vec2(.06, 0.), .19, 17.);
  vec3 c = scene(clamp(p + bend * wet / wide, 0., 1.));
  if (wet > 0.) {
    float d = length(face), rim = smoothstep(.45, 1., d);
    c *= 1. - wet * (light > .5 ? .5 : .0) * rim * smoothstep(.6, -.9, face.y);           // the upper edge is darker, the lower one catches the light
    c += wet * (light > .5 ? .22 : .30) * rim * smoothstep(-.1, 1., face.y);
    c += wet * (light > .5 ? .8 : .7) * smoothstep(.24, .1, length(face - vec2(-.34, -.42)));
  }
  gl_FragColor = vec4(c + (hash(gl_FragCoord.xy) - .5) / 160., 1.);
}`;

/** Without WebGL: the letters and their ink, on plain paper. */
export function dryWindow() {
  const canvas = document.createElement('canvas'), g = canvas.getContext('2d');
  return {
    canvas,
    draw(mask, { light }) {
      if (canvas.width !== mask.width || canvas.height !== mask.height) { canvas.width = mask.width; canvas.height = mask.height; }
      g.filter = `grayscale(1) brightness(3)${light ? ' invert(1)' : ''}`;
      g.drawImage(mask, 0, 0);
      return canvas;
    },
    stop() {},
  };
}
/** Returns null without WebGL. draw() gives a canvas with the picture. */
export function wetWindow() {
  const canvas = document.createElement('canvas'), gl = canvas.getContext('webgl', { alpha: false, antialias: false, depth: false, preserveDrawingBuffer: true });
  if (!gl) return null;
  const program = gl.createProgram();
  for (const [type, source] of [[gl.VERTEX_SHADER, VERTEX], [gl.FRAGMENT_SHADER, FRAGMENT]]) { const s = gl.createShader(type); gl.shaderSource(s, source); gl.compileShader(s); gl.attachShader(program, s); }
  gl.bindAttribLocation(program, 0, 'p'); gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) { console.error('stage-wet', gl.getProgramInfoLog(program), ...gl.getAttachedShaders(program).map(s => gl.getShaderInfoLog(s))); return null; }
  gl.useProgram(program);
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
  gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
  const sheet = unit => {
    const it = gl.createTexture();
    gl.activeTexture(gl.TEXTURE0 + unit); gl.bindTexture(gl.TEXTURE_2D, it);
    for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, v);
    return it;
  };
  const still = sheet(1), sides = sheet(2), press = gl.createFramebuffer(), SMALL = .6;
  sheet(0);
  const where = Object.fromEntries(['size', 'eye', 't', 'light', 'box', 'still', 'sides', 'step_'].map(n => [n, gl.getUniformLocation(program, n)]));
  let small = [1, 1];
  /** Draws one step on a sheet instead of on the window. */
  const onSheet = (it, step, w, h) => {
    gl.bindFramebuffer(gl.FRAMEBUFFER, press); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, it, 0);
    gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, null); gl.activeTexture(gl.TEXTURE2); gl.bindTexture(gl.TEXTURE_2D, null); // nothing may be read and drawn on at once
    gl.viewport(0, 0, w, h); gl.uniform2f(where.size, w, h); gl.uniform1i(where.step_, step); gl.drawArrays(gl.TRIANGLES, 0, 3);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.bindTexture(gl.TEXTURE_2D, sides); gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, still); gl.activeTexture(gl.TEXTURE0);
  };
  const print = (w, h) => {
    canvas.width = w; canvas.height = h; small = [Math.round(w * SMALL), Math.round(h * SMALL)];
    for (const [unit, a, b] of [[1, w, h], [2, ...small]]) { gl.activeTexture(gl.TEXTURE0 + unit); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, a, b, 0, gl.RGBA, gl.UNSIGNED_BYTE, null); }
    gl.uniform1i(where.still, 1); gl.uniform1i(where.sides, 2);
    onSheet(still, 0, w, h);
  };
  return {
    canvas,
    /** `eye`: the point, from 0 to 1, that the letters' sides run to; `box`: [left, top, right, bottom] of the letters, from 0 to 1. */
    draw(mask, { t, light, eye, box: [a, b, c, d] }) {
      if (canvas.width !== mask.width || canvas.height !== mask.height) print(mask.width, mask.height);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGB, gl.RGB, gl.UNSIGNED_BYTE, mask);
      gl.uniform2f(where.eye, ...eye); gl.uniform1f(where.t, t); // sides run inwards: the box reaches as far as they do
      gl.uniform4f(where.box, Math.min(a, eye[0] + (a - eye[0]) * .83), Math.min(b, eye[1] + (b - eye[1]) * .83), Math.max(c, eye[0] + (c - eye[0]) * .83), Math.max(d, eye[1] + (d - eye[1]) * .83));
      gl.uniform1f(where.light, light ? 1 : 0);
      onSheet(sides, 1, ...small);
      gl.viewport(0, 0, mask.width, mask.height); gl.uniform2f(where.size, mask.width, mask.height); gl.uniform1i(where.step_, 2); gl.drawArrays(gl.TRIANGLES, 0, 3);
      return canvas;
    },
    stop() { gl.getExtension('WEBGL_lose_context')?.loseContext(); },
  };
}
