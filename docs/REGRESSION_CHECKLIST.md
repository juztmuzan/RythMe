# Regression checklist

[All documents](README.md) · [Audit](OPTIMIZATION_AUDIT.md) · [Results](OPTIMIZATION_RESULTS.md)

What was tried after the optimisation of 30 December 2026. *Package* means the finished app, not the source.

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
| Phone remote and *Send moving photo to phone* with a real phone | | Not tested |
| Cutting people out, saving posters and videos | | Not tested, not touched |
| Fetching a newer YouTube library from npm in the finished app | automatic tests only | Not tested |
| Installing, updating from 1.8.0 and removing | | Not tested |
| Listening for an hour | | Not tested |
