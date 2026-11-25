/**
 * .بيحبني / .بيكرهني / .بيكراش
 * اختيار عضو عشوائي من المجموعة مع نسبة فكاهية
 */
const handler = async (m, { conn, command }) => {
  try {
    const participants = await conn.groupMetadata(m.chat).then((metadata) => metadata.participants);
    const jids = participants.map((p) => p.id).filter(Boolean);

    if (jids.length < 2) {
      return conn.sendMessage(
        m.chat,
        {
          text: [
            "╭─┈─┈─⟞ ⚠️ تنبيه ⟝─┈─┈─╮",
            "┃ المجموعة صغيرة جداً لهذا الأمر.",
            "╰─┈─┈─⟞ ⚔️ ⟝─┈─┈─╯",
          ].join("\n"),
        },
        { quoted: m }
      );
    }

    const randomUser = jids[Math.floor(Math.random() * jids.length)];
    const percentage = Math.floor(Math.random() * 100) + 1;
    const tag = "@" + randomUser.split("@")[0];
    const cmd = String(command || "").toLowerCase();

    let title, body, icon;
    if (cmd === "بيكرهني") {
      icon = "😡";
      title = "أكثر واحد بيكرهك";
      body = [`المستخدم: ${tag}`, `نسبة الكره: *${percentage}%*`];
    } else if (cmd === "بيكراش") {
      icon = "💘";
      title = "مين معجب فيك";
      body = [`المستخدم: ${tag}`, `نسبة الإعجاب: *${percentage}%*`];
    } else {
      icon = "❤️";
      title = "أكثر واحد بيحبك";
      body = [`المستخدم: ${tag}`, `نسبة الحب: *${percentage}%*`];
    }

    const text = [
      `╭─┈─┈─⟞ ${icon} ${title} ⟝─┈─┈─╮`,
      ...body.map((l) => "┃ " + l),
      "╰─┈─┈─⟞ ⚔️ ⟝─┈─┈─╯",
      "> *MUSASHI*",
    ].join("\n");

    return conn.sendMessage(
      m.chat,
      { text, mentions: [randomUser] },
      { quoted: m }
    );
  } catch (e) {
    console.error("[MUSASHI][guesses]", e?.stack || e);
    return m.reply("❌ تعذّر تنفيذ الأمر.");
  }
};

handler.usage = ["بيحبني", "بيكرهني", "بيكراش"];
handler.category = "group";
handler.command = ["بيحبني", "بيكرهني", "بيكراش"];
handler.desc = "اختيار عضو عشوائي من المجموعة مع نسبة حب/كره/إعجاب فكاهية";

export default handler;
