/**
 * MUSASHI Unified Reply Helpers
 */
import { IDENTITY } from "./theme.js";

export function themedBox(title, lines = [], opts = {}) {
  const icon = opts.icon || "⚔️";
  const accent = opts.accent || "🟣";
  const body = (Array.isArray(lines) ? lines : String(lines || "").split("\n")).map(
    (t) => (String(t || "").trim() ? "┃ " + t : "┃")
  );
  const parts = [
    "╭─┈─┈─⟞ " + icon + " *" + title + "* ⟝─┈─┈─╮",
    "╰─┈─┈─⟞ " + accent + " ⟝─┈─┈─╯",
    ...body,
    "╰─┈─┈─⟞ " + accent + " ⟝─┈─┈─╯",
  ];
  if (opts.footer !== false) {
    parts.push("> *" + (IDENTITY.signature || IDENTITY.botName || "MUSASHI") + "*");
  }
  return parts.filter(Boolean).join("\n");
}

export function successBox(title, lines = []) {
  return themedBox(title, lines, { icon: "✅", accent: "🟢" });
}
export function errorBox(title = "خطأ", lines = []) {
  return themedBox(title, lines, { icon: "❌", accent: "🔴" });
}
export function infoBox(title, lines = []) {
  return themedBox(title, lines, { icon: "ℹ️", accent: "🔵" });
}
export function warnBox(title, lines = []) {
  return themedBox(title, lines, { icon: "⚠️", accent: "🟡" });
}
export function cmdError(reason = "حدث خطأ أثناء تنفيذ الأمر. حاول مرة أخرى.") {
  return errorBox("تعذّر التنفيذ", [reason, "", "إذا استمر الخطأ، جرّب لاحقاً أو راجع .مساعدة"]);
}
export function usageBox(cmd, example, note) {
  const lines = ["الاستخدام الصحيح:", example ? "*" + example + "*" : null, note || null].filter(Boolean);
  return themedBox(cmd || "طريقة الاستخدام", lines, { icon: "📖", accent: "🟣" });
}
export function needReplyBox(what = "صورة أو فيديو أو رسالة") {
  return usageBox("مطلوب رد", "رد على " + what + " ثم أعد كتابة الأمر", null);
}

export default { themedBox, successBox, errorBox, infoBox, warnBox, cmdError, usageBox, needReplyBox };
