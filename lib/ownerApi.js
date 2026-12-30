/**
 * 🔱 MUSASHI BOT · lib/ownerApi.js
 * واجهة API داخلية للمالك فقط (/hive/api) — مستوحاة وظيفيًا من توثيق
 * meowsab (MIT) لكن بكود Musashi الأصلي وتصميم أمان مختلف:
 * - معطّلة افتراضيًا: لا تعمل إلا بـ OWNER_API_ENABLED=1 وسرّ قوي.
 * - كل مسار يتطلب سرّ المالك (ترويسة x-owner-api-secret أو Bearer).
 * - محلية افتراضيًا: طلبات عبر بروكسي/نفق تُرفض ما لم OWNER_API_ALLOW_REMOTE=1.
 * - لا مسار إقران/إضافة بوتات فرعية عبر HTTP أبدًا؛ إدارة الموجود فقط.
 * - أرقام الهواتف مقنّعة في الردود والسجلات، وحدّ معدل لكل عنوان.
 */
import { createHash, timingSafeEqual } from "node:crypto";
import { lookup } from "node:dns/promises";
import net from "node:net";
import { maskJid } from "../core/privacy.js";
import { createTelegramClient, telegramStatus } from "./telegram.js";

export const OWNER_API_BASE = "/hive/api";
const JID_RE = /^[\d-]+@(s\.whatsapp\.net|g\.us|lid)$/;
const MAX_TEXT = 10000;
const MAX_MEDIA_BYTES = 16 * 1024 * 1024;
const MAX_STICKER_BYTES = 2 * 1024 * 1024;

export const OWNER_API_ROUTES = [
  ["GET", "/all", "جدول المسارات المولّد", "لا شيء", "count, routes[]"],
  ["GET", "/user", "حساب البوت الرئيسي", "لا شيء", "name, id (مقنّع)"],
  ["GET", "/system/status", "حالة العملية والاتصال", "لا شيء", "user, wsState, uptime, memory"],
  ["GET", "/contacts/check", "فحص أرقام واتساب", "query numbers", "results[]"],
  ["GET", "/subs/list", "قائمة البوتات الفرعية الموجودة", "لا شيء", "count, max, full, stats, bots[]"],
  ["GET", "/subs/status", "حالة بوت فرعي موجود", "query key", "bot"],
  ["POST", "/subs/start", "تشغيل بوت فرعي موجود", "body key (اختياري)", "started"],
  ["POST", "/subs/stop", "إيقاف بوت فرعي موجود", "body key (اختياري)", "stopped"],
  ["DELETE", "/subs/remove", "حذف بوت فرعي موجود", "key أو all:true", "removed"],
  ["POST", "/subs/clear", "تنظيف بوتات فرعية منقطعة قديمة", "key?, hours?", "bots, removed, skipped"],
  ["POST", "/messages/send", "إرسال نص", "jid, text", "messageId"],
  ["POST", "/messages/send-image", "إرسال صورة من رابط", "jid, url, caption?", "messageId"],
  ["POST", "/messages/send-document", "إرسال مستند من رابط", "jid, url, fileName?, mimetype?", "messageId"],
  ["POST", "/messages/send-sticker", "إرسال ملصق من رابط أو base64", "jid, url|buffer", "messageId"],
  ["POST", "/messages/send-sticker-audio", "ملصق + صوت من رابطين", "jid, file, audio", "messageId"],
  ["POST", "/messages/read", "تعليم رسالة مقروءة", "jid, messageId, participant?", "message"],
  ["POST", "/messages/typing", "مؤشر كتابة", "jid, duration?", "message"],
  ["GET", "/groups/list", "مجموعات البوت", "لا شيء", "count, groups[]"],
  ["GET", "/groups/info", "بيانات مجموعة", "query jid", "group"],
  ["GET", "/groups/invite-code", "رابط دعوة مجموعة", "query jid", "inviteCode, inviteUrl"],
  ["POST", "/groups/create", "إنشاء مجموعة", "subject, participants[]", "group"],
  ["POST", "/groups/participants-add", "إضافة مشاركين", "jid, participants[]", "result"],
  ["POST", "/groups/participants-remove", "إزالة مشاركين", "jid, participants[]", "result"],
  ["POST", "/groups/participants-promote", "ترقية مشاركين", "jid, participants[]", "result"],
  ["POST", "/groups/participants-demote", "تنزيل مشاركين", "jid, participants[]", "result"],
  ["POST", "/groups/subject", "تغيير اسم مجموعة", "jid, subject", "message"],
  ["POST", "/groups/description", "تغيير وصف مجموعة", "jid, description", "message"],
  ["POST", "/groups/settings", "إعدادات مجموعة", "jid, announce?, restrict?", "message"],
  ["GET", "/telegram/status", "حالة تيليجرام", "لا شيء", "enabled, running"],
  ["POST", "/telegram/send", "إرسال نص تيليجرام", "chatId, text", "messageId"],
  ["POST", "/groups/leave", "مغادرة مجموعة", "jid", "message"],
].map(([method, path, summary, takes, returns]) => ({ method, path: OWNER_API_BASE + path, summary, takes, returns }));

