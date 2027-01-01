/**
 * ريديت الرسمي فقط. السبريدت أو رابط المنشور يُفتح بزر أخضر.
 * لا جسر RSS غير رسمي، ولا تحميل صور، ولا رابط خام في الرد.
 */
import { IDENTITY } from "../../core/theme.js";
import {
  officialMediaPageUrl,
  officialRedditSubredditUrl,
  sendOfficialMediaPage,
} from "../../lib/officialMedia.js";

const handler = async (m, { conn, command, text = "" }) => {
  const input = String(text || "").trim();
  const cmd = command || "رديت";

  if (!input) {
    return m.reply(
      `👻 *ريديت الرسمي*\n\n` +
        `> *.${cmd} اسم السبريدت* ← يفتح الصفحة الرسمية\n` +
        `> *.${cmd} رابط منشور* ← يفتح المنشور الرسمي\n\n` +
        `بلا جلب عبر جسر غير رسمي، وبلا تحميل صور، وبلا رابط خام.\n` +
        `> *${IDENTITY.signature}*`
    );
  }

  const page = officialMediaPageUrl("reddit", input) || officialRedditSubredditUrl(input);
  if (!page) {
    return m.reply("أرسل اسم سبريدت صحيحاً، أو رابط ريديت رسمياً، ليُفتح بزر أخضر.");
  }

  await m.react?.("⏳");
  await sendOfficialMediaPage(conn, m, { command: cmd, kind: "reddit", page });
  await m.react?.("✅");
};

handler.command = ["رديت"];
handler.category = "downloads";
handler.usage = ["رديت"];
handler.desc = "يفتح سبريدت أو منشور ريديت الرسمي بزر أخضر، بلا جلب غير رسمي وبلا رابط خام";

export default handler;
