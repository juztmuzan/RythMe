// The order in which a poster's things lie on each other, from back to front: a list of keys, one for each
// card ('k' + song), each sticker or text ('i' + its id), and the person cut out of the photo.
export const PERSON = 'orang';
export const cardKey = c => 'k' + c.id, itemKey = it => 'i' + it.id;

const isCard = key => key[0] === 'k';
/** `order` with what is gone left out and what is new put in: a card on the highest card, the person before
 *  all cards, a sticker or text in front of everything. `cards` come from back to front. */
export function tidy(order, cards, items) {
  const known = new Set([PERSON, ...cards, ...items]), out = [...new Set(order ?? [])].filter(k => known.has(k));
  const onCards = key => out.splice(out.findLastIndex(isCard) + 1, 0, key);
  for (const k of cards) if (!out.includes(k)) onCards(k);
  if (!out.includes(PERSON)) onCards(PERSON);
  for (const k of items) if (!out.includes(k)) out.push(k);
  return out;
}
/** The cards were laid out anew: they share out the places cards had, `cards` from back to front. */
export const relay = (order, cards) => { const next = [...cards]; return order.map(k => (isCard(k) ? next.shift() : k)); };
/** Put `key` right in front of `other`; without one, behind everything. */
export function place(order, key, other = null) {
  const out = order.filter(k => k !== key);
  out.splice(other === null ? 0 : out.indexOf(other) + 1, 0, key);
  return out;
}
/** One step to the front (1) or back (-1): past the next one that `touches` it, so that the step can be seen; past any if none does. */
export function step(order, key, by, touches) {
  const at = order.indexOf(key);
  let to = at + by;
  while (order[to] && !touches(order[to])) to += by;
  if (!order[to]) to = at + by;
  return order[to] ? order.toSpliced(at, 1).toSpliced(to, 0, key) : order;
}
