# Optimisation results

[All documents](README.md) · [Audit](OPTIMIZATION_AUDIT.md) · [Regression checklist](REGRESSION_CHECKLIST.md)

First 1.8.0 against 1.8.1 (*New* in the tables), then what [1.9.0](#memory-while-in-use-190) changed.

Both were finished packages, on one Windows 11 PC on 30 December 2026. They were opened in turns (old, new, old, new) with nothing else running and without internet; the first round is not counted. The numbers are medians, with the lowest and highest in brackets.

## Speed and memory

| 1,000 songs, 5 rounds | 1.8.0 | New | Difference |
|---|---|---|---|
| Until Home shows | 1,642 ms (1,504–1,906) | 1,276 ms (936–1,447) | −22 % |
| Processor time of all processes, first seconds | 9.75 s (8.94–9.94) | 8.08 s (7.50–8.27) | −17 % |
| Memory of the main process | 64 MB (62–67) | 66 MB (65–68) | none |
| Memory of all processes | 352 MB (339–357) | 345 MB (337–359) | none |

| 10,000 songs, 3 rounds | 1.8.0 | New | Difference |
|---|---|---|---|
| Until Home shows | 1,826 ms (1,433–1,844) | 1,366 ms (1,346–1,453) | −25 % |
| Processor time of all processes, first seconds | 10.67 s (9.61–10.81) | 9.20 s (9.16–9.31) | −14 % |
| Memory of the main process | 91 MB (91–92) | 57 MB (57–62) | −37 % |
| Memory of all processes | 361 MB (357–362) | 335 MB (334–342) | −7 % |

Memory is the private working set. Processor time while nothing happens stayed the same: about 0.27 s in 2 s over all processes in both, just after opening.

## Memory while in use, 1.9.0

Measured on 1 January 2027 from the source of 1.9.0, before its release, with YouTube's real player, a library of 1,000 invented songs plus 600 from YouTube, and music playing: pages opened and scrolled, short pauses, then stage mode. Same PC; one run without the change, one with it as it is now.

| Private working set of all processes | Before | After |
|---|---|---|
| Just opened, until the first pause | 398–426 MB | 396–446 MB |
| Browsing and reading, after the first pause | 422–444 MB | 97–195 MB |
| Stage mode | 486–500 MB | 151–191 MB |
| Browsing after stage mode | 485–490 MB | 236–248 MB |
| Pieces missing from the sound | 0 | 0 |

- **How:** over half of what opening the app puts into memory is never touched again. Above the limit (`ROOM` in `lib/steady.mjs`), and after 3 seconds without a key or the mouse, RythMe asks Windows to take it back, at most every 30 seconds.
- **What it is not:** the memory the app has reserved stays the same, about 850–1,300 MB. Windows keeps the contents and gives them back when they are needed.
- **Movement:** done three times in stage mode, one frame took 41 ms, all others 17 ms or less. Done three times during a 720p music video: no frame of the video was dropped.
- **Not measured:** a PC with little memory, where giving it back may take longer.

Used by hand the same day, with Task Manager beside it, two more things showed up:

| Private working set | Before | After |
|---|---|---|
| The karaoke program while it takes the voices out of a song (test run) | 552–669 MB | mostly 110–230 MB |
| RythMe with karaoke at work (the app in real use) | 680–935 MB | mostly 200–390 MB |
| The Search page opened and scrolled, highest value (test run) | 821–925 MB | 493–495 MB |

- **Karaoke** is a program of its own, which was not counted or handed back. It now reports its processes every 5 seconds and has their memory handed back while it works. Its speed stayed the same: 5 to 6 times as fast as the song plays. While the model is loaded, for some 5 seconds, RythMe still reaches 870–990 MB.
- **Search:** some thirty tiles, cut to the app's corner shape on one layer, cost the graphics process about 400 MB. Each tile has a layer of its own now. Scrolling is as smooth (141–144 frames per second with and without), and the picture differs by less than one pixel.

## Size, 1.8.1

| | 1.8.0 | New | Difference |
|---|---|---|---|
| Installer | 227,768,119 bytes | 227,325,029 bytes | −0.4 million (−0.2 %) |
| Unpacked app | 597,694,316 bytes | 592,578,329 bytes | −5.1 million (−0.9 %) |
| `app.asar` | 40,805,589 bytes | 35,797,205 bytes | −5.0 million (−12.3 %) |
| Installed, on an NTFS drive | 287,674,965 bytes | 286,626,306 bytes | −1.0 million (−0.4 %) |

The first three were measured before the licence text of the bundled libraries, about 5 KB, was added. The installer of 1.9.0 is 227,594,558 bytes, and takes 287 million bytes once installed.

## Not measured

- Movement in the page of 1.8.1: no file of the page was changed.
- How long the finished 1.9.0 takes to open.
- Other PCs.

## Taking it back

Each step is a commit of its own, so `git revert <commit>` undoes it. The library and settings keep their format, so going back needs no change to them. The commit that leaves libraries out of the installer has to be taken back before, or together with, the one that opens YouTube's library as one file.
