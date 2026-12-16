/**
 * MUSASHI BOT · core/connPerf.js
 * طبقة اتصال/أداء أصلية (لا تعتمد على أي مكتبة خارجية):
 *  - تصنيف أسباب انقطاع Baileys + مشرف إعادة اتصال (تراجع أسي + jitter،
 *    منع ازدواج، قاطع دائرة، كشف التذبذب flap، صحة اتصال).
 *  - كاش LRU محدود بالعدد والبايت وTTL (بديل عن Map غير المحدودة).
 *  - سجل مؤقّتات بمفاتيح: إعادة التسجيل تستبدل القديم (لا تسريب ولا sock ميت).
 *  - حاكم بوتات فرعية: قبول/حصص/تهدئة/حصاد جلسات ميتة دون حذف جلسات.
 *  - لقطة ذاكرة للقياس قبل/بعد.
 *
 * ملاحظة إلهام: فكرة "تحديث طبقة meowsab لاستقرار الاتصال وخفة الموارد"
 * مستوحاة عموماً من اتجاه مشروع deveni0/Reze-Ai (MIT)؛ التنفيذ هنا أصلي
 * بالكامل ولا يحتوي أي كود أو أصول منقولة منه.
 */
import { createHash } from "node:crypto";

/* ================= تصنيف الانقطاع ================= */
// أكواد DisconnectReason في Baileys (قيم عددية ثابتة في البروتوكول).
export const DISCONNECT = Object.freeze({
  loggedOut: 401,
  forbidden: 403,
  connectionLost: 408,
  timedOut: 408,
  multideviceMismatch: 411,
  connectionClosed: 428,
  connectionReplaced: 440,
  badSession: 500,
  unavailableService: 503,
  restartRequired: 515,
});

const FATAL = new Map([
  [401, "logged-out"],          // خرج الجهاز: إعادة المحاولة عبث، يلزم ربط جديد
  [403, "forbidden"],           // حظر/منع: المحاولة المتكررة تفاقم الوضع
  [411, "multidevice-mismatch"],
  [440, "connection-replaced"], // جلسة أخرى أخذت مكاننا: لا نحاربها في حلقة
  [500, "bad-session"],         // جلسة فاسدة: عزل وإشعار، بلا حذف تلقائي للجلسة
]);

/**
 * @returns {{kind:'fatal'|'restart'|'transient', reason:string, code:number|null,
 *            deleteSession:false, retryable:boolean}}
 * deleteSession دائماً false: حذف الجلسة قرار بشري/إداري، لا أثر جانبي لانقطاع.
 */
export function classifyDisconnect(error) {
  const code =
    error?.output?.statusCode ??
    error?.statusCode ??
    error?.code ??
    null;
  const numeric = Number.isFinite(Number(code)) && code !== null ? Number(code) : null;
  const msg = String(error?.message || error || "").toLowerCase();

  if (numeric !== null && FATAL.has(numeric)) {
    return { kind: "fatal", reason: FATAL.get(numeric), code: numeric, deleteSession: false, retryable: false };
  }
  if (numeric === DISCONNECT.restartRequired) {
    return { kind: "restart", reason: "restart-required", code: numeric, deleteSession: false, retryable: true };
  }
  if (/logged out|not logged in|unauthorized/.test(msg)) {
    return { kind: "fatal", reason: "logged-out", code: numeric, deleteSession: false, retryable: false };
  }
  if (/connection replaced|conflict/.test(msg)) {
    return { kind: "fatal", reason: "connection-replaced", code: numeric, deleteSession: false, retryable: false };
  }
  // 408/428/503/غير معروف/انقطاع شبكة: عابر — تراجع أسي لا حلقة ساخنة.
  const reason =
    numeric === 503 ? "unavailable-service"
    : numeric === 408 ? "timed-out"
    : numeric === 428 ? "connection-closed"
    : "transient";
  return { kind: "transient", reason, code: numeric, deleteSession: false, retryable: true };
}

