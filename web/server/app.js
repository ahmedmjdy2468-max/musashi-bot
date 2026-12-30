import express from "express";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import crypto from "node:crypto";
import {
  sha256, hmac, randomToken, safeEqual, signValue, unsignValue, parseCookies, setCookie, clearCookie,
  createLimiter, createLockout, verifyPassword, hashPassword,
} from "./security.js";
import { createHub } from "./hub.js";
import { normPhone, maskPhone, cleanText, hasLink, hasBadWord, normalizeArabic, validAvatar } from "./util.js";
import { BAD_WORDS } from "./badwords.js";
import { aiStatus, aiChat, saveAiSettings, AiError, ASSISTANT_NAME } from "./ai.js";
import { classifyError, sendClassifiedError, withTimeout, safeState, healthHandler, requestTimeoutMiddleware, logSafe } from "./resilience.js";
import { canonicalAudioMime, validateAudioUpload, uniqueTrackOrders, nextTrackOrder, streamAudioFile } from "../../lib/musicCore.js";
import { injectBuildVersion, NO_STORE_HEADERS } from "../../lib/buildVersion.js";
import { validateStory } from "./story.js";

const DAY = 86_400_000;
const OWNER_TTL = 30 * DAY;
const DEV_TTL = 12 * 3_600_000;
const CODE_TTL = 5 * 60_000;
const COMPLAINT_TYPES = { bug: "مشكلة تقنية", suggestion: "اقتراح", account: "حساب / تنصيب", other: "أخرى" };
const COMPLAINT_STATUS = ["new", "review", "resolved"];
const ACTIVE_STATES = new Set(["connected", "stopped"]);

