/**
 * 🔱 MUSASHI BOT · modules/manga/manga_web.js
 * بوابة تطبيق «مانجا موساشي» (Android APK):
 * .مانجا_ويب / .ويب_مانجا → بطاقة بزر CTA أخضر يفتح صفحة تحميل التطبيق
 * (/manga/download) بدل فتح موقع المانجا مباشرة. الموقع والباكند كما هما،
 * والتطبيق يفتح خدمة Musashi الحية نفسها. لا رابط طويل/توكن/رقم في النص.
 */
import { IDENTITY } from "../../core/theme.js";
import { ctaUrlButton, sendInteractiveCard, webCtaFallback } from "../../lib/interactive.js";
import { mangaAppDownloadLink, mangaAppMeta } from "../../lib/mangaAppDownload.js";
import { MENU_BORDER, creditLine } from "../../core/menuStyle.js";

const handler = async (m, { conn }) => {
  const url = mangaAppDownloadLink();
  const meta = mangaAppMeta();
  const body = [
    MENU_BORDER,
    "┃📱19 〘 تطبيق مانجا موساشي 〙",
    MENU_BORDER,
    "> 📚 مكتبتك وقارئك وحسابك في تطبيق أندرويد واحد",
    "> 🔖 مفضلة ومتابعات وآخر قراءة — نفس حسابك في الموقع",
    "> 💾 احفظ الفصول على جهازك واقرأ بلا نت",
    `> 📦 الإصدار ${meta.versionName || "1.0.0"} · أندرويد 7.0 فأحدث`,
    "",
    url
      ? "> ⬇️ اضغط الزر الأخضر لتحميل التطبيق وخطوات التثبيت."
      : "> ⚙️ خدمة الويب غير مهيأة — اطلب من المالك ضبط GAMES_URL (HTTPS عام)",
    MENU_BORDER,
    `> *${creditLine()}*`,
  ].join("\n");

  const fallbackText = url ? webCtaFallback(body, ".مانجا_ويب") : body;
  try {
    await sendInteractiveCard(
      conn,
      m.chat,
      {
        title: "📱 مانجا موساشي — حمّل التطبيق",
        body,
        fallbackBody: fallbackText,
        footer: IDENTITY.signature,
        buttons: url ? [ctaUrlButton("📱 حمّل تطبيق مانجا موساشي", url)] : [],
      },
      m
    );
  } catch {
    return m.reply(fallbackText);
  }
};

handler.command = ["مانجا_ويب", "ويب_مانجا", "المانها_الويب"];
handler.usage = [".مانجا_ويب", ".ويب_مانجا", ".المانها_الويب"];
handler.category = "manga";
handler.desc = "يرسل زر تحميل تطبيق «مانجا موساشي» للأندرويد (APK): مكتبتك وقارئك وحسابك في تطبيق واحد يفتح خدمة موساشي الحية نفسها، مع خطوات التثبيت.";
export default handler;
