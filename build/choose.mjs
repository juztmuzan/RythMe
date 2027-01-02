// Which Electron the robot (renew.mjs) goes for, and how it asks the internet.
import { later } from '../lib/daily.mjs';

const DAY = 864e5, majorOf = v => Number(v.split('.')[0]);

/**
 * The versions to try, best first. `times`: { version: date } from npm; `current`: the one in use. A version has to be `days` old, and a new
 * major four weeks, so others have met its faults. When a new major turns out not to work, the newest of the one before is next.
 */
export function choose(times, current, now = Date.now(), days = 7) {
  const age = v => (now - Date.parse(times[v])) / DAY, best = new Map();
  for (const v of Object.keys(times)) {
    if (!/^\d+\.\d+\.\d+$/.test(v) || !later(v, current) || !(age(v) >= days)) continue;
    const major = majorOf(v);
    if (major !== majorOf(current) && !(age(`${major}.0.0`) >= 28)) continue;
    if (!best.has(major) || later(v, best.get(major))) best.set(major, v);
  }
  return [...best.values()].sort((a, b) => (later(a, b) ? -1 : 1));
}
/**
 * `ask()` once more when the connection breaks, `times` at most. The robot stands still for minutes while it builds; GitHub hangs up meanwhile,
 * and the first request afterwards goes out on that dead connection: "fetch failed".
 */
export async function again(ask, pause = 5000, times = 2) {
  for (let left = times; ; left--) {
    try { return await ask(); } catch (e) {
      if (!left) throw e;
      console.warn(`${e.message} (${e.cause?.code ?? e.name}), once more`);
      await new Promise(r => setTimeout(r, pause));
    }
  }
}
/** The number after this one: a renewal is a repair. */
export const nextVersion = v => v.replace(/\d+$/, n => Number(n) + 1);
/** The beta of the version after `v`: one more than the betas that `tags` (v1.9.1-beta.1, …) already hold. */
export function nextBeta(v, tags) {
  const start = `${nextVersion(v)}-beta.`, used = tags.filter(t => t.startsWith(`v${start}`)).map(t => Number(t.slice(start.length + 1)));
  return start + (Math.max(0, ...used) + 1);
}
/** Whether the schedule may release again: RythMe is 228 MB, so nobody has to fetch it more than about once a month. */
export const due = (releases, now = Date.now()) => releases.every(r => r.draft || r.prerelease || now - Date.parse(r.published_at) >= 25 * DAY);
/**
 * The release that an earlier run made and tried out, but that GitHub didn't publish (it answered HTTP 500 on 2027-01-02). `now`: the version on
 * main, which is already the new one then; a beta isn't on main. Its file has to be there whole, and be the one that its notes speak of.
 */
export const leftover = (releases, now, beta) => releases.find(r => {
  const file = r.assets.find(a => a.name === 'RythMe-Setup.exe'), sha256 = /^sha256:([0-9a-f]{64})$/.exec(file?.digest)?.[1];
  return r.draft && r.author.login === 'github-actions[bot]' && (beta ? r.tag_name.startsWith(`v${nextVersion(now)}-beta.`) : r.tag_name === `v${now}`)
    && file?.state === 'uploaded' && !!sha256 && !!r.body?.includes(sha256);
});
/** The changelog with the new version on top. Null when it holds something that is not released yet: that is for a person to finish. */
export function logged(changelog, version, date, lines) {
  if (/^## not released yet/im.test(changelog)) return null;
  return changelog.replace(/^## /m, () => `## ${version} (${date})\n\n${lines.map(l => `- ${l}\n`).join('')}\n## `);
}
