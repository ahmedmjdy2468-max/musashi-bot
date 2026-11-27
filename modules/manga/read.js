/**
 * 🔱 MUSASHI BOT · modules/manga/read.js
 * قارئ الفصول: صفحات بجودة جيدة مرسلة على دفعات (تحميل تدريجي)، ترتيب صحيح،
 * حفظ آخر فصل/صفحة وصل إليها المستخدم، تنقل التالي/السابق، ووضع ليلي اختياري.
 * القوائم: .اقرأ للقراءة و .فصول لقائمة فصول العمل.
 */
import { IDENTITY } from "../../core/theme.js";
import { errorBox } from "../../core/errors.js";
import { getChapters, getChapterPages, fetchPageBuffers } from "../../core/mangadex.js";
import { getProgress, saveProgress, getLastRead, getNightMode, resolveMangaRef } from "../../core/mangalib.js";
import { sendMediaAlbum, quickReplyButton, sendInteractiveCard } from "../../lib/interactive.js";

export const READER_BATCH = 8;
const OFFICIAL_URL = (id) => `https://mangadex.org/title/${id}`;

function chapterFloat(c) {
  const n = Number(c);
  return Number.isFinite(n) ? n : -1;
}

/** يحدد (الفصل، بداية الدفعة) حسب الطلب: رقم فصل / التالي / السابق / الأحدث. */
export function pickChapterAndOffset(chapters, progress, mode, chapterNumber) {
  if (!chapters.length) return null;
  const newest = 0;
  if (mode === "number") {
    const target = chapterFloat(chapterNumber);
    const idx = chapters.findIndex((c) => chapterFloat(c.chapter) === target);
    if (idx < 0) return null;
    return { chapter: chapters[idx], offset: 0 };
  }

  const idx = progress
    ? Math.max(0, chapters.findIndex((c) => c.chapter === progress.chapter))
    : newest;
  const ch = chapters[idx];
  const totalPages = ch.pages || Math.max(progress?.totalPages || 0, 1);

  if (mode === "next") {
    if (progress && progress.page + READER_BATCH < totalPages) {
      return { chapter: ch, offset: progress.page + READER_BATCH };
    }
    const prevNewer = chapters[idx - 1];
    return prevNewer ? { chapter: prevNewer, offset: 0 } : { chapter: ch, offset: 0 };
  }
  if (mode === "prev") {
    if (progress && progress.page >= READER_BATCH) {
      return { chapter: ch, offset: progress.page - READER_BATCH };
    }
    const older = chapters[idx + 1];
    return older ? { chapter: older, offset: 0 } : { chapter: ch, offset: 0 };
  }
  return { chapter: ch, offset: progress?.page > 0 ? Math.min(progress.page, Math.max(totalPages - READER_BATCH, 0)) : 0 };
}

/** يعتم الصفحات عند تشغيل الوضع الليلي (يحتاج @napi-rs/canvas، وإلا ترسل الصور كما هي). */
async function maybeDarken(buffers, enabled) {
  if (!enabled || !buffers.length) return buffers;
  try {
    const { createCanvas, loadImage } = await import("@napi-rs/canvas");
    const out = [];
    for (const buf of buffers) {
      const img = await loadImage(buf);
      const canvas = createCanvas(img.width, img.height);
      const ctx = canvas.getContext("2d");
      ctx.drawImage(img, 0, 0);
      ctx.fillStyle = "rgba(0, 0, 0, 0.55)";
      ctx.fillRect(0, 0, img.width, img.height);
      out.push(await canvas.encode("jpeg", 82));
    }
    return out;
  } catch {
    return buffers;
  }
}

/**
 * محرك القراءة المشترك (يستدعيه .اقرأ و .متابعة_القراءة).
 * @returns {Promise<boolean>} true إذا أُرسلت دفعة فعلية.
 */
