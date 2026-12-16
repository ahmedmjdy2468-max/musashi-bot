/**
 * 🔱 MUSASHI BOT · core/navigation.js
 * نواة التنقّل التفاعلي: توجيه استجابات أزرار واتساب (quick_reply / single_select)
 * إلى أوامر حقيقية بدل أن تكون أزرار شكلية، مع سياق تنقّل لكل محادثة (رجوع / رئيسية).
 *
 * خريطة المعرفات (buttonId):
 *  - musashi:view:<id>            فتح قسم تفاعلي (بطاقة أزرار فرعية)
 *  - musashi:go:<encoded command> تنفيذ أمر حقيقي مباشرة (مثل: رصيدي)
 *  - musashi:back                 رجوع للقسم السابق
 *  - musashi:home                 الصفحة الرئيسية
 *  - ".<أمر> ..."                 أي زر قديم يستخدم أمراً كمعرف (مثل ".اوامر 14") يعمل الآن فعلياً
 */
import { IDENTITY } from "./theme.js";
import { normalizeCommandKey } from "./normalizeArabic.js";
import { quickReplyButton, singleSelectButton, sendInteractiveCard } from "../lib/interactive.js";

export const NAV_PREFIX = "musashi:";
export const NAV_HOME_ID = "musashi:home";
export const NAV_BACK_ID = "musashi:back";

const VIEW_TTL_MS = 30 * 60 * 1000;
const STACK_LIMIT = 12;

const navViews = new Map();
const navStacks = new Map();

const enc = (s) => encodeURIComponent(String(s));
const dec = (s) => {
  try { return decodeURIComponent(String(s)); } catch { return String(s); }
};

export const navCommandId = (command) => `${NAV_PREFIX}go:${enc(command)}`;
export const navViewId = (id) => `${NAV_PREFIX}view:${enc(id)}`;

export function registerNavView(id, def) {
  if (!id || !def) return;
  navViews.set(String(id), { ...def, id: String(id) });
}

export function getNavView(id) {
  return navViews.get(String(id)) || null;
}

export function listNavViews() {
  return [...navViews.values()];
}

function cleanupStacks(now = Date.now()) {
  for (const [chat, entry] of navStacks) {
    if (!entry || now - entry.at > VIEW_TTL_MS) navStacks.delete(chat);
  }
}

function stackFor(chat) {
  cleanupStacks();
  let entry = navStacks.get(chat);
  if (!entry) {
    entry = { stack: [], at: Date.now() };
    navStacks.set(chat, entry);
  }
  entry.at = Date.now();
  return entry.stack;
}

export function pushNavView(chat, id) {
  const stack = stackFor(chat);
  if (stack[stack.length - 1] !== id) stack.push(id);
  if (stack.length > STACK_LIMIT) stack.splice(0, stack.length - STACK_LIMIT);
}

export function popNavView(chat) {
  const stack = stackFor(chat);
  stack.pop();
  return stack[stack.length - 1] || null;
}

export function resetNav(chat) {
  navStacks.delete(chat);
}

function navKey(s) {
  return normalizeCommandKey(s) || String(s || "").trim().toLowerCase();
}

/**
 * تنفيذ أمر حقيقي بالبحث عنه في أوامر البوت المسجّلة ثم استدعاء الـ handler الخاص به
 * مع سياق مستنسخ يحمل body/text/args الصحيحة كما لو كتب المستخدم الأمر بنفسه.
 */
