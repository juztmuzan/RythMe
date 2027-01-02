# Regression checklist

[All documents](README.md) · [Audit](OPTIMIZATION_AUDIT.md) · [Results](OPTIMIZATION_RESULTS.md)

What was tried before the last two releases. *Package* means the finished app, not the source.

- [1.9.0](#190)
- [1.8.1](#181)

## 1.9.0

Tried on 1 January 2027, on one Windows 11 PC and on GitHub's machine.

| What | How | Status |
|---|---|---|
| Automatic tests | `npm test`, five times in a row and three at once | Passed, 387 of 387 |
| What is in the installer | compared with the source, file by file | Passed: 278 files the same, none missing |
| Every page, two songs through the whole sound chain, stage and ambient mode | package, `build/try-app.mjs` | Passed |
| Karaoke: a song without its voice | package, with a graphics card | Passed |
| Updating 1.8.1 without a window | the real installer, on GitHub's machine; then the trial again | Passed |
| Updating by itself, with the card and by closing the app | look-alike 1.9.0 to 1.9.1 | Passed: language and liked songs kept |
| The download link in the README | fetched and compared with what was tested | Passed, same file |
| Panels and menus stay on the screen | source, three window sizes | Passed |
| Memory while in use | source, real YouTube, with Task Manager beside it | Passed, see the [results](OPTIMIZATION_RESULTS.md#memory-while-in-use-190) |
| A release made by the robot | on GitHub, 2 January 2027 | Passed: 1.9.1-beta.1 at the second try, 1.9.1 at the first |
| The robot started by its timetable | on GitHub, 2 January 2027 | Passed, but almost eight hours after the timetable was changed; it found nothing newer |
| Karaoke on a card of AMD or Intel | | Not tested |
| A PC with little memory; listening for an hour | | Not tested |
| Phone remote and *Send moving photo to phone* with a real phone | | Not tested |

## 1.8.1

Tried after the optimisation of 30 December 2026.

| What | How | Status |
|---|---|---|
| Automatic tests | `npm test` | Passed, 291 of 291 |
| Opening, all 18 pages, language | package | Passed |
| Playing a song of this PC | package | Passed |
| Search and moods, real YouTube | package | Passed |
| Playing a YouTube song, lyrics, video mode | package | Passed |
| Downloading a song | package | Passed |
| Latin letters for Japanese, Korean, Chinese, Russian and Arabic | package against 1.8.0's code | Passed, same answers |
| Reading the tags and covers of 180 files | package against 1.8.0's code | Passed, same answers |
| QR code | package against 1.8.0's code | Passed, same picture |
| YouTube's library on a thread of its own, as trials of new versions use it | package | Passed |
| Look of eight scenes | pictures of old and new, with old against old as control | Passed: seven differ no more than the control. In the eighth the mouse pointer lay on a card, whose highlight was caught halfway. No file of the page changed |
| Memory over time | 12 rounds of all pages, 24 times the poster | Passed |
| Memory and time of opening | package, in turns | Passed |
| Installing 1.8.0 and updating it while the app was open | silent, a twin of the app under another name | Passed: every file as built, nothing old left behind, shortcuts and version right |
| The updated app: 18 pages, a song of this PC, search, moods | installed twin | Passed |
| Installing anew, and removing twice | silent, twin | Passed: folder, shortcuts and entry in Windows gone, library kept |
| The installer's own pages, and installing for all users | | Not tested, not touched |
| Phone remote and *Send moving photo to phone* with a real phone | | Not tested |
| Cutting people out, saving posters and videos | | Not tested, not touched |
| Fetching a newer YouTube library from npm in the finished app | automatic tests only | Not tested |
| Listening for an hour | | Not tested |
