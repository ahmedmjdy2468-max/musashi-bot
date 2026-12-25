/**
 * 🔐 MUSASHI BOT · lib/bank/webToken.js
 * توكن ويب مقيّد بنطاق خدمة واحد وانتهاء قصير وحدّ جلسة مطلق:
 * - الصيغة v3.<iv>.<ciphertext+tag> بـAES-256-GCM: الحمولة {u,c,a,scope,iat,exp,abs,jti}
 *   معتمة — لا رقم ولا محادثة ولا aliases قابلة للقراءة من الرابط أو السجلات.
 *   (اخترنا الحمولة المعتمة بدل تبادل كوكي مرة واحدة: صفحات ثابتة كثيرة تقرأ ?t=
 *   في JS وتحفظه في sessionStorage، ومتصفح واتساب الداخلي لا يضمن بقاء كوكي
 *   عبر الفتحات؛ الكوكي كان سيكسر صفحات شرعية. يبقى التوكن bearer قصير العمر
 *   داخل زر CTA فقط، مع Referrer-Policy: no-referrer من البوابة، ولا يظهر
 *   التوكن الداخلي أبدًا في أي Location.)
 * - كل نطاق قائمة سماح صريحة لمساراته وAPI وأصوله فقط: panel للوحة وحدها
 *   (لا يفتح البنك ولا أي قسم — الأقسام بروابطها المقيّدة من واتساب)،
 *   وgames للألعاب/hub/chess/rooms/scores فقط، وclan/arena/study نطاقات مستقلة.
 * - TTL ساعة (dev: 15 دقيقة) وحدّ مطلق للجلسة من أول إصدار: 4 ساعات
 *   (dev: 30 دقيقة) — refresh يدوّر jti ويبطل السابق ولا يتجاوز abs أبدًا.
 * - إبطال فردي بـjti (ذاكرة العملية؛ إعادة التشغيل تمسح القائمة لكن التوكن
 *   نفسه ينتهي خلال ساعة/حدّ الجلسة، وتدوير WEB_SECRET يبطل الكل فورًا).
 * - WEB_SECRET أقصر من 32 حرفًا يُتجاهل ويُستعمل سرّ عشوائي مؤقت (الجلسات
 *   تنتهي بإعادة التشغيل) بدل قبول سرّ ضعيف قابل للتخمين.
 * التحقق/التبديل للتوكن الداخلي يتم في بوابة lib/gamesWeb.js قبل المعالجات.
 */
import crypto from "node:crypto";

export const WEB_TOKEN_TTL_MS = 60 * 60 * 1000;
export const DEV_WEB_TOKEN_TTL_MS = 15 * 60 * 1000;
export const WEB_SESSION_MAX_MS = 4 * 60 * 60 * 1000;
export const DEV_SESSION_MAX_MS = 30 * 60 * 1000;
export const WEB_TOKEN_SCOPES = Object.freeze([
  "bank", "games", "casino", "weapons", "gacha", "top", "panel", "clan", "arena", "study", "board", "manga", "dev",
]);

const CLOCK_SKEW_MS = 5 * 60 * 1000;

function webSecret() {
  if (process.env.WEB_SECRET && process.env.WEB_SECRET.length >= 32) return process.env.WEB_SECRET;
  global.__musashiEphemeralWebSecret ??= crypto.randomBytes(32).toString("hex");
  return global.__musashiEphemeralWebSecret;
}

function tokenKey() {
  return crypto.createHash("sha256").update(`musashi-web-token-v3:${webSecret()}`).digest();
}

const b64url = (buf) => Buffer.from(buf).toString("base64url");

function revokedStore() {
  global.__musashiRevokedWebJti ??= new Map();
  return global.__musashiRevokedWebJti;
}
export function revokeScopedWebToken(jti, exp = Date.now() + WEB_TOKEN_TTL_MS) {
  if (!jti || typeof jti !== "string") return false;
  const store = revokedStore();
  const now = Date.now();
  for (const [k, v] of store) if (v <= now) store.delete(k);
  store.set(jti, Math.max(exp, now + 1000));
  return true;
}
export function isRevokedWebToken(jti, now = Date.now()) {
  const store = revokedStore();
  const exp = store.get(jti);
  if (!exp) return false;
  if (exp <= now) { store.delete(jti); return false; }
  return true;
}

export function isScopedWebToken(token) {
  return typeof token === "string" && token.startsWith("v3.");
}

