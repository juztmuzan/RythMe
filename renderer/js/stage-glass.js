// The style Kaca: a line of lyrics as thick, clear glass. The rim of every letter bends what lies behind it (a photo or a moving video) and
// catches the light; the words themselves stay text on the page, and fill with light as they are sung.
import { el } from './ui.js';
import { lettersGlass } from './liquid.js';
import { fx } from './perf.mjs';
import { GLIDE, moves } from './motion.js';

const MOST = 1.1e6; // pixels of a sheet: a line on a very large screen is drawn a little coarser
let turn = 0;

export function glassLines() {
  const worker = new Worker(new URL('./glass-worker.js', import.meta.url), { type: 'module' }), waiting = new Map();
  worker.onmessage = ({ data }) => { waiting.get(data.id)?.(data); waiting.delete(data.id); };

  /** The letters exactly where the page has them. */
  const sheet = (node, spans) => {
    const css = getComputedStyle(node), size = parseFloat(css.fontSize), pad = Math.ceil(size * .22), W = node.offsetWidth + pad * 2, H = node.offsetHeight + pad * 2;
    const k = Math.min(devicePixelRatio, 1.5, Math.sqrt(MOST / (W * H))), w = Math.ceil(W * k), h = Math.ceil(H * k), c = new OffscreenCanvas(w, h), g = c.getContext('2d');
    g.scale(k, k);
    g.font = `${css.fontWeight} ${size}px ${css.fontFamily}`; g.letterSpacing = css.letterSpacing; g.fillStyle = '#fff';
    for (const s of spans) {
      const own = getComputedStyle(s), top = parseFloat(own.paddingTop), room = s.offsetHeight - top - parseFloat(own.paddingBottom), m = g.measureText(s.textContent);
      g.fillText(s.textContent, pad + s.offsetLeft + parseFloat(own.paddingLeft), pad + s.offsetTop + top + (room - m.fontBoundingBoxAscent - m.fontBoundingBoxDescent) / 2 + m.fontBoundingBoxAscent);
    }
    return { bits: c.transferToImageBitmap(), w, h, W: w / k, H: h / k, k, size, pad };
  };

  return {
    /** Cuts the glass of a line; it is put on with wear(). */
    cut(it) {
      if (it.glass) return it.glass;
      const { bits, W, H, size, pad, ...s } = sheet(it.node, it.spans), id = ++turn, tall = size * .72 * s.k;
      it.glass = new Promise(ok => { waiting.set(id, ok); worker.postMessage({ id, bits, w: s.w, h: s.h, tall, how: { rim: tall * .13, k: s.k } }, [bits]); }).then(async made => {
        const url = {};
        for (const n of ['text', 'map', 'shine']) url[n] = URL.createObjectURL(made[n]);
        await Promise.all(Object.values(url).map(u => { const p = new Image(); p.src = u; return p.decode().catch(() => {}); }));
        return { url, W, H, pad, scale: 2 * size * .72 * .27 };
      });
      return it.glass;
    },
    async wear(it) {
      const g = await this.cut(it);
      if (!it.node.isConnected || it.worn) return;
      it.worn = true;
      const css = { '--text': `url(${g.url.text})`, '--rim': `url(${g.url.shine})`, '--lens': fx.lens ? lettersGlass(g.W, g.H, g.url.map, g.scale, `line${turn++ % 2}`) : 'blur(6px)', '--pad': `${-g.pad}px` };
      for (const [k, v] of Object.entries(css)) it.node.style.setProperty(k, v);
      const parts = ['lens', 'rim'].map(n => el(`i.sg-${n}`));
      it.node.prepend(...parts);
      it.node.classList.add('worn');
      if (moves()) for (const p of parts) p.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 260, easing: GLIDE });
    },
    drop(it) { it.glass?.then(g => setTimeout(() => Object.values(g.url).forEach(URL.revokeObjectURL), 700)); },
    stop() { worker.terminate(); waiting.clear(); },
  };
}
