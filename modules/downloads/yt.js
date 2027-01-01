import {

  downloadYoutube,
  searchYoutube,
  isYoutubeUrl,
  downloadSignature,
  downloadAndSend,
} from "../../lib/downloaders.js";
import { IDENTITY, getThemeImage, createAdReplyContext, formatBox } from "../../core/theme.js";
import { publicArabicFailure } from "../../core/publicCopy.js";

function formatDownloadError(err) {
  const clean = publicArabicFailure(err, "تعذّر التحميل الآن. جرّب رابطاً آخر أو انتظر قليلاً.").replace(/^❌\s*/, "").trim();
  const lines = clean.split("\n").map((l) => l.trim()).filter(Boolean).slice(0, 8);
  return [
    "╭─┈─┈─⟞ ❌ فشل التحميل ⟝─┈─┈─╮",
    ...lines.map((l) => "┃ " + l),
    "┃",
    "┃ جرّب رابطاً آخر أو انتظر قليلاً.",
    "╰─┈─┈─⟞ ⚔️ ⟝─┈─┈─╯",
  ].join("\n");
}



/** الأوامر التي تُجبر الصيغة الصوتية */
const AUDIO_COMMANDS = new Set(["يوت_اغنيه", "اغنيه", "اغنية", "تحميل_أغنية_يوتيوب", "ytmp3", "mp3", "صوت", "تحميل_صوت"]);

/** الأوامر التي تُجبر صيغة الفيديو */
const VIDEO_COMMANDS = new Set(["يوتيوب", "يوت", "ytmp4", "mp4", "فيديو", "فديو", "تحميل_فيديو_يوتيوب"]);

const handler = async (m, { conn, command, text }) => {
  const input = String(text || "").trim();
  const cmd = String(command || "يوت").toLowerCase();

  if (!input) {
    return m.reply(
      `📥 *تحميل من يوتيوب*\n\n` +
        `> *.${command} اسم المقطع*  ← للبحث\n` +
        `> *.${command} https://youtu.be/xxxx*  ← للتحميل المباشر\n\n` +
        `*أمثلة:*\n` +
        `> *.${command} Naruto opening*\n` +
        `> *.${command} https://www.youtube.com/watch?v=dQw4w9WgXcQ*\n\n` +
        `${downloadSignature()}`
    );
  }

  /* ─────────── البحث بالاسم ─────────── */
  if (!isYoutubeUrl(input)) {
    try {
      await m.react?.("🔍");
      const results = await searchYoutube(input, { limit: 6 });

      if (!results.length) {
        await m.react?.("❌");
        return m.reply([
        `╭─┈─┈─⟞ ❌ لا نتائج ⟝─┈─┈─╮`,
        `┃ لم أجد نتائج لهذا البحث.`,
        `┃ جرّب كلمات أخرى أو رابط مباشر.`,
        `╰─┈─┈─⟞ ⚔️ ⟝─┈─┈─╯`,
      ].join("\n"));
      }

      const first = results[0];
      const others = results
        .slice(1, 5)
        .map((v, i) => `│ ${i + 2}. ${v.title}\n│    ${v.url}`)
        .join("\n");

      const searchCaption =
        `🎬 *${first.title}*\n` +
        `⏱️ المدة: ${first.duration || "غير محدد"}\n` +
        `📺 القناة: ${first.author || "غير معروفة"}\n` +
        `🔗 ${first.url}\n` +
        (others ? `\n*نتائج أخرى:*\n${others}` : "") +
        `\n\n💡 للتحميل: *.يوت ${first.url}* أو *.يوت_اغنيه ${first.url}*`;

      let sentBtn = false;
      if (typeof conn?.sendButton === "function") {
        try {
          await conn.sendButton(
            m.chat,
            {
              imageUrl: first.thumbnail || getThemeImage(null),
              bodyText: searchCaption,
              footerText: `${IDENTITY.shortName} • YouTube`,
              buttons: [
                {
                  name: "quick_reply",
                  params: { display_text: "🎧 تحميل صوت MP3", id: `.يوت_اغنيه ${first.url}` },
                },
                {
                  name: "quick_reply",
                  params: { display_text: "🎬 تحميل فيديو MP4", id: `.يوت ${first.url}` },
                },
                { name: "cta_url", params: { display_text: "▶️ فتح على يوتيوب", url: first.url } },
              ],
              mentions: [m.sender],
              interactiveConfig: {
                buttons_limits: 3,
                list_title: IDENTITY.shortName,
                button_title: "اختر الصيغة",
                canonical_url: first.url,
              },
            },
            m
          );
          sentBtn = true;
        } catch {}
      }
      if (!sentBtn) {
        if (first.thumbnail) {
          await conn.sendMessage(m.chat, { image: { url: first.thumbnail }, caption: searchCaption }, { quoted: m }).catch(() => m.reply(searchCaption));
        } else {
          await m.reply(searchCaption);
        }
      }

      await m.react?.("✅");
      return;
    } catch (err) {
        console.error("[MUSASHI][plugins/download/yt.js] exception", err?.stack || err);
      await m.react?.("❌");
    return m.reply(formatDownloadError(err));
    }
  }

  /* ─────────── التحميل المباشر ─────────── */
  // صوت إذا كان الأمر من أوامر الصوت، وإلا فيديو (افتراضي)
  const asAudio = AUDIO_COMMANDS.has(cmd) || cmd === "ytmp3" || cmd === "mp3";

  try {
    await m.react?.("⏳");

    const media = await downloadYoutube(input, { type: asAudio ? "audio" : "video" });

    await conn.sendMessage(
      m.chat,
      {
        text: formatBox("يوتيوب", [
          `🎬 *العنوان:* ${media.title || "بدون عنوان"}`,
          media.author ? `📺 *القناة:* ${media.author}` : null,
          `🎚️ *الجودة:* ${media.quality || (asAudio ? "128kbps" : "720p")}`,
          `⏳ *الحالة:* جاري الإرسال…`,
        ]),
        contextInfo: createAdReplyContext(m.sender, {
          bot: null,
          title: media.title || IDENTITY.botName,
          body: media.author || IDENTITY.signature,
          img: media.thumbnail || getThemeImage(null),
        }),
      },
      { quoted: m }
    );

    const safeTitle = (media.title || "musashi-youtube").replace(/[\\/:*?"<>|]+/g, "_").slice(0, 80);

    await downloadAndSend(conn, m, {
      url: media.url,
      kind: asAudio ? "audio" : "video",
      filename: asAudio ? safeTitle : undefined,
      caption: asAudio ? "" : `🎬 *${media.title || ""}*\n> *${IDENTITY.signature}*`,
    });

    await m.react?.("✅");
  } catch (err) {
        console.error("[MUSASHI][plugins/download/yt.js] exception", err?.stack || err);
    await m.react?.("❌");
    return m.reply(formatDownloadError(err));
  }
};

handler.usage = ["يوت", "يوتيوب", "يوت_اغنيه", "اغنيه"];
handler.category = "downloads";
handler.command = ["يوت", "يوتيوب", "يوت_اغنيه", "اغنيه", "اغنية", "فيديو", "فديو", "شغل", "بحث_يوت", "تحميل_يوتيوب", "تحميل_صوت", "تحميل_أغنية_يوتيوب", "تحميل_فيديو_يوتيوب"];


handler.desc = "البحث في يوتيوب أو تحميل فيديو من رابط";
export default handler;
