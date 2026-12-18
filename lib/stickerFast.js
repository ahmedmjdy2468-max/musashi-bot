/**
 * MUSASHI BOT · lib/stickerFast.js
 * خط ملصقات سريع أصلي فوق أي محوّل موجود (wa-sticker-formatter/sharp/ffmpeg):
 *  - تمرير WebP الجاهز دون إعادة تحويل (أسرع مسار).
 *  - كاش تحويل بمفتاح محتوى (sha256 + pack/author/خيارات) محدود بالبايت.
 *  - دمج الطلبات المتطابقة الجارية (inflight dedup): تحويل واحد لعشرة طالبين.
 *  - سقف تزامن + سقف طابور + مهلة لكل تحويل (AbortSignal للمحوّل).
 *  - سلم جودة تنازلي حتى حد حجم الإخراج، ورفض إدخال ضخم قبل لمسه.
 *  - تنزيل URL محدود الحجم والزمن بقراءة متدفقة (لا arrayBuffer مفتوح).
 * التنفيذ أصلي؛ الإلهام العام (conn.Sticker أسرع/أخف) من اتجاه Reze-Ai (MIT).
 */
import { BoundedLru, contentKey } from "../core/connPerf.js";

export class StickerError extends Error {
  constructor(code, message) { super(message || code); this.name = "StickerError"; this.code = code; }
}

export function isWebp(buffer) {
  return Buffer.isBuffer(buffer) && buffer.length > 12 &&
    buffer.toString("ascii", 0, 4) === "RIFF" && buffer.toString("ascii", 8, 12) === "WEBP";
}

/** تنزيل محدود: يوقف القراءة فور تجاوز الحد بدل تحميل ملف عملاق في RAM. */
export async function fetchWithLimit(url, {
  maxBytes = 8 * 1024 * 1024, timeoutMs = 15_000, fetchImpl = fetch,
} = {}) {
  const res = await fetchImpl(url, { signal: AbortSignal.timeout(timeoutMs) });
  if (!res.ok) throw new StickerError("download-failed", `HTTP ${res.status}`);
  const declared = Number(res.headers?.get?.("content-length") || 0);
  if (declared > maxBytes) throw new StickerError("too-large", `content-length ${declared} > ${maxBytes}`);
  if (!res.body?.getReader) { // بيئات اختبار بسيطة
    const buf = Buffer.from(await res.arrayBuffer());
    if (buf.length > maxBytes) throw new StickerError("too-large", `${buf.length} > ${maxBytes}`);
    return buf;
  }
  const reader = res.body.getReader();
  const chunks = []; let total = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.length;
    if (total > maxBytes) {
      try { await reader.cancel(); } catch { /* عزل */ }
      throw new StickerError("too-large", `>${maxBytes} bytes`);
    }
    chunks.push(Buffer.from(value));
  }
  return Buffer.concat(chunks, total);
}

export class StickerPipeline {
  /**
   * @param {object} o
   * @param {(input:Buffer,{quality:number,pack:string,author:string,signal:AbortSignal})=>Promise<Buffer>} o.convert
   * @param {number} [o.concurrency=2] @param {number} [o.maxQueue=20]
   * @param {number} [o.timeoutMs=30000] @param {number} [o.maxInputBytes=16MB]
   * @param {number} [o.maxOutputBytes=1MB] @param {number[]} [o.qualityLadder]
   */
  constructor({
    convert,
    concurrency = 2, maxQueue = 20, timeoutMs = 30_000,
    maxInputBytes = 16 * 1024 * 1024, maxOutputBytes = 1024 * 1024,
    qualityLadder = [80, 60, 45, 30],
    cache = new BoundedLru({ maxEntries: 128, maxBytes: 16 * 1024 * 1024, ttlMs: 10 * 60_000 }),
  } = {}) {
    if (typeof convert !== "function") throw new TypeError("convert function required");
    Object.assign(this, { convert, concurrency, maxQueue, timeoutMs, maxInputBytes, maxOutputBytes, qualityLadder, cache });
    this.running = 0;
    this.waiters = [];
    this.inflight = new Map(); // key -> Promise<Buffer>
    this.stats = { converted: 0, cacheHits: 0, deduped: 0, passthrough: 0, rejected: 0, timeouts: 0 };
  }

