// The user's own stickers for the poster, one folder each: the cut-out, and the photo and mask it was
// made from, so that it can be touched up later without losing anything.
import { mkdir, readdir, rename, rm, stat, writeFile } from 'node:fs/promises';
import { randomUUID } from 'node:crypto';
import path from 'node:path';

const ID = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;
const FILES = { cut: 'cut.png', photo: 'photo.webp', mask: 'mask.png' };
const MOST = 40e6; // bytes of one file
const STARTS = { cut: 'png', photo: 'webp', mask: 'png' };
const is = { png: b => b.length > 8 && b.readUInt32BE(0) === 0x89504e47, webp: b => b.toString('latin1', 0, 4) === 'RIFF' && b.toString('latin1', 8, 12) === 'WEBP' };

const folder = (dir, id) => { if (!ID.test(id)) throw new Error('no such sticker'); return path.join(dir, id); };

/** Newest first: [{ id, at }]. */
export async function list(dir) {
  const all = await Promise.all((await readdir(dir).catch(() => [])).filter(id => ID.test(id)).map(async id => ({ id, at: Math.round((await stat(path.join(dir, id, FILES.cut)).catch(() => null))?.mtimeMs ?? 0) })));
  return all.filter(s => s.at).sort((a, b) => b.at - a.at);
}

/** Keep a sticker; with an `id` it takes the place of that one. The old one stays until the new one is whole. */
export async function save(dir, id, parts) {
  const to = folder(dir, id ??= randomUUID()), making = `${to}.new`, old = `${to}.old`;
  const files = Object.entries(FILES).map(([part, name]) => {
    const bytes = Buffer.from(parts?.[part] ?? []);
    if (bytes.length > MOST || !is[STARTS[part]](bytes)) throw new Error('not a picture');
    return [name, bytes];
  });
  await rm(making, { recursive: true, force: true });
  await mkdir(making, { recursive: true });
  for (const [name, bytes] of files) await writeFile(path.join(making, name), bytes);
  await rm(old, { recursive: true, force: true });
  const before = await rename(to, old).then(() => true, () => false);
  try { await rename(making, to); } catch (e) { if (before) await rename(old, to); throw e; }
  await rm(old, { recursive: true, force: true }).catch(() => {});
  return { id, at: Math.round((await stat(path.join(to, FILES.cut))).mtimeMs) };
}

export const remove = (dir, id) => rm(folder(dir, id), { recursive: true, force: true });

/** The file behind /stickers/<id>/<name>, relative to `dir`; null for anything else. */
export function fileOf(rest) {
  const [id, name, more] = rest.split('/');
  return more === undefined && ID.test(id) && Object.values(FILES).includes(name) ? path.join(id, name) : null;
}
