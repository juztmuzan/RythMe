# Compatibility

**English** · [Bahasa Indonesia](COMPATIBILITY.id.md) · [All documents](README.md)

*Tested* means a release was tried on it. *Expected* means it should work, but nobody has tried it for this project.

## Windows

| System | State |
|---|---|
| Windows 11, 64-bit (x64) | tested |
| Windows 10, 64-bit (x64) | expected |
| Windows 11 on ARM | not tested; there is no ARM version of RythMe |
| 32-bit Windows, Windows 8.1 and older | not supported |
| macOS, Linux | not supported |

## The PC

| | |
|---|---|
| Memory and processor | No fixed minimum. With less than about 5.5 GB of memory or fewer than 4 processor threads, *Automatic* starts in *Light*; see [On a slow laptop](GUIDE.md#on-a-slow-laptop). |
| Graphics | Without a working graphics card RythMe still runs, in *Light*. |
| Karaoke | Needs a graphics card that Chromium can compute on (WebGPU); RythMe says so when there is none. Tested on one PC, with an NVIDIA card. Memory use goes up to about 1 GB for some seconds while the model loads, then mostly stays at 200–390 MB. |
| Screen | The window is at least 980 × 640. |
| Disk | About 290 MB once installed on an NTFS drive, about 600 MB where Windows can't compress it. Allow 1 GB while installing. |
| Internet | Needed for YouTube Music, finding lyrics, translations and updates. Files and downloaded songs play without it. |

## Settings of Windows that matter

| Setting | What happens |
|---|---|
| Smart App Control on | Windows blocks the installer; see [Installing](INSTALL.md#windows-blocks-it-and-there-is-no-run-anyway). |
| PowerShell blocked, for example at work or school | Music plays, but short gaps in the sound are possible, idle memory isn't handed back, and RythMe can't notice other apps' sound or full-screen apps. |
| A firewall that blocks RythMe | The phone remote doesn't open, and a phone can't fetch a moving photo. |

## Everything else

- **Phone remote:** a phone with an up-to-date browser on the same network. A guest network usually keeps devices apart.
- **Moving photos:** tested on an iQOO phone (Android), whose gallery and WhatsApp see them as moving, and in Google Photos. Expected on Samsung, vivo, OPPO, realme, OnePlus and Xiaomi. Huawei and Honor keep them in a way of their own, which RythMe doesn't make. On an iPhone the JPG and the MOV have to arrive as a pair; nobody has tried that yet. WhatsApp for PC and some other apps show a still picture.
- **Song files:** the formats are listed under [Music on this PC](FEATURES.md#music-on-this-pc).
- **Older versions:** a newer RythMe takes over the library of every earlier one, Lumewave included. Going back to an older version is not supported: save a backup first.
- **YouTube Music, Spotify and the lyric sources** can change at any time and stop working, whatever your PC is.

Does it work, or not, on something marked *expected* or *not tested*? [Tell us](SUPPORT.md).
