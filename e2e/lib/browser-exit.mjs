// Close the worker's Chrome without waiting minutes for processes Chrome left behind.
//
// Why (measured 2026-11-15, STATUS.md "Worker stop stall"): Playwright resolves browser.close() on the Chrome
// child's 'close' event, which Node emits only when the process has exited AND every holder of its stdio pipes
// has let go. Branded Chrome hands its stderr to helpers that outlive it: chrome_crashpad_handler (reparented to
// launchd in its own process group) and GoogleUpdater (--wake, --wake-all, --crash-handler), which can run an
// update check for minutes. Chrome itself exits in about a second, but the worker sat in browser teardown for
// 18 s to more than 300 s, until the runner force-killed it ("worker process did not exit within 300000ms after
// stop"), at every project switch.
//
// Fix: once our Chrome main process has exited, stop reading its stdio (destroy this process's ends of those
// pipes) after a short grace period, so 'close' fires. Nothing is killed and no other process is touched; the
// helpers finish on their own. Only if Chrome's main process itself has not exited by hardMs is it killed.
import { ChildProcess } from 'node:child_process';

const CHROME = /Google Chrome|Chromium|chrome-headless-shell|chrome$/i;

/** ChildProcess objects of Chrome binaries this worker spawned and that are still running. */
export function ownChromeChildren() {
  const handles = typeof process._getActiveHandles === 'function' ? process._getActiveHandles() : [];
  return handles.filter((h) => h instanceof ChildProcess && CHROME.test(h.spawnfile ?? '') && h.exitCode === null && h.signalCode === null);
}

const sleep = (ms) => new Promise((r) => { setTimeout(r, ms); });

/**
 * browser.close() bounded in time. Returns { ms, closed, chromeExitMs, releasedStdio, killed } for the log.
 * graceMs: how long the pipes may stay open after Chrome exited; hardMs: when Chrome's main process is killed.
 */
export async function closeBrowserPromptly(browser, { graceMs = 2000, hardMs = 30_000, log = () => {} } = {}) {
  const t0 = Date.now();
  const kids = ownChromeChildren();
  const report = { ms: 0, closed: false, chromeExitMs: null, releasedStdio: 0, killed: 0 };
  const closing = browser.close().catch(() => {}).then(() => { report.closed = true; });
  const watchers = kids.map((kid) => new Promise((resolve) => {
    let closed = false;
    kid.once('close', () => { closed = true; resolve(); });
    const release = async () => {
      report.chromeExitMs ??= Date.now() - t0;
      await Promise.race([closing, sleep(graceMs)]);
      if (closed) return;
      for (const s of kid.stdio) if (s && !s.destroyed) { s.destroy(); report.releasedStdio += 1; }
    };
    if (kid.exitCode !== null || kid.signalCode !== null) release();
    else kid.once('exit', release);
    // Last resort: Chrome's own main process did not exit.
    setTimeout(() => { if (kid.exitCode === null && kid.signalCode === null) { kid.kill('SIGKILL'); report.killed += 1; } }, hardMs).unref();
  }));
  await Promise.race([Promise.all([closing, ...watchers]), sleep(hardMs + graceMs + 10_000)]);
  report.ms = Date.now() - t0;
  if (report.releasedStdio || report.killed || !report.closed) log(`[idlife] browser close: ${JSON.stringify(report)}`);
  return report;
}
