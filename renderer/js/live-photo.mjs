// A photo that moves, the way phones keep it. Nothing is encoded here, only put together:
//  - Android ("Motion Photo 1.0"): one JPEG with the video behind the picture, and XMP that says so.
//    https://developer.android.com/media/platform/motion-photo-format. Xiaomi reads this too.
//  - iPhone ("Live Photo"): a JPEG and a MOV that carry the same identifier, in Apple's maker note of the
//    one and in the QuickTime metadata of the other. The MOV also marks the moment of the still.
//  - The albums of other makers look for marks of their own beside it. None of them is published; they are as
//    described in LibLivePhoto, https://github.com/21Z121Z1/LibLivePhoto:
//     vivo, iQOO: three fields in the XMP and a box behind the video.
//     OPPO, realme, OnePlus: four fields in the XMP and a flag in the Exif comment. They turn a photo down that also
//      has the fields of Google's first version (MicroVideo...), so those must stay out.
//     Samsung: a name in front of the video and a table at the very end of the file.
// The JPEG made here is all of it at once; a phone skips what it does not know. Huawei and Honor want a table of their
// own at the very end, where Samsung's is.

const text = new TextEncoder();
const join = (...parts) => {
  const all = parts.flat(Infinity).map(p => (typeof p === 'string' ? text.encode(p) : typeof p === 'number' ? [p] : p));
  const out = new Uint8Array(all.reduce((n, p) => n + p.length, 0));
  let at = 0;
  for (const p of all) { out.set(p, at); at += p.length; }
  return out;
};
const u16 = v => Uint8Array.of(v >> 8 & 255, v & 255);
const u32 = v => Uint8Array.of(v >>> 24, v >>> 16 & 255, v >>> 8 & 255, v & 255);
const zeros = n => new Uint8Array(n);
const viewOf = b => new DataView(b.buffer, b.byteOffset, b.byteLength);
const two = n => String(n).padStart(2, '0');
/** Local time in its parts, with the distance to UTC as +07:00. */
function timeOf(d) {
  const off = -d.getTimezoneOffset(), zone = `${off < 0 ? '-' : '+'}${two(Math.floor(Math.abs(off) / 60))}:${two(Math.abs(off) % 60)}`;
  return { day: [d.getFullYear(), two(d.getMonth() + 1), two(d.getDate())], clock: [d.getHours(), d.getMinutes(), d.getSeconds()].map(two).join(':'), zone };
}

