/**
 * أمر التطبيقات المعدّلة لا يجلب حزماً غير مرخّصة.
 * الرد يوجّه إلى المتجر الرسمي بزر أخضر، بلا كشط وبلا رابط تحميل.
 */
import { IDENTITY } from "../../core/theme.js";
import { ctaUrlButton, sendInteractiveCard, webCtaFallback } from "../../lib/interactive.js";
import { officialStoreSearchUrl } from "../downloads/apk.js";

function refusalBody(query) {
  const subject = query ? ` عن *${query}*` : "";
  return (
    `🛡️ *التطبيقات الرسمية فقط*\n\n` +
    `البحث${subject} لا يعرض نسخاً معدّلة أو روابط تحميل مباشر.\n` +
    `استخدم المتجر الرسمي على جهازك.\n\n` +
    `> *${IDENTITY.signature}*`
  );
}

const handler = async (m, { conn, text, command }) => {
  const q = String(text || "").trim();
  const body = refusalBody(q && !/^\d+$/.test(q) ? q : "");
  const fallback = webCtaFallback(body, `.${command}`);

  if (!q || /^\d+$/.test(q)) {
    return m.reply(fallback);
  }

  await m.react?.("⏳");
  const sent = await sendInteractiveCard(
    conn,
    m.chat,
    {
      title: "متجر رسمي",
      body,
      fallbackBody: fallback,
      buttons: [ctaUrlButton("متجر Google Play", officialStoreSearchUrl(q))],
    },
    m,
  );
  if (!sent) await m.reply(fallback);
  await m.react?.("✅");
};

handler.category = "search";
handler.usage = ["مهكرة <اسم التطبيق أو اللعبة>"];
handler.command = ["مهكرة", "مودات"];
handler.desc = "يرفض النسخ المعدّلة ويوجّه إلى المتجر الرسمي بزر أخضر، بلا رابط تحميل";

export default handler;
