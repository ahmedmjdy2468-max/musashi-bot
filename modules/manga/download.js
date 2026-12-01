/**
 * 🔱 MUSASHI BOT · modules/manga/download.js
 * نظام التحميل: فصل واحد أو مجموعة فصول (حتى 5) بصيغة CBZ (افتراضي) أو PDF،
 * مع منع التحميل المكرر خلال 24 ساعة، قفل ضد التحميلات المتزامنة لنفس المستخدم،
 * حد أقصى للصفحات وحجم الملف، وتخزين مؤقت يُنظف تلقائياً.
 * الملفات لا تُخزن في UltraDB — المراجع فقط.
 */
import { join } from "node:path";
import { mkdirSync, existsSync, statSync, readFileSync, readdirSync, unlinkSync, rmSync, writeFileSync } from "node:fs";
import { IDENTITY } from "../../core/theme.js";
import { errorBox } from "../../core/errors.js";
import { getDetails, getChapters, getChapterPages, fetchPageBuffers, officialUrlFor } from "../../core/mangasources/index.js";
import {
  resolveMangaRef, recordDownload, wasDownloadedRecently,
} from "../../core/mangalib.js";
import { buildPdf, detectImageFormat } from "../../core/mangapdf.js";
import { buildZipStore } from "../../core/zipstore.js";
import { withLock } from "../../core/locks.js";

const EXT_BY_FORMAT = { jpeg: "jpg", jpg: "jpg", png: "png", webp: "webp" };

const MAX_CHAPTERS = 5;
const MAX_PAGES = 300;
const MAX_DOC_BYTES = 45 * 1024 * 1024;
const CACHE_TTL_MS = 6 * 60 * 60 * 1000;

function cacheDir(jid) {
  const safe = String(jid).replace(/[^0-9a-zA-Z]/g, "_");
  const dir = join(process.cwd(), "tmp", "manga", safe);
  mkdirSync(dir, { recursive: true });
  return dir;
}

export function cleanOldCache(now = Date.now()) {
  try {
    const base = join(process.cwd(), "tmp", "manga");
    if (!existsSync(base)) return 0;
    let removed = 0;
    for (const user of readdirSync(base)) {
      const dir = join(base, user);
      for (const f of readdirSync(dir)) {
        const full = join(dir, f);
        try {
          if (now - statSync(full).mtimeMs > CACHE_TTL_MS) {
            unlinkSync(full);
            removed++;
          }
        } catch {}
      }
      try {
        if (!readdirSync(dir).length) rmSync(dir, { recursive: true, force: true });
      } catch {}
    }
    return removed;
  } catch {
    return 0;
  }
}

function chapterFloat(c) {
  const n = Number(c);
  return Number.isFinite(n) ? n : -1;
}

/** يحدد قائمة الفصول المطلوب تحميلها من الوسائط. */
export function selectChaptersForDownload(chapters, argv) {
  const nums = argv.filter((a) => !Number.isNaN(Number(a))).map(Number);
  const format = argv.find((a) => ["pdf", "cbz"].includes(String(a).toLowerCase()))?.toLowerCase() || "cbz";
  let selected;
  if (nums.length >= 2) {
    const [from, to] = [Math.min(nums[0], nums[1]), Math.max(nums[0], nums[1])];
    selected = chapters.filter((c) => {
      const n = chapterFloat(c.chapter);
      return n >= from && n <= to;
    });
  } else if (nums.length === 1) {
    selected = chapters.filter((c) => chapterFloat(c.chapter) === nums[0]);
  } else {
    selected = chapters.slice(0, 1);
  }
  return { selected: selected.slice(0, MAX_CHAPTERS), format };
}

async function downloadChapterPages(chapter) {
  const pages = await getChapterPages(chapter.id);
  const limited = pages.pages.slice(0, MAX_PAGES);
  return fetchPageBuffers(limited);
}

function pad(n) {
  return String(n).padStart(3, "0");
}