/* ================= كاش LRU محدود ================= */
export class BoundedLru {
  constructor({ maxEntries = 256, maxBytes = 8 * 1024 * 1024, ttlMs = 5 * 60_000, sizeOf = null, now = Date.now } = {}) {
    this.maxEntries = Math.max(1, maxEntries | 0);
    this.maxBytes = Math.max(1, maxBytes | 0);
    this.ttlMs = ttlMs > 0 ? ttlMs : Infinity;
    this.sizeOf = sizeOf || ((v) => (Buffer.isBuffer(v) ? v.length : 64));
    this.now = now;
    this.map = new Map(); // ترتيب الإدخال = الأقدم أولاً؛ get يعيد الإدراج في النهاية
    this.bytes = 0;
    this.stats = { hits: 0, misses: 0, evictions: 0, expirations: 0, rejected: 0 };
  }
  get(key) {
    const e = this.map.get(key);
    if (!e) { this.stats.misses++; return undefined; }
    if (this.now() - e.at > this.ttlMs) {
      this.#drop(key, e); this.stats.expirations++; this.stats.misses++;
      return undefined;
    }
    this.map.delete(key); this.map.set(key, e); // ترقية حداثة
    this.stats.hits++;
    return e.value;
  }
  has(key) { return this.get(key) !== undefined; }
  set(key, value) {
    const size = Math.max(0, this.sizeOf(value) | 0);
    if (size > this.maxBytes) { this.stats.rejected++; return false; } // عنصر واحد لا يبتلع الكاش
    const old = this.map.get(key);
    if (old) this.#drop(key, old);
    this.map.set(key, { value, size, at: this.now() });
    this.bytes += size;
    while (this.map.size > this.maxEntries || this.bytes > this.maxBytes) {
      const [k, e] = this.map.entries().next().value;
      this.#drop(k, e); this.stats.evictions++;
    }
    return true;
  }
  delete(key) { const e = this.map.get(key); if (e) this.#drop(key, e); return !!e; }
  clear() { this.map.clear(); this.bytes = 0; }
  prune() {
    const t = this.now(); let n = 0;
    for (const [k, e] of this.map) if (t - e.at > this.ttlMs) { this.#drop(k, e); n++; }
    this.stats.expirations += n;
    return n;
  }
  #drop(key, e) { this.map.delete(key); this.bytes -= e.size; }
  snapshot() {
    return { entries: this.map.size, bytes: this.bytes, maxEntries: this.maxEntries, maxBytes: this.maxBytes, ...this.stats };
  }
}

export function contentKey(buffer, salt = "") {
  return createHash("sha256").update(buffer).update(String(salt)).digest("hex");
}

/* ================= سجل مؤقّتات ================= */
/**
 * كل مؤقّت له مفتاح؛ إعادة التسجيل بنفس المفتاح تلغي القديم أولاً.
 * هذا يعالج نمطين شائعين: setInterval حضور يُنشأ مع كل start() فيتراكم،
 * وsweeper يلتقط sock قديماً في إغلاقه ولا يُستبدل بعد إعادة الاتصال.
 */
export class TimerRegistry {
  constructor() { this.timers = new Map(); }
  every(key, ms, fn) {
    this.clear(key);
    const t = setInterval(() => { try { fn(); } catch { /* عزل */ } }, ms);
    t.unref?.();
    this.timers.set(key, t);
    return t;
  }
  after(key, ms, fn) {
    this.clear(key);
    const t = setTimeout(() => { this.timers.delete(key); try { fn(); } catch { /* عزل */ } }, ms);
    t.unref?.();
    this.timers.set(key, t);
    return t;
  }
  clear(key) {
    const t = this.timers.get(key);
    if (t) { clearInterval(t); clearTimeout(t); this.timers.delete(key); }
    return !!t;
  }
  clearAll() { for (const k of [...this.timers.keys()]) this.clear(k); }
  get size() { return this.timers.size; }
  keys() { return [...this.timers.keys()]; }
}

/* ================= مشرف إعادة الاتصال ================= */
const defaultScheduler = {
  set: (fn, ms) => { const t = setTimeout(fn, ms); t.unref?.(); return t; },
  clear: (t) => clearTimeout(t),
};

export class ReconnectSupervisor {
  /**
   * @param {object} o
   * @param {(signal:AbortSignal)=>Promise<void>} o.connect  محاولة اتصال واحدة
   * @param {number} [o.baseMs=3000] @param {number} [o.capMs=120000]
   * @param {number} [o.factor=2] @param {number} [o.maxAttempts=12]
   *        بعد maxAttempts: قاطع دائرة ينتظر cooldownMs ثم دورة جديدة
   *        (حدّ للمحاولات دون موت دائم بعد انقطاع طويل).
   * @param {number} [o.cooldownMs=900000] @param {number} [o.stableMs=30000]
   *        لا تُصفَّر المحاولات إلا بعد بقاء الاتصال مفتوحاً stableMs
   *        (يمنع حلقة open→close السريعة من إخفاء التذبذب).
   */
  constructor({
    connect,
    baseMs = 3000, capMs = 120_000, factor = 2,
    maxAttempts = 12, cooldownMs = 15 * 60_000, stableMs = 30_000,
    jitter = true, random = Math.random, now = Date.now,
    scheduler = defaultScheduler,
    onState = null, onFatal = null,
  } = {}) {
    if (typeof connect !== "function") throw new TypeError("connect function required");
    Object.assign(this, { connect, baseMs, capMs, factor, maxAttempts, cooldownMs, stableMs, jitter, random, now, scheduler, onState, onFatal });
    this.state = "idle"; // idle|connecting|open|waiting|cooldown|fatal|stopped
    this.attempt = 0;
    this.cycles = 0;
    this.flaps = 0;
    this.timer = null;
    this.stableTimer = null;
    this.inFlight = null;      // وعد المحاولة الجارية (single-flight)
    this.generation = 0;       // يُبطل أي مؤقّت/محاولة من جيل سابق
    this.lastOpenAt = null;
    this.lastCloseAt = null;
    this.lastError = null;
    this.openSince = null;
    this.totalOpenMs = 0;
    this.createdAt = now();
  }

  delayFor(attempt) {
    const exp = Math.min(this.capMs, this.baseMs * this.factor ** Math.max(0, attempt - 1));
    // full jitter: [exp/2, exp] — يفرّق إعادة اتصال كل البوتات بعد عطل عام
    return this.jitter ? Math.round(exp / 2 + this.random() * (exp / 2)) : Math.round(exp);
  }

  #setState(s, extra = {}) {
    this.state = s;
    try { this.onState?.(this.health(), extra); } catch { /* عزل */ }
  }

  /** بدء/طلب اتصال. آمن للاستدعاء المتكرر: لا ازدواج أبداً. */
  requestConnect(reason = "manual") {
    if (this.state === "stopped" || this.state === "fatal") return false;
    if (this.inFlight || this.timer) return false; // محاولة/انتظار قائم
    void this.#attempt(reason);
    return true;
  }

  async #attempt(reason) {
    const gen = this.generation;
    this.#setState("connecting", { reason });
    const ctrl = new AbortController();
    this.ctrl = ctrl;
    this.inFlight = (async () => {
      try {
        await this.connect(ctrl.signal);
        // النجاح الحقيقي يُعلن عبر notifyOpen من حدث connection.update،
        // لا بمجرد عودة connect (قد تعود قبل فتح السوكت فعلياً).
      } catch (err) {
        if (gen === this.generation) this.notifyClose(err);
      } finally {
        if (gen === this.generation) this.inFlight = null;
      }
    })();
    await this.inFlight;
  }

