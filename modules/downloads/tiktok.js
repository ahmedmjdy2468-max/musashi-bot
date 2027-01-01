/**
 * فتح رابط تيك توك الرسمي فقط.
 * لا تنزيل عبر واجهات غير رسمية، ولا إزالة للعلامة المائية، ولا رابط خام في الرد.
 */
import { IDENTITY } from "../../core/theme.js";
import { ctaUrlButton, sendInteractiveCard, webCtaFallback } from "../../lib/interactive.js";

const TIKTOK_HOST = /^(?:www\.|m\.|vm\.|vt\.)?tiktok\.com$/i;

export function officialTiktokPageUrl(raw) {
  const text = String(raw || "").trim();
  let parsed;
  try {
    parsed = new URL(text);
  } catch {
    return null;
  }
  if (parsed.protocol !== "https:" && parsed.protocol !== "http:") return null;
  if (parsed.username || parsed.password) return null;
  if (!TIKTOK_HOST.test(parsed.hostname)) return null;
  parsed.protocol = "https:";
  parsed.hash = "";
  return parsed.toString();
}

function pageBody() {
  return (
    `🎵 *تيك توك الرسمي*\n\n` +
    `الفتح من الزر الأخضر على صفحة تيك توك. البوت لا ينزّل المقطع، ولا يزيل العلامة المائية، ولا يعرض رابطاً خاماً.\n` +
    `> *${IDENTITY.signature}*`
  );
}

export async function sendOfficialTiktokPage(conn, m, command, page) {
  const body = pageBody();
  const fallback = webCtaFallback(body, `.${command}`);
  const sent = await sendInteractiveCard(
    conn,
    m.chat,
    {
      title: "تيك توك",
      body,
      fallbackBody: fallback,
      buttons: [ctaUrlButton("افتح تيك توك", page)],
    },
    m,
  );
  if (!sent) await m.reply(fallback);
}

const handler = async (m, { conn, command, text }) => {
  const raw = String(text || "").trim();

  if (!raw) {
    return m.reply(
      `🎵 *تيك توك*\n\n` +
        `> *.${command} رابط تيك توك*\n\n` +
        `يفتح الصفحة الرسمية بزر أخضر. بلا تنزيل وبلا إزالة علامة مائية.\n` +
        `> *${IDENTITY.signature}*`
    );
  }

  const page = officialTiktokPageUrl(raw);
  if (!page) {
    return m.reply("أرسل رابط تيك توك رسمياً يبدأ بـ tiktok.com.");
  }

  await m.react?.("⏳");
  await sendOfficialTiktokPage(conn, m, command, page);
  await m.react?.("✅");
};

handler.usage = ["تيك", "تيك_صوت"];
handler.category = "downloads";
handler.command = ["تيك", "تيك_توك", "تيك_صوت", "صوت_تيك", "دويين"];
handler.desc = "يفتح رابط تيك توك الرسمي بزر أخضر، بلا تنزيل وبلا إزالة علامة مائية";

export default handler;
