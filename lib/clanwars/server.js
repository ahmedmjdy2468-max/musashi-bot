/**
 * ⚔️ MUSASHI BOT · lib/clanwars/server.js
 * مصنع معالج HTTP لقتالات العشائر — بلا تبعيات (قابل للاختبار والمعاينة):
 *   GET  /clanwars                  → صفحة الساحة (عشائر + أسلحة؛ ?tab=gacha يُحوَّل للغاتشا الرسمية)
 *   GET  /api/clanwars/state?t=     → حالة موقّعة
 *   POST /api/clanwars/action       → {token, action, payload, idempotencyKey}
 * أمان: تحقق توكن محقون (في البوت verifyWebToken من bankWeb)، حد معدل
 * لكل مستخدم، سقف حجم جسم، منع تكرار عبر idempotencyKey في المحرك،
 * لا يُقبل أي معرّف مستخدم من العميل — الهوية من التوكن فقط.
 */
const MAX_BODY = 16 * 1024;
const RATE_LIMIT = 40, RATE_WINDOW_MS = 60_000;
const JID_RE = /^\d{6,20}@s\.whatsapp\.net$/;
import { UNIFIED_ACTIONS } from "./unified.js";
import { canonicalGachaPath } from "../gachaWebShared.js";
import { injectBuildVersion, NO_STORE_HEADERS, INLINE_PAGE_CSP } from "../buildVersion.js";
const ACTIONS = UNIFIED_ACTIONS;

export function createClanWarsHandler({ engine, service = null, verifyToken, pageHtml, allowStandaloneCreate = false }) {
  const hits = new Map(); // jid -> [timestamps]
  function rateOk(jid, now = Date.now()) {
    const arr = (hits.get(jid) || []).filter((t) => now - t < RATE_WINDOW_MS);
    if (arr.length >= RATE_LIMIT) { hits.set(jid, arr); return false; }
    arr.push(now); hits.set(jid, arr);
    if (hits.size > 5000) for (const [k, v] of hits) if (!v.length || now - v[v.length - 1] > RATE_WINDOW_MS) hits.delete(k);
    return true;
  }
  function sendJson(res, status, payload) {
    if (res.headersSent) { try { res.end(); } catch {} return; }
    res.writeHead(status, { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff" });
    res.end(JSON.stringify(payload));
  }
  function auth(tokenRaw) {
    const token = verifyToken(String(tokenRaw || ""));
    if (!token?.ok) return null;
    const jid = token.payload?.u;
    return jid && JID_RE.test(jid) ? jid : null;
  }
  async function readBody(req) {
    const chunks = []; let size = 0;
    for await (const chunk of req) { size += chunk.length; if (size > MAX_BODY) throw new Error("too-large"); chunks.push(chunk); }
    return Buffer.concat(chunks).toString("utf8");
  }
  function dispatch(jid, action, p, idempotencyKey) {
    if (!p || typeof p !== "object" || Array.isArray(p)) p = {};
    const eng = typeof engine === "function" ? engine() : engine;
    switch (action) {
      case "challenge": return eng.challenge(jid, p.target, { startsInMs: p.startsInMs, idempotencyKey });
      case "accept": return eng.respondChallenge(jid, true, { idempotencyKey });
      case "decline": return eng.respondChallenge(jid, false, { idempotencyKey });
      case "attack": return eng.attack(jid, p.skill, { idempotencyKey });
      case "donate": return eng.donate(jid, p.amount, { idempotencyKey });
      case "upgrade": return eng.upgrade(jid, p.building, { idempotencyKey });
      case "gear": return eng.buyGear(jid, p.kind, p.item, { idempotencyKey });
      case "officer": return eng.setOfficer(jid, p.targetJid, p.promote !== false);
      case "create": return allowStandaloneCreate ? eng.createClan(jid, p.name) : { ok: false, error: "أنشئ عشيرتك من واتساب: .عشيرة انشاء <اسم>" };
      case "join": return allowStandaloneCreate ? eng.joinClan(jid, p.target) : { ok: false, error: "انضم من واتساب: .عشيرة انضمام <اسم>" };
      default: return { ok: false, error: "عملية غير معروفة" };
    }
  }
  return async function handleClanWarsRequest(req, res, url, parts) {
    if (parts[0] === "clanwars" && (req.method === "GET" || req.method === "HEAD") && url.searchParams.get("tab") === "gacha") {
      // رابط قديم: الغاتشا رسميًا في /games/gacha فقط — تحويل مع حفظ t/c/u/n
      res.writeHead(302, { Location: canonicalGachaPath(url.searchParams), "Cache-Control": "no-store", "Referrer-Policy": "no-referrer" });
      return res.end();
    }
    if (parts[0] === "clanwars" && (req.method === "GET" || req.method === "HEAD")) {
      res.writeHead(200, {
        "Content-Type": "text/html; charset=utf-8", ...NO_STORE_HEADERS,
        "X-Content-Type-Options": "nosniff", "Referrer-Policy": "no-referrer",
        "Content-Security-Policy": INLINE_PAGE_CSP,
      });
      return res.end(injectBuildVersion(typeof pageHtml === "function" ? pageHtml() : pageHtml));
    }
    if (parts[0] === "api" && parts[1] === "clanwars" && parts[2] === "state" && req.method === "GET") {
      const jid = auth(url.searchParams.get("t"));
      if (!jid) return sendJson(res, 401, { ok: false, error: "رابط غير صالح أو منتهٍ — اطلب رابطًا جديدًا: .عشيرة ويب" });
      if (!rateOk(jid)) return sendJson(res, 429, { ok: false, error: "طلبات كثيرة — انتظر لحظة." });
      if (service) return sendJson(res, 200, service.state(jid));
      const eng = typeof engine === "function" ? engine() : engine;
      return sendJson(res, 200, eng.stateFor(jid));
    }
    if (parts[0] === "api" && parts[1] === "clanwars" && parts[2] === "action" && req.method === "POST") {
      let payload;
      try { payload = JSON.parse((await readBody(req)) || "{}"); }
      catch (e) { return sendJson(res, e.message === "too-large" ? 413 : 400, { ok: false, error: "طلب غير صالح" }); }
      const jid = auth(payload?.token);
      if (!jid) return sendJson(res, 401, { ok: false, error: "رابط غير صالح أو منتهٍ — اطلب رابطًا جديدًا: .عشيرة ويب" });
      if (!rateOk(jid)) return sendJson(res, 429, { ok: false, error: "عمليات كثيرة — انتظر لحظة." });
      const action = String(payload?.action || "");
      if (!ACTIONS.has(action)) return sendJson(res, 400, { ok: false, error: "عملية غير معروفة" });
      const idem = String(payload?.idempotencyKey || "").slice(0, 80);
      if (!idem) return sendJson(res, 400, { ok: false, error: "مفتاح منع تكرار مفقود" });
      const inner = (payload?.payload && typeof payload.payload === "object" && !Array.isArray(payload.payload)) ? payload.payload : {};
      const result = service ? await service.action(jid, action, inner, idem) : dispatch(jid, action, inner, idem);
      return sendJson(res, result.ok ? 200 : 400, result);
    }
    return sendJson(res, 404, { ok: false, error: "غير موجود" });
  };
}
