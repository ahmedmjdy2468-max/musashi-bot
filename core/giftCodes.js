/**
 * 🎁 MUSASHI BOT · core/giftCodes.js
 * نظام أكواد الجوائز (RPG Overhaul — المرحلة 6).
 *
 * - الأكواد تُنشأ من جهة الخادم فقط عبر أوامر المطور (لا يمكن تزويرها من اللاعبين).
 * - الاستبدال يتم داخل قفل withLock على مفتاح الكود → منع تكرار المكافأة
 *   ومنع استغلال العمليات المتزامنة.
 * - كل استبدال يُسجَّل في usedBy[] + log[] داخل الكود نفسه.
 * - أنواع الجوائز: شخصية (بمعرّف أو ندرة) · سلاح · أموال · تذاكر غاتشا · مواد · مجموعة.
 * - لا حذف بيانات ولا تصفير أرصدة — الإضافة فقط.
 */

import crypto from "node:crypto";
import { withLock } from "./locks.js";
import { withIdentityLock, collectAliases, preferredUserJid } from "./identity.js";
import {
  giftAttemptState, recordGiftFailure, clearGiftFailures, giftLockMessage,
  GIFT_GLOBAL_KEY, giftChatKey, GIFT_CHAT_MAX_FAILS, GIFT_GLOBAL_MAX_FAILS, GIFT_BUDGET_LOCK_MS,
} from "./giftCodeRateLimit.js";
import { ensureUserRecord, syncUserRank } from "./samurai.js";
import { recordTransaction } from "./transactions.js";
import { earnCookies } from "./economy.js";
import {
  CHARACTER_POOL,
  RARITIES,
  pullCharacter,
  grantMaterials,
  grantStarDust,
  grantGachaTickets,
  getStoryPowerTier,
  POWER_TIER_LABELS,
} from "./gacha.js";
import { pullWeapon } from "./duels.js";

const CODE_RE = /^[A-Za-z0-9\u0600-\u06FF_-]{4,40}$/;
const MAX_USED_LOG = 500;

function ensureCodesStore() {
  if (!global.db) global.db = {};
  if (!global.db.giftCodes || typeof global.db.giftCodes !== "object") {
    global.db.giftCodes = {};
  }
  return global.db.giftCodes;
}

function normalizeCode(code) {
  return String(code || "").trim().replace(/\s+/g, "-").toUpperCase();
}

/** توليد كود عشوائي آمن بصيغة MUSASHI-XXXX-XXXX. */
export function generateGiftCodeString() {
  const bytes = crypto.randomBytes(4).toString("hex").toUpperCase();
  const bytes2 = crypto.randomBytes(4).toString("hex").toUpperCase();
  return `MUSASHI-${bytes}-${bytes2}`;
}

/** وصف عربي مبسّط للجائزة (للعرض في الرسائل). */
export function describeReward(reward = {}) {
  const parts = [];
  for (const r of Array.isArray(reward.bundle) ? reward.bundle : [reward]) {
    switch (r.kind) {
      case "character": {
        if (r.characterId) {
          const tpl = CHARACTER_POOL.find((c) => c.id === r.characterId);
          parts.push(tpl ? `🎴 شخصية: ${tpl.name} (${tpl.anime})` : `🎴 شخصية: ${r.characterId}`);
        } else {
          const rar = RARITIES[r.rarity]?.badge || "🎴";
          parts.push(`${rar} شخصية بندرة «${r.rarity}»${r.count > 1 ? ` ×${r.count}` : ""}`);
        }
        break;
      }
      case "weapon":
        parts.push(r.weaponId ? `🗡️ سلاح: ${r.weaponId}` : `🗡️ سلاح بندرة «${r.rarity || "عشوائي"}»${r.count > 1 ? ` ×${r.count}` : ""}`);
        break;
      case "cookies":
        parts.push(`🪙 ${Number(r.amount) || 0} مون`);
        break;
      case "tickets":
        parts.push(`🎫 ${Number(r.amount) || 0} تذكرة سحب`);
        break;
      case "materials": {
        const m = [];
        if (r.essence) m.push(`${r.essence} جوهر`);
        if (r.spiritStone) m.push(`${r.spiritStone} حجر روح`);
        if (r.dragonCore) m.push(`${r.dragonCore} نواة تنين`);
        parts.push(`💎 مواد تطوير: ${m.join(" + ") || "—"}`);
        break;
      }
      case "stardust":
        parts.push(`✨ ${Number(r.amount) || 0} غبار نجمي`);
        break;
      default:
        parts.push("❓ جائزة غير معروفة");
    }
  }
  return parts.join(" · ");
}

