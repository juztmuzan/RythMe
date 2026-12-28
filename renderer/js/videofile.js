// MediaRecorder writes fragmented MP4 (or WebM) without an overall duration, which
// Windows and many apps (WhatsApp, Instagram uploads) cannot read. Rewrite the
// recording as a standard MP4 with the index at the front, without re-encoding.
import { Input, Output, Conversion, BlobSource, BufferSource, BufferTarget, Mp4OutputFormat, MovOutputFormat, ALL_FORMATS } from '../vendor/mediabunny.min.mjs';

async function rewrite(source, format) {
  const input = new Input({ source, formats: ALL_FORMATS });
  const output = new Output({ format, target: new BufferTarget() });
  const conversion = await Conversion.init({ input, output });
  if (!conversion.isValid) throw new Error('cannot convert recording');
  await conversion.execute();
  return output.target.buffer;
}
/** The same pictures as a QuickTime film with the index at the end, for live-photo.mjs.
 *  @param {ArrayBuffer} bytes */
export const asMov = bytes => rewrite(new BufferSource(bytes), new MovOutputFormat({ fastStart: false }));

/** @returns {Promise<{ bytes: ArrayBuffer, ext: string }>} */
export async function finishVideo(chunks, mime) {
  const recorded = new Blob(chunks, { type: mime });
  try {
    return { bytes: await rewrite(new BlobSource(recorded), new Mp4OutputFormat({ fastStart: 'in-memory' })), ext: 'mp4' };
  } catch (e) {
    console.warn('video rewrite failed, saving the recording as is', e);
    return { bytes: await recorded.arrayBuffer(), ext: mime.startsWith('video/mp4') ? 'mp4' : 'webm' };
  }
}
