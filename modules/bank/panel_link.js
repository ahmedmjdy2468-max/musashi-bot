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
import { publicWebBase, signWebToken } from "../../lib/bankWeb.js";

const handler = async (m, { conn }) => {
  const base = publicWebBase();
  if (!base) {
    return m.reply([
      "⚙️ لوحة تحكم البوت غير مهيأة بعد — اطلب من المالك ضبط GAMES_URL (HTTPS عام) ثم أعد المحاولة.",
      "حتى تُضبط، الأقسام تعمل من واتساب مباشرة:",
      "🎴 الغاتشا: *.غاتشا* · 🗡️ الأسلحة: *.الاسلحة* · 🏦 البنك: *.بنك*",
      "👑 الصدارة: *.توب* · 🎮 مركز الألعاب: *.مركز_الألعاب* · ⚔️ العشائر: *.عشيرة*",
    ].join("\n"));
  }
  const params = new URLSearchParams({
    c: String(m.chat || ""), u: String(m.sender || ""),
    n: String(m.pushName || ""), t: signWebToken({ u: m.sender, c: m.chat }),
  });
  const q = `?${params.toString()}`;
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
        openWebviewButton("🎛️ افتح لوحة التحكم", `${base}/panel${q}`),
        ctaUrlButton("🌐 فتح في المتصفح", `${base}/panel${q}`),
        ctaUrlButton("🎮 مركز الألعاب", `${base}/hub${q}`),
        ctaUrlButton("🎴 الغاتشا", `${base}/games/gacha${q}`),
        ctaUrlButton("🗡️ الأسلحة", `${base}/weapons${q}`),
        ctaUrlButton("🏦 البنك", `${base}/bank${q}`),
        ctaUrlButton("👑 الصدارة", `${base}/top${q}`),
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