export function safeFileName(title, chapters, format) {
  const base = `${title || "manga"}-${chapters.length === 1 ? `ch${chapters[0].chapter}` : `ch${chapters[chapters.length - 1].chapter}-${chapters[0].chapter}`}`
    .replace(/[/\\?%*:|"<>]/g, "")
    .replace(/\s+/g, "_")
    .slice(0, 60);
  return `${base}.${format}`;
}

const handler = async (m, { conn, args }) => {
  const argv = (args || []).filter(Boolean);
  const ref = argv[0];
  if (!ref) {
    return m.reply(
      errorBox({
        title: "أمر ناقص",
        reason: "تحتاج رقم نتيجة من البحث (مع رقم فصل اختياري).",
        fix: "ابحث ثم استخدم: .تحميل_مانجا <رقم> [من] [إلى] [pdf|cbz]",
        example: ".تحميل_مانجا 1 أو .تحميل_مانجا 1 3 5 pdf",
      })
    );
  }

  const id = resolveMangaRef(ref, m.chat) || (/^[0-9a-f-]{36}$/i.test(ref) ? ref : null);
  if (!id) {
    return m.reply(
      errorBox({
        title: "مرجع غير صالح",
        reason: "الرقم ليس ضمن آخر نتائج بحث في هذه المحادثة.",
        fix: "ابحث أولاً ثم اختر رقماً.",
        example: ".مانجا ناروتو ثم .تحميل_مانجا 1",
      })
    );
  }

  const lock = await withLock(`manga:dl:${m.sender}`, async () => { // ttl 10 دقائق للتحميلات الطويلة
    try {
      cleanOldCache();
      const details = await getDetails(id).catch(() => null);
      const mangaTitle = details?.title || "";
      const chapters = await getChapters(id);
      if (!chapters.length) {
        return m.reply(
          errorBox({
            title: "لا فصول قابلة للتحميل",
            reason: "فصول هذا العمل من الناشر الرسمي فقط، أو المصدر لا يسمح بالتنزيل.",
            fix: `اقرأه من مصدره: ${officialUrlFor(id) || "—"}`,
            example: ".عمل 1",
          })
        );
      }

      const { selected, format } = selectChaptersForDownload(chapters, argv.slice(1));
      if (!selected.length) {
        return m.reply(
          errorBox({
            title: "الفصل غير موجود",
            reason: "الأرقام المطلوبة غير متاحة في هذا العمل.",
            fix: "استعرض الأرقام المتاحة أولاً.",
            example: `.فصول ${id.slice(0, 8)}`,
          })
        );
      }

      // منع التحميل المكرر خلال 24 ساعة (للفصل الواحد، مع ملف مخزّن مؤقتاً)
      const cachePath = join(cacheDir(m.sender), `${selected[0].id}.${format}`);
      const fresh = wasDownloadedRecently(m.sender, selected[0].id);
      if (fresh && selected.length === 1 && existsSync(cachePath)) {
        await conn.sendFile(m.chat, readFileSync(cachePath), safeFileName(mangaTitle, selected, format), `📥 نسخة محفوظة من تحميلك قبل قليل (الفصل ${fresh.chapter})`, m, true);
        return;
      }

      await m.react?.("⏳");
      const totalPlanned = selected.reduce((s, c) => s + (c.pages || 10), 0);
      if (totalPlanned > MAX_PAGES) {
        return m.reply(
          errorBox({
            title: "الطلب أكبر من الحد",
            reason: `النطاق المطلوب يحوي ~${totalPlanned} صفحة والحد ${MAX_PAGES} صفحة لكل طلب.`,
            fix: `قسّم الطلب إلى دفعات أصغر (حتى ${MAX_CHAPTERS} فصول).`,
            example: `.تحميل_مانجا ${id.slice(0, 8)} 1 2 ${format}`,
          })
        );
      }

      let pagesDone = 0;
      const images = [];
      const entries = [];
      for (const ch of selected) {
        const buffers = await downloadChapterPages(ch);
        const prefix = selected.length > 1 ? `ch${ch.chapter}/` : "";
        buffers.forEach((buf, i) => {
          images.push(buf);
          const ext = EXT_BY_FORMAT[detectImageFormat(buf)] || "jpg";
          entries.push({ name: `${prefix}p${pad(i + 1)}.${ext}`, data: buf });
        });
        pagesDone += buffers.length;
      }

      let buffer;
      let finalFormat = format;
      if (format === "pdf") {
        try {
          buffer = buildPdf(images).buffer;
        } catch (e) {
          if (e?.message === "UNSUPPORTED_PAGE_FORMAT") {
            finalFormat = "cbz";
            buffer = buildZipStore(entries);
          } else {
            throw e;
          }
        }
      } else {
        buffer = buildZipStore(entries);
      }

      if (buffer.length > MAX_DOC_BYTES) {
        return m.reply(
          errorBox({
            title: "الملف أكبر من حد واتساب",
            reason: `حجم الناتج ${(buffer.length / 1048576).toFixed(1)} م.ب والحد ~45 م.ب.`,
            fix: "حمّل فصلاً واحداً في كل طلب.",
            example: `.تحميل_مانجا ${id.slice(0, 8)} ${selected[0].chapter} ${format}`,
          })
        );
      }

      const filename = safeFileName(mangaTitle, selected, finalFormat);
      try {
        mkdirSync(cacheDir(m.sender), { recursive: true });
        if (selected.length === 1) {
          const singlePath = join(cacheDir(m.sender), `${selected[0].id}.${finalFormat}`);
          if (!existsSync(singlePath)) {
            try { writeFileSync(singlePath, buffer); } catch {}
          }
        }
      } catch {}

      recordDownload(m.sender, {
        mangaId: id, mangaTitle, chapter: selected.map((c) => c.chapter).join("-"),
        chapterId: selected[0].id, format: finalFormat, size: buffer.length,
      });
      await m.react?.("📦");
      await conn.sendFile(
        m.chat,
        buffer,
        filename,
        [
          `╭─┰─┰─╼ 📥 ملف المانجا ╾─┰─┰─╮`,
          `│ 📖 ${mangaTitle || "عمل مانجا"}`,
          `│ 📚 الفصول: ${selected.map((c) => c.chapter).join("، ")}`,
          `│ 🖼️ الصفحات: ${pagesDone}`,
          `│ 🗂️ الصيغة: ${finalFormat.toUpperCase()} • ${(buffer.length / 1048576).toFixed(1)} م.ب`,
          `╰─┰─┰─┰──────────┰─┰─┰─╯`,
        ].join("\n"),
        m,
        true
      );
      return;
    } catch (e) {
      return m.reply(
        errorBox({
          title: "فشل التحميل",
          reason: `المصدر أو الصور لا تستجيب (${String(e?.message).slice(0, 40)}).`,
          fix: "أعد المحاولة بعد لحظات، أو اقرأ الفصل مباشرة.",
          example: `.اقرأ ${id.slice(0, 8)}`,
        })
      );
    }
  }, 10 * 60 * 1000);

  if (lock && lock.locked) {
    return m.reply(
      errorBox({
        title: "عندك تحميل جارٍ",
        reason: "لا يمكن تشغيل تحميلين في وقت واحد لنفس الحساب.",
        fix: "انتظر انتهاء التحميل الحالي.",
        example: ".مكتبتي",
      })
    );
  }
};

handler.command = ["تحميل_مانجا", "تحميل_فصل"];
handler.category = "manga";
handler.usage = ["تحميل_مانجا <رقم النتيجة> [من] [إلى] [pdf|cbz]", "تحميل_فصل <رقم النتيجة>"];
handler.desc = "يحمّل فصلاً أو مجموعة فصول كملف CBZ أو PDF ويرسله وثيقة، مع منع التكرار والحدود.";

export default handler;
