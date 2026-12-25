/**
 * 🏦 MUSASHI BOT · modules/owner/bank_dev.js
 * بوابة لوحة تحكم المطور للبنك (إضافية بالكامل — للمالك فقط):
 * .لوحة_البنك → رابط موقّع لصفحة إحصاءات البنك الحقيقية من UltraDB.
 * الرابط يُرسل في الخاص فقط (لا روابط موقّعة في المجموعات).
 */
import { IDENTITY } from "../../core/theme.js";
import { isDevOwnerJid } from "../../core/devpanel.js";
import { openWebviewButton, ctaUrlButton, sendInteractiveCard, webCtaFallback } from "../../lib/interactive.js";
import { publicWebBase } from "../../lib/bankWeb.js";
import { scopedWebLink } from "../../lib/bank/webToken.js";
import { MENU_BORDER, creditLine } from "../../core/menuStyle.js";

function bankDevLink(sender, chatId) {
  // توكن مقيّد بنطاق dev (v3) — التوكن الداخلي لا يُرسل للمستخدم أبداً
  return scopedWebLink(publicWebBase(), "/bankdev", { u: sender, c: chatId, scope: "dev" });
}

const handler = async (m, { conn }) => {
  if (!isDevOwnerJid(m.sender)) {
    return m.reply("🔒 هذه اللوحة للمالك فقط.");
  }
  const url = bankDevLink(m.sender, m.chat);
  const body = [
    MENU_BORDER,
    "┃🏦19 〘 لوحة بنك المطور 〙",
    MENU_BORDER,
    "> 💰 إجمالي الأصول · أرصدة · ودائع · محافظ اللاعبين",
    "> 🎯 أهداف الادخار · 📜 الشهادات · 🛡️ التأمين · ⏰ الحوالات المجدولة · 💸 القروض",
    "> 💎 كبار المودعين وأحدث العمليات",
    "",
    url ? "> ⏳ الرابط صالح ساعة واحدة — اطلب رابطاً جديداً بعد انتهائه" : "> ⚙️ خدمة الويب غير مهيأة — اضبط GAMES_URL (HTTPS عام)",
    MENU_BORDER,
    `> *${creditLine()}*`,
  ].join("\n");

  const isGroup = String(m.chat || "").endsWith("@g.us");
  const targetJid = isGroup ? m.sender : m.chat;
  const fallbackText = url ? webCtaFallback(body, ".لوحة_البنك") : body;
  try {
    await sendInteractiveCard(
      conn,
      targetJid,
      {
        title: "🏦 لوحة بنك المطور",
        body: body,
        fallbackBody: fallbackText,
        footer: IDENTITY.signature,
        buttons: [
          ...(url ? [openWebviewButton("🏦 افتح اللوحة", url)] : []),
          ...(url ? [ctaUrlButton("🌐 فتح في المتصفح", url)] : []),
        ],
      },
      isGroup ? null : m
    );
  } catch {
    if (!isGroup) return m.reply(fallbackText);
    await conn.sendMessage(m.sender, { text: fallbackText }).catch(() => {});
  }
  if (isGroup) return m.reply("📩 أرسلت لك رابط لوحة البنك في الخاص 🏦");
};

handler.command = ["لوحة_البنك"];
handler.usage = [".لوحة_البنك"];
handler.category = "owner";
handler.owner = true;
handler.desc = "يفتح لك (أنت المالك فقط) لوحة تحكم بنك MUSASHI: إحصاءات حقيقية من قاعدة البيانات — الأصول، الحسابات، الشهادات، التأمين، الحوالات، القروض.";
export default handler;
