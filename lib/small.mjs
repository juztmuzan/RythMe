// Must be the first import of main.mjs: it has to work before the other modules are read.
// JavaScript's engine keeps its memory small instead of the last bit of speed: some 70 MB less in the main process while
// the app starts and 60 MB less in the page after browsing. Opening pages took as long as before (measured).
import { setFlagsFromString } from 'node:v8';
import { runInNewContext } from 'node:vm';
import { app } from 'electron';

const FLAG = '--optimize-for-size';
setFlagsFromString(FLAG); // this process
app.commandLine.appendSwitch('js-flags', FLAG); // the pages

/** Clears away what opening the app left behind in this process: the text of the library and of the modules, 40 MB and more.
 *  The engine only does that when it needs room, and once the app is open this process hardly ever does. */
export function tidy() {
  setFlagsFromString('--expose-gc');
  runInNewContext('gc')();
}
