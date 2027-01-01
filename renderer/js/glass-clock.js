// The time cut from clear glass: tall, narrow numerals that bend what lies behind them at their edge and carry a hair of light around it.
// Drawn once a minute.
import { el } from './ui.js';
import { lettersGlass } from './liquid.js';
import { fx } from './perf.mjs';
import { GLIDE, moves } from './motion.js';
import { MAP, pane } from './letters.mjs';
import { drawTime, layout } from './numerals.mjs';

const sheet = (w, h) => Object.assign(document.createElement('canvas'), { width: w, height: h });

/** `time` as pictures: the letters, the bend map, the light on them and the shadow. `height`: of a numeral, in CSS px. */
function cut(time, height, thin) {
  const k = Math.min(2, devicePixelRatio, 1300 / (height * 3)), H = height * k, pad = Math.ceil(H * .14), { width, s } = layout(time, H);
  const w = Math.ceil(width + pad * 2), h = Math.ceil(H + pad * 2), text = sheet(w, h), g = text.getContext('2d', { willReadFrequently: true });
  g.fillStyle = '#fff'; drawTime(g, time, pad, pad, H);
  const map = sheet(w, h), light = sheet(w, h), made = pane(g.getImageData(0, 0, w, h).data, w, h, { rim: s * .42, k, thin });
  map.getContext('2d').putImageData(new ImageData(made.map, w, h), 0, 0); light.getContext('2d').putImageData(new ImageData(made.light, w, h), 0, 0);
  const small = Math.min(1, MAP / Math.sqrt(w * h)), bend = sheet(Math.round(w * small), Math.round(h * small)), bg = bend.getContext('2d');
  bg.imageSmoothingQuality = 'high'; bg.drawImage(map, 0, 0, bend.width, bend.height);
  // A faint shadow around the letters, never under them: glass stays clear
  const shade = sheet(w, h), hg = shade.getContext('2d');
  hg.filter = `blur(${H * .05}px)`; hg.globalAlpha = .26; hg.drawImage(text, 0, H * .015); hg.filter = 'none'; hg.globalAlpha = 1;
  hg.globalCompositeOperation = 'source-in'; hg.fillStyle = '#000'; hg.fillRect(0, 0, w, h);
  hg.globalCompositeOperation = 'destination-out'; hg.drawImage(text, 0, 0);
  const url = c => `url(${c.toDataURL()})`;
  return { w: w / k, h: h / k, pad: pad / k, text: url(text), light: url(light), shade: url(shade), map: bend.toDataURL(), scale: 2 * s * 1.1 / k };
}

/** A clock in `box`. draw(time, kind, height): kind is glass or line; draws only what changed. */
export function glassClock(box) {
  let key = '';
  return { draw(time, kind, height) {
    const lens = kind === 'glass' && fx.lens, now = [time, kind, Math.round(height), lens].join();
    if (now === key || height < 20) return;
    key = now;
    const p = cut(time, height, kind === 'line'), old = [...box.children];
    const node = el('div.sg-time', { dataset: { kind } }, ...kind === 'line' ? [el('i.sg-rim')] : [el('i.sg-shade'), el('i.sg-lens'), el('i.sg-body'), el('i.sg-rim')]);
    for (const [k, v] of Object.entries({ width: `${p.w}px`, height: `${p.h}px`, margin: `${-p.pad}px`, '--text': p.text, '--rim': p.light, '--shade': p.shade, '--lens': lens ? lettersGlass(p.w, p.h, p.map, p.scale) : 'blur(6px)' })) node.style.setProperty(k, v);
    box.append(node);
    if (!old.length || !moves()) { old.forEach(n => n.remove()); return; }
    node.animate([{ opacity: 0, transform: 'scale(.96)' }, { opacity: 1, transform: 'none' }], { duration: 520, easing: GLIDE });
    old.forEach(n => n.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 380, easing: GLIDE, fill: 'forwards' }).finished.then(() => n.remove(), () => n.remove()));
  } };
}
