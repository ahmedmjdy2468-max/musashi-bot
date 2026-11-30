/**
 * 🎞️ MUSASHI BOT · test/media-queue.test.js
 * V6.11 — طابور الوسائط الموحّد:
 * - تسلسل صارم لكل محادثة (FIFO لكل مفتاح) حتى تحت تزامن عالمي > 1.
 * - سقف تزامن عالمي + عزل أخطاء كل عملية + إحصاءات دقيقة.
 * - التعريف العالمي global.__mstMediaQueue (نمط __mstNotify).
 */
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

import {
  createMediaQueue,
  globalMediaQueue,
  enqueueMedia,
  mediaQueueStats,
  runWithMediaTimeout,
  MEDIA_QUEUE_CONCURRENCY,
} from "../lib/mediaQueue.js";

test("MQ1) تسلسل صارم لكل محادثة: مهام نفس المفتاح لا تتداخل أبداً", async () => {
  const q = createMediaQueue({ concurrency: 4 });
  const events = [];
  const job = (key, n, delay) => () =>
    new Promise((resolve) => {
      events.push([`start:${key}:${n}`]);
      setTimeout(() => {
        events.push([`end:${key}:${n}`]);
        resolve(n);
      }, delay);
    });
  const p1 = q.enqueue("chat-a", job("chat-a", 1, 30));
  const p2 = q.enqueue("chat-a", job("chat-a", 2, 5));
  const p3 = q.enqueue("chat-a", job("chat-a", 3, 1));
  const [r1, r2, r3] = await Promise.all([p1, p2, p3]);
  assert.deepEqual([r1, r2, r3], [1, 2, 3]);
  const flat = events.map((e) => e[0]);
  assert.deepEqual(flat, [
    "start:chat-a:1", "end:chat-a:1",
    "start:chat-a:2", "end:chat-a:2",
    "start:chat-a:3", "end:chat-a:3",
  ]);
});

test("MQ2) السقف العالمي: محادثات مختلفة تعمل بالتوازي حتى الحد فقط", async () => {
  const q = createMediaQueue({ concurrency: 2 });
  let active = 0;
  let peak = 0;
  const job = () => async () => {
    active += 1;
    peak = Math.max(peak, active);
    await new Promise((r) => setTimeout(r, 10));
    active -= 1;
  };
  await Promise.all([
    q.enqueue("c1", job()),
    q.enqueue("c2", job()),
    q.enqueue("c3", job()),
    q.enqueue("c4", job()),
  ]);
  assert.equal(peak, 2);
  const s = q.stats();
  assert.equal(s.max, 2);
  assert.equal(s.running, 0);
  assert.equal(s.queued, 0);
});

test("MQ3) عزل الأخطاء: فشل مهمة لا يوقف ما بعدها ويعاد رميه لمالكها", async () => {
  const q = createMediaQueue({ concurrency: 2 });
  await assert.rejects(() => q.enqueue("c1", async () => { throw new Error("بوووم"); }), /بوووم/);
  const after = await q.enqueue("c1", async () => "نجحت");
  assert.equal(after, "نجحت");
  const other = await q.enqueue("c2", async () => "سليمة");
  assert.equal(other, "سليمة");
});

test("MQ4) runWithMediaTimeout: المهلة ترفض وتنظّف المؤقت", async () => {
  const fast = await runWithMediaTimeout(async () => "سريع", 1000);
  assert.equal(fast, "سريع");
  await assert.rejects(
    () => runWithMediaTimeout(() => new Promise(() => {}), 30),
    /مهلة/
  );
});

test("MQ5) الطابور العالمي: التعرّف global.__mstMediaQueue + ثوابت الافتراض", () => {
  assert.equal(global.__mstMediaQueue, globalMediaQueue);
  assert.equal(typeof enqueueMedia, "function");
  assert.deepEqual(Object.keys(mediaQueueStats()).sort(), ["max", "queued", "running", "timeoutMs"]);
  assert.ok(MEDIA_QUEUE_CONCURRENCY >= 2);
  const indexSrc = readFileSync(new URL("../index.js", import.meta.url), "utf8");
  const orderImport = indexSrc.indexOf('from "./lib/mediaQueue.js"');
  const orderInstall = indexSrc.indexOf("installMediaQueue()");
  assert.ok(orderImport !== -1 && orderInstall !== -1 && orderInstall > orderImport);
});
