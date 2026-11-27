/**
 * 🔱 MUSASHI BOT · modules/manga/manga.js
 * الواجهة الرئيسية لمكتبة المانجا/المانهوا: القائمة، البحث، الأكثر شعبية، الجديدة.
 * المصدر: MangaDex API الرسمي المفتوح (محتوى آمن فقط).
 */
import { IDENTITY } from "../../core/theme.js";
import { errorBox } from "../../core/errors.js";
import { searchManga, listPopular, listLatest } from "../../core/mangadex.js";
import { setSearchResults } from "../../core/mangalib.js";
import { quickReplyButton, singleSelectButton, sendInteractiveCard } from "../../lib/interactive.js";

export function formatResultLines(results) {
  return results.map((r, i) => {
    const chapters = r.lastChapter ? `حتى الفصل ${r.lastChapter}` : "فصول متاحة";
    return `*${i + 1}.* ${r.title}\n     ${r.statusLabel} • ${chapters}${r.titleEn ? ` • ${r.titleEn}` : ""}`;
  });
}

export function buildResultSections(results) {
  return [
    {
      title: "📖 نتائج المانجا — اختر للتفاصيل",
      rows: results.slice(0, 8).map((r, i) => ({
        title: `${i + 1}. ${r.title}`.slice(0, 24),
        description: `${r.statusLabel}${r.titleEn ? ` • ${r.titleEn}` : ""}`.slice(0, 60),
        id: `.عمل ${i + 1}`,
      })),
    },
  ];
}

async function sendResultsList(m, conn, results, heading) {
  if (!results.length) {
    return m.reply(
      errorBox({
        title: "لا نتائج",
        reason: "المصدر لم يجد عملاً مطابقاً بهذا الاسم (جرّب الاسم الإنجليزي).",
        fix: "اكتب الاسم بخطوط بسيطة أو بحروف لاتينية.",
        example: ".مانجا one piece",
      })
    );
  }
  setSearchResults(m.chat, results);
  const body = [
    `╭─┰─┰─╼ ${heading} ╾─┰─┰─╮`,
    ...formatResultLines(results.slice(0, 8)),
    "╰─┰─┰─┰──────────┰─┰─┰─╯",
    `اختر عملاً من القائمة لعرض تفاصيله.`,
  ].join("\n");
  return sendInteractiveCard(
    conn,
    m.chat,
    {
      title: IDENTITY.botName,
      body,
      buttons: [singleSelectButton("📂 اختر عملاً", buildResultSections(results))],
    },
    m
  );
}

const MENU_ROWS = [
  { title: "🔍 البحث عن مانجا", description: "اكتب .مانجا ثم اسم العمل", id: ".مانجا ناروتو" },
  { title: "🔥 الأكثر شعبية", description: "الأعمال الأكثر متابعة الآن", id: ".مانجا شعبية" },
  { title: "🆕 الإصدارات الجديدة", description: "آخر ما نزل من فصول", id: ".مانجا جديدة" },
  { title: "📚 مكتبتي", description: "مفضلتك ومتابعاتك وتقدمك", id: ".مكتبتي" },
  { title: "📖 متابعة القراءة", description: "أكمل من حيث توقفت", id: ".متابعة_القراءة" },
  { title: "🌙 الوضع الليلي", description: "تعتيم صفحات القراءة", id: ".وضع_ليلي" },
];

const handler = async (m, { conn, args }) => {
  const query = (args || []).join(" ").trim();
  const sub = query.toLowerCase();

  if (!query) {
    const body = [
      "╭─┰─┰─╼ 📖 مكتبة المانجا ╾─┰─┰─╮",
      "│ البحث بالعربية أو الإنجليزية،",
      "│ القراءة فصلاً بفصل، والتحميل CBZ/PDF.",
      "│ المصدر: MangaDex (مفتوح وقانوني).",
      "╰─┰─┰─┰──────────┰─┰─┰─╯",
    ].join("\n");
    return sendInteractiveCard(
      conn,
      m.chat,
      {
        title: "مكتبة المانجا",
        body,
        buttons: [
          quickReplyButton("🔥 الأكثر شعبية", ".مانجا شعبية"),
          quickReplyButton("🆕 الجديدة", ".مانجا جديدة"),
          quickReplyButton("📚 مكتبتي", ".مكتبتي"),
          singleSelectButton("📜 بقية الخيارات", [{ title: "خيارات", rows: MENU_ROWS }]),
        ],
      },
      m
    );
  }

  try {
    if (["شعبية", "popular", "🔥"].includes(sub)) {
      return await sendResultsList(m, conn, await listPopular({ limit: 8 }), "🔥 الأكثر شعبية");
    }
    if (["جديدة", "new", "🆕"].includes(sub)) {
      return await sendResultsList(m, conn, await listLatest({ limit: 8 }), "🆕 الإصدارات الجديدة");
    }
    return await sendResultsList(m, conn, await searchManga(query, { limit: 8 }), `🔍 نتائج: ${query}`);
  } catch (e) {
    const limited = String(e?.message) === "RATE_LIMITED";
    return m.reply(
      errorBox({
        title: "تعذر الاتصال بالمصدر",
        reason: limited
          ? "تجاوزنا حد المعدل المسموح من MangaDex مؤقتاً."
          : `المصدر لا يستجيب الآن (${String(e?.message).slice(0, 40)}).`,
        fix: "انتظر دقيقة ثم أعد المحاولة.",
        example: ".مانجا ناروتو",
      })
    );
  }
};

handler.command = ["مانجا", "مانهوا", "مانها"];
handler.category = "manga";
handler.usage = ["مانجا [اسم العمل]", "مانجا شعبية", "مانجا جديدة", "مانهوا [اسم العمل]", "مانها [اسم العمل]"];
handler.desc = "مكتبة المانجا والمانهوا: بحث، قراءة، تحميل، مفضلة، ومتابعة — من MangaDex.";

export default handler;