/** عدد صحيح ضمن نطاق — يرفض النصوص الأسّية والكسور والمصفوفات والبوليان. */
function isIntIn(value, min, max) {
  return typeof value === "number" && Number.isSafeInteger(value) && value >= min && value <= max;
}

function isValidReward(r) {
  if (!r || typeof r !== "object" || Array.isArray(r)) return false;
  const list = Array.isArray(r.bundle) ? r.bundle : [r];
  if (!list.length || list.length > 6) return false;
  for (const item of list) {
    if (!item || typeof item !== "object" || Array.isArray(item)) return false;
    switch (item.kind) {
      case "character":
        if (!item.characterId && !RARITIES[item.rarity]) return false;
        if (item.characterId && !CHARACTER_POOL.some((c) => c.id === item.characterId)) return false;
        if (item.count !== undefined && !isIntIn(item.count, 1, 10)) return false;
        break;
      case "weapon":
        if (!item.weaponId && !RARITIES[item.rarity]) return false;
        if (item.weaponId && (typeof item.weaponId !== "string" || item.weaponId.length > 64)) return false;
        if (item.count !== undefined && !isIntIn(item.count, 1, 10)) return false;
        break;
      case "cookies":
      case "tickets":
      case "stardust":
        if (!isIntIn(item.amount, 1, 1_000_000)) return false;
        break;
      case "materials": {
        const vals = [item.essence ?? 0, item.spiritStone ?? 0, item.dragonCore ?? 0];
        if (!vals.every((v) => isIntIn(v, 0, 10_000))) return false;
        if (!vals.some((v) => v > 0)) return false;
        break;
      }
      default:
        return false;
    }
  }
  return true;
}

/**
 * إنشاء كود جوائز (من أوامر المطور فقط).
 * @param {object} opts { code?, reward, maxUses=1, singleUser?, targets?, all, startsAt?, endsAt?, minLevel?, chatScope?, createdBy }
 */
export async function createGiftCode(opts = {}) {
  const custom = Boolean(opts.code);
  const code = normalizeCode(opts.code || generateGiftCodeString());
  if (!CODE_RE.test(code)) {
    return { ok: false, error: "❌ صيغة الكود غير صالحة (٤-٤٠ حرفاً: حروف وأرقام و- و_)." };
  }
  // كود مخصص قصير يُخمَّن بسهولة: حد أدنى 12 حرفاً مع حرف ورقم على الأقل
  if (custom && (code.length < 12 || !/[A-Z\u0600-\u06FF]/.test(code) || !/\d/.test(code))) {
    return { ok: false, error: "❌ الكود المخصص يجب أن يكون 12 حرفاً فأكثر ويجمع حرفاً ورقماً على الأقل، أو اتركه فارغاً لتوليد آمن." };
  }
  if (!isValidReward(opts.reward)) {
    return { ok: false, error: "❌ جائزة غير صالحة. الأنواع المتاحة: شخصية (characterId أو rarity) · سلاح (weaponId أو rarity) · أموال (amount) · تذاكر (amount) · مواد (essence/spiritStone/dragonCore) · غبار نجمي · مجموعة (bundle بحد 6)." };
  }

  const { locked, result } = await withLock(`giftcode:create:${code}`, () => {
    const store = ensureCodesStore();
    if (store[code]) return { ok: false, error: `❌ الكود *${code}* موجود بالفعل.` };

    const info = {
      code,
      createdAt: Date.now(),
      createdBy: String(opts.createdBy || ""),
      reward: opts.reward,
      rewardDesc: describeReward(opts.reward),
      maxUses: Math.max(1, Math.min(10_000, Math.floor(Number(opts.maxUses) || 1))),
      usedBy: [], // [{jid, at, summary}]
      singleUser: opts.singleUser ? String(opts.singleUser) : null,
      targets: Array.isArray(opts.targets) && opts.targets.length ? opts.targets.map(String) : null,
      all: Boolean(opts.all) || (!opts.singleUser && !(Array.isArray(opts.targets) && opts.targets.length)),
      startsAt: Number(opts.startsAt) || 0,
      endsAt: Number(opts.endsAt) || 0,
      minLevel: Math.max(0, Math.min(100, Math.floor(Number(opts.minLevel) || 0))),
      chatScope: opts.chatScope ? String(opts.chatScope) : null,
      cancelled: false,
      log: [{ at: Date.now(), action: "create", by: String(opts.createdBy || "") }],
    };
    store[code] = info;
    global.db?.touch?.();
    try { global.db?.flushSync?.(); } catch {}
    return { ok: true, code, info };
  });

  if (locked) return { ok: false, error: "⏳ جاري إنشاء كود آخر، انتظر لحظة." };
  return result;
}

