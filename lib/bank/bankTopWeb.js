/**
 * 🏦 MUSASHI BOT · lib/bank/bankTopWeb.js
 * ربط ويب البنك الجديد وقائمة top (lib/webgames/bank-top.html) بمسار التشغيل.
 * كان الملف يتيمًا: لا مسار يقدّمه ولا API يجيب نداءاته. هنا:
 *   GET  /bank            → bank-top.html (الصورة الذهبية كما هي)
 *   GET  /bank-classic    → bank.html القديمة (وظائف/متجر/هدايا — لا كسر)
 *   GET  /top             → bank-top.html?view=top
 *   GET  /api/bank/view   → accountView من bankCore
 *   POST /api/bank/op     → deposit/withdraw/savings/vault/loan/repay
 *   GET  /api/top?kind=   → buildTop (rich|power) + avatar لكل صف (رابط آمن أو null، بلا jid/رقم)
 * كل API خلف نفس توكن HMAC (verifyWebToken من lib/bankWeb.js) الذي تصدره
 * أوامر واتساب (.بنك) واللوحة الموحدة، والحساب من payload.u حصرًا —
 * لا يُقبل أي jid من العميل. العمليات داخل withLock وبمفتاح idempotency.
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { verifyWebToken } from "../bankWeb.js";
import { withLock } from "../../core/locks.js";
import {
  accountView, accrueSavingsInterest, deposit, withdraw, transferByTarget,
  savingsDeposit, savingsWithdraw, vaultLock, vaultWithdraw,
  takeLoan, repayLoan,
} from "./bankCore.js";
import { buildTop } from "./leaderboard.js";
import { getAvatarUrls, safeAvatarUrl } from "./avatars.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
export const BANK_TOP_PAGE = path.join(__dirname, "..", "webgames", "bank-top.html");
export const BANK_CLASSIC_PAGE = path.join(__dirname, "..", "webgames", "bank.html");
const MAX_BODY_BYTES = 16 * 1024;

function sendJson(res, status, obj) {
  const body = JSON.stringify(obj);
  res.writeHead(status, {
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "no-store",
    "X-Content-Type-Options": "nosniff",
  });
  res.end(body);
}

function servePage(res, file) {
  if (!fs.existsSync(file)) return sendJson(res, 404, { ok: false, error: "الصفحة غير موجودة" });
  res.writeHead(200, {
    "Content-Type": "text/html; charset=utf-8",
    "Cache-Control": "no-store",
    "X-Content-Type-Options": "nosniff",
  });
  return res.end(fs.readFileSync(file));
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let total = 0;
    req.on("data", (c) => {
      total += c.length;
      if (total > MAX_BODY_BYTES) { reject(new Error("body-too-large")); req.destroy(); return; }
      chunks.push(c);
    });
    req.on("end", () => resolve(Buffer.concat(chunks).toString("utf8")));
    req.on("error", reject);
  });
}

/** هوية الطالب من التوكن فقط. */
function authJid(url, body) {
  const token = url.searchParams.get("t") || body?.token || "";
  const check = verifyWebToken(token);
  if (!check.ok) return { ok: false, reason: check.reason };
  const jid = String(check.payload?.u || "");
  if (!/^\d{6,20}@s\.whatsapp\.net$/.test(jid)) return { ok: false, reason: "توكن بلا حساب صالح" };
  return { ok: true, jid };
}

const OPS = {
  deposit: (db, jid, amount, opts) => deposit(db, jid, amount, opts),
  withdraw: (db, jid, amount, opts) => withdraw(db, jid, amount, opts),
  savings_in: (db, jid, amount, opts) => savingsDeposit(db, jid, amount, opts),
  savings_out: (db, jid, amount, opts) => savingsWithdraw(db, jid, amount, opts),
  vault_lock: (db, jid, amount, opts, body) => vaultLock(db, jid, amount, Number(body?.days) || 14, opts),
  vault_out: (db, jid, _amount, opts, body) => vaultWithdraw(db, jid, { ...opts, breakEarly: body?.breakEarly === true }),
  loan: (db, jid, amount, opts, body) => takeLoan(db, jid, amount, Number(body?.days) || 14, opts),
  repay: (db, jid, amount, opts) => repayLoan(db, jid, amount, opts),
  // تحويل بـBank ID أو رقم هاتف — الهدف يُحلّ في الخادم، ولا رقم يعود للعميل
  transfer: (db, jid, amount, opts, body) => transferByTarget(db, jid, String(body?.to || ""), amount, opts),
};
export const BANK_TOP_ACTIONS = Object.freeze(Object.keys(OPS));

/**
 * معالج مسارات البنك/top. يُرجع true إن تولّى الطلب.
 * deps قابلة للحقن للاختبارات (db/lock) دون تشغيل البوت.
 */
