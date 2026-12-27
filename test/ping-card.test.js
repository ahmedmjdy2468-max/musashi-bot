import test from "node:test";
import assert from "node:assert/strict";
import { formatUptimeHMS, pingQuality, renderPingCard } from "../lib/pingCard.js";
import handler from "../modules/system/ping.js";

test("formatUptimeHMS formats real uptime", () => {
  assert.equal(formatUptimeHMS(14 * 3600 + 43 * 60 + 14), "14h 43m 14s");
  assert.equal(formatUptimeHMS(90061), "1d 1h 1m 1s");
  assert.equal(formatUptimeHMS(0), "0h 0m 0s");
});

test("pingQuality thresholds", () => {
  assert.equal(pingQuality(120).label, "ممتاز");
  assert.equal(pingQuality(500).label, "متوسط");
  assert.equal(pingQuality(3147).label, "بطيء");
});

test("ping command keeps old aliases and adds بينق", () => {
  for (const c of ["بينق", "بنج", "بوم"]) assert.ok(handler.command.includes(c), c);
  assert.ok((handler.aliases || []).includes("ping"));
});

test("renderPingCard returns PNG buffer when canvas available", async () => {
  const buf = await renderPingCard({ pingMs: 123, uptimeSeconds: 3661 });
  if (buf === null) return; // canvas optional in some environments
  assert.ok(Buffer.isBuffer(buf));
  assert.deepEqual([...buf.subarray(0, 4)], [0x89, 0x50, 0x4e, 0x47]);
  assert.ok(buf.length > 10000);
});