/** إلغاء كود (من أوامر المطور فقط). */
export async function cancelGiftCode(code, by = "") {
  const norm = normalizeCode(code);
  const { locked, result } = await withLock(`giftcode:create:${norm}`, () => {
    const store = ensureCodesStore();
    const info = store[norm];
    if (!info) return { ok: false, error: `❌ لا يوجد كود باسم *${norm}*.` };
    if (info.cancelled) return { ok: false, error: `⚠️ الكود *${norm}* ملغى مسبقاً.` };
    info.cancelled = true;
    info.log.push({ at: Date.now(), action: "cancel", by: String(by) });
    global.db?.touch?.();
    try { global.db?.flushSync?.(); } catch {}
    return { ok: true, code: norm, uses: info.usedBy.length, maxUses: info.maxUses };
  });
  if (locked) return { ok: false, error: "⏳ جاري تعديل الكود، انتظر لحظة." };
  return result;
}

/** جلب كود محدد (للعرض). */
export function getGiftCode(code) {
  const norm = normalizeCode(code);
  return ensureCodesStore()[norm] || null;
}

/** قائمة الأكواد (ملخصات للعرض). */
export function listGiftCodes({ includeCancelled = false, limit = 15 } = {}) {
  const store = ensureCodesStore();
  const list = Object.values(store)
    .filter((c) => includeCancelled || !c.cancelled)
    .sort((a, b) => b.createdAt - a.createdAt)
    .slice(0, Math.max(1, Math.min(limit, 50)));
  return list.map((c) => ({
    code: c.code,
    rewardDesc: c.rewardDesc,
    used: c.usedBy.length,
    maxUses: c.maxUses,
    cancelled: c.cancelled,
    scope: c.singleUser ? "مستخدم واحد" : c.targets?.length ? "قائمة مستخدمين" : "عام",
    minLevel: c.minLevel,
    endsAt: c.endsAt,
  }));
}

/** سجل الاستبدالات لكود معين. */
export function getGiftCodeRedemptions(code, limit = 10) {
  const info = getGiftCode(code);
  if (!info) return [];
  return info.usedBy.slice(-Math.max(1, Math.min(limit, MAX_USED_LOG))).reverse();
}

async function grantOneReward(jid, item) {
  switch (item.kind) {
    case "character": {
      let charId = item.characterId || null;
      if (!charId) {
        const pool = CHARACTER_POOL.filter((c) => c.rarity === item.rarity);
        if (!pool.length) return { ok: false, error: `لا توجد شخصيات بندرة «${item.rarity}» في المجمع حالياً.` };
        const count = Math.max(1, Math.min(10, Number(item.count) || 1));
        const names = [];
        for (let i = 0; i < count; i++) {
          const pick = pool[Math.floor(Math.random() * pool.length)];
          const res = await pullCharacter(jid, { free: true, forceCharId: pick.id });
          if (!res.ok) return res;
          names.push(pick.name);
        }
        return { ok: true, summary: ` شخصية ${names.join(" · ")}` };
      }
      const tpl = CHARACTER_POOL.find((c) => c.id === charId);
      if (!tpl) return { ok: false, error: `لا توجد شخصية بالمعرّف ${charId}.` };
      const res = await pullCharacter(jid, { free: true, forceCharId: charId });
      if (!res.ok) return res;
      const tierLabel = POWER_TIER_LABELS[getStoryPowerTier(tpl)] || "";
      return { ok: true, summary: ` شخصية ${tpl.name} (${tpl.anime})${tierLabel ? ` — ${tierLabel}` : ""}` };
    }
    case "weapon": {
      const count = Math.max(1, Math.min(10, Number(item.count) || 1));
      const names = [];
      for (let i = 0; i < count; i++) {
        const res = await pullWeapon(jid, { free: true, forceWeaponId: item.weaponId || null });
        if (!res.ok) return res;
        names.push(res.weapon?.name || (item.weaponId || "سلاح"));
      }
      return { ok: true, summary: ` سلاح ${names.join(" · ")}` };
    }
    case "cookies": {
      const res = earnCookies(jid, item.amount, { type: "gift_code", note: "جائزة كود" });
      if (!res.ok) return res;
      return { ok: true, summary: ` +${res.amount} مون` };
    }
    case "tickets": {
      const res = grantGachaTickets(jid, item.amount);
      if (!res.ok) return res;
      return { ok: true, summary: ` +${res.granted} تذكرة سحب (الإجمالي ${res.total})` };
    }
    case "stardust": {
      const res = grantStarDust(jid, item.amount);
      return { ok: true, summary: ` +${item.amount} غبار نجمي`, res };
    }
    case "materials": {
      const res = grantMaterials(jid, {
        essence: Number(item.essence) || 0,
        spiritStone: Number(item.spiritStone) || 0,
        dragonCore: Number(item.dragonCore) || 0,
      });
      const bits = [];
      if (item.essence) bits.push(`${item.essence} جوهر`);
      if (item.spiritStone) bits.push(`${item.spiritStone} حجر روح`);
      if (item.dragonCore) bits.push(`${item.dragonCore} نواة تنين`);
      return { ok: true, summary: ` ${bits.join(" + ")}` };
    }
    default:
      return { ok: false, error: "نوع جائزة غير معروف." };
  }
}

