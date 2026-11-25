/**
 * .تطقيم / .ماتشينج
 * يعرض صورتين (ولد وبنت) كتطقيم عشوائي من مصدر خارجي
 */
const handler = async (m, { conn, bot }) => {
  try {
    await m.react?.("⏳");
    const res = await (await import("#meowsab")).Scrapy.Matching();
    const { data } = JSON.parse(res);
    if (!data?.boy || !data?.girl) {
      return m.reply(
        [
          "╭─┈─┈─⟞ ❌ تطقيم ⟝─┈─┈─╮",
          "┃ تعذّر جلب صور التطقيم حالياً.",
          "┃ حاول بعد قليل.",
          "╰─┈─┈─⟞ ⚔️ ⟝─┈─┈─╯",
        ].join("\n")
      );
    }

    const boyCap = [
      "╭─┈─┈─⟞ 🚹 تطقيم ⟝─┈─┈─╮",
      "┃ صورة الولد",
      "╰─┈─┈─⟞ ⚔️ ⟝─┈─┈─╯",
    ].join("\n");
    const girlCap = [
      "╭─┈─┈─⟞ 🚺 تطقيم ⟝─┈─┈─╮",
      "┃ صورة البنت",
      "┃ اكتب *.تطقيم* لتطقيم جديد",
      "╰─┈─┈─⟞ ⚔️ ⟝─┈─┈─╯",
    ].join("\n");

    await conn.sendMessage(m.chat, { image: { url: data.boy }, caption: boyCap }, { quoted: m });
    return await conn.sendMessage(m.chat, { image: { url: data.girl }, caption: girlCap }, { quoted: m });
  } catch (e) {
    console.error("[MUSASHI][matching]", e?.stack || e);
    return m.reply(
      [
        "╭─┈─┈─⟞ ❌ خطأ ⟝─┈─┈─╮",
        "┃ فشل أمر التطقيم. حاول لاحقاً.",
        "╰─┈─┈─⟞ ⚔️ ⟝─┈─┈─╯",
      ].join("\n")
    );
  }
};

handler.usage = ["تطقيم"];
handler.category = "group";
handler.command = ["ماتشينج", "تطقيم"];
handler.desc = "يعرض صورتين (ولد وبنت) كتطقيم عشوائي";

export default handler;
