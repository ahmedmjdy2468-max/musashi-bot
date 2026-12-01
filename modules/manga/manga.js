/**
 * 🔱 MUSASHI BOT · modules/manga/manga.js
 * الواجهة الرئيسية لمكتبة المانجا/المانهوا: القائمة، البحث متعدد المصادر، الأكثر شعبية، الجديدة،
 * وأمر .مصادر لعرض حالة كل مصدر (المتاح، المعطّل، والمغلق — بشفافية كاملة).
 * المحرك: core/mangasources (MangaDex + NatoManga للقراءة، MangaUpdates + اونما للروابط).
 */
import { IDENTITY } from "../../core/theme.js";
import { errorBox } from "../../core/errors.js";
import { listPopular, listLatest } from "../../core/mangadex.js";
import { searchAll, tagAs, getSourceHealth } from "../../core/mangasources/index.js";
import { setSearchResults } from "../../core/mangalib.js";
import { quickReplyButton, singleSelectButton, sendInteractiveCard } from "../../lib/interactive.js";

export function formatResultLines(results) {
  return results.map((r, i) => {
    const chapters = r.lastChapter ? `حتى الفصل ${r.lastChapter}` : "فصول متاحة";
    const also = r.alsoOn?.length ? ` • أيضاً: ${r.alsoOn.map((x) => x.sourceLabel).join("، ")}` : "";
    return `*${i + 1}.* ${r.title}\n     🌐 ${r.sourceLabel} • ${r.statusLabel} • ${chapters}${r.titleEn ? ` • ${r.titleEn}` : ""}${also}`;
  });
}

export function buildResultSections(results) {
  return [
    {
      title: "📖 نتائج المانجا — اختر للتفاصيل",
      rows: results.slice(0, 8).map((r, i) => ({
        title: `${i + 1}. ${r.title}`.slice(0, 24),
        description: `${r.sourceLabel} • ${r.statusLabel}${r.titleEn ? ` • ${r.titleEn}` : ""}`.slice(0, 60),
        id: `.عمل ${i + 1}`,
      })),
    },
  ];
}

function sourcesReport() {
  const health = getSourceHealth();
  const lines = [
    "╭─┰─┰─┝ 🌐 مصادر المانجا ┎─┰─┰─╮",
    ...health.map((s) => {
      const state = !s.searchable ? "➖ غير قابل للبحث" : s.status.ok ? "✅ يعمل" : `⚠️ متعطل (${s.status.consecutiveFails})`;
      return `│ ${s.label}: ${state}\n│    ${s.note}`;
    }),
    "╰─┰─┰─┰─┰─┰─┰─┰─┰─┰─┰─┰─┰─╯",
    "لا نتائج مُخترَعة: ما لا نستطيع الوصول إليه لا يظهر أصلاً.",
  ];
  return lines.join("\n");
}

async function sendResultsList(m, conn, results, heading) {
  if (!results.length) {
    return m.reply(
      errorBox({
        title: "لا نتائج",
        reason: "لم يجد أي مصدر متاح عملاً مطابقاً بهذا الاسم (جرّب الاسم الإنجليزي).",
        fix: "اكتب الاسم بخطوط بسيطة أو بحروف لاتينية.",
        example: ".مانجا one piece",
      })
    );
  }
  setSearchResults(m.chat, results);
  const body = [
    `╭─┰─┰─┝ ${heading} ┎─┰─┰─╮`,
    ...formatResultLines(results.slice(0, 8)),
    "╰─┰─┰─┰─┰─┰─┰─┰─┰─┰─┰─┰─┰─╯",
    "اختر عملاً من القائمة لعرض تفاصيله. المصدر مذكور تحت كل نتيجة.",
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
  { title: "🌐 حالة المصادر", description: "أي المواقع يعمل الآن؟", id: ".مصادر" },
  { title: "📚 مكتبتي", description: "مفضلتك ومتابعاتك وتقدمك", id: ".مكتبتي" },
  { title: "📖 متابعة القراءة", description: "أكمل من حيث توقفت", id: ".متابعة_القراءة" },
  { title: "🌙 الوضع الليلي", description: "تعتميم صفحات القراءة", id: ".وضع_ليلي" },
];

const handler = async (m, { conn, args, command }) => {
  const cmd = String(command || "").replace(/^[./!]/, "");

  if (cmd === "مصادر") {
    return m.reply(sourcesReport());
  }

  const query = (args || []).join(" ").trim();
  const sub = query.toLowerCase();

  if (!query) {
    const body = [
      "╭─┰─┰─┝ 📖 مكتبة المانجا ┎─┰─┰─╮",
      "│ البحث بالعربية أو الإنجليزية في عدة مصادر معاً،",
      "│ القراءة فصلاً بفصل، والتحميل CBZ/PDF.",
      "│ المصادر: MangaDex وNatoManga (قراءة كاملة)،",
      "│ MangaUpdates واونما (بيانات وروابط).",
      "│ اكتب .مصادر لعرض حالة كل موقع.",
      "╰─┰─┰─┰─┰─┰─┰─┰─┰─┰─┰─┰─┰─╯",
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
      return await sendResultsList(m, conn, (await listPopular({ limit: 8 })).map((r) => tagAs(r, "mdx")), "🔥 الأكثر شعبية — MangaDex");
    }
    if (["جديدة", "new", "🆕"].includes(sub)) {
      return await sendResultsList(m, conn, (await listLatest({ limit: 8 })).map((r) => tagAs(r, "mdx")), "🆕 الإصدارات الجديدة — MangaDex");
    }
    const { results, sourcesTried, sourcesFailed } = await searchAll(query, { limitPerSource: 6 });
    if (!results.length && sourcesFailed.length && sourcesTried.length === sourcesFailed.length) {
      return m.reply(
        errorBox({
          title: "كل المصادر متعطلة حالياً",
          reason: `تعذّر الوصول إلى ${sourcesFailed.length} مصادر دفعة واحدة.`,
          fix: "انتظر دقائق ثم أعد المحاولة، أو اكتب .مصادر لرؤية الحالة.",
          example: ".مصادر",
        })
      );
    }
    return await sendResultsList(m, conn, results, `🔍 نتائج: ${query}`);
  } catch (e) {
    const limited = String(e?.message) === "RATE_LIMITED";
    return m.reply(
      errorBox({
        title: "تعذر الاتصال بالمصادر",
        reason: limited
          ? "تجاوزنا حد المعدل المسموح من MangaDex مؤقتاً."
          : `المصادر لا تستجيب الآن (${String(e?.message).slice(0, 40)}).`,
        fix: "انتظر دقيقة ثم أعد المحاولة، أو اكتب .مصادر لرؤية الحالة.",
        example: ".مانجا ناروتو",
      })
    );
  }
};

handler.command = ["مانجا", "مانهوا", "مانها", "مصادر"];
handler.category = "manga";
handler.usage = ["مانجا [اسم العمل]", "مانجا شعبية", "مانجا جديدة", "مانهوا [اسم العمل]", "مانها [اسم العمل]", "مصادر"];
handler.desc = "مكتبة المانجا والمانهوا: بحث موحد في عدة مصادر مع إظهار اسم المصدر، قراءة، تحميل، مفضلة، ومتابعة.";

export default handler;