/**
 * استبدال كود جوائز من اللاعب — داخل قفل الكود.
 * @returns {{ok:boolean, rewardDesc?:string, summary?:string, error?:string}}
 */
export async function redeemGiftCode(jid, code, { now = Date.now(), chatJid = null, aliases = [] } = {}) {
  const norm = normalizeCode(code);
  if (!norm) return { ok: false, error: "اكتب الكود بعد الأمر. مثال: *.استخدام_كود MUSASHI-GIFT-2026*" };
  // هوية قانونية من بدائل موثقة يمررها المستدعي فقط (مطابقة تامة، لا تخمين
  // برقم مشترك بين @lid و@s.whatsapp.net)؛ بلا بدائل تُستخدم الهوية كما وصلت
  // مجردة من لاحقة الجهاز.
  const aliasSet = new Set(collectAliases(null, [jid, ...aliases]).map((a) => a.replace(/:\d+@/, "@")));
  const canonical = preferredUserJid([...aliasSet])?.replace(/:\d+@/, "@") || String(jid || "");
  if (!canonical) return { ok: false, error: "تعذّر التحقق من هويتك، حاول مجدداً." };
  const GENERIC = "❌ الكود غير صالح أو غير متاح لحسابك. تأكد من كتابته بشكل صحيح.";

  // قفل تسلسلي لكل هوية حول الفحص والتنفيذ والتسجيل: انفجار متزامن بأكواد
  // مختلفة لا يتجاوز عدّاد الفشل، ثم قفل الكود داخله بترتيب ثابت.
  return withIdentityLock(`giftcode:user:${canonical}`, async () => {
    const chatKey = giftChatKey(chatJid);
    const budgets = [
      { key: canonical, opts: {} },
      ...(chatKey ? [{ key: chatKey, opts: { maxFails: GIFT_CHAT_MAX_FAILS } }] : []),
      { key: GIFT_GLOBAL_KEY, opts: { maxFails: GIFT_GLOBAL_MAX_FAILS } },
    ];
    for (const b of budgets) {
      const attempt = giftAttemptState(global.db, b.key, { now, ...b.opts });
      if (attempt.locked) return { ok: false, code: "gift_locked", error: giftLockMessage(attempt.retryAfterMs) };
    }
    const failAttempt = () => {
      let lockedState = null;
      for (const b of budgets) {
        const isUser = b.key === canonical;
        const state = recordGiftFailure(global.db, b.key, {
          now, ...b.opts,
          ...(isUser ? {} : { baseLockMs: GIFT_BUDGET_LOCK_MS, maxLockMs: GIFT_BUDGET_LOCK_MS }),
        });
        if (state.locked && !lockedState) lockedState = state;
      }
      return lockedState
        ? { ok: false, code: "gift_locked", error: giftLockMessage(lockedState.retryAfterMs) }
        : { ok: false, error: GENERIC };
    };
    // صيغة/طول غير صالحين: فشل محتسب برسالة عامة، بلا إعادة طباعة المدخل
    if (!CODE_RE.test(norm)) return failAttempt();

    const { locked, result } = await withLock(`giftcode:redeem:${norm}`, async () => {
      const store = ensureCodesStore();
      const info = store[norm];
      if (!info || info.cancelled) return failAttempt();
      if (info.startsAt && now < info.startsAt) return failAttempt();
      if (info.endsAt && now > info.endsAt) return failAttempt();
      if (!Array.isArray(info.usedBy)) info.usedBy = [];
      const usedMine = info.usedBy.some((u) => aliasSet.has(String(u.jid).replace(/:\d+@/, "@")));
      if (usedMine) return { ok: false, error: GENERIC };
      if (!Array.isArray(info.reservedBy)) info.reservedBy = [];
      const reservedOthers = info.reservedBy.filter((j) => !aliasSet.has(String(j).replace(/:\d+@/, "@")) && !info.usedBy.some((u) => u.jid === j)).length;
      if (info.usedBy.length + reservedOthers >= info.maxUses) return { ok: false, error: GENERIC };
      if (info.singleUser && !aliasSet.has(String(info.singleUser).replace(/:\d+@/, "@"))) return failAttempt();
      if (Array.isArray(info.targets) && info.targets.length
        && !info.targets.some((t) => aliasSet.has(String(t).replace(/:\d+@/, "@")))) return failAttempt();
      // قيد مجموعة بلا محادثة ممررة = رفض محتسب، لا تجاوز صامت
      if (info.chatScope && (!chatJid || String(chatJid) !== String(info.chatScope))) return failAttempt();

      if (info.minLevel > 0) {
        const user = ensureUserRecord(canonical);
        const rank = user ? syncUserRank(user) : { level: 1 };
        if ((rank.level || 1) < info.minLevel) return { ok: false, error: GENERIC };
      }

      const rewards = Array.isArray(info.reward?.bundle) ? info.reward.bundle : [info.reward];
      if (!rewards.length || rewards.some((item) => !item || typeof item !== "object")) {
        return { ok: false, error: "❌ جائزة هذا الكود تالفة — تواصل مع الإدارة." };
      }
      if (!info.granted || typeof info.granted !== "object" || Array.isArray(info.granted)) info.granted = {};
      // سجل تسليم سابق تحت بديل موثق آخر يُستكمل ولا يُعاد
      const grantedKey = Object.keys(info.granted).find((k) => aliasSet.has(k.replace(/:\d+@/, "@"))) || canonical;
      if (!info.granted[grantedKey] || typeof info.granted[grantedKey] !== "object") info.granted[grantedKey] = {};
      if (!info.reservedBy.some((j) => aliasSet.has(String(j).replace(/:\d+@/, "@")))) info.reservedBy.push(canonical);
      global.db?.touch?.();
      try { global.db?.flushSync?.(); } catch {}

      const summaries = [];
      for (let i = 0; i < rewards.length; i++) {
        const done = info.granted[grantedKey][i];
        if (done) { summaries.push(done); continue; }
        const res = await grantOneReward(canonical, rewards[i]);
        if (!res.ok) {
          info.log.push({ at: now, action: "fail", jid: canonical, error: String(res.error || "").slice(0, 100) });
          global.db?.touch?.();
          try { global.db?.flushSync?.(); } catch {}
          return { ok: false, error: res.error || "تعذّر تسليم الجائزة." };
        }
        info.granted[grantedKey][i] = String(res.summary || "").slice(0, 200);
        summaries.push(res.summary);
        global.db?.touch?.();
        try { global.db?.flushSync?.(); } catch {}
      }

      info.reservedBy = info.reservedBy.filter((j) => !aliasSet.has(String(j).replace(/:\d+@/, "@")));
      info.usedBy.push({ jid: canonical, at: now, summary: summaries.join(" ·").slice(0, 200) });
      if (info.log.length < MAX_USED_LOG) info.log.push({ at: now, action: "redeem", jid: canonical });
      recordTransaction(canonical, {
        type: "gift_code", direction: "in", amount: 0, counterparty: norm,
        note: `استبدال كود: ${summaries.join(" ·").slice(0, 100)}`, at: now,
      });
      clearGiftFailures(global.db, canonical);
      global.db?.touch?.();
      try { global.db?.flushSync?.(); } catch {}

      return {
        ok: true, code: norm, rewardDesc: info.rewardDesc,
        summary: summaries.join(" ·"), uses: info.usedBy.length, maxUses: info.maxUses,
      };
    });

    if (locked === true) return { ok: false, error: "⏳ جاري استبدال هذا الكود حالياً، أعد المحاولة بعد لحظات." };
    return result;
  });
}