export async function startReading(m, conn, mangaId, { mode = "newest", chapterNumber = null, mangaTitle = "" } = {}) {
  const jid = m.sender;
  const chapters = await getChapters(mangaId);
  if (!chapters.length) {
    m.reply(
      errorBox({
        title: "لا فصول قابلة للقراءة هنا",
        reason: "هذا العمل إما بلا ترجمة عربية/إنجليزية أو تُقرأ فصوله من الناشر الرسمي.",
        fix: "اقرأه من الموقع الرسمي (القراءة القانونية).",
        example: OFFICIAL_URL(mangaId),
      })
    );
    return false;
  }

  const progress = getProgress(jid, mangaId);
  const picked = pickChapterAndOffset(chapters, progress, mode, chapterNumber);
  if (!picked) {
    m.reply(
      errorBox({
        title: "الفصل غير موجود",
        reason: `لا يوجد فصل بالرقم *${chapterNumber}* في هذا العمل.`,
        fix: "استعرض الأرقام المتاحة عبر .فصول ثم اختر.",
        example: `.فصول ${mangaId.slice(0, 8)}`,
      })
    );
    return false;
  }

  const { chapter, offset } = picked;
  const label = chapter.title ? ` — ${chapter.title}` : "";
  await m.react?.("⏳");
  const pages = await getChapterPages(chapter.id);
  const start = Math.max(0, Math.min(offset, pages.pages.length - 1));
  const slice = pages.pages.slice(start, start + READER_BATCH);

  const buffers = await fetchPageBuffers(slice);
  const darkened = await maybeDarken(buffers, getNightMode(jid));

  const items = darkened.map((media, i) => ({
    type: "image",
    media,
    caption:
      i === 0
        ? `📖 *${mangaTitle || chapter.chapter}*${label}\nالفصل ${chapter.chapter} • الصفحات ${start + 1}-${start + darkened.length} من ${pages.pages.length}\n${chapter.lang === "ar" ? "ترجمة عربية" : "بالإنجليزية"}`
        : "",
  }));
  await sendMediaAlbum(conn, m.chat, items, m);

  saveProgress(jid, mangaId, {
    chapter: chapter.chapter || "1",
    page: start,
    totalPages: pages.pages.length,
    title: mangaTitle || progress?.title || "",
  });
  await m.react?.("✅");

  const hasNext = start + READER_BATCH < pages.pages.length || chapters.findIndex((c) => c.id === chapter.id) > 0;
  const hasPrev = start > 0 || chapters.findIndex((c) => c.id === chapter.id) < chapters.length - 1;
  const navButtons = [];
  if (hasPrev) navButtons.push(quickReplyButton("⬅️ السابق", `.اقرأ ${mangaId} السابق`));
  if (hasNext) navButtons.push(quickReplyButton("➡️ التالي", `.اقرأ ${mangaId} التالي`));
  navButtons.push(quickReplyButton("🔙 القائمة", ".مانجا"));
  await sendInteractiveCard(
    conn,
    m.chat,
    {
      title: IDENTITY.botName,
      body: `حفظنا موضعك: الفصل ${chapter.chapter} • صفحة ${start + 1}. استخدم زر التالي للمتابعة.`,
      buttons: navButtons,
    },
    m
  );
  return true;
}

const handler = async (m, { conn, args }) => {
  const argv = (args || []).filter(Boolean);

  if (!argv.length) {
    const last = getLastRead(m.sender);
    if (last?.id) return startReading(m, conn, last.id, { mode: "next", mangaTitle: last.title });
    return m.reply(
      errorBox({
        title: "لا يوجد عمل محدد",
        reason: "لم تقرأ شيئاً بعد، ولم تُرفق معرف عمل.",
        fix: "ابحث عن عمل ثم اضغط قراءة، أو اكتب الأمر مع رقم النتيجة.",
        example: ".مانجا ناروتو ثم .اقرأ 1",
      })
    );
  }

  const id = resolveMangaRef(argv[0], m.chat) || (/^[0-9a-f-]{36}$/i.test(argv[0]) ? argv[0] : null);
  if (!id) {
    return m.reply(
      errorBox({
        title: "مرجع غير صالح",
        reason: "الرقم ليس ضمن آخر نتائج بحث في هذه المحادثة.",
        fix: "ابحث أولاً ثم اختر رقماً من القائمة.",
        example: ".مانجا ناروتو ثم .اقرأ 1",
      })
    );
  }

  const rest = argv.slice(1).join(" ").trim().toLowerCase();
  const mode = rest === "التالي" ? "next" : rest === "السابق" ? "prev" : rest && !Number.isNaN(Number(rest)) ? "number" : "newest";
  const chapterNumber = mode === "number" ? rest : null;

  try {
    await startReading(m, conn, id, { mode, chapterNumber });
  } catch (e) {
    return m.reply(
      errorBox({
        title: "تعذر فتح الفصل",
        reason: `المصدر لا يستجيب (${String(e?.message).slice(0, 40)}).`,
        fix: "أعد المحاولة بعد لحظات.",
        example: ".اقرأ 1",
      })
    );
  }
};

