/**
 * 🔱 MUSASHI BOT · modules/system/site.js
 * بطاقة موقع البوت الرسمي — زر فتح مباشر (cta_url) بنفس نمط بوت التلجرام المرجعي.
 */
import { IDENTITY, OFFICIAL_SITE, OFFICIAL_CHANNEL, getThemeImage } from "../../core/theme.js";

export function buildSiteButtons() {
  return [
    {
      name: "cta_url",
      params: {
        display_text: "🌐 فتح الموقع الرسمي",
        url: OFFICIAL_SITE.url,
      },
    },
    {
      name: "cta_url",
      params: {
        display_text: "📢 القناة الرسمية",
        url: IDENTITY.channelInviteUrl || OFFICIAL_CHANNEL.inviteUrl,
      },
    },
  ];
}

export function buildSiteCaption() {
  return [
    "╭─┈┈┈┈⪧ 🌐 الموقع الرسمي ⪨┈┈┈┈─╮",
    "┃ الموقع الرسمي لبوت *MUSASHI*",
    "┃",
    "┃ ⚙️ تسجيل وإقران أرقام البوتات",
    "┃ 👑 لوحة تحكم المالك بكود واتساب",
    "┃ 💬 شات تواصل مع المطور",
    "┃ 📢 صفحة القناة الرسمية",
    "┃",
    "┃ 👇 افتحه من الزر الأخضر بالأسفل",
    "╰─┈┈┈┈⪧ ⚔️ ⪨┈┈┈┈─╯",
    `> *${IDENTITY.signature}*`,
  ].join("\n");
}

const handler = async (m, { conn, bot }) => {
  const caption = buildSiteCaption();
  const img = getThemeImage(bot);

  if (typeof conn?.sendButtonNormal === "function") {
    try {
      await conn.sendButtonNormal(
        m.chat,
        {
          media: { url: img },
          mediaType: "image",
          caption,
          footer: IDENTITY.signature,
          buttons: buildSiteButtons(),
          mentions: [m.sender].filter(Boolean),
        },
        m
      );
      return;
    } catch (err) {
      console.error("[MUSASHI] site sendButtonNormal failed:", err?.message || err);
    }
  }

  await m.reply(`${caption}\n\n👇 إن لم يظهر زر الفتح حدّث واتساب ثم أعد إرسال *.الموقع*.`);
};

handler.command = ["الموقع", "الموقع_الرسمي", "موقع_البوت"];
handler.category = "info";
handler.usage = ["الموقع"];
handler.desc = "يرسل بطاقة موقع البوت الرسمي مع زر فتح الموقع مباشرة";

export default handler;