function sendJson(res, status, body) {
  const data = JSON.stringify(body);
  res.writeHead(status, { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff" });
  res.end(data);
}
const fail = (res, status, error, extra = {}) => sendJson(res, status, { success: false, error, ...extra });
const ok = (res, body = {}) => sendJson(res, 200, { success: true, ...body });

function secretMatches(given, expected) {
  if (!given || !expected) return false;
  const a = createHash("sha256").update(String(given)).digest();
  const b = createHash("sha256").update(String(expected)).digest();
  return timingSafeEqual(a, b);
}
function isLoopback(addr) {
  const a = String(addr || "").replace(/^::ffff:/, "");
  return a === "127.0.0.1" || a === "::1" || a === "localhost";
}
export function validJid(jid, groupOnly = false) {
  const s = String(jid || "");
  if (!JID_RE.test(s)) return false;
  return groupOnly ? s.endsWith("@g.us") : true;
}
function participantsJids(list) {
  if (!Array.isArray(list) || !list.length || list.length > 100) return null;
  const out = list.map((p) => {
    const s = String(p || "").trim();
    return validJid(s) ? s : (/^\d{7,15}$/.test(s) ? `${s}@s.whatsapp.net` : null);
  });
  return out.every(Boolean) ? out : null;
}
function isPrivateIp(ip) {
  if (net.isIPv4(ip)) {
    const [a, b] = ip.split(".").map(Number);
    return a === 10 || a === 127 || a === 0 || (a === 172 && b >= 16 && b <= 31) ||
      (a === 192 && b === 168) || (a === 169 && b === 254) || a >= 224;
  }
  const s = ip.toLowerCase();
  return s === "::1" || s.startsWith("fe8") || s.startsWith("fe9") || s.startsWith("fea") || s.startsWith("feb") ||
    s.startsWith("fc") || s.startsWith("fd") || s.startsWith("::ffff:127.") || s.startsWith("::ffff:10.") || s.startsWith("::ffff:192.168.");
}
/** جلب وسائط آمن من SSRF: https فقط، عناوين عامة، إعادة توجيه معاد التحقق، حد حجم ومهلة. */
export async function fetchMediaSafe(rawUrl, maxBytes = MAX_MEDIA_BYTES, fetchImpl = fetch) {
  let url = new URL(String(rawUrl || ""));
  for (let hop = 0; hop <= 3; hop++) {
    if (url.protocol !== "https:") throw Object.assign(new Error("الرابط يجب أن يكون https"), { status: 400 });
    if (url.username || url.password) throw Object.assign(new Error("رابط غير صالح"), { status: 400 });
    const host = url.hostname.replace(/^\[|\]$/g, "");
    const addrs = net.isIP(host) ? [{ address: host }] : await lookup(host, { all: true });
    if (!addrs.length || addrs.some((a) => isPrivateIp(a.address))) {
      throw Object.assign(new Error("الرابط يشير لعنوان غير عام"), { status: 400 });
    }
    const ctl = new AbortController();
    const timer = setTimeout(() => ctl.abort(), 15000);
    let resp;
    try { resp = await fetchImpl(url, { redirect: "manual", signal: ctl.signal }); }
    finally { clearTimeout(timer); }
    if ([301, 302, 303, 307, 308].includes(resp.status)) {
      const loc = resp.headers.get("location");
      if (!loc || hop === 3) throw Object.assign(new Error("إعادة توجيه غير صالحة"), { status: 400 });
      url = new URL(loc, url); continue;
    }
    if (!resp.ok) throw Object.assign(new Error(`تعذر جلب الوسائط (${resp.status})`), { status: 502 });
    const len = Number(resp.headers.get("content-length") || 0);
    if (len > maxBytes) throw Object.assign(new Error("الوسائط أكبر من الحد"), { status: 413 });
    const buf = Buffer.from(await resp.arrayBuffer());
    if (buf.length > maxBytes) throw Object.assign(new Error("الوسائط أكبر من الحد"), { status: 413 });
    return { buffer: buf, mimetype: resp.headers.get("content-type") || undefined, url: url.href };
  }
  throw Object.assign(new Error("إعادة توجيه كثيرة"), { status: 400 });
}

async function readJson(req, maxBytes) {
  const chunks = []; let size = 0;
  for await (const chunk of req) {
    size += chunk.length;
    if (size > maxBytes) throw Object.assign(new Error("طلب كبير"), { status: 413 });
    chunks.push(chunk);
  }
  const raw = Buffer.concat(chunks).toString("utf8");
  if (!raw.trim()) return {};
  const parsed = JSON.parse(raw);
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) throw new Error("JSON غير صالح");
  return parsed;
}

function maskBot(entry) {
  const phone = String(entry?.phone || entry?.phoneNumber || "").replace(/\D/g, "");
  return {
    id: maskJid(entry?.id || phone), name: entry?.name && !/^\d+$/.test(String(entry.name)) ? String(entry.name).slice(0, 64) : "بوت فرعي",
    phone: phone ? maskJid(phone) : null, lid: entry?.lid ? maskJid(entry.lid) : null,
    connected: Boolean(entry?.connected), messages: Number(entry?.messages || 0),
    startedAt: entry?.started || entry?.startedAt || null,
  };
}
function groupSummary(g) {
  return { id: g.id, subject: g.subject || "", size: g.size ?? g.participants?.length ?? 0, announce: Boolean(g.announce), restrict: Boolean(g.restrict) };
}
function groupInfo(g) {
  return { ...groupSummary(g), desc: g.desc || "", owner: g.owner ? maskJid(g.owner) : null,
    participants: (g.participants || []).map((p) => ({ id: maskJid(p.id), admin: p.admin || null })) };
}

export function createOwnerApiHandler(deps = {}) {
  const env = deps.env || process.env;
  const getSock = deps.getSock || (() => global.__musashiSock);
  const getSubs = deps.getSubs || (() => global.subBots);
  const fetchMedia = deps.fetchMedia || ((u, max) => fetchMediaSafe(u, max, deps.fetchImpl));
  const audit = deps.audit || ((line) => console.log(`[owner-api] ${line}`));
  const buckets = new Map();

  return async function handleOwnerApiRequest(req, res, url) {
    const path = url.pathname;
    if (!path.startsWith(OWNER_API_BASE + "/") && path !== OWNER_API_BASE) return false;
    const sub = path.slice(OWNER_API_BASE.length) || "/";
    const route = OWNER_API_ROUTES.find((r) => r.method === req.method && r.path === path);
    // معطّلة افتراضيًا: لا تكشف وجودها أصلًا
    const enabled = String(env.OWNER_API_ENABLED || "") === "1";
    const secret = String(env.OWNER_API_SECRET || "");
    if (!enabled || secret.length < 16) { fail(res, 404, "غير موجود"); return true; }
    // محلية افتراضيًا: النفق/البروكسي يضيف ترويسات توجيه
    const forwarded = req.headers["x-forwarded-for"] || req.headers["cf-connecting-ip"];
    if (String(env.OWNER_API_ALLOW_REMOTE || "") !== "1" && (forwarded || !isLoopback(req.socket?.remoteAddress))) {
      audit(`${req.method} ${sub} 403 remote`); fail(res, 403, "API المالك محلية فقط"); return true;
    }
    const given = req.headers["x-owner-api-secret"] || String(req.headers.authorization || "").replace(/^Bearer\s+/i, "");
    if (!secretMatches(given, secret)) { audit(`${req.method} ${sub} 401`); fail(res, 401, "غير مصرّح"); return true; }
    const ip = String(req.socket?.remoteAddress || "local");
    const now = Date.now();
    const bucket = (buckets.get(ip) || []).filter((t) => now - t < 60000);
    if (bucket.length >= 60) { fail(res, 429, "طلبات كثيرة — انتظر دقيقة"); return true; }
    bucket.push(now); buckets.set(ip, bucket);
    if (!route) { fail(res, 404, "مسار غير موجود"); return true; }
    audit(`${req.method} ${sub}`);

    let body = {};
    if (["POST", "DELETE", "PUT", "PATCH"].includes(req.method)) {
      try { body = await readJson(req, sub.includes("sticker") ? 4 * 1024 * 1024 : 256 * 1024); }
      catch (e) { fail(res, e.status || 400, e.message || "JSON غير صالح"); return true; }
    }
    const sock = getSock();
    const needSock = () => {
      if (!sock || typeof sock.sendMessage !== "function") { fail(res, 503, "البوت الرئيسي غير متصل", { sent: false }); return false; }
      return true;
    };
    const subs = getSubs();
    const subEntries = () => (Array.isArray(subs?.list?.()) ? subs.list() : []);
    const findSub = (key) => {
      const k = String(key || "").replace(/\D/g, "") || String(key || "");
      return subEntries().find((b) => [b.id, b.phone, b.phoneNumber, b.lid].some((v) =>
        String(v || "") === String(key) || String(v || "").replace(/\D/g, "") === k)) || null;
    };
    try {
      if (sub === "/telegram/status") return ok(res, telegramStatus(env)), true;
      if (sub === "/telegram/send") {
        const chatId = body.chatId; const text = String(body.text || "");
        if (chatId == null || !text || text.length > 4096) { fail(res, 400, "chatId أو text غير صالح"); return true; }
        const tg = deps.telegram || createTelegramClient({ env, fetchImpl: deps.fetchImpl });
        if (!tg.enabled) { fail(res, 503, "تيليجرام غير مهيأ: TELEGRAM_BOT_TOKEN فارغ"); return true; }
        const sent = await tg.sendMessage(chatId, text);
        return ok(res, { message: "تم الإرسال", messageId: sent?.message_id ?? null }), true;
      }
      if (sub === "/all") return ok(res, { count: OWNER_API_ROUTES.length, routes: OWNER_API_ROUTES }), true;
      if (sub === "/user") {
        if (!needSock()) return true;
        return ok(res, { name: sock.user?.name || "MUSASHI", id: maskJid(sock.user?.id) }), true;
      }
      if (sub === "/system/status") {
        const mem = process.memoryUsage();
        return ok(res, { user: sock?.user ? { id: maskJid(sock.user.id), name: sock.user.name || null } : null,
          wsState: sock?.ws?.readyState ?? (sock?.user ? 1 : 0), uptime: process.uptime(),
          memory: { rss: mem.rss, heapUsed: mem.heapUsed } }), true;
      }
      if (sub === "/contacts/check") {
        if (!needSock()) return true;
        const numbers = String(url.searchParams.get("numbers") || "").split(",").map((n) => n.replace(/\D/g, "")).filter(Boolean);
        if (!numbers.length || numbers.length > 50 || numbers.some((n) => n.length < 7 || n.length > 15)) { fail(res, 400, "أرقام غير صالحة"); return true; }
        const found = await sock.onWhatsApp(...numbers);
        const byNum = new Map((found || []).map((r) => [String(r.jid || "").split("@")[0], r]));
        return ok(res, { results: numbers.map((n) => ({ exists: Boolean(byNum.get(n)?.exists), jid: maskJid(`${n}@s.whatsapp.net`) })) }), true;
      }
      if (sub.startsWith("/subs/")) {
        if (!subs || typeof subs.list !== "function") { fail(res, 503, "البوتات الفرعية غير مهيأة"); return true; }
        if (sub === "/subs/list") {
          const bots = subEntries().map(maskBot);
          const rawMax = Number(subs.max ?? subs.limit ?? env.SUB_BOTS_MAX ?? 60);
          const max = Number.isFinite(rawMax) && rawMax > 0 ? Math.floor(rawMax) : 60;
          const full = bots.length >= max;
          const stats = { total: bots.length, connected: bots.filter((b) => b.connected).length,
            stopped: bots.filter((b) => !b.connected).length, messages: bots.reduce((s, b) => s + b.messages, 0),
            max, full };
          return ok(res, { count: bots.length, max, full, stats, bots }), true;
        }
        if (sub === "/subs/status") {
          const bot = findSub(url.searchParams.get("key"));
          if (!bot) { fail(res, 404, "بوت فرعي غير معروف"); return true; }
          return ok(res, { bot: maskBot(bot) }), true;
        }
        if (sub === "/subs/clear") {
          const hours = Math.min(24 * 365, Math.max(0, Number(body.hours ?? 24) || 0));
          const cutoff = Date.now() - hours * 3600000;
          const candidates = body.key ? [findSub(body.key)].filter(Boolean) : subEntries();
          // التنظيف للمنقطع القديم فقط: متصل أو حديث يُتخطى ولا يُحذف أبدًا من clear.
          const targets = candidates.filter((b) => !b.connected
            && (!b.started || new Date(b.started).getTime() < cutoff));
          let removed = 0;
          for (const t of targets) { await subs.remove?.(t.id); removed++; }
          return ok(res, { bots: subEntries().length, removed, skipped: candidates.length - targets.length }), true;
        }
        const all = body.all === true || (sub !== "/subs/remove" && !body.key && !url.searchParams.get("key"));
        const targets = all ? subEntries() : [findSub(body.key || url.searchParams.get("key"))].filter(Boolean);
        if (!targets.length) { fail(res, 404, "بوت فرعي غير معروف"); return true; }
        if (sub === "/subs/start") {
          let started = 0;
          for (const t of targets) {
            if (t.connected) { if (!all) { fail(res, 409, "البوت الفرعي متصل أصلًا"); return true; } continue; }
            const bot = subs.get?.(t.id);
            if (!bot || typeof bot.start !== "function") { fail(res, 409, "لا يمكن تشغيل هذا البوت الفرعي من API"); return true; }
            await bot.start(typeof subs.ver_ === "function" ? await subs.ver_() : undefined); started++;
          }
          return ok(res, { started }), true;
        }
        if (sub === "/subs/stop") {
          let stopped = 0;
          for (const t of targets) {
            const bot = subs.get?.(t.id);
            if (bot?.cleanup) await bot.cleanup(); else if (bot?.stop) await bot.stop(); else continue;
            stopped++;
          }
          return ok(res, { stopped }), true;
        }
        if (sub === "/subs/remove") {
          let removed = 0;
          for (const t of targets) { await subs.remove?.(t.id); removed++; }
          return ok(res, { removed }), true;
        }
      }
      if (sub.startsWith("/messages/")) {
        if (!needSock()) return true;
        const jid = String(body.jid || "");
        if (!validJid(jid)) { fail(res, 400, "jid غير صالح"); return true; }
        const send = async (content) => {
          try { const r = await sock.sendMessage(jid, content); return ok(res, { message: "تم الإرسال", messageId: r?.key?.id || null }), true; }
          catch (e) {
            const closed = /closed|not connected|connection/i.test(String(e?.message || e));
            return fail(res, closed ? 503 : 500, closed ? "المقبس مغلق" : "فشل الإرسال", { sent: false, code: e?.code || null }), true;
          }
        };
        if (sub === "/messages/send") {
          const text = String(body.text || "");
          if (!text || text.length > MAX_TEXT) { fail(res, 400, "نص غير صالح"); return true; }
          return send({ text });
        }
        if (sub === "/messages/send-image") {
          const m = await fetchMedia(body.url, MAX_MEDIA_BYTES);
          return send({ image: m.buffer, caption: body.caption ? String(body.caption).slice(0, 1024) : undefined, mimetype: m.mimetype });
        }
        if (sub === "/messages/send-document") {
          const m = await fetchMedia(body.url, MAX_MEDIA_BYTES);
          return send({ document: m.buffer, fileName: String(body.fileName || "document").slice(0, 128),
            mimetype: String(body.mimetype || m.mimetype || "application/octet-stream").slice(0, 128) });
        }
        if (sub === "/messages/send-sticker" || sub === "/messages/send-sticker-audio") {
          let buffer;
          if (body.buffer) {
            buffer = Buffer.from(String(body.buffer), "base64");
            if (!buffer.length || buffer.length > MAX_STICKER_BYTES) { fail(res, 400, "ملصق غير صالح أو كبير"); return true; }
          } else buffer = (await fetchMedia(body.url || body.file, MAX_STICKER_BYTES)).buffer;
          const sent = await sock.sendMessage(jid, { sticker: buffer }).catch((e) => { throw e; });
          if (sub === "/messages/send-sticker-audio") {
            const a = await fetchMedia(body.audio, MAX_MEDIA_BYTES);
            await sock.sendMessage(jid, { audio: a.buffer, mimetype: a.mimetype || "audio/mpeg" });
          }
          return ok(res, { message: "تم الإرسال", messageId: sent?.key?.id || null }), true;
        }
        if (sub === "/messages/read") {
          if (!body.messageId) { fail(res, 400, "messageId مطلوب"); return true; }
          await sock.readMessages([{ remoteJid: jid, id: String(body.messageId),
            participant: validJid(body.participant) ? body.participant : undefined }]);
          return ok(res, { message: "تم التعليم كمقروء" }), true;
        }
        if (sub === "/messages/typing") {
          const duration = Math.min(10000, Math.max(0, Number(body.duration ?? 3000) || 0));
          await sock.sendPresenceUpdate("composing", jid);
          setTimeout(() => sock.sendPresenceUpdate("paused", jid).catch(() => {}), duration).unref?.();
          return ok(res, { message: "جارٍ الكتابة", duration }), true;
        }
      }
      if (sub.startsWith("/groups/")) {
        if (!needSock()) return true;
        if (sub === "/groups/list") {
          const fetched = await sock.groupFetchAllParticipating();
          const list = Array.isArray(fetched) ? fetched : Object.values(fetched || {});
          return ok(res, { count: list.length, groups: list.map(groupSummary) }), true;
        }
        if (sub === "/groups/create") {
          const subject = String(body.subject || "").trim();
          const parts = participantsJids(body.participants);
          if (!subject || subject.length > 100 || !parts) { fail(res, 400, "subject أو participants غير صالحة"); return true; }
          const g = await sock.groupCreate(subject, parts);
          return ok(res, { group: groupInfo(g) }), true;
        }
        const jid = String(body.jid || url.searchParams.get("jid") || "");
        if (!validJid(jid, true)) { fail(res, 400, "jid مجموعة غير صالح"); return true; }
        if (sub === "/groups/info") return ok(res, { group: groupInfo(await sock.groupMetadata(jid)) }), true;
        if (sub === "/groups/invite-code") {
          const code = await sock.groupInviteCode(jid);
          return ok(res, { jid, inviteCode: code, inviteUrl: `https://chat.whatsapp.com/${code}` }), true;
        }
        if (sub.startsWith("/groups/participants-")) {
          const parts = participantsJids(body.participants);
          if (!parts) { fail(res, 400, "participants غير صالحة"); return true; }
          const action = sub.split("-").pop();
          const result = await sock.groupParticipantsUpdate(jid, parts, action);
          return ok(res, { result: (result || []).map((r) => ({ jid: maskJid(r.jid), status: r.status })) }), true;
        }
        if (sub === "/groups/subject") {
          const s = String(body.subject || "").trim();
          if (!s || s.length > 100) { fail(res, 400, "subject غير صالح"); return true; }
          await sock.groupUpdateSubject(jid, s); return ok(res, { message: "تم تغيير الاسم" }), true;
        }
        if (sub === "/groups/description") {
          await sock.groupUpdateDescription(jid, String(body.description || "").slice(0, 512));
          return ok(res, { message: "تم تغيير الوصف" }), true;
        }
        if (sub === "/groups/settings") {
          if (body.announce !== undefined) await sock.groupSettingUpdate(jid, body.announce ? "announcement" : "not_announcement");
          if (body.restrict !== undefined) await sock.groupSettingUpdate(jid, body.restrict ? "locked" : "unlocked");
          return ok(res, { message: "تم تحديث الإعدادات" }), true;
        }
        if (sub === "/groups/leave") { await sock.groupLeave(jid); return ok(res, { message: "تمت المغادرة" }), true; }
      }
      fail(res, 404, "مسار غير موجود"); return true;
    } catch (e) {
      audit(`${req.method} ${sub} ${e.status || 500}`);
      fail(res, e.status || 500, e.status ? e.message : "خطأ داخلي في API المالك");
      return true;
    }
  };
}

const defaultHandler = createOwnerApiHandler();
export function handleOwnerApiRequest(req, res, url) { return defaultHandler(req, res, url); }
