const toimg = async (m, { conn }) => {
  try {
    if (!m.quoted) {
      return m.reply([
        "╭─┈─┈─⟞ 🖼️ لصوره ⟝─┈─┈─╮",
        "┃ ردّ على *ملصق* أو *صورة* لتحويلها إلى صورة عادية.",
        "╰─┈─┈─⟞ ⚔️ ⟝─┈─┈─╯",
      ].join("\n"));
    }

    const buffer = await m.quoted.download();
    
    await conn.sendMessage(m.chat, { 
      image: buffer
    });
  } catch (e) {
        console.error("[MUSASHI][plugins/tools/toimage.js] exception", e?.stack || e);
    await m.reply(`╭─┈─┈─⟞ ❌ خطأ ⟝─┈─┈─╮
┃ تعذّر تنفيذ الأمر. حاول مرة أخرى.
╰─┈─┈─⟞ ⚔️ ⟝─┈─┈─╯`);
  }
};

toimg.usage = ["لصوره"];
toimg.category = "tools";
toimg.command = ["لصوره"];

toimg.desc = "تحويل ملصق إلى صورة عادية";
export default toimg;
