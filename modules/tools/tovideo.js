import { fetchWithRetry } from "../../lib/apiHelper.js";
import { IDENTITY } from "../../core/theme.js";

const handler = async (m, { conn }) => {
  if (!m.quoted) return m.reply([
    "╭─┈─┈─⟞ 🎏 لفيديو ⟝─┈─┈─╮",
    "┃ ردّ على *ملصق متحرك* لتحويله إلى فيديو.",
    "╰─┈─┈─⟞ ⚔️ ⟝─┈─┈─╯",
  ].join("\n"));
  if (!/webp/.test(m.quoted.mimetype || "")) return m.reply([
      `╭─┈─┈─⟞ ❌ خطأ ⟝─┈─┈─╮`,
      `┃ هذه الرسالة ليست ملصقاً (WebP)!`,
      `╰─┈─┈─⟞ ⚔️ ⟝─┈─┈─╯`,
    ].join("\n"));

  try {
    await m.react?.("⏳");
    const buffer = await m.quoted.download();
    const smp4 = await fetchWithRetry(
      async () => {
        const { Convert } = await import("#meowsab");
        const res = await Convert.WebpToMp4(buffer, { timeout: 15000 });
        if (!res) throw new Error("Empty WebpToMp4 result");
        return res;
      },
      {
        errorMessage: "❌ تعذر تحويل الملصق إلى فيديو حالياً، تأكد أنه ملصق متحرك وحاول لاحقاً.",
      }
    );

    await conn.sendMessage(
      m.chat,
      {
        video: { url: smp4 },
        caption: `🎬 *تم تحويل الملصق إلى فيديو*\n> *${IDENTITY.signature}*`,
      },
      { quoted: m }
    );
    await m.react?.("✅");
  } catch (err) {
        console.error("[MUSASHI][plugins/tools/tovideo.js] exception", err?.stack || err);
    await m.react?.("❌");
    return m.reply(`╭─┈─┈─⟞ ❌ خطأ ⟝─┈─┈─╮
┃ تعذّر تنفيذ الأمر. حاول مرة أخرى.
╰─┈─┈─⟞ ⚔️ ⟝─┈─┈─╯`);
  }
};

handler.usage = ["ملصق_إلى_فيديو"];
handler.category = "sticker";
handler.command = ["لفيديو", "ملصق_إلى_فيديو"];


handler.desc = "تحويل ملصق متحرك إلى فيديو";
export default handler;