export function signScopedWebToken({ u, c, scope, ttlMs, a = [], now = Date.now(), iat, abs } = {}) {
  if (!WEB_TOKEN_SCOPES.includes(scope)) throw new Error(`نطاق توكن غير معروف: ${scope}`);
  const sessionStart = Number.isFinite(iat) ? iat : now;
  const sessionMax = scope === "dev" ? DEV_SESSION_MAX_MS : WEB_SESSION_MAX_MS;
  const absolute = Number.isFinite(abs) ? Math.min(abs, sessionStart + sessionMax) : sessionStart + sessionMax;
  // ttlMs صريح ≤0 يعني منتهيًا فورًا — لا يُرقّى صامتًا إلى ساعة كاملة
  const wanted = Number.isFinite(ttlMs)
    ? Math.min(ttlMs, scope === "dev" ? DEV_WEB_TOKEN_TTL_MS : WEB_TOKEN_TTL_MS)
    : (scope === "dev" ? DEV_WEB_TOKEN_TTL_MS : WEB_TOKEN_TTL_MS);
  const exp = Math.min(now + wanted, absolute);
  const payload = {
    u: String(u || ""), c: String(c || ""), scope,
    ...(Array.isArray(a) && a.length ? { a: a.filter((x) => typeof x === "string" && x.includes("@")).slice(0, 6) } : {}),
    iat: sessionStart, exp, abs: absolute,
    jti: crypto.randomBytes(12).toString("base64url"),
  };
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv("aes-256-gcm", tokenKey(), iv);
  cipher.setAAD(Buffer.from("musashi-web-token-v3"));
  const ct = Buffer.concat([cipher.update(JSON.stringify(payload), "utf8"), cipher.final(), cipher.getAuthTag()]);
  return `v3.${b64url(iv)}.${b64url(ct)}`;
}

/** @returns {{ok:true,payload:object}|{ok:false,reason:string}} */
export function verifyScopedWebToken(token, { now = Date.now() } = {}) {
  const raw = String(token || "");
  if (!isScopedWebToken(raw) || raw.length > 1024) return { ok: false, reason: "توكن غير صالح" };
  const parts = raw.split(".");
  if (parts.length !== 3) return { ok: false, reason: "توكن غير صالح" };
  let payload;
  try {
    const iv = Buffer.from(parts[1], "base64url");
    const data = Buffer.from(parts[2], "base64url");
    if (iv.length !== 12 || data.length <= 16) return { ok: false, reason: "توكن غير صالح" };
    const decipher = crypto.createDecipheriv("aes-256-gcm", tokenKey(), iv);
    decipher.setAAD(Buffer.from("musashi-web-token-v3"));
    decipher.setAuthTag(data.subarray(data.length - 16));
    payload = JSON.parse(Buffer.concat([
      decipher.update(data.subarray(0, data.length - 16)), decipher.final(),
    ]).toString("utf8"));
  } catch { return { ok: false, reason: "توكن غير صالح" }; }
  const sessionMax = payload?.scope === "dev" ? DEV_SESSION_MAX_MS : WEB_SESSION_MAX_MS;
  if (!payload || !WEB_TOKEN_SCOPES.includes(payload.scope)
    || typeof payload.u !== "string" || !payload.u
    || typeof payload.jti !== "string" || !payload.jti
    || !Number.isFinite(payload.iat) || !Number.isFinite(payload.exp) || !Number.isFinite(payload.abs)
    || payload.iat > now + CLOCK_SKEW_MS
    || payload.exp <= payload.iat || payload.exp - payload.iat > sessionMax + CLOCK_SKEW_MS
    || payload.abs <= payload.iat || payload.abs - payload.iat > sessionMax + CLOCK_SKEW_MS
    || payload.exp > payload.abs + CLOCK_SKEW_MS) {
    return { ok: false, reason: "توكن غير صالح" };
  }
  if (payload.exp <= now || payload.abs <= now) {
    return { ok: false, reason: "انتهت صلاحية الجلسة، اطلب رابطاً جديداً من واتساب" };
  }
  if (isRevokedWebToken(payload.jti, now)) {
    return { ok: false, reason: "انتهت صلاحية هذا الرابط، اطلب رابطاً جديداً من واتساب" };
  }
  return { ok: true, payload };
}

/**
 * تدوير refresh: توكن جديد بنفس النطاق والهوية وaliases وبداية الجلسة وحدّها
 * المطلق، مع إبطال jti السابق فورًا. null إن بلغت الجلسة حدّها المطلق.
 */
export function refreshScopedWebToken(payload, { now = Date.now() } = {}) {
  if (!payload || !WEB_TOKEN_SCOPES.includes(payload.scope)) return null;
  if (!Number.isFinite(payload.abs) || payload.abs <= now) return null;
  const token = signScopedWebToken({
    u: payload.u, c: payload.c || "", scope: payload.scope,
    a: Array.isArray(payload.a) ? payload.a : [],
    now, iat: payload.iat, abs: payload.abs,
  });
  revokeScopedWebToken(payload.jti, payload.exp);
  const check = verifyScopedWebToken(token, { now });
  return check.ok ? { token, ttlMs: Math.max(0, check.payload.exp - now), scope: payload.scope, abs: payload.abs } : null;
}