export async function dispatchCommandText(ctx, commandText, m) {
  const text = String(commandText || "").trim();
  if (!text) return false;

  const parts = text.split(/\s+/);
  const rawCmd = parts[0];
  const args = parts.slice(1);
  const prefix = typeof ctx?.prefix === "string" && ctx.prefix ? ctx.prefix : ".";
  const bot = ctx?.bot;
  const all = typeof bot?.getAllCommands === "function" ? bot.getAllCommands() : [];
  const wanted = navKey(rawCmd);

  const found = all.find((h) =>
    Array.isArray(h?.command) &&
    h.command.some((c) => navKey(c) === wanted) &&
    !(h.owner && !m?.isOwner) &&
    !(h.admin && !m?.isAdmin && !m?.isOwner)
  );

  if (!found) {
    await m?.reply?.(`❌ هذا الخيار غير متاح حالياً عبر الأزرار.\n> اكتب *${prefix}${text}* مباشرة بدلاً من ذلك.`);
    return false;
  }

  // meowsab يغلّف معالجات الأوامر المسجلة داخل كائن { execute, command, ... } غير قابل للاستدعاء،
  // بينما بعض الاختبارات تمرر دوالاً عارية — ندعم الشكلين معاً.
  const executeFn = typeof found === "function" ? found : found?.execute;
  if (typeof executeFn !== "function") {
    await m?.reply?.(`❌ هذا الخيار غير متاح حالياً عبر الأزرار.\n> اكتب *${prefix}${text}* مباشرة بدلاً من ذلك.`);
    return false;
  }

  const body = `${prefix}${text}`;
  const m2 = {
    ...m,
    body,
    text: args.join(" "),
    args,
    command: rawCmd,
    prefix,
    isButtonResponse: true,
    buttonId: m?.buttonId,
  };

  await executeFn(m2, {
    conn: ctx?.conn,
    bot,
    command: rawCmd,
    prefix,
    text: args.join(" "),
    args,
    isOwner: Boolean(m?.isOwner),
    isAdmin: Boolean(m?.isAdmin),
    isGroup: Boolean(m?.isGroup),
    isSubBot: bot?.isSubBot === true,
  });
  return true;
}

export function formatNavBody(view, prefix = ".") {
  const lines = [
    `╭─┰─┰─╼ ${view.icon || "✨"} *${view.title}* ╾─┰─┰─╮`,
    `│ ${view.intro || "اختر من الأزرار بالأسفل، أو اكتب الأمر مباشرة:"}`,
    `│`,
  ];
  for (const a of view.actions || []) {
    lines.push(`│ 🔹 *${prefix}${a.command}*${a.desc ? ` — ${a.desc}` : ""}`);
  }
  lines.push(
    `│`,
    `│ 🔙 استخدم زر *رجوع* للقسم السابق، أو *الرئيسية* للقائمة الكاملة.`,
    `╰─┰─┰─╼ ${IDENTITY.signature} ╾─┰─┰─╯`
  );
  return lines.join("\n");
}

export async function sendNavCard(conn, chat, view, m, prefix = ".") {
  const actions = Array.isArray(view.actions) ? view.actions : [];
  const buttons = [];

  for (const a of actions.slice(0, 3)) {
    buttons.push(quickReplyButton(a.label || `${prefix}${a.command}`, navCommandId(a.command)));
  }
  const extras = actions.slice(3);
  if (extras.length) {
    buttons.push(
      singleSelectButton("📜 بقية الأوامر", [
        {
          title: `${view.icon || "✨"} ${view.title}`.slice(0, 24),
          rows: extras.map((a) => ({
            title: String(a.label || `${prefix}${a.command}`).slice(0, 24),
            description: String(a.desc || `${prefix}${a.command}`).slice(0, 60),
            id: navCommandId(a.command),
          })),
        },
      ])
    );
  }
  buttons.push(quickReplyButton("🔙 رجوع", NAV_BACK_ID), quickReplyButton("🏠 الرئيسية", NAV_HOME_ID));

  const body = formatNavBody(view, prefix);
  await sendInteractiveCard(
    conn,
    chat,
    {
      title: `${view.icon || "✨"} ${view.title}`.slice(0, 40),
      body,
      footer: IDENTITY.signature,
      image: view.image || null,
      buttons,
      mentions: [m?.sender].filter(Boolean),
    },
    m
  );
}

async function openNavView(m, ctx, viewId, { push = true } = {}) {
  const view = getNavView(viewId);
  if (!view) return false;
  const chat = m?.chat || m?.sender;
  if (push) pushNavView(chat, viewId);
  const prefix = typeof ctx?.prefix === "string" && ctx.prefix ? ctx.prefix : ".";
  await sendNavCard(ctx?.conn, chat, view, m, prefix);
  return true;
}

