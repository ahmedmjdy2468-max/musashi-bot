/**
 * بحث بينترست عبر الصفحة الرسمية فقط.
 * لا واجهات طرف ثالث، ولا كشط، ولا رابط خام في الرد.
 */
import { IDENTITY } from "../../core/theme.js";
import { ctaUrlButton, sendInteractiveCard, webCtaFallback } from "../../lib/interactive.js";

export function officialPinterestSearchUrl(query) {
  const q = String(query || "").trim().slice(0, 80);
  return `https://www.pinterest.com/search/pins/?q=${encodeURIComponent(q)}`;
}

function searchBody(query) {
  return (
    `📌 *بحث بينترست:* ${query}\n\n` +
    `البحث يفتح بينترست الرسمي بزر أخضر. البوت لا يجلب صوراً من واجهات غير رسمية، ولا يعرض رابطاً خاماً.\n` +
    `> *${IDENTITY.signature}*`
  );
}

const handler = async (m, { conn, command, text }) => {
  const q = String(text || "").trim();
  if (!q) {
    return m.reply("📌 *بحث بينترست*\nاكتب ما تريد البحث عنه بعد الأمر.\nمثال: *.بينترست خلفيات ساموراي*");
  }

  await m.react?.("⏳");
  const body = searchBody(q);
  const fallback = webCtaFallback(body, `.${command}`);
  const sent = await sendInteractiveCard(
    conn,
    m.chat,
    {
      title: "بينترست",
      body,
      fallbackBody: fallback,
      buttons: [ctaUrlButton("افتح بينترست", officialPinterestSearchUrl(q))],
    },
    m,
  );
  if (!sent) await m.reply(fallback);
  await m.react?.("✅");
};

handler.category = "search";
handler.usage = ["بينترست <الكلمة>"];
handler.command = ["بين", "بينترست"];
handler.desc = "يفتح بحث بينترست الرسمي بزر أخضر، بلا كشط وبلا رابط خام";

export default handler;
