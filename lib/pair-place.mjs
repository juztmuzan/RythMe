import path from 'node:path';

/** Where the two halves of a moving photo go: { jpg, mov }, with one name. It ends in "MP", which Android asks for.
 *  `chosen` is what the user picked in the save window, and only that file may be replaced (with its other half);
 *  when the name had to change, or a video of that name is there already, both get a number.
 *  @param {string} chosen @param {(file: string) => boolean} exists */
export function pairPlace(chosen, exists) {
  const base = path.basename(chosen).replace(/\.(jpe?g|mov)$/i, '').replace(/[ ._-]+MP$/, '').trim() || 'rythme';
  const place = name => ({ jpg: path.join(path.dirname(chosen), `${name}.MP.jpg`), mov: path.join(path.dirname(chosen), `${name}.MP.mov`) });
  const first = place(base);
  if (first.jpg.toLowerCase() === path.normalize(chosen).toLowerCase() && exists(first.jpg)) return first;
  for (let n = 1; ; n++) {
    const p = n === 1 ? first : place(`${base} ${n}`);
    if (!exists(p.jpg) && !exists(p.mov)) return p;
  }
}
