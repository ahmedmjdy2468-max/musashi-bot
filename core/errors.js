/**
 * 🔱 MUSASHI BOT · core/errors.js
 * رسائل خطأ موحّدة: عنوان + السبب + الحل + مثال صحيح — بدل رسائل خطأ غامضة.
 */
import { IDENTITY } from "./theme.js";

export function errorBox({ title = "خطأ", reason = "", fix = "", example = "", note = "" } = {}) {
  const lines = [
    `╭─┰─┰─╼ ❌ *${title}* ╾─┰─┰─╮`,
  ];
  if (reason) lines.push(`│ 🔎 السبب: ${reason}`);
  if (fix) lines.push(`│ 🛠️ الحل: ${fix}`);
  if (example) lines.push(`│ ✅ مثال: *${example}*`);
  if (note) lines.push(`│ 📌 ${note}`);
  lines.push(`╰─┰─┰─╼ ${IDENTITY.signature} ╾─┰─┰─╯`);
  return lines.join("\n");
}

export function usageError({ command, prefix = ".", usage = "", why = "" } = {}) {
  return errorBox({
    title: "استخدام خاطئ للأمر",
    reason: why || `الأمر *${prefix}${command}* يحتاج معلومات إضافية.`,
    fix: `استخدم الصيغة الصحيحة كما في المثال.`,
    example: usage ? `${prefix}${usage}` : "",
  });
}
