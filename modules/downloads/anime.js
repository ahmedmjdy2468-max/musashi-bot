import { searchAnimeWithFallback, getAnimeDetailsWithFallback } from "../../lib/apiHelper.js";
import { IDENTITY, getThemeImage } from "../../core/theme.js";

function formatDownloadError(err) {
  const raw = String(err?.message || err || "خطأ غير معروف");
  const clean = raw.replace(/^❌\s*/, "").trim();
  const lines = clean.split("\n").map((l) => l.trim()).filter(Boolean).slice(0, 8);
  return [
    "╭─┈─┈─⟞ ❌ فشل التحميل ⟝─┈─┈─╮",
    ...lines.map((l) => "┃ " + l),
    "┃",
    "┃ جرّب رابطاً آخر أو انتظر قليلاً.",
    "╰─┈─┈─⟞ ⚔️ ⟝─┈─┈─╯",
  ].join("\n");
}




const handler = async (m, { conn, bot, text, command }) => {
  if (!text) return m.reply("🎬 *اكتب اسم الأنمي بعد الأمر*\nمثال: *.انمي Naruto*");

  try {
    await m.react?.("⏳");

    if (command === "بحث_انمي") {
      if (!/^[A-Za-z0-9\s!@#$%^&*()_+\-=[\]{};':"\\|,.<>/?]*$/.test(text)) {
        await m.react?.("❌");
        return m.reply("⚠️ يرجى كتابة اسم الأنمي بالأحرف الإنجليزية فقط!\nمثال: *.انمي Naruto*");
      }

      const results = await searchAnimeWithFallback(text);
      if (!results || results.length === 0) {
        await m.react?.("❌");
        return m.reply([
      `╭─┈─┈─⟞ ❌ خطأ ⟝─┈─┈─╮`,
      `┃ لم يتم العثور على نتائج، تأكد من كتابة الاسم الصحيح.`,
      `╰─┈─┈─⟞ ⚔️ ⟝─┈─┈─╯`,
    ].join("\n"));
      }

      const sections = [
        {
          title: "📺 نتائج البحث",
          rows: results.slice(0, 10).map((anime) => ({
            title: Array.from(String(anime.name || "أنمي")).slice(0, 24).join(""),
            description: `⭐ ${anime.rating} | ${anime.release_date || ""}`,
            id: `.تحميل_انمي ${anime.id}`,
          })),
        },
      ];

      const searchCap = `📌 *نتائج البحث عن:* "${text}"\n\n${results
        .slice(0, 8)
        .map(
          (a, i) =>
            `${i + 1}. *${a.name}*\n⭐ ${a.rating} | 🎬 ${a.genre} | 📅 ${a.release_date}\n📌 للعرض: *.تحميل_انمي ${a.id}*\n${"─".repeat(20)}`
        )
        .join("\n")}\n> *${IDENTITY.signature}*`;

      try {
        await conn.sendButtonNormal(
          m.chat,
          {
            media: { url: results[0]?.poster || getThemeImage(bot) },
            mediaType: "image",
            caption: searchCap,
            buttons: [
              {
                name: "single_select",
                params: {
                  title: "🎬 اختر الأنمي",
                  sections,
                },
              },
            ],
            mentions: [m.sender],
          },
          m
        );
      } catch {
        await conn.sendMessage(
          m.chat,
          { image: { url: results[0]?.poster || getThemeImage(bot) }, caption: searchCap },
          { quoted: m }
        ).catch(() => m.reply(searchCap));
      }
      await m.react?.("✅");
      return;
    }

    if (command === "تحميل_انمي") {
      const data = await getAnimeDetailsWithFallback(text.trim());
      const episodeSections = [
        {
          title: `📺 ${data.name}`,
          rows: (data.episodes || []).map((ep) => ({
            title: `${ep.name}`,
            description: `📅 ${ep.air_date || "غير محدد"}`,
            id: `.جلب_حلقة ${text.trim()}|${ep.episode_number}`,
          })),
        },
      ];

      await conn.sendButtonNormal(
        m.chat,
        {
          media: { url: data.poster || getThemeImage(bot) },
          mediaType: "image",
          caption: `🎬 *${data.name}*\n⭐ ${data.rating} | 👁️ ${Number(data.views || 0).toLocaleString()}\n📅 ${data.first_air_date}\n🎭 ${data.genres?.join(", ") || "غير محدد"}\n\n📝 ${String(data.overview || "").slice(0, 200)}...\n> *${IDENTITY.signature}*`,
          buttons: [
            {
              name: "single_select",
              params: {
                title: "🎬 اختر الحلقة",
                sections: episodeSections,
              },
            },
          ],
          mentions: [m.sender],
        },
        m
      );
      await m.react?.("✅");
      return;
    }

    if (command === "جلب_حلقة") {
      const [id, epNum] = text.split("|");
      if (!id || !epNum) {
        await m.react?.("❌");
        return m.reply([
      `╭─┈─┈─⟞ ❌ خطأ ⟝─┈─┈─╮`,
      `┃ البيانات المطلوبة: id|episode_number`,
      `╰─┈─┈─⟞ ⚔️ ⟝─┈─┈─╯`,
    ].join("\n"));
      }

      const data = await getAnimeDetailsWithFallback(id.trim());
      const episode = (data.episodes || []).find((ep) => String(ep.episode_number) === String(epNum).trim());
      if (!episode) {
        await m.react?.("❌");
        return m.reply([
      `╭─┈─┈─⟞ ❌ خطأ ⟝─┈─┈─╮`,
      `┃ الحلقة المطلوبة غير متوفرة حالياً.`,
      `╰─┈─┈─⟞ ⚔️ ⟝─┈─┈─╯`,
    ].join("\n"));
      }

      const qualitySections = [
        {
          title: `🎬 ${data.name} - الحلقة ${epNum}`,
          rows: (episode.download_links || []).map((link) => ({
            title: `📥 ${link.quality}`,
            description: "اضغط للتحميل",
            id: `.رابط_تحميل ${link.url}|${data.name}|${epNum}|${link.quality}`,
          })),
        },
      ];

      await conn.sendButtonNormal(
        m.chat,
        {
          media: { url: episode.thumbnail || data.poster || getThemeImage(bot) },
          mediaType: "image",
          caption: `🎬 *${data.name}*\n📺 *${episode.name}* | 📅 ${episode.air_date || "غير محدد"}\n\n🎀 اختر جودة الفيديو حسب ما تريد:\n> *${IDENTITY.signature}*`,
          buttons: [
            {
              name: "single_select",
              params: {
                title: "📥 جودة التحميل",
                sections: qualitySections,
              },
            },
          ],
          mentions: [m.sender],
        },
        m
      );
      await m.react?.("✅");
      return;
    }

    if (command === "رابط_تحميل") {
      const [url, name, epNum, quality] = text.split("|");
      await conn.sendButtonNormal(
        m.chat,
        {
          media: { url: getThemeImage(bot) },
          mediaType: "image",
          caption: `🎬 *${name || "أنمي"}*\n📺 الحلقة ${epNum || "1"}\n📥 الجودة: *${quality || "HD"}*\n\n🔗 رابط المشاهدة/التحميل:\n${url}\n> *${IDENTITY.signature}*`,
          buttons: [{ name: "cta_url", params: { display_text: "🔗 فتح الرابط", url: url || "https://kitsu.io" } }],
          mentions: [m.sender],
        },
        m
      );
      await m.react?.("✅");
    }
  } catch (err) {
        console.error("[MUSASHI][plugins/download/anime.js] exception", err?.stack || err);
    await m.react?.("❌");
    return m.reply(formatDownloadError(err));
  }
};

handler.usage = ["بحث_انمي <الاسم>", "تحميل_انمي <الاسم>", "جلب_حلقة <رقم>", "رابط_تحميل <رقم>"];
handler.command = ["بحث_انمي", "تحميل_انمي", "جلب_حلقة", "رابط_تحميل"];
handler.category = "downloads";
handler.desc = "البحث عن حلقات الأنمي وجلب روابط تحميلها ومشاهدتها";

export default handler;
