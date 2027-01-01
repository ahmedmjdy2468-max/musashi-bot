/**
 * ميديافاير الرسمي فقط. الرابط يُفتح بزر أخضر بلا تنزيل غير رسمي.
 */
import { IDENTITY } from "../../core/theme.js";
import { officialMediaPageUrl, sendOfficialMediaPage } from "../../lib/officialMedia.js";

const handler = async (m, { conn, command, text }) => {
  const url = String(text || "").trim();

  if (!url) {
    return m.reply(
      `📦 *ميديافاير الرسمي*\n\n` +
        `> *.${command} رابط الملف*\n\n` +
        `يفتح الصفحة الرسمية بزر أخضر. بلا تنزيل وبلا رابط خام.\n` +
        `> *${IDENTITY.signature}*`
    );
  }

  const page = officialMediaPageUrl("mediafire", url);
  if (!page) {
    return m.reply("أرسل رابط ميديافاير رسمياً.");
  }

  await m.react?.("⏳");
  await sendOfficialMediaPage(conn, m, { command, kind: "mediafire", page });
  await m.react?.("✅");
};

handler.usage = ["ميديا", "ميديافاير"];
handler.category = "downloads";
handler.command = ["ميديا", "ميديافاير"];
handler.desc = "يفتح رابط ميديافاير الرسمي بزر أخضر، بلا تنزيل غير رسمي وبلا رابط خام";
export default handler;
