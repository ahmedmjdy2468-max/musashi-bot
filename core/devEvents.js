/**
 * 🎪 MUSASHI BOT · core/devEvents.js
 * نظام الفعاليات الديناميكية (RPG Overhaul — المرحلة 6).
 * يديره المطور بالكامل من لوحة الأوامر دون تعديل كود:
 *   أنواع الفعاليات العشرة:
 *   1) كود_سري     — تلميحات كود سرّي، أول من يحل يحصل على كود جائزة
 *   2) صيد_شخصية   — صيد شخصية مخفية، الفائز جائزة
 *   3) بطولة       — بطولة MUSASHI (ترتيب وجوائز، مع رسوم دخول اختيارية)
 *   4) زعيم        — زعيم أسطوري، مكافآت حسب المساهمة
 *   5) سحب_محدود   — بانر مؤقت بشخصيات خاصة
 *   6) كنز         — تلميحات متتابعة للوصول للجائزة
 *   7) دخول        — مكافآت متدرجة حسب أيام المشاركة
 *   8) مطور        — منح جوائز للاعبين/مجموعة بإرادة المطور
 *   9) مهام_جماعية — هدف مشترك، مكافأة عند الاكتمال
 *  10) تصنيف_موسمي — منافسة ترتيب موسمي بجوائز نهاية الموسم
 *
 * - الحالة في global.db.devEvents (مستديمة في UltraDB).
 * - المشاركة والجوائز عبر withLock لمنع التكرار.
 */

import crypto from "node:crypto";
import { withLock } from "./locks.js";
import { recordTransaction } from "./transactions.js";
import { earnCookies, spendCookies } from "./economy.js";
import { grantGachaTickets } from "./gacha.js";

export const DEV_EVENT_TYPES = Object.freeze({
  كود_سري:     { key: "كود_سري",     icon: "🗝️", desc: "تلميح كود سرّي — أول من يحل اللغز يحصل على كود جائزة" },
  صيد_شخصية:   { key: "صيد_شخصية",   icon: "🎯", desc: "صيد شخصية أو عنصر مخفي — الفائز يحصل على جائزة" },
  بطولة:       { key: "بطولة",       icon: "🏆", desc: "بطولة MUSASHI — مواجهات بين اللاعبين بجوائز للمراكز الأولى" },
  زعيم:        { key: "زعيم",        icon: "👹", desc: "زعيم أسطوري — المكافآت توزع حسب مساهمة كل لاعب" },
  سحب_محدود:   { key: "سحب_محدود",   icon: "⏳", desc: "بانر مؤقت بشخصيات خاصة لفترة محدودة" },
  كنز:         { key: "كنز",         icon: "💎", desc: "تلميحات متتابعة — حل الألغاز للوصول إلى الجائزة" },
  دخول:        { key: "دخول",        icon: "📅", desc: "مكافآت متدرجة حسب أيام تسجيل الدخول خلال الفعالية" },
  مطور:        { key: "مطور",        icon: "🛠️", desc: "منح جوائز خاصة للاعبين أو مجموعة بإرادة المطور" },
  مهام_جماعية: { key: "مهام_جماعية", icon: "🤝", desc: "هدف مشترك — عند اكتماله يحصل المشاركون على المكافآت" },
  تصنيف_موسمي: { key: "تصنيف_موسمي", icon: "🌍", desc: "منافسة ترتيب موسمي بجوائز نهاية الموسم" },
});

const MAX_EVENTS = 50;
const MAX_PARTICIPANTS = 2000;
const MAX_LOG = 300;

function ensureEventsStore() {
  if (!global.db) global.db = {};
  if (!global.db.devEvents || typeof global.db.devEvents !== "object") {
    global.db.devEvents = { active: {}, ended: {}, log: [] };
  }
  const store = global.db.devEvents;
  if (!store.active || typeof store.active !== "object") store.active = {};
  if (!store.ended || typeof store.ended !== "object") store.ended = {};
  if (!Array.isArray(store.log)) store.log = [];
  return store;
}

