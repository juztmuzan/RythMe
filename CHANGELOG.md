# Changelog

## 1.9.1-beta.1 (2027-01-02)

- Renewed: Electron 45.8.2 → 45.8.3, music-metadata 13.5.1 → 13.8.0.
- Comes with FFmpeg 9.1 and yt-dlp 2026.12.12.

## 1.9.0 (2027-01-01)

A new layout: the page has the whole window, and everything around it floats.

- The menu at the left is a capsule of icons now. It widens under the pointer, or when reached with the keyboard, and shows the names. Settings and your first three playlists are in it, with a button for a new one.
- The name stands at the top left; search, your streak and your profile at the top right, from every page. The streak card on Home is gone, as its number is always in sight.
- The song panel floats over the page and opens from the player bar: lyrics, queue, or the large cover with a click on the small one. The lyrics have the whole panel.
- New: *Find in the lyrics*. Type a word and press the line to play from there.
- New: *Karaoke*, in the Control panel. The voice disappears from the song that plays, or stays as softly as you set with *Voice*. The song goes on as it is while RythMe takes the voice out on your PC, and changes over at the same second; the next song is prepared ahead. The first time, a model of 56 MB is downloaded, after asking. It needs a graphics card that can do it; on a laptop with two, the one that doesn't draw the screen does the work. In *Stage mode* karaoke has a button of its own, and a video in the background makes way for another picture while it is on.
- The player bar floats in the middle of the window.
- Clearer glass: the colours and shapes of the page stay visible behind the panels, and the page bends at their edges, also while lyrics run. Dark stays dark; only what is too bright for the words is held back. The coloured fringe at the edges of small glass is gone, and the glow around it, the background and the logo keep to the cover's own colour instead of mixing several. A quick skip no longer leaves the background of another song standing.
- Home is new. At the top a greeting with the songs for this hour, to play, shuffle, queue or keep as a playlist, beside the cover of the song that plays, large and sharp up to the edges of the window. *Not finished* is gone; long songs and podcasts still go on where you stopped. *Top picks* stay where they were. Everything below them is one shelf at a time, chosen by its name: narrow covers side by side, and the one you point at opens. *All shelves* shows them together, and each shelf has its own page. YouTube Music's own recommendations are shelves too; the moods are on Search.
- Search is new. One large line to type in, over the cover of the song that plays, with tabs for songs, albums, artists, playlists, videos and podcasts. *All* shows the best answer with its songs, and below it some of every kind. The same recording from two editions of an album is listed once.
- New on Search: *Charts* (what is trending, today's top and the top 100), *New releases*, with those of artists you hear first, and sixteen genres. Every tile is made of the covers of the songs behind it.
- The Library is new. The songs you like stand as one large card with their newest cover; all songs, music on this PC, history, podcasts and your playlists stand around it, then the albums and artists you heard last. New tabs show all playlists, albums or artists, and a button sorts them. The search there finds albums and artists too, and goes on to YouTube Music when nothing is found.
- Lists of songs start with how many there are and how long they last, over the cover of the song that plays. In a wide window the album has a column of its own; click it to open the album. On *Music on this PC* the folders are behind a button.
- Settings in two columns: the list of parts stays at the left, the part itself is beside it. The parts go by what you want to do: *Sound*, *Schedule and timer*, *Music and downloads*, *History and privacy* and *Backup and reset* stand on their own now.
- New in Settings: *Modules*. The parts RythMe is made of, with their versions and pages, and a button that checks for updates.
- New: *Import playlists* takes links from YouTube and YouTube Music: public and unlisted playlists, and albums. No account needed.
- RythMe hands idle memory back to Windows while you use it too, in short pauses: 97 to 248 MB after the first pause in our test, instead of 422 to 500. Karaoke at work mostly needs 200 to 390 MB in all instead of 680 to 935, with a short peak while it starts, and the Search page no longer takes hundreds of MB while it opens.
- Fixed: a mix on Home could name an artist without a name.
- Fixed: the *Karaoke* panel in stage mode grew past the bottom of the screen once karaoke was switched on.
- Fixed: now and then YouTube sends a playlist with songs left out; RythMe notices and asks again.
- New: RythMe renews itself. It downloads a new version, tells you what is new, and installs it when you close the app or at once; your library, settings and language stay, and no browser is needed. With *Settings → Modules → Keep RythMe up to date by itself* off it only tells you.
- FFmpeg, which opens the rarer audio formats, renews itself now, as yt-dlp and YouTube.js do. A new release is used once it is a week old and has passed a trial; the one from the installer stays to fall back on.
- New settings: *Glass clarity*, *Display size* (90 to 125%), *Opening page*, *Charts from* (68 countries or the whole world), *Idle screen* (ambient or stage mode opens by itself while music plays and the PC is left alone), *Open with Windows*, *Line spacing* of the lyrics, *Download liked songs*, and switches to keep no listening history or searches. *About* is new too: a logo that moves with the music, what is new to try at once, who makes RythMe and how to support it, help, details of the PC to copy into a report, and thanks to the open work inside.
- Music pauses when the headphones in use are unplugged or Bluetooth disconnects. *When headphones are unplugged* can turn that off.
- Artist pages are new. The artist's wide photo and monthly listeners at the top, popular songs with album and plays, the latest release, and *You &* the artist: how often you played them and which song most. *All songs* really shows all of them, where there were five before, and every row of singles, videos and live performances opens in full. Videos are wide pictures now.
- Fixed: the window could freeze while the music played on, mostly in video mode, when a row of cards lay exactly at the edge of the page behind it.
- Fixed: on a slow connection, the part that reads YouTube Music could never renew itself, as the download was cut off after half a minute.
- New: *Stage mode*, the lively side of the full screen. Press P. Large lyrics fly in letter by letter on a stage in three dimensions that glides after the pointer, rain begins just before the word rain is sung (and fire, snow, stars, flowers, the sea and light: *Living lyrics*), light at the edge follows the bass, the voices and the high tones, the seek bar is a row of fine bars that show how full the song is, dance around its position and can be pulled, and shows the line sung where you point, and the *Director* chooses the style by itself: calm in the verses, loud in every chorus, a title at the start and the covers where nobody sings. Nine styles to choose from yourself, lamps and an audience that hop with the beat like a visualizer and raise their hands when the music gets full (*Concert hall*), a backdrop from the cover, the artist or the video, as blurred and as dark as you like, a clock of liquid glass, and the covers of the queue on a shining floor or as glass cards. Turn the wheel over the covers, there or in ambient mode, to look through the queue while the song plays on.
- Video mode is laid out anew: the picture is a card of its own, level with the lyrics, and as large as the window allows. Its name and full screen are in the player bar, and the quality appears on the picture while you point at it. In full screen its light falls on the empty sides.
- Video mode has a button in the player bar. The Control panel is about sound, with the sleep timer and morning music below it, and *Now playing* shows the songs that come next.
- A song and its video are one now. The camera button finds the official video of the song that plays, also of songs on your PC, and goes on at the same place; the lyrics follow the video when it is longer. Before, a song showed only its still cover there.
- *Song details* is easier to read and says much more: release date, makers, sound, views on YouTube and how often you played it. For a music video, which used to show next to nothing, the data of the song itself is looked up.
- The You page is new: your photo and name large over the cover of the song that plays, then your character, week and streak side by side, and your go-to artists and songs in large pictures.
- The colour of the glows is one you can really see in the cover. A grey cover used to give a blue or violet light.
- No back button and title beside the name any more when a page is scrolled. Alt + ← and the back button of a mouse go back from anywhere.

## 1.8.1 (2026-12-30)

RythMe opens faster. Nothing looks or works differently.

- Home shows after about 1.3 seconds instead of 1.6, and after 1.4 instead of 1.8 with 10,000 songs, on the PC it was measured on. Opening also asks less of the processor.
- With a large library RythMe takes less memory: about 26 MB less with 10,000 songs.
- Parts that were never opened are no longer in the installer.

## 1.8.0 (2026-12-30)

People cut out of your photos much better, and by hand where you want.

- Cutting people out of a photo is much better, in posters and in stickers: cleaner edges and hair, and drawn characters are recognised too, which used to lose arms and clothes. Two new models do it, on this PC as before.
- A photo is on the poster the moment you choose it, and the person in it follows. Cards can be moved meanwhile, and stay where you put them.
- The memory that cutting takes is given back after 20 seconds.
- The two models make the installer larger: 228 MB instead of 181.
- New in the poster, under *Scene*: *Choose by hand*. Circle, tap or brush what should stand out, add to it or take away. A loose circle finds the shape inside it by itself.
- The buttons on the picture that bring something to the front or back are there for every layer now, cards too.
- Sparkles in the poster sit where light would: in the middle of a lamp in your photo, also when the photo is moved, enlarged, turned or mirrored, and on the rim of a card. Each belongs to what it sits on, so a card or person in front covers it.
- A video or moving photo saved from the poster while the PC is busy no longer gets a broken picture in it.
- The poster no longer stands still while the person is cut out of a photo, which took one second, and four or more the first time. Cutting stickers too.
- Dragging and enlarging the photo, dragging stickers and changing tools in the poster run more smoothly, and so does the preview with a video behind it. Videos saved with a person in the backdrop hold more frames.
- Lighter movement everywhere: a changed text or list no longer makes the window work out the styles of the whole page again, the cards on Home are unpacked beside the page and kept for a moment, and the queue opens without a hitch. Nothing looks or works differently.

## 1.7.0 (2026-12-28)

Posters with stickers, layers and you in them, and photos that really move.

- Stickers have a tool of their own in the poster. Make them from your photos: the background goes by itself, whether a person stands before it or it is of one colour, and circling, tapping or brushing puts right what the cut got wrong. They stay in your collection for the next poster. Six built-in ones are newly drawn, among them sound bars, a record, a cassette and a wave.
- *Layers* in the poster: cards, stickers, texts and the person in your photo lie in one order. Drag them in the list, or use *To front* and *To back*, and a title goes behind a card or behind you. Glass cards show what lies under them.
- A photo behind the poster is cut out at once, with a much sharper edge, and what is cut out is a layer you can move forward and back. It throws a soft shadow on the cards behind it. Without a person, a thing before a plain wall is cut out too.
- What you choose on the poster has a corner to turn and size it by, and a small bar to touch it up, duplicate, flip, move it forward or back, or delete it.
- *Save moving photo* in the poster makes a real moving photo. The JPG is a Motion Photo for Android, with the video inside it and the marks the albums of Samsung, vivo, iQOO, OPPO, realme and OnePlus look for, and the MOV saved next to it is the other half of a Live Photo for iPhones. The still is as sharp as a saved picture, up to 4K. Before, it was a plain video without sound.
- *Send moving photo to phone*: scan the QR code with a phone on the same Wi-Fi and save the photo there, movement and all. Chat apps on a PC make photos anew and lose it. The code gives that one photo only, and stops working when the window is closed.

## 1.6.0 (2026-12-28)

New glass.

- The side panel, the song panel and the player bar are clear glass now: a lit body that stands out from the page, light along the top and bottom, and edges that bend what lies behind them. The menus and the Sound panel are as clear.
- The edge of the glass has a thickness: light gathers in the corner nearest to it and answers in the opposite one, with a trace of blue and warm where it splits.
- Rows of cards run on behind both panels, so the glass has something to show. The page keeps its place, and its scroll bar stands where the page ends.
- The marker of a tab lifts off as a drop of glass when you hold it, with the label inside in colour and a little larger, and lands with a spring.
- Buttons swell under the finger, lean after it and spring back. The handles of sliders and switches turn to clear glass while held, and a switch can be slid.
- Menus and the small panels grow out of their button and run back into it.
- The Performance page fits the new glass: nine effects in four groups, each with a label for its load and a reason when it can't work. The glass drops have a switch of their own, the lens now stands for the rims of all panels and menus, and one switch stops everything that moves without end, the streak flame and the bars beside the song included. Balanced leaves out that movement too, which was more than half of its load while music plays.
- Dynamic lyrics keep to their panel without smooth motion, so in the Light mode too. They were measured at an old size there and grew far too large.
- Running lyrics cost about a quarter of what they did in the Light mode. The whole window was drawn again with every word; now only the lyrics are.
- YouTube's player no longer shows for a moment in place of the cover when a song changes.
- The cover in ambient mode moves to *Split* in one piece. Before, a hard line cut it in two on the way.

## 1.5.0 (2026-12-27)

Lighter, without stutters, and better at finding the song you mean.

- The moods open what they promise: playlists YouTube Music itself keeps for each mood, those of the genres you play first and with Indonesian ones when RythMe speaks Indonesian, and a fresh list of songs out of them every day. Before, RythMe only searched for the words, which found songs with those words in the title.
- Behind the song you search for come other well-known songs that fit, and more by the same singer. Titles hardly anyone plays go to the end, and a typing mistake still finds the song.
- *Recommended for you* starts from five songs you really play, puts first what several of them lead to, holds two songs per artist at most and brings something new every day.
- Searching for a song puts the song itself first. Karaoke, sped-up copies, remixes, covers and namesakes hardly anyone plays stand in a list of their own below it, and a song that was only ever put up as a video is found too. When yt-dlp has to stand in for YouTube Music, the most watched match comes first instead of a parody or a trailer. Ask for a version or a singer by name and it stays on top. Artists without a page of their own are no longer missing their name.
- The Dynamic lyrics have a freer layout: up to five rows of a few words, each a different size, with a right edge that steps in and out. Rows are no longer stretched to the same width, which made every line look like a box. The Big words card in Share lyrics follows.
- When the day's free translations are used up, RythMe says so. Before, the service's warning showed up as the translation under every line.
- Your library is safer. A missing or partly damaged library comes back from its backup, and restoring an empty or broken backup no longer wipes what you have.
- A deleted playlist and a cleared History page can be brought back: the message has an *Undo* button for eight seconds.
- Alarms ring without internet too, with songs on this PC when the chosen ones need a connection.
- The player stops with a message when nothing in the queue can be played, for instance because a drive was unplugged. Before, it kept skipping, with Repeat all for ever.
- A cancelled download stops right away. Before, yt-dlp went on in the background.
- The phone remote can be turned on again after a failed start.
- Hours the PC slept while music was on are no longer counted as listening, and the longest streak includes recovered days.
- Songs no longer stutter on PCs where Windows lets ordinary timers run late. Pieces of about 20 to 100 milliseconds went missing, up to once a second.
- RythMe hands idle memory back to Windows while you do something else, also with music on: about 200 MB instead of 480 in our test. Windows' camera library is no longer loaded.
- RythMe also needs less memory while you use it: some 100 MB less after browsing. Installed, it takes less than half the room on the disk. The installer is about 15 MB smaller and no longer leaves a hidden copy of itself behind.
- RythMe is lighter: ambient mode needs about a quarter less of the processor, Home opens about a third faster with a large library, and a new song writes half as much to the disk.

## 1.4.0 (2026-12-26)

Songs can be downloaded and heard without internet, Home makes its own mixes every day, and the lyrics menu, both share editors, video mode, the profile, the look back and most pages are rebuilt.

### Downloads and offline

- Download songs from YouTube Music and hear them without internet. "Download" is in a song's menu and shows how far it is; an album or playlist has a button for all its songs, and the Download card on Home opens the list. Up to three songs come in at a time.
- Downloads are ordinary files in `Music\RythMe`, or in the folder you choose in Settings, Data. They carry title, artist, album, track number, date, genre, label and cover, and for official songs also composer, lyricist, producer and copyright. A song that is only on YouTube gets what YouTube knows about it, with its thumbnail as the cover.
- A downloaded song and its file are one song: it shows up in Music on this PC by itself, plays from the file, and keeps its likes, playlists, history and lyrics. "Remove download" deletes only the file. Every song with a file on this PC says PC in lists.
- Downloading uses yt-dlp, which ships with RythMe. YouTube changes its player often, so RythMe checks GitHub for a newer yt-dlp once a day.
- Without internet RythMe shows only what it can play. Home, Library, playlists, history and Search list the songs on this PC, and pages that need the internet say so and open by themselves once it is back. A Wi-Fi network without a working connection counts as no internet too.
- Without internet, songs on this PC later in the queue play instead of YouTube songs; with none, the song starts once the connection is back. YouTube also works when RythMe was opened offline.

### Home, Search and Library

- New on Home: *Top picks for you*, a shelf of up to twelve mixes that RythMe makes itself from your library and what you play: favourites, genres, artists, decades, new, forgotten and never played songs. Between them stand albums and playlists. The mixes change every day, and one you like can be saved as a playlist. Each mix has a picture made of the covers of its own songs.
- New on Home: *Quick play*, *Recently added*, and *Recommended for you* with songs you don't have yet.
- Everything that scrolls sideways has buttons at both ends. They come out when the pointer is over the row or the keyboard reaches them, and stay away otherwise.
- Select several songs in a list and add them to the queue or a playlist, or download them, in one go. "Select songs" is in a song's menu; Ctrl+click starts it too, and Shift+click takes every song in between.
- The Library page is new: your favourites and all your songs as two large picture cards, each with a play button, music on this PC, history and podcasts beside each other, and playlists as cover cards.
- The Search page is new: past searches are small pills, and the eight moods, each with a picture of its own, are on the page itself instead of behind a tile.
- The large picture on an album, playlist, mix, artist or podcast page has no hard edge any more: towards both sides it blurs and melts into the page.
- A saved podcast can be taken out of the Library again, with the same button that saved it, and with Undo.
- *Reset folders* keeps the folder with RythMe's downloads. It always stays in the Library and has no Remove button. When you choose another folder for downloads, that one takes its place.
- Long song lists open at once and scroll smoothly: only the rows near the screen are drawn, with small covers.
- Rescanning music folders reads only new and changed files. Songs on a drive that is unplugged stay in the list.
- The songs of an album share one cover file, and covers no song uses any more are cleared out. Press "Rescan" once to free the space in an older library.

### Songs and their quality

- New in a song's menu: Song details (from title, composer, ISRC, label and copyright to format, bit depth and where the file lies; what a YouTube song doesn't carry is looked up), View cover (the original picture on black, with its names and a button that saves it where you choose in one capsule below), Go to album and Go to artist, also for songs on this PC.
- "This song's quality" now reads the whole file of a song on this PC: whether it is intact, how many bits are really in use, how far up the sound reaches, traces of MP3, AAC or Vorbis in a lossless file, signs of raised quality, loudness, true peak, dynamic range and clipping, with a spectrogram and the average spectrum. The result can be copied and the spectrogram saved.
- "This song's quality" for songs from YouTube also looks at 30 seconds of the sound while the song plays: spectrogram, how far up it reaches, dynamic range, and how much YouTube turns it down. Nothing of the sound is kept.

