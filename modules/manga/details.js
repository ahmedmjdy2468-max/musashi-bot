/**
 * 🔱 MUSASHI BOT · modules/manga/details.js
 * بطاقة تفاصيل العمل عبر محرك المصادر الموحّد: الغلاف، الوصف، التصنيفات، المؤلف، حالة النشر،
 * أحدث فصل، اسم المصدر، وروابط المصادر الأخرى — مع أزرار (قراءة / تحميل / مفضلة / متابعة / رجوع).
 * المصادر link-only تحصل على زر رابط رسمي فقط دون قراءة أو تحميل.
 */
import { IDENTITY } from "../../core/theme.js";
import { errorBox } from "../../core/errors.js";
import { getDetails, getChapters, officialUrlFor } from "../../core/mangasources/index.js";
import { resolveMangaRef, setSearchResults, isFavorited, isFollowing } from "../../core/mangalib.js";
import { quickReplyButton, singleSelectButton, sendInteractiveCard } from "../../lib/interactive.js";

export function formatDetailsLines(d, chaptersCount) {
  const desc = d.description ? d.description.slice(0, 280) + (d.description.length > 280 ? "…" : "") : "لا يوجد وصف.";
  const lines = [
    `╭─┰─┰─┝ 📖 ${d.title.slice(0, 30)} ┎─┰─┰─╮`,
    `│ ✍️ المؤلف: ${d.author || "غير معروف"}`,
    `│ 🎨 الرسام: ${d.artist || (d.author || "غير معروف")}`,
    `│ 🏷️ التصنيف: ${d.tags.length ? d.tags.join("، ") : "غير محدد"}`,
    `│ 📊 الحالة: ${d.statusLabel}`,
    `│ 📚 الفصول: ${chaptersCount || (d.lastChapter ? `حتى ${d.lastChapter}` : "غير متاحة")}`,
    `│ 🌐 المصدر: ${d.sourceLabel}`,
    `│`,
    `│ 📝 ${desc.replace(/\n+/g, " ")}`,
  ];
  if (d.titleEn) lines.push(`│ 🌍 الاسم الأصلي: ${d.titleEn}`);
  if (d.alsoOn?.length) lines.push(`│ 🔁 متوفر أيضاً في: ${d.alsoOn.map((x) => x.sourceLabel).join("، ")}`);
  return lines;
}

const handler = async (m, { conn, args }) => {
  const ref = (args || [])[0];
  if (!ref) {
    return m.reply(
      errorBox({
        title: "أمر ناقص",
        reason: "تحتاج رقم نتيجة من البحث أو معرف العمل.",
        fix: "ابحث أولاً ثم اختر رقماً من القائمة.",
        example: ".مانجا ناروتو ثم .عمل 1",
      })
    );
  }

  const id = resolveMangaRef(ref, m.chat) || (/^[0-9a-f-]{36}$/i.test(ref) ? ref : null);
  if (!id) {
    return m.reply(
      errorBox({
        title: "مرجع غير صالح",
        reason: "الرقم ليس ضمن آخر نتائج بحث في هذه المحادثة.",
        fix: "ابحث من جديد ثم اختر رقماً من القائمة.",
        example: ".مانجا ناروتو",
      })
    );
  }

  try {
    const d = await getDetails(id);
    if (!d) throw new Error("NOT_FOUND");
    const readable = d.sourceReading === "full";
    const chapters = readable ? await getChapters(id).catch(() => []) : [];
    setSearchResults(m.chat, [d]);
    const latest = chapters[0]?.chapter || d.lastChapter || null;
    const lines = formatDetailsLines(d, chapters.length);
    lines.push(`│ 🕐 آخر فصل متاح: ${latest || "—"}`);
    if (readable && !chapters.length) lines.push(`│ 📌 الفصول هنا تُقرأ من الناشر الرسمي:`);
    lines.push(`╰─┰─┰─┰─┰─┰─┰─┰─┰─┰─┰─┰─┰─╯`);

    const officialUrl = officialUrlFor(id);
    const favMark = isFavorited(m.sender, id) ? "⭐ في المفضلة" : "⭐ مفضلة";
    const followMark = isFollowing(m.sender, id) ? "🔔 إلغاء المتابعة" : "🔔 متابعة";

    const buttons = readable && chapters.length
      ? [
          quickReplyButton("📖 قراءة أحدث فصل", `.اقرأ ${id}`),
          quickReplyButton("📥 تحميل أحدث فصل", `.تحميل_مانجا ${id}`),
          quickReplyButton(favMark, `.مفضلة_مانجا ${id}`),
          singleSelectButton("📜 خيارات أخرى", [
            {
              title: "خيارات العمل",
              rows: [
                { title: followMark, description: "تنبيه عند صدور فصل جديد", id: `.متابعة_مانجا ${id}` },
                { title: "📜 قائمة الفصول", description: `متاح ${chapters.length} فصل`, id: `.فصول ${id}` },
                { title: "🌐 القراءة في الموقع", description: String(officialUrl || "").slice(0, 55), id: `.رابط_مانجا ${id}` },
                { title: "🔙 رجوع للقائمة", description: "مكتبة المانجا", id: ".مانجا" },
              ],
            },
          ]),
        ]
      : [
          quickReplyButton("🌐 القراءة في الموقع", `.رابط_مانجا ${id}`),
          quickReplyButton("🔙 رجوع للقائمة", ".مانجا"),
        ];

    const body = lines.join("\n") + (readable && chapters.length ? "" : `\n${officialUrl || ""}`);
    return sendInteractiveCard(
      conn,
      m.chat,
      { title: IDENTITY.botName, body, image: d.coverUrl, buttons },
      m
    );
  } catch (e) {
    return m.reply(
      errorBox({
        title: "تعذر جلب التفاصيل",
        reason: `المصدر لا يستجيب (${String(e?.message).slice(0, 40)}).`,
        fix: "أعد المحاولة بعد لحظات، أو اكتب .مصادر لرؤية حالة المصادر.",
        example: ".مصادر",
      })
    );
  }
};

handler.command = ["عمل", "تفاصيل_مانجا"];
handler.category = "manga";
handler.usage = ["عمل <رقم النتيجة>", "تفاصيل_مانجا <رقم النتيجة>"];
handler.desc = "بطاقة تفاصيل العمل من مصدره: وصف، مؤلف، حالة، وآخر فصل، مع اسم المصدر وروابطه.";

export default handler;
