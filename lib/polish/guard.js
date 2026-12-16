/**
 * 🔱 MUSASHI BOT · lib/polish/guard.js
 * حماية روابط/سبام متقدمة (تصنيف فقط؛ الحذف/العقوبة قرار المستدعي
 * حتى لا تتجاوز حماية core/anti-spam.js وwarningSystem الحالية).
 * تنفيذ أصلي: يكشف الروابط المموّهة (hxxp، «نقطة»، مسافات، أحرف
 * صفرية العرض، أرقام عربية)، روابط دعوة واتساب، المختصِرات،
 * وإغراق الإيموجي/التكرار/المنشن. لا حذف تلقائي هنا أبداً.
 */
import { polishStore, touch } from "./store.js";

const SHORTENERS = new Set([
  "bit.ly", "tinyurl.com", "t.co", "goo.gl", "rb.gy", "cutt.ly",
  "shorturl.at", "is.gd", "rebrand.ly", "bl.ink", "s.id",
]);

const INVITE_RE = /(?:chat\.whatsapp\.com|whatsapp\.com\/channel)\/[A-Za-z0-9_-]+/i;
const URL_RE = /\b(?:https?:\/\/|www\.)[^\s<>"']+/gi;
const BARE_DOMAIN_RE = /\b[a-z0-9][a-z0-9-]{1,60}\.(?:com|net|org|io|xyz|top|site|online|info|me|co|app|link|click|live|store|shop|vip|pro|gg|tv|cc|ru|su|pw|tk|ml|ga|cf)\b(?:\/[^\s<>"']*)?/gi;

/** إزالة التمويه الشائع قبل الفحص: أحرف صفرية، hxxp، (dot)، مسافات حول النقطة. */
export function deobfuscate(text) {
  return String(text || "")
    .replace(/[​-‏‪-‮﻿]/g, "")
    .replace(/hxxps?/gi, (m) => (m.length === 5 ? "https" : "http"))
    .replace(/\[\s*\.\s*\]|\(\s*\.\s*\)|\{\s*\.\s*\}/g, ".")
    .replace(/\s+(?:dot|نقطة)\s+/gi, ".")
    .replace(/([a-z0-9])\s*\.\s*(com|net|org|io|xyz|top|site|online|me|co|app|link|click|live|gg|tv)\b/gi, "$1.$2")
    .replace(/([a-z0-9])\s*\[\s*at\s*\]\s*/gi, "$1@");
}

function hostOf(raw) {
  try {
    const withProto = /^https?:\/\//i.test(raw) ? raw : `https://${raw}`;
    return new URL(withProto).hostname.replace(/^www\./, "").toLowerCase();
  } catch {
    return "";
  }
}

export function extractLinks(text) {
  const clean = deobfuscate(text);
  const found = new Map();
  for (const re of [URL_RE, BARE_DOMAIN_RE]) {
    re.lastIndex = 0;
    for (const match of clean.matchAll(re)) {
      const raw = match[0].replace(/[),.!?؟،]+$/u, "");
      const host = hostOf(raw);
      if (host && !found.has(host + raw)) found.set(host + raw, { raw, host });
    }
  }
  return [...found.values()];
}

const EMOJI_RE = /[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/gu;

/**
 * تصنيف رسالة. allowlist: نطاقات مسموحة للمجموعة (تُطابَق كاملة أو فرعية).
 * @returns {{score:number, decision:"allow"|"warn"|"delete", reasons:string[], links:object[]}}
 */
export function classifyMessage(text, { allowlist = [], mentionCount = 0, maxMentions = 8 } = {}) {
  const raw = String(text || "");
  const clean = deobfuscate(raw);
  const reasons = [];
  let score = 0;

  const allowed = (host) => allowlist.some((d) => {
    const dom = String(d || "").toLowerCase().replace(/^www\./, "");
    return dom && (host === dom || host.endsWith(`.${dom}`));
  });

  const links = extractLinks(raw);
  const badLinks = links.filter((l) => !allowed(l.host));
  if (INVITE_RE.test(clean) && !allowed("chat.whatsapp.com")) {
    score += 60; reasons.push("رابط دعوة واتساب");
  } else if (badLinks.length) {
    score += 35 + Math.min(25, (badLinks.length - 1) * 10);
    reasons.push(badLinks.length > 1 ? `${badLinks.length} روابط خارجية` : "رابط خارجي");
    if (badLinks.some((l) => SHORTENERS.has(l.host))) { score += 20; reasons.push("رابط مختصَر يخفي الوجهة"); }
    if (clean !== raw && /hxxp|\[\.\]|\(\.\)|\sdot\s|\sنقطة\s/i.test(raw)) {
      score += 20; reasons.push("رابط مموّه للتهرب من الحماية");
    }
  }

  const emojis = (raw.match(EMOJI_RE) || []).length;
  if (emojis >= 20) { score += 25; reasons.push("إغراق إيموجي"); }
  else if (emojis >= 12) { score += 10; reasons.push("إيموجي مفرط"); }

  if (/(.)\1{14,}/u.test(raw)) { score += 20; reasons.push("تكرار حرف مفرط"); }
  const words = raw.trim().split(/\s+/).filter(Boolean);
  if (words.length >= 8) {
    const freq = new Map();
    for (const w of words) freq.set(w, (freq.get(w) || 0) + 1);
    if (Math.max(...freq.values()) / words.length >= 0.6) { score += 20; reasons.push("تكرار كلمات (سبام)"); }
  }
  if (mentionCount > maxMentions) { score += 30; reasons.push(`منشن جماعي (${mentionCount})`); }
  if (raw.length > 2000) { score += 15; reasons.push("رسالة طويلة جداً"); }

  const decision = score >= 60 ? "delete" : score >= 30 ? "warn" : "allow";
  return { score, decision, reasons, links: badLinks };
}

/** متتبّع إغراق (flood): رسائل كثيرة في نافذة قصيرة من نفس العضو. */
export function createFloodTracker({ windowMs = 10_000, maxMessages = 6 } = {}) {
  const hits = new Map();
  return {
    /** يعيد true إذا تجاوز العضو الحد في النافذة الحالية. */
    note(key, now = Date.now()) {
      const list = (hits.get(key) || []).filter((t) => now - t < windowMs);
      list.push(now);
      hits.set(key, list);
      if (hits.size > 5000) {
        for (const [k, v] of hits) if (!v.length || now - v[v.length - 1] >= windowMs) hits.delete(k);
      }
      return list.length > maxMessages;
    },
    reset(key) { hits.delete(key); },
  };
}

/* ── إعدادات لكل مجموعة (تفعيل + قائمة سماح) محفوظة دائماً ── */
function guardRoot(db) {
  const root = polishStore(db);
  if (!root.guard || typeof root.guard !== "object") root.guard = {};
  return root.guard;
}

export function getGuardSettings(chatId, { db } = {}) {
  const g = guardRoot(db)[chatId] || {};
  return { enabled: Boolean(g.enabled), allowlist: Array.isArray(g.allowlist) ? [...g.allowlist] : [] };
}

export function setGuardEnabled(chatId, enabled, { db } = {}) {
  const root = guardRoot(db);
  root[chatId] = { ...getGuardSettings(chatId, { db }), enabled: Boolean(enabled) };
  touch(db);
  return root[chatId];
}

export function updateAllowlist(chatId, domain, action, { db } = {}) {
  const dom = String(domain || "").trim().toLowerCase()
    .replace(/^https?:\/\//, "").replace(/^www\./, "").split("/")[0];
  if (!/^[a-z0-9][a-z0-9.-]*\.[a-z]{2,}$/.test(dom)) return { ok: false, code: "invalid_input" };
  const settings = getGuardSettings(chatId, { db });
  if (action === "add" && !settings.allowlist.includes(dom)) {
    if (settings.allowlist.length >= 30) return { ok: false, code: "daily_limit" };
    settings.allowlist.push(dom);
  }
  if (action === "remove") settings.allowlist = settings.allowlist.filter((d) => d !== dom);
  guardRoot(db)[chatId] = settings;
  touch(db);
  return { ok: true, domain: dom, allowlist: settings.allowlist };
}
