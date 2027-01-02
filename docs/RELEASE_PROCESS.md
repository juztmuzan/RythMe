# Release process

[All documents](README.md)

How a new version is made and published. Tick the [release checklist](RELEASE_CHECKLIST.md) along the way. How to set up the tools is in [Building](BUILDING.md).

## Version numbers

`major.minor.patch`: *patch* for repairs only, *minor* for anything new, *major* when something people rely on goes away or changes completely. A published number is never used again.

## 1. Prepare

1. Raise `version` in `package.json` and `package-lock.json`.
2. In `CHANGELOG.md`, turn *Not released yet* into the version with its date. Write what a listener notices.
3. Refresh `build/ytdlp/yt-dlp.exe` ([yt-dlp](BUILDING.md#yt-dlp)) and `youtubei.js` ([youtubei.js](BUILDING.md#youtubeijs)).
4. Bring the documents up to date; [Contributing](../CONTRIBUTING.md#documentation) says which. When the interface has changed, retake the pictures in `docs/images` (1440 × 900, English, dark theme) with an invented library, so no real covers or names end up in them.
5. Run `npm test`.

## 2. Build

```bash
npm run dist
```

This takes a few minutes. Build from a commit, without other changes in the folder, so the release matches its tag.

## 3. Test the package

Installing the real thing replaces the RythMe on your PC. To test installing, updating and removing without that, build a look-alike that Windows sees as another app:

```powershell
npx electron-builder --win nsis --publish never "-c.appId=test.rythme" "-c.productName=RythMe-Test" "-c.extraMetadata.name=rythme-test" "-c.directories.output=C:\somewhere\else"
```

1. Install a look-alike of the previous version, then the new one over it.
2. Start it with its own `--user-data-dir` and go through the checklist.
3. Remove it. Its folder, shortcuts and entry in Windows must be gone, and the library still there.

Then install the real one through its windows, over the previous version.

## 4. Publish

1. Copy `dist/RythMe Setup <version>.exe` to `RythMe-Setup.exe`. The download links in the READMEs point to that exact name in the latest release. Do not commit the file.
2. Get its code: `Get-FileHash .\RythMe-Setup.exe`.
3. Merge to `main` and push. Until the release is out, the READMEs can be ahead of the download, so do the next step soon.
4. Make a **draft** release on GitHub with the tag `v<version>`, the changes in plain words, known faults and the SHA-256 code. Attach `RythMe-Setup.exe` and publish. RythMe shows the first points (`- …`) of the notes when it tells of the new version; what comes after a heading *Bahasa Indonesia* is shown to those who use it in Indonesian.

## Renewals without anybody

`.github/workflows/renew.yml` runs every third day and starts `build/renew.mjs`. When there is a newer Electron and the last release is at least 25 days old, it makes the next *patch* version by itself. It looks more often than it releases because GitHub may start a schedule hours late, or leave one out.

1. Electron that is at least a week old, and a new major version only four weeks after it came out. If the new major doesn't pass, the newest version of the one before is tried.
2. The npm packages the app uses, within their major version; the newest ffmpeg that is a week old, and the newest yt-dlp.
3. All tests, on the Node inside that Electron.
4. The installer, and a trial of the finished app (`build/try-app.mjs`): every page, two songs through the whole sound chain, stage and ambient mode.
5. The release that is published now is installed, the new one is put over it without a window, and the trial runs again.
6. Only then: the changelog, a commit on `main`, the tag and the release. An installed RythMe (1.9.0 or newer) fetches it, see `lib/app-update.mjs`.

Nothing is published when something fails; GitHub sends a mail and the next run tries again. When everything passed and only GitHub itself failed at the end, the robot asks again for a few minutes; if that doesn't help, the next run publishes what is ready, or makes the version on `main` again. It also stops when `CHANGELOG.md` has a part *Not released yet*: unfinished work on `main` would go out with it. So push such work to a branch.

**A beta** is made the same way, with *beta* ticked under **Actions → Renew → Run workflow**. Its Electron need only be three days old. It gets a number such as 1.9.1-beta.1, and a tag and a *pre-release* of its own: `main` stays as it is, no RythMe fetches it, and the download link in the README keeps giving the finished version. Who installed a beta moves on to the finished version by themselves.

**In a hurry**, tick *young* there: an Electron that is three days old will do then. The schedule always waits a week.

To try it without publishing, leave *publish* unticked there, or run `node build/renew.mjs` in a fresh clone (it runs `npm ci` and puts `package.json` back first). To stop the renewals, choose **Disable workflow** there.

It published its first release, 1.9.1-beta.1, on 2 January 2027. GitHub refused the last request once with HTTP 500, and took the same one from the next run. 1.9.1, for everybody, followed the same day without a hitch.

It can't see: karaoke and video mode, since GitHub's machines have no graphics card and YouTube turns them away.

## 5. Check afterwards

Download the file through the link in the README and compare its SHA-256 with the notes.

## When a release turns out bad

1. On GitHub, mark the release as a **pre-release**. The download link then gives the previous version again, and no RythMe fetches it any more; those that have it keep it until a newer one is out.
2. Say in its notes what is wrong and what to do.
3. Repair it, with a test, and publish a new patch version. Never replace the file of a published version: its code would no longer match.

If data can be lost, do step 1 first and look for the cause afterwards.