  notifyOpen() {
    if (this.state === "stopped" || this.state === "fatal") return;
    this.#cancelTimer();
    this.openSince = this.now();
    this.lastOpenAt = this.openSince;
    this.#setState("open");
    // تصفير المحاولات فقط بعد استقرار حقيقي
    if (this.stableTimer) this.scheduler.clear(this.stableTimer);
    const gen = this.generation;
    this.stableTimer = this.scheduler.set(() => {
      if (gen !== this.generation || this.state !== "open") return;
      this.attempt = 0; this.flaps = 0;
    }, this.stableMs);
  }

  /** يُستدعى من connection.update عند close (أو فشل connect). */
  notifyClose(error) {
    if (this.state === "stopped" || this.state === "fatal") return { action: "ignored" };
    if (this.openSince !== null) {
      const lived = this.now() - this.openSince;
      this.totalOpenMs += lived;
      if (lived < this.stableMs) this.flaps++; // فتح ثم سقوط سريع = تذبذب
      this.openSince = null;
    }
    if (this.stableTimer) { this.scheduler.clear(this.stableTimer); this.stableTimer = null; }
    this.lastCloseAt = this.now();
    this.lastError = error ? String(error?.message || error) : null;

    const cls = classifyDisconnect(error);
    if (cls.kind === "fatal") {
      this.#cancelTimer();
      this.#setState("fatal", { classification: cls });
      try { this.onFatal?.(cls, error); } catch { /* عزل */ }
      return { action: "fatal", classification: cls };
    }
    if (this.timer) return { action: "already-scheduled" }; // حدث close مكرر

    // restartRequired: إعادة سريعة متوقعة (بعد الربط) ولا تُحتسب محاولة فشل
    if (cls.kind === "restart") {
      this.#schedule(1000, "restart-required");
      return { action: "scheduled", delayMs: 1000, classification: cls };
    }

    this.attempt++;
    if (this.attempt > this.maxAttempts) {
      this.cycles++;
      this.attempt = 0;
      this.#setState("cooldown", { classification: cls });
      this.#schedule(this.cooldownMs, "circuit-cooldown");
      return { action: "cooldown", delayMs: this.cooldownMs, classification: cls };
    }
    const delay = this.delayFor(this.attempt);
    this.#schedule(delay, cls.reason);
    return { action: "scheduled", delayMs: delay, attempt: this.attempt, classification: cls };
  }

