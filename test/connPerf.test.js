import { test } from "node:test";
import assert from "node:assert/strict";
import {
  classifyDisconnect, BoundedLru, TimerRegistry,
  ReconnectSupervisor, SubBotGovernor,
} from "../core/connPerf.js";
import { StickerPipeline, fetchWithLimit, isWebp } from "../lib/stickerFast.js";

/* مجدول وهمي حتمي */
function fakeScheduler() {
  let seq = 0; const jobs = new Map();
  return {
    set(fn, ms) { const id = ++seq; jobs.set(id, { fn, ms }); return id; },
    clear(id) { jobs.delete(id); },
    pending: () => [...jobs.values()].map((j) => j.ms),
    runNext() { const [id, j] = jobs.entries().next().value; jobs.delete(id); j.fn(); return j.ms; },
    size: () => jobs.size,
  };
}
const err = (code, message = "") => Object.assign(new Error(message), { output: { statusCode: code } });

test("classify: fatal vs restart vs transient, never delete session", () => {
  assert.equal(classifyDisconnect(err(401)).kind, "fatal");
  assert.equal(classifyDisconnect(err(440)).reason, "connection-replaced");
  assert.equal(classifyDisconnect(err(500)).kind, "fatal");
  assert.equal(classifyDisconnect(err(515)).kind, "restart");
  assert.equal(classifyDisconnect(err(408)).kind, "transient");
  assert.equal(classifyDisconnect(err(503)).reason, "unavailable-service");
  assert.equal(classifyDisconnect(new Error("Connection Closed")).kind, "transient");
  for (const c of [401, 403, 411, 440, 500, 515, 408]) {
    assert.equal(classifyDisconnect(err(c)).deleteSession, false);
  }
});

test("reconnect: exponential backoff + jitter bounds, single-flight, no duplicate close", async () => {
  const sched = fakeScheduler();
  let connects = 0;
  const sup = new ReconnectSupervisor({
    connect: async () => { connects++; },
    baseMs: 3000, capMs: 120000, random: () => 1, scheduler: sched, // jitter عند الحد الأعلى
  });
  assert.equal(sup.delayFor(1), 3000);
  assert.equal(sup.delayFor(2), 6000);
  assert.equal(sup.delayFor(3), 12000);
  assert.equal(sup.delayFor(99), 120000); // سقف

  const r1 = sup.notifyClose(err(428));
  assert.equal(r1.action, "scheduled"); assert.equal(r1.delayMs, 3000);
  // حدث close مكرر أثناء الانتظار لا يجدول ثانية ولا يزيد المحاولات
  assert.equal(sup.notifyClose(err(428)).action, "already-scheduled");
  assert.equal(sup.attempt, 1);
  assert.equal(sup.requestConnect(), false); // انتظار قائم
  sched.runNext();
  await Promise.resolve();
  assert.equal(connects, 1);
});

test("reconnect: fatal stops, restartRequired fast and uncounted, circuit breaker cycles", () => {
  const sched = fakeScheduler();
  const fatals = [];
  const sup = new ReconnectSupervisor({
    connect: async () => {}, scheduler: sched, maxAttempts: 2, cooldownMs: 900000,
    random: () => 0, onFatal: (c) => fatals.push(c.reason),
  });
  assert.equal(sup.notifyClose(err(515)).delayMs, 1000);
  assert.equal(sup.attempt, 0);
  sched.runNext();
  sup.notifyClose(err(408)); sched.runNext();
  sup.notifyClose(err(408)); sched.runNext();
  const cd = sup.notifyClose(err(408)); // تجاوز الحد
  assert.equal(cd.action, "cooldown"); assert.equal(cd.delayMs, 900000);
  assert.equal(sup.health().cycles, 1);
  sched.runNext(); // دورة جديدة بعد التهدئة بدل موت دائم
  assert.equal(sup.notifyClose(err(401)).action, "fatal");
  assert.deepEqual(fatals, ["logged-out"]);
  assert.equal(sup.requestConnect(), false);
  sup.reset();
  assert.equal(sup.health().state, "idle");
});