async function openHome(m, ctx) {
  const chat = m?.chat || m?.sender;
  resetNav(chat);
  const dispatched = await dispatchCommandText(ctx, "اوامر", m);
  if (!dispatched) {
    await m?.reply?.("🏠 القائمة الرئيسية: اكتب *.اوامر* لعرض كل الأقسام.");
  }
  return true;
}

/**
 * المعالج المركزي لاستجابات الأزرار — يُستدعى من before hook قبل تفسير الأوامر.
 * يعيد true إذا استُهلكت الرسالة (زر معروف)، وfalse إذا لم تكن رسالة زر تابعة لنا.
 */
export async function handleButtonResponse(m, ctx = {}) {
  if (!m?.isButtonResponse || typeof m.buttonId !== "string" || !m.buttonId) return false;
  const id = m.buttonId;
  const chat = m?.chat || m?.sender;

  try {
    if (id === NAV_HOME_ID) return await openHome(m, ctx);

    if (id === NAV_BACK_ID) {
      const prev = popNavView(chat);
      if (prev && getNavView(prev)) {
        await openNavView(m, ctx, prev, { push: false });
        return true;
      }
      return await openHome(m, ctx);
    }

    if (id.startsWith(`${NAV_PREFIX}view:`)) {
      const viewId = dec(id.slice(NAV_PREFIX.length + 5));
      if (!getNavView(viewId)) {
        await m?.reply?.("⚠️ هذا القسم لم يعد متاحاً. اكتب *.اوامر* للقائمة الرئيسية.");
        return true;
      }
      await openNavView(m, ctx, viewId, { push: true });
      return true;
    }

    if (id.startsWith(`${NAV_PREFIX}go:`)) {
      const commandText = dec(id.slice(NAV_PREFIX.length + 3));
      if (!commandText) return true;
      await dispatchCommandText(ctx, commandText, m);
      return true;
    }

    const legacy = id.match(/^[./!](\S.*)$/);
    if (legacy) {
      // نرد دائماً على الأزرار القديمة (توجيه أو تنفيذ) — الرسالة مُستهلَكة لمنع معالجة مزدوجة.
      await dispatchCommandText(ctx, legacy[1], m);
      return true;
    }

    return false;
  } catch (err) {
    // تشخيص ميداني: نعرض سبباً مختصراً بالعربية (بدون أي أسرار أو مسارات) حتى يسهل الإبلاغ عن أي خطأ مستقبلي.
    console.error("[MUSASHI][navigation.js]", err?.stack || err?.message || err);
    const reason = String(err?.message || err || "").replace(/\s+/g, " ").trim().slice(0, 80);
    try { await m?.reply?.(`⚠️ تعذّر تنفيذ هذا الزر الآن، أعد المحاولة أو اكتب الأمر نصيًا.${reason ? `\n> 🔍 السبب: ${reason}` : ""}`); } catch {}
    return true;
  }
}

/**
 * الأقسام التفاعلية الافتراضية — أزرار حقيقية تنفّذ أوامر موجودة فعلاً في البوت.
 */
