# Performance standards

The limits a release has to stay within, and how to measure them. They come from measurements of 1.5.0 on one Windows 11 PC with a library of invented songs, so another PC gives other numbers: compare a new version with the previous one on the same PC, not with this table alone.

## Limits

| What | Limit | 1.5.0 | 1.4.0 |
|---|---|---|---|
| Memory, just opened | 600 MB | 479–566 MB | 613–736 MB |
| Memory while browsing | 650 MB | 567–616 MB | 682–890 MB |
| Memory, left alone with music on | 250 MB | 117–138 MB, once 508 | 577–617 MB |
| Gaps in the sound, after the first 2 seconds | none in 20 s | 0 | 8 |
| From opening to the first picture | 3 s | about 2 s | about 2 s |
| Installer | 200 MB | 181 MB | 196 MB |
| Installed, on an NTFS drive | 250 MB | 225 MB | 512 MB |

**Not within a limit yet:** music videos. While one is being watched, memory has reached about 900 MB, mostly pictures held for the graphics card.

A release that is more than 10 % worse than the previous one in any row needs a reason in its pull request or changelog.

## How to measure

- **Memory:** the total of all RythMe processes in Task Manager, column *Memory (active private working set)*. That number falls when Windows sets idle memory aside, and rises again with use.
- **The three states:** 12 seconds after opening; after visiting Home, Search, Library and a long list and scrolling through each; and two minutes after switching to another app with a song playing.
- **Measure in turns:** old, new, old, new, with nothing else running. The part that draws can differ by 200 MB between two identical runs, so never judge from one.
- **Same start:** the same library in its own `--user-data-dir`, the same window size and the same performance mode.
- **Size:** *Size on disk* in the properties of the installed folder.

## Rules for the code

- Measure first, change one thing, measure again. A change that doesn't show in the numbers is taken out.
- Nothing moves or redraws while the window can't be seen or nothing plays. Small endless movements share the clock in `beat.js`.
- Long lists are drawn in parts, and lists use small covers.
- Whatever is kept in memory has a fixed largest size.
- Heavy work goes on a thread or process of its own, which closes afterwards.
- Every costly effect asks `fx` in `perf.mjs` whether it may run.
- A gain never costs a feature, the look or the sound.