### Lyrics

- The lyrics menu is new: a small window beside the song panel with a picture of each style, text size, Latin letters, translation and timing, while the lyrics stay in view. Where the lyrics come from stands at the top, and everything else is one press further.
- Lyrics in Latin letters are read far better. Japanese keeps endings on their word (aitakute, no longer ai taku te), reads words the way they are sung (hitori, not ichi nin) and follows readings given in brackets. Korean is written as it is pronounced (saranghaeyo). Traditional Chinese, Thai and the scripts of India are readable too.
- Dynamic lyrics in ambient mode are exactly as tall as the cover beside them: the top row touches its upper edge, the bottom row its lower edge, and nothing passes either. Two long words, or a single one, stand in between.
- Chat lyrics: the newest bubble has a tail, like in a messenger, and hands it on when the next one arrives. In ambient mode the newest message stands level with the lower edge of the cover instead of at the bottom of the screen.

### Sound

- *Tune by hand* in Sound shape is new: a field that goes from warm to bright in colour, the tone curve behind the point, and six ready-made tones with their names below it.

### Video and full screen

- Video mode: choose the quality from those YouTube has for the video. The card takes the shape of the picture instead of showing black bars, old 4:3 clips are no longer cut, and the video's colours glow around it. The video and the song panel are two cards of the same height, level with each other in a window and in full screen. Suggested videos and YouTube's play button no longer appear, and in full screen the seek bar is longer.
- Video mode in full screen shows the lyrics too: one line above the player bar, words only, filled word by word or shown line by line. The lyrics button in the bar chooses, or turns it off.
- New in the player bar: a button that fills the screen with RythMe, like F11, and goes back again. There the song panel uses the room of the missing window buttons. Ambient mode has an icon of its own now, the sun over water.

