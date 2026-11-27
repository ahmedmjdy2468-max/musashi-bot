/**
 * 🔱 MUSASHI BOT · modules/manga/library.js
 * المكتبة الشخصية: مفضلة، متابعات، متابعة القراءة، الوضع الليلي،
 * و .تحديث_المتابعات لفحص الفصول الجديدة للأعمال المتابَعة.
 */
import { IDENTITY } from "../../core/theme.js";
import { errorBox } from "../../core/errors.js";
import {
  ensureMangaUser, resolveMangaRef, toggleFavorite, toggleFollow,
  listFavorites, listFollowing, isFavorited, isFollowing,
  getLastRead, getNightMode, toggleNightMode, listDownloads,
  updateFollowChapter,
} from "../../core/mangalib.js";
import { getMangaDetails, getChapters } from "../../core/mangadex.js";
import { startReading } from "./read.js";
import { quickReplyButton, singleSelectButton, sendInteractiveCard } from "../../lib/interactive.js";

const FOLLOW_CHECK_CAP = 15;
const OFFICIAL_URL = (id) => `https://mangadex.org/title/${id}`;

async function resolveRefWithMeta(m, ref) {
  const id = resolveMangaRef(ref, m.chat) || (/^[0-9a-f-]{36}$/i.test(String(ref)) ? String(ref) : null);
  if (!id) return null;
  const meta = await getMangaDetails(id).catch(() => null);
  return { id, title: meta?.title || "", coverUrl: meta?.coverUrl || "" };
}

