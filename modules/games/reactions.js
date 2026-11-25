/**
 * 🔱 MUSASHI BOT · modules/games/reactions.js
 * تفاعلات أنمي متحركة موحّدة (تم دمج 7 ملفات مكررة في ملف واحد منظم).
 */
import axios from "axios";

const REACTIONS = {
  باكا: { endpoint: "baka", text: (a, b) => `@${a} يقول لـ @${b}: باكا! 💢`, self: (a) => `@${a} يقول: باكا! 💢` },
  ابكي: { endpoint: "cry", text: (a, b) => `@${a} يبكي بسبب @${b} 😭`, self: (a) => `@${a} يبكي 😭` },
  ارقص: { endpoint: "dance", text: (a, b) => `@${a} يرقص مع @${b} 💃`, self: (a) => `@${a} يرقص بفرح 💃` },
  مصافحه: { endpoint: "highfive", text: (a, b) => `@${a} يصافح @${b} ✋`, self: (a) => `@${a} يرفع يده للمصافحة ✋` },
  حضن: { endpoint: "hug", text: (a, b) => `@${a} يعانق @${b} بحب 🫂`, self: (a) => `@${a} يرسل عناقاً دافئاً 🫂` },
  ضحك: { endpoint: "laugh", text: (a, b) => `@${a} يضحك مع @${b} 😂`, self: (a) => `@${a} يضحك بصوت عالٍ 😂` },
  صفع: { endpoint: "slap", text: (a, b) => `@${a} يصفع @${b} بقوة! 👋`, self: (a) => `@${a} يصفع نفسه! 👋` },
};

const ALIASES = {
  baka: "باكا",
  cry: "ابكي",
  dance: "ارقص",
  highfive: "مصافحه",
  hug: "حضن",
  laugh: "ضحك",
  slap: "صفع",
};

const handler = async (m, { command, conn }) => {
  const key = ALIASES[String(command || "").toLowerCase()] || command;
  const spec = REACTIONS[key];
  if (!spec) return;

  const senderNum = String(m.sender || "").split("@")[0];
  const targetJid = m.mentionedJid?.[0] || m.quoted?.sender || null;
  const targetNum = targetJid ? String(targetJid).split("@")[0] : null;
  const caption = targetNum && targetJid !== m.sender ? spec.text(senderNum, targetNum) : spec.self(senderNum);
  const mentions = [m.sender, ...(targetJid ? [targetJid] : [])];

  try {
    const { data } = await axios.get(`https://nekos.best/api/v2/${spec.endpoint}`, { timeout: 10000 });
    const gifUrl = data?.results?.[0]?.url;
    if (!gifUrl) return m.reply(caption);

    await conn.sendMessage(
      m.chat,
      { video: { url: gifUrl }, gifPlayback: true, caption, mentions },
      { quoted: m }
    );
  } catch {
    return m.reply(caption);
  }
};

handler.command = Object.keys(REACTIONS);
handler.category = "games";
handler.usage = Object.keys(REACTIONS);
handler.desc = "تفاعلات أنمي متحركة (حضن، صفع، ضحك، ارقص، ابكي، باكا، مصافحه)";

export default handler;
