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
import { handleButtonResponse } from "../../core/navigation.js";
import { CATEGORIES, buildMenuSections } from "../system/menu.js";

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

export default async function before(m, ctx = {}) {
  try {
    // 1) الشكل القياسي الذي يلتقطه المُفسّر الأساسي (سلوك سابق — لا تغيير)
    if (m?.isButtonResponse && typeof m.buttonId === "string" && m.buttonId) {
      return await handleButtonResponse(m, ctx);
    }
    // 2) أشكال استجابة الصفوف التي لا يلتقطها المُفسّر الأساسي (selectedId وغيره)
    const rowId = extractRowId(m);
    if (rowId) {
      return await handleButtonResponse({ ...m, isButtonResponse: true, buttonId: rowId }, ctx);
    }
    // 3) لا معرّف إطلاقاً — طابق عنوان الصف مع أقسام القائمة الرسمية
    const byTitle = matchRowByTitle(m);
    if (byTitle) {
      return await handleButtonResponse({ ...m, isButtonResponse: true, buttonId: byTitle }, ctx);
    }
    return false;
  } catch {
    return false;
  }
}