test("reconnect: attempts reset only after stable open; flaps counted", () => {
  const sched = fakeScheduler();
  let t = 0;
  const sup = new ReconnectSupervisor({
    connect: async () => {}, scheduler: sched, stableMs: 30000, now: () => t, random: () => 0,
  });
  sup.notifyClose(err(428)); sched.runNext();
  sup.notifyOpen(); t += 5000; // سقط بعد 5 ثوانٍ: تذبذب، لا تصفير
  sup.notifyClose(err(428));
  assert.equal(sup.health().flaps, 1);
  assert.equal(sup.attempt, 2);
  sched.runNext();
  sup.notifyOpen(); t += 31000;
  sched.runNext(); // مؤقّت الاستقرار
  assert.equal(sup.attempt, 0);
  assert.equal(sup.health().flaps, 0);
  sup.stop();
  assert.equal(sup.health().state, "stopped");
  assert.equal(sched.size(), 0);
});

test("BoundedLru: entry+byte caps, TTL, oversize rejected, LRU order", () => {
  let t = 0;
  const c = new BoundedLru({ maxEntries: 3, maxBytes: 100, ttlMs: 1000, now: () => t });
  c.set("a", Buffer.alloc(40)); c.set("b", Buffer.alloc(40)); c.set("c", Buffer.alloc(40));
  assert.ok(c.snapshot().bytes <= 100);
  assert.equal(c.get("a"), undefined); // طُرد الأقدم
  assert.ok(c.get("b"));               // ترقية حداثة
  c.set("d", Buffer.alloc(40));
  assert.ok(c.get("b"));               // b نجا لأنه استُخدم حديثاً
  assert.equal(c.set("huge", Buffer.alloc(101)), false);
  t += 2000;
  assert.equal(c.get("b"), undefined); // TTL
  assert.ok(c.snapshot().evictions >= 2);
});

test("TimerRegistry: re-register replaces (no leak, no stale sock)", async () => {
  const reg = new TimerRegistry();
  const seen = [];
  reg.every("presence", 5, () => seen.push("old"));
  reg.every("presence", 5, () => seen.push("new"));
  assert.equal(reg.size, 1);
  // انتظار شرطي بحد أقصى بدل مهلة ثابتة 22ms كانت تتقلب تحت حمل
  // التشغيل المتوازي الكامل (تدقيق الأخطاء الشامل).
  const deadline = Date.now() + 2000;
  while (seen.length < 2 && Date.now() < deadline) {
    await new Promise((r) => setTimeout(r, 5));
  }
  reg.clearAll();
  assert.ok(seen.length >= 2 && seen.every((s) => s === "new"));
  assert.equal(reg.size, 0);
});

test("StickerPipeline: cache hit, inflight dedup, passthrough, quality ladder, timeout, busy", async () => {
  let converts = 0;
  const pipe = new StickerPipeline({
    convert: async (input, { quality }) => {
      converts++;
      await new Promise((r) => setTimeout(r, 10));
      return Buffer.alloc(quality > 50 ? 2000 : 500, 1); // جودة عالية = كبير
    },
    maxOutputBytes: 1000, qualityLadder: [80, 60, 45],
  });
  const img = Buffer.from("fake-png-bytes");
  const [a, b, c] = await Promise.all([pipe.make(img), pipe.make(img), pipe.make(img)]);
  assert.equal(a.length, 500);
  assert.equal(converts, 3); // سلم واحد فقط رغم 3 طالبين (dedup)
  assert.equal(pipe.stats.deduped, 2);
  await pipe.make(img);
  assert.equal(converts, 3); // كاش
  assert.equal(pipe.stats.cacheHits, 1);
  assert.ok(b === a && c === a);

  const webp = Buffer.concat([Buffer.from("RIFF"), Buffer.alloc(4), Buffer.from("WEBP"), Buffer.alloc(20)]);
  assert.ok(isWebp(webp));
  assert.equal(await pipe.make(webp), webp); // تمرير بلا تحويل
  assert.equal(converts, 3);
  await assert.rejects(() => pipe.make(Buffer.alloc(17 * 1024 * 1024)), /input-too-large|>/);

  const slow = new StickerPipeline({ convert: () => new Promise(() => {}), timeoutMs: 20 });
  await assert.rejects(() => slow.make(img), (e) => e.code === "convert-timeout");

  const busy = new StickerPipeline({
    convert: () => new Promise((r) => setTimeout(() => r(Buffer.alloc(10)), 30)),
    concurrency: 1, maxQueue: 1,
  });
  const p1 = busy.make(Buffer.from("1")); const p2 = busy.make(Buffer.from("2"));
  await assert.rejects(() => busy.make(Buffer.from("3")), (e) => e.code === "busy");
  await Promise.all([p1, p2]);
});