const isAssetPath = (p) =>
  (p[0] === "ui" && p.length >= 2) ||
  (p[0] === "assets" && p[1] === "musashi") ||
  p[0] === "favicon.ico";
const isRefreshPath = (p) => p[0] === "api" && p[1] === "refresh-token" && p.length === 2;
const api = (p, ...rest) => p[0] === "api" && rest.every((s, i) => p[i + 1] === s);

const SCOPE_PATHS = {
  bank: (p) =>
    (["bank", "bank-classic", "top"].includes(p[0]) && p.length === 1) ||
    (api(p, "bank") && p[2] !== "devpanel") ||
    api(p, "top"),
  top: (p) => (p[0] === "top" && p.length === 1) || api(p, "top"),
  games: (p) =>
    (["hub", "arcade", "games-center", "center", "arcade2"].includes(p[0]) && p.length === 1) ||
    (p[0] === "games" && p[1] !== "gacha") ||
    p[0] === "chess" || p[0] === "chess2" ||
    api(p, "hub", "state") || api(p, "games") || api(p, "chess") ||
    api(p, "rooms") || api(p, "score") || api(p, "scores"),
  casino: (p) =>
    (["roulette", "mines", "hub"].includes(p[0]) && p.length === 1) ||
    api(p, "casino") || api(p, "hub", "state"),
  weapons: (p) => (p[0] === "weapons" && p.length === 1) || api(p, "weapons"),
  gacha: (p) =>
    (p[0] === "gacha" && p.length === 1) ||
    (p[0] === "games" && p[1] === "gacha") ||
    api(p, "gacha"),
  clan: (p) => (p[0] === "clanwars" && p.length === 1) || api(p, "clanwars"),
  arena: (p) => (p[0] === "arena" && p.length === 1) || api(p, "arena"),
  study: (p) => (p[0] === "study" && p.length === 1) || api(p, "study"),
  board: (p) => (p[0] === "board" && p.length === 1) || api(p, "board"),
  manga: (p) => p[0] === "manga" || api(p, "manga"),
  panel: (p) =>
    (["panel", "panel.html", "control", "control-panel", "dashboard"].includes(p[0]) && p.length <= 2),
  dev: (p) =>
    (["dev", "bankdev"].includes(p[0]) && p.length === 1) ||
    api(p, "dev") || api(p, "bank", "devpanel"),
};

/** هل يسمح نطاق التوكن بهذا المسار؟ قائمة سماح فقط — لا نطاق شامل. */
export function scopeAllowsPath(scope, parts = [], searchParams = null) {
  if (!WEB_TOKEN_SCOPES.includes(scope) || !Array.isArray(parts) || !parts.length) return false;
  if (isRefreshPath(parts) || isAssetPath(parts)) return true;
  // تحويل الغاتشا القديم فقط: /clanwars?tab=gacha يحوّل إلى /games/gacha،
  // فيُسمح لتوكن gacha بهذا التحويل وحده — لا بصفحة العشائر ولا APIها.
  if (scope === "gacha" && parts[0] === "clanwars" && parts.length === 1
    && searchParams?.get?.("tab") === "gacha") return true;
  return Boolean(SCOPE_PATHS[scope]?.(parts));
}

const TOKEN_SURFACE_HEADS = new Set([
  "bank", "bank-classic", "top", "hub", "games", "chess", "chess2", "arcade", "arcade2",
  "games-center", "center", "roulette", "mines", "weapons", "gacha", "clanwars",
  "arena", "study", "board", "manga", "panel", "panel.html", "control", "control-panel", "dashboard",
  "dev", "bankdev",
]);
const TOKEN_SURFACE_API = new Set([
  "bank", "top", "hub", "casino", "weapons", "gacha", "games", "chess", "rooms",
  "score", "scores", "clanwars", "arena", "study", "board", "manga", "dev", "refresh-token",
]);

/**
 * سطح توكن البوت: أي توكن غير مقيّد v3 (legacy بسنة، v2، أو داخلي مسرّب)
 * يُرفض هنا عالميًا ويُطلب رابط جديد — لا قبول جزئي لغير bank/dev بعد الآن.
 * مسارات المانجا/الأنمي/موقع التنصيب ليست أسطح توكن البوت ولا تُمسّ.
 */
export function pathRequiresScopedToken(parts = []) {
  if (!Array.isArray(parts) || !parts.length) return false;
  if (parts[0] === "api") return TOKEN_SURFACE_API.has(parts[1]);
  return TOKEN_SURFACE_HEADS.has(parts[0]);
}

/** رابط خدمة بـ?t= فقط — لا رقم ولا اسم ولا محادثة في العنوان. */
export function scopedWebLink(base, path, { u, c, scope, ttlMs, a } = {}) {
  if (!base) return null;
  const token = signScopedWebToken({ u, c, scope, ttlMs, a });
  return `${String(base).replace(/\/+$/, "")}${path}?t=${encodeURIComponent(token)}`;
}
