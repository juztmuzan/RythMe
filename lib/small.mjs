// Must be the first import of main.mjs: it has to work before the other modules are read.
// JavaScript's engine keeps its memory small instead of the last bit of speed: some 70 MB less in the main process while
// the app starts and 60 MB less in the page after browsing. Opening pages took as long as before (measured).
import { setFlagsFromString } from 'node:v8';
import { app } from 'electron';

const FLAG = '--optimize-for-size';
setFlagsFromString(FLAG); // this process
app.commandLine.appendSwitch('js-flags', FLAG); // the pages