### Sharing

- Sharing lyrics is new: two more looks (a turning record and big words), your own photo as the background, a translation or Latin letters under the lines, quick picks for the chorus or the line being sung, a random design, and undo.
- The song poster is new: six more styles and new stickers, songs from a playlist, the queue or the ones you play most, *Fill in*, reordering by dragging or with the arrow keys, ready-made titles, guide lines in the middle, a random design, and undo.
- The button for sharing lyrics is only in the Lyrics tab. Beside the cover it looked as if it shared the song.

### You, streak and statistics

- Your profile page shows who you are as a listener: photo and name in the colours of your song, four numbers, your character, the streak with its flame, minutes for every day of this week, and your artists and songs. The shortcuts to sound shape and YouTube Music are gone from it; both are where they always were, in the sound panel and in Settings.
- *Your character* in Look back now really reads how you listen, from eleven habits instead of three guesses: when, how many artists, what you repeat, what is new to you, how long you sit, on which days, what you keep and what you skip. It shows the numbers behind it, draws your own mark from the hours you listen, and says so when there is too little to go by.
- *Look back* is new, page and story. The story has a layout for every slide: the covers of the period, a wall of covers behind your minutes, a record coming out of its sleeve, the sky of your favourite hour. It can be paused now, with the button, the space bar or by holding the mouse down, and stays on its last slide.
- The Statistics page is new: bars in the colour of the song that plays, the time of each bar under the pointer or with the arrow keys, and lists that show how long you listened to every song and artist.
- The streak flame is drawn anew: it really burns, with tongues, sparks and a look of its own for each of the ten levels. It catches fire when the streak page opens and flares up when you click it.

