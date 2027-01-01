/**
 * 🔱 MUSASHI BOT · modules/manga/manga_web.js
 * بوابة «مانجا موساشي» — الموقع والتطبيق الاثنان متاحان:
 * .مانجا_ويب / .ويب_مانجا → بطاقة بزرّي CTA أخضرين متساويين:
 * «📱 حمّل التطبيق» (/manga/download) و«🌐 افتح الموقع» (/manga).
 * من يريد يثبّت التطبيق ومن يريد يقرأ من المتصفح مباشرة — نفس الحساب
 * والمكتبة والخدمة. لا رابط طويل/توكن/رقم في النص، وفي المجموعات أيضًا.
 */
import { IDENTITY } from "../../core/theme.js";
import { ctaUrlButton, sendInteractiveCard, webCtaFallback } from "../../lib/interactive.js";
import { mangaAppDownloadLink, mangaAppMeta, mangaSiteLink } from "../../lib/mangaAppDownload.js";
import { MENU_BORDER, creditLine } from "../../core/menuStyle.js";

/** بطاقة الاختيار بين التطبيق والموقع — قابلة للفحص في الاختبارات. */
export function mangaWebCard() {
  const downloadUrl = mangaAppDownloadLink();
  const siteUrl = mangaSiteLink();
  const meta = mangaAppMeta();
  const available = Boolean(downloadUrl && siteUrl);
  const body = [
    MENU_BORDER,
    "┃📚19 〘 مانجا موساشي — موقع وتطبيق 〙",
    MENU_BORDER,
    "> 📚 مكتبتك وقارئك وحسابك — اختر الطريقة اللي تناسبك",
    "> 📱 التطبيق: أيقونة على شاشتك وحفظ فصول على جهازك",
    "> 🌐 الموقع: افتح واقرأ مباشرة من المتصفح بلا تثبيت",
    "> 🔖 نفس الحساب والمفضلة والمتابعات وآخر قراءة في الاثنين",
    `> 📦 إصدار التطبيق ${meta.versionName || "1.0.0"} · أندرويد 7.0 فأحدث`,
    "",
    available
      ? "> 👇 اضغط أحد الزرين الأخضرين: حمّل التطبيق أو افتح الموقع."
      : "> ⚙️ خدمة الموقع غير جاهزة بعد. اطلب من المالك تهيئتها ثم أعد المحاولة.",
    MENU_BORDER,
    `> *${creditLine()}*`,
  ].join("\n");

  return {
    title: "📚 مانجا موساشي — موقع وتطبيق",
    body,
    fallbackBody: available ? webCtaFallback(body, ".مانجا_ويب") : body,
    footer: IDENTITY.signature,
    buttons: available
      ? [
          ctaUrlButton("📱 حمّل التطبيق", downloadUrl),
          ctaUrlButton("🌐 افتح الموقع", siteUrl),
        ]
      : [],
  };
}

const handler = async (m, { conn }) => {
  const card = mangaWebCard();
  try {
    await sendInteractiveCard(conn, m.chat, card, m);
  } catch {
    return m.reply(card.fallbackBody);
  }
};

handler.command = ["مانجا_ويب", "ويب_مانجا", "المانها_الويب"];
handler.usage = [".مانجا_ويب", ".ويب_مانجا", ".المانها_الويب"];
handler.category = "manga";
handler.desc = "يرسل زرين أخضرين لمانجا موساشي: «📱 حمّل التطبيق» للأندرويد (APK) أو «🌐 افتح الموقع» للقراءة مباشرة من المتصفح — نفس الحساب والمكتبة في الاثنين.";
export default handler;
