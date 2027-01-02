// Makes the next RythMe without anybody: newer Electron, libraries, ffmpeg and yt-dlp, all tried out. Run by .github/workflows/renew.yml.
//   node build/renew.mjs             builds and tries, and leaves it at that; with nothing newer it does so with the Electron in use
//   PUBLISH=true node build/renew.mjs  also raises the version and publishes, and only when there is a newer Electron
//   YOUNG=true: an Electron that is out for three days will do, in place of a week. By hand only, never on the schedule.
//   BETA=true, with or without PUBLISH: a beta, with an Electron that may be younger. It goes to who fetches it by hand, and main stays as it is.
// Nothing is published that fails a test, a trial of the app, or an update of the RythMe that is published now.
import { execFileSync, execSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { copyFileSync, existsSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { later } from '../lib/daily.mjs';
import { fetched, trial, unpack } from '../lib/ffmpeg.mjs';
import { toFile } from '../lib/net.mjs';
import { again, choose, due, leftover, logged, nextBeta, nextVersion } from './choose.mjs';

const root = path.join(import.meta.dirname, '..'), at = (...p) => path.join(root, ...p), json = p => JSON.parse(readFileSync(at(p), 'utf8'));
const publish = process.env.PUBLISH === 'true', beta = process.env.BETA === 'true', CI = !!process.env.GITHUB_ACTIONS, REPO = process.env.GITHUB_REPOSITORY, DAY = 864e5, WEEK = 7 * DAY, AGE = beta || process.env.YOUNG === 'true' ? 3 : 7; // days that Electron has to be out
const run = (cmd, options = {}) => { console.log(`> ${cmd}`); execSync(cmd, { cwd: root, stdio: 'inherit', ...options }); };
const ask = cmd => execSync(cmd, { cwd: root, encoding: 'utf8', maxBuffer: 64e6 }).trim();
const web = (url, options) => again(() => fetch(url, options));
const get = async url => { const r = await web(url, { headers: url.startsWith('https://api.github.com/') && process.env.GH_TOKEN ? { authorization: `Bearer ${process.env.GH_TOKEN}` } : {} }); if (!r.ok) throw new Error(`${url}: HTTP ${r.status}`); return r.json(); };
const lockedAt = name => json('package-lock.json').packages[`node_modules/${name}`]?.version;
// What the app itself uses. The copies in renderer/vendor stay: they run in the page, where nothing from outside reaches them.
const LIBRARIES = Object.keys(json('package.json').dependencies);

/** ffmpeg and yt-dlp are not in the repository. Both are checked against the SHA-256 that GitHub lists. */
async function programs() {
  const list = await get('https://api.github.com/repos/GyanD/codexffmpeg/releases?per_page=100');
  const release = list.filter(r => /^\d+(\.\d+)+$/.test(r.tag_name) && Date.now() - Date.parse(r.published_at) >= WEEK).reduce((a, b) => (!a || later(b.tag_name, a.tag_name) ? b : a), null);
  const work = at('dist', 'ffmpeg'), home = at('build', 'ffmpeg');
  rmSync(work, { recursive: true, force: true }); mkdirSync(work, { recursive: true });
  await unpack(await fetched(release.tag_name, release.assets, work), work, ['*/bin/ffmpeg.exe']);
  await unpack(path.join(work, readdirSync(work).find(n => /essentials/.test(n))), work, ['*/LICENSE', '*/README.txt'], 1);
  const why = await trial(path.join(work, 'ffmpeg.exe'), work);
  if (why) throw new Error(`ffmpeg ${release.tag_name}: ${why}`);
  copyFileSync(path.join(work, 'ffmpeg.exe'), path.join(home, 'ffmpeg.exe'));
  copyFileSync(path.join(work, 'LICENSE'), path.join(home, 'ffmpeg-LICENSE.txt'));
  copyFileSync(path.join(work, 'README.txt'), path.join(home, 'ffmpeg-README.txt'));
  rmSync(work, { recursive: true, force: true });

  const yt = await get('https://api.github.com/repos/yt-dlp/yt-dlp/releases/latest'), exe = yt.assets.find(a => a.name === 'yt-dlp.exe'), file = at('build', 'ytdlp', 'yt-dlp.exe');
  mkdirSync(path.dirname(file), { recursive: true });
  await toFile(await web(exe.browser_download_url), file, { bytes: exe.size, sha256: exe.digest.replace('sha256:', '') });
  return { ffmpeg: release.tag_name, 'yt-dlp': execFileSync(file, ['--version'], { encoding: 'utf8' }).trim() };
}

/** Builds RythMe `version` with this Electron and tries everything. Throws when something is wrong. */
async function make(electron, version) {
  run('git checkout -- package.json package-lock.json');
  run('npm ci --no-audit --no-fund');
  const before = days => `--before=${new Date(Date.now() - days * DAY).toISOString()}`;
  if (electron !== lockedAt('electron')) run(`npm install --save-dev --no-audit --no-fund electron@^${electron} ${before(AGE)}`);
  run(`npm update --save --no-audit --no-fund ${before(7)} ${LIBRARIES.join(' ')}`);
  if (version !== json('package.json').version) run(`npm version ${version} --no-git-tag-version`);

  run('node node_modules/electron/install.js'); // npm brings in the package alone; this fetches Electron itself, with its checksum
  // The tests run on the Node inside this Electron, as the app does.
  const own = at('node_modules', 'electron', 'dist', 'electron.exe');
  run(`"${own}" --test`, { env: { ...process.env, ELECTRON_RUN_AS_NODE: '1', PATH: `${at('build', 'ffmpeg')}${path.delimiter}${at('build', 'ytdlp')}${path.delimiter}${process.env.PATH}` } });
  for (const n of ['win-unpacked', 'trial']) rmSync(at('dist', n), { recursive: true, force: true });
  run('npm run dist -- --publish never');
  const setup = at('dist', 'RythMe-Setup.exe');
  copyFileSync(at('dist', `RythMe Setup ${version}.exe`), setup);
  tryApp(at('dist', 'win-unpacked', 'RythMe.exe'), 'unpacked', version);
  if (CI) await tryUpdate(setup, version); // it installs RythMe: not on somebody's own PC
  return setup;
}
/** A start can fail for a reason of the machine's own: it gets a second chance. */
function tryApp(exe, name, version) {
  const once = n => run(`"${process.execPath}" build/try-app.mjs "${exe}" "${at('dist', 'trial', name + n)}" ${version}`);
  try { once(1); } catch { once(2); }
}
/** What happens on every PC: the published RythMe is there, and the new one is put over it without a window. */
async function tryUpdate(setup, version) {
  const old = await get(`https://api.github.com/repos/${REPO}/releases/latest`), file = old.assets.find(a => a.name === 'RythMe-Setup.exe'), before = at('dist', 'before.exe');
  await toFile(await web(file.browser_download_url), before, { bytes: file.size, sha256: file.digest.replace('sha256:', '') });
  const programsDir = path.join(process.env.LOCALAPPDATA, 'Programs'), installed = () => readdirSync(programsDir).map(n => path.join(programsDir, n, 'RythMe.exe')).find(p => existsSync(p));
  run(`"${before}" /S`);
  if (!installed()) throw new Error(`${old.tag_name} did not install`);
  run(`"${setup}" --updated /S`);
  tryApp(installed(), 'installed', version);
}

const releases = () => get(`https://api.github.com/repos/${REPO}/releases?per_page=20`);
/** What goes to GitHub at the very end, when all the work is done: that may take a few minutes more. */
const surely = work => again(work, 30e3, 6);
/** What is latest goes to every RythMe. */
const release = tag => surely(() => run(`gh release edit ${tag} --repo ${REPO} --draft=false ${beta ? '--prerelease' : '--latest'}`));

async function main() {
  const used = lockedAt('electron'), now = json('package.json').version, there = publish ? await releases() : [], ready = publish && leftover(there, now, beta);
  if (ready) { console.log(`${ready.tag_name} was tried out before, but not published.`); return release(ready.tag_name); }
  // The version on main is not out, and its file is lost: then that one is made again.
  const redo = publish && !beta && !there.some(r => !r.draft && r.tag_name === `v${now}`);
  const version = beta ? nextBeta(now, ask('git tag').split(/\s+/)) : publish && !redo ? nextVersion(now) : now;
  const { time } = await get('https://registry.npmjs.org/electron'), found = choose(time, used, Date.now(), AGE);
  console.log(`Electron ${used}; to try: ${found.join(', ') || 'nothing newer'}`);
  if (publish && !found.length && !redo) return;
  if (process.env.GITHUB_EVENT_NAME === 'schedule' && !redo && !due(there)) return console.log('The last release is less than 25 days old. It waits.');
  const date = new Date().toISOString().slice(0, 10), log = readFileSync(at('CHANGELOG.md'), 'utf8');
  if (publish && !logged(log, version, date, [])) throw new Error('The changelog has changes that are not released: release those by hand first.');
  const was = Object.fromEntries(['electron', ...LIBRARIES].map(n => [n, lockedAt(n)])), outside = await programs();

  let setup = null, electron;
  for (electron of found.length ? found : [used]) {
    try { setup = await make(electron, version); break; } catch (e) { console.error(`\nElectron ${electron} does not pass: ${e.message}\n`); }
  }
  if (!setup) throw new Error('No Electron passes. RythMe stays as it is.');
  const sha256 = createHash('sha256').update(readFileSync(setup)).digest('hex'), names = { electron: 'Electron', 'youtubei.js': 'YouTube.js' };
  const changes = Object.entries(was).filter(([n, v]) => lockedAt(n) !== v).map(([n, v]) => `${names[n] ?? n} ${v} → ${lockedAt(n)}`);
  const lines = [`Renewed: ${changes.join(', ') || 'nothing'}.`, `Comes with FFmpeg ${outside.ffmpeg} and yt-dlp ${outside['yt-dlp']}.`];
  const baris = [`Diperbarui: ${changes.join(', ') || 'tidak ada'}.`, `Memakai FFmpeg ${outside.ffmpeg} dan yt-dlp ${outside['yt-dlp']}.`];
  console.log(`\nRythMe ${version}\n${lines.join('\n')}\nSHA-256 ${sha256}`);
  if (!publish) return;

  if (!redo) writeFileSync(at('CHANGELOG.md'), logged(log, version, date, lines));
  const notes = at('dist', 'notes.md'), says = beta
    ? [`A beta: a first try of RythMe ${nextVersion(now)}, for who wants to help. No RythMe fetches it by itself; once installed, it does move on to the finished version.`, `Versi beta: percobaan pertama RythMe ${nextVersion(now)}, untuk yang mau ikut mencoba. RythMe tidak mengambilnya sendiri; kalau sudah dipasang, ia tetap pindah ke versi jadinya.`]
    : ['An installed RythMe (1.9.0 or newer) fetches this by itself and installs it when it is closed.', 'RythMe 1.9.0 ke atas mengambilnya sendiri dan memasangnya saat ditutup.'];
  writeFileSync(notes, `RythMe itself is the same; the parts it is made of are newer. Made, tried out and published by itself.\n\n${lines.map(l => `- ${l}`).join('\n')}\n\n${says[0]}\n\nSHA-256 \`RythMe-Setup.exe\`: \`${sha256}\`\n\n## Bahasa Indonesia\n\nRythMe-nya sama, bagian penyusunnya yang lebih baru. Dirakit, diuji, dan diterbitkan secara otomatis.\n\n${baris.map(l => `- ${l}`).join('\n')}\n\n${says[1]}\n`);
  run('git add package.json package-lock.json CHANGELOG.md build/ffmpeg/ffmpeg-LICENSE.txt build/ffmpeg/ffmpeg-README.txt');
  run(`git commit --allow-empty -m "RythMe ${version}: Electron ${electron}"`);
  // Refused when somebody changed main meanwhile: then nothing is published either. A beta is only a tag.
  await surely(() => run(`git push origin HEAD:${beta ? `refs/tags/v${version}` : 'main'}`));
  // First as a draft, so nobody can fetch half a file.
  const head = ask('git rev-parse HEAD'), mine = async () => (await releases()).filter(r => r.draft && r.tag_name === `v${version}` && r.author.login === 'github-actions[bot]');
  await surely(async () => {
    for (const half of await mine()) run(`gh api -X DELETE repos/${REPO}/releases/${half.id}`); // of a try that broke off
    run(`gh release create v${version} "${setup}" --repo ${REPO} --draft ${beta ? '--prerelease ' : ''}--target ${head} --title "RythMe ${version}" --notes-file "${notes}"`);
  });
  if ((await mine())[0]?.assets[0]?.digest !== `sha256:${sha256}`) throw new Error('GitHub has another file than the one that was tried. It stays a draft.');
  await release(`v${version}`);
}
await main();