// ---- The picture -------------------------------------------------------------------------
const BYTES = 7, ASCII = 2, SHORT = 3, LONG = 4;
/** One table of tags, big-endian. `base`: where it starts, counted from what its offsets count from. */
function tagTable(tags, base) {
  const rows = [], more = [];
  let at = base + 2 + tags.length * 12 + 4;
  for (const [tag, type, value] of tags) {
    const data = type === SHORT ? u16(value) : type === LONG ? u32(value) : type === ASCII ? join(value, 0) : value;
    const count = type === SHORT || type === LONG ? 1 : data.length;
    if (data.length <= 4) { rows.push(join(u16(tag), u16(type), u32(count), data, zeros(4 - data.length))); continue; }
    rows.push(join(u16(tag), u16(type), u32(count), u32(at)));
    const even = join(data, zeros(data.length % 2));
    more.push(even); at += even.length;
  }
  return join(u16(tags.length), rows, u32(0), more);
}
function exif({ id, width, height, date }) {
  const { day, clock, zone } = timeOf(date), when = `${day.join(':')} ${clock}`;
  const head = join('Apple iOS', 0, 0, 1, 'MM'); // the offsets in the note count from its own start
  const note = join(head, tagTable([[0x11, ASCII, id]], head.length));
  const main = at => tagTable([[0x112, SHORT, 1], [0x131, ASCII, 'RythMe'], [0x132, ASCII, when], [0x8769, LONG, at]], 8);
  const first = main(0), at = 8 + first.length;
  return join('Exif', 0, 0, 'MM', u16(42), u32(8), main(at), tagTable([
    [0x9000, BYTES, text.encode('0232')], [0x9003, ASCII, when], [0x9004, ASCII, when], [0x9010, ASCII, zone], [0x9011, ASCII, zone],
    [0x927c, BYTES, note], [0x9286, BYTES, join('ASCII', 0, 0, 0, 'oplus_8388608')], [0xa001, SHORT, 1], [0xa002, LONG, width], [0xa003, LONG, height],
  ], at));
}
/** `length`: from the start of the video to the end of the file. */
const xmp = (length, at) => {
  const us = Math.round(at * 1e6);
  return join('http://ns.adobe.com/xap/1.0/', 0, `<x:xmpmeta xmlns:x="adobe:ns:meta/"><rdf:RDF xmlns:rdf="http://www.w3.org/1999/02/22-rdf-syntax-ns#"><rdf:Description rdf:about=""
 xmlns:GCamera="http://ns.google.com/photos/1.0/camera/" xmlns:Container="http://ns.google.com/photos/1.0/container/" xmlns:Item="http://ns.google.com/photos/1.0/container/item/"
 xmlns:VCamera="http://ns.vivo.com/photos/1.0/camera/" VCamera:VMotionPhotoVersion="1" VCamera:VMotionPhotoSource="1" VCamera:VMediaKitVersion="1.0.0.9"
 GCamera:MotionPhoto="1" GCamera:MotionPhotoVersion="1" GCamera:MotionPhotoPresentationTimestampUs="${us}"
 xmlns:OpCamera="http://ns.oplus.com/photos/1.0/camera/" OpCamera:OLivePhotoVersion="2" OpCamera:VideoLength="${length}" OpCamera:MotionPhotoPrimaryPresentationTimestampUs="${us}" OpCamera:MotionPhotoOwner="oplus">
<Container:Directory><rdf:Seq>
<rdf:li rdf:parseType="Resource"><Container:Item Item:Mime="image/jpeg" Item:Semantic="Primary" Item:Length="0" Item:Padding="${SAMSUNG.length}"/></rdf:li>
<rdf:li rdf:parseType="Resource"><Container:Item Item:Mime="video/mp4" Item:Semantic="MotionPhoto" Item:Length="${length}" Item:Padding="0"/></rdf:li>
</rdf:Seq></Container:Directory></rdf:Description></rdf:RDF></x:xmpmeta>`);
};
/** vivo's mark, as a box that belongs to the video: every other player passes over it. */
const vivoBox = () => {
  const own = 'motionphoto00010001000000000', facts = JSON.stringify({ 'com.android.camera.livephoto': own, version: 2203 });
  return box('uuid', 'vivoMediaExtInfo', 'vivo', facts, u32(facts.length), 'cameralbum!',
    u32(47), own, u32(0xffffffff), Uint8Array.of(0x1b, 0x2a, 0x39, 0x48, 0x57, 0x66, 0x75, 0x84, 0x93, 0xa2, 0xb3));
};
const u32le = v => u32(v).reverse(), SAMSUNG = join(0, 0, 0x30, 0x0a, u32le(16), 'MotionPhoto_Data');
/** Samsung's table, which says how far in front of it the name is. In a box, so that it is part of the video for others. */
const samsungBox = size => {
  const named = SAMSUNG.length + size, table = join('SEFH', u32le(107), u32le(1), SAMSUNG.subarray(0, 4), u32le(named + 8), u32le(named));
  return box('free', table, u32le(table.length), 'SEFT');
};
/** Put `video` (MP4) behind the JPEG `still`. `at`: the second of the video the still shows.
 *  @param {Uint8Array} still @param {Uint8Array} video */
export function motionJpeg(still, video, { id, at = 0, width, height, date = new Date() }) {
  if (still[0] !== 0xff || still[1] !== 0xd8) throw new Error('not a JPEG');
  const kept = [], own = join(video, vivoBox()), film = join(own, samsungBox(own.length));
  let i = 2;
  // Headers up to the picture itself. JFIF, Exif and XMP make room for ours; a colour profile stays.
  while (still[i] === 0xff && still[i + 1] !== 0xda) {
    const end = i + 2 + (still[i + 2] << 8 | still[i + 3]);
    if (end > still.length) throw new Error('damaged JPEG');
    if (still[i + 1] !== 0xe0 && still[i + 1] !== 0xe1) kept.push(still.subarray(i, end));
    i = end;
  }
  const part = data => join(0xff, 0xe1, u16(data.length + 2), data);
  return join(0xff, 0xd8, part(exif({ id, width, height, date })), part(xmp(film.length, at)), kept, still.subarray(i), SAMSUNG, film);
}

