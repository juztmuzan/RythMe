// The row at the top right, beside the window's own buttons: search, the streak and the profile.
import { state, on, streak } from './state.js';
import { el, $, icon } from './ui.js';
import { go } from './views.js';
import { flame } from './flame.js';
import { openStreak, streakLine } from './streak.js';
import { avatar, profileName } from './profile.js';
import { say } from './i18n.js';

/** The search page, ready to type in; also when it is open already and scrolled down. */
export function openSearch() {
  go('search');
  document.querySelector('.find-input')?.focus({ preventScroll: true });
}

export function mountTop() {
  const you = el('button.glass.top-you', { on: { click: () => go('you') } });
  const fire = el('button.glass.top-streak', { on: { click: openStreak } });
  $('#top').append(
    el('button.glass.top-search', { title: `${say('Cari')} (Ctrl+F)`, on: { click: openSearch } }, icon('search', { size: 17 }), el('span', { textContent: say('Cari lagu, artis, atau album') }), el('kbd', { textContent: 'Ctrl F', attrs: { 'aria-hidden': 'true' } })),
    fire, you);

  const drawYou = () => {
    you.replaceChildren(avatar(40));
    you.title = profileName() || say('Kamu');
    you.setAttribute('aria-label', you.title);
  };
  // Grey until today's minutes are in. It stands still: moving without end it would have the whole window drawn again all the time.
  let drawn = '';
  const drawStreak = () => {
    const st = streak(), level = st.today ? st.level : 0, label = say`${st.days} hari beruntun`;
    fire.hidden = !state.settings.streakOnHome;
    fire.title = `${label}\n${streakLine(st)}`;
    fire.setAttribute('aria-label', label);
    if (drawn === (drawn = `${level} ${st.days}`)) return;
    const f = flame(level, 22);
    fire.replaceChildren(f, el('b', { textContent: String(st.days) }));
    fire.onpointerenter = () => f.burn(st.today);
    fire.onpointerleave = () => f.burn(false);
  };
  drawYou();
  drawStreak();
  on('profile', drawYou);
  for (const ev of ['plays', 'streak', 'track']) on(ev, drawStreak); // 'track': a new day may have begun meanwhile
  on('settings', k => { if (k === 'streakOnHome') drawStreak(); });
}
