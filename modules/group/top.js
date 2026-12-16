/**
 * .توب <لقب>
 * ترتيب عشوائي فكاهي لأعضاء المجموعة حسب اللقب
 * مثال: .توب الكسالى
 */
const handler = async (m, { conn, args }) => {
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

    const title = (args || []).join(" ").trim() || "العشوائي";
    const shuffledJids = [...jids].sort(() => Math.random() - 0.5);
    const topUsers = shuffledJids.slice(0, Math.min(10, jids.length));

    const emojis = ["😂", "😎", "🔥", "⚡", "🎯"];
    const em = emojis[Math.floor(Math.random() * emojis.length)];

    const lines = [
      `╭─┈─┈─⟞ ${em} توب 10 ⟝─┈─┈─╮`,
      `┃ *${title}*`,
      `╰─┈─┈─⟞ 🟣 ⟝─┈─┈─╯`,
      "",
    ];

    topUsers.forEach((user, index) => {
      let percentage;
      if (index === 0) percentage = Math.floor(Math.random() * 15) + 90;
      else if (index === 1) percentage = Math.floor(Math.random() * 15) + 80;
      else if (index === 2) percentage = Math.floor(Math.random() * 15) + 70;
      else if (index === 3) percentage = Math.floor(Math.random() * 15) + 60;
      else if (index === 4) percentage = Math.floor(Math.random() * 15) + 50;
      else percentage = Math.floor(Math.random() * 40) + 30;

      const medal = index === 0 ? "🥇" : index === 1 ? "🥈" : index === 2 ? "🥉" : "•";
      lines.push(`${medal} *${index + 1}.* @${user.split("@")[0]} — *${percentage}%*`);
    });

    lines.push("", "╰─┈─┈─⟞ ⚔️ ⟝─┈─┈─╯", "> *MUSASHI*");

    return conn.sendMessage(
      m.chat,
      { text: lines.join("\n"), mentions: topUsers },
      { quoted: m }
    );
  } catch (e) {
    console.error("[MUSASHI][top]", e?.stack || e);
    return m.reply("❌ تعذّر تنفيذ أمر التوب.");
  }
};

handler.usage = ["توب_مرح", "توب_المجموعة"]; // توب صدارة البنك
handler.category = "group";
handler.command = ["توب_مرح", "توب_المجموعة"]; // .توب صارت صدارة البنك (modules/bank/top.js)
handler.desc = "ترتيب عشوائي فكاهي لأعضاء المجموعة حسب لقب تحدده";

export default handler;
