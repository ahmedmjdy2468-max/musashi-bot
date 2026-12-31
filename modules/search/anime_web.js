/**
 * 🔱 MUSASHI BOT · modules/search/anime_web.js
 * بوابة «موساشي أنمي» — موقع أخبار الأنمي داخل البوت على /anime:
 * .انمي / .أنمي / .اخبار_انمي → بطاقة بزر CTA أخضر واحد «افتح موساشي أنمي».
 * لا رابط طويل/توكن/رقم في النص، ويعمل في المجموعات أيضًا (على نمط
 * modules/manga/manga_web.js). صورة الأنمي العشوائية صارت .صورة_انمي.
 */
import { IDENTITY } from "../../core/theme.js";
import { ctaUrlButton, sendInteractiveCard, webCtaFallback } from "../../lib/interactive.js";
import { animeSiteLink } from "../../lib/animeSiteLink.js";
import { MENU_BORDER, creditLine } from "../../core/menuStyle.js";
import { animeSearchFlow } from "./anime_flow.js";

/** بطاقة موقع الأنمي — قابلة للفحص في الاختبارات. */
export function animeWebCard() {
  const siteUrl = animeSiteLink();
  const available = Boolean(siteUrl);
  const body = [
    MENU_BORDER,
    "┃🎌15 〘 موساشي أنمي — أخبار الأنمي 〙",
    MENU_BORDER,
    "> 🎌 أخبار ومقالات الأنمي والموسم الحالي وجدول البث",
    "> 🏆 التريند وTop 10 وبحث فوري عن أنمي وشخصيات واستوديوهات",
    "> 📚 مكتبتك وقوائمك وإشعارات حلقاتك — بحسابك في الموقع",
    "",
    available
      ? "> 👇 اضغط الزر الأخضر: افتح موساشي أنمي."
      : "> ⚙️ خدمة الويب غير مهيأة — اطلب من المالك ضبط GAMES_URL (HTTPS عام)",
    MENU_BORDER,
    `> *${creditLine()}*`,
  ].join("\n");

  return {
    title: "🎌 موساشي أنمي — أخبار الأنمي",
    body,
    fallbackBody: available ? webCtaFallback(body, ".انمي") : body,
    footer: IDENTITY.signature,
    buttons: available ? [ctaUrlButton("🎌 افتح موساشي أنمي", siteUrl)] : [],
  };
}

const handler = async (m, { conn, text }) => {
  const query = String(text || "").trim();
  if (query) return animeSearchFlow(m, conn, query);
  const card = animeWebCard();
  try {
    await sendInteractiveCard(conn, m.chat, card, m);
  } catch {
    return m.reply(card.fallbackBody);
  }
};

handler.command = ["انمي", "أنمي", "اخبار_انمي", "أخبار_انمي"];
handler.usage = [".انمي", ".انمي <اسم>", ".أنمي", ".اخبار_انمي"];
handler.category = "search";
handler.desc = "يرسل زرًا أخضر لفتح موقع «موساشي أنمي» (/anime): أخبار ومقالات الأنمي والموسم الحالي وجدول البث وTop 10 ومكتبتك — يعمل في المجموعات أيضًا.";
export default handler;
