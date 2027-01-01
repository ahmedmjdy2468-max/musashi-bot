/**
 * فيسبوك الرسمي فقط. الرابط يُفتح بزر أخضر بلا تنزيل غير رسمي.
 */
import { IDENTITY } from "../../core/theme.js";
import { officialMediaPageUrl, sendOfficialMediaPage } from "../../lib/officialMedia.js";

const handler = async (m, { conn, command, text }) => {
  const url = String(text || "").trim();

  if (!url) {
    return m.reply(
      `📘 *فيسبوك الرسمي*\n\n` +
        `> *.${command} رابط المنشور أو الريل*\n\n` +
        `يفتح الصفحة الرسمية بزر أخضر. بلا تنزيل وبلا رابط خام.\n` +
        `> *${IDENTITY.signature}*`
    );
  }

  const page = officialMediaPageUrl("facebook", url);
  if (!page) {
    return m.reply("أرسل رابط فيسبوك رسمياً.");
  }

  await m.react?.("⏳");
  await sendOfficialMediaPage(conn, m, { command, kind: "facebook", page });
  await m.react?.("✅");
};

handler.usage = ["فيس"];
handler.category = "downloads";
handler.command = ["فيس", "فيسبوك"];
handler.desc = "يفتح رابط فيسبوك الرسمي بزر أخضر، بلا تنزيل غير رسمي وبلا رابط خام";
export default handler;