function newEventId() {
  return `EV-${crypto.randomBytes(3).toString("hex").toUpperCase()}`;
}

export function getActiveEvents() {
  return Object.values(ensureEventsStore().active);
}

export function getActiveEventByKey(typeKey) {
  return ensureEventsStore().active[typeKey] || null;
}

export function getEventById(id) {
  const store = ensureEventsStore();
  return store.active[id] || store.ended[id] || null;
}

export function recentEventLog(limit = 10) {
  return ensureEventsStore().log.slice(-Math.max(1, Math.min(limit, MAX_LOG))).reverse();
}

/**
 * إنشاء فعالية جديدة (من أوامر المطور).
 * @param {object} opts { type, title, description, prizes:[{place, reward:{kind,amount,...}}],
 *                        createdBy, endsAt, entryFee, secretHint, secretAnswer, targetCount, chatJid }
 */
export async function createDevEvent(opts = {}) {
  const type = DEV_EVENT_TYPES[opts.type]?.key || null;
  if (!type) {
    return { ok: false, error: `❌ نوع فعالية غير معروف. الأنواع المتاحة:\n${Object.values(DEV_EVENT_TYPES).map((t) => `${t.icon} *${t.key}* — ${t.desc}`).join("\n")}` };
  }
  const { locked, result } = await withLock(`devevent:create:${type}`, () => {
    const store = ensureEventsStore();
    if (store.active[type]) {
      return { ok: false, error: `⚠️ توجد فعالية *${type}* نشطة بالفعل (المعرّف: ${store.active[type].id}). أنهِها أولاً عبر *.انهاء_فعالية ${type}*"`.replace('"', "") };
    }
    if (Object.keys(store.active).length >= MAX_EVENTS) {
      return { ok: false, error: "⚠️ وصلت الحد الأقصى للفعاليات المخزنة." };
    }
    const id = newEventId();
    const ev = {
      id,
      type,
      title: String(opts.title || DEV_EVENT_TYPES[type].desc).slice(0, 80),
      description: String(opts.description || "").slice(0, 200),
      createdBy: String(opts.createdBy || ""),
      createdAt: Date.now(),
      endsAt: Number(opts.endsAt) || 0,
      entryFee: Math.max(0, Math.floor(Number(opts.entryFee) || 0)),
      secretHint: String(opts.secretHint || "").slice(0, 200),
      secretAnswer: String(opts.secretAnswer || "").trim(),
      targetCount: Math.max(0, Math.floor(Number(opts.targetCount) || 0)),
      progress: 0,
      prizes: Array.isArray(opts.prizes) ? opts.prizes.slice(0, 10) : [],
      participants: {}, // jid → {joinedAt, contributions, claimedDays:[], solved:false}
      chatJid: opts.chatJid ? String(opts.chatJid) : null,
      ended: false,
    };
    store.active[type] = ev;
    store.log.push({ at: Date.now(), action: "create", id, type, by: opts.createdBy || "" });
    global.db?.touch?.();
    try { global.db?.flushSync?.(); } catch {}
    return { ok: true, event: ev };
  });
  if (locked) return { ok: false, error: "⏳ جاري تعديل فعاليات، انتظر لحظة." };
  return result;
}

/** إنهاء فعالية (إعلان النتائج على المطور). */
export async function endDevEvent(typeKey, { by = "", declareWinners = true } = {}) {
  const { locked, result } = await withLock(`devevent:create:${typeKey}`, () => {
    const store = ensureEventsStore();
    const ev = store.active[typeKey];
    if (!ev) return { ok: false, error: `❌ لا توجد فعالية نشطة من نوع *${typeKey}*.` };
    ev.ended = true;
    ev.endedAt = Date.now();
    delete store.active[typeKey];
    store.ended[ev.id] = ev;
    store.log.push({ at: Date.now(), action: "end", id: ev.id, type: typeKey, by });

    let winners = [];
    if (declareWinners) {
      const ranked = rankParticipants(ev);
      winners = ranked.slice(0, Math.max(1, ev.prizes.length || 3)).map((p, i) => ({
        place: i + 1,
        jid: p.jid,
        contributions: p.contributions,
      }));
    }
    global.db?.touch?.();
    try { global.db?.flushSync?.(); } catch {}
    return { ok: true, event: ev, participants: Object.keys(ev.participants).length, winners };
  });
  if (locked) return { ok: false, error: "⏳ جاري تعديل فعاليات، انتظر لحظة." };
  return result;
}

