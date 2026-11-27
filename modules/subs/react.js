import { withPrimaryGuard } from "../../core/primaryGuard.js";
const run = async (m, { conn, bot, args, text }) => {
  const sub = global.subBots;
  if (!sub) return m.reply([
      `╭─┈─┈─⟞ ❌ خطأ ⟝─┈─┈─╮`,
      `┃ نـظـام الـبـوتـات الـفـرعـيـه غير متاح`,
      `╰─┈─┈─⟞ ⚔️ ⟝─┈─┈─╯`,
    ].join("\n"));
  if (!text) return m.reply(`~ اعمل ايموجي مع رابط الرسالة مثال: \n- .رياكت https://whatsapp.com/channel/CHANNEL_ID/1050 | 🌹`);

  const [rawUrl, emoji] = text.split("|").map(s => s.trim());
  if (!emoji) return m.reply([
      `╭─┈─┈─⟞ ❌ خطأ ⟝─┈─┈─╮`,
      `┃ ~ حط الإيموجي بعد الرابط بعلامة |`,
      `╰─┈─┈─⟞ ⚔️ ⟝─┈─┈─╯`,
    ].join("\n"));

  const urlParts = rawUrl.split("/");
  const channelInvite = urlParts[urlParts.length - 2];
  const messageId = urlParts[urlParts.length - 1];

  if (!channelInvite || !messageId) return m.reply([
      `╭─┈─┈─⟞ ❌ خطأ ⟝─┈─┈─╮`,
      `┃ ~ الرابط مش صحيح`,
      `╰─┈─┈─⟞ ⚔️ ⟝─┈─┈─╯`,
    ].join("\n"));

  let channelJid;
  try {
    const metadata = await conn.newsletterMetadata("invite", channelInvite);
    channelJid = metadata.id;
  } catch (err) {
    return m.reply([
      `╭─┈─┈─⟞ ❌ خطأ ⟝─┈─┈─╮`,
      `┃ ~ مش قادر أوصل للقناة`,
      `╰─┈─┈─⟞ ⚔️ ⟝─┈─┈─╯`,
    ].join("\n"));
  }

  const res = (await sub.list()).filter(b => b.connected && b.phone && b.id !== bot.id);
  if (res.length === 0) return m.reply([
      `╭─┈─┈─⟞ ❌ خطأ ⟝─┈─┈─╮`,
      `┃ ~ مافيش بوتات فرعية متصلة`,
      `╰─┈─┈─⟞ ⚔️ ⟝─┈─┈─╯`,
    ].join("\n"));

  const ids = [];
  const loadingMsg = await conn.sendMessage(m.chat, {
    text: "```⏳ جـاري عـمـل ريـاكـت...```"
  }, { quoted: global.reply_status });

  for (const bots of res) {
    try {
      const subBot = await sub.get(bots.id);
      await subBot.sock.newsletterReactMessage(channelJid, messageId, emoji);
      ids.push(bots.id);
      await new Promise(resolve => setTimeout(resolve, 500));
    } catch (err) {}
  }
  
  return await conn.sendMessage(m.chat, {
    text: `✅ — تم إرسال الرياكت (${emoji}) لـ ${ids.length} بوت فرعي`,
    edit: loadingMsg.key,
  });
};

run.command = ["رياكت"];
run.noSub = true;
run.owner = true;
run.usage = ["رياكت"];
run.category = "sub";
export default withPrimaryGuard(run, "react");