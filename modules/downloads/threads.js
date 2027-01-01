/**
 * ثريدز الرسمي فقط. الرابط يُفتح بزر أخضر بلا تنزيل غير رسمي.
 */
import { IDENTITY } from "../../core/theme.js";
import { officialMediaPageUrl, sendOfficialMediaPage } from "../../lib/officialMedia.js";

const handler = async (m, { conn, command, text }) => {
  const url = String(text || "").trim();

  if (!url) {
    return m.reply(
      `🧵 *ثريدز الرسمي*\n\n` +
        `> *.${command} رابط المنشور*\n\n` +
        `يفتح الصفحة الرسمية بزر أخضر. بلا تنزيل وبلا رابط خام.\n` +
        `> *${IDENTITY.signature}*`
    );
  }

  const page = officialMediaPageUrl("threads", url);
  if (!page) {
    return m.reply("أرسل رابط ثريدز رسمياً.");
  }

  await m.react?.("⏳");
  await sendOfficialMediaPage(conn, m, { command, kind: "threads", page });
  await m.react?.("✅");
};

handler.usage = ["ثريدز"];
handler.category = "downloads";
handler.command = ["ثريدز"];
handler.desc = "يفتح رابط ثريدز الرسمي بزر أخضر، بلا تنزيل غير رسمي وبلا رابط خام";
export default handler;