function rankParticipants(ev) {
  return Object.entries(ev.participants)
    .map(([jid, p]) => ({ jid, contributions: Number(p.contributions || 0), joinedAt: p.joinedAt }))
    .sort((a, b) => b.contributions - a.contributions || a.joinedAt - b.joinedAt);
}

/** انضمام لاعب لفعالية (مع رسوم الدخول إن وجدت). */
export async function joinDevEvent(jid, typeKey, { now = Date.now(), chatJid = null } = {}) {
  const { locked, result } = await withLock(`devevent:join:${typeKey}`, () => {
    const store = ensureEventsStore();
    const ev = store.active[typeKey];
    if (!ev) return { ok: false, error: `❌ لا توجد فعالية نشطة من نوع *${typeKey}*. اطلب من المطور إنشاء واحدة عبر *.انشاء_فعالية*.` };
    if (ev.endsAt && now > ev.endsAt) return { ok: false, error: `⛔ الفعالية *${ev.title}* انتهت.` };
    if (ev.chatJid && chatJid && String(chatJid) !== String(ev.chatJid)) {
      return { ok: false, error: "🔒 هذه الفعالية في مجموعة محددة فقط." };
    }
    if (Object.keys(ev.participants).length >= MAX_PARTICIPANTS) {
      return { ok: false, error: "🏁 وصلت الفعالية الحد الأقصى للمشاركين." };
    }
    if (ev.participants[jid]) {
      return { ok: false, error: `✅ أنت مشارك بالفعل في *${ev.title}*.` };
    }
    if (ev.entryFee > 0) {
      const pay = spendCookies(jid, ev.entryFee, { type: "event_entry", note: `رسوم دخول: ${ev.title}` });
      if (!pay.ok) {
        return { ok: false, error: `🍪 رسوم الدخول *${ev.entryFee}* كوكيز ورصيدك غير كافٍ (${pay.error || ""}).` };
      }
    }
    ev.participants[jid] = { joinedAt: now, contributions: 0, claimedDays: [], solved: false };
    global.db?.touch?.();
    return { ok: true, event: ev, feePaid: ev.entryFee };
  });
  if (locked) return { ok: false, error: "⏳ جاري تسجيل المشاركين، انتظر لحظة." };
  return result;
}

/** تسجيل مساهمة/نقاط لاعب في فعالية (صيد، زعيم، مهام جماعية، تصنيف...). */
export async function contributeDevEvent(jid, typeKey, amount = 1) {
  const amt = Math.max(0, Math.floor(Number(amount) || 0));
  const { locked, result } = await withLock(`devevent:join:${typeKey}`, () => {
    const store = ensureEventsStore();
    const ev = store.active[typeKey];
    if (!ev) return { ok: false, error: "لا توجد فعالية نشطة من هذا النوع." };
    const p = ev.participants[jid];
    if (!p) return { ok: false, error: "أنت لست مشاركاً في هذه الفعالية. انضم أولاً: *.مشاركة " + typeKey + "*".replace(typeKey, typeKey) };
    p.contributions += amt;
    if (ev.type === "مهام_جماعية" && ev.targetCount > 0) {
      ev.progress = Math.min(ev.targetCount, ev.progress + amt);
    }
    global.db?.touch?.();
    return { ok: true, contributions: p.contributions, progress: ev.progress, target: ev.targetCount };
  });
  if (locked) return { ok: false, error: "⏳ جاري تحديث التقدم، انتظر لحظة." };
  return result;
}

