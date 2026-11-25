/**
 * .زواج
 * يختار عضوين عشوائيين من المجموعة ويعرض نسبة حب فكاهية
 */
const handler = async (m, { conn }) => {
  try {
    const participants = await conn.groupMetadata(m.chat).then((metadata) => metadata.participants);
    const jids = participants.map((p) => p.id).filter(Boolean);

    if (jids.length < 2) {
      return conn.sendMessage(
        m.chat,
        {
          text: [
            "╭─┈─┈─⟞ 💍 زواج ⟝─┈─┈─╮",
            "┃ المجموعة صغيرة جداً لإتمام الزواج.",
            "╰─┈─┈─⟞ ⚔️ ⟝─┈─┈─╯",
          ].join("\n"),
        },
        { quoted: m }
      );
    }

    let index1 = Math.floor(Math.random() * jids.length);
    let index2;
    do {
      index2 = Math.floor(Math.random() * jids.length);
    } while (index2 === index1 && jids.length > 1);

    const user1 = jids[index1];
    const user2 = jids[index2];
    const num1 = Math.floor(Math.random() * 100) + 1;
    const num2 = Math.floor(Math.random() * 100) + 1;

    const text = [
      "╭─┈─┈─⟞ 💍 مبروك الزواج ⟝─┈─┈─╮",
      "┃",
      "┃ 🤵🏻 *العريس:* @" + user1.split("@")[0],
      "┃ 🌹 نسبة حبه: *" + num1 + "%*",
      "┃",
      "┃ 👰🏻 *العروسة:* @" + user2.split("@")[0],
      "┃ 🌹 نسبة حبها: *" + num2 + "%*",
      "┃",
      "┃ تمنياتنا لكم بحياة سعيدة ✨",
      "╰─┈─┈─⟞ ⚔️ ⟝─┈─┈─╯",
      "> *MUSASHI*",
    ].join("\n");

    return conn.sendMessage(
      m.chat,
      { text, mentions: [user1, user2] },
      { quoted: m }
    );
  } catch (e) {
    console.error("[MUSASHI][marriage]", e && e.stack || e);
    return m.reply([
      `╭─┈─┈─⟞ ❌ خطأ ⟝─┈─┈─╮`,
      `┃ تعذّر تنفيذ أمر الزواج. حاول لاحقاً.`,
      `╰─┈─┈─⟞ ⚔️ ⟝─┈─┈─╯`,
    ].join("\n"));
  }
};

handler.usage = ["زواج"];
handler.category = "group";
handler.command = ["زواج"];
handler.desc = "يختار عضوين عشوائيين من المجموعة ويعرض نسبة حب فكاهية بينهما";

export default handler;
