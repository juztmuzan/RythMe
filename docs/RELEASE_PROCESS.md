# Release process

[All documents](README.md)

How a new version is made and published. Tick the [release checklist](RELEASE_CHECKLIST.md) along the way. How to set up the tools is in [Building](BUILDING.md).

## Version numbers

`major.minor.patch`: *patch* for repairs only, *minor* for anything new, *major* when something people rely on goes away or changes completely. A published number is never used again.

## 1. Prepare

1. Raise `version` in `package.json` and `package-lock.json`.
2. In `CHANGELOG.md`, turn *Unreleased* into the version with its date. Write what a listener notices.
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
4. Make a **draft** release on GitHub with the tag `v<version>`, the changes in plain words, known faults and the SHA-256 code. Attach `RythMe-Setup.exe` and publish.

Releases are published by hand, on purpose: the maintainer decides when.

## 5. Check afterwards

Download the file through the link in the README and compare its SHA-256 with the notes.

## When a release turns out bad

1. On GitHub, mark the release as a **pre-release**. The download link then gives the previous version again.
2. Say in its notes what is wrong and what to do.
3. Repair it, with a test, and publish a new patch version. Never replace the file of a published version: its code would no longer match.

If data can be lost, do step 1 first and look for the cause afterwards.
