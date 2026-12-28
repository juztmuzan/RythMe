// Finding the people in a picture or video, with the segmenter that ships with the app. Nothing leaves the PC.
import { newCanvas } from './studio.js';
import { clamp } from './ui.js';
import * as Cut from './cutout.mjs';

let segmenterPromise = null;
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
export async function personIn(src, videoTime) {
  const seg = await segmenter(videoTime == null ? 'IMAGE' : 'VIDEO');
  const result = videoTime == null ? seg.segment(src) : seg.segmentForVideo(src, videoTime), m = result.confidenceMasks?.[0];
  const seen = m ? { data: m.getAsFloat32Array().slice(), w: m.width, h: m.height } : null;
  result.close?.();
  if (!seen) return null;
  let sum = 0;
  for (const v of seen.data) sum += sure(v);
  return sum / seen.data.length > LEAST ? seen : null;
}
const sure = v => { const t = clamp((v - .3) / .45, 0, 1); return t * t * (3 - 2 * t); };
/** The same as a see-through picture, drawn on `canvas`. */
export function maskCanvas(seen, canvas = newCanvas(1, 1)) {
  canvas.width = seen.w; canvas.height = seen.h;
  const g = canvas.getContext('2d'), img = g.createImageData(seen.w, seen.h);
  for (let i = 0; i < seen.data.length; i++) img.data[i * 4 + 3] = sure(seen.data[i]) * 255;
  g.putImageData(img, 0, 0);
  return canvas;
}

/** A picture's pixels, `k` times its size, and back: { w, h, data }. */
export const pixels = (img, k = 1) => {
  const c = newCanvas(img.width * k, img.height * k), g = c.getContext('2d', { willReadFrequently: true });
  g.imageSmoothingQuality = 'high'; g.drawImage(img, 0, 0, c.width, c.height);
  return { w: c.width, h: c.height, data: g.getImageData(0, 0, c.width, c.height).data };
};
export const toCanvas = ({ w, h, data }) => { const c = newCanvas(w, h); c.getContext('2d').putImageData(new ImageData(data, w, h), 0, 0); return c; };

/** The people in a photo as a mask as large as the photo, or null. The segmenter sees 256 points across, so it
 *  looks a second time, only at the part they are in. */
export async function personMask(photo) {
  const { w, h } = photo, all = toCanvas(photo), first = await personIn(all);
  if (!first) return null;
  const spot = Cut.bounds(Uint8Array.from(first.data, v => (v > .5 ? 255 : 0)), first.w, first.h);
  let mask = null;
  if (spot) {
    const pad = .14 * Math.max(spot[2] / first.w * w, spot[3] / first.h * h), x0 = Math.max(0, Math.floor(spot[0] / first.w * w - pad)), y0 = Math.max(0, Math.floor(spot[1] / first.h * h - pad));
    const x1 = Math.min(w, Math.ceil((spot[0] + spot[2]) / first.w * w + pad)), y1 = Math.min(h, Math.ceil((spot[1] + spot[3]) / first.h * h + pad)), cw = x1 - x0, ch = y1 - y0;
    if (cw * ch < w * h * .7) {
      const part = newCanvas(cw, ch); part.getContext('2d').drawImage(all, -x0, -y0);
      const near = await personIn(part);
      if (near) { const small = Cut.fromPerson(pixels(part), near); mask = new Uint8Array(w * h); for (let y = 0; y < ch; y++) mask.set(small.subarray(y * cw, (y + 1) * cw), (y + y0) * w + x0); }
    }
  }
  mask ??= Cut.fromPerson(photo, first);
  return Cut.bounds(mask, w, h) ? mask : null;
}

const LARGEST = 2048; // px of the longer side that are worked on
/** What stands out in a photo, ready to lie on a poster: { cut, core, person }. `cut` is the finished cut-out;
 *  `core` is where it is solid, so that a larger photo can fill it with its own sharper pixels. Null when nothing does. */
export async function standOut(img) {
  const k = Math.min(1, LARGEST / Math.max(img.width, img.height)), photo = pixels(img, k), { w, h } = photo;
  let mask = Cut.alreadyCut(photo) ? Cut.alphaOf(photo) : await personMask(photo);
  const person = !!mask;
  if (!mask && Cut.plainGround(photo)) { // a thing before a plain wall
    mask = Cut.byColour(photo);
    let n = 0; for (const v of mask) if (v > 127) n++;
    if (n < mask.length * .02 || n > mask.length * .75) mask = null;
  }
  if (!mask) return null;
  let core = null;
  if (k < 1) {
    const data = new Uint8ClampedArray(w * h * 4), solid = i => mask[i] >= 250;
    for (let y = 2; y < h - 2; y++) for (let x = 2; x < w - 2; x++) { const i = y * w + x; if (solid(i) && solid(i - 2) && solid(i + 2) && solid(i - 2 * w) && solid(i + 2 * w)) data[i * 4 + 3] = 255; }
    core = toCanvas({ w, h, data });
  }
  return { cut: toCanvas({ w, h, data: Cut.finish(photo, mask) }), core, person };
}
