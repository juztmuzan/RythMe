// Hands one moving photo to a phone on the same network, through a page opened by scanning a QR code. Chat apps make
// photos anew and lose the movement; this way the file arrives as it is.
// Apart from the remote on purpose: this address gives that one photo and nothing else, and only while its window is open.
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { randomBytes } from 'node:crypto';
import QRCode from 'qrcode';
import { lanAddress, sameKey } from './remote.mjs';
import { say, lang } from './i18n.mjs';

let server = null;

/**
 * Offer a photo. One that was offered before is no longer.
 * @param {object} o
 * @param {string} o.dir  folder of send.html, its icon and its font
 * @param {string} o.name  of the files, without the ending
 * @param {Uint8Array} o.jpg
 * @param {Uint8Array} o.mov  its other half, for iPhones
 * @param {() => void} [o.onTaken]  a phone has the whole photo
 * @returns {Promise<{ url: string, qr: string }>}
 */
export async function start({ dir, name, jpg, mov, onTaken = () => {}, ip = lanAddress() }) {
  stop();
  if (!ip) throw new Error(say('Komputer ini tidak terhubung ke jaringan lokal (Wi-Fi/LAN).'));
  const key = randomBytes(16).toString('hex');
  const files = { '/photo': [Buffer.from(jpg), 'image/jpeg', `${name}.jpg`], '/video': [Buffer.from(mov), 'video/quicktime', `${name}.mov`] };
  const parts = { '/font': ['fonts/PlusJakartaSans.ttf', 'font/ttf'], '/icon': ['icon.png', 'image/png'] };
  const made = server = createServer(async (req, res) => {
    const send = (code, body, type = 'text/plain', more = {}) => res.writeHead(code, { 'Content-Type': type, 'Content-Length': Buffer.byteLength(body), 'Cache-Control': 'no-store', 'Referrer-Policy': 'no-referrer', 'X-Content-Type-Options': 'nosniff', ...more }).end(req.method === 'HEAD' ? undefined : body);
    let u;
    try { u = new URL(req.url, 'http://x'); } catch { send(400, ''); return; }
    if (!sameKey(u.searchParams.get('k'), key)) { send(403, ''); return; }
    if (req.method !== 'GET' && req.method !== 'HEAD') { send(405, ''); return; }
    try {
      if (u.pathname === '/') {
        const page = await readFile(path.join(dir, 'send.html'), 'utf8');
        send(200, page.replace('lang="id"', `lang="${lang}"`).replaceAll('%KEY%', key).replace(/\{\{(.+?)\}\}/g, (_, text) => say(text)), 'text/html; charset=utf-8');
      } else if (Object.hasOwn(parts, u.pathname)) {
        const [file, type] = parts[u.pathname];
        send(200, await readFile(path.join(dir, file)), type);
      } else if (Object.hasOwn(files, u.pathname)) {
        const [bytes, type, as] = files[u.pathname], saving = u.searchParams.has('save');
        if (saving && req.method === 'GET' && u.pathname === '/photo') res.once('finish', onTaken);
        send(200, bytes, type, saving ? { 'Content-Disposition': `attachment; filename="${as.replace(/[^\x20-\x7e]|["\\%]/g, '_')}"; filename*=UTF-8''${encodeURIComponent(as)}` } : {});
      } else send(404, '');
    } catch (e) {
      console.error('send', e.message);
      if (res.headersSent) res.destroy(); else send(500, '');
    }
  });
  made.maxConnections = 50;
  await new Promise((resolve, reject) => {
    made.once('error', reject);
    made.once('close', () => reject(new Error('closed'))); // stopped before it could listen: it never will
    made.listen(0, ip, resolve);
  });
  made.on('error', e => console.error('send', e.message));
  const url = `http://${ip}:${made.address().port}/?k=${key}`;
  return { url, qr: await QRCode.toDataURL(url, { margin: 1, width: 480 }) };
}

export function stop() {
  server?.close();
  server?.closeAllConnections();
  server = null;
}
