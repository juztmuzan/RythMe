// Finds and cuts out people beside the page, so that nothing on the screen stands still meanwhile: loading the segmenter and its
// first look take seconds, the arithmetic (cutout.mjs) up to one. person.js starts this and ends it when it is no longer needed.
// A classic worker, not a module: MediaPipe loads its own script with importScripts, which modules don't have.
const SMALL = 512; // px of the longer side of the copy for clicks and the list of layers
const ready = import('./cutout.mjs');
let Cut = null, segmenterPromise = null;

async function segmenter(mode) {
  segmenterPromise ??= (async () => {
    const { FilesetResolver, ImageSegmenter } = await import('../vendor/mediapipe/vision_bundle.mjs');
    const files = await FilesetResolver.forVisionTasks('/vendor/mediapipe');
    const made = await ImageSegmenter.createFromOptions(files, {
      baseOptions: { modelAssetPath: '/vendor/mediapipe/selfie_segmenter.tflite', delegate: 'GPU' },
      runningMode: mode, outputConfidenceMasks: true, outputCategoryMask: false,
    });
    return Object.assign(made, { __mode: mode }); // setting a mode it has already took three seconds
  })().catch(e => { segmenterPromise = null; throw e; });
  const seg = await segmenterPromise;
  if (seg.__mode !== mode) { await seg.setOptions({ runningMode: mode }); seg.__mode = mode; }
  return seg;
}
const LEAST = .015; // of the picture; less is nobody
/** How sure the segmenter is of a person, per point: { data (0 to 1), w, h }; null when there is nobody. */
async function personIn(src, videoTime) {
  const seg = await segmenter(videoTime == null ? 'IMAGE' : 'VIDEO');
  const result = videoTime == null ? seg.segment(src) : seg.segmentForVideo(src, videoTime), m = result.confidenceMasks?.[0];
  const seen = m ? { data: m.getAsFloat32Array().slice(), w: m.width, h: m.height } : null;
  result.close?.();
  if (!seen) return null;
  let sum = 0;
  for (const v of seen.data) sum += Cut.sure(v);
  return sum / seen.data.length > LEAST ? seen : null;
}

const newCanvas = (w, h) => new OffscreenCanvas(Math.max(1, Math.round(w)), Math.max(1, Math.round(h)));
const toCanvas = ({ w, h, data }) => { const c = newCanvas(w, h); c.getContext('2d', { willReadFrequently: true }).putImageData(new ImageData(data, w, h), 0, 0); return c; };

