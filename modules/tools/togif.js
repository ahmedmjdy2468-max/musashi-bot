const toGif = async (m, { conn }) => {
  try {
    if (!m.quoted) {
      return m.reply([
        "╭─┈─┈─⟞ 🎞️ لجيف ⟝─┈─┈─╮",
        "┃ ردّ على *فيديو* ثم اكتب *.لجيف*",
        "┃ لتحويله إلى مقطع متحرك (GIF).",
        "╰─┈─┈─⟞ ⚔️ ⟝─┈─┈─╯",
      ].join("\n"));
    }

    if (!/^video\//i.test(m.quoted.mimetype || "")) {
      return m.reply([
      `╭─┈─┈─⟞ ❌ خطأ ⟝─┈─┈─╮`,
      `┃ هذا الأمر يحوّل الفيديو فقط. ردّ على فيديو ثم أعد المحاولة.`,
      `╰─┈─┈─⟞ ⚔️ ⟝─┈─┈─╯`,
    ].join("\n"));
    }

    const buffer = await m.quoted.download();
    if (!buffer || !buffer.length) {
      return m.reply("❌ تعذّر تحميل الفيديو.");
    }
    if (buffer.length > 25 * 1024 * 1024) {
      return m.reply("⚠️ حجم الفيديو كبير جداً للتحويل إلى GIF (الحد الأقصى 25 ميجابايت).");
    }

    await conn.sendMessage(m.chat, {
      video: buffer,
      gifPlayback: true
    }, { quoted: m });
  } catch (e) {
        console.error("[MUSASHI][plugins/tools/togif.js] exception", e?.stack || e);
    await m.reply(`╭─┈─┈─⟞ ❌ خطأ ⟝─┈─┈─╮
┃ تعذّر تنفيذ الأمر. حاول مرة أخرى.
╰─┈─┈─⟞ ⚔️ ⟝─┈─┈─╯`);
  }
};

toGif.usage = ["لجيف"];
toGif.category = "tools";
toGif.command = ["لجيف", "لچيف"];

toGif.desc = "تحويل فيديو إلى مقطع متحرك";
export default toGif;
