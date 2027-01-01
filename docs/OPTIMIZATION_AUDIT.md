# Optimisation audit

[All documents](README.md) · [Results](OPTIMIZATION_RESULTS.md) · [Regression checklist](REGRESSION_CHECKLIST.md)

What was looked at after 1.8.0, on 30 December 2026, and what was decided. All of *Done* came out with 1.8.1. What 1.9.0 changed later is in the [results](OPTIMIZATION_RESULTS.md#memory-while-in-use-190). The rule was that no feature and nothing of the look may change. The limits RythMe has to stay within are in [performance standards](PERFORMANCE_STANDARDS.md).

## Where the size is

The unpacked app of 1.8.0 is 597.7 million bytes:

| Part | Million bytes | Can it shrink? |
|---|---|---|
| Electron (`RythMe.exe`) | 251.0 | no, it is the browser the app runs in |
| `ffmpeg.exe` | 110.6 | only with a smaller build, see *Needs a decision* |
| Models that cut people out | 51.0 | already stored in one byte per weight |
| `app.asar`, the app and its libraries | 40.8 | **yes, done** |
| ONNX Runtime | 28.7 | no, runs the models |
| `dxcompiler.dll` | 25.8 | no, the graphics card needs it for the models |
| `yt-dlp.exe` | 23.7 | no, downloads and the backup for YouTube |
| MediaPipe | 14.8 | no, cuts people out of videos |

## Done

| Finding | Evidence | Risk | Change |
|---|---|---|---|
| YouTube's library was opened as hundreds of files, which held the main process just when the page asked for its first data | 498–556 ms, against 68–74 ms for the same library in one file | medium: everything of YouTube goes through it | the one file is used, which the app already did for versions it fetches itself |
| The tag reader and the QR code library were opened at every start | 79–85 and 24–28 ms | low | opened when first needed |
| What opening leaves behind in memory was not cleared, as the engine has no reason to | 91 MB in the main process instead of 53, measured with the first change | low | cleared once, 3 seconds after opening; holds the main process 10–12 ms |
| Libraries that nothing opens were in the installer | 1,863 of 2,848 entries of `app.asar` | low | left out in `package.json` |

## Looked at and left alone

| Idea | Why not |
|---|---|
| Larger dictionary for the installer's compression | 0.2 % smaller at 128 MB; 256 MB is refused |
| Files that are there twice | only two licence texts |
| Drawing the page hidden first, no graphics card, no Graphite | no difference beyond the usual spread, or slower |
| The wait of about 700 ms before the first picture | only at the very first start, while the graphics card's cache is empty |
| Memory growing with use | none found: 12 rounds of all pages and 24 times opening the poster left the same number of elements and listeners |
| Rewriting the main process in Rust | 26–45 MB less at most, for a large risk |

## Needs a decision

These could change behaviour or need something from outside, so nothing was done.

| Idea | Possible gain | What speaks against it |
|---|---|---|
| A smaller build of ffmpeg | perhaps tens of MB; not measured | has to be downloaded or built, and must still open every format |
| Keeping YouTube's player and covers between starts | fewer downloads at each start; not measured | the cache was switched off on purpose, as it showed old parts of the app |
| Storing plays apart from the library | the library is not written anew after each song | changes how data is stored, so it needs a migration |
| Removing the rest of the chord feature, which is off | very little: three timers that return at once | removes code of a feature |

Still open from earlier work: how far the drawing process swings between two identical runs. Memory while a music video is watched has been measured since: 135–179 MB at 720p in 1.9.0.