// Two finer models for photos (vendor/cutter). `person` knows real people, down to their hair, but falls apart on drawings; `figure` knows
// drawn characters and whatever else stands out. `person` counts wrongly on some graphics cards, so it always runs on the processor.
const MODELS = {
  person: { file: 'person.onnx', on: ['wasm'], shorter: 512, most: 512 * 768, from: .5, by: .5 },
  figure: { file: 'figure.onnx', on: ['webgpu', 'wasm'], square: 1024, from: 0, by: 1 },
};
const sessions = {};
async function sessionOf(name, on) {
  return sessions[name] ??= (async () => {
    const ort = await import('../vendor/cutter/ort.webgpu.min.mjs');
    ort.env.wasm.wasmPaths = new URL('../vendor/cutter/', location.href).href; ort.env.wasm.numThreads = 1; ort.env.logLevel = 'error';
    return { ort, on, run: await ort.InferenceSession.create(`/vendor/cutter/${MODELS[name].file}`, { executionProviders: [on === 'webgpu' ? { name: on, storageBufferCacheMode: 'lazyRelease' } : on] }) };
  })().catch(e => { delete sessions[name]; throw e; });
}
/** What a model sees in a photo ({ w, h, data }): how much of each point belongs to it, { data (0 to 1), w, h }. */
async function matte(name, photo) {
  const M = MODELS[name], { w, h } = photo, k = M.square ? M.square / Math.max(w, h) : Math.min(M.shorter / Math.min(w, h), Math.sqrt(M.most / (w * h)));
  const to = v => (M.square ? Math.max(1, Math.round(v * k)) : Math.min(2048, Math.max(32, Math.round(v * k / 32) * 32))), iw = to(w), ih = to(h), W = M.square ?? iw, H = M.square ?? ih, dx = (W - iw) >> 1, dy = (H - ih) >> 1;
  const g = newCanvas(W, H).getContext('2d', { willReadFrequently: true }), from = await createImageBitmap(toCanvas(photo), { resizeWidth: iw, resizeHeight: ih, resizeQuality: 'high' });
  g.fillStyle = '#000'; g.fillRect(0, 0, W, H); g.drawImage(from, dx, dy); from.close();
  const { data } = g.getImageData(0, 0, W, H), n = W * H, put = new Float32Array(3 * n);
  for (let i = 0; i < n; i++) for (let c = 0; c < 3; c++) put[c * n + i] = (data[i * 4 + c] / 255 - M.from) / M.by;
  let error;
  for (const on of M.on) {
    if (on === 'webgpu' && !await navigator.gpu?.requestAdapter().catch(() => null)) continue;
    try {
      const { ort, run, on: has } = await sessionOf(name, on);
      if (has !== on && on === 'webgpu') continue; // it failed there before
      const input = new ort.Tensor('float32', put, [1, 3, H, W]), out = (await run.run({ [run.inputNames[0]]: input }))[run.outputNames[0]], all = await out.getData(), seen = new Float32Array(iw * ih);
      for (let y = 0; y < ih; y++) seen.set(all.subarray((y + dy) * W + dx, (y + dy) * W + dx + iw), y * iw);
      input.dispose(); out.dispose();
      return { data: seen, w: iw, h: ih };
    } catch (e) { error = e; const bad = await sessions[name]?.catch(() => null); delete sessions[name]; bad?.run.release().catch(() => {}); }
  }
  throw error ?? new Error('model');
}
const cropped = ({ w, data }, [x0, y0, cw, ch]) => {
  const out = new Uint8ClampedArray(cw * ch * 4);
  for (let y = 0; y < ch; y++) { const from = ((y + y0) * w + x0) * 4; out.set(data.subarray(from, from + cw * 4), y * cw * 4); }
  return { w: cw, h: ch, data: out };
};
/** The part of the photo with what was seen, and some room around it. */
const spotOf = (photo, seen) => around(photo, Cut.bounds(Uint8Array.from(seen.data, v => (v > .5 ? 255 : 0)), seen.w, seen.h), seen);
function around({ w, h }, s, of) {
  if (!s) return null;
  const kx = w / of.w, ky = h / of.h, pad = .14 * Math.max(s[2] * kx, s[3] * ky), x0 = Math.max(0, Math.floor(s[0] * kx - pad)), y0 = Math.max(0, Math.floor(s[1] * ky - pad));
  return [x0, y0, Math.min(w, Math.ceil((s[0] + s[2]) * kx + pad)) - x0, Math.min(h, Math.ceil((s[1] + s[3]) * ky + pad)) - y0];
}
const fills = ({ w, h }, spot) => spot[2] * spot[3] >= w * h * .7;
/** A model sees only so many points across, so what fills a small part of the photo is looked at from nearer. `see` gets that part. */
async function closer(photo, spot, see) {
  const { w, h } = photo;
  if (!spot || fills(photo, spot)) return see(photo, [0, 0, w, h]);
  const [x0, y0, cw, ch] = spot, near = await see(cropped(photo, spot), spot);
  if (!near) return null;
  const mask = new Uint8Array(w * h);
  for (let y = 0; y < ch; y++) mask.set(near.subarray(y * cw, (y + 1) * cw), (y + y0) * w + x0);
  return mask;
}
// From AGREE on, the two that know people mean the same person: a real one. Under DOUBT they don't, unless the finer one HOLDS all that the
// other saw: a face, with its hair. These numbers, and the two below, come from 42 pictures with real, drawn and no people in them.
const AGREE = .8, DOUBT = .5, HOLDS = .8;
/** The people in a photo, or the figure in a drawing, as a mask as large as the photo, or null. */
async function personMask(photo) {
  const { w, h } = photo, first = await personIn(toCanvas(photo)), full = mask => (mask && Cut.bounds(mask, w, h) ? mask : null), part = ([x, y, cw, ch]) => [x / w, y / h, cw / w, ch / h];
  const rough = async () => first && full(await closer(photo, spotOf(photo, first), async piece => { const seen = piece === photo ? first : await personIn(toCanvas(piece)); return seen && Cut.fromPerson(piece, seen); }));
  try {
    let real = null, same = 0;
    if (first) {
      real = full(await closer(photo, spotOf(photo, first), async (piece, at) => {
        const seen = await matte('person', piece);
        same = Cut.agree(seen, first, part(at));
        return same >= DOUBT || Cut.holds(seen, first, part(at)) >= HOLDS ? Cut.fromMatte(piece, seen) : null;
      }));
      if (real && same >= AGREE) return real;
    }
    const far = await matte('figure', photo), spot = spotOf(photo, far);
    let sum = 0;
    for (const v of far.data) sum += v;
    if (spot && sum > far.data.length * LEAST) {
      if (real && same >= DOUBT && Cut.clear(far, .5) < .6) return real; // people it sees through
      // From nearer it sometimes loses what it saw. Then the one that knows people is asked, and otherwise the first look counts.
      const near = await closer(photo, spot, async (piece, at) => {
        if (piece === photo) return null;
        for (const [name, how, least] of [['figure', 'agree', DOUBT], ['person', 'holds', HOLDS]]) { const seen = await matte(name, piece); if (Cut[how](seen, far, part(at)) >= least) return Cut.fromMatte(piece, seen); }
        return null;
      }), found = full(near ?? Cut.fromMatte(photo, fills(photo, spot) ? far : Cut.firm(far)));
      if (found) return found;
    }
    return real ?? (first && Cut.clear(first, .1) >= .7 ? rough() : null); // only outlines before a light, seen clearly
  } catch (e) { console.warn('cutter', e); }
  return rough(); // without the finer models, as before them
}
/** What stands out inside a loop drawn by hand (`area`, a mask), or null when nothing does. */
async function inLoop(photo, area) {
  const spot = around(photo, Cut.bounds(area, photo.w, photo.h), photo), mask = spot && await closer(photo, spot, part => personMask(part));
  if (!mask) return null;
  let all = 0, kept = 0;
  for (let i = 0; i < mask.length; i++) { if (!area[i]) mask[i] = 0; else { all++; if (mask[i] > 127) kept++; } }
  return kept > all * .08 ? mask : null;
}

