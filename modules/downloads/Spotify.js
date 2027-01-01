/**
 * سبوتيفاي الرسمي فقط. الرابط يُفتح بزر أخضر بلا تنزيل غير رسمي.
 */
import { IDENTITY } from "../../core/theme.js";
import { officialMediaPageUrl, sendOfficialMediaPage } from "../../lib/officialMedia.js";

const handler = async (m, { conn, command, text }) => {
  const url = String(text || "").trim();

  if (!url) {
    return m.reply(
      `🎧 *سبوتيفاي الرسمي*\n\n` +
        `> *.${command} رابط المقطع أو الألبوم*\n\n` +
        `يفتح الصفحة الرسمية بزر أخضر. بلا تنزيل وبلا رابط خام.\n` +
        `> *${IDENTITY.signature}*`
    );
  }

  const page = officialMediaPageUrl("spotify", url);
  if (!page) {
    return m.reply("أرسل رابط سبوتيفاي رسمياً لمقطع أو ألبوم أو قائمة.");
  }

  await m.react?.("⏳");
  await sendOfficialMediaPage(conn, m, { command, kind: "spotify", page });
  await m.react?.("✅");
};

handler.usage = ["اسبوتي", "سبوتيفاي", "سبوتي"];
handler.category = "downloads";
handler.command = ["اسبوتي", "سبوتيفاي", "سبوتي"];
handler.desc = "يفتح رابط سبوتيفاي الرسمي بزر أخضر، بلا تنزيل غير رسمي وبلا رابط خام";
export default handler;