  async make(input, { pack = "", author = "", passthroughWebp = true } = {}) {
    if (!Buffer.isBuffer(input) || input.length === 0) throw new StickerError("empty-input");
    if (input.length > this.maxInputBytes) {
      this.stats.rejected++;
      throw new StickerError("input-too-large", `${input.length} > ${this.maxInputBytes}`);
    }
    if (passthroughWebp && isWebp(input) && input.length <= this.maxOutputBytes && !pack && !author) {
      this.stats.passthrough++;
      return input;
    }
    const key = contentKey(input, `${pack}\0${author}\0${this.maxOutputBytes}`);
    const hit = this.cache.get(key);
    if (hit) { this.stats.cacheHits++; return hit; }
    const pending = this.inflight.get(key);
    if (pending) { this.stats.deduped++; return pending; }

    const job = this.#run(input, { pack, author })
      .then((out) => { this.cache.set(key, out); return out; })
      .finally(() => { this.inflight.delete(key); });
    this.inflight.set(key, job);
    return job;
  }

  async #run(input, { pack, author }) {
    await this.#acquire();
    try {
      let last = null;
      for (const quality of this.qualityLadder) {
        const out = await this.#convertOnce(input, { quality, pack, author });
        if (!Buffer.isBuffer(out) || out.length === 0) throw new StickerError("convert-empty");
        last = out;
        if (out.length <= this.maxOutputBytes) { this.stats.converted++; return out; }
        // أكبر من الحد: انزل درجة جودة بدل إرسال ملصق سيرفضه واتساب/يبطئ الرفع
      }
      this.stats.rejected++;
      throw new StickerError("output-too-large", `${last?.length} > ${this.maxOutputBytes} after quality ladder`);
    } finally {
      this.#release();
    }
  }

  #convertOnce(input, opts) {
    const ctrl = new AbortController();
    let timer = null;
    const timeout = new Promise((_, reject) => {
      timer = setTimeout(() => {
        ctrl.abort();
        this.stats.timeouts++;
        reject(new StickerError("convert-timeout", `>${this.timeoutMs}ms`));
      }, this.timeoutMs);
      // No unref: a pending conversion must keep its timeout alive even
      // when nothing else holds the event loop (Node 22 test runner).
    });
    return Promise.race([
      Promise.resolve().then(() => this.convert(input, { ...opts, signal: ctrl.signal })),
      timeout,
    ]).finally(() => clearTimeout(timer));
  }

  #acquire() {
    if (this.running < this.concurrency) { this.running++; return Promise.resolve(); }
    if (this.waiters.length >= this.maxQueue) {
      this.stats.rejected++;
      return Promise.reject(new StickerError("busy", "sticker queue full"));
    }
    return new Promise((resolve) => this.waiters.push(resolve));
  }
  #release() {
    const next = this.waiters.shift();
    if (next) next(); // تسليم المقعد مباشرة: running ثابت
    else this.running--;
  }

  snapshot() {
    return { running: this.running, queued: this.waiters.length, inflight: this.inflight.size, ...this.stats, cache: this.cache.snapshot() };
  }
}

/**
 * محوّل جاهز فوق wa-sticker-formatter الموجود أصلاً في المشروع،
 * مع جودة من السلم بدل quality:10/100 الثابتة في core/utils.js.
 * الاستيراد كسول حتى لا تُحمَّل المكتبة عند إقلاع البوت.
 */
export function waStickerConverter() {
  let mod = null;
  return async (input, { quality, pack, author }) => {
    mod ??= await import("wa-sticker-formatter");
    const sticker = new mod.Sticker(input, { pack, author, type: "full", quality });
    return sticker.build();
  };
}
