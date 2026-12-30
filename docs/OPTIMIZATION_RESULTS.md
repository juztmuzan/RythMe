# Optimisation results

[All documents](README.md) · [Audit](OPTIMIZATION_AUDIT.md) · [Regression checklist](REGRESSION_CHECKLIST.md)

1.8.0 against the version after it, both as finished packages, on one Windows 11 PC on 30 December 2026. They were opened in turns (old, new, old, new) with nothing else running and without internet; the first round is not counted. The numbers are medians, with the lowest and highest in brackets.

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

## Size

| | 1.8.0 | New | Difference |
|---|---|---|---|
| Installer | 227,768,119 bytes | 227,325,029 bytes | −0.4 million (−0.2 %) |
| Unpacked app | 597,694,316 bytes | 592,578,329 bytes | −5.1 million (−0.9 %) |
| `app.asar` | 40,805,589 bytes | 35,797,205 bytes | −5.0 million (−12.3 %) |
| Installed, on an NTFS drive | 287,674,965 bytes | 286,626,306 bytes | −1.0 million (−0.4 %) |

The first three were measured before the licence text of the bundled libraries, about 5 KB, was added.

## Not measured

- Movement in the page: no file of the page was changed.
- Memory while a music video is watched.
- Other PCs.

## Taking it back

Each step is a commit of its own, so `git revert <commit>` undoes it. The library and settings keep their format, so going back needs no change to them. The commit that leaves libraries out of the installer has to be taken back before, or together with, the one that opens YouTube's library as one file.