export async function handleBankTopWebRequest(req, res, url, parts, deps = {}) {
  const db = deps.db ?? global.db;
  const lock = deps.withLock ?? withLock;
  const isPage = req.method === "GET" && parts.length === 1 &&
    ["bank", "bank-classic", "top"].includes(parts[0]);
  const isView = req.method === "GET" && parts.join("/") === "api/bank/view";
  const isOp = req.method === "POST" && parts.join("/") === "api/bank/op";
  const isTop = req.method === "GET" && parts.join("/") === "api/top";
  if (!isPage && !isView && !isOp && !isTop) return false;

  if (isPage) {
    if (parts[0] === "bank-classic") { servePage(res, BANK_CLASSIC_PAGE); return true; }
    servePage(res, BANK_TOP_PAGE); // /bank و /top — الصفحة تقرأ ?view=top بنفسها
    return true;
  }

  let body = null;
  if (isOp) {
    try { body = JSON.parse((await readBody(req)) || "{}"); }
    catch { sendJson(res, 400, { ok: false, error: "JSON غير صالح" }); return true; }
  }
  const auth = authJid(url, body);
  if (!auth.ok) { sendJson(res, 401, { ok: false, error: auth.reason }); return true; }
  if (!db || typeof db !== "object") { sendJson(res, 503, { ok: false, error: "قاعدة البيانات غير جاهزة" }); return true; }
  const jid = auth.jid;

  try {
    if (isView) {
      const view = await lock(`bank:${jid}`, () => {
        accrueSavingsInterest(db, jid);
        return accountView(db, jid);
      });
      sendJson(res, 200, { ok: true, ...view });
      return true;
    }
    if (isTop) {
      const kind = url.searchParams.get("kind") === "power" ? "power" : "rich";
      const limit = Math.min(50, Math.max(1, Number(url.searchParams.get("limit")) || 10));
      const top = buildTop(db, { kind, limit, me: jid });
      // صور واتساب بجانب الأسماء: رابط https آمن أو null (حرف بديل في الواجهة).
      // مهلة إجمالية لا تعلّق الطلب، وأي فشل صور لا يكسر الصدارة نفسها.
      // deps.getAvatarUrls قابلة للحقن للاختبار؛ الافتراضي avatars.js.
      let avatars = new Map();
      try {
        const fetchAvatars = deps.getAvatarUrls ?? getAvatarUrls;
        avatars = await fetchAvatars(top.rows.map((r) => r.jid), {
          conn: deps.conn,
          timeoutMs: deps.avatarTimeoutMs,
          totalTimeoutMs: deps.avatarTotalTimeoutMs ?? 4000,
        }) || new Map();
      } catch { avatars = new Map(); }
      const avatarOf = (row) => {
        const raw = avatars instanceof Map ? avatars.get(row.jid) : avatars?.[row.jid];
        // إعادة تحقق أخيرة قبل الخروج: https وبلا رقم كامل — وإلا null
        return safeAvatarUrl(raw, row.jid);
      };
      // لا نسرّب jid/رقم الآخرين للويب أبدًا — الاسم والترتيب والقيمة والصورة فقط
      sendJson(res, 200, {
        ok: true, kind, total: top.total,
        rows: top.rows.map((r) => ({
          rank: r.rank, name: r.name, value: r.value, medal: r.medal, level: r.level,
          avatar: avatarOf(r),
        })),
        me: top.me ? { rank: top.me.rank, value: top.me.value, inTop: top.me.inTop } : null,
      });
      return true;
    }
    // isOp
    const action = String(body?.action || "");
    const op = OPS[action];
    if (!op) { sendJson(res, 400, { ok: false, error: "عملية غير معروفة" }); return true; }
    const amount = body?.amount === "الكل" || body?.amount === "all" ? "الكل" : Number(body?.amount);
    const idemKey = typeof body?.idemKey === "string" && body.idemKey
      ? `web:${action}:${body.idemKey.slice(0, 80)}` : undefined;
    const result = await lock(`bank:${jid}`, () => {
      accrueSavingsInterest(db, jid);
      return op(db, jid, amount, { idemKey }, body);
    });
    sendJson(res, result?.ok ? 200 : 400, {
      ok: Boolean(result?.ok),
      message: result?.message || result?.error || "",
      error: result?.ok ? undefined : (result?.error || "تعذّرت العملية"),
      duplicate: result?.duplicate || undefined,
      view: result?.ok ? accountView(db, jid) : undefined,
    });
    return true;
  } catch (e) {
    console.error("[MUSASHI][bankTopWeb]", e?.stack || e);
    sendJson(res, 500, { ok: false, error: "تعذّر تنفيذ الطلب — لم يُخصم شيء" });
    return true;
  }
}
