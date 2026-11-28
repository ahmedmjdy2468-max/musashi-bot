import { createSticker } from "../../core/utils.js";
import { IDENTITY } from "../../core/theme.js";

const test = async (m, { conn, bot, text }) => {
  if (!m.quoted) return m.reply(
    `:: رد على صورة أو فيديو :: 💡\n` +
      `:: قصير (حتى 10 ثواني) :: ✏️\n` +
      `ملصق\n\n` +
      `┌────────────────────┐\n` +
      `│ 🔱 MUSASHI BOT     │\n` +
      `│ BY ${IDENTITY.developerName}            │\n` +
      `└────────────────────┘`
  );

  try {
    const copyright = bot?.config?.info?.copyright || {};
    const [customPack, customAuthor] = String(text || "")
      .split("|")
      .map((v) => v.trim())
      .filter(Boolean);
    const q = m.quoted;
    const buffer = await createSticker(await q.download(), {
      mime: q.mimetype,
      pack: customPack || copyright.pack || IDENTITY.botName,
      author: customAuthor || copyright.author || IDENTITY.shortName,
    });
    await conn.sendMessage(m.chat, { sticker: buffer }, { quoted: global.reply_status || m });
  } catch (error) {
    console.error("[MUSASHI][plugins/sticker/s.js] exception", error?.stack || error);
    return m.reply(`╭─┈─┈─⟞ ❌ خطأ ⟝─┈─┈─╮
┃ تعذّر تنفيذ الأمر. حاول مرة أخرى.
╰─┈─┈─⟞ ⚔️ ⟝─┈─┈─╯`);
  }
};

test.usage = ["ملصق"];
test.command = ["ملصق"];
test.category = "sticker";

test.desc = "تحويل صورة أو فيديو قصير إلى ملصق واتساب";
export default test;