### Phone remote

- Control from your phone looks like RythMe now: a large cover with its colours behind it, the line being sung with the next one, bigger buttons, and a search page of its own. New there: a heart to like the song, and the queue, where a tap plays a song. It fits small phones and a phone held sideways. Lyrics and buttons follow the PC at once instead of up to a second later. Settings shows whether a phone is connected.

### Look

- The name is now written RythMe, with a capital R: in the app, its logo, the installer and its shortcuts. Your library and your download folder stay where they are. Posters, lyric cards, the streak picture and the phone page now show the same drawn name as the app.
- The logo in the sidebar is clear glass now, without its dark tile, and takes on the colour of the song that plays. The name beside it is drawn with the same round strokes, its M is the logo's, and it is written letter by letter when RythMe opens.
- The cover in the player bar is a record now: it turns while the song plays, stops where it is when you pause, and goes on from there. It stands still when "Moving light and background" is off in Performance.
- Lists to choose from (sorting, translation language and more) have the look of the other menus. The small arrow of every button that opens something turns with it, and what it opens unfolds and folds.
- *Repeat one song* has the 1 in the middle of its icon, where it can be seen.
- The seek bar and the volume show a round handle when the pointer comes near; the volume also shows its number.
- Small grey texts, such as the numbers in a list, are easier to read in both themes.
- The keyboard reaches the artist's name and the small cover in the player, and the space bar presses a button that was reached with the keyboard.
- In a narrow window the settings and the Performance page no longer run out of their cards.
- Many small repairs in the look of pages, menus and windows: empty pages say what to do next, long names and texts end neatly, icons and buttons stand level, and full-screen video has one button to leave it.

