# Testing strategy

[All documents](README.md)

Three layers, from quick to slow. Each finds what the one before it can't.

| Layer | When | Needs |
|---|---|---|
| [Automatic tests](#automatic-tests) | with every change | seconds, no network |
| [In the running app](#in-the-running-app) | with every change someone can see or hear | the app from source |
| [The finished package](#the-finished-package) | before every release | the installer |

GitHub runs them once a month, before the [renewal](RELEASE_PROCESS.md#renewals-without-anybody) publishes anything. It does not run them for a push or a pull request: whoever makes the change does.

## Automatic tests

```bash
npm test                          # everything
node --test test/store.test.mjs   # one file
```

They use Node's own test runner and never touch the network or your library.

| Area | Files in `test/` |
|---|---|
| Library and settings | `store*`, `state`, `home`, `folders`, `twins` |
| Updates | `app-update`, `ffmpeg`, `modules`, `renew`, `yt-module` |
| Network, YouTube and search | `net*`, `yt-backup`, `youtube-links`, `search`, `originals`, `mixes`, `artist-page`, `tile-art` |
| Downloads | `downloads`, `ytdlp*`, `song-tags`, `song-file` |
| Files and sound | `local`, `decode`, `inspect`, `sound`, `steady`, `watch`, `playback`, `playlist-end`, `karaoke*` |
| Lyrics | `lyrics`, `latin`, `verse`, `reff` |
| Stage mode | `director`, `hear`, `imagery` |
| Phone | `remote`, `send` |
| Posters and moving photos | `layers`, `stickers`, `live-photo` |
| Pages, texts and pictures | `i18n`, `character`, `spans`, `covers`, `video`, `perf`, `memory`, `scroll-rows`, `maker` |

- **A repair starts with a test that fails** because of the fault, and ends with that test passing.
- Test what someone would notice, not how the code is written inside.
- A test must not depend on luck. Windows can date a new file a millisecond or two ahead of the clock, for example; that once stopped a renewal. When in doubt, run the file many times, also with `ELECTRON_RUN_AS_NODE=1` and the Node inside Electron.
- Services are replaced by answers written in the test, odd and broken ones included.
- Where only the whole app can show a fault, say in the pull request how you tried it.

## In the running app

Use a folder of your own, so nothing happens to your library:

```powershell
npx electron . --user-data-dir=C:\somewhere\else
```

Try what you changed in both themes and both languages. Then try to break it:

- no internet, or internet that disappears halfway
- a library that is missing, damaged, empty, or has 10,000 songs
- a file that is moved, locked, damaged or on a drive that is unplugged
- a very long title, one without spaces, other scripts, an empty one
- clicking twice, going back too early, closing the app in the middle
- the smallest window, a minimized window, and a PC that wakes from sleep

Be sparing with real requests to YouTube: many in a short time get the connection refused for a while. Never use a real person's library in pictures or tests.

## The finished package

The package differs from the source: files can be missing, and ffmpeg and yt-dlp come along. The steps, and a way to test the installer without touching the RythMe you use, are in the [release process](RELEASE_PROCESS.md#3-test-the-package). What to try is in the [checklist](RELEASE_CHECKLIST.md).

## Not covered

- Windows 10, and PCs with ARM or without a graphics card
- installing for all users of a PC
- YouTube, Spotify and lyric services changing: only use shows that
- moving photos on phones other than the iQOO they were tried on, and on iPhones: the tests check the files, not what a gallery makes of them
- how it sounds: gaps can be measured, but someone still has to listen