/** See standOut in person.js. `smaller`: whether the photo was made smaller. */
async function standOut(photo, smaller) {
  let mask = Cut.alreadyCut(photo) ? Cut.alphaOf(photo) : await personMask(photo);
  const person = !!mask;
  if (!mask && Cut.plainGround(photo)) { // a thing before a plain wall
    mask = Cut.byColour(photo);
    let n = 0; for (const v of mask) if (v > 127) n++;
    if (n < mask.length * .02 || n > mask.length * .75) mask = null;
  }
  return mask && { ...dressed(photo, mask, smaller), person };
}
/** The pictures a poster needs of what `mask` keeps. */
function dressed(photo, mask, smaller) {
  const { w, h } = photo;
  let core = null;
  if (smaller) {
    const data = new Uint8ClampedArray(w * h * 4), solid = i => mask[i] >= 250;
    for (let y = 2; y < h - 2; y++) for (let x = 2; x < w - 2; x++) { const i = y * w + x; if (solid(i) && solid(i - 2) && solid(i + 2) && solid(i - 2 * w) && solid(i + 2 * w)) data[i * 4 + 3] = 255; }
    core = toCanvas({ w, h, data }).transferToImageBitmap();
  }
  const cut = toCanvas({ w, h, data: Cut.finish(photo, mask) }), s = Math.min(1, SMALL / Math.max(w, h)), small = newCanvas(w * s, h * s), g = small.getContext('2d', { willReadFrequently: true });
  g.imageSmoothingQuality = 'high'; g.drawImage(cut, 0, 0, small.width, small.height);
  return { cut: cut.transferToImageBitmap(), core, small: small.transferToImageBitmap(), person: true };
}

/** Get ready for a photo. */
const warm = async () => { await Promise.all([segmenter('IMAGE'), sessionOf('person', 'wasm')]); };

const jobs = { warm, standOut, dressed, personMask, inLoop, byColour: photo => Cut.byColour(photo), async seen(frame, time) { try { return await personIn(frame, time); } finally { frame.close(); } } };
onmessage = async ({ data: { id, job, from } }) => {
  try {
    Cut ??= await ready;
    const done = await jobs[job](...from);
    postMessage({ id, done }, done?.cut ? [done.cut, done.small, ...(done.core ? [done.core] : [])] : done ? [(done.data ?? done).buffer] : []);
  } catch (e) { postMessage({ id, failed: String(e?.message ?? e) }); }
};
