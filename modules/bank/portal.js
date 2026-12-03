/**
 * 🔴 MUSASHI BOT · modules/bank/portal.js
 * .بنك — بطاقة تفاعلية بزر «افتح البنك» تفتح صفحة بنك MUSASHI داخل متصفح واتساب الداخلي.
 * الرابط موقّع HMAC باسم صاحب الحساب والمحادثة وتاريخ انتهاء — السيرفر يتحقق منه في كل طلب.
 */
import { IDENTITY } from "../../core/theme.js";
import { openWebviewButton, quickReplyButton, ctaUrlButton, sendInteractiveCard } from "../../lib/interactive.js";
import { bankLink, ensureBankAccount, getBankLog, weeklySummary, savingsInfo } from "../../lib/bankWeb.js";
import { sendWebLinkCard } from "../../lib/webLinkCards.js";
import { MENU_BORDER, creditLine } from "../../core/menuStyle.js";

const handler = async (m, { conn, bot }) => {
  const acc = ensureBankAccount(m.sender);
  if (!acc) return m.reply("⚠️ تعذّر فتح حساب بنكي لهذا الرقم.");
  const user = global.db?.users?.[m.sender] || {};
  const wallet = Number(user.cookies || 0);
  const url = bankLink(m.chat, m.sender, m.pushName || m.sender.split("@")[0]);
  const urlLabel = url
    ? "> ♾️ الرابط مفتوح دائماً — لا تنتهي صلاحيته"
    : "> ⚙️ خدمة ويب البنك غير مهيأة — اطلب من المالك ضبط GAMES_URL (HTTPS عام)";

  const body = [
    MENU_BORDER,
    `┃⌯🏦︙ 〘 بنك MUSASHI 〙`,
    MENU_BORDER,
    `> 🪪 *رقم الحساب:* ${acc.number}`,
    `> 👛 *المحفظة:* ${wallet} كوكيز`,
    `> 🏦 *البنك:* ${Number(acc.balance || 0)} كوكيز`,
    `> 👑 *الترتيب:* ${wallet + Number(acc.balance || 0) > 0 ? "من تصنيف الأغنياء" : "افتح الطريق"}`,
    "",
    `> 💼 وظائف · 💳 قروض · 🛒 متجر · 🧾 أوامر`,
    `> ${urlLabel.replace("> ", "")}`,
    MENU_BORDER,
  ];

  // سجل آخر 5 عمليات + ملخص أسبوعي + الوديعة
  const logEntries = getBankLog(m.sender, 5);
  const weekly = weeklySummary(m.sender);
  const savings = savingsInfo(m.sender);
  const logLines = logEntries.length
    ? logEntries.map((e) => {
        const d = new Date(e.at).toLocaleDateString("ar-EG", { day: "numeric", month: "numeric" });
        const sign = Number(e.amount) >= 0 ? "+" : "";
        return `> ${d} · ${e.type} · ${sign}${Number(e.amount).toLocaleString("ar-EG")}`;
      })
    : ["> (لا عمليات بعد — كل عملية ستُسجَّل هنا)"];
  body.push(
    `> 💰 *الوديعة:* ${Number(savings.savings || 0).toLocaleString("ar-EG")} كوكيز (ربح 3% يومياً)`,
    `> 🧾 *آخر العمليات:*`,
    ...logLines,
    `> 📊 *آخر 7 أيام:* دخل +${Number(weekly.income).toLocaleString("ar-EG")} · مصروف -${Number(weekly.expense).toLocaleString("ar-EG")}`,
    MENU_BORDER,
    `> *${creditLine()}*`,
  );
  const bodyText = body.join("\n");

  const isGroup = String(m.chat || "").endsWith("@g.us");
  const targetJid = isGroup ? m.sender : m.chat;
  const bodyWithLink = url ? `${bodyText}\n> 🔗 ${url}` : bodyText;
  if (url) void sendWebLinkCard(conn, targetJid, "bank", url, { quoted: isGroup ? null : m }).catch(() => {});
  try {
    await sendInteractiveCard(
      conn,
      targetJid,
      {
        title: "🏦 بنك MUSASHI",
        body: bodyWithLink,
        footer: IDENTITY.signature,
        buttons: [
          ...(url ? [openWebviewButton("🏦 افتح البنك", url)] : []),
          ...(url ? [ctaUrlButton("🌐 فتح في المتصفح", url)] : []),
          quickReplyButton("🍪 رصيدي", ".رصيدي"),
        ],
      },
      isGroup ? null : m
    );
  } catch {
    if (!isGroup) return m.reply(bodyText);
    await conn.sendMessage(m.sender, { text: bodyText }).catch(() => {});
  }
  if (isGroup) return m.reply("📨 أرسلت لك رابط بنكك في الخاص — افتحه من هناك 🏦");
};

handler.command = ["بنك"];
handler.usage = ["بنك"];
handler.category = "bank";
handler.desc = "بطاقة بنك MUSASHI التفاعلية — تفتح صفحة البنك (رصيد، إيداع، سحب، وظائف، قروض، متجر) داخل واتساب برابط موقّع آمن.";

export default handler;
