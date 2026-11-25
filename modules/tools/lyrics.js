import { fetchLyricsWithFallback } from "../../lib/apiHelper.js";
import { IDENTITY } from "../../core/theme.js";

const handler = async (m, { conn, text }) => {
  if (!text) return m.reply([
    "╭─┈─┈─⟞ 🎵 كلمات ⟝─┈─┈─╮",
    "┃ اكتب اسم الأغنية بعد الأمر.",
    "┃ مثال: *.كلمات Shiloh again*",
    "╰─┈─┈─⟞ ⚔️ ⟝─┈─┈─╯",
  ].join("\n"));

  try {
    await m.react?.("⏳");
    const data = await fetchLyricsWithFallback(text.trim());

    const mins = Math.floor((data.duration || 0) / 60);
    const secs = String((data.duration || 0) % 60).padStart(2, "0");

    const result = [
      `🎵 *${data.trackName || text}* 🎵`,
      `👤 *الفنان:* ${data.artistName || "غير معروف"}`,
      `💿 *الألبوم:* ${data.albumName || "غير معروف"}`,
      `⏱️ *المدة:* ${mins}:${secs}`,
      ``,
      `📝 *كلمات الأغنية:*`,
      `\`\`\``,
      data.plainLyrics,
      `\`\`\``,
      `> *${IDENTITY.signature}*`,
    ].join("\n");

    await conn.sendMessage(m.chat, { text: result }, { quoted: m });
    await m.react?.("✅");
  } catch (err) {
        console.error("[MUSASHI][plugins/tools/lyrics.js] exception", err?.stack || err);
    await m.react?.("❌");
    return m.reply(`╭─┈─┈─⟞ ❌ خطأ ⟝─┈─┈─╮
┃ تعذّر تنفيذ الأمر. حاول مرة أخرى.
╰─┈─┈─⟞ ⚔️ ⟝─┈─┈─╯`);
  }
};

handler.usage = ["كلمات"];
handler.command = ["كلمات"];
handler.category = "tools";


handler.desc = "عرض كلمات أغنية بالاسم";
export default handler;