  #schedule(ms, reason) {
    this.#cancelTimer();
    if (this.state !== "cooldown") this.#setState("waiting", { reason, delayMs: ms });
    const gen = this.generation;
    this.timer = this.scheduler.set(() => {
      this.timer = null;
      if (gen !== this.generation || this.state === "stopped" || this.state === "fatal") return;
      void this.#attempt(reason);
    }, ms);
  }
  #cancelTimer() { if (this.timer) { this.scheduler.clear(this.timer); this.timer = null; } }

  /** إيقاف نهائي نظيف: يلغي المؤقّتات ويُبطل المحاولات الجارية. */
  stop() {
    this.generation++;
    this.#cancelTimer();
    if (this.stableTimer) { this.scheduler.clear(this.stableTimer); this.stableTimer = null; }
    try { this.ctrl?.abort(); } catch { /* عزل */ }
    this.inFlight = null;
    this.#setState("stopped");
  }

  /** بعد إصلاح سبب fatal (إعادة ربط يدوياً) فقط. */
  reset() {
    this.generation++;
    this.#cancelTimer();
    this.attempt = 0; this.flaps = 0; this.cycles = 0; this.lastError = null;
    this.#setState("idle");
  }

  health() {
    const t = this.now();
    const openMs = this.totalOpenMs + (this.openSince !== null ? t - this.openSince : 0);
    const age = Math.max(1, t - this.createdAt);
    return {
      state: this.state,
      attempt: this.attempt,
      maxAttempts: this.maxAttempts,
      cycles: this.cycles,
      flaps: this.flaps,
      connected: this.state === "open",
      openForMs: this.openSince !== null ? t - this.openSince : 0,
      uptimeRatio: Math.min(1, openMs / age),
      lastOpenAt: this.lastOpenAt,
      lastCloseAt: this.lastCloseAt,
      lastError: this.lastError,
      nextDelayMs: this.state === "waiting" || this.state === "cooldown" ? undefined : null,
    };
  }
}

/* ================= حاكم البوتات الفرعية ================= */
/**
 * قواعد قبول واستمرار موثقة وقابلة للاختبار، منفصلة عن meowsab:
 *  - سقف عالمي + سقف لكل مالك + منع ازدواج الرقم.
 *  - تهدئة إعادة تنصيب لكل رقم/مالك، وسقف اقترانات متزامنة ومعدل بدء.
 *  - بوابة ضغط ذاكرة اختيارية (RSS) ترفض الجديد ولا تقتل القائم.
 *  - حصاد: اقتران عالق/انقطاع طويل/حالة قاتلة → توصية stop/quarantine
 *    فقط؛ لا حذف جلسة تلقائياً أبداً.
 *  - عزل أخطاء لكل بوت بقاطع دائرة مستقل.
 */
export class SubBotGovernor {
  constructor({
    maxTotal = 20, maxPerOwner = 1, maxPairingConcurrent = 3,
    pairCooldownMs = 60_000, maxStartsPerMinute = 6,
    pairingTimeoutMs = 120_000, disconnectedGraceMs = 30 * 60_000,
    rssLimitBytes = 0, errorThreshold = 5, errorCooldownMs = 5 * 60_000,
    now = Date.now, rssBytes = () => process.memoryUsage().rss,
  } = {}) {
    Object.assign(this, { maxTotal, maxPerOwner, maxPairingConcurrent, pairCooldownMs, maxStartsPerMinute, pairingTimeoutMs, disconnectedGraceMs, rssLimitBytes, errorThreshold, errorCooldownMs, now, rssBytes });
    this.bots = new Map();       // id -> {id, phone, ownerId, state, since, lastSeenAt, errors, circuitUntil}
    this.lastPairAt = new Map(); // phone/owner -> ts
    this.starts = [];            // طوابع بدء ضمن الدقيقة
  }

