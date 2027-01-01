/**
 * بحث تيك توك عبر الصفحة الرسمية فقط.
 * لا واجهات طرف ثالث، ولا تنزيل بلا علامة مائية، ولا رابط خام في الرد.
 */
import { IDENTITY } from "../../core/theme.js";
import { ctaUrlButton, sendInteractiveCard, webCtaFallback } from "../../lib/interactive.js";

export function officialTiktokSearchUrl(query) {
  const q = String(query || "").trim().slice(0, 80);
  return `https://www.tiktok.com/search?q=${encodeURIComponent(q)}`;
}

/** البحث القديم كان يجلب مقاطع من واجهات غير رسمية. الآن لا نتائج مخترعة ولا تنزيل. */
export async function searchTiktokVideos() {
  return [];
}

function searchBody(query) {
  return (
    `🎵 *بحث تيك توك:* ${query}\n\n` +
    `البحث يفتح تيك توك الرسمي بزر أخضر. البوت لا ينزّل مقاطع من واجهات غير رسمية، ولا يزيل العلامة المائية.\n` +
    `> *${IDENTITY.signature}*`
  );
}

export async function sendOfficialTiktokSearch(m, conn, command, query) {
  const body = searchBody(query);
  const fallback = webCtaFallback(body, `.${command}`);
  const sent = await sendInteractiveCard(
    conn,
    m.chat,
    {
      title: "تيك توك",
      body,
      fallbackBody: fallback,
      buttons: [ctaUrlButton("افتح تيك توك", officialTiktokSearchUrl(query))],
    },
    m,
  );
  if (!sent) await m.reply(fallback);
}

const handler = async (m, { conn, command, text }) => {
  const q = String(text || "").trim();
  if (!q) {
    return m.reply("🎵 *بحث تيك توك*\nاكتب كلمة البحث بعد الأمر.\nمثال: *.بحث_تيك ايديت أنمي*");
  }

  await m.react?.("⏳");
  await sendOfficialTiktokSearch(m, conn, command, q);
  await m.react?.("✅");
};

handler.category = "search";
handler.usage = ["بحث_تيك <الكلمة>"];
handler.command = ["بحث_تيك"];
handler.desc = "يفتح بحث تيك توك الرسمي بزر أخضر، بلا تنزيل غير رسمي وبلا رابط خام";

export default handler;
