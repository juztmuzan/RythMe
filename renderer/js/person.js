// Finding the people in a picture or video, with the segmenter that ships with the app. Nothing leaves the PC. The work is done beside
// the page, in cut-worker.js.
import { newCanvas } from './studio.js';
import { sure } from './cutout.mjs';

const REST = 20e3; // ms without work after which the worker is ended: its models hold up to 2 GB, and are back in a second or two
const STUCK = 180e3; // ms without an answer after which it won't come any more: a graphics driver can stop in the middle of the work
let worker = null, timer = 0, count = 0;
const waiting = new Map(); // number of a job → what to do with its answer
function end(error) {
  worker?.terminate(); worker = null;
  for (const { no } of waiting.values()) no(error);
  waiting.clear();
}
function ask(job, from, move = []) {
  clearTimeout(timer);
  timer = setTimeout(() => end(new Error('no answer')), STUCK);
  if (!worker) {
    worker = new Worker(new URL('./cut-worker.js', import.meta.url));
    worker.onerror = e => end(new Error(e.message || 'worker'));
    worker.onmessage = ({ data: { id, done, failed } }) => {
      const { ok, no } = waiting.get(id);
      waiting.delete(id);
      clearTimeout(timer);
      timer = waiting.size ? setTimeout(() => end(new Error('no answer')), STUCK) : setTimeout(end, REST);
      if (failed) no(new Error(failed)); else ok(done);
    };
  }
  return new Promise((ok, no) => { waiting.set(++count, { ok, no }); worker.postMessage({ id: count, job, from }, move); });
}

/** How sure the segmenter is of a person in a frame of a video, per point: { data (0 to 1), w, h }; null when there is nobody. */
export async function personIn(video, time) { const frame = await frameOf(video); return ask('seen', [frame, time], [frame]); }
/** The picture a video shows. Just after its start, and when it begins again, there is none for a moment. */
async function frameOf(video) {
  for (let left = 150; ; left--) try { return await createImageBitmap(video); } catch (e) { if (!left) throw e; await new Promise(r => setTimeout(r, 15)); }
}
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

/** Load what cuts people out, while a photo is still being chosen. It goes again when none comes. */
export const warm = () => { ask('warm', []).catch(e => console.warn('warm', e)); };
/** The people in a photo ({ w, h, data }) as a mask as large as the photo, or null. */
export const personMask = photo => ask('personMask', [photo]);
/** The photo without what hangs together with its border and has its colours, as a mask. */
export const colourMask = photo => ask('byColour', [photo]);

/** What stands out inside a loop drawn by hand (`area`, a mask), or null. */
export const inLoop = (photo, area) => ask('inLoop', [photo, area]);

const LARGEST = 2048; // px of the longer side that are worked on
const scaleOf = img => Math.min(1, LARGEST / Math.max(img.width, img.height));
/** The photo at the size it is worked on. */
export const workPhoto = img => pixels(img, scaleOf(img));
/** The same as standOut, with a mask made by hand: `photo` from workPhoto(img). */
export const dressed = (img, photo, mask) => ask('dressed', [photo, mask, scaleOf(img) < 1]);
/** What stands out in a photo, ready to lie on a poster: { cut, core, small, person }. `cut` is the finished cut-out, `small` a small copy;
 *  `core` is where it is solid, so that a larger photo can fill it with its own sharper pixels. Null when nothing does. */
export function standOut(img) {
  const k = scaleOf(img), photo = pixels(img, k);
  return ask('standOut', [photo, k < 1], [photo.data.buffer]);
}
