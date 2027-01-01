// Keeps the sound whole. The engine plays what it captures from the muted main window, and Chromium moves muted sound along
// with an ordinary timer. On some PCs Windows lets such timers run up to 50 ms late, and each time a piece of the song is lost.
// That stops while any process keeps asking Windows for precise timers. Electron can't ask, so a small hidden helper does,
// only while music plays: precise timers cost a little power.
// The same helper hands idle memory back to Windows, see createSpare().
import { spawn as run } from 'node:child_process';

// It sleeps until its input closes, which also happens when RythMe is gone without a goodbye. The three Windows functions are
// declared by hand: Add-Type would start a compiler and take seconds. SetProcessInformation(4: power throttling; version 1,
// mask 4: timer precision, state 0) makes Windows keep to the request while RythMe is minimised. At last it hands its memory back.
const SCRIPT = `
$b = [AppDomain]::CurrentDomain.DefineDynamicAssembly((New-Object Reflection.AssemblyName 'Steady'), 'Run').DefineDynamicModule('Steady').DefineType('Steady', 'Public,Class')
function Declare($name, $dll, [type]$returns, [type[]]$takes) { $b.DefinePInvokeMethod($name, $dll, 'Public,Static,PinvokeImpl', 'Standard', $returns, $takes, 'Winapi', 'Auto').SetImplementationFlags('PreserveSig') }
Declare 'timeBeginPeriod' 'winmm.dll' ([uint32]) @([uint32])
Declare 'SetProcessInformation' 'kernel32.dll' ([bool]) @([IntPtr], [int], [uint32[]], [uint32])
Declare 'EmptyWorkingSet' 'psapi.dll' ([bool]) @([IntPtr])
$w = $b.CreateType()
$me = [IntPtr](-1)
[void]$w::SetProcessInformation($me, 4, [uint32[]](1, 4, 0), 12)
if ($w::timeBeginPeriod(1) -ne 0) { exit 1 }
[GC]::Collect()
[Console]::Out.WriteLine('held ' + $w::EmptyWorkingSet($me))
while ($null -ne ($line = [Console]::In.ReadLine())) {
  foreach ($id in $line -split ',') { try { [void]$w::EmptyWorkingSet([Diagnostics.Process]::GetProcessById($id).Handle) } catch {} }
  [GC]::Collect()
  [void]$w::EmptyWorkingSet($me)
}`;

/** `rest`: how long after the last sound the helper stays, so that pausing and going on doesn't start a new one each time. */
export function createSteady({ spawn = run, rest = 30000, platform = process.platform } = {}) {
  let child = null, timer = null, refused = 0, wanted = false;
  function start() {
    // As base64, so that no quote in the script can get lost on the way.
    let me;
    try { me = spawn('powershell.exe', ['-NoProfile', '-NonInteractive', '-EncodedCommand', Buffer.from(SCRIPT, 'utf16le').toString('base64')], { windowsHide: true, stdio: ['pipe', 'ignore', 'ignore'] }); } catch { refused++; return; } // forbidden outright: that throws at once
    child = me;
    const gone = () => { if (child === me) { child = null; refused++; } }; // it went by itself: a PC that forbids it is left alone soon
    me.stdin.on('error', () => {}); // it may be gone just before it is asked something
    me.on('error', gone);
    me.on('exit', gone);
  }
  function stop() {
    clearTimeout(timer); timer = null; wanted = false;
    const old = child;
    child = null;
    old?.kill();
  }
  return {
    /** Asks for the memory of these processes. Windows keeps what is in it and gives it back when they touch it. */
    spare(pids) {
      if (platform !== 'win32') return;
      if (!child && refused < 3) start();
      child?.stdin.write(pids.join(',') + '\n');
      if (child && !wanted) timer ??= setTimeout(stop, rest);
    },
    set(playing) {
      if (platform !== 'win32') return;
      wanted = playing;
      if (playing) {
        clearTimeout(timer); timer = null;
        if (!child && refused < 3) start();
      } else if (child) timer ??= setTimeout(stop, rest);
    },
    stop,
  };
}

const SOON = 15000, AGAIN = 120000, BUSY = 30000;
/** As large as the app may be while it is used: all its processes together, in KB, counting what they share several times.
 *  Task Manager, which leaves the shared part out, shows some 280 MB then. */
export const ROOM = 420 * 1024;
/** Hands idle memory back. While nobody uses the app: once, soon after it was left alone, and again now and then while
 *  music plays, because every song brings new pages. While it is used: when it takes more than ROOM, in a pause of the hands.
 *  Over half of what opening the app puts into memory is never touched again. */
export function createSpare({ resting, paused, size, playing, spare, now = Date.now }) {
  let since = null, last = -Infinity, done = false, used = now() - BUSY + SOON; // opening comes first
  return { tick() {
    if (!resting()) {
      since = null; done = false;
      if (now() - used >= BUSY && paused() && size() > ROOM) { used = now(); spare(); }
      return;
    }
    since ??= now();
    if (now() - since < SOON || now() - last < AGAIN || (done && !playing())) return;
    last = now(); done = true;
    spare();
  } };
}
