/**
 * 🔱 MUSASHI BOT · modules/manga/manga_web.js
 * بوابة قارئ المانها الداخلي (إضافي بالكامل — لا يمس أي أمر قديم):
 * .مانجا_ويب → بطاقة تفاعلية تفتح القارئ (نمط Tachiyomi) من عملية البوت مباشرة.
 * في المجموعات: الرابط الموقّع يُرسل في الخاص فقط (لا روابط موقّعة في المجموعات).
 */
import { IDENTITY } from "../../core/theme.js";
import { openWebviewButton, ctaUrlButton, sendInteractiveCard } from "../../lib/interactive.js";
import { mangaLink } from "../../lib/mangaWeb.js";
import { sendWebLinkCard } from "../../lib/webLinkCards.js";
import { MENU_BORDER, creditLine } from "../../core/menuStyle.js";

const handler = async (m, { conn }) => {
  const url = mangaLink(m.chat, m.sender, m.pushName || m.sender.split("@")[0]);
  const body = [
    MENU_BORDER,
    "┃📚19 〘 قارئ المانها 〙",
    MENU_BORDER,
    "> 📖 مكتبة مانها/مانهوا كاملة: شائع · أحدث · بحث متعدد المصادر",
    "> 🔖 مفضلة ومتابعات وآخر قراءة — محفوظة في حسابك تلقائياً",
    "> 🌙 وضع ليلي مريح للعين · مستودعات جاهزة بأشهر الأعمال",
    "",
    url ? "> ♾️ الرابط مفتوح دائماً — لا تنتهي صلاحيته" : "> ⚙️ خدمة الويب غير مهيأة — اطلب من المالك ضبط GAMES_URL (HTTPS عام)",
    MENU_BORDER,
    `> *${creditLine()}*`,
  ].join("\n");

  const isGroup = String(m.chat || "").endsWith("@g.us");
  const targetJid = isGroup ? m.sender : m.chat;
  const bodyWithLink = url ? `${body}\n> 🔗 ${url}` : body;
  if (url) void sendWebLinkCard(conn, targetJid, "manga", url, { quoted: isGroup ? null : m }).catch(() => {});
  try {
    await sendInteractiveCard(
      conn,
      targetJid,
      {
        title: "📚 قارئ المانها MUSASHI",
        body: bodyWithLink,
        footer: IDENTITY.signature,
        buttons: [
          ...(url ? [openWebviewButton("📖 افتح القارئ", url)] : []),
          ...(url ? [ctaUrlButton("🌐 فتح في المتصفح", url)] : []),
        ],
      },
      isGroup ? null : m
    );
  } catch {
    if (!isGroup) return m.reply(body);
    await conn.sendMessage(m.sender, { text: body }).catch(() => {});
  }
  if (isGroup) return m.reply("📩 أرسلت لك رابط قارئ المانها في الخاص — افتحه من هناك 📚");
};

handler.command = ["مانجا_ويب", "المانها_الويب"];
handler.usage = [".مانجا_ويب", ".المانها_الويب"];
handler.category = "manga";
handler.desc = "يفتح لك قارئ المانها الداخلي (نمط Tachiyomi): تصفح الأكثر شعبية والأحدث، ابحث في كل المصادر، واحفظ مفضلتك ومتابعاتك وآخر قراءة.";
export default handler;
