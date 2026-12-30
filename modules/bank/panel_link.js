/**
 * 🕹️ MUSASHI BOT · modules/bank/panel_link.js
 * .لوحة_البوت — الأمر الواحد لفتح «لوحة تحكم البوت» الموحدة (/panel).
 * بطاقة تفاعلية بأزرار موقّعة HMAC: اللوحة + مركز الألعاب + الغاتشا +
 * الأسلحة + البنك + الصدارة — كل قسم ظاهر من هنا بلا بحث.
 * في المجموعات تُرسل البطاقة في الخاص (روابط موقّعة لا تُشارك).
 * بلا GAMES_URL عام يشرح الضبط بدل إرسال رابط ميت.
 */
import { IDENTITY } from "../../core/theme.js";
import { openWebviewButton, ctaUrlButton, sendInteractiveCard, webCtaFallback } from "../../lib/interactive.js";
import { publicWebBase } from "../../lib/bankWeb.js";
import { scopedWebLink } from "../../lib/bank/webToken.js";
import { buildSectionHtml, sendHtmlAppMessage } from "../../lib/htmlApp.js";

const handler = async (m, { conn }) => {
  const isGroup0 = String(m.chat || "").endsWith("@g.us");
  const htmlOk = await sendHtmlAppMessage(m, conn, {
    jid: isGroup0 ? m.sender : m.chat, title: "لوحة تحكم MUSASHI", label: "🎛️ اضغط لفتح اللوحة",
    html: buildSectionHtml({
      icon: "🎛️", title: "لوحة تحكم البوت", subtitle: "كل الأقسام تفتح داخل واتساب بأوامرها",
      sections: [{ title: "🧭 الأقسام", lines: ["🎮 الألعاب والشطرنج والدومينو", "🏦 بنك المون والصدارة", "🎴 الغاتشا و🗡️ الأسلحة", "⚔️ العشائر · 📚 المانجا · ⚙️ التنصيب"] }],
      commands: [
        { cmd: ".العاب", label: "الألعاب" }, { cmd: ".بنك", label: "البنك" },
        { cmd: ".غاتشا", label: "الغاتشا" }, { cmd: ".الاسلحة", label: "الأسلحة" },
        { cmd: ".توب", label: "الصدارة" }, { cmd: ".مركز_الألعاب", label: "المركز" },
        { cmd: ".عشيرة", label: "العشائر" }, { cmd: ".شطرنج", label: "الشطرنج" },
      ],
    }),
  });
  if (htmlOk) {
    if (isGroup0) return m.reply("📩 أرسلت لك لوحة تحكم البوت في الخاص 🕹️");
    return;
  }
  const base = publicWebBase();
  if (!base) {
    return m.reply([
      "⚙️ لوحة تحكم البوت غير مهيأة بعد — اطلب من المالك ضبط GAMES_URL (HTTPS عام) ثم أعد المحاولة.",
      "حتى تُضبط، الأقسام تعمل من واتساب مباشرة:",
      "🎴 الغاتشا: *.غاتشا* · 🗡️ الأسلحة: *.الاسلحة* · 🏦 البنك: *.بنك*",
      "👑 الصدارة: *.توب* · 🎮 مركز الألعاب: *.مركز_الألعاب* · ⚔️ العشائر: *.عشيرة*",
    ].join("\n"));
  }
  // كل قسم بتوكن نطاقه الخاص، ساعة واحدة، و?t= فقط داخل زر CTA الأخضر
  const link = (path, scope) => scopedWebLink(base, path, { u: m.sender, c: m.chat, scope });
  const body = [
    "🕹️ *لوحة تحكم البوت* — كل شيء في مكان واحد:",
    "🎴 الغاتشا · 🗡️ الأسلحة · 🏦 بنك المون · 👑 الصدارة",
    "🎮 مركز الألعاب · ⚔️ العشائر · ⚙️ تنصيب · 📚 مانجا · 🩺 حالة",
    "> اضغط زرًا بالأسفل، أو اكتب الأمر مباشرة في أي وقت:",
    "> *.غاتشا* · *.الاسلحة* · *.بنك* · *.توب* · *.مركز_الألعاب* · *.عشيرة*",
    "> 👇 اضغط الزر الأخضر بالأسفل لفتح لوحتك — بلا روابط مكشوفة.",
  ].join("\n");
  const fallbackBody = webCtaFallback(body, ".لوحة_البوت");
  const isGroup = String(m.chat || "").endsWith("@g.us");
  const target = isGroup ? m.sender : m.chat;
  try {
    await sendInteractiveCard(conn, target, {
      title: "🕹️ لوحة تحكم البوت",
      body,
      fallbackBody,
      footer: IDENTITY.signature,
      // نفس نمط زر المانجا: «افتح» + «فتح في المتصفح» أولًا، ثم أقسام CTA
      buttons: [
        openWebviewButton("🎛️ افتح لوحة التحكم", link("/panel", "panel")),
        ctaUrlButton("🌐 فتح في المتصفح", link("/panel", "panel")),
        ctaUrlButton("🎮 مركز الألعاب", link("/hub", "games")),
        ctaUrlButton("🎴 الغاتشا", link("/games/gacha", "gacha")),
        ctaUrlButton("🗡️ الأسلحة", link("/weapons", "weapons")),
        ctaUrlButton("🏦 البنك", link("/bank", "bank")),
        ctaUrlButton("👑 الصدارة", link("/top", "top")),
      ],
    }, isGroup ? null : m);
  } catch {
    if (!isGroup) return m.reply(fallbackBody);
    await conn.sendMessage(m.sender, { text: fallbackBody }).catch(() => m.reply(fallbackBody));
  }
  if (isGroup) return m.reply("📩 أرسلت لك رابط لوحة تحكم البوت في الخاص 🕹️");
};

handler.command = ["لوحة_البوت", "لوحه_البوت", "اللوحة_الموحدة"];
handler.category = "bank";
handler.usage = ["لوحة_البوت"];
handler.desc = "الأمر الواحد للوحة تحكم البوت: غاتشا وأسلحة وبنك وصدارة ومركز ألعاب وعشائر وتنصيب ومانجا بأزرار موقّعة.";

export default handler;