test("fetchWithLimit: streaming abort over limit, content-length precheck", async () => {
  const big = new Response(new ReadableStream({
    start(ctrl) { ctrl.enqueue(new Uint8Array(600)); ctrl.enqueue(new Uint8Array(600)); ctrl.close(); },
  }));
  await assert.rejects(
    () => fetchWithLimit("https://x.test/a", { maxBytes: 1000, fetchImpl: async () => big }),
    (e) => e.code === "too-large",
  );
  const declared = new Response("ok", { headers: { "content-length": "999999" } });
  await assert.rejects(
    () => fetchWithLimit("https://x.test/b", { maxBytes: 1000, fetchImpl: async () => declared }),
    (e) => e.code === "too-large",
  );
  const ok = await fetchWithLimit("https://x.test/c", {
    maxBytes: 1000, fetchImpl: async () => new Response(Buffer.from("hello")),
  });
  assert.equal(ok.toString(), "hello");
});

test("SubBotGovernor: admission rules, cooldown, reaping without session deletion, error isolation", async () => {
  let t = 0;
  const gov = new SubBotGovernor({
    maxTotal: 2, maxPerOwner: 1, pairCooldownMs: 60000,
    pairingTimeoutMs: 120000, disconnectedGraceMs: 1000, now: () => t,
    rssLimitBytes: 100, rssBytes: () => 50,
  });
  assert.equal(gov.admit({ phone: "123" }).code, "invalid-phone");
  assert.equal(gov.admit({ phone: "+968 9000 0001", ownerId: "o1" }).ok, true);
  gov.register("b1", { phone: "96890000001", ownerId: "o1" });
  assert.equal(gov.admit({ phone: "96890000001", ownerId: "o2" }).code, "duplicate-phone");
  assert.equal(gov.admit({ phone: "96890000002", ownerId: "o1" }).code, "owner-limit");
  gov.register("b2", { phone: "96890000002", ownerId: "o2" });
  assert.equal(gov.admit({ phone: "96890000003", ownerId: "o3" }).code, "global-limit");

  gov.setState("b1", "open");
  gov.setState("b2", "disconnected");
  t += 2000;
  const reap = gov.reapCandidates();
  assert.deepEqual(reap.map((r) => [r.id, r.action, r.deleteSession]), [["b2", "stop", false]]);
  gov.unregister("b2");
  // تهدئة: نفس الرقم لا يعيد التنصيب فوراً
  assert.equal(gov.admit({ phone: "96890000002", ownerId: "o9" }).code, "cooldown");
  t += 61000;
  assert.equal(gov.admit({ phone: "96890000002", ownerId: "o9" }).ok, true);

  // عزل أخطاء: بوت يفشل لا يؤثر في غيره، وقاطعه يفتح له وحده
  const gov2 = new SubBotGovernor({ errorThreshold: 2, now: () => t });
  gov2.register("x", { phone: "96890000009" });
  gov2.register("y", { phone: "96890000010" });
  assert.equal((await gov2.runIsolated("x", async () => { throw new Error("boom"); })).ok, false);
  assert.equal((await gov2.runIsolated("y", async () => 42)).value, 42);
  await gov2.runIsolated("x", async () => { throw new Error("boom"); });
  assert.equal((await gov2.runIsolated("x", async () => 1)).code, "circuit-open");
  assert.equal((await gov2.runIsolated("y", async () => 7)).value, 7);
});
