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
    return ImageSegmenter.createFromOptions(files, {
      baseOptions: { modelAssetPath: '/vendor/mediapipe/selfie_segmenter.tflite', delegate: 'GPU' },
      runningMode: 'IMAGE', outputConfidenceMasks: true, outputCategoryMask: false,
    });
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

/** The people in a photo as a mask as large as the photo, or null. The segmenter sees 256 points across, so it
 *  looks a second time, only at the part they are in. */
async function personMask(photo) {
  const { w, h } = photo, first = await personIn(toCanvas(photo));
  if (!first) return null;
  const spot = Cut.bounds(Uint8Array.from(first.data, v => (v > .5 ? 255 : 0)), first.w, first.h);
  let mask = null;
  if (spot) {
    const pad = .14 * Math.max(spot[2] / first.w * w, spot[3] / first.h * h), x0 = Math.max(0, Math.floor(spot[0] / first.w * w - pad)), y0 = Math.max(0, Math.floor(spot[1] / first.h * h - pad));
    const x1 = Math.min(w, Math.ceil((spot[0] + spot[2]) / first.w * w + pad)), y1 = Math.min(h, Math.ceil((spot[1] + spot[3]) / first.h * h + pad)), cw = x1 - x0, ch = y1 - y0;
    if (cw * ch < w * h * .7) {
      const data = new Uint8ClampedArray(cw * ch * 4);
      for (let y = 0; y < ch; y++) { const from = ((y + y0) * w + x0) * 4; data.set(photo.data.subarray(from, from + cw * 4), y * cw * 4); }
      const part = { w: cw, h: ch, data }, near = await personIn(toCanvas(part));
      if (near) { const small = Cut.fromPerson(part, near); mask = new Uint8Array(w * h); for (let y = 0; y < ch; y++) mask.set(small.subarray(y * cw, (y + 1) * cw), (y + y0) * w + x0); }
    }
  }
  mask ??= Cut.fromPerson(photo, first);
  return Cut.bounds(mask, w, h) ? mask : null;
}

/** See standOut in person.js. `core`: whether the photo was made smaller. */
async function standOut(photo, smaller) {
  const { w, h } = photo;
  let mask = Cut.alreadyCut(photo) ? Cut.alphaOf(photo) : await personMask(photo);
  const person = !!mask;
  if (!mask && Cut.plainGround(photo)) { // a thing before a plain wall
    mask = Cut.byColour(photo);
    let n = 0; for (const v of mask) if (v > 127) n++;
    if (n < mask.length * .02 || n > mask.length * .75) mask = null;
  }
  if (!mask) return null;
  let core = null;
  if (smaller) {
    const data = new Uint8ClampedArray(w * h * 4), solid = i => mask[i] >= 250;
    for (let y = 2; y < h - 2; y++) for (let x = 2; x < w - 2; x++) { const i = y * w + x; if (solid(i) && solid(i - 2) && solid(i + 2) && solid(i - 2 * w) && solid(i + 2 * w)) data[i * 4 + 3] = 255; }
    core = toCanvas({ w, h, data }).transferToImageBitmap();
  }
  const cut = toCanvas({ w, h, data: Cut.finish(photo, mask) }), s = Math.min(1, SMALL / Math.max(w, h)), small = newCanvas(w * s, h * s), g = small.getContext('2d', { willReadFrequently: true });
  g.imageSmoothingQuality = 'high'; g.drawImage(cut, 0, 0, small.width, small.height);
  return { cut: cut.transferToImageBitmap(), core, small: small.transferToImageBitmap(), person };
}

const jobs = { standOut, personMask, byColour: photo => Cut.byColour(photo), async seen(frame, time) { try { return await personIn(frame, time); } finally { frame.close(); } } };
onmessage = async ({ data: { id, job, from } }) => {
  try {
    Cut ??= await ready;
    const done = await jobs[job](...from);
    postMessage({ id, done }, done?.cut ? [done.cut, done.small, ...(done.core ? [done.core] : [])] : done ? [(done.data ?? done).buffer] : []);
  } catch (e) { postMessage({ id, failed: String(e?.message ?? e) }); }
};
