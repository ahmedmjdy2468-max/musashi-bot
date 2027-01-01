/**
 * 🔱 MUSASHI BOT · modules/system/legal.js
 * بطاقة «قوانين موساشي» القانونية — أزرار CTA خضراء لصفحات الموقع القانونية:
 * سياسة الخصوصية / شروط الاستخدام / حقوق النشر (#/privacy · #/terms ·
 * #/copyright على موقع المانجا، بنفس نطاق أوامر الويب الحالية).
 *
 * ⚠️ تعارض أسماء موثّق: «.قوانين» محجوز أصلًا لقوانين المجموعة في
 * modules/admin/welcome-rules.js (ومعه .تعيين_قوانين/.القوانين) — لا يُعاد
 * تسجيله هنا حتى لا يستبدل السجلُّ أحدَهما صامتًا. بدلًا من ذلك:
 * - .قوانين في الخاص → هذه البطاقة وحدها (كان يردّ «نفّذ داخل المجموعة»).
 * - .قوانين في المجموعة → قوانين المجموعة كما هي + هذه البطاقة بعدها.
 * - .قوانين قانوني → هذه البطاقة وحدها في أي سياق.
 * - أسماء مباشرة هنا: .قوانين_موساشي / .الخصوصية / .شروط_الاستخدام / .حقوق_النشر.
 * لا رابط طويل/توكن/رقم في نص الرسالة، ويعمل في المجموعات والخاص
 * (على نمط modules/search/anime_web.js وmodules/manga/manga_web.js).
 */
import { IDENTITY } from "../../core/theme.js";
import { ctaUrlButton, sendInteractiveCard, webCtaFallback } from "../../lib/interactive.js";
import { mangaSiteLink } from "../../lib/mangaAppDownload.js";
import { MENU_BORDER, creditLine } from "../../core/menuStyle.js";

/** الصفحات القانونية على موقع المانجا — مسار hash لكل زر. */
export const LEGAL_PAGES = [
  { label: "🔒 سياسة الخصوصية", hash: "#/privacy" },
  { label: "📜 شروط الاستخدام", hash: "#/terms" },
  { label: "©️ حقوق النشر", hash: "#/copyright" },
];

/** بطاقة الصفحات القانونية — قابلة للفحص في الاختبارات. */
export function legalCard() {
  const siteUrl = mangaSiteLink();
  const available = Boolean(siteUrl);
  const body = [
    MENU_BORDER,
    "┃⚖️ 〘 قوانين موساشي — الصفحات القانونية 〙",
    MENU_BORDER,
    "> 🔒 سياسة الخصوصية: بياناتك وكيف نتعامل معها",
    "> 📜 شروط الاستخدام: قواعد استخدام مواقع موساشي وخدماتها",
    "> ©️ حقوق النشر: ملكية المحتوى وطلبات الإزالة",
    "",
    available
      ? "> 👇 اضغط أحد الأزرار الخضراء لفتح الصفحة."
      : "> ⚙️ خدمة الموقع غير جاهزة بعد. اطلب من المالك تهيئتها ثم أعد المحاولة.",
    MENU_BORDER,
    `> *${creditLine()}*`,
  ].join("\n");

  return {
    title: "⚖️ قوانين موساشي",
    body,
    fallbackBody: available ? webCtaFallback(body, ".قوانين") : body,
    footer: IDENTITY.signature,
    buttons: available
      ? LEGAL_PAGES.map((p) => ctaUrlButton(p.label, `${siteUrl}${p.hash}`))
      : [],
  };
}

/** إرسال البطاقة القانونية — يُستخدم من هنا ومن .قوانين في welcome-rules. */
export async function sendLegalCard(conn, m) {
  const card = legalCard();
  try {
    await sendInteractiveCard(conn, m.chat, card, m);
  } catch {
    return m.reply(card.fallbackBody);
  }
}

const handler = async (m, { conn }) => sendLegalCard(conn, m);

handler.command = ["قوانين_موساشي", "الخصوصية", "شروط_الاستخدام", "حقوق_النشر"];
handler.usage = [".قوانين_موساشي", ".الخصوصية", ".شروط_الاستخدام", ".حقوق_النشر"];
handler.category = "info";
handler.desc = "يرسل بطاقة «قوانين موساشي» بأزرار خضراء لصفحات سياسة الخصوصية وشروط الاستخدام وحقوق النشر على الموقع — يعمل في المجموعات والخاص، وهو نفسه ما يرسله .قوانين في الخاص (وفي المجموعة يرفقه بعد قوانين المجموعة).";
export default handler;