/** محاولة حل لغز الفعالية (كود_سري أو كنز) — أول من يحل يفوز. */
export async function solveDevEvent(jid, typeKey, answer, { now = Date.now() } = {}) {
  const norm = (s) => String(s || "").trim().replace(/\s+/g, " ").toLowerCase();
  const { locked, result } = await withLock(`devevent:join:${typeKey}`, () => {
    const store = ensureEventsStore();
    const ev = store.active[typeKey];
    if (!ev) return { ok: false, error: "لا توجد فعالية نشطة من هذا النوع." };
    if (!ev.secretAnswer) return { ok: false, error: "هذه الفعالية لا تحتوي لغزاً." };
    const p = ev.participants[jid];
    if (!p) return { ok: false, error: "انضم للفعالية أولاً: *.مشاركة " + typeKey + "*" };
    if (p.solved) return { ok: false, error: "✅ سبق أن حللت لغز هذه الفعالية!" };
    if (norm(answer) !== norm(ev.secretAnswer)) {
      return { ok: false, error: "❌ إجابة خاطئة — حاول مرة أخرى!" };
    }
    p.solved = true;
    p.contributions += 1000; // أول من يحل يتصدر الترتيب
    global.db?.touch?.();
    return { ok: true, event: ev, firstSolver: Object.values(ev.participants).filter((x) => x.solved).length === 1 };
  });
  if (locked) return { ok: false, error: "⏳ جاري التحقق من الإجابات، انتظر لحظة." };
  return result;
}

/** تسجيل دخول يومي لفعالية الدخول المتدرجة. */
export async function claimEventDailyLogin(jid, typeKey, { now = Date.now() } = {}) {
  const day = new Date(now).toISOString().slice(0, 10);
  const { locked, result } = await withLock(`devevent:join:${typeKey}`, async () => {
    const store = ensureEventsStore();
    const ev = store.active[typeKey];
    if (!ev) return { ok: false, error: "لا توجد فعالية نشطة من هذا النوع." };
    const p = ev.participants[jid];
    if (!p) return { ok: false, error: "انضم للفعالية أولاً: *.مشاركة دخول*" };
    if (p.claimedDays.includes(day)) {
      return { ok: false, error: "✅ سجّلت دخولك اليوم — عد غداً!" };
    }
    p.claimedDays.push(day);
    const dayIndex = p.claimedDays.length;
    // مكافأة متدرجة: 100 + 50×(اليوم-1) كوكيز، وكل 3 أيام تذكرة سحب
    const cookies = 100 + 50 * (dayIndex - 1);
    const pay = earnCookies(jid, cookies, { type: "event_login", note: `فعالية ${ev.title} — اليوم ${dayIndex}` });
    let ticket = null;
    if (dayIndex % 3 === 0) {
      ticket = grantGachaTickets(jid, 1);
    }
    p.contributions += 10;
    recordTransaction(jid, { type: "event_login", direction: "in", amount: cookies, counterparty: ev.id, note: `تسجيل دخول يوم ${dayIndex}` });
    global.db?.touch?.();
    return { ok: true, day: dayIndex, cookies, ticket: ticket?.granted || 0, totalDays: p.claimedDays.length };
  });
  if (locked) return { ok: false, error: "⏳ جاري تسجيل الدخولات، انتظر لحظة." };
  return result;
}

