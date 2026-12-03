/**
 * 🔱 MUSASHI BOT · modules/auto/02-nav-buttons.js
 * before hook: يعترض استجابات أزرار واتساب (m.isButtonResponse) قبل تفسير الأوامر
 * ويوجّهها عبر نواة التنقّل core/navigation.js — يجعل كل زر ينفّذ أمراً حقيقياً.
 *
 * 🆕 تحسين إضافي (إصلاح أقسام القائمة التي لا تُفتح عند الضغط):
 * بعض إصدارات واتساب ترسل اختيار صفوف القائمة (single_select) بأشكال لا يلتقطها
 * المُفسّر الأساسي (الذي يقرأ حقل id فقط):
 *   - paramsJson: {"id": "..."}              ← الشكل المعروف
 *   - paramsJson: {"selectedId": "..."}      ← إصدارات أحدث
 *   - paramsJson: {"selected_row_id": "..."} ← إصدارات أخرى
 *   - أو نص الصف فقط (display_text/body.text) دون أي معرّف
 * هذا الهوك يستخرج المعرّف من كل الأشكال، وإن لم يجد معرّفاً إلا نص الصف
 * فإنه يطابقه مع عناوين أقسام القائمة الرسمية (.اوامر) وينفّذ القسم المطابق.
 */
import { handleButtonResponse, formatNavBody, sendNavCard, NAV_PREFIX, pushNavView, registerNavView } from "../../core/navigation.js";
import { CATEGORIES, buildMenuSections, collectCommandsByCategory } from "../system/menu.js";

/** يزيل الإيموجي والرموز ويوحّد المسافات — لمقارنة عناوين الصفوف بأمان */
function stripDecor(s) {
  return String(s || "")
    .replace(/[\u{1F000}-\u{1FAFF}\u{2600}-\u{27BF}\u{2B00}-\u{2BFF}\u{2190}-\u{21FF}\u{2300}-\u{23FF}\u{FE0F}\u{200D}]/gu, "")
    .replace(/\s+/g, " ")
    .trim();
}

/** فهرس عناوين صفوف قائمة .اوامر → معرّف الصف (يُبنى من نفس مصدر القائمة تماماً) */
let _rowIndex = null;
function menuRowIndex() {
  if (_rowIndex) return _rowIndex;
  try {
    const grouped = new Map(CATEGORIES.map((c) => [c.key, [{ __stub: true }]]));
    const sections = buildMenuSections(CATEGORIES, grouped, ".");
    const rows = [];
    for (const sec of sections) {
      for (const r of sec.rows || []) {
        if (r && r.title && r.id) rows.push({ title: r.title, id: r.id });
      }
    }
    _rowIndex = rows;
  } catch {
    _rowIndex = [];
  }
  return _rowIndex;
}

/** يقرأ paramsJson من استجابة الـ native flow إن وُجد */
function flowParams(raw) {
  const nf = raw?.interactiveResponseMessage?.nativeFlowResponseMessage;
  if (nf && typeof nf.paramsJson === "string" && nf.paramsJson) {
    try { return JSON.parse(nf.paramsJson); } catch { return null; }
  }
  return null;
}

/** يستخرج معرّف الزر/الصف من كل الأشكال المعروفة لاستجابات واتساب */
function extractRowId(m) {
  const raw = m?.raw?.message || m?.message;
  if (!raw) return null;
  const p = flowParams(raw);
  const candidates = [
    p?.id,
    p?.selectedId,
    p?.selected_row_id,
    p?.rowId,
    raw.buttonsResponseMessage?.selectedButtonId,
    raw.listResponseMessage?.singleSelectReply?.selectedRowId,
    raw.templateButtonReplyMessage?.selectedId,
  ];
  for (const c of candidates) {
    if (typeof c === "string" && c.trim()) return c.trim();
  }
  return null;
}

/** يجمع نصوص استجابة الضغط (display_text / displayText / جسم الرسالة) */
function responseTexts(m) {
  const raw = m?.raw?.message || {};
  const out = [];
  const p = flowParams(raw);
  if (p?.display_text) out.push(p.display_text);
  if (p?.displayText) out.push(p.displayText);
  const bt = raw.interactiveResponseMessage?.body?.text;
  if (bt) out.push(bt);
  if (m?.body) out.push(m.body);
  if (m?.text) out.push(m.text);
  return out.map(stripDecor).filter(Boolean);
}

/** يطابق نص الصف مع عناوين أقسام القائمة الرسمية ويعيد معرّف الصف المطابق */
function matchRowByTitle(m) {
  if (!m?.quoted) return null; // فقط عند الاقتباس — سياق قائمة حقيقية وليس محادثة عادية
  const texts = responseTexts(m);
  if (!texts.length) return null;
  for (const row of menuRowIndex()) {
    const t = stripDecor(row.title);
    if (t && texts.includes(t)) return row.id;
  }
  return null;
}

