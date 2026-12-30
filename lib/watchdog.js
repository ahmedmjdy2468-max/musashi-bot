/** منطق watchdog نقي وقابل للاختبار: لا حذف بيانات ولا لمس session أبدًا. */
export function restartDecision({ code = null, signal = null, uptimeMs = 0, failures = [], now = Date.now(), stderrTail = "" } = {}) {
  const windowMs = 10 * 60 * 1000;
  const recent = failures.filter((t) => now - t < windowMs);
  if (code === 0 && !signal) return { restart: false, delayMs: 0, failures: recent, reason: "clean-exit" };
  const enospc = /ENOSPC|no space left on device/i.test(stderrTail);
  const segfault = signal === "SIGSEGV" || code === 139;
  const stable = uptimeMs >= 5 * 60 * 1000;
  const nextFailures = stable ? [now] : [...recent, now];
  if (nextFailures.length > 8) {
    return { restart: false, delayMs: 0, failures: nextFailures, reason: "crash-loop" };
  }
  const base = enospc ? 60_000 : segfault ? 5_000 : 2_000;
  const delayMs = Math.min(120_000, base * 2 ** Math.max(0, nextFailures.length - 1));
  return {
    restart: true,
    delayMs,
    failures: nextFailures,
    reason: enospc ? "enospc" : segfault ? "segfault" : signal || `exit-${code}`,
  };
}
