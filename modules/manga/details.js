/**
 * 🔱 MUSASHI BOT · modules/manga/details.js
 * بطاقة تفاصيل العمل: الغلاف، الوصف، التصنيفات، المؤلف والرسام، حالة النشر،
 * أحدث فصل، وأزرار (قراءة / تحميل / مفضلة / متابعة / قائمة الفصول / رجوع).
 */
import { IDENTITY } from "../../core/theme.js";
import { errorBox } from "../../core/errors.js";
import { getMangaDetails, getChapters } from "../../core/mangadex.js";
import { resolveMangaRef, setSearchResults, isFavorited, isFollowing } from "../../core/mangalib.js";
import { quickReplyButton, singleSelectButton, sendInteractiveCard } from "../../lib/interactive.js";

const OFFICIAL_URL = (id) => `https://mangadex.org/title/${id}`;

export function formatDetailsLines(d, chaptersCount) {
  const desc = d.description ? d.description.slice(0, 280) + (d.description.length > 280 ? "…" : "") : "لا يوجد وصف.";
  const lines = [
    `╭─┰─┰─╼ 📖 ${d.title.slice(0, 30)} ╾─┰─┰─╮`,
    `│ ✍️ المؤلف: ${d.author || "غير معروف"}`,
    `│ 🎨 الرسام: ${d.artist || (d.author || "غير معروف")}`,
    `│ 🏷️ التصنيف: ${d.tags.length ? d.tags.join("، ") : "غير محدد"}`,
    `│ 📊 الحالة: ${d.statusLabel}`,
    `│ 📚 الفصول: ${chaptersCount || (d.lastChapter ? `حتى ${d.lastChapter}` : "غير متاح")}`,
    `│ 🌐 المصدر: MangaDex`,
    `│`,
    `│ 📝 ${desc.replace(/\n+/g, " ")}`,
  ];
  if (d.titleEn) lines.push(`│ 🌍 الاسم الأصلي: ${d.titleEn}`);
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
    const d = await getMangaDetails(id);
    if (!d) throw new Error("NOT_FOUND");
    const chapters = await getChapters(id).catch(() => []);
    setSearchResults(m.chat, [d]);
    const latest = chapters[0]?.chapter || d.lastChapter || null;
    const lines = formatDetailsLines(d, chapters.length);
    lines.push(`│ 🆕 آخر فصل متاح: ${latest || "—"}`);
    if (!chapters.length) lines.push(`│ 📌 الفصول هنا تُقرأ من الناشر الرسمي:`);
    lines.push(`╰─┰─┰─┰──────────┰─┰─┰─╯`);

    const favMark = isFavorited(m.sender, id) ? "⭐ في المفضلة" : "⭐ مفضلة";
    const followMark = isFollowing(m.sender, id) ? "🔔 إلغاء المتابعة" : "🔔 متابعة";

    const buttons = chapters.length
      ? [
          quickReplyButton("📖 قراءة أحدث فصل", `.اقرأ ${id}`),
          quickReplyButton("📥 تحميل آخر فصل", `.تحميل_مانجا ${id}`),
          quickReplyButton(favMark, `.مفضلة_مانجا ${id}`),
          singleSelectButton("📜 خيارات أخرى", [
            {
              title: "خيارات العمل",
              rows: [
                { title: followMark, description: "تنبيه عند صدور فصل جديد", id: `.متابعة_مانجا ${id}` },
                { title: "📜 قائمة الفصول", description: `متاح ${chapters.length} فصل`, id: `.فصول ${id}` },
                { title: "🌐 القراءة في الموقع الرسمي", description: OFFICIAL_URL(id).slice(0, 55), id: `.رابط_مانجا ${id}` },
                { title: "🔙 رجوع للقائمة", description: "مكتبة المانجا", id: ".مانجا" },
              ],
            },
          ]),
        ]
      : [
          quickReplyButton("🌐 القراءة في الموقع الرسمي", `.رابط_مانجا ${id}`),
          quickReplyButton("🔙 رجوع للقائمة", ".مانجا"),
        ];

    const body = lines.join("\n") + (chapters.length ? "" : `\n${OFFICIAL_URL(id)}`);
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
        fix: "أعد المحاولة بعد لحظات.",
        example: ".مانجا ناروتو",
      })
    );
  }
};

handler.command = ["عمل", "تفاصيل_مانجا"];
handler.category = "manga";
handler.usage = ["عمل <رقم النتيجة>", "تفاصيل_مانجا <رقم النتيجة>"];
handler.desc = "بطاقة تفاصيل العمل: وصف، مؤلف، حالة، وأحدث فصل مع أزرار القراءة والتحميل.";

export default handler;
