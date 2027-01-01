# Release checklist

[All documents](README.md)

Copy this list into the pull request or an issue for each version. The how and why are in the [release process](RELEASE_PROCESS.md).

**Prepare**
- [ ] No open P0 or P1 fault ([levels](QUALITY_STANDARDS.md#how-serious-is-a-fault))
- [ ] Version raised in `package.json` and `package-lock.json`
- [ ] `CHANGELOG.md` has the version and its date, and `news()` in `renderer/js/about.js` shows its best four
- [ ] yt-dlp, youtubei.js and ffmpeg refreshed
- [ ] Documents and pictures up to date, English and Indonesian
- [ ] `npm test` passes

**Package**
- [ ] Built from a commit, with nothing else changed
- [ ] No private files, tests or notes inside
- [ ] Installs, updates the previous version and removes cleanly; the library stays
- [ ] The language chosen in the installer is the language of the app

**In the installed app**
- [ ] Every page opens
- [ ] A file plays, and one format that needs ffmpeg
- [ ] A song from YouTube Music plays, for some minutes, also minimized
- [ ] Search, the charts, new releases, a mood and a genre on Search, lyrics, video mode and stage mode (key P) work
- [ ] One song downloads and plays without internet
- [ ] The phone remote and the media keys work
- [ ] A poster with a photo behind it saves as a picture, a video and a moving photo, and a phone can fetch the photo with the QR code
- [ ] A backup can be saved and restored, in a test library
- [ ] Within the [performance limits](PERFORMANCE_STANDARDS.md#limits), compared with the previous version

**Publish**
- [ ] `RythMe-Setup.exe` has that exact name
- [ ] Notes name the changes, the known faults and the SHA-256 code
- [ ] Merged and pushed, tag `v<version>` on the commit that was built
- [ ] The README link downloads the new file, and its code matches
