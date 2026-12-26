// fetch with an end: a server that takes the call and then stays silent would keep a page loading forever.
import { say } from './i18n.mjs';

const LIMIT = 30e3;

export async function fetch(input, init) {
  try {
    return await globalThis.fetch(input, { ...init, signal: init?.signal ?? AbortSignal.timeout(LIMIT) });
  } catch (e) {
    if (e?.name === 'TimeoutError') throw new Error(say('Server tidak menjawab. Coba lagi nanti.'), { cause: e });
    throw e;
  }
}

/** The whole answer, but no more than `limit` bytes of it: an endless one would fill the memory. */
export async function bytes(response, limit) {
  const parts = [];
  let size = 0;
  for await (const part of response.body ?? []) { // leaving the loop also hangs up
    size += part.length;
    if (size > limit) throw new Error('the answer is too large');
    parts.push(part);
  }
  return Buffer.concat(parts, size);
}

const IMAGE_HOSTS = /(^|\.)(googleusercontent\.com|ytimg\.com|ggpht\.com|scdn\.co|spotifycdn\.com|mzstatic\.com)$/;
/** A cover from one of the servers that have them: { type, body }. A server that sends us on may only name another of these. */
export async function picture(address) {
  let u = new URL(address);
  for (let hops = 0; hops < 4; hops++) {
    if (u.protocol !== 'https:' || !IMAGE_HOSTS.test(u.hostname)) throw new Error('not a server of covers');
    const r = await fetch(u.href, { redirect: 'manual' }), to = r.status >= 300 && r.status < 400 && r.headers.get('location');
    if (to) { await r.body?.cancel(); u = new URL(to, u); continue; }
    const type = r.headers.get('content-type') ?? 'image/jpeg';
    if (!r.ok || !/^image\/(?!svg)/i.test(type)) throw new Error(`no picture (${r.status})`); // an SVG can hold a script
    return { type, body: await bytes(r, 20e6) };
  }
  throw new Error('sent on too often');
}
