/**
 * قياسات محاكاة صادقة (ليست قياس واتساب حياً):
 * 1) ملصق متكرر: تحويل كل مرة (الوضع الحالي في core/utils.js) مقابل كاش+dedup.
 * 2) كاش غير محدود مقابل BoundedLru عند 5000 إدخال.
 * 3) جدول محاولات إعادة الاتصال أثناء انقطاع ساعة: الحالي (رئيسي ثابت/فرعي بلا سقف)
 *    مقابل المشرف الجديد.
 */
import { BoundedLru, ReconnectSupervisor, memorySnapshot } from "../core/connPerf.js";
import { StickerPipeline } from "../lib/stickerFast.js";

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// 1) ملصقات: محوّل محاكى 30ms (ffmpeg/sharp الحقيقي أبطأ عادة، فالفارق أكبر)
let converts = 0;
const convert = async () => { converts++; await sleep(30); return Buffer.alloc(40_000, 1); };
const img = Buffer.alloc(200_000, 7);
const N = 20;
let t0 = performance.now();
for (let i = 0; i < N; i++) await convert();
const beforeMs = performance.now() - t0; const beforeConverts = converts;
converts = 0;
const pipe = new StickerPipeline({ convert });
t0 = performance.now();
await Promise.all(Array.from({ length: N }, () => pipe.make(img)));
const afterMs = performance.now() - t0;
console.log(`[sticker x${N} same image] before: ${beforeMs.toFixed(0)}ms/${beforeConverts} converts | after(cache+dedup): ${afterMs.toFixed(0)}ms/${converts} converts`);

// 2) ذاكرة كاش
const unbounded = new Map();
for (let i = 0; i < 5000; i++) unbounded.set(`k${i}`, Buffer.alloc(4096, 1));
const lru = new BoundedLru({ maxEntries: 128, maxBytes: 512 * 1024 });
for (let i = 0; i < 5000; i++) lru.set(`k${i}`, Buffer.alloc(4096, 1));
const sum = (m) => [...m.values()].reduce((a, b) => a + (b.length || b.size || 0), 0);
console.log(`[cache 5000x4KB] unbounded Map: ${unbounded.size} entries/${(sum(unbounded) / 1048576).toFixed(1)}MB retained | BoundedLru: ${lru.snapshot().entries} entries/${(lru.snapshot().bytes / 1048576).toFixed(2)}MB retained, evictions=${lru.snapshot().evictions}`);

// 3) انقطاع ساعة واحدة: عدد المحاولات
const HOUR = 3600_000;
let mainOld = 0; for (let t = 0; t < HOUR && mainOld < 10; t += 3000) mainOld++; // ثابت 3s، حد 10 ثم موت
let subOld = 0; for (let t = 0, a = 1; t < HOUR; a++) { t += Math.min(60000, 3000 * 1.5 ** (a - 1)); subOld++; } // بلا سقف/بلا jitter
const sup = new ReconnectSupervisor({ connect: async () => {}, random: () => 0.5 });
let supCount = 0, elapsed = 0;
for (;;) {
  sup.attempt++;
  if (sup.attempt > sup.maxAttempts) { elapsed += sup.cooldownMs; sup.attempt = 0; if (elapsed >= HOUR) break; continue; }
  elapsed += sup.delayFor(sup.attempt); supCount++;
  if (elapsed >= HOUR) break;
}
console.log(`[1h outage attempts] main-old(fixed 3s,max10): ${mainOld} then dead | sub-old(exp1.5,cap60s,no jitter,no max): ${subOld} | new supervisor: ${supCount} + circuit cooldown, jittered`);

console.log("[memory]", JSON.stringify(memorySnapshot()));