const handler = async (m, { conn, args, command }) => {
  const argv = (args || []).filter(Boolean);
  const cmd = String(command || "").replace(/^[./!]/, "");

  if (cmd === "مكتبتي") {
    const favs = listFavorites(m.sender);
    const following = listFollowing(m.sender);
    const downloads = listDownloads(m.sender, { limit: 5 });
    const last = getLastRead(m.sender);
    const lines = [
      `╭─┰─┰─╼ 📚 مكتبتي ╾─┰─┰─╮`,
      `│ ⭐ المفضلة: ${favs.length}`,
      ...favs.slice(0, 6).map((f) => `│    • ${f.title.slice(0, 32)}`),
      `│ 🔔 المتابعات: ${following.length}`,
      ...following.slice(0, 4).map((f) => `│    • ${f.title.slice(0, 32)}`),
      `│ 📥 التحميلات: ${listDownloads(m.sender, { limit: 99 }).length}`,
      `│ 🌙 الوضع الليلي: ${getNightMode(m.sender) ? "مفعّل" : "متوقف"}`,
      `│`,
      `│ 📖 آخر قراءة: ${last ? `${last.title || last.id.slice(0, 8)} — الفصل ${last.chapter}` : "لم تبدأ بعد"}`,
      `╰─┰─┰─┰──────────┰─┰─┰─╯`,
    ].join("\n");
    return sendInteractiveCard(
      conn,
      m.chat,
      {
        title: IDENTITY.botName,
        body: lines,
        buttons: [
          quickReplyButton("📖 متابعة القراءة", ".متابعة_القراءة"),
          quickReplyButton("🌙 الوضع الليلي", ".وضع_ليلي"),
          singleSelectButton("📜 المزيد", [
            {
              title: "مكتبتي",
              rows: [
                { title: "🔥 الأكثر شعبية", description: "اكتشف أعمالاً جديدة", id: ".مانجا شعبية" },
                { title: "🆕 الجديدة", description: "آخر الإصدارات", id: ".مانجا جديدة" },
                { title: "🔍 بحث", description: "اكتب .مانجا ثم اسم العمل", id: ".مانجا ناروتو" },
              ],
            },
          ]),
        ],
      },
      m
    );
  }

  if (cmd === "مفضلة_مانجا") {
    if (!argv[0]) {
      return m.reply(
        errorBox({
          title: "أمر ناقص",
          reason: "حدد رقم نتيجة من البحث أو معرف العمل.",
          fix: "ابحث ثم: .مفضلة_مانجا <رقم>",
          example: ".مانجا ناروتو ثم .مفضلة_مانجا 1",
        })
      );
    }
    const meta = await resolveRefWithMeta(m, argv[0]);
    if (!meta) {
      return m.reply(
        errorBox({
          title: "مرجع غير صالح",
          reason: "الرقم ليس ضمن آخر نتائج بحث في هذه المحادثة.",
          fix: "ابحث من جديد ثم أعد المحاولة.",
          example: ".مانجا ناروتو",
        })
      );
    }
    const res = toggleFavorite(m.sender, meta.id, meta);
    return m.reply(
      res.favorited
        ? `⭐ أُضيف *${meta.title || "العمل"}* إلى مفضلتك.\nاعرضه لاحقاً عبر *.مكتبتي*`
        : `🗑️ أُزيل *${res.entry?.title || "العمل"}* من مفضلتك.`
    );
  }

  if (cmd === "متابعة_مانجا") {
    if (!argv[0]) {
      return m.reply(
        errorBox({
          title: "أمر ناقص",
          reason: "حدد رقم نتيجة من البحث أو معرف العمل.",
          fix: "ابحث ثم: .متابعة_مانجا <رقم>",
          example: ".مانجا ناروتو ثم .متابعة_مانجا 1",
        })
      );
    }
    const meta = await resolveRefWithMeta(m, argv[0]);
    if (!meta) {
      return m.reply(
        errorBox({
          title: "مرجع غير صالح",
          reason: "الرقم ليس ضمن آخر نتائج بحث في هذه المحادثة.",
          fix: "ابحث من جديد ثم أعد المحاولة.",
          example: ".مانجا ناروتو",
        })
      );
    }
    let latestChapter = null;
    if (meta.id) {
      latestChapter = (await getChapters(meta.id).catch(() => []))[0]?.chapter || null;
    }
    const res = toggleFollow(m.sender, meta.id, { title: meta.title, lastChapter: latestChapter });
    return m.reply(
      res.following
        ? `🔔 ستُتابع *${meta.title || "العمل"}* — أحدث فصل مسجّل: ${latestChapter || "—"}.\nافحص الجديد عبر *.تحديث_المتابعات*`
        : `🔕 أُلغيت متابعة *${res.entry?.title || "العمل"}*.`
    );
  }

  if (cmd === "متابعة_القراءة") {
    const last = getLastRead(m.sender);
    if (!last?.id) {
      return m.reply(
        errorBox({
          title: "لا يوجد تقدم محفوظ",
          reason: "لم تقرأ أي فصل بعد.",
          fix: "ابحث عن عمل واضغط قراءة.",
          example: ".مانجا ناروتو",
        })
      );
    }
    try {
      await startReading(m, conn, last.id, { mode: "next", mangaTitle: last.title });
      return;
    } catch (e) {
      return m.reply(
        errorBox({
          title: "تعذر استئناف القراءة",
          reason: `المصدر لا يستجيب (${String(e?.message).slice(0, 40)}).`,
          fix: "أعد المحاولة بعد لحظات.",
          example: ".متابعة_القراءة",
        })
      );
    }
  }

  if (cmd === "وضع_ليلي") {
    const res = toggleNightMode(m.sender);
    return m.reply(
      res.enabled
        ? "🌙 *الوضع الليلي مفعّل* — ستُعتّم صفحات القراءة تلقائياً.\nأعد الأمر لإيقافه."
        : "☀️ *الوضع الليلي متوقف* — الصفحات سترسَل بجودتها الأصلية."
    );
  }

  if (cmd === "رابط_مانجا") {
    const meta = argv[0]
      ? await resolveRefWithMeta(m, argv[0])
      : null;
    if (!meta) {
      return m.reply(
        errorBox({
          title: "مرجع غير صالح",
          reason: "حدد رقماً من نتائج البحث.",
          fix: "ابحث ثم: .رابط_مانجا <رقم>",
          example: ".مانجا ناروتو ثم .رابط_مانجا 1",
        })
      );
    }
    return m.reply(`🌐 القراءة الرسمية لـ *${meta.title || "العمل"}*:\n${OFFICIAL_URL(meta.id)}`);
  }

  if (cmd === "تحديث_المتابعات") {
    const following = listFollowing(m.sender);
    if (!following.length) {
      return m.reply(
        errorBox({
          title: "لا متابعات",
          reason: "لا تتابع أي عمل بعد.",
          fix: "افتح تفاصيل عمل واضغط 🔔 متابعة.",
          example: ".مانجا شعبية",
        })
      );
    }
    await m.react?.("⏳");
    const news = [];
    for (const f of following.slice(0, FOLLOW_CHECK_CAP)) {
      try {
        const latest = (await getChapters(f.id))[0];
        if (!latest?.chapter) continue;
        const lastSeen = Number(f.lastChapterSeen ?? -1);
        if (Number.isFinite(lastSeen) && Number(latest.chapter) > lastSeen) {
          news.push(`📖 *${f.title.slice(0, 32)}* — فصل جديد: ${latest.chapter}`);
          updateFollowChapter(m.sender, f.id, latest.chapter);
        }
      } catch {}
    }
    await m.react?.("✅");
    return m.reply(
      news.length
        ? [`╭─┰─┰─╼ 🔔 فصول جديدة ╾─┰─┰─╮`, ...news, `╰─┰─┰─┰──────────┰─┰─┰─╯`].join("\n")
        : "🔔 لا فصول جديدة حتى الآن في الأعمال التي تتابعها."
    );
  }

  return m.reply(errorBox({ title: "أمر غير معروف", reason: "استخدم قائمة المانجا.", fix: "أرسل .مانجا", example: ".مانجا" }));
};

handler.command = ["مكتبتي", "مفضلة_مانجا", "متابعة_مانجا", "متابعة_القراءة", "وضع_ليلي", "تحديث_المتابعات", "رابط_مانجا"];
handler.category = "manga";
handler.usage = ["مكتبتي", "مفضلة_مانجا <رقم>", "متابعة_مانجا <رقم>", "متابعة_القراءة", "وضع_ليلي", "تحديث_المتابعات", "رابط_مانجا <رقم>"];
handler.desc = "مكتبتك الشخصية: المفضلة، المتابعات، استئناف القراءة، الوضع الليلي، وفحص الفصول الجديدة.";

export default handler;
