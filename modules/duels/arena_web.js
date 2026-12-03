/**
 * ⚔️ MUSASHI BOT · modules/duels/arena_web.js
 * بوابة ساحة القتال على الويب (إضافية بالكامل — لا تمس أي أمر قديم):
 * .ساحة_الويب → بطاقة تفاعلية تفتح ملفك القتالي المباشر: إحصاءاتك، سلاحك،
 * المتصدرون، سجل مبارزاتك، وتحديك النشط — من عملية البوت مباشرة.
 * في المجموعات: الرابط الموقّع يُرسل في الخاص فقط (لا روابط موقّعة في المجموعات).
 */
import { IDENTITY } from "../../core/theme.js";
import { openWebviewButton, ctaUrlButton, sendInteractiveCard } from "../../lib/interactive.js";
import { arenaLink } from "../../lib/arenaWeb.js";
import { sendWebLinkCard } from "../../lib/webLinkCards.js";
import { MENU_BORDER, creditLine } from "../../core/menuStyle.js";

const handler = async (m, { conn }) => {
  const url = arenaLink(m.chat, m.sender, m.pushName || m.sender.split("@")[0]);
  const body = [
    MENU_BORDER,
    "┃⚔️19 〘 ساحة القتال الويب 〙",
    MENU_BORDER,
    "> 📊 ملفك القتالي المباشر: صحة · هجوم · دفاع · سرعة · حرجة",
    "> 🏆 متصدرو المبارزات وسجل مبارزاتك بالكامل",
    "> 🎴 بانر الأسلحة الحالي وتحديك النشط",
    "",
    url ? "> ♾️ الرابط مفتوح دائماً — لا تنتهي صلاحيته" : "> ⚙️ خدمة الويب غير مهيأة — اطلب من المالك ضبط GAMES_URL (HTTPS عام)",
    MENU_BORDER,
    `> *${creditLine()}*`,
  ].join("\n");

  const isGroup = String(m.chat || "").endsWith("@g.us");
  const targetJid = isGroup ? m.sender : m.chat;
  const bodyWithLink = url ? `${body}\n> 🔗 ${url}` : body;
  if (url) void sendWebLinkCard(conn, targetJid, "arena", url, { quoted: isGroup ? null : m }).catch(() => {});
  try {
    await sendInteractiveCard(
      conn,
      targetJid,
      {
        title: "⚔️ ساحة القتال MUSASHI",
        body: bodyWithLink,
        footer: IDENTITY.signature,
        buttons: [
          ...(url ? [openWebviewButton("⚔️ افتح الساحة", url)] : []),
          ...(url ? [ctaUrlButton("🌐 فتح في المتصفح", url)] : []),
        ],
      },
      isGroup ? null : m
    );
  } catch {
    if (!isGroup) return m.reply(body);
    await conn.sendMessage(m.sender, { text: body }).catch(() => {});
  }
  if (isGroup) return m.reply("📩 أرسلت لك رابط ساحة القتال في الخاص — افتحه من هناك ⚔️");
};

handler.command = ["ساحة_الويب", "الساحة_الويب"];
handler.usage = [".ساحة_الويب", ".الساحة_الويب"];
handler.category = "duels";
handler.desc = "يفتح لك ساحة القتال على الويب: ملفك القتالي المباشر، متصدرو المبارزات، سجل مبارزاتك، وبانر الأسلحة الحالي.";
export default handler;
