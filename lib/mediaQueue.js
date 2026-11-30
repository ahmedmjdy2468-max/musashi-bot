/**
 * 🎞️ MUSASHI BOT · lib/mediaQueue.js
 * V6.11 — طابور الوسائط الموحّد:
 * تسلسل صارم لكل محادثة (سلسلة وعد FIFO لكل مفتاح — لا تداخل وسائط في نفس الغرفة)
 * مع سقف تزامن عالمي لعزل الحِمل، وعزل أخطاء كل عملية عن البقية.
 * يُعرَّض عالمياً كـ global.__mstMediaQueue لكل الشيفرة الجديدة (نمط __mstNotify).
 */
export const MEDIA_QUEUE_CONCURRENCY = 2;
export const MEDIA_QUEUE_TIMEOUT_MS = 2 * 60 * 1000;

export function createMediaQueue({ concurrency = MEDIA_QUEUE_CONCURRENCY, timeoutMs = MEDIA_QUEUE_TIMEOUT_MS } = {}) {
  const max = Math.max(1, Math.floor(Number(concurrency) || 1));
  const timeout = Math.max(1000, Number(timeoutMs) || MEDIA_QUEUE_TIMEOUT_MS);
  let running = 0;
  let queued = 0;
  const slots = [];
  const chains = new Map();

  const pump = () => {
    while (running < max && slots.length) {
      running += 1;
      const wake = slots.shift();
      wake();
    }
  };

  const acquireSlot = () => {
    if (running < max) {
      running += 1;
      return Promise.resolve();
    }
    return new Promise((wake) => slots.push(wake));
  };

  return {
    enqueue(key, fn) {
      const jobKey = String(key || "default");
      queued += 1;
      let settle;
      const settled = new Promise((resolve) => {
        settle = resolve;
      });
      const prev = chains.get(jobKey) || Promise.resolve();
      const chained = prev.then(async () => {
        await acquireSlot();
        queued -= 1;
        try {
          const value = await Promise.resolve().then(fn);
          settle({ ok: true, value });
        } catch (error) {
          settle({ ok: false, error });
        } finally {
          running -= 1;
          pump();
        }
      });
      chains.set(jobKey, chained);
      chained.catch(() => {});
      return settled.then((outcome) => {
        if (outcome.ok) return outcome.value;
        throw outcome.error;
      });
    },
    stats() {
      return { running, queued, max, timeoutMs: timeout };
    },
  };
}

export const globalMediaQueue = createMediaQueue();

export function enqueueMedia(key, fn) {
  return globalMediaQueue.enqueue(key, fn);
}

export function mediaQueueStats() {
  return globalMediaQueue.stats();
}

export async function runWithMediaTimeout(fn, timeoutMs = MEDIA_QUEUE_TIMEOUT_MS) {
  let timer = null;
  try {
    return await Promise.race([
      Promise.resolve(fn()),
      new Promise((_, reject) => {
        timer = setTimeout(() => reject(new Error("⏱️ انتهت مهلة معالجة الوسائط")), timeoutMs);
      }),
    ]);
  } finally {
    if (timer) clearTimeout(timer);
  }
}

if (!global.__mstMediaQueue) {
  global.__mstMediaQueue = globalMediaQueue;
}

export function installMediaQueue() {
  if (!global.__mstMediaQueue) global.__mstMediaQueue = globalMediaQueue;
  return global.__mstMediaQueue;
}

const mediaQueue = {
  MEDIA_QUEUE_CONCURRENCY,
  MEDIA_QUEUE_TIMEOUT_MS,
  createMediaQueue,
  globalMediaQueue,
  enqueueMedia,
  mediaQueueStats,
  runWithMediaTimeout,
  installMediaQueue,
};

export default mediaQueue;
