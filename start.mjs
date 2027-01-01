// The first file that runs: the app itself, or, when the app starts a second copy for it, the hidden program that takes voices out of songs.
if (process.argv.includes('--karaoke-work')) await import('./lib/kara-process.mjs');
else await import('./main.mjs');