export function formatChapterList(chapters, { limit = 15 } = {}) {
  return chapters.slice(0, limit).map((c, i) => {
    const lang = c.lang === "ar" ? "🇸🇦" : "🇬🇧";
    return `*${i + 1}.* الفصل ${c.chapter}${c.title ? ` — ${c.title.slice(0, 25)}` : ""} ${lang} (${c.pages || "?"} صفحة)`;
  });
}

/** معالج منفصل لقائمة الفصول (.فصول) — نفس الملف لتفادي تكرار النظام. */
export async function handleChapterList(m, conn, args) {
  const ref = (args || [])[0];
  if (!ref) {
    return m.reply(
      errorBox({
        title: "أمر ناقص",
        reason: "تحتاج رقم نتيجة من البحث.",
        fix: "ابحث ثم اختر رقماً.",
        example: ".مانجا ناروتو ثم .فصول 1",
      })
    );
  }
  const id = resolveMangaRef(ref, m.chat) || (/^[0-9a-f-]{36}$/i.test(ref) ? ref : null);
  if (!id) {
    return m.reply(
      errorBox({
        title: "مرجع غير صالح",
        reason: "الرقم ليس ضمن آخر نتائج بحث في هذه المحادثة.",
        fix: "ابحث من جديد.",
        example: ".مانجا ناروتو",
      })
    );
  }
  try {
    const chapters = await getChapters(id);
    if (!chapters.length) {
      return m.reply(errorBox({
        title: "لا فصول متاحة",
        reason: "الفصول تُقرأ من الناشر الرسمي فقط لهذا العمل.",
        fix: `اقرأه رسمياً: ${OFFICIAL_URL(id)}`,
        example: ".عمل 1",
      }));
    }
    const body = [
      `╭─┰─┰─╼ 📜 الفصول (${chapters.length}) ╾─┰─┰─╮`,
      ...formatChapterList(chapters),
      `╰─┰─┰─┰──────────┰─┰─┰─╯`,
    ].join("\n");
    const rows = chapters.slice(0, 6).map((c, i) => ({
      title: `الفصل ${c.chapter}`.slice(0, 24),
      description: `${c.pages || "?"} صفحة • ${c.lang === "ar" ? "عربي" : "إنجليزي"}`,
      id: `.اقرأ ${id} ${c.chapter}`,
    }));
    return sendInteractiveCard(
      conn,
      m.chat,
      {
        title: IDENTITY.botName,
        body,
        buttons: [
          quickReplyButton("📖 اقرأ الأحدث", `.اقرأ ${id}`),
          singleSelectButton("📂 اختر فصلاً", [{ title: "أحدث الفصول", rows }]),
        ],
      },
      m
    );
  } catch (e) {
    return m.reply(
      errorBox({
        title: "تعذر جلب الفصول",
        reason: `المصدر لا يستجيب (${String(e?.message).slice(0, 40)}).`,
        fix: "أعد المحاولة بعد لحظات.",
        example: ".فصول 1",
      })
    );
  }
}

const readHandler = handler;
readHandler.command = ["اقرأ", "قراءة_مانجا"];
readHandler.category = "manga";
readHandler.usage = ["اقرأ <رقم النتيجة> [رقم الفصل | التالي | السابق]", "قراءة_مانجا <رقم النتيجة>"];
readHandler.desc = "قارئ الفصول: يرسل الصفحات على دفعات مع حفظ موضعك وأزرار تنقل.";

const chaptersHandler = async (m, { conn, args }) => handleChapterList(m, conn, args);
chaptersHandler.command = ["فصول", "قائمة_الفصول"];
chaptersHandler.category = "manga";
chaptersHandler.usage = ["فصول <رقم النتيجة>", "قائمة_الفصول <رقم النتيجة>"];
chaptersHandler.desc = "يعرض قائمة فصول العمل المتاحة (عربي/إنجليزي) مع أزرار قراءة مباشرة.";

export { readHandler, chaptersHandler };
export default readHandler;