export function createApp({ cfg, store, adapter }) {
  const db = store.data;
  const hub = createHub();
  const limiter = createLimiter();
  const loginLock = createLockout(5, 15 * 60_000);
  const devLock = createLockout(5, 15 * 60_000);
  const codes = new Map();       // phone -> { hash, exp }
  const watches = new Map();     // token -> { phone, exp, last: [event, data] | null }
  const chatLast = new Map();    // uid -> ts آخر رسالة

  const extraBad = cfg.extraBadWordsFile && fs.existsSync(cfg.extraBadWordsFile)
    ? fs.readFileSync(cfg.extraBadWordsFile, "utf8").split(/\r?\n/).map((s) => s.trim()).filter(Boolean) : [];
  const badWords = [...BAD_WORDS, ...extraBad].map((w) => normalizeArabic(w).trim());

  // ───────── أدوات مساعدة ─────────
  const now = () => Date.now();
  const botId = (phone) => sha256("bot:" + phone + cfg.sessionSecret).slice(0, 12);
  const botByPhone = (phone) => db.bots[phone];
  const botById = (id) => Object.values(db.bots).find((b) => b.id === id);
  const stateOf = (phone, fallback = "none") => safeState(adapter, phone, fallback);
  const isActive = (phone) => ACTIVE_STATES.has(stateOf(phone));

  function logEvent(type, phone, detail = "") {
    // التسجيل لا يكسر الطلب أبدًا (قاعدة/قرص) — كان استثناء هنا يحوّل
    // فشل إرسال الكود نفسه إلى 500 غامض.
    try {
      if (!Array.isArray(db.events)) db.events = [];
      db.events.push({ id: store.nextId(), ts: now(), type, phone: phone ? maskPhone(phone) : "", detail: String(detail || "").slice(0, 200) });
      if (db.events.length > 1000) db.events.splice(0, db.events.length - 1000);
      store.save();
      hub.publish("dev", "event", db.events[db.events.length - 1]);
    } catch (e) { logSafe("logEvent", e); }
  }

  // سجل تدقيق: من/ماذا/متى/النتيجة — لكل عملية إدارية في لوحة المطور
  function audit(action, target = "", result = "ok", detail = "") {
    try {
      if (!Array.isArray(db.audit)) db.audit = [];
      db.audit.push({ id: store.nextId(), ts: now(), action, target, result, detail });
      if (db.audit.length > 2000) db.audit.splice(0, db.audit.length - 2000);
      store.save();
      hub.publish("dev", "audit", db.audit[db.audit.length - 1]);
    } catch (e) { logSafe("audit", e); }
  }
  // حفظ فوري آمن للعمليات التي يراها المستخدم فورًا (موسيقى/جلسة):
  // التأجيل 250ms كان يفقد التفعيل إن سقطت العملية/أُعيد تشغيلها فورًا.
  const persistNow = () => { try { store.flush(); return true; } catch (e) { logSafe("store.flush", e); return false; } };
  const devPasswordHash = () => db.settings.devPasswordHash || cfg.devPasswordHash || "";

  const sessionKey = (sid) => sha256(sid);
  function createSession(req, res, role, phone) {
    const sid = randomToken(32);
    const ttl = role === "dev" ? DEV_TTL : OWNER_TTL;
    db.sessions[sessionKey(sid)] = { role, phone: phone || null, exp: now() + ttl, createdAt: now() };
    store.save();
    setCookie(req, res, cfg, role === "dev" ? "md" : "ms", signValue(cfg.sessionSecret, sid), Math.floor(ttl / 1000));
  }
  function readSession(req, role) {
    const raw = parseCookies(req.headers.cookie)[role === "dev" ? "md" : "ms"];
    const sid = unsignValue(cfg.sessionSecret, raw);
    if (!sid) return null;
    const s = db.sessions[sessionKey(sid)];
    if (!s || s.role !== role || s.exp < now()) return null;
    // تمديد منزلق
    const ttl = role === "dev" ? DEV_TTL : OWNER_TTL;
    if (s.exp - now() < ttl / 2) { s.exp = now() + ttl; store.save(); }
    return { sid, ...s };
  }
  const destroySession = (sid) => { delete db.sessions[sessionKey(sid)]; store.save(); };
  function revokeOwnerSessions(phone) {
    let n = 0;
    for (const [k, s] of Object.entries(db.sessions)) if (s.role === "owner" && s.phone === phone) { delete db.sessions[k]; n++; }
    store.save();
    return n;
  }
  function forceLogout(phone, reason) {
    const n = revokeOwnerSessions(phone);
    hub.publish(`owner:${phone}`, "forced-logout", { reason });
    hub.close(`owner:${phone}`);
    logEvent("forced_logout", phone, `${reason} (جلسات ملغاة: ${n})`);
  }

  // ───────── أحداث البوت (pair / ready / close / badSession) ─────────
  const watchersOf = (phone) => [...watches.entries()].filter(([, w]) => w.phone === phone);
  function toWatchers(phone, event, data) {
    for (const [t, w] of watchersOf(phone)) { w.last = [event, data]; hub.publish(`watch:${t}`, event, data); }
  }
  adapter.on("pair", ({ phone, code }) => {
    if (!botByPhone(phone)) return;
    logEvent("pair_code_shown", phone);
    toWatchers(phone, "pair", { code: code || cfg.pairCode });
  });
  adapter.on("ready", ({ phone }) => {
    const b = botByPhone(phone);
    if (!b) return;
    b.status = "connected"; b.connectedAt = now(); b.updatedAt = now();
    store.save();
    logEvent("bot_ready", phone);
    toWatchers(phone, "ready", { message: "✅ تم ربط بوتك بنجاح" });
    hub.publish(`owner:${phone}`, "status", { status: "connected" });
  });
  async function onDisconnect(phone, kind) {
    const b = botByPhone(phone);
    if (!b) return;
    b.status = "disconnected"; b.updatedAt = now();
    store.save();
    if (kind === "badSession") {
      try { await adapter.cleanSession(phone); } catch (e) { logEvent("clean_session_failed", phone, e.message); }
      // خروج إجباري فقط حين تُمسَح جلسة واتساب فعلاً — الانفصال المؤقت (close)
      // لا يُخرج المالك من لوحته ولا يمحو جلسته.
      forceLogout(phone, kind);
    }
    toWatchers(phone, "close", { kind });
  }
  adapter.on("close", ({ phone }) => onDisconnect(phone, "close"));
  adapter.on("badSession", ({ phone }) => onDisconnect(phone, "badSession"));

  // ───────── التطبيق ─────────
  const app = express();
  app.disable("x-powered-by");
  app.set("trust proxy", cfg.trustProxy);

  app.use((req, res, next) => {
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.setHeader("X-Frame-Options", "DENY");
    res.setHeader("Referrer-Policy", "no-referrer");
    res.setHeader("Permissions-Policy", "camera=(), microphone=(), geolocation=()");
    res.setHeader("Content-Security-Policy",
      "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; " +
      "font-src https://fonts.gstatic.com; img-src 'self' data: blob: https:; media-src 'self'; connect-src 'self'; " +
      "frame-ancestors 'none'; base-uri 'none'; form-action 'self'");
    if (req.secure) res.setHeader("Strict-Transport-Security", "max-age=31536000; includeSubDomains");
    next();
  });

  app.use("/api/dev/music", express.json({ limit: "16mb" }));
  app.use("/api/owner/story", express.json({ limit: "28mb" })); // فيديو 20MB بصيغة base64
  app.use("/api/chat/join", express.json({ limit: "160kb" })); // قبل /api حتى لا يرفض حد 20kb صورة الشات
  app.use("/api", express.json({ limit: "20kb" }));
  app.use("/api", requestTimeoutMiddleware(30_000));

  // حماية CSRF: طلبات التعديل يجب أن تأتي من نفس الأصل.
  app.use("/api", (req, res, next) => {
    if (["GET", "HEAD", "OPTIONS"].includes(req.method)) return next();
    const origin = req.headers.origin;
    if (origin) {
      let ok = false;
      try { ok = new URL(origin).host === req.headers.host || cfg.allowedOrigins.includes(origin); } catch { /* مرفوض */ }
      if (!ok) return res.status(403).json({ error: "ORIGIN", message: "طلب مرفوض (أصل غير مسموح)." });
    } else if (req.headers["sec-fetch-site"] === "cross-site") {
      return res.status(403).json({ error: "ORIGIN", message: "طلب مرفوض." });
    }
    next();
  });

  const limit = (name, n, windowMs, keyFn = (req) => req.ip) => (req, res, next) => {
    const r = limiter.hit(`${name}:${keyFn(req)}`, n, windowMs);
    if (r.ok) return next();
    res.setHeader("Retry-After", r.retryAfter);
    res.status(429).json({ error: "RATE_LIMIT", message: "طلبات كثيرة، حاول لاحقاً.", retryAfter: r.retryAfter });
  };
  const bad = (res, status, error, message, extra = {}) => res.status(status).json({ error, message, ...extra });

  const requireOwner = (req, res, next) => {
    const s = readSession(req, "owner");
    if (!s) return bad(res, 401, "UNAUTH", "سجّل الدخول أولاً.");
    if (!botByPhone(s.phone)) {
      // البوت حُذف فعلاً من السجل — هنا فقط نمحو جلسة المالك.
      // الانفصال المؤقت أو الإيقاف المؤقت لا يُخرجان المالك من لوحته.
      destroySession(s.sid);
      clearCookie(req, res, cfg, "ms");
      return bad(res, 401, "DISCONNECTED", "البوت منفصل ⚠️ — أعد التنصيب", { disconnected: true });
    }
    req.owner = { phone: s.phone, sid: s.sid };
    next();
  };
  const requireDev = (req, res, next) => {
    const s = readSession(req, "dev");
    if (!s) return bad(res, 401, "UNAUTH", "دخول المطور مطلوب.");
    req.dev = { sid: s.sid };
    next();
  };

  // ───────── المساعد موساشي ─────────
  const requireOwnerOrDev = (req, res, next) => {
    if (readSession(req, "dev")) { req.dev = {}; return next(); }
    return requireOwner(req, res, next);
  };
  // كل فشل يصل للمستخدم بسببه الحقيقي المصنّف؛ غير المصنّف يُسجَّل داخلياً
  // ويُعرض كعطل خادم محدد الخطوة التالية، لا كرسالة مبهمة.
  const aiFail = (res, e) => {
    if (e instanceof AiError) return bad(res, e.status, e.code, e.message);
    logSafe("ai", e);
    return bad(res, 502, "AI_INTERNAL", "تعطّل المساعد موساشي داخل خادم البوت قبل إرسال الطلب — أعد تشغيل البوت، فإن تكرر فافحص سجل الخادم وقت المحاولة.");
  };
  app.get("/api/ai/status", requireOwnerOrDev, (req, res) => res.json(aiStatus(store)));
  app.post("/api/ai/chat", requireOwnerOrDev, limit("ai-chat", 20, 60_000, (r) => r.owner?.phone || r.ip), async (req, res) => {
    try {
      const out = await aiChat(store, req.body?.messages);
      audit("ai_chat", ASSISTANT_NAME, "ok", "");
      res.json({ ok: true, name: ASSISTANT_NAME, reply: out.reply });
    } catch (e) {
      // لا رد محلي يخفي السبب: عدم التهيئة أو رفض المفتاح يظهران كما هما.
      audit("ai_chat", ASSISTANT_NAME, "fail", e?.code || ""); aiFail(res, e);
    }
  });
  app.post("/api/ai/test", requireDev, limit("ai-test", 10, 60_000), async (req, res) => {
    try {
      const out = await aiChat(store, [{ role: "user", content: "قل: جاهز" }], { timeoutMs: 20_000 });
      audit("ai_test", ASSISTANT_NAME, "ok", "");
      res.json({ ok: true, name: ASSISTANT_NAME, reply: out.reply.slice(0, 200) });
    } catch (e) { audit("ai_test", ASSISTANT_NAME, "fail", e?.code || ""); aiFail(res, e); }
  });
  app.patch("/api/dev/ai-settings", requireDev, (req, res) => {
    try {
      saveAiSettings(store, req.body || {});
      audit("ai_settings", ASSISTANT_NAME, "ok", "");
      res.json({ ok: true, ...aiStatus(store) });
    } catch (e) { aiFail(res, e); }
  });

  // ───────── عام ─────────
  // health خفيف دائم الرد (لا قاعدة/محوّل/ذكاء) — لفحص Cloudflare والاستضافة
  app.get("/api/health", healthHandler);
  app.get("/health", healthHandler);

  app.get("/api/stats", (req, res) => {
    try {
      const bots = Object.values(db.bots && typeof db.bots === "object" ? db.bots : {}).filter((b) => b && typeof b === "object" && b.phone);
      // حالة كل بوت بلا رمي: محوّل مكسور يرجع لحالة السجل بدل 500 يخفي الإحصاءات
      const st = (b) => stateOf(b.phone, b.status || "none");
      res.json({
        total: cfg.maxBots,
        available: Math.max(0, cfg.maxBots - bots.length),
        active: bots.filter((b) => ACTIVE_STATES.has(st(b))).length,
        disconnected: bots.filter((b) => ["disconnected", "none"].includes(st(b)) && b.status !== "pairing").length,
        groups: (() => { try { return Object.keys(globalThis.db?.groups || {}).length; } catch { return null; } })(),
        server: "online",
        serverTime: new Date().toISOString(),
      });
    } catch (e) { sendClassifiedError(res, e, "stats"); }
  });

  // الأكثر تفاعلاً: أسماء وأرقام مقنّعة افتراضيًا؛ الاسم يظهر فقط إن فعّل المالك publicName
  app.get("/api/leaderboard", (req, res) => {
    try {
      const rows = (adapter.leaderboard ? adapter.leaderboard() : []) || [];
      res.json({ items: rows.map((r, i) => ({
        rank: i + 1,
        name: db.bots?.[r.phone]?.publicName && r.name ? String(r.name).slice(0, 40) : "بوت موساشي",
        phone: maskPhone(r.phone),
        messages: Number(r.messages || 0),
        connected: Boolean(r.connected),
      })) });
    } catch (e) { sendClassifiedError(res, e, "leaderboard"); }
  });

  app.get("/api/announcements", (req, res) =>
    res.json({ items: db.announcements.slice(-20).reverse() }));
  app.get("/api/channel", (req, res) =>
    res.json({ url: cfg.channelUrl || null, announcements: db.announcements.slice(-10).reverse() }));

  app.get("/api/commands", (req, res) => {
    let cats = [];
    try { cats = adapter.commands() || []; } catch (e) { logSafe("commands", e); }
    res.json({ total: cats.reduce((n, c) => n + c.commands.length, 0),
      categories: cats.map((c) => ({ id: c.id, icon: c.icon, title: c.title, count: c.commands.length })) });
  });
  app.get("/api/commands/:id", (req, res) => {
    const c = (adapter.commands() || []).find((x) => x.id === req.params.id);
    if (!c) return bad(res, 404, "NOT_FOUND", "التصنيف غير موجود.");
    res.json({ id: c.id, icon: c.icon, title: c.title, count: c.commands.length, commands: c.commands });
  });

  // ───────── التنصيب ─────────
  app.post("/api/install", limit("install", 5, 3_600_000), async (req, res) => {
    const phone = normPhone(req.body?.phone);
    if (!phone) return bad(res, 400, "PHONE", "أدخل رقمًا صحيحًا بكود الدولة — مع أو بدون + (مثال: +966501234567 أو 966501234567). الأرقام العربية مقبولة.");
    const rule = db.settings.userRules?.[maskPhone(phone)];
    if (rule?.blocked) {
      logEvent("install_blocked", phone, "محظور من لوحة المطور");
      return bad(res, 403, "BLOCKED", "هذا الرقم محظور من التنصيب بواسطة المطور.");
    }
    const existing = botByPhone(phone);
    if (existing && isActive(phone)) {
      return bad(res, 409, "ACTIVE", "البوت مفعّل ✅", { active: true });
    }
    if (!existing && Object.keys(db.bots).length >= cfg.maxBots) {
      return bad(res, 409, "FULL", "لا توجد أماكن متاحة حالياً.");
    }
    try {
      if (existing) await withTimeout(() => adapter.cleanSession(phone), 10_000, "cleanSession"); // الجلسة التالفة فقط، بيانات UltraDB تبقى
      const rec = existing || (db.bots[phone] = { id: botId(phone), phone, createdAt: now() });
      rec.status = "pairing"; rec.updatedAt = now();
      store.save();
      const token = randomToken(16);
      watches.set(token, { phone, exp: now() + 15 * 60_000, last: null });
      logEvent(existing ? "reinstall_requested" : "install_requested", phone);
      await withTimeout(() => adapter.requestPair(phone, cfg.pairCode), 30_000, "requestPair");
      res.json({ ok: true, watch: token, reinstall: Boolean(existing) });
    } catch (e) {
      logEvent("install_failed", phone, classifyError(e, "install").error);
      sendClassifiedError(res, e, "install");
    }
  });

  app.get("/api/install/events", (req, res) => {
    const t = String(req.query.t || "");
    const w = watches.get(t);
    if (!w || w.exp < now()) return bad(res, 404, "WATCH", "انتهت صلاحية المتابعة. ابدأ التنصيب من جديد.");
    hub.subscribe(req, res, `watch:${t}`, w.last ? [w.last] : []);
  });

  // ───────── دخول المالك ─────────
  app.post("/api/auth/request", limit("auth-ip", 10, 10 * 60_000), async (req, res) => {
    const phone = normPhone(req.body?.phone);
    if (!phone) return bad(res, 400, "PHONE", "أدخل رقمك بكود الدولة — مع أو بدون + (مثال: 966501234567).");
    const r = limiter.hit(`auth-phone:${phone}`, 3, 10 * 60_000);
    if (!r.ok) return bad(res, 429, "RATE_LIMIT", "طلبت أكواداً كثيرة، انتظر قليلاً.", { retryAfter: r.retryAfter });
    const lock = loginLock.check(phone);
    if (lock.locked) return bad(res, 423, "LOCKED", "الحساب مقفل مؤقتاً بسبب محاولات خاطئة.", { retryAfter: lock.retryAfter });
    // رد موحّد سواء كان الرقم مسجلاً أم لا (منع تعداد الأرقام)
    const generic = { ok: true, message: "إن كان الرقم مسجلاً فقد أُرسل إليه رمز تحقق على واتساب." };
    if (!botByPhone(phone)) return res.json(generic);
    const code = String(crypto.randomInt(0, 1_000_000)).padStart(6, "0");
    codes.set(phone, { hash: hmac(cfg.sessionSecret, `${phone}:${code}`), exp: now() + CODE_TTL });
    try {
      await withTimeout(() => adapter.sendMain(phone, `🔐 رمز دخول MUSASHI: ${code}\nصالح 5 دقائق ويُستخدم مرة واحدة.\nإن لم تطلبه فتجاهل الرسالة.`), 12_000, "sendMain");
      logEvent("login_code_issued", phone);
    } catch (e) {
      codes.delete(phone);
      logEvent("login_code_failed", phone, classifyError(e, "auth").error);
      // سبب حقيقي لصاحب الرقم المسجل بدل نجاح وهمي/رسالة غامضة:
      // (الرقم غير المسجل يبقى رده العام أعلاه منعًا للتعداد، والمعدل محدود)
      return sendClassifiedError(res, e, "auth");
    }
    res.json(generic);
  });

  app.post("/api/auth/verify", limit("verify-ip", 30, 10 * 60_000), (req, res) => {
    const phone = normPhone(req.body?.phone);
    const code = String(req.body?.code ?? "").replace(/\D/g, "");
    if (!phone || code.length !== 6) return bad(res, 400, "INPUT", "أدخل الرقم والرمز المكوّن من 6 أرقام.");
    const lock = loginLock.check(phone);
    if (lock.locked) return bad(res, 423, "LOCKED", "الحساب مقفل 15 دقيقة بسبب محاولات خاطئة.", { retryAfter: lock.retryAfter });
    const entry = codes.get(phone);
    const expect = entry && entry.exp > now() ? entry.hash : null;
    const ok = expect !== null && safeEqual(hmac(cfg.sessionSecret, `${phone}:${code}`), expect);
    if (!ok) {
      const f = loginLock.fail(phone);
      logEvent("login_failed", phone, f.locked ? "قُفل 15 دقيقة" : "");
      if (f.locked) { codes.delete(phone); return bad(res, 423, "LOCKED", "5 محاولات خاطئة: قُفل الدخول 15 دقيقة."); }
      return bad(res, 401, "CODE", "الرمز غير صحيح أو منتهي.", { attemptsLeft: f.left });
    }
    if (!botByPhone(phone) || !ACTIVE_STATES.has(stateOf(phone))) {
      return bad(res, 403, "DISCONNECTED", "البوت منفصل ⚠️ — أعد التنصيب", { disconnected: true });
    }
    codes.delete(phone);           // استخدام واحد
    loginLock.reset(phone);
    createSession(req, res, "owner", phone);
    logEvent("login_ok", phone);
    res.json({ ok: true });
  });

  app.post("/api/auth/logout", (req, res) => {
    const s = readSession(req, "owner");
    if (s) { destroySession(s.sid); logEvent("logout", s.phone); }
    clearCookie(req, res, cfg, "ms");
    res.json({ ok: true });
  });

  app.get("/api/me", (req, res) => {
    const s = readSession(req, "owner");
    if (!s) return res.json({ authenticated: false });
    const st = stateOf(s.phone);
    if (!botByPhone(s.phone)) {
      destroySession(s.sid); clearCookie(req, res, cfg, "ms");
      return res.json({ authenticated: false, disconnected: true });
    }
    // البوت مسجّل: نحافظ على جلسة المالك حتى لو انفصل لحظياً أو أُوقف مؤقتاً —
    // كانت تُمسح الجلسة هنا فلا يستطيع المالك العودة بعد إعادة تشغيل البوت.
    res.json({ authenticated: true, phone: maskPhone(s.phone), state: st, disconnected: !ACTIVE_STATES.has(st) });
  });

  // ───────── لوحة المالك ─────────
  app.get("/api/owner/dashboard", requireOwner, async (req, res) => {
    const { phone } = req.owner;
    const b = botByPhone(phone);
    res.json({
      phone: maskPhone(phone),
      state: stateOf(phone),
      installedAt: b.createdAt,
      connectedAt: b.connectedAt || null,
      stats: adapter.stats(phone),
      ownerStats: adapter.ownerStats ? await adapter.ownerStats(phone).catch(() => null) : null,
      commandsCount: (adapter.commands() || []).reduce((n, c) => n + c.commands.length, 0),
      events: db.events.filter((e) => e.phone === maskPhone(phone)).slice(-50).reverse(),
    });
  });
  app.post("/api/owner/bot/:action", requireOwner, limit("bot-ctl", 10, 60_000, (r) => r.owner.phone), async (req, res) => {
    const { phone } = req.owner;
    if (!["stop", "start"].includes(req.params.action)) return bad(res, 404, "NOT_FOUND", "أمر غير معروف.");
    try {
      await adapter[req.params.action](phone);
      logEvent(`owner_${req.params.action}`, phone);
      hub.publish("dev", "bots", {});
      res.json({ ok: true, state: stateOf(phone) });
    } catch (e) { sendClassifiedError(res, e, "adapter"); }
  });
  app.get("/api/owner/stream", requireOwner, (req, res) =>
    hub.subscribe(req, res, `owner:${req.owner.phone}`, [["status", { status: stateOf(req.owner.phone) }]]));

  // محادثة المطور (للمالك)
  const thread = (phone) => (db.devChats[phone] ||= []);
  app.get("/api/owner/devchat", requireOwner, (req, res) => res.json({ messages: thread(req.owner.phone) }));
  app.post("/api/owner/devchat", requireOwner, limit("devchat", 10, 60_000, (r) => r.owner.phone), (req, res) => {
    const text = cleanText(req.body?.text, 1000);
    if (!text) return bad(res, 400, "INPUT", "اكتب رسالة.");
    const m = { id: store.nextId(), from: "owner", text, ts: now() };
    const t = thread(req.owner.phone); t.push(m); if (t.length > 100) t.splice(0, t.length - 100);
    store.save();
    hub.publish("dev", "devchat", { botId: botId(req.owner.phone), message: m });
    res.json({ ok: true, message: m });
  });

  // الشكاوى الخاصة بالمالك
  app.get("/api/owner/complaints", requireOwner, (req, res) =>
    res.json({ items: db.complaints.filter((c) => c.phone === req.owner.phone).map(publicComplaint).reverse() }));

  // ───────── الشكاوى ─────────
  const publicComplaint = (c) => ({ id: c.id, type: c.type, typeLabel: COMPLAINT_TYPES[c.type], text: c.text, status: c.status, reply: c.reply || null, ts: c.ts, repliedAt: c.repliedAt || null });

  app.get("/api/complaints/types", (req, res) => res.json({ types: COMPLAINT_TYPES }));
  app.post("/api/complaints", limit("complaint-ip", 20, DAY), (req, res) => {
    const type = String(req.body?.type || "");
    const text = cleanText(req.body?.text, 1000);
    const contact = cleanText(req.body?.contact, 40);
    if (!COMPLAINT_TYPES[type]) return bad(res, 400, "TYPE", "اختر نوع الشكوى.");
    if (text.length < 10) return bad(res, 400, "TEXT", "اشرح المشكلة بـ 10 أحرف على الأقل.");
    const owner = readSession(req, "owner");
    const key = owner ? `phone:${owner.phone}` : `ip:${req.ip}`;
    const r = limiter.hit(`complaint-day:${key}`, 3, DAY);
    if (!r.ok) return bad(res, 429, "DAILY", "الحد 3 شكاوى يومياً. حاول غداً.", { retryAfter: r.retryAfter });
    const c = { id: store.nextId(), type, text, contact, phone: owner?.phone || null, status: "new", reply: null, ts: now(), trackKey: randomToken(12) };
    db.complaints.push(c);
    store.save();
    logEvent("complaint_new", owner?.phone, COMPLAINT_TYPES[type]);
    hub.publish("dev", "complaint", { id: c.id });
    res.json({ ok: true, id: c.id, trackKey: c.trackKey });
  });
  // متابعة الشكوى للمشتكي غير المسجل: (id + trackKey) السري.
  app.post("/api/complaints/track", limit("track", 30, 10 * 60_000), (req, res) => {
    const items = Array.isArray(req.body?.items) ? req.body.items.slice(0, 20) : [];
    const out = [];
    for (const it of items) {
      const c = db.complaints.find((x) => x.id === Number(it?.id));
      if (c && safeEqual(String(it?.key ?? ""), c.trackKey)) out.push(publicComplaint(c));
    }
    res.json({ items: out });
  });

  // ───────── الشات الجماعي ─────────
  function chatUser(req) {
    const uid = unsignValue(cfg.sessionSecret, parseCookies(req.headers.cookie).mu);
    return uid ? db.chatUsers[uid] : null;
  }
  const publicMsg = (m) => ({ id: m.id, uid: m.uid, name: m.name, avatar: m.avatar, phone: m.phoneMasked, text: m.text, ts: m.ts, dev: !!m.dev });

  app.post("/api/chat/join", limit("chat-join", 10, 3_600_000), (req, res) => {
    const name = cleanText(req.body?.name, 24);
    if (name.length < 2) return bad(res, 400, "NAME", "الاسم بين 2 و24 حرفاً.");
    if (hasBadWord(name, badWords) || hasLink(name)) return bad(res, 400, "NAME", "الاسم غير مسموح.");
    const avatar = validAvatar(req.body?.avatar);
    if (avatar === null) return bad(res, 400, "AVATAR", "الصورة يجب أن تكون PNG/JPEG/WebP وأقل من 60KB.");
    const owner = readSession(req, "owner");
    let user = chatUser(req);
    if (!user) {
      user = { id: randomToken(9), createdAt: now() };
      db.chatUsers[user.id] = user;
    }
    user.name = name; user.avatar = avatar; user.phoneMasked = owner ? maskPhone(owner.phone) : "";
    store.save();
    setCookie(req, res, cfg, "mu", signValue(cfg.sessionSecret, user.id), 365 * 86400);
    res.json({ ok: true, me: { id: user.id, name: user.name, avatar: user.avatar } });
  });
  app.get("/api/chat/me", (req, res) => {
    const u = chatUser(req);
    const musicAccess = Boolean(u?.musicAccess)
      || unsignValue(cfg.sessionSecret, parseCookies(req.headers.cookie).mm) === "music-ok";
    const base = u
      ? { joined: true, me: { id: u.id, name: u.name, avatar: u.avatar } }
      : { joined: false };
    res.json({ ...base, musicRequired: !!musicState().required, musicAccess });
  });
  app.post("/api/chat/music-access", limit("music-access", 30, 60_000), (req, res) => {
    const u = chatUser(req);
    if (u) { u.musicAccess = true; store.save(); }
    setCookie(req, res, cfg, "mm", signValue(cfg.sessionSecret, "music-ok"), 365 * 86400);
    res.json({ ok: true });
  });
  app.get("/api/chat/stream", (req, res) => {
    if (!chatUser(req)) return bad(res, 401, "JOIN", "ادخل الاسم أولاً.");
    hub.subscribe(req, res, "chat", [["history", { messages: db.chat.map(publicMsg) }]]);
  });
  app.post("/api/chat/send", (req, res) => {
    const u = chatUser(req);
    if (!u) return bad(res, 401, "JOIN", "ادخل الاسم أولاً.");
    const mute = db.mutes[u.id];
    if (mute !== undefined && (mute === 0 || mute > now())) return bad(res, 403, "MUTED", "تم كتمك من المطور.");
    if (mute !== undefined && mute !== 0) delete db.mutes[u.id];
    const text = cleanText(req.body?.text, 300);
    if (!text) return bad(res, 400, "EMPTY", "اكتب رسالة.");
    const last = chatLast.get(u.id) || 0;
    if (now() - last < 2000) return bad(res, 429, "SLOW", "انتظر ثانيتين بين الرسائل.", { retryAfter: 2 });
    if (hasLink(text)) return bad(res, 400, "LINK", "الروابط ممنوعة في الشات.");
    if (hasBadWord(text, badWords)) return bad(res, 400, "BAD", "الرسالة تحتوي كلمات غير مسموحة.");
    chatLast.set(u.id, now());
    const m = { id: store.nextId(), uid: u.id, name: u.name, avatar: u.avatar, phoneMasked: u.phoneMasked, text, ts: now() };
    db.chat.push(m); if (db.chat.length > 200) db.chat.splice(0, db.chat.length - 200);
    store.save();
    hub.publish("chat", "message", publicMsg(m));
    res.json({ ok: true });
  });

  // ─────────────── مكتبة موسيقى الموقع ───────────────
  const musicDir = cfg.dataFile
    ? path.join(path.dirname(path.resolve(cfg.dataFile)), "music")
    : path.join(os.tmpdir(), `musashi-web-music-${process.pid}`);
  let musicDirError = null;
  try { fs.mkdirSync(musicDir, { recursive: true }); }
  catch (e) { musicDirError = e; logSafe("music.mkdir", e); } // الموقع كله لا يسقط لأجل مجلد الموسيقى
  const MUSIC_SITES = new Set(["install", "games", "gacha", "bank", "chess", "manga", "hub", "clanwars", "panel", "arcade"]);
  const MUSIC_MAX_BYTES = 10 * 1024 * 1024;
  const musicState = () => {
    const st = (db.settings.music ||= { required: false, volume: 0.25, maxVolume: 1, autoplayAllowed: false, tracks: [] });
    if (!Array.isArray(st.tracks)) st.tracks = [];
    if (typeof st.volume !== "number" || !(st.volume >= 0 && st.volume <= 1)) st.volume = 0.25;
    if (typeof st.maxVolume !== "number" || !(st.maxVolume >= 0 && st.maxVolume <= 1) || st.maxVolume === 0.6) st.maxVolume = 1;
    if (!Number.isInteger(st.builtinOrder) || st.builtinOrder < 0) st.builtinOrder = 0;
    st.autoplayAllowed = false;
    st.tracks = st.tracks.map((t, i) => ({
      ...t,
      enabled: t.enabled !== false,
      // MIME بديلة محفوظة قديمًا (audio/mp3, audio/x-m4a…) تُوحَّد عند كل قراءة
      mime: t.file ? canonicalAudioMime(t.mime, t.file) : t.mime,
      sites: (() => { const v = Array.isArray(t.sites) ? t.sites.filter((x) => x === "all" || MUSIC_SITES.has(x)) : []; return v.length ? v : ["all"]; })(),
      order: Number.isInteger(t.order) ? t.order : i + 1,
    }));
    // ترتيب فريد شامل الأساسي: تعارض order (رفع بعد حذف/إعادة ترتيب) كان
    // يجعل ترتيب القائمة و«التالي» غير حتميين بين الصفحات.
    const orders = uniqueTrackOrders([{ id: "built-in", order: st.builtinOrder }, ...st.tracks]);
    st.builtinOrder = orders.get("built-in");
    for (const t of st.tracks) t.order = orders.get(t.id);
    return st;
  };
  const BUILTIN_TRACK = { id: "built-in", name: "موسيقى موساشي الهادئة", url: "/images/musashi/pans-labyrinth-lullaby.mp3", builtIn: true };
  const publicMusicTrack = (t) => t.file
    ? { id: t.id, name: t.name, url: `/api/music/${encodeURIComponent(t.id)}/audio`, mime: canonicalAudioMime(t.mime, t.file) }
    : { id: t.id, name: t.name, url: t.url, builtIn: true, mime: "audio/mpeg" };
  const trackFileExists = (t) => Boolean(t?.file && /^[a-f0-9]{24}\.(?:mp3|ogg|m4a|wav)$/i.test(t.file) && fs.existsSync(path.join(musicDir, t.file)));
  const adminMusicTrack = (t) => ({ ...publicMusicTrack(t), enabled: t.enabled !== false, sites: t.sites || ["all"], order: t.order || 0, size: t.size || 0, ...(t.file && !trackFileExists(t) ? { missing: true } : {}) });
  const adminMusicList = (st) => [adminMusicTrack({ ...BUILTIN_TRACK, order: st.builtinOrder, sites: ["all"] }), ...st.tracks.map(adminMusicTrack)].sort((a, b) => a.order - b.order);
  const writeAudioResponse = (req, res, track) => {
    if (!track?.file || !/^[a-f0-9]{24}\.(?:mp3|ogg|m4a|wav)$/i.test(track.file)) return bad(res, 404, "TRACK", "المقطع غير موجود.");
    const file = path.resolve(musicDir, track.file);
    if (!file.startsWith(path.resolve(musicDir) + path.sep)) return bad(res, 404, "TRACK", "المقطع غير موجود.");
    // Range/HEAD/ETag + تدمير التيار عند قطع العميل — بلا تجميد ولا تسريب مقابض
    if (!streamAudioFile(req, res, file, { mime: track.mime, cacheControl: "public, max-age=31536000, immutable" }))
      return bad(res, 404, "TRACK", "ملف المقطع مفقود من الخادم — احذفه من إدارة الموسيقى وأعد رفعه.");
  };

  app.get("/api/music", (req, res) => {
    const st = musicState();
    const site = MUSIC_SITES.has(String(req.query.site || "")) ? String(req.query.site) : "all";
    const uploaded = st.tracks.filter((t) => t.enabled && trackFileExists(t) && (t.sites.includes("all") || t.sites.includes(site)));
    const builtIn = { ...publicMusicTrack(BUILTIN_TRACK), order: st.builtinOrder };
    const tracks = [builtIn, ...uploaded.map((t) => ({ ...publicMusicTrack(t), order: t.order }))].sort((a, b) => a.order - b.order);
    res.json({ required: !!st.required, volume: st.volume, defaultVolume: st.volume, maxVolume: st.maxVolume, autoplayAllowed: false, tracks });
  });
  app.get("/api/music/:id/audio", (req, res) => {
    const t = musicState().tracks.find((x) => x.id === req.params.id);
    if (!t || !t.enabled) return bad(res, 404, "TRACK", "المقطع غير متاح.");
    return writeAudioResponse(req, res, t);
  });

  // ───────── لوحة المطور ─────────
  app.post("/api/dev/login", limit("dev-login-ip", 20, 15 * 60_000), (req, res) => {
    if (!devPasswordHash()) return bad(res, 503, "DISABLED", "لوحة المطور غير مفعّلة (DEV_PASSWORD_HASH غير مضبوط).");
    const lock = devLock.check("global");
    if (lock.locked) return bad(res, 423, "LOCKED", "قُفل دخول المطور مؤقتاً.", { retryAfter: lock.retryAfter });
    if (!verifyPassword(req.body?.password ?? "", devPasswordHash())) {
      const f = devLock.fail("global");
      audit("dev_login", "-", "fail", f.locked ? "قُفِل 15 دقيقة" : "كلمة سر خاطئة");
      logEvent("dev_login_failed", null, f.locked ? "قُفل 15 دقيقة" : "");
      return bad(res, f.locked ? 423 : 401, f.locked ? "LOCKED" : "PASSWORD", "كلمة السر غير صحيحة.");
    }
    devLock.reset("global");
    createSession(req, res, "dev");
    logEvent("dev_login_ok", null);
    audit("dev_login", "-", "ok");
    res.json({ ok: true });
  });
  app.post("/api/dev/logout", (req, res) => {
    const s = readSession(req, "dev");
    if (s) destroySession(s.sid);
    clearCookie(req, res, cfg, "md");
    res.json({ ok: true });
  });
  app.get("/api/dev/me", (req, res) => res.json({ authenticated: Boolean(readSession(req, "dev")), enabled: Boolean(devPasswordHash()) }));

  const dev = express.Router();
  dev.use(requireDev);
  const botView = (b) => ({ id: b.id, phone: maskPhone(b.phone), state: stateOf(b.phone), createdAt: b.createdAt, connectedAt: b.connectedAt || null });

  dev.get("/stats", (req, res) => {
    const bots = Object.values(db.bots);
    res.json({
      bots: bots.length,
      active: bots.filter((b) => ACTIVE_STATES.has(stateOf(b.phone))).length,
      disconnected: bots.filter((b) => !ACTIVE_STATES.has(stateOf(b.phone)) && b.status !== "pairing").length,
      complaintsNew: db.complaints.filter((c) => c.status === "new").length,
      chatMessages: db.chat.length,
    });
  });
  dev.get("/bots", (req, res) => res.json({ items: Object.values(db.bots).map(botView) }));
  dev.post("/bots/:id/:action", async (req, res) => {
    if (!["stop", "start"].includes(req.params.action)) return bad(res, 404, "NOT_FOUND", "أمر غير معروف.");
    const b = botById(req.params.id);
    if (!b) return bad(res, 404, "NOT_FOUND", "غير موجود.");
    try { await adapter[req.params.action](b.phone); logEvent(`dev_${req.params.action}`, b.phone); audit(`bot_${req.params.action}`, b.id); res.json({ ok: true, state: stateOf(b.phone) }); }
    catch (e) { sendClassifiedError(res, e, "adapter"); }
  });
  dev.delete("/bots/:id", async (req, res) => {
    const b = botById(req.params.id);
    if (!b) return bad(res, 404, "NOT_FOUND", "غير موجود.");
    try { await adapter.remove(b.phone); } catch { /* نكمل الحذف من السجل */ }
    forceLogout(b.phone, "removed_by_dev");
    delete db.bots[b.phone];
    store.save();
    logEvent("dev_remove_bot", b.phone);
    audit("bot_delete", b.id, "ok", maskPhone(b.phone));
    res.json({ ok: true });
  });

  // ── جروبات البوت: إدارة جروبات واتساب من اللوحة (صلاحية مطوّر فقط + تدقيق كامل) ──
  const GROUP_JID_RE = /^[\w-]+@g\.us$/;
  const groupBot = (req, res) => {
    const b = botById(req.params.id);
    if (!b) { bad(res, 404, "NOT_FOUND", "البوت غير موجود."); return null; }
    return b;
  };

  dev.get("/bots/:id/groups", async (req, res) => {
    const b = groupBot(req, res); if (!b) return;
    try {
      const data = await adapter.groups(b.phone);
      res.json({
        bot: botView(b),
        items: data?.items || [],
        catalog: data?.catalog || [],
      });
    } catch (err) {
      bad(res, 502, "ADAPTER", err?.message || "تعذّر جلب الجروبات — تأكد أن البوت متصل.");
    }
  });

  dev.post("/bots/:id/groups/state", async (req, res) => {
    const b = groupBot(req, res); if (!b) return;
    const jid = String(req.body?.jid || "");
    const enabled = req.body?.enabled;
    if (!GROUP_JID_RE.test(jid)) return bad(res, 400, "JID", "معرّف المجموعة غير صالح.");
    if (typeof enabled !== "boolean") return bad(res, 400, "ENABLED", "قيمة التفعيل مطلوبة (true/false).");
    try {
      const out = await adapter.setGroupState(b.phone, jid, enabled);
      audit("group_state", `${b.id}:${jid.slice(0, 12)}…`, "ok", enabled ? "on" : "off");
      res.json({ ok: true, ...out });
    } catch (err) {
      audit("group_state", `${b.id}:${jid.slice(0, 12)}…`, "fail", err?.message || "");
      bad(res, err?.code === "BAD_JID" ? 400 : 502, err?.code || "ADAPTER", err?.message || "فشل التبديل.");
    }
  });

  dev.post("/bots/:id/groups/state-all", async (req, res) => {
    const b = groupBot(req, res); if (!b) return;
    const enabled = req.body?.enabled;
    if (typeof enabled !== "boolean") return bad(res, 400, "ENABLED", "قيمة التفعيل مطلوبة (true/false).");
    try {
      const data = await adapter.groups(b.phone);
      const jids = (data?.items || []).map((g) => g.id);
      let ok = 0, fail = 0;
      for (const jid of jids) {
        try { await adapter.setGroupState(b.phone, jid, enabled); ok++; }
        catch { fail++; } // خطأ في جروب لا يوقف البقية
      }
      audit("group_state_all", b.id, "ok", `${enabled ? "on" : "off"} ok=${ok} fail=${fail}`);
      res.json({ ok: true, total: jids.length, updated: ok, failed: fail });
    } catch (err) {
      bad(res, 502, "ADAPTER", err?.message || "تعذّر جلب الجروبات.");
    }
  });

  dev.post("/bots/:id/groups/feature", async (req, res) => {
    const b = groupBot(req, res); if (!b) return;
    const jid = String(req.body?.jid || "");
    const key = String(req.body?.key || "");
    const enabled = req.body?.enabled;
    if (!GROUP_JID_RE.test(jid)) return bad(res, 400, "JID", "معرّف المجموعة غير صالح.");
    if (!/^[a-z_]{2,40}$/.test(key)) return bad(res, 400, "KEY", "مفتاح الميزة غير صالح.");
    if (typeof enabled !== "boolean") return bad(res, 400, "ENABLED", "قيمة التفعيل مطلوبة (true/false).");
    try {
      const out = await adapter.setGroupFeature(b.phone, jid, key, enabled);
      audit("group_feature", `${b.id}:${key}`, "ok", `${jid.slice(0, 12)}… → ${enabled ? "on" : "off"}`);
      res.json({ ok: true, ...out });
    } catch (err) {
      audit("group_feature", `${b.id}:${key}`, "fail", err?.message || "");
      bad(res, err?.code === "BAD_KEY" ? 400 : 502, err?.code || "ADAPTER", err?.message || "فشل التبديل.");
    }
  });

  // ── جروبات المالك: نفس إدارة الجروبات لكن على بوتك أنت فقط (جلسة المالك عبر OTP واتساب) ──
  app.get("/api/owner/groups", requireOwner, limit("owner-groups", 30, 60_000, (r) => r.owner.phone), async (req, res) => {
    try {
      const data = await adapter.groups(req.owner.phone);
      res.json({ items: data?.items || [], catalog: data?.catalog || [] });
    } catch (err) {
      logEvent("owner_groups_fetch_failed", req.owner.phone, err?.message || "");
      bad(res, 502, "ADAPTER", err?.message || "تعذّر جلب الجروبات — تأكد أن البوت متصل.");
    }
  });

  app.post("/api/owner/groups/state", requireOwner, limit("owner-groups-write", 30, 60_000, (r) => r.owner.phone), async (req, res) => {
    const jid = String(req.body?.jid || "");
    const enabled = req.body?.enabled;
    if (!GROUP_JID_RE.test(jid)) return bad(res, 400, "JID", "معرّف المجموعة غير صالح.");
    if (typeof enabled !== "boolean") return bad(res, 400, "ENABLED", "قيمة التفعيل مطلوبة (true/false).");
    try {
      const out = await adapter.setGroupState(req.owner.phone, jid, enabled);
      logEvent(enabled ? "owner_group_on" : "owner_group_off", req.owner.phone, jid.slice(0, 12) + "…");
      audit("owner_group_state", maskPhone(req.owner.phone), "ok", `${jid.slice(0, 12)}… → ${enabled ? "on" : "off"}`);
      res.json({ ok: true, ...out });
    } catch (err) {
      audit("owner_group_state", maskPhone(req.owner.phone), "fail", err?.message || "");
      bad(res, err?.code === "BAD_JID" ? 400 : 502, err?.code || "ADAPTER", err?.message || "فشل التبديل.");
    }
  });

  app.post("/api/owner/groups/state-all", requireOwner, limit("owner-groups-write", 10, 60_000, (r) => r.owner.phone), async (req, res) => {
    const enabled = req.body?.enabled;
    if (typeof enabled !== "boolean") return bad(res, 400, "ENABLED", "قيمة التفعيل مطلوبة (true/false).");
    try {
      const data = await adapter.groups(req.owner.phone);
      const jids = (data?.items || []).map((g) => g.id);
      let ok = 0, fail = 0;
      for (const jid of jids) {
        try { await adapter.setGroupState(req.owner.phone, jid, enabled); ok++; }
        catch { fail++; } // خطأ في جروب لا يوقف البقية
      }
      logEvent(enabled ? "owner_group_all_on" : "owner_group_all_off", req.owner.phone, `ok=${ok} fail=${fail}`);
      audit("owner_group_state_all", maskPhone(req.owner.phone), "ok", `${enabled ? "on" : "off"} ok=${ok} fail=${fail}`);
      res.json({ ok: true, total: jids.length, updated: ok, failed: fail });
    } catch (err) {
      bad(res, 502, "ADAPTER", err?.message || "تعذّر جلب الجروبات.");
    }
  });

  app.post("/api/owner/groups/feature", requireOwner, limit("owner-groups-write", 60, 60_000, (r) => r.owner.phone), async (req, res) => {
    const jid = String(req.body?.jid || "");
    const key = String(req.body?.key || "");
    const enabled = req.body?.enabled;
    if (!GROUP_JID_RE.test(jid)) return bad(res, 400, "JID", "معرّف المجموعة غير صالح.");
    if (!/^[a-z_]{2,40}$/.test(key)) return bad(res, 400, "KEY", "مفتاح الميزة غير صالح.");
    if (typeof enabled !== "boolean") return bad(res, 400, "ENABLED", "قيمة التفعيل مطلوبة (true/false).");
    try {
      const out = await adapter.setGroupFeature(req.owner.phone, jid, key, enabled);
      audit("owner_group_feature", `${maskPhone(req.owner.phone)}:${key}`, "ok", `${jid.slice(0, 12)}… → ${enabled ? "on" : "off"}`);
      res.json({ ok: true, ...out });
    } catch (err) {
      audit("owner_group_feature", `${maskPhone(req.owner.phone)}:${key}`, "fail", err?.message || "");
      bad(res, err?.code === "BAD_KEY" ? 400 : 502, err?.code || "ADAPTER", err?.message || "فشل التبديل.");
    }
  });

  app.post("/api/owner/story", requireOwner, limit("owner-story", 10, 3_600_000, (r) => r.owner.phone), async (req, res) => {
    const v = validateStory(req.body || {});
    if (v.error) return bad(res, 400, "STORY", v.error);
    if (!adapter.publishStory) return bad(res, 501, "NOT_CONFIGURED", "نشر الستوري غير مهيأ على هذا الخادم.");
    try {
      const out = await adapter.publishStory(req.owner.phone, v.value);
      logEvent("owner_story_published", req.owner.phone, `groups=${out.groups}`);
      audit("owner_story", maskPhone(req.owner.phone), "ok", `groups=${out.groups} recipients=${out.recipients} media=${v.value.media?.kind || "text"}`);
      res.json({ ok: true, ...out });
    } catch (err) {
      audit("owner_story", maskPhone(req.owner.phone), "fail", err?.code || "");
      bad(res, err?.code === "BAD_JID" ? 400 : 502, err?.code || "ADAPTER", err?.message || "تعذّر نشر الستوري.");
    }
  });

  dev.get("/complaints", (req, res) =>
    res.json({ items: [...db.complaints].reverse().map((c) => ({ ...publicComplaint(c), contact: c.contact, phone: c.phone ? maskPhone(c.phone) : null })) }));
  dev.patch("/complaints/:id", (req, res) => {
    const c = db.complaints.find((x) => x.id === Number(req.params.id));
    if (!c) return bad(res, 404, "NOT_FOUND", "غير موجودة.");
    if (req.body?.status !== undefined) {
      if (!COMPLAINT_STATUS.includes(req.body.status)) return bad(res, 400, "STATUS", "حالة غير صحيحة.");
      c.status = req.body.status;
    }
    if (req.body?.reply !== undefined) {
      const reply = cleanText(req.body.reply, 1000);
      if (reply) { c.reply = reply; c.repliedAt = now(); if (c.status === "new") c.status = "review"; }
    }
    store.save();
    if (c.phone) hub.publish(`owner:${c.phone}`, "complaint", publicComplaint(c));
    logEvent("dev_complaint_update", c.phone, `#${c.id} → ${c.status}`);
    audit("complaint_update", `#${c.id}`, "ok", c.status);
    res.json({ ok: true, item: publicComplaint(c) });
  });

  dev.get("/chats", (req, res) => res.json({ items: Object.entries(db.devChats).filter(([, t]) => t.length).map(([phone, t]) => ({
    botId: botId(phone), phone: maskPhone(phone), last: t[t.length - 1], count: t.length })) }));
  dev.get("/chats/:id", (req, res) => {
    const b = botById(req.params.id);
    res.json({ messages: b ? thread(b.phone) : [] });
  });
  dev.post("/chats/:id", (req, res) => {
    const b = botById(req.params.id);
    const text = cleanText(req.body?.text, 1000);
    if (!b || !text) return bad(res, 400, "INPUT", "بيانات غير صحيحة.");
    const m = { id: store.nextId(), from: "dev", text, ts: now() };
    const t = thread(b.phone); t.push(m); if (t.length > 100) t.splice(0, t.length - 100);
    store.save();
    hub.publish(`owner:${b.phone}`, "devchat", m);
    res.json({ ok: true, message: m });
  });

  dev.post("/announcements", (req, res) => {
    const text = cleanText(req.body?.text, 500);
    if (!text) return bad(res, 400, "INPUT", "اكتب نص الإعلان.");
    const a = { id: store.nextId(), text, ts: now() };
    db.announcements.push(a); if (db.announcements.length > 100) db.announcements.shift();
    store.save();
    logEvent("announcement", null, text.slice(0, 40));
    audit("announcement_create", `#${a.id}`, "ok", text.slice(0, 60));
    for (const b of Object.values(db.bots)) hub.publish(`owner:${b.phone}`, "announcement", a);
    res.json({ ok: true, item: a });
  });
  dev.delete("/announcements/:id", (req, res) => {
    const i = db.announcements.findIndex((a) => a.id === Number(req.params.id));
    if (i >= 0) { db.announcements.splice(i, 1); audit("announcement_delete", `#${req.params.id}`); }
    store.save();
    res.json({ ok: true });
  });

  dev.get("/events", (req, res) => res.json({ items: db.events.slice(-300).reverse() }));
  dev.get("/stream", (req, res) => hub.subscribe(req, res, "dev"));

  // إشراف الشات
  dev.get("/chat/messages", (req, res) => res.json({ items: db.chat.slice(-200).reverse() }));
  dev.delete("/chat/:id", (req, res) => {
    const i = db.chat.findIndex((m) => m.id === Number(req.params.id));
    if (i >= 0) { db.chat.splice(i, 1); store.save(); hub.publish("chat", "delete", { id: Number(req.params.id) }); audit("chat_delete", `#${req.params.id}`); }
    res.json({ ok: true });
  });
  dev.post("/chat/mute", (req, res) => {
    const uid = String(req.body?.uid || "");
    if (!db.chatUsers[uid]) return bad(res, 404, "NOT_FOUND", "مستخدم غير موجود.");
    const minutes = Number(req.body?.minutes ?? 0);
    db.mutes[uid] = minutes > 0 ? now() + minutes * 60_000 : 0;
    store.save();
    logEvent("dev_mute", null, `${db.chatUsers[uid].name} ${minutes > 0 ? minutes + "د" : "دائم"}`);
    audit("chat_mute", db.chatUsers[uid].name, "ok", minutes > 0 ? `${minutes} دقيقة` : "دائم");
    res.json({ ok: true });
  });
  dev.delete("/chat/mute/:uid", (req, res) => { delete db.mutes[req.params.uid]; store.save(); audit("chat_unmute", req.params.uid); res.json({ ok: true }); });
  dev.get("/chat/users", (req, res) => res.json({ items: Object.values(db.chatUsers).slice(-100).map((u) => ({ id: u.id, name: u.name, muted: db.mutes[u.id] !== undefined })) }));

  // ──────── موارد السيرفر (بيانات حقيقية من node:os وnode:fs) ────────
  dev.get("/system", (req, res) => {
    const totalMem = os.totalmem(), freeMem = os.freemem();
    const load = os.loadavg(), cores = os.cpus().length || 1;
    let dbSize = 0, dbOk = false;
    try { dbSize = fs.statSync(path.resolve(cfg.dataFile)).size; dbOk = true; } catch { /* ملف جديد */ }
    const dbDir = path.dirname(path.resolve(cfg.dataFile || "./data/db.json"));
    let backups = 0;
    try { backups = fs.readdirSync(path.join(dbDir, "backups")).filter((f) => f.endsWith(".json")).length; } catch { /* لا مجلد */ }
    const errors = db.events.filter((e) => /failed|error|blocked/.test(e.type)).slice(-20).reverse();
    res.json({
      ram: { total: totalMem, free: freeMem, process: process.memoryUsage().rss, pct: Math.round(((totalMem - freeMem) / totalMem) * 100) },
      cpu: { cores, load1: load[0], load5: load[1], load15: load[2], pct: Math.min(100, Math.round((load[0] / cores) * 100)) },
      uptimeMs: Math.round(process.uptime() * 1000),
      node: process.version,
      platform: `${os.type()} ${os.arch()}`,
      db: { ok: dbOk, size: dbSize, events: db.events.length, backups },
      connections: { devConsole: hub.count("dev"), installWatchers: [...watches.keys()].length },
      services: {
        site: "up",
        games: cfg.adapter === "real" ? "up" : "mock",
        database: dbOk ? "up" : "new",
      },
      errors,
    });
  });

  // ──────── رسم النشاط: تجميع الأحداث بالساعة (آخر 24 ساعة) ────────
  dev.get("/activity", (req, res) => {
    const hours = Math.min(72, Math.max(6, Number(req.query.hours) || 24));
    const t = now(), buckets = [];
    for (let i = hours - 1; i >= 0; i--) {
      const from = t - (i + 1) * 3_600_000, to = t - i * 3_600_000;
      buckets.push({ ts: from, count: db.events.reduce((n, e) => n + (e.ts >= from && e.ts < to ? 1 : 0), 0) });
    }
    res.json({ buckets, hours });
  });

  // ──────── سجل التدقيق ────────
  dev.get("/audit", (req, res) => {
    const limitN = Math.min(500, Math.max(10, Number(req.query.limit) || 200));
    res.json({ items: db.audit.slice(-limitN).reverse(), total: db.audit.length });
  });

  // ──────── النسخ الاحتياطية (ملفات حقيقية في data/backups) ────────
  const backupDir = () => path.join(path.dirname(path.resolve(cfg.dataFile || "./data/db.json")), "backups");
  const backupNameOk = (n) => typeof n === "string" && /^backup-[\w.-]+\.json$/.test(n) && !n.includes("..");
  const backupList = () => {
    try {
      return fs.readdirSync(backupDir()).filter((f) => f.endsWith(".json")).map((f) => {
        const st = fs.statSync(path.join(backupDir(), f));
        return { name: f, size: st.size, ts: st.mtimeMs };
      }).sort((a, b) => b.ts - a.ts);
    } catch { return []; }
  };
  dev.get("/backups", (req, res) => res.json({ items: backupList() }));
  dev.post("/backups", (req, res) => {
    store.flush();
    if (!cfg.dataFile) return bad(res, 404, "NO_DATA", "لا يوجد ملف بيانات مضبوط (DATA_FILE).");
    const src = path.resolve(cfg.dataFile);
    if (!fs.existsSync(src) || !fs.statSync(src).isFile()) return bad(res, 404, "NO_DATA", "لا توجد قاعدة بيانات لنسخها بعد.");
    fs.mkdirSync(backupDir(), { recursive: true });
    const name = `backup-${new Date().toISOString().replace(/[:.]/g, "-")}.json`;
    fs.copyFileSync(src, path.join(backupDir(), name));
    audit("backup_create", name, "ok", `${fs.statSync(path.join(backupDir(), name)).size} بايت`);
    logEvent("backup_created", null, name);
    res.json({ ok: true, item: { name, size: fs.statSync(path.join(backupDir(), name)).size, ts: now() } });
  });
  dev.post("/backups/:name/restore", (req, res) => {
    const name = req.params.name;
    if (!backupNameOk(name)) return bad(res, 400, "NAME", "اسم نسخة غير صالح.");
    const file = path.join(backupDir(), name);
    if (!fs.existsSync(file)) return bad(res, 404, "NOT_FOUND", "النسخة غير موجودة.");
    if (req.body?.confirm !== "استعادة") return bad(res, 400, "CONFIRM", "للتأكيد أرسل confirm: \"استعادة\" — سيتم استبدال بيانات المنصة الحالية كاملة.");
    let parsed;
    try { parsed = JSON.parse(fs.readFileSync(file, "utf8")); } catch { return bad(res, 400, "CORRUPT", "ملف النسخة تالف."); }
    if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed) || !("bots" in parsed) || !("seq" in parsed)) {
      return bad(res, 400, "SCHEMA", "النسخة لا تطابق بنية بيانات المنصة.");
    }
    const fresh = { ...db, ...parsed };
    for (const k of Object.keys(db)) if (!(k in fresh)) delete db[k];
    Object.assign(db, fresh);
    store.flush();
    audit("backup_restore", name, "ok");
    logEvent("backup_restored", null, name);
    res.json({ ok: true });
  });

  // ──────── المستخدمون (أصحاب البوتات — بيانات حقيقية من السجل) ────────
  dev.get("/users", (req, res) => {
    const rules = db.settings.userRules || {};
    const byPhone = new Map();
    for (const b of Object.values(db.bots)) {
      const m = maskPhone(b.phone);
      const u = byPhone.get(m) || { phone: m, bots: 0, firstInstalled: b.createdAt, states: [] };
      u.bots++; u.states.push(stateOf(b.phone));
      if (b.createdAt < u.firstInstalled) u.firstInstalled = b.createdAt;
      byPhone.set(m, u);
    }
    const items = [...byPhone.values()].map((u) => ({
      ...u, rule: rules[u.phone] || null,
      lastActivity: db.events.filter((e) => e.phone === u.phone).slice(-1)[0]?.ts || null,
    })).sort((a, b) => b.bots - a.bots || b.firstInstalled - a.firstInstalled);
    res.json({ items, chatUsers: Object.values(db.chatUsers).slice(-100).map((u) => ({ id: u.id, name: u.name, muted: db.mutes[u.id] !== undefined })) });
  });
  dev.patch("/users/:phone", (req, res) => {
    const m = String(req.params.phone || "");
    if (!/^\+\d{3}\*\*\*\d{3}$/.test(m)) return bad(res, 400, "PHONE", "معرّف المستخدم غير صالح.");
    const rules = (db.settings.userRules ||= {});
    const rule = (rules[m] ||= {});
    if (req.body?.blocked !== undefined) {
      rule.blocked = Boolean(req.body.blocked);
      rule.note = cleanText(req.body?.note ?? "", 200);
      audit("user_" + (rule.blocked ? "block" : "unblock"), m, "ok", rule.note);
      logEvent("user_" + (rule.blocked ? "blocked" : "unblocked"), null, m);
    }
    if (!rule.blocked && rule.note === "") delete rules[m];
    store.save();
    res.json({ ok: true, rule: rules[m] || null });
  });

  // ──────── الجلسات وإعدادات المطور ────────
  dev.get("/sessions", (req, res) => {
    const t = now();
    const counts = { owner: 0, dev: 0 };
    for (const x of Object.values(db.sessions)) if (x.exp > t) counts[x.role === "dev" ? "dev" : "owner"]++;
    res.json({ counts, current: "dev", passwordSource: db.settings.devPasswordHash ? "database" : cfg.devPasswordHash ? "env" : "none" });
  });
  dev.post("/sessions/revoke-others", (req, res) => {
    const keep = sessionKey(req.dev.sid);
    let n = 0;
    for (const [k, x] of Object.entries(db.sessions)) if (x.role === "dev" && k !== keep) { delete db.sessions[k]; n++; }
    store.save();
    audit("sessions_revoke_others", "dev", "ok", `${n} جلسة`);
    res.json({ ok: true, revoked: n });
  });
  dev.post("/password", (req, res) => {
    const current = String(req.body?.current ?? ""), next = String(req.body?.next ?? "");
    if (!devPasswordHash() || !verifyPassword(current, devPasswordHash())) return bad(res, 401, "PASSWORD", "كلمة السر الحالية غير صحيحة.");
    if (next.length < 8) return bad(res, 400, "WEAK", "كلمة السر الجديدة يجب أن تكون 8 أحرف على الأقل.");
    db.settings.devPasswordHash = hashPassword(next);
    store.save();
    const keep = sessionKey(req.dev.sid);
    for (const [k, x] of Object.entries(db.sessions)) if (x.role === "dev" && k !== keep) delete db.sessions[k];
    store.save();
    audit("password_change", "dev", "ok", "تم إنهاء الجلسات الأخرى");
    logEvent("dev_password_changed", null);
    res.json({ ok: true });
  });

  // ─────────────── إدارة مكتبة الموسيقى (لوحة المطور) ───────────────
  dev.get("/music", (req, res) => {
    const st = musicState();
    res.json({ required: !!st.required, volume: st.volume, maxVolume: st.maxVolume, autoplayAllowed: false, sites: [...MUSIC_SITES], tracks: adminMusicList(st) });
  });
  dev.get("/music/:id/audio", (req, res) => {
    const t = musicState().tracks.find((x) => x.id === req.params.id);
    if (!t) return bad(res, 404, "TRACK", "المقطع غير موجود.");
    return writeAudioResponse(req, res, t);
  });
  dev.post("/music", (req, res) => {
    if (musicDirError) return sendClassifiedError(res, musicDirError, "music");
    const uploadLimit = limiter.hit(`music-upload:${req.ip}`, 8, 15 * 60_000);
    if (!uploadLimit.ok) return bad(res, 429, "SLOW", "وصلت إلى حد الرفع المؤقت. حاول لاحقاً.", { retryAfter: uploadLimit.retryAfter });
    const name = cleanText(req.body?.name, 60);
    if (name.length < 2) return bad(res, 400, "NAME", "اسم الأغنية بين 2 و60 حرفاً.");
    const mime = String(req.body?.mime || "").toLowerCase().split(";")[0].trim();
    const raw = String(req.body?.data || "");
    const b64 = raw.includes(",") ? raw.slice(raw.indexOf(",") + 1) : raw;
    if (!b64 || b64.length % 4 !== 0 || !/^[A-Za-z0-9+/]*={0,2}$/.test(b64)) return bad(res, 400, "DATA", "ترميز المقطع غير صالح.");
    const data = Buffer.from(b64, "base64");
    const size = data.length;
    if (size < 1024 || data.length !== size) return bad(res, 400, "DATA", "بيانات المقطع مفقودة أو غير صالحة.");
    if (size > MUSIC_MAX_BYTES) return bad(res, 413, "TOO_BIG", "حجم المقطع يجب ألا يتجاوز 10 ميغابايت.");
    // صيغ MIME البديلة (audio/mp3, audio/x-m4a, audio/x-wav…) تُقبل وتُوحَّد
    // حسب بصمة المحتوى — كانت تُرفض رغم سلامة الملف فلا يُرفع المقطع أصلًا.
    const audio = validateAudioUpload(mime, data);
    if (!audio) return bad(res, 400, "MIME", "الصيغ المدعومة: MP3 وOGG/OPUS وM4A/AAC وWAV، ويجب أن يطابق محتوى الملف صيغته.");
    const st = musicState();
    if (st.tracks.length >= 20) return bad(res, 400, "LIMIT", "الحد الأقصى 20 أغنية في المكتبة.");
    const id = crypto.randomBytes(12).toString("hex");
    const file = `${id}${audio.ext}`;
    try { fs.writeFileSync(path.join(musicDir, file), data, { flag: "wx", mode: 0o600 }); }
    catch { return bad(res, 500, "IO", "تعذّر حفظ المقطع."); }
    // مفعّل فورًا وبترتيب بعد الأخير (شامل الأساسي) — لا order متعارض مع موجود
    const order = nextTrackOrder([{ id: "built-in", order: st.builtinOrder }, ...st.tracks]);
    st.tracks.push({ id, name, file, mime: audio.mime, size, enabled: true, sites: ["all"], order });
    if (!persistNow()) return bad(res, 503, "STORAGE", "رُفع الملف لكن تعذّر حفظ سجله على القرص — حرّر مساحة/صلاحيات ثم أعد الرفع.");
    audit("music_upload", name, "ok", `${Math.round(size / 1024)}KB`);
    res.json({ ok: true, track: adminMusicTrack(st.tracks[st.tracks.length - 1]) });
  });
  // الواجهة المبنية (dist) تستدعي PATCH — يسجَّل المسار للطريقتين معاً (إصلاح مفتاح «الإلزامية»)
  const musicSettings = (req, res) => {
    const st = musicState();
    if (req.body?.required !== undefined) st.required = Boolean(req.body.required);
    for (const [key, field, label] of [["volume", "volume", "الصوت الافتراضي"], ["maxVolume", "maxVolume", "الحد الأقصى للصوت"]]) {
      if (req.body?.[key] === undefined) continue;
      const v = Number(req.body[key]);
      if (!Number.isFinite(v) || v < 0 || v > 1) return bad(res, 400, "VOLUME", `${label} يجب أن يكون بين 0 و 1.`);
      st[field] = Math.round(v * 100) / 100;
    }
    if (req.body?.volume !== undefined && req.body?.maxVolume === undefined && st.volume > st.maxVolume) st.volume = st.maxVolume;
    if (req.body?.maxVolume !== undefined && st.volume > st.maxVolume) st.volume = st.maxVolume;
    if (!persistNow()) return bad(res, 503, "STORAGE", "تعذّر حفظ إعدادات الموسيقى على القرص — تحقق من مساحة الاستضافة وصلاحيات مجلد البيانات.");
    audit("music_settings", "music", "ok", `الصوت ${Math.round(st.volume * 100)}% · الحد الأعلى ${Math.round(st.maxVolume * 100)}%`);
    res.json({ ok: true, required: st.required, volume: st.volume, maxVolume: st.maxVolume, autoplayAllowed: false });
  };
  dev.post("/music/settings", musicSettings);
  dev.patch("/music/settings", musicSettings);
  dev.patch("/music/order", (req, res) => {
    const actionLimit = limiter.hit(`music-order:${req.ip}`, 30, 15 * 60_000);
    if (!actionLimit.ok) return bad(res, 429, "SLOW", "طلبات ترتيب كثيرة. حاول بعد قليل.", { retryAfter: actionLimit.retryAfter });
    const ids = req.body?.ids;
    const st = musicState();
    const allIds = ["built-in", ...st.tracks.map((t) => t.id)];
    if (!Array.isArray(ids) || ids.length !== allIds.length || new Set(ids).size !== ids.length || ids.some((id) => !allIds.includes(id))) return bad(res, 400, "ORDER", "ترتيب المقاطع غير صالح.");
    const byId = new Map(st.tracks.map((t) => [t.id, t]));
    ids.forEach((id, order) => { if (id === "built-in") st.builtinOrder = order; else byId.get(id).order = order; });
    st.tracks.sort((a, b) => a.order - b.order);
    if (!persistNow()) return bad(res, 503, "STORAGE", "تعذّر حفظ ترتيب الموسيقى على القرص — تحقق من مساحة الاستضافة وصلاحيات مجلد البيانات.");
    audit("music_reorder", "playlist", "ok", `${ids.length} مقطع`);
    res.json({ ok: true, tracks: adminMusicList(st) });
  });
  dev.patch("/music/:id", (req, res) => {
    const actionLimit = limiter.hit(`music-edit:${req.ip}`, 40, 15 * 60_000);
    if (!actionLimit.ok) return bad(res, 429, "SLOW", "طلبات إدارة كثيرة. حاول بعد قليل.", { retryAfter: actionLimit.retryAfter });
    const st = musicState();
    const t = st.tracks.find((x) => x.id === req.params.id);
    if (!t) return bad(res, 404, "TRACK", "المقطع غير موجود.");
    if (req.body?.enabled !== undefined) t.enabled = Boolean(req.body.enabled);
    if (req.body?.name !== undefined) {
      const name = cleanText(req.body.name, 60);
      if (name.length < 2) return bad(res, 400, "NAME", "اسم المقطع بين 2 و60 حرفاً.");
      t.name = name;
    }
    if (req.body?.sites !== undefined) {
      if (!Array.isArray(req.body.sites) || req.body.sites.length < 1 || req.body.sites.some((site) => site !== "all" && !MUSIC_SITES.has(site))) return bad(res, 400, "SITES", "اختر موقعاً واحداً على الأقل من المواقع المتاحة.");
      t.sites = [...new Set(req.body.sites)];
    }
    if (!persistNow()) return bad(res, 503, "STORAGE", "تعذّر حفظ تفعيل/إعداد المقطع على القرص — تحقق من مساحة الاستضافة وصلاحيات مجلد البيانات ثم أعد التفعيل.");
    audit("music_update", t.name, "ok", `${t.enabled ? "مفعّل" : "متوقف"} · ${t.sites.join(",")}`);
    res.json({ ok: true, track: adminMusicTrack(t) });
  });
  dev.delete("/music/:id", (req, res) => {
    const actionLimit = limiter.hit(`music-delete:${req.ip}`, 20, 15 * 60_000);
    if (!actionLimit.ok) return bad(res, 429, "SLOW", "طلبات حذف كثيرة. حاول بعد قليل.", { retryAfter: actionLimit.retryAfter });
    const st = musicState();
    const i = st.tracks.findIndex((x) => x.id === req.params.id);
    if (i < 0) return bad(res, 404, "TRACK", "الأغنية غير موجودة.");
    const [t] = st.tracks.splice(i, 1);
    persistNow();
    if (t.file && /^[a-f0-9]{24}\.(?:mp3|ogg|m4a|wav)$/i.test(t.file)) {
      const file = path.resolve(musicDir, t.file);
      if (file.startsWith(path.resolve(musicDir) + path.sep)) { try { fs.rmSync(file, { force: true }); } catch { /* تجاهل */ } }
    }
    store.save();
    audit("music_delete", t.name, "ok");
    res.json({ ok: true });
  });

  app.use("/api/dev", dev);

  app.use("/api", (req, res) => bad(res, 404, "NOT_FOUND", "المسار غير موجود."));

  // ───────── الملفات الثابتة (الواجهة) ─────────
  const sendSharedFile = (res, url, type) => {
    // اسم غير مُبصّم (musashi-ui.js): no-store + منع كاش CDN، والمرجع يحمل ?v=<build>
    try { res.type(type).set(NO_STORE_HEADERS).send(fs.readFileSync(url)); }
    catch (e) { logSafe("shared-file", e); bad(res, 404, "NOT_FOUND", "الملف المطلوب غير موجود على الخادم — حدّث نسخة البوت كاملة ثم أعد التشغيل."); }
  };
  app.get("/shared/musashi-ui.js", (_req, res) => {
    const sharedUi = new URL("../../lib/webgames/musashi-ui.js", import.meta.url);
    sendSharedFile(res, sharedUi, "text/javascript");
  });
  app.get("/ui/musashi-ui.js", (_req, res) => {
    const sharedUi = new URL("../../lib/webgames/musashi-ui.js", import.meta.url);
    sendSharedFile(res, sharedUi, "text/javascript");
  });
  app.get("/ui/music-admin.js", (_req, res) => {
    const musicAdminScript = new URL("../../lib/webgames/music-admin.js", import.meta.url);
    sendSharedFile(res, musicAdminScript, "text/javascript");
  });
  app.get("/music-admin", (_req, res) => {
    const musicAdminPage = new URL("../../lib/webgames/music-admin.html", import.meta.url);
    sendSharedFile(res, musicAdminPage, "html");
  });
  const dist = path.resolve(cfg.distDir);
  if (fs.existsSync(path.join(dist, "index.html"))) {
    // immutable للمُبصّمة فقط (index-<hash>.js)؛ غير المُبصّمة داخل assets
    // (music-defaults.js) تعيد التحقق دائمًا حتى لا تعلق نسخة قديمة سنة.
    app.use("/assets", express.static(path.join(dist, "assets"), {
      maxAge: "1y", immutable: true,
      setHeaders: (res, filePath) => {
        if (!/-[A-Za-z0-9_-]{8,}\.(?:js|css)$/.test(path.basename(filePath))) {
          res.setHeader("Cache-Control", "no-cache, must-revalidate");
          res.setHeader("CDN-Cache-Control", "no-store");
        }
      },
    }));
    app.use(express.static(dist, {
      maxAge: "1h", index: false,
      setHeaders: (res, filePath) => {
        if (/\.html$/i.test(filePath)) {
          res.setHeader("Cache-Control", NO_STORE_HEADERS["Cache-Control"]);
          res.setHeader("CDN-Cache-Control", "no-store");
          res.setHeader("Cloudflare-CDN-Cache-Control", "no-store");
        }
      },
    }));
    app.use((req, res) => {
      if (req.method !== "GET" && req.method !== "HEAD") return bad(res, 404, "NOT_FOUND", "المسار غير موجود.");
      // مسارات قصيرة حقيقية بدل إرجاع صفحة التنصيب بصمت
      const shortRoutes = { "/login": "/anime/#/login", "/register": "/anime/#/register", "/gacha": "/games/gacha" };
      if (shortRoutes[req.path]) return res.redirect(302, shortRoutes[req.path]);
      if (req.path === "/favicon.ico") return res.redirect(302, "/manga/icons/favicon-32.png");
      if (req.path === "/sitemap.xml" || req.path === "/robots.txt") {
        const host = String(req.headers["x-forwarded-host"] || req.headers.host || "").split(",")[0].trim();
        const origin = /^[A-Za-z0-9.-]+(:\d{1,5})?$/.test(host) ? `https://${host}` : "";
        res.setHeader("Cache-Control", "public, max-age=3600");
        if (req.path === "/robots.txt") {
          return res.type("text/plain").send(`User-agent: *\nAllow: /\nDisallow: /api/\nDisallow: /panel\n${origin ? `Sitemap: ${origin}/sitemap.xml\n` : ""}`);
        }
        const paths = ["/", "/anime/", "/manga/", "/hub", "/chess/"];
        return res.type("application/xml").send('<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n' +
          paths.map((x) => `  <url><loc>${origin}${x}</loc></url>`).join("\n") + "\n</urlset>\n");
      }
      // ملف مفقود (js/css/صورة) لا يرجع HTML الواجهة بصمت — 404 عربي صريح
      if (/\.[a-z0-9]{2,5}$/i.test(req.path)) return bad(res, 404, "NOT_FOUND", "الملف المطلوب غير موجود على الخادم — حدّث نسخة البوت كاملة ثم أعد التشغيل.");
      // الواجهة hash-routed: الجذر فقط صفحة حقيقية، وما عداه 404 صادق
      if (req.path !== "/" && req.path !== "/index.html") {
        return bad(res, 404, "NOT_FOUND", "المسار غير موجود.");
      }
      res.set(NO_STORE_HEADERS);
      res.type("html").send(injectBuildVersion(fs.readFileSync(path.join(dist, "index.html"), "utf8")));
    });
  } else {
    logSafe("dist", new Error(`واجهة الموقع غير مبنية/غير موجودة في ${dist} — ابنِها: cd web && npm install && npm run build`));
    app.use((req, res) => {
      if (req.path.startsWith("/api/")) return bad(res, 404, "NOT_FOUND", "المسار غير موجود.");
      res.status(503).type("html").send("<!doctype html><html lang=\"ar\" dir=\"rtl\"><meta charset=\"utf-8\"><title>موساشي</title><body style=\"font-family:sans-serif;text-align:center;padding:3rem\"><h1>واجهة الموقع غير مبنية على الخادم</h1><p>واجهة التنصيب غير موجودة في مجلد dist — على صاحب الاستضافة بناء الواجهة (cd web ثم npm run build) أو رفع نسخة كاملة تتضمن web/dist، ثم إعادة تشغيل البوت. واجهة API والبوت نفسه يعملان.</p></body></html>");
    });
  }

  // ───────── أخطاء ─────────
  app.use((err, req, res, next) => {
    if (res.headersSent || res.writableEnded) { try { res.end(); } catch {} return; }
    if (err?.type === "entity.too.large") return bad(res, 413, "TOO_LARGE", "الطلب كبير جداً — صغّر حجم الملف/الطلب ثم حاول مجددًا.");
    if (err instanceof SyntaxError) return bad(res, 400, "JSON", "بيانات الطلب غير صالحة — حدّث الصفحة وحاول مجددًا.");
    sendClassifiedError(res, err, "internal");
  });

  // تنظيف دوري
  const sweep = setInterval(() => {
    try {
      const t = now();
      for (const [k, s] of Object.entries(db.sessions || {})) if (!s || s.exp < t) delete db.sessions[k];
      for (const [k, w] of watches) if (w.exp < t) { watches.delete(k); hub.close(`watch:${k}`); }
      for (const [k, c] of codes) if (c.exp < t) codes.delete(k);
      store.save();
    } catch (e) { logSafe("sweep", e); }
  }, 60_000);
  sweep.unref();

  return { app, hub, dispose: () => clearInterval(sweep) };
}