### Removed

- YouTube Music and Spotify accounts can no longer be connected: that part broke most easily. The sessions RythMe kept are deleted from your PC the first time this version opens. Everything you had copied into RythMe stays, songs from Spotify still play, and public Spotify playlists can still be imported from their link.

### Lasting longer

- The part that reads YouTube Music renews itself. Once a day RythMe looks for a newer version of it, checks where it comes from, tries it out, and uses it from the next start, major new versions included. When it can do less than the old one, the old one stays, and one that doesn't open makes way for the one RythMe came with.
- When YouTube Music can't be read at all, RythMe asks YouTube another way, through yt-dlp. Search, albums, playlists, artists, radio, podcasts, imports, Home, search suggestions and song details then keep working: slower, with videos in place of the album versions, and with popular playlists on Home.
- A song that is looked up by name (imports, songs from Spotify) is no longer matched with a concert recording when a studio version is among the results.

### Performance

- The Performance page is new: a ring with one part per effect, each mode as a card that shows how many effects it draws, and a live graph during the test. Each effect can be switched at any time; that moves the mode to Custom, with Undo.
- RythMe rests when nothing plays: the sound engine sleeps half a minute after the music stops, and the player bar is only redrawn when something on it changes. The light bending at the edge of the player bar takes about a third less work and looks the same.
- Lighter while music plays: the small movements share one clock, and the page rests between sung words and while the lyrics are out of sight. Nothing looks different.
- RythMe takes much less of the processor while paused, minimised, or showing a list of songs, and its window opens sooner.
- The library is written once when several things change together, not once for each.
- RythMe takes about 120 MB less room on the disk: it carries a build of ffmpeg half the size, which reads the same formats.
- If the window's page crashes, it loads again by itself with the queue.

