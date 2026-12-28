import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { ffmpegPath } from '../lib/decode.mjs';
import { pairPlace } from '../lib/pair-place.mjs';
import { motionJpeg, pairedMov } from '../renderer/js/live-photo.mjs';

const skip = ffmpegPath() ? false : 'ffmpeg is not installed';
const ID = '7A1C2E90-5B7D-4F0E-9C52-0D3B6F1E8A44', date = new Date(2026, 11, 28, 9, 5, 7);
const ffmpeg = (...args) => execFileSync(ffmpegPath(), ['-v', 'error', ...args], { maxBuffer: 1 << 26 });
const jpeg = () => ffmpeg('-f', 'lavfi', '-i', 'testsrc=size=90x160', '-frames:v', '1', '-f', 'mjpeg', '-');
async function room(t) { const dir = await mkdtemp(path.join(tmpdir(), 'live-')); t.after(() => rm(dir, { recursive: true, force: true })); return dir; }
/** What ffmpeg says about a file, and what goes wrong when it plays it to the end. */
const told = file => spawnSync(ffmpegPath(), ['-hide_banner', '-i', file], { encoding: 'utf8' }).stderr;
const faults = file => spawnSync(ffmpegPath(), ['-v', 'warning', '-xerror', '-i', file, '-map', '0:v', '-map_metadata', '-1', '-map_metadata:s:v', '-1', '-f', 'null', '-'], { encoding: 'utf8' }).stderr.trim();
const film = (file, ...more) => ffmpeg('-y', '-f', 'lavfi', '-i', 'testsrc=size=90x160:rate=30:duration=3', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', ...more, file);

test('the photo holds its video, and says where', { skip }, async t => {
  const still = jpeg(), video = Buffer.from('....ftypisom, a video'), out = Buffer.from(motionJpeg(still, video, { id: ID, width: 90, height: 160, date }));
  assert.equal(out.subarray(0, 4).toString('hex'), 'ffd8ffe1');
  assert.equal(out.subarray(6, 12).toString('latin1'), 'Exif\0\0'); // phones want it first
  const says = out.toString('latin1'), length = +/Item:Semantic="MotionPhoto" Item:Length="(\d+)"/.exec(says)[1], film = out.subarray(-length);
  assert.ok(film.subarray(0, video.length).equals(video)); // counted from the end of the file, that is where it starts
  assert.match(says, /GCamera:MotionPhoto="1" GCamera:MotionPhotoVersion="1" GCamera:MotionPhotoPresentationTimestampUs="0"/);
  assert.ok(says.includes('2026:12:28 09:05:07\0'));
  const file = path.join(await room(t), 'a.jpg');
  await writeFile(file, out);
  assert.match(told(file), /mjpeg.*90x160/);
  assert.equal(faults(file), '');
});
test('the marks of vivo, OPPO and Samsung lead to the same video', { skip }, () => {
  const video = Buffer.from('....ftypisom, a video'), out = Buffer.from(motionJpeg(jpeg(), video, { id: ID, width: 90, height: 160, date })), says = out.toString('latin1');
  const length = +/Item:Semantic="MotionPhoto" Item:Length="(\d+)"/.exec(says)[1], from = out.length - length;
  // vivo: fields, and a box right behind the video
  assert.match(says, /xmlns:VCamera="http:\/\/ns\.vivo\.com\/photos\/1\.0\/camera\/" VCamera:VMotionPhotoVersion="1" VCamera:VMotionPhotoSource="1"/);
  const at = from + video.length, vivo = out.subarray(at, at + out.readUInt32BE(at));
  assert.equal(vivo.toString('latin1', 4, 28), 'uuidvivoMediaExtInfovivo');
  const end = vivo.indexOf('cameralbum!'), facts = vivo.toString('latin1', 28, end - 4);
  assert.equal(vivo.readUInt32BE(end - 4), facts.length);
  assert.equal(JSON.parse(facts)['com.android.camera.livephoto'].length, 28);
  assert.equal(vivo.length - end - 11, 47);
  // OPPO: fields and the flag; the fields of Google's first version would make its album refuse the photo
  assert.ok(says.includes(`OpCamera:VideoLength="${length}"`) && says.includes('ASCII\0\0\0oplus_8388608'));
  assert.doesNotMatch(says, /MicroVideo/);
  // Samsung: from the end of the file to the table, from the table to the name, and behind the name the video
  assert.equal(out.toString('latin1', out.length - 4), 'SEFT');
  const table = out.length - 8 - out.readUInt32LE(out.length - 8);
  assert.equal(out.toString('latin1', table, table + 4), 'SEFH');
  assert.equal(out.readUInt32LE(table + 8), 1);
  assert.equal(out.readUInt16LE(table + 14), 0x0a30);
  const start = table - out.readUInt32LE(table + 16), size = out.readUInt32LE(table + 20);
  assert.equal(out.toString('latin1', start + 8, start + 8 + out.readUInt32LE(start + 4)), 'MotionPhoto_Data');
  assert.equal(start + 24, from);
  assert.ok(out.subarray(from, start + size).equals(Buffer.concat([video, vivo])));
  assert.match(says, /Item:Semantic="Primary" Item:Length="0" Item:Padding="24"/);
  // and all of it is whole boxes, so a player that reads to the end finds nothing odd
  const box = at + vivo.length;
  assert.equal(out.toString('latin1', box + 4, box + 8), 'free');
  assert.equal(box + out.readUInt32BE(box), out.length);
});
test('Apple\'s maker note leads to the identifier', { skip }, () => {
  const out = Buffer.from(motionJpeg(jpeg(), Buffer.alloc(8), { id: ID, width: 90, height: 160, date })), tiff = 12;
  const tags = at => new Map(Array.from({ length: out.readUInt16BE(at) }, (_, i) => { const p = at + 2 + i * 12; return [out.readUInt16BE(p), { count: out.readUInt32BE(p + 4), value: out.readUInt32BE(p + 8) }]; }));
  const main = tags(tiff + 8), more = tags(tiff + main.get(0x8769).value), note = tiff + more.get(0x927c).value;
  assert.deepEqual([...more.keys()], [...more.keys()].sort((a, b) => a - b));
  assert.equal(out.toString('latin1', note, note + 14), 'Apple iOS\0\0\x01MM');
  const own = tags(note + 14).get(0x11);
  assert.equal(out.toString('latin1', note + own.value, note + own.value + own.count), ID + '\0');
  assert.ok(own.value + own.count <= more.get(0x927c).count);
});
test('a colour profile stays, an old Exif goes', () => {
  const part = (mark, body) => Buffer.concat([Buffer.from([0xff, mark, 0, body.length + 2]), Buffer.from(body)]);
  const scan = Buffer.from([0xff, 0xda, 0, 2, 1, 2, 3, 0xff, 0xd9]);
  const still = Buffer.concat([Buffer.from([0xff, 0xd8]), part(0xe0, 'JFIF'), part(0xe1, 'old one'), part(0xe2, 'ICC_PROFILE'), scan]);
  const says = Buffer.from(motionJpeg(still, Buffer.from('v'), { id: ID, width: 1, height: 1, date })).toString('latin1');
  assert.ok(says.includes('ICC_PROFILE') && !says.includes('JFIF') && !says.includes('old one'));
  assert.ok(says.includes(scan.toString('latin1') + '\0\0\x30\x0a'));
  assert.throws(() => motionJpeg(Buffer.from('nope'), Buffer.alloc(1), { id: ID }), /JPEG/);
});
for (const at of [0, 1.5]) test(`the MOV carries the same identifier and marks the still at ${at} s`, { skip }, async t => {
  const dir = await room(t), file = path.join(dir, 'a.mov');
  film(file);
  const plain = await readFile(file), out = Buffer.from(pairedMov(plain, { id: ID, at, date }));
  await writeFile(file, out);
  const says = told(file);
  assert.match(says, new RegExp(`com\\.apple\\.quicktime\\.content\\.identifier: ${ID}`));
  assert.match(says, /com\.apple\.quicktime\.creationdate: 2026-12-28T09:05:07[+-]\d{4}/);
  assert.match(says, /Video: h264.*90x160/);
  assert.match(says, /Data: none \(mebx/);
  assert.match(says, /Duration: 00:00:03\.0/);
  assert.equal(faults(file), '');
  // The one sample of the added track: the key's number, then -1 as iPhones write it.
  assert.equal(out.subarray(-9).toString('hex'), '0000000900000001ff');
  const packet = ffmpeg('-i', file, '-map', '0:d', '-c', 'copy', '-copyts', '-f', 'framecrc', '-').toString().split('\n').find(l => /^0,/.test(l)).split(',').map(Number);
  assert.equal(packet[2] / 600, at);
  assert.equal(packet[4], 9);
});
test('a video with its index in front is refused instead of broken', { skip }, async t => {
  const file = path.join(await room(t), 'a.mov');
  film(file, '-movflags', '+faststart');
  await assert.rejects(async () => pairedMov(await readFile(file), { id: ID }), /index/);
});
test('both halves get one name, and only the chosen file is replaced', () => {
  const at = name => path.join('C:', 'Foto', name), pair = (chosen, ...there) => pairPlace(at(chosen), f => there.map(at).includes(f));
  const is = name => ({ jpg: at(`${name}.MP.jpg`), mov: at(`${name}.MP.mov`) });
  assert.deepEqual(pair('poster.MP.jpg'), is('poster'));
  assert.deepEqual(pair('poster.jpg'), is('poster'));
  assert.deepEqual(pair('Liburan.JPG'), is('Liburan'));
  assert.deepEqual(pair('poster.MP.jpg', 'poster.MP.jpg', 'poster.MP.mov'), is('poster')); // the user said yes to replacing it
  assert.deepEqual(pair('poster.jpg', 'poster.jpg', 'poster.MP.jpg'), is('poster 2')); // yes to another file
  assert.deepEqual(pair('poster.MP.jpg', 'poster.MP.mov'), is('poster 2')); // nobody was asked about the video
  assert.deepEqual(pair('LAMP.jpg'), is('LAMP'));
  assert.match(path.basename(pair('LAMP.jpg').jpg), /^([^\s/\\][^/\\]*MP)\.(JPG|jpg|JPEG|jpeg|HEIC|heic|AVIF|avif)$/); // the rule in Google's text
});
