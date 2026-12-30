import test from "node:test";
import assert from "node:assert/strict";
import { restartDecision } from "../lib/watchdog.js";

test("watchdog restarts segfault with backoff and pauses longer on ENOSPC", () => {
  const seg = restartDecision({ signal: "SIGSEGV", now: 1000 });
  assert.equal(seg.restart, true);
  assert.equal(seg.reason, "segfault");
  const disk = restartDecision({ code: 1, stderrTail: "ENOSPC: no space left on device", now: 1000 });
  assert.equal(disk.reason, "enospc");
  assert.ok(disk.delayMs >= 60_000);
});

test("watchdog does not restart clean exit or crash loop", () => {
  assert.equal(restartDecision({ code: 0 }).restart, false);
  const failures = Array.from({ length: 8 }, (_, i) => 1000 + i);
  assert.equal(restartDecision({ code: 1, failures, now: 2000 }).restart, false);
});