### Fixed

- Centred lyrics in ambient mode jumped to the left once a line was sung.
- *Prefer a USB DAC* was off for everyone, so a DAC was only used when Windows chose it. It is on now and says which DAC is in use. A device you choose by hand counts until the DAC is connected again; before, that choice did nothing while the switch was on.
- When the sound device was unplugged, RythMe could stay silent until it was restarted, whichever device you chose.
- RythMe started playing by itself when it opened and the file of the last song was gone.
- A click on the artist's name in the song panel did nothing for songs on this PC, from Spotify and downloads.
- Pages with a list of songs stayed in memory after you left them.
- Statistics held a week, month or year that had only begun against the whole one before it, and could count 29 of 28 days.
- What scrolled away on a page was cut off in a straight line below the window's upper edge, and stayed sharp at both sides of the small title.
- In ambient mode the mouse pointer stayed visible over lyrics and buttons; now it hides everywhere after a few seconds without movement.
- Japanese lines with a sign such as … were read in Chinese when shown in Latin letters.
- Covers in the "Add to playlist" window were far too large.
- The phone remote showed no cover for songs on this PC, and Settings forgot that the remote was on, so it could not be turned off there.
- The volume slider on the PC did not follow when the volume was changed from the phone.
- A page's title could stay invisible when the page got shorter while scrolled.
- A server that didn't answer could keep a page loading forever.
- Pressing the button of an open menu again closes the menu instead of opening it anew.
- For some YouTube songs the quality sheet named AAC although the player plays Opus.
- The switches "Show the streak on Home" and "Streak animation" now show their effect at once, also on the Home page behind the window.

