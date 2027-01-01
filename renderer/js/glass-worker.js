// Cuts lines of lyrics out of glass beside the page (letters.mjs), so the song and the picture go on while it works.
import { MAP, pane } from './letters.mjs';

const picture = async (w, h, paint) => { const c = new OffscreenCanvas(w, h), g = c.getContext('2d'); paint(g); return c.convertToBlob(); };
onmessage = async ({ data: { id, bits, w, h, tall, how } }) => {
  const { map, light } = pane(new Uint8Array(await createImageBitmap(bits).then(b => { const c = new OffscreenCanvas(w, h), g = c.getContext('2d'); g.drawImage(b, 0, 0); return g.getImageData(0, 0, w, h).data.buffer; })), w, h, how);
  const put = data => g => g.putImageData(new ImageData(data, w, h), 0, 0);
  // Over the words: their light, and a soft shadow around the letters, never under them, for glass stays clear
  const over = new OffscreenCanvas(w, h); put(light)(over.getContext('2d'));
  const shine = g => {
    g.filter = `blur(${tall * .1}px)`; g.globalAlpha = .38; g.drawImage(bits, 0, tall * .03); g.filter = 'none'; g.globalAlpha = 1;
    g.globalCompositeOperation = 'source-in'; g.fillStyle = '#000'; g.fillRect(0, 0, w, h);
    g.globalCompositeOperation = 'destination-out'; g.drawImage(bits, 0, 0);
    g.globalCompositeOperation = 'source-over'; g.drawImage(over, 0, 0);
  };
  const whole = new OffscreenCanvas(w, h), small = Math.min(1, MAP / Math.sqrt(w * h)); put(map)(whole.getContext('2d'));
  const bend = g => { g.imageSmoothingQuality = 'high'; g.drawImage(whole, 0, 0, g.canvas.width, g.canvas.height); };
  const [text, a, b] = await Promise.all([picture(w, h, g => g.drawImage(bits, 0, 0)), picture(Math.round(w * small), Math.round(h * small), bend), picture(w, h, shine)]);
  postMessage({ id, text, map: a, shine: b });
};
