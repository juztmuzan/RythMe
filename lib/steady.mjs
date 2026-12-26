// Keeps the sound whole. The engine plays what it captures from the muted main window, and Chromium moves muted sound along
// with an ordinary timer. On some PCs Windows lets such timers run up to 50 ms late, and each time a piece of the song is lost.
// That stops while any process keeps asking Windows for precise timers. Electron can't ask, so a small hidden helper does,
// only while music plays: precise timers cost a little power.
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
[void][Console]::In.ReadToEnd()`;

/** `rest`: how long after the last sound the helper stays, so that pausing and going on doesn't start a new one each time. */
export function createSteady({ spawn = run, rest = 30000, platform = process.platform } = {}) {
  let child = null, timer = null, refused = 0;
  function start() {
    // As base64, so that no quote in the script can get lost on the way.
    const me = child = spawn('powershell.exe', ['-NoProfile', '-NonInteractive', '-EncodedCommand', Buffer.from(SCRIPT, 'utf16le').toString('base64')], { windowsHide: true, stdio: ['pipe', 'ignore', 'ignore'] });
    const gone = () => { if (child === me) { child = null; refused++; } }; // it went by itself: a PC that forbids it is left alone soon
    me.on('error', gone);
    me.on('exit', gone);
  }
  function stop() {
    clearTimeout(timer); timer = null;
    const old = child;
    child = null;
    old?.kill();
  }
  return {
    set(playing) {
      if (platform !== 'win32') return;
      if (playing) {
        clearTimeout(timer); timer = null;
        if (!child && refused < 3) start();
      } else if (child) timer ??= setTimeout(stop, rest);
    },
    stop,
  };
}