/** يفك معرّف عرض قسم الفئة (musashi:view:cat%3A<key>) ويعيد مفتاح الفئة أو null */
function catKeyFromNavId(id) {
  if (typeof id !== "string" || !id.startsWith(`${NAV_PREFIX}view:`)) return null;
  try {
    const payload = decodeURIComponent(id.slice(NAV_PREFIX.length + 5));
    return payload.startsWith("cat:") ? payload.slice(4) : null;
  } catch {
    return null;
  }
}

/** يبني عرض قسم فئة ديناميكياً حسب صلاحيات الضاغِط (مالك/مشرف) لحظة الضغط */
function categoryView(catKey, ctx, m) {
  const cat = CATEGORIES.find((c) => c.key === catKey);
  const bot = ctx?.bot;
  if (!cat || !bot || typeof bot.getAllCommands !== "function") return null;
  const isOwnerUser = Boolean(m?.isOwner);
  const items = collectCommandsByCategory(bot, {
    isOwnerUser,
    isAdminUser: Boolean(m?.isAdmin || isOwnerUser),
    isSubBot: Boolean(bot?.isSubBot),
  }).get(catKey) || [];
  const actions = items.map((it) => {
    const usage = String(it.usage || it.cmd || "").trim();
    // نستبعد المتغيرات <هكذا> من معرّف التنفيذ مع إبقائها في العرض
    const bare = usage.split(/\s+/).filter((w) => !/^[<\[]/.test(w)).join(" ") || String(it.cmd);
    return { label: `.${usage}`, command: bare, desc: String(it.desc || "") };
  });
  return {
    id: `cat:${catKey}`,
    icon: cat.icon,
    title: cat.name,
    intro: `*${actions.length}* أمر — كل أوامر القسم هنا. اختر بالأزرار أو اكتب الأمر مباشرة:`,
    actions,
  };
}

/**
 * فتح قسم الفئة برسالة واحدة فقط:
 * - إن اتسعت الأوامر في بطاقة تفاعلية → بطاقة واحدة بأزرار (سلوك بطاقات الأقسام الحالي).
 * - وإلا → رسالة نصية واحدة أنيقة تضم كل أوامر القسم بشروحها (بدون أي تقسيم).
 */
async function sendSectionOneMessage(conn, chat, view, m, prefix) {
  const body = formatNavBody(view, prefix);
  if (body.length <= 900) {
    await sendNavCard(conn, chat, view, m, prefix);
    return;
  }
  // النسخة النصية بلا أزرار — نُصحّح سطر التلميح ليكتب الأمر بدل الضغط على زر
  const text = body.replace(/│ 🔙 [^\n]*\n/, "│ 🔙 اكتب *.اوامر* للعودة إلى الأقسام.\n");
  await conn?.sendMessage?.(chat, { text });
}

/** فتح قسم فئة (musashi:view:cat:<key>) — رسالة واحدة دائماً */
async function openCategoryView(buttonId, m, ctx) {
  const catKey = catKeyFromNavId(buttonId);
  if (!catKey) return false;
  const view = categoryView(catKey, ctx, m);
  if (!view || !view.actions.length) {
    await m?.reply?.("📭 لا توجد أوامر متاحة لك في هذا القسم حالياً.");
    return true;
  }
  const chat = m?.chat || m?.sender;
  const prefix = typeof ctx?.prefix === "string" && ctx.prefix ? ctx.prefix : ".";
  registerNavView(view.id, view); // ليصبح زر «رجوع» قادراً على إعادة فتح هذا القسم
  pushNavView(chat, view.id);
  await sendSectionOneMessage(ctx?.conn, chat, view, m, prefix);
  return true;
}

export default async function before(m, ctx = {}) {
  try {
    // 1) الشكل القياسي الذي يلتقطه المُفسّر الأساسي (سلوك سابق — لا تغيير)
    if (m?.isButtonResponse && typeof m.buttonId === "string" && m.buttonId) {
      if (await openCategoryView(m.buttonId, m, ctx)) return true;
      return await handleButtonResponse(m, ctx);
    }
    // 2) أشكال استجابة الصفوف التي لا يلتقطها المُفسّر الأساسي (selectedId وغيره)
    const rowId = extractRowId(m);
    if (rowId) {
      const m2 = { ...m, isButtonResponse: true, buttonId: rowId };
      if (await openCategoryView(rowId, m, ctx)) return true;
      return await handleButtonResponse(m2, ctx);
    }
    // 3) لا معرّف إطلاقاً — طابق عنوان الصف مع أقسام القائمة الرسمية
    const byTitle = matchRowByTitle(m);
    if (byTitle) {
      const m2 = { ...m, isButtonResponse: true, buttonId: byTitle };
      if (await openCategoryView(byTitle, m, ctx)) return true;
      return await handleButtonResponse(m2, ctx);
    }
    return false;
  } catch {
    return false;
  }
}
