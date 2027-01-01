/**
 * كلمات الأغاني: لا عرض نص محمي من واجهة غير رسمية.
 * اسم الأغنية يفتح بحث يوتيوب الرسمي بزر أخضر بلا رابط خام.
 */
import { IDENTITY } from "../../core/theme.js";
import { sendOfficialYoutubeSearch } from "../../lib/officialMedia.js";

const handler = async (m, { conn, command, text }) => {
  const query = String(text || "").trim();
  const cmd = command || "كلمات";

  if (!query) {
    return m.reply(
      `🎵 *كلمات الأغنية*\n\n` +
        `> *.${cmd} اسم الأغنية*\n\n` +
        `البوت لا يعرض كلمات محمية من واجهة غير رسمية. البحث يفتح يوتيوب الرسمي بزر أخضر.\n` +
        `> *${IDENTITY.signature}*`
    );
  }

  await m.react?.("⏳");
  await sendOfficialYoutubeSearch(conn, m, cmd, query);
  await m.react?.("✅");
};

handler.usage = ["كلمات"];
handler.command = ["كلمات"];
handler.category = "tools";
handler.desc = "يفتح بحث يوتيوب الرسمي لاسم الأغنية بزر أخضر، بلا عرض كلمات محمية وبلا رابط خام";
export default handler;