/** منح جوائز نهاية فعالية حسب الترتيب (من أوامر المطور). */
export async function distributeEventPrizes(typeKey, { by = "", rewards = null } = {}) {
  const { locked, result } = await withLock(`devevent:create:${typeKey}`, async () => {
    const store = ensureEventsStore();
    // قد تكون الفعالية انتهت للتو — نبحث في النهايات أيضاً (الأحدث أولاً)
    let ev = store.active[typeKey];
    if (!ev) {
      const ended = Object.values(store.ended).filter((e) => e.type === typeKey).sort((a, b) => (b.endedAt || 0) - (a.endedAt || 0));
      ev = ended[0] || null;
    }
    if (!ev) return { ok: false, error: `❌ لا توجد فعالية من نوع *${typeKey}*.`, locked: false };

    const prizes = Array.isArray(rewards) && rewards.length ? rewards : ev.prizes;
    if (!prizes.length) return { ok: false, error: "❌ لم تُحدد جوائز لهذه الفعالية." };

    const ranked = rankParticipants(ev);
    if (!ranked.length) return { ok: false, error: "❌ لا يوجد مشاركون في الفعالية." };

    const payouts = [];
    for (let i = 0; i < Math.min(prizes.length, ranked.length); i++) {
      const prize = prizes[i];
      const winner = ranked[i];
      const cookies = Math.max(0, Math.floor(Number(prize?.reward?.cookies || prize?.cookies || prize?.amount || 0)));
      const tickets = Math.max(0, Math.floor(Number(prize?.reward?.tickets || prize?.tickets || 0)));
      let granted = { cookies: 0, tickets: 0 };
      if (cookies > 0) {
        const r = earnCookies(winner.jid, cookies, { type: "event_prize", note: `جائزة المركز ${i + 1} — ${ev.title}` });
        granted.cookies = r.ok ? cookies : 0;
      }
      if (tickets > 0) {
        const r = grantGachaTickets(winner.jid, tickets);
        granted.tickets = r.ok ? r.granted : 0;
      }
      payouts.push({ place: i + 1, jid: winner.jid, ...granted });
      recordTransaction(winner.jid, {
        type: "event_prize",
        direction: "in",
        amount: granted.cookies,
        counterparty: ev.id,
        note: `المركز ${i + 1} في ${ev.title}`,
      });
    }
    ev.prizesDistributed = true;
    store.log.push({ at: Date.now(), action: "distribute", id: ev.id, by });
    global.db?.touch?.();
    try { global.db?.flushSync?.(); } catch {}
    return { ok: true, event: ev, payouts };
  });
  if (locked === true) return { ok: false, error: "⏳ جاري توزيع الجوائز، انتظر لحظة." };
  return result;
}

/** عرض حالة فعالية (نص عربي). */
export function formatEventStatus(ev) {
  const meta = DEV_EVENT_TYPES[ev.type];
  const lines = [
    `┃${meta?.icon || "🎪"}19 〘 ${ev.title} 〙`,
    `┃ 🆔 المعرف: *${ev.id}* · النوع: *${ev.type}*`,
    ev.description ? `┃ 📋 ${ev.description}` : "",
    ev.secretHint ? `┃ 🗝️ التلميح: *${ev.secretHint}*` : "",
    ev.entryFee > 0 ? `┃ 💰 رسوم الدخول: *${ev.entryFee}* كوكيز` : "",
    ev.targetCount > 0 ? `┃ 🎯 الهدف الجماعي: *${ev.progress}/${ev.targetCount}*` : "",
    ev.endsAt ? `┃ ⏳ ينتهي بعد: *${Math.max(0, Math.ceil((ev.endsAt - Date.now()) / HOUR_MS))}* ساعة` : "",
    `┃ 👥 المشاركون: *${Object.keys(ev.participants).length}*`,
    ev.prizes.length ? `┃ 🎁 الجوائز: ${ev.prizes.map((p, i) => `م${i + 1}: ${describePrize(p)}`).join(" · ")}` : "",
  ];
  return lines.filter(Boolean).join("\n");
}

const HOUR_MS = 3_600_000;

function describePrize(p) {
  const bits = [];
  const cookies = Number(p?.reward?.cookies || p?.cookies || p?.amount || 0);
  const tickets = Number(p?.reward?.tickets || p?.tickets || 0);
  if (cookies) bits.push(`${cookies} كوكيز`);
  if (tickets) bits.push(`${tickets} تذكرة`);
  return bits.join(" + ") || "—";
}
