/**
 * إنستغرام الرسمي فقط. الرابط يُفتح بزر أخضر بلا تنزيل غير رسمي.
 */
import { IDENTITY } from "../../core/theme.js";
import { officialMediaPageUrl, sendOfficialMediaPage } from "../../lib/officialMedia.js";

const handler = async (m, { conn, command, text }) => {
  const url = String(text || "").trim();

  if (!url) {
    return m.reply(
      `📸 *إنستغرام الرسمي*\n\n` +
        `> *.${command} رابط المنشور أو الريل*\n\n` +
        `يفتح الصفحة الرسمية بزر أخضر. بلا تنزيل وبلا رابط خام.\n` +
        `> *${IDENTITY.signature}*`
    );
  }

  const page = officialMediaPageUrl("instagram", url);
  if (!page) {
    return m.reply("أرسل رابط إنستغرام رسمياً لمنشور أو ريل أو قصة.");
  }

  await m.react?.("⏳");
  await sendOfficialMediaPage(conn, m, { command, kind: "instagram", page });
  await m.react?.("✅");
};

handler.usage = ["انستا"];
handler.category = "downloads";
handler.command = ["انستا", "انستقرام", "ريلز"];
handler.desc = "يفتح رابط إنستغرام الرسمي بزر أخضر، بلا تنزيل غير رسمي وبلا رابط خام";
export default handler;