## 1.3.1 (2026-12-24)

- rythMe needs less memory, most of all in the first half minute after opening it and after Japanese lyrics were shown in the Latin alphabet.
- Ambient mode: with "Lines already sung" set to "Disappear", the line being sung now stands level with the middle of the cover instead of at the top. The dots of an instrumental break and the words of the Dynamic style stand there too.
- The three dots of an instrumental break no longer pulse. They light up one after the other and stay lit; when all three are lit, the next line is near.
- Ambient mode with the cover in the centre: the cover and the lyrics stand lower and the letters are larger. Typewriter always stays on one row and picks a letter size that fits. Only Lines and Typewriter can be chosen there; Chat and Dynamic come back with the other cover positions.
- Ambient mode can hide the song's controls (Ambient look, Cover): only the cover, the title and the lyrics stay. The space bar and the arrow keys still work.
- Ambient mode has a font size of its own for the lyrics (Ambient look, Lyrics), in every lyric style. The size in the song panel no longer changes it.
- Performance modes (Settings, Performance): Automatic, Light, Balanced, Maximum or Custom, with eight effects to switch one by one and a 3-second test that finds the mode for this PC.
- The light around the player bar takes far less of the processor and graphics card, and rests while ambient mode covers it.
- Fixed: liking a song in the player, in ambient mode or with the keyboard now also changes its heart in the search results and other lists.
- Fixed: in the installed app, some searches and the audio quality of songs from YouTube failed with an error.

## 1.3.0 (2026-12-24)

- Video mode is part of the app now: the whole video, no longer cropped, on a card in the colours of the cover, with the lyrics or the queue beside it. It grows out of the cover and back into it.
- Full screen for videos (button or double-click). The controls leave when nothing moves; Esc goes back.
- While the next video loads, its cover stands in out of focus instead of a black screen.
- Your Spotify sign-in is now encrypted with Windows, as the YouTube Music one already was. Before, it was kept as plain text. A sign-in you already have moves along.

## 1.2.0 (2026-12-24)

**Lumewave is now called rythMe.** Your library, settings and sign-ins move along, and backups made with Lumewave still open. The new logo is an M of three dark capsules with glowing edges, in 20 colours.

### Look

