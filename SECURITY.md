# Security policy

## Supported versions

Only the [latest release](https://github.com/juztmuzan/RythMe/releases/latest) gets security fixes. RythMe installs it by itself when it is closed (from 1.9.0 on); please see that you have the newest version before you report something.

## Report a vulnerability

Please don't describe a vulnerability in a public issue.

1. Open the [Security tab](https://github.com/juztmuzan/RythMe/security) of the repository. If it has a **Report a vulnerability** button, use it: only you and the maintainer see the report.
2. If the button isn't there, open an [issue](https://github.com/juztmuzan/RythMe/issues) titled *Security contact*, without any details, and wait for a private way to send them.

English and Indonesian are both fine. Useful to include: your RythMe and Windows versions, the steps, and what someone could do with it. Leave out `library.json`; it holds your listening history.

RythMe is made by one person in spare time, so there is no guaranteed answer time and no reward. A fix is published as a new release and named in the [changelog](CHANGELOG.md); tell us if you want to be credited.

## What counts

| In scope | Not a vulnerability here |
|---|---|
| a web page, song file, playlist, lyric or cover that makes RythMe run code or read other files | Windows' warning about the unsigned installer, see [Installing](docs/INSTALL.md#why-windows-warns-you) |
| another device controlling RythMe without the QR code | someone who already controls your Windows account |
| data sent somewhere that [Privacy](docs/PRIVACY.md) doesn't list | YouTube or a lyric service being down |

Problems in Electron, ffmpeg, yt-dlp or a package belong with those projects. Do tell us when RythMe ships an affected version.

## How RythMe protects you

- **Windows of the app** run with `contextIsolation` and `sandbox`, under a content security policy. Links to other sites open in your browser instead, and the windows only reach files through a fixed list of requests that the main process checks.
- **The local server** that serves the interface listens on this PC only. A song is asked for by its id, never by path.
- **The phone remote** is off until you turn it on. Every request needs a random 128-bit key from the QR code, and a new key is made each time.
- **Sending a moving photo to a phone** opens an address of its own with its own key. It gives that one photo, takes no commands, and closes with the window that shows the code.
- **youtubei.js**, which RythMe renews by itself, must be at least a week old, carry npm's provenance record of the project's own repository, match its SHA-512 checksum and pass a trial before it is used.
- **yt-dlp** renews itself with its own updater, which checks the SHA-256 of the release. **ffmpeg** and **RythMe** itself are fetched from their GitHub releases and used only with the SHA-256 that GitHub lists. The installer is not signed, so whoever controls the repository controls the updates: protect that GitHub account with two-factor sign-in.
- **Each release** lists the SHA-256 code of the installer, so you can [check the file](docs/INSTALL.md#check-the-file).

## Known limits

- The installer and the app are not code-signed.
- The phone remote and sending a photo to a phone use plain HTTP. Someone who can read the traffic of your network could read the key, so use them only on a network you trust.
- `library.json` is not encrypted. Anyone with access to your Windows account can read it.
