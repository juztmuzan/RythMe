// "Lirik hidup": what the words of a song are about. A word such as rain, fire or star calls its own weather on the stage at the moment it is
// sung. Pure logic: it finds the words and decides how long each weather stays; stage-weather.js draws it.
const LIST = {
  rain: 'rain rains raining rainy raindrops storm storms stormy thunder tears teardrop teardrops cry cries crying cried hujan gerimis badai menangis tangis tangisan',
  fire: 'fire fires flame flames burn burns burning burned burnt ember embers ash ashes hell inferno api bara terbakar membakar membara',
  snow: 'snow snows snowing snowflake snowflakes winter cold freeze freezing frozen ice icy salju dingin beku membeku',
  stars: 'star stars starlight sky skies moon moonlight night nights midnight galaxy universe constellation constellations bintang langit malam rembulan purnama',
  petals: 'flower flowers rose roses petal petals bloom blooming blossom blossoms garden wildflower sunflower lily daisy bunga mawar melati mekar',
  sea: 'sea seas ocean oceans wave waves tide tides drown drowns drowning drowned swim swimming river rivers shore beach underwater sinking laut lautan samudra samudera ombak gelombang tenggelam pantai sungai',
  light: 'sun sunlight sunshine sunset sunsets sunrise light lights shine shines shining golden glow glowing dawn daylight matahari mentari cahaya sinar bersinar fajar senja',
};
/** Japanese and Korean put no spaces between words, or glue their endings on. */
const PARTS = {
  rain: '雨 涙 嵐 눈물 비가', fire: '炎 火花 燃え 불꽃', snow: '雪 凍え 冬 겨울 눈꽃', stars: '星 夜空 月 별빛 밤하늘 달빛', petals: '花 桜 꽃잎 꽃이',
  sea: '海 波 바다 파도', light: '光 太陽 夕日 朝日 햇살 태양',
};
export const WEATHERS = Object.keys(LIST);
const WORDS = new Map(WEATHERS.flatMap(k => LIST[k].split(' ').map(w => [w, k])));
const PIECES = WEATHERS.flatMap(k => PARTS[k].split(' ').map(w => [w, k]));

/** The weather a word calls, or null. */
export function weatherOf(word) {
  const w = String(word).toLowerCase().normalize('NFKC').replace(/^[^\p{L}]+|(?:['’]s)?[^\p{L}]*$/gu, '');
  if (!w) return null;
  return WORDS.get(w) ?? (/[\u3040-\u30ff\u3400-\u9fff\uac00-\ud7af]/.test(w) ? PIECES.find(([p]) => w.includes(p))?.[1] ?? null : null);
}

const LEAD = 1.3; // seconds a weather comes before its word: it has just unfolded when the word is sung
const HOLD = 6.5; // seconds a weather stays after its last word
const LEAST = 3;  // and before another may take its place
/** lines: [{ time, end, text, words? }] in order; each weather begins a moment before the word that calls it. Returns [{ start, end, kind, word }], one after the other, never two at once. */
export function weathers(lines) {
  const out = [];
  for (const l of lines) {
    const end = Math.max(l.time + .5, l.end ?? l.time + 4), text = l.text ?? '';
    let seen = 0;
    const words = l.words?.length ? l.words : text.split(/\s+/).filter(Boolean).map(w => { const from = text.indexOf(w, seen); seen = from + w.length; return { text: w, time: l.time + (end - l.time) * from / text.length }; });
    for (const w of words) {
      const kind = weatherOf(w.text), on = out.at(-1), start = Math.max(0, w.time - LEAD);
      if (!kind) continue;
      if (!on || start >= on.end) out.push({ start, end: w.time + HOLD, kind, word: w.text.trim() });
      else if (on.kind === kind) on.end = Math.max(on.end, w.time + HOLD);
      else if (start - on.start >= LEAST) { on.end = start; out.push({ start, end: w.time + HOLD, kind, word: w.text.trim() }); }
    }
  }
  return out;
}
/** The weather at the moment t, or null. */
export function weatherAt(list, t) {
  let a = 0, b = list.length;
  while (a < b) { const m = (a + b) >> 1; if (list[m].start <= t) a = m + 1; else b = m; }
  return a && t < list[a - 1].end ? list[a - 1].kind : null;
}
