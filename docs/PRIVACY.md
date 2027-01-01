# Privacy

**English** · [Bahasa Indonesia](PRIVACY.id.md) · [All documents](README.md)

RythMe has no server, account, advertising or tracking of its own. The people who make it receive nothing about you: no usage numbers and no crash reports.

## What is kept on your PC

| What | Where |
|---|---|
| liked songs, playlists, listening history, statistics, settings, your profile and your own lyrics | `%APPDATA%\RythMe\library.json`, with a copy in `library.bak.json` |
| covers, decoded copies of songs, measurements | the same folder; made again when missing |
| stickers you make for posters, each with the photo it was cut from | `%APPDATA%\RythMe\stickers`, until you delete the sticker |
| songs you download | `Music\RythMe`, or the folder you choose |
| the karaoke model, and songs without their voice | `%APPDATA%\RythMe\karaoke`; the songs at most 2 GB, until you delete them in Settings |

**Photos and videos behind a poster or a lyric card** are only read while you make it. Finding and cutting out a person happens on this PC, with models that come with RythMe; no picture is sent anywhere for it.

**Karaoke** takes the voice out of a song on this PC. The song is not sent anywhere for it.

These files are not encrypted. A backup you save holds your listening history too, so be careful who you give it to. The [user guide](GUIDE.md#your-data) says how to back up, restore and clear it, and [Architecture](ARCHITECTURE.md#saved-data) lists every file.

**Rather not have it written down?** **Settings → History and privacy** turns off keeping listening history and searches. What is already saved stays until you delete it.

**Remove everything:** uninstall RythMe, then delete `%APPDATA%\RythMe` and, if you don't want them any more, the downloaded songs.

## Services it talks to

YouTube is contacted whenever RythMe runs, because its player loads at start and Home shows YouTube Music's recommendations. Once a day Home also asks it for songs that go with five songs you play, and for playlists of two genres; the mixes themselves are made on this PC. Once a day GitHub is asked for a newer yt-dlp, the program that downloads songs, and npm for a newer youtubei.js, the module that reads YouTube Music. A new youtubei.js is tried out with a few fixed searches on YouTube. The others are only contacted when you use the feature.

| Service | For | What it gets |
|---|---|---|
| YouTube and YouTube Music | player, recommendations, search, videos of songs, downloads, song details, covers | searches, the songs you play or download, and links or titles from a list you import |
| Spotify | playlist links, covers | the link |
| Google (search suggestions) | suggestions, only when YouTube Music gives none | what you type in the search field |
| Apple Music, iTunes search | playlist links, finding a song for lyrics | the link, or title and artist |
| The [lyric sources](FEATURES.md#lyrics) | lyrics | title, artist, album and length |
| Deezer | data and cover of a song you download, and what *Song details* shows | title and artist |
| MyMemory | translation | the lyric lines |
| GitHub (AutoEq) | headphone corrections | the model you choose |
| GitHub (yt-dlp, FFmpeg), gyan.dev (FFmpeg), npm (youtubei.js) | newer versions, once a day and when you choose *Check for updates* | nothing about you or your music |
| GitHub (RythMe) | a newer RythMe, once a day and when you choose *Check for updates* | nothing about you or your music |
| npm | the newest versions of the other parts, when you choose *Check for updates* in Settings → Modules | nothing about you or your music |
| GitHub (Ultimate Vocal Remover) | the karaoke model, once, after you agree | nothing about you or your music |

**Your phone** talks to your PC directly, over your own network: the [phone remote](GUIDE.md#your-phone-as-a-remote) while it is on, and *Send moving photo to phone* while its window is open. Nothing of that passes through a service.

Like any website, each of these also sees your internet address. A few buttons, such as the one that looks for lyrics on the web, open a page in your browser; what that site gets is then between you and it.
