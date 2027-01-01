/**
 * 🔱 MUSASHI BOT · modules/search/trace_anime.js
 * التعرّف على اسم الأنمي ورقم الحلقة من لقطة شاشة (Trace.moe + AniList) — منقول من ChisatoBOT.
 */
import axios from "axios";
import FormData from "form-data";
import { IDENTITY } from "../../core/theme.js";
import { publicArabicFailure } from "../../core/publicCopy.js";

function fmtTime(sec) {
  const s = Math.max(0, Math.floor(Number(sec) || 0));
  const m = Math.floor(s / 60);
  return `${String(m).padStart(2, "0")}:${String(s % 60).padStart(2, "0")}`;
}

async function fetchAnilistTitle(anilistId) {
  try {
    const query = `query ($id: Int) { Media(id: $id, type: ANIME) { id idMal title { romaji english native } episodes } }`;
    const { data } = await axios.post(
      "https://graphql.anilist.co",
      { query, variables: { id: anilistId } },
      { timeout: 10000 }
    );
    return data?.data?.Media || null;
  } catch {
    return null;
  }
}

const handler = async (m, { text = "", conn }) => {
  const target = m.quoted || m;
  const mime = target?.mimetype || target?.msg?.mimetype || "";
  const urlArg = /^https?:\/\//i.test(String(text || "").trim()) ? String(text).trim() : "";

  if (!/image/i.test(mime) && !urlArg) {
    return m.reply(
      [
        `╭─┈─┈─⟞ 🔍 معرفة الأنمي من الصورة ⟝─┈─┈─╮`,
        `┃ ردّ على لقطة شاشة من أي أنمي بالأمر:`,
        `┃ • \`.ما_هذا_الانمي\``,
        `┃ أو أرسل رابط الصورة:`,
        `┃ • \`.ما_هذا_الانمي https://...\``,
        `╰─┈─┈─⟞ ⚔️ ⟝─┈─┈─╯`,
      ].join("\n")
    );
  }

  await m.reply("🔍 جاري البحث عن مشهد الأنمي...");
  try {
    let res;
    if (urlArg) {
      const { data } = await axios.get(
        `https://api.trace.moe/search?cutBorders=1&url=${encodeURIComponent(urlArg)}`,
        { timeout: 25000 }
      );
      res = data;
    } else {
      const buf = await target.download();
      const form = new FormData();
      form.append("image", buf, { filename: "scene.jpg", contentType: "image/jpeg" });
      const { data } = await axios.post("https://api.trace.moe/search?cutBorders=1", form, {
        headers: form.getHeaders(),
        timeout: 25000,
      });
      res = data;
    }

    const best = res?.result?.[0];
    if (!best) {
      return m.reply("❌ لم أتمكن من التعرّف على الأنمي من هذه الصورة. جرّب لقطة أوضح.");
    }

    const info = best.anilist ? await fetchAnilistTitle(best.anilist) : null;
    const title = info?.title?.romaji || info?.title?.english || best.filename || "غير معروف";
    const nativeTitle = info?.title?.native ? `\n┃ 🇯🇵 الياباني: ${info.title.native}` : "";
    const engTitle =
      info?.title?.english && info.title.english !== title
        ? `\n┃ 🌐 الإنجليزي: ${info.title.english}`
        : "";
    const sim = `${(Number(best.similarity || 0) * 100).toFixed(1)}%`;

    const caption = [
      `╭─┈─┈─⟞ 🎌 تم العثور على الأنمي! ⟝─┈─┈─╮`,
      `┃ 📺 *الاسم:* ${title}${engTitle}${nativeTitle}`,
      `┃ 🎞️ *الحلقة:* ${best.episode ?? "غير محدد"}`,
      `┃ ⏱️ *التوقيت:* ${fmtTime(best.from)} - ${fmtTime(best.to)}`,
      `┃ 📊 *نسبة التطابق:* ${sim}`,
      `┃ 💡 للمزيد: *.انمي_معلومات ${title}*`,
      `╰─┈─┈─⟞ ⚔️ ⟝─┈─┈─╯`,
      `> *${IDENTITY.signature}*`,
    ]
      .filter(Boolean)
      .join("\n");

    if (best.video && conn?.sendMessage) {
      try {
        const vidRes = await axios.get(best.video, { responseType: "arraybuffer", timeout: 20000 });
        return await conn.sendMessage(
          m.chat,
          { video: Buffer.from(vidRes.data), mimetype: "video/mp4", caption },
          { quoted: m }
        );
      } catch {}
    }

    return m.reply(caption);
  } catch (err) {
    return m.reply(`❌ تعذّر البحث عن المشهد: ${publicArabicFailure(err, "خطأ في الاتصال")}`);
  }
};

handler.command = ["ما_هذا_الانمي", "بحث_لقطة", "معرفة_الانمي"];
handler.category = "search";
handler.usage = ["ما_هذا_الانمي (بالرد على صورة)"];
handler.desc = "التعرّف على اسم الأنمي ورقم الحلقة والتوقيت من لقطة شاشة";

export default handler;
