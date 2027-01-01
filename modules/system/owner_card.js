/**
 * بطاقة المطور ومالك النسخة بلا رقم أو رابط مكشوف.
 * التواصل والقناة يُفتحان من الزر الأخضر.
 */
import { IDENTITY, DEVELOPER, OFFICIAL_CHANNEL } from "../../core/theme.js";
import { resolveInstanceOwner } from "../../core/config.js";
import { ctaUrlButton, sendInteractiveCard, webCtaFallback } from "../../lib/interactive.js";

function digitsOf(value) {
  return String(value || "").replace(/[^\d]/g, "");
}

const handler = async (m, { conn, bot, command }) => {
  const instance = resolveInstanceOwner({ bot, conn });
  const ownerName = instance.ownerName || "مالك النسخة";
  const ownerPhone = digitsOf(instance.ownerPhone);
  const developerPhone = digitsOf(DEVELOPER.phone);
  const wantsOwner = command === "المالك";

  const body = [
    `╭─┈─┈─⟞ 🔱 هوية وحقوق البوت ⟝─┈─┈─╮`,
    `┃ 🤖 *البوت:* ${IDENTITY.officialBotName}`,
    `┃ 👨🏻‍💻 *المطور الأصلي:* ${DEVELOPER.name} (${DEVELOPER.displayName})`,
    `┃ 👑 *مالك النسخة:* ${ownerName}`,
    `┃ 📢 *القناة الرسمية:* ${OFFICIAL_CHANNEL.name}`,
    `┃ التواصل والقناة من الزر الأخضر بلا رقم أو رابط مكشوف.`,
    `╰─┈─┈─⟞ 🟣 ⟝─┈─┈─╯`,
    `> *${IDENTITY.signature}*`,
  ].join("\n");

  const buttons = [];
  if (wantsOwner && ownerPhone) {
    buttons.push(ctaUrlButton("تواصل مع مالك النسخة", `https://wa.me/${ownerPhone}`));
  }
  if (developerPhone) {
    buttons.push(ctaUrlButton("تواصل مع المطور", DEVELOPER.whatsappUrl || `https://wa.me/${developerPhone}`));
  }
  if (OFFICIAL_CHANNEL.inviteUrl) {
    buttons.push(ctaUrlButton("📢 القناة الرسمية", OFFICIAL_CHANNEL.inviteUrl));
  }

  const fallback = webCtaFallback(body, `.${command || "المطور"}`);
  const sent = await sendInteractiveCard(
    conn,
    m.chat,
    {
      title: wantsOwner ? "مالك النسخة" : "المطور",
      body,
      fallbackBody: fallback,
      buttons,
    },
    m,
  );
  if (!sent) await m.reply(fallback);
};

handler.usage = ["المطور", "المالك"];
handler.category = "info";
handler.command = ["مطور", "المطور", "المالك", "لمطور"];
handler.desc = "يعرض هوية المطور ومالك النسخة بلا رقم أو رابط مكشوف. التواصل والقناة من الزر الأخضر";

export default handler;
