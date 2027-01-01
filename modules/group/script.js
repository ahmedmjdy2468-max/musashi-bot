/**
 * بطاقة السورس بلا رقم أو رابط مكشوف. القناة تُفتح من الزر الأخضر.
 */
import { IDENTITY, DEVELOPER, OFFICIAL_CHANNEL } from "../../core/theme.js";
import { resolveInstanceOwner } from "../../core/config.js";
import { ctaUrlButton, sendInteractiveCard, webCtaFallback } from "../../lib/interactive.js";

const handler = async (m, { conn, bot, command }) => {
  const instance = resolveInstanceOwner({ bot, conn });
  const body = [
    `╭─┈─┈─⟞ 🔱 ${IDENTITY.botName} ⟝─┈─┈─╮`,
    `┃ 🤖 *اسم البوت:* ${IDENTITY.officialBotName}`,
    `┃ 👑 *مالك النسخة:* ${instance.ownerName}`,
    `┃ 👨🏻‍💻 *المطور الأصلي:* ${DEVELOPER.name} (${DEVELOPER.displayName})`,
    `┃ 📢 *القناة الرسمية:* ${OFFICIAL_CHANNEL.name}`,
    `┃ القناة تُفتح من الزر الأخضر بلا رقم أو رابط مكشوف.`,
    `╰─┈─┈─⟞ 🟣 ⟝─┈─┈─╯`,
    `> *MUSASHI BOT — Developed by ${DEVELOPER.name}*`,
    `> *${IDENTITY.signature}*`,
  ].join("\n");
  const fallback = webCtaFallback(body, `.${command || "سكريبت"}`);
  const sent = await sendInteractiveCard(
    conn,
    m.chat,
    {
      title: "سورس البوت",
      body,
      fallbackBody: fallback,
      buttons: [ctaUrlButton("📢 القناة الرسمية", OFFICIAL_CHANNEL.inviteUrl)],
    },
    global.reply_status || m,
  );
  if (!sent) await m.reply(fallback);
};

handler.usage = ["سكريبت", "سورس"];
handler.category = "info";
handler.command = ["سكريبت", "سورس"];
handler.desc = "يعرض بطاقة سورس البوت بلا رقم أو رابط مكشوف. القناة تُفتح من الزر الأخضر";

export default handler;