// ---- The video ---------------------------------------------------------------------------
const box = (type, ...parts) => { const body = join(parts); return join(u32(body.length + 8), type, body); };
const full = (type, flags, ...parts) => box(type, u32(flags), parts);
/** The boxes in `b`: [{ type, all, body }]. */
function boxes(b) {
  const out = [], v = viewOf(b);
  for (let i = 0; i + 8 <= b.length;) {
    let size = v.getUint32(i), head = 8;
    if (size === 1) { size = Number(v.getBigUint64(i + 8)); head = 16; } else if (size === 0) size = b.length - i;
    if (size < head || i + size > b.length) throw new Error('damaged video');
    out.push({ type: String.fromCharCode(...b.subarray(i + 4, i + 8)), all: b.subarray(i, i + size), body: b.subarray(i + head, i + size) });
    i += size;
  }
  return out;
}
const pick = (list, type) => list.find(x => x.type === type)?.body;
const STILL_TIME = 'com.apple.quicktime.still-image-time', RATE = 600, HELD = 20; // units of 1/600 s
/** The track with one sample in it: "the still is here". */
function stillTrack({ track, video, at, scale, offset }) {
  const held = Math.max(1, Math.round(HELD / RATE * scale)), start = Math.round(at * scale);
  const matrix = join(u32(0x10000), zeros(12), u32(0x10000), zeros(12), u32(0x40000000));
  const handler = (kind, sub, name) => full('hdlr', 0, kind, sub, zeros(12), name.length, name);
  return box('trak',
    full('tkhd', 15, zeros(8), u32(track), zeros(4), u32(start + held), zeros(16), matrix, zeros(8)),
    start ? box('edts', full('elst', 0, u32(2), u32(start), u32(0xffffffff), u32(0x10000), u32(held), u32(0), u32(0x10000))) : [],
    box('tref', box('cdsc', u32(video))),
    box('mdia',
      full('mdhd', 0, zeros(8), u32(RATE), u32(HELD), u16(0x55c4), u16(0)),
      handler('mhlr', 'meta', 'Metadata'),
      box('minf',
        box('gmhd', full('gmin', 0, u16(0x40), u16(0x8000), u16(0x8000), u16(0x8000), zeros(4))),
        handler('dhlr', 'url ', 'Data'),
        box('dinf', full('dref', 0, u32(1), full('url ', 1))),
        box('stbl',
          full('stsd', 0, u32(1), box('mebx', zeros(6), u16(1), box('keys', box(u32(1), box('keyd', 'mdta', STILL_TIME), box('dtyp', u32(0), u32(65)))))), // 65: a signed byte
          full('stts', 0, u32(1), u32(1), u32(HELD)), full('stsc', 0, u32(1), u32(1), u32(1), u32(1)),
          full('stsz', 0, u32(9), u32(1)), full('stco', 0, u32(1), u32(offset))))));
}
/** The film's own metadata, in QuickTime's form with written-out keys. */
const metaOf = entries => box('meta', // no version here, unlike in MP4
  full('hdlr', 0, zeros(4), 'mdta', zeros(12), 0),
  full('keys', 0, u32(entries.length), entries.map(([key]) => box('mdta', key))),
  box('ilst', entries.map(([, value], i) => box(u32(i + 1), box('data', u32(1), u32(0), value)))));
/** Mark a MOV as the moving half of a Live Photo. Its index has to stand behind the pictures, so that nothing in it moves.
 *  @param {Uint8Array} mov */
export function pairedMov(mov, { id, at = 0, date = new Date() }) {
  const top = boxes(mov), last = top.at(-1);
  if (last?.type !== 'moov') throw new Error('the index is not at the end');
  const parts = boxes(last.body), mvhd = pick(parts, 'mvhd').slice(), v = viewOf(mvhd);
  const scale = v.getUint32(mvhd[0] ? 20 : 12), track = v.getUint32(mvhd.length - 4);
  const film = parts.filter(p => p.type === 'trak').map(p => boxes(p.body))
    .find(t => String.fromCharCode(...pick(boxes(pick(t, 'mdia')), 'hdlr').subarray(8, 12)) === 'vide');
  if (!film) throw new Error('no video in it');
  const tkhd = pick(film, 'tkhd'), video = viewOf(tkhd).getUint32(tkhd[0] ? 20 : 12);
  v.setUint32(mvhd.length - 4, track + 1);
  const { day, clock, zone } = timeOf(date);
  const meta = metaOf([['com.apple.quicktime.content.identifier', id], ['com.apple.quicktime.creationdate', `${day.join('-')}T${clock}${zone.replace(':', '')}`], ['com.apple.quicktime.software', 'RythMe']]);
  const index = offset => box('moov', box('mvhd', mvhd), parts.filter(p => p.type !== 'mvhd' && p.type !== 'meta').map(p => p.all), stillTrack({ track, video, at, scale, offset }), meta);
  const before = mov.length - last.all.length, size = index(0).length;
  return join(mov.subarray(0, before), index(before + size + 8), box('mdat', u32(9), u32(1), 0xff));
}