  admit({ phone, ownerId = phone, blacklist = null } = {}) {
    const digits = String(phone || "").replace(/\D/g, "");
    if (!/^\d{8,15}$/.test(digits)) return { ok: false, code: "invalid-phone" };
    if (blacklist?.has?.(digits) || blacklist?.includes?.(digits)) return { ok: false, code: "blacklisted" };
    const list = [...this.bots.values()];
    if (list.some((b) => b.phone === digits && b.state !== "dead")) return { ok: false, code: "duplicate-phone" };
    if (list.filter((b) => b.state !== "dead").length >= this.maxTotal) return { ok: false, code: "global-limit", limit: this.maxTotal };
    if (list.filter((b) => b.ownerId === ownerId && b.state !== "dead").length >= this.maxPerOwner) return { ok: false, code: "owner-limit", limit: this.maxPerOwner };
    if (list.filter((b) => b.state === "pairing").length >= this.maxPairingConcurrent) return { ok: false, code: "pairing-busy" };
    const t = this.now();
    const last = Math.max(this.lastPairAt.get(digits) ?? -Infinity, this.lastPairAt.get(`owner:${ownerId}`) ?? -Infinity);
    if (t - last < this.pairCooldownMs) return { ok: false, code: "cooldown", retryAfterMs: this.pairCooldownMs - (t - last) };
    this.starts = this.starts.filter((s) => t - s < 60_000);
    if (this.starts.length >= this.maxStartsPerMinute) return { ok: false, code: "start-rate" };
    if (this.rssLimitBytes > 0 && this.rssBytes() > this.rssLimitBytes) return { ok: false, code: "memory-pressure" };
    return { ok: true, phone: digits };
  }

  register(id, { phone, ownerId = phone, state = "pairing" } = {}) {
    const t = this.now();
    const digits = String(phone || "").replace(/\D/g, "");
    this.bots.set(id, { id, phone: digits, ownerId, state, since: t, lastSeenAt: t, errors: 0, circuitUntil: 0 });
    this.lastPairAt.set(digits, t);
    this.lastPairAt.set(`owner:${ownerId}`, t);
    this.starts.push(t);
    return this.bots.get(id);
  }
  setState(id, state) { const b = this.bots.get(id); if (b) { b.state = state; b.lastSeenAt = this.now(); if (state === "open") b.errors = 0; } return b; }
  touch(id) { const b = this.bots.get(id); if (b) b.lastSeenAt = this.now(); }
  unregister(id) { return this.bots.delete(id); }

  /** توصيات حصاد فقط — المنفّذ يوقف/يعزل، ولا يحذف جلسة دون قرار إداري. */
  reapCandidates() {
    const t = this.now(); const out = [];
    for (const b of this.bots.values()) {
      if (b.state === "pairing" && t - b.since > this.pairingTimeoutMs) out.push({ id: b.id, action: "stop", reason: "pairing-timeout", deleteSession: false });
      else if (b.state === "fatal") out.push({ id: b.id, action: "quarantine", reason: "fatal-disconnect", deleteSession: false });
      else if (b.state === "disconnected" && t - b.lastSeenAt > this.disconnectedGraceMs) out.push({ id: b.id, action: "stop", reason: "disconnected-too-long", deleteSession: false });
    }
    return out;
  }

  /** تنفيذ معزول: خطأ بوت لا يُسقط غيره؛ تكراره يفتح قاطعاً مؤقتاً له وحده. */
  async runIsolated(id, fn) {
    const b = this.bots.get(id);
    if (b && this.now() < b.circuitUntil) return { ok: false, code: "circuit-open", retryAfterMs: b.circuitUntil - this.now() };
    try {
      const value = await fn();
      if (b) b.errors = 0;
      return { ok: true, value };
    } catch (error) {
      if (b) {
        b.errors++;
        if (b.errors >= this.errorThreshold) { b.circuitUntil = this.now() + this.errorCooldownMs; b.errors = 0; }
      }
      return { ok: false, code: "error", error };
    }
  }

  snapshot() {
    const byState = {};
    for (const b of this.bots.values()) byState[b.state] = (byState[b.state] || 0) + 1;
    return { total: this.bots.size, maxTotal: this.maxTotal, byState, startsLastMinute: this.starts.filter((s) => this.now() - s < 60_000).length };
  }
}

/* ================= ذاكرة ================= */
export function memorySnapshot() {
  const m = process.memoryUsage();
  const mb = (n) => Math.round((n / 1024 / 1024) * 10) / 10;
  return { rssMB: mb(m.rss), heapUsedMB: mb(m.heapUsed), heapTotalMB: mb(m.heapTotal), externalMB: mb(m.external), arrayBuffersMB: mb(m.arrayBuffers || 0) };
}
