/**
 * 🔐 MUSASHI BOT · lib/bank/webToken.js
 * توكن ويب مقيّد بنطاق خدمة وانتهاء قصير (بديل روابط السنة المكشوفة):
 * - الصيغة v2.<payload>.<sig> بتوقيع HMAC-SHA256، والحمولة {u,c,scope,iat,exp,jti}.
 * - النطاق يحدد الخدمة: bank/games/casino/weapons/gacha/top/panel/dev —
 *   توكن البنك لا يفتح الألعاب، وتوكن الألعاب لا يمسّ البنك، وpanel وحده شامل
 *   (عدا dev)، وdev وحده للوحة المطوّر.
 * - الانتهاء الافتراضي 60 دقيقة (dev: 15) — يُطلب رابط جديد من واتساب بعدها.
 * - الرابط يحمل ?t= فقط داخل زر CTA الأخضر: لا رقم ولا اسم ولا محادثة في URL.
 * التحقق/التبديل للتوكن الداخلي يتم في بوابة lib/gamesWeb.js قبل المعالجات.
 */
import crypto from "node:crypto";

export const WEB_TOKEN_TTL_MS = 60 * 60 * 1000;
export const DEV_WEB_TOKEN_TTL_MS = 15 * 60 * 1000;
export const WEB_TOKEN_SCOPES = Object.freeze(["bank", "games", "casino", "weapons", "gacha", "top", "panel", "dev"]);

function webSecret() {
  if (process.env.WEB_SECRET && process.env.WEB_SECRET.length >= 8) return process.env.WEB_SECRET;
  global.__musashiEphemeralWebSecret ??= crypto.randomBytes(32).toString("hex");
  return global.__musashiEphemeralWebSecret;
}

const b64url = (buf) => Buffer.from(buf).toString("base64url");
function safeEqual(a, b) {
  const ab = Buffer.from(String(a));
  const bb = Buffer.from(String(b));
  return ab.length === bb.length && crypto.timingSafeEqual(ab, bb);
}

export function isScopedWebToken(token) {
  return typeof token === "string" && token.startsWith("v2.");
}

export function signScopedWebToken({ u, c, scope, ttlMs, a = [], now = Date.now() } = {}) {
  if (!WEB_TOKEN_SCOPES.includes(scope)) throw new Error(`نطاق توكن غير معروف: ${scope}`);
  const ttl = Number.isFinite(ttlMs) && ttlMs > 0 ? Math.min(ttlMs, WEB_TOKEN_TTL_MS) : (scope === "dev" ? DEV_WEB_TOKEN_TTL_MS : WEB_TOKEN_TTL_MS);
  const payload = {
    u: String(u || ""), c: String(c || ""), scope,
    ...(Array.isArray(a) && a.length ? { a: a.filter((x) => typeof x === "string" && x.includes("@")).slice(0, 6) } : {}),
    iat: now, exp: now + ttl, jti: crypto.randomBytes(9).toString("base64url"),
  };
  const body = b64url(JSON.stringify(payload));
  const sig = crypto.createHmac("sha256", webSecret()).update(`v2.${body}`).digest("base64url");
  return `v2.${body}.${sig}`;
}

/** @returns {{ok:true,payload:object}|{ok:false,reason:string}} */
export function verifyScopedWebToken(token, { now = Date.now() } = {}) {
  const raw = String(token || "");
  if (!isScopedWebToken(raw) || raw.length > 1024) return { ok: false, reason: "توكن غير صالح" };
  const rest = raw.slice(3);
  const dot = rest.lastIndexOf(".");
  if (dot <= 0) return { ok: false, reason: "توكن غير صالح" };
  const body = rest.slice(0, dot);
  const sig = rest.slice(dot + 1);
  const expected = crypto.createHmac("sha256", webSecret()).update(`v2.${body}`).digest("base64url");
  if (!safeEqual(sig, expected)) return { ok: false, reason: "التوقيع غير مطابق" };
  let payload;
  try { payload = JSON.parse(Buffer.from(body, "base64url").toString("utf8")); } catch { return { ok: false, reason: "توكن غير صالح" }; }
  if (!payload || !WEB_TOKEN_SCOPES.includes(payload.scope) || typeof payload.exp !== "number" || payload.exp <= now) {
    return { ok: false, reason: "انتهت صلاحية الجلسة، اطلب رابطاً جديداً من واتساب" };
  }
  if (!payload.u || typeof payload.u !== "string") return { ok: false, reason: "توكن غير صالح" };
  return { ok: true, payload };
}

const isBankPath = (parts) => parts[0] === "bank" || parts[0] === "bank-classic" || (parts[0] === "api" && parts[1] === "bank");
const isDevPath = (parts) => ["dev", "bankdev"].includes(parts[0]) || (parts[0] === "api" && ["dev", "bankdev"].includes(parts[1]));

/** هل يسمح نطاق التوكن بهذا المسار؟ panel شامل عدا dev، وdev للوحة المطوّر فقط. */
export function scopeAllowsPath(scope, parts = []) {
  if (!WEB_TOKEN_SCOPES.includes(scope) || !Array.isArray(parts)) return false;
  if (isDevPath(parts)) return scope === "dev";
  if (scope === "dev") return false;
  if (scope === "panel") return true;
  if (isBankPath(parts)) return scope === "bank";
  if (scope === "bank") return parts[0] === "top" || (parts[0] === "api" && parts[1] === "top");
  if (scope === "top") return parts[0] === "top" || (parts[0] === "api" && parts[1] === "top");
  if (scope === "casino") return ["roulette", "mines", "hub"].includes(parts[0]) || (parts[0] === "api" && ["casino", "hub"].includes(parts[1]));
  if (scope === "weapons") return parts[0] === "weapons" || (parts[0] === "api" && parts[1] === "weapons");
  if (scope === "gacha") return (parts[0] === "games" && parts[1] === "gacha") || (parts[0] === "api" && parts[1] === "gacha");
  if (scope === "games") return !isBankPath(parts);
  return false;
}

/** مسارات مالية/مطوّر تتطلب توكناً مقيّداً — التوكن القديم الطويل لا يكفي لها. */
export function pathRequiresScopedToken(parts = []) {
  return isBankPath(parts) || isDevPath(parts);
}

/** رابط خدمة بـ?t= فقط — لا رقم ولا اسم ولا محادثة في العنوان. */
export function scopedWebLink(base, path, { u, c, scope, ttlMs, a } = {}) {
  if (!base) return null;
  const token = signScopedWebToken({ u, c, scope, ttlMs, a });
  return `${String(base).replace(/\/+$/, "")}${path}?t=${encodeURIComponent(token)}`;
}
