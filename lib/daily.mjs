// Work that is due once a day, such as looking for a newer version of a part that YouTube's changes would break.

const HOUR = 3600e3, DAY = 24 * HOUR, JUST_NOW = 10 * 60e3;

const BETA = /-beta\.(\d+)$/;
/** Whether version `a` comes after `b`. 1.9.1-beta.2 comes after 1.9.1-beta.1, and 1.9.1 after both. */
export function later(a, b) {
  const [x, y] = [a, b].map(v => String(v).replace(BETA, '').split('.').map(n => parseInt(n, 10) || 0));
  for (let i = 0; i < Math.max(x.length, y.length); i++) if ((x[i] ?? 0) !== (y[i] ?? 0)) return (x[i] ?? 0) > (y[i] ?? 0);
  const [m, n] = [a, b].map(v => Number(BETA.exec(v)?.[1] ?? Infinity));
  return m > n;
}

/** `work` returns what to write in the log. When it fails (no internet) the day isn't written down, so the next hour tries again. */
export function daily(key, name, work) {
  let running = null;
  const done = (store, within) => { const since = Date.now() - (store.get(key) ?? 0); return since >= 0 && since < within; };
  const run = (store, options) => running ??= (async () => {
    const result = await work(options);
    await store.set(key, Date.now());
    console.log(name, result);
  })().finally(() => { running = null; });
  async function ifDue(store, options) {
    if (running || done(store, DAY)) return;
    await run(store, options).catch(e => console.warn(`${name} not updated:`, e.message));
  }
  /** Asked for by hand: joins one that is under way, and doesn't start over minutes after the last. Throws when it fails. */
  const checkNow = async (store, options) => { if (running || !done(store, JUST_NOW)) await run(store, options); };
  /** The app can stay in the tray for days, so it keeps looking; the first time only once the window is settled. */
  function keep(store) {
    setTimeout(ifDue, 20e3, store);
    setInterval(ifDue, HOUR, store);
  }
  return { ifDue, checkNow, keep };
}