export const DEFAULT_NAV_VIEWS = [
  {
    id: "bank",
    icon: "💰",
    title: "البنك والمحفظة",
    intro: "إدارة رصيدك ومشترياتك وتحويلاتك في متجر الإمبراطورية.",
    actions: [
      { label: "💵 رصيدي", command: "رصيدي", desc: "خزنتك الكاملة" },
      { label: "🛍️ المتجر", command: "المتجر", desc: "عناصر نادرة ودروع" },
      { label: "🎁 مكافأة اليوم", command: "يومي", desc: "استلم مكافأتك" },
      { label: "🔁 تحويل مون", command: "تحويل_مون", desc: "حوالة لصديق" },
      { label: "🔥 سلسلتي", command: "سلسلة", desc: "سلسلة نشاطك اليومي" },
      { label: "🥷 سرقة", command: "سرقة", desc: "مغامرة محفوفة بالمخاطر" },
      { label: "💼 وظائف", command: "وظائف", desc: "وظيفة براتب يومي" },
      { label: "💰 راتب", command: "راتب", desc: "استلم راتبك اليومي" },
      { label: "🏦 قرض", command: "قرض", desc: "اقترض وسدّد بفائدة 10%" },
      { label: "🏆 الأغنياء", command: "الأغنياء", desc: "أغنى محاربي الإمبراطورية" },
    ],
  },
  {
    id: "gacha",
    icon: "🎴",
    title: "شخصيات الأنمي",
    intro: "اسحب شخصياتك، تابع الضمانات، وأدر مجموعتك.",
    actions: [
      { label: "🎴 سحب", command: "سحب", desc: "سحب فردي" },
      { label: "✨ سحب 10x", command: "سحب10", desc: "سحب عشري بخصم" },
      { label: "🚪 بوابات السحب", command: "بوابات_السحب", desc: "التصنيفات والأسعار" },
      { label: "🗂️ شخصياتي", command: "شخصياتي", desc: "مجموعتك الكاملة" },
      { label: "📜 سجل السحوبات", command: "سجل_السحب", desc: "آخر سحوباتك" },
      { label: "🎗️ حالة الضمان", command: "حالة_السحب", desc: "الرحمة والبتي" },
    ],
  },
  {
    id: "games",
    icon: "🎮",
    title: "الألعاب والترفيه",
    intro: "ألعاب ومسابقات بجوائز حقيقية من خزنة البوت.",
    actions: [
      { label: "🏁 مسابقة", command: "مسابقه", desc: "مسابقة سريعة" },
      { label: "❌⭕ اكس أو أو", command: "اكس", desc: "لعبة XO" },
      { label: "🐍 سلم وثعبان", command: "سلم", desc: "الصعود للقمة" },
      { label: "🧩 لغز", command: "لغز", desc: "ألغاز وتحديات" },
      { label: "♟️ شطرنج", command: "شطرنج", desc: "مواجهة ذكية" },
      { label: "🏆 بطولة", command: "بطولة", desc: "بطولات المجموعة" },
      { label: "🏆 ترتيب الألعاب", command: "ترتيب_الألعاب", desc: "أبطال هذه المحادثة" },
    ],
  },
  {
    id: "quests",
    icon: "📜",
    title: "المهام اليومية",
    intro: "أنجز مهامك اليومية واستلم مكافآتك.",
    actions: [
      { label: "📜 مهامي", command: "مهامي", desc: "مهام اليوم" },
      { label: "✅ استلام", command: "استلام", desc: "استلم جوائزك" },
    ],
  },
  {
    id: "profile",
    icon: "👤",
    title: "الملف الشخصي",
    intro: "بطاقتك، إنجازاتك، ومكانك بين المحاربين.",
    actions: [
      { label: "👤 بروفايل", command: "بروفايل", desc: "بطاقتك الشخصية" },
      { label: "🎖️ إنجازاتي", command: "انجازاتي", desc: "سجل إنجازاتك" },
      { label: "🥋 ترتيب الساموراي", command: "ترتيب_الساموراي", desc: "لوحة الشرف" },
      { label: "💵 رصيدي", command: "رصيدي", desc: "خزنتك الكاملة" },
    ],
  },
  {
    id: "manga",
    icon: "📖",
    title: "مكتبة المانجا",
    intro: "بحث وقراءة وتحميل المانجا والمانهوا من MangaDex.",
    actions: [
      { label: "📖 مكتبة المانجا", command: "مانجا", desc: "القائمة الرئيسية" },
      { label: "🔥 الأكثر شعبية", command: "مانجا شعبية", desc: "الأعمال الأكثر متابعة" },
      { label: "🆕 الجديدة", command: "مانجا جديدة", desc: "آخر الإصدارات" },
      { label: "📚 مكتبتي", command: "مكتبتي", desc: "مفضلتك ومتابعاتك" },
      { label: "📖 متابعة القراءة", command: "متابعة_القراءة", desc: "أكمل من حيث توقفت" },
      { label: "🌙 الوضع الليلي", command: "وضع_ليلي", desc: "تعتيم صفحات القراءة" },
    ],
  },
];

for (const view of DEFAULT_NAV_VIEWS) {
  registerNavView(view.id, view);
}
