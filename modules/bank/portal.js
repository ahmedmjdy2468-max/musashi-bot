/**
 * 🔴 MUSASHI BOT · modules/bank/portal.js
 * .بنك — بطاقة تفاعلية بزر «افتح البنك» تفتح صفحة بنك MUSASHI داخل متصفح واتساب الداخلي.
 * الرابط موقّع HMAC باسم صاحب الحساب والمحادثة وتاريخ انتهاء — السيرفر يتحقق منه في كل طلب.
 */
import { IDENTITY } from "../../core/theme.js";
import { openWebviewButton, quickReplyButton, ctaUrlButton, sendInteractiveCard, webCtaFallback } from "../../lib/interactive.js";
import { ensureBankAccount, getBankLog, weeklySummary, savingsInfo, publicWebBase } from "../../lib/bankWeb.js";
import { scopedWebLink } from "../../lib/bank/webToken.js";
import { walletOf } from "../../lib/bank/bankCore.js";
import { savingsDailyInterest } from "../../lib/economy/balance.js";
import { bankPortalFeatureLines } from "../../lib/bank/features.js";
import { MENU_BORDER, creditLine } from "../../core/menuStyle.js";
import { buildSectionHtml, sendHtmlAppMessage } from "../../lib/htmlApp.js";

const handler = async (m, { conn, bot }) => {
  const acc = ensureBankAccount(m.sender);
  if (!acc) return m.reply("⚠️ تعذّر فتح حساب بنكي لهذا الرقم.");
  const user = global.db?.users?.[m.sender] || {};
  const wallet = walletOf(user);
  const bankLink = scopedWebLink(publicWebBase(), "/bank", { u: m.sender, c: m.chat, scope: "bank" });
  const urlLabel = bankLink
    ? "> 🔐 رابط آمن ينتهي بعد ساعة — اطلب .بنك من جديد عند الحاجة"
    : "> ⚙️ خدمة ويب البنك غير مهيأة — اطلب من المالك ضبط GAMES_URL (HTTPS عام)";

  const body = [
    MENU_BORDER,
    `┃⌯🏦︙ 〘 بنك MUSASHI 〙`,
    MENU_BORDER,
    `> 🪪 *رقم الحساب:* ${acc.number}`,
    `> 👛 *المحفظة:* ${wallet} مون 🪙`,
    `> 🏦 *البنك:* ${Number(acc.balance || 0)} مون 🪙`,
    `> 👑 *الترتيب:* ${wallet + Number(acc.balance || 0) > 0 ? "من تصنيف الأغنياء" : "افتح الطريق"}`,
    "",
    `> 🏦 إيداع · 🌱 وديعة شرائح · 🔐 خزنة · 💳 قروض عادلة`,
    ...bankPortalFeatureLines(),
    `> 🎴 الغاتشا: *.غاتشا* · 🗡️ الأسلحة: *.الاسلحة* · 🎮 *.مركز_الألعاب* · 🎛️ *.لوحة_البوت*`,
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
    `> 💰 *الوديعة:* ${Number(savings.savings || 0).toLocaleString("ar-EG")} مون (فائدة شرائح +${savingsDailyInterest(Number(savings.savings || 0))}/يوم بسقف متوازن)`,
    `> 🧾 *آخر العمليات:*`,
    ...logLines,
    `> 📊 *آخر 7 أيام:* دخل +${Number(weekly.income).toLocaleString("ar-EG")} · مصروف -${Number(weekly.expense).toLocaleString("ar-EG")}`,
    MENU_BORDER,
    `> *${creditLine()}*`,
  );
  const bodyText = body.join("\n");

  const isGroup = String(m.chat || "").endsWith("@g.us");
  const targetJid = isGroup ? m.sender : m.chat;
  // تطبيق HTML داخل واتساب مثل الشطرنج — لقطة حية، والعمليات بالأوامر
  const htmlOk = await sendHtmlAppMessage(m, conn, {
    jid: targetJid, title: "بنك MUSASHI", label: "🏦 اضغط لفتح البنك",
    html: buildSectionHtml({
      icon: "🏦", title: "بنك MUSASHI", subtitle: `رقم الحساب: ${acc.number}`,
      stats: [
        { label: "👛 المحفظة (مون)", value: wallet },
        { label: "🏦 البنك (مون)", value: Number(acc.balance || 0) },
        { label: "🌱 الوديعة (مون)", value: Number(savings.savings || 0) },
        { label: "📊 دخل 7 أيام", value: `+${Number(weekly.income)}` },
      ],
      sections: [
        { title: "🧾 آخر العمليات", lines: logLines.map((l) => l.replace(/^> /, "")) },
        { title: "🏦 خدمات البنك", lines: bankPortalFeatureLines().map((l) => l.replace(/^> /, "")) },
      ],
      commands: [
        { cmd: ".رصيدي", label: "رصيدي" }, { cmd: ".إيداع 100", label: "إيداع" },
        { cmd: ".سحب_بنك 100", label: "سحب" }, { cmd: ".تحويل_مون", label: "تحويل" },
        { cmd: ".وظائف", label: "وظائف" }, { cmd: ".يومي", label: "يومي" },
        { cmd: ".المتجر", label: "المتجر" }, { cmd: ".توب", label: "الصدارة" },
      ],
    }),
  });
  if (htmlOk) {
    if (isGroup) return m.reply("📨 أرسلت لك بنكك في الخاص — افتحه من هناك 🏦");
    return;
  }
  const fallbackText = bankLink ? webCtaFallback(bodyText, ".بنك") : bodyText;
  try {
    await sendInteractiveCard(
      conn,
      targetJid,
      {
        title: "🏦 بنك MUSASHI",
        body: bodyText,
        fallbackBody: fallbackText,
        footer: IDENTITY.signature,
        buttons: [
          ...(bankLink ? [openWebviewButton("🏦 افتح البنك", bankLink)] : []),
          ...(publicWebBase() ? [ctaUrlButton("👑 قائمة top", scopedWebLink(publicWebBase(), "/top", { u: m.sender, c: m.chat, scope: "top" }))] : []),
          ...(publicWebBase() ? [ctaUrlButton("🎴 الغاتشا", scopedWebLink(publicWebBase(), "/games/gacha", { u: m.sender, c: m.chat, scope: "gacha" }))] : []),
          ...(publicWebBase() ? [ctaUrlButton("🗡️ الأسلحة", scopedWebLink(publicWebBase(), "/weapons", { u: m.sender, c: m.chat, scope: "weapons" }))] : []),
          ...(publicWebBase() ? [ctaUrlButton("🎛️ لوحة التحكم", scopedWebLink(publicWebBase(), "/panel", { u: m.sender, c: m.chat, scope: "panel" }))] : []),
          quickReplyButton("🪙 رصيدي", ".رصيدي"),
          quickReplyButton("👑 توب", ".توب"),
          quickReplyButton("💼 وظائف", ".وظائف"),
          quickReplyButton("🎁 يومي", ".يومي"),
          quickReplyButton("🛍️ المتجر", ".المتجر"),
        ],
      },
      isGroup ? null : m
    );
  } catch {
    // الاحتياطي بلا رابط خام/توكن — زر CTA فقط، وإرشاد إعادة المحاولة عند تعذّره
    if (!isGroup) return m.reply(fallbackText);
    await conn.sendMessage(m.sender, { text: fallbackText }).catch(() => {});
  }
  if (isGroup) return m.reply("📨 أرسلت لك رابط بنكك في الخاص — افتحه من هناك 🏦");
};

handler.command = ["بنك"];
handler.usage = ["بنك"];
handler.category = "bank";
handler.desc = "بطاقة بنك MUSASHI التفاعلية — تفتح صفحة البنك داخل واتساب برابط موقّع آمن، مع قسم ميزات البنك كاملاً (وظائف، مكافآت، متجر، هدايا، ادخار، شهادات، تأمين، حوالات مجدولة، قروض، ثروات) وأزرار سريعة.";

export default handler;