- Liquid glass closer to iOS and macOS: the player bar bends what scrolls under it, capsules are truly round, and every pane has one thin bright rim. The marker in tabs lifts into clear glass while you press it, and can be dragged to another tab.
- The song panel takes its colour from the cover and has three tabs: Cover, with the line being sung and the next song, Lyrics, and Queue.
- The control panel opens from its round button in the player bar and holds the sound of the song in one place: style, speed and pitch on sliding rulers, and room, with the sleep timer, video and morning music above it, each showing its state.
- Song menus open with the cover and links to the artist and album, and three quick buttons.
- The player bar no longer repeats the heart, Lyrics and Queue buttons while the song panel shows them.

### Lyrics

- Two new styles. Dynamic sets a few words at a time in different sizes, on at most three rows, as they are sung. Typewriter types each line letter by letter with the singer, with a blinking cursor and three typing speeds.
- The Chat style is rebuilt: capsule bubbles that slide up as they are sung, typing dots before the next line, three small bars that fill with each line, and the second singer and backing vocals on the other side.
- Five typefaces, two weights, an optional glow with adjustable strength, and lines already sung either leave a fading trail or disappear.
- The chorus shows as a brighter stretch of the progress bar, from its first line to its last, and is found more reliably. Hold the Next button to jump to the next one.

### Ambient mode

- A living background: turning and swirling copies of the cover, or plain dark.
- Layouts: plain, one frame around player and lyrics, two cards, or Split, where the cover fills its side from top to bottom and melts into the background.
- The cover can stand left, in the middle or right, in five sizes, with sharp or round corners or an edge of liquid glass of adjustable strength.
- The clock sits quietly over the lyrics and grows into their place when the lyrics are off. It can be hidden, made smaller, moved and set in eight typefaces.
- The whole look can be reset, with undo.

### Sharing

- Share lyrics is a new editor with a moving preview: four looks, five backgrounds, 30 fonts, colours, shapes, and the exact clip for the video, where the words light up as they are sung.
- Song poster is a new editor: tilted glass cards with real bends, shadows and light, six ready-made styles, nine layouts, five kinds of glass, your own photo or video with you in front of the cards, texts and stickers, undo and redo, and images up to 4K.

### Sound

- Ten sound styles instead of seven, with new Clear, Hushed and Bass boost settings, a real hall, cassette and 8D effect, and exact speeds on YouTube songs. Three have new names: Slowed + reverb, Speed up and Nightcore. A style is about as loud as the original and no longer distorts.
- Sound shape is a new page: the styles on top, sounds you saved with their style, "All original" with undo, sliders for bass and treble, and a tone curve you can drag. "Hold: hear original" now leaves out the style too.
- Pitch runs on a new engine that keeps voices natural and drums sharp.

### Fixed

- Quitting from the tray while music plays no longer shows an error.
- Videos with sound were empty on PCs whose sound card runs at 96 kHz or more. A failed recording is now reported instead of saved.
- Going back to the start of a song scrolls the lyrics back up.
- Lyrics no longer pick up thin lines meant for the search history.
- Long labels and album names stay inside the song menu.
- The value of a settings row no longer jumps to the left while the row is pressed.
- Liking a song shows its burst in English too.

## 1.1.3 (2026-12-23)

- Music on this PC lists its folders: remove one, or reset them all, with undo. Files are never deleted.
- A song inside two chosen folders is listed once.

## 1.1.2 (2026-12-23)

- The Spotify library, playlists, albums and search load again. Spotify's public address answered "429" to every request, so Lumewave now asks the way Spotify's own web player does.

## 1.1.1 (2026-12-23)

- Spotify sign-in opens your own Chrome or Edge. Inside the app, "Continue with Google" was refused and Windows kept asking for a passkey.
- Running from source no longer gives the installed app Electron's name and icon.

## 1.1.0 (2026-12-23)

- English and Indonesian. The installer asks; Settings → Appearance changes it.
- More lyric sources: BetterLyrics, Zarz-LRC, LyricsPlus, BiniLyrics, lrc.red, KuGou, Unison, Paxsenix and YouTube Music, next to LRCLIB.
- Nearly every audio format plays, with ffmpeg included in the installer.
- New playback settings: blending between songs, even loudness, sound shaping, headphone correction, morning music, routines and bedtime.
- YouTube Music sign-in through your own Chrome or Edge; Spotify without a developer app.
- New look for Home, Search and Library, a statistics page, the look back, streaks and ambient mode.
- The library is repaired from its backup when the file is damaged.
