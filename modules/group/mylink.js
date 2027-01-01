/**
 * رابط محادثة العضو يُفتح بزر أخضر بلا رقم أو رابط مكشوف.
 */
import { IDENTITY } from "../../core/theme.js";
import { ctaUrlButton, sendInteractiveCard, webCtaFallback } from "../../lib/interactive.js";

const handler = async (m, { conn, command }) => {
  const digits = String(m.sender || "").split("@")[0].replace(/[^\d]/g, "");
  if (!digits) return m.reply("تعذّر تجهيز رابط المحادثة الآن.");

  const body =
    `🔗 *رابط محادثتك*\n\n` +
    `الفتح من الزر الأخضر. الرقم والرابط لا يظهران في نص الرد.\n` +
    `> *${IDENTITY.signature}*`;
  const fallback = webCtaFallback(body, `.${command || "رابطي"}`);
  const sent = await sendInteractiveCard(
    conn,
    m.chat,
    {
      title: "رابطي",
      body,
      fallbackBody: fallback,
      buttons: [ctaUrlButton("افتح المحادثة", `https://wa.me/${digits}`)],
    },
    m,
  );
  if (!sent) await m.reply(fallback);
};

handler.usage = ["رابطي"];
handler.category = "group";
handler.command = ["رابطي"];
handler.desc = "يفتح محادثة واتساب الخاصة بك بزر أخضر بلا رقم أو رابط مكشوف";

export default handler;
