/**
 * يوتيوب الرسمي فقط: بحث أو رابط يُفتح بزر أخضر.
 * لا بحث عبر واجهات غير رسمية، ولا تنزيل، ولا رابط خام في الرد.
 */
import { IDENTITY } from "../../core/theme.js";
import {
  officialMediaPageUrl,
  sendOfficialMediaPage,
  sendOfficialYoutubeSearch,
} from "../../lib/officialMedia.js";

const handler = async (m, { conn, command, text }) => {
  const input = String(text || "").trim();

  if (!input) {
    return m.reply(
      `📥 *يوتيوب الرسمي*\n\n` +
        `> *.${command} اسم المقطع* ← يفتح البحث الرسمي\n` +
        `> *.${command} رابط يوتيوب* ← يفتح الصفحة الرسمية\n\n` +
        `بلا تنزيل عبر واجهات غير رسمية، وبلا رابط خام.\n` +
        `> *${IDENTITY.signature}*`
    );
  }

  const page = officialMediaPageUrl("youtube", input);
  await m.react?.("⏳");
  if (page) {
    await sendOfficialMediaPage(conn, m, { command, kind: "youtube", page });
  } else if (/^https?:\/\//i.test(input)) {
    await m.react?.("❌");
    return m.reply("أرسل رابط يوتيوب رسمياً، أو اسم المقطع لفتح البحث الرسمي.");
  } else {
    await sendOfficialYoutubeSearch(conn, m, command, input);
  }
  await m.react?.("✅");
};

handler.usage = ["يوت", "يوتيوب", "يوت_اغنيه", "اغنيه"];
handler.category = "downloads";
handler.command = ["يوت", "يوتيوب", "يوت_اغنيه", "اغنيه", "اغنية", "فيديو", "فديو", "شغل", "بحث_يوت", "تحميل_يوتيوب", "تحميل_صوت", "تحميل_أغنية_يوتيوب", "تحميل_فيديو_يوتيوب"];
handler.desc = "يفتح بحث يوتيوب أو صفحته الرسمية بزر أخضر، بلا تنزيل غير رسمي وبلا رابط خام";
export default handler;
