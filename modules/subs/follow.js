import { withPrimaryGuard } from "../../core/primaryGuard.js";
const run = async (m, { conn, bot, args, text, command }) => {
  const sub = global.subBots;
  if (!sub) return m.reply([
      `╭─┈─┈─⟞ ❌ خطأ ⟝─┈─┈─╮`,
      `┃ نـظـام الـبـوتـات الـفـرعـيـه غير متاح`,
      `╰─┈─┈─⟞ ⚔️ ⟝─┈─┈─╯`,
    ].join("\n"));
  const isUnfollow = command === "الغاء_فولو";
  if (!text) return m.reply(isUnfollow
    ? `~ اعمل الغاء فولو لقناة مثال: \n- .الغاء_فولو https://whatsapp.com/channel/CHANNEL_ID`
    : `~ اعمل فولو لقناة مثال: \n- .فولو https://whatsapp.com/channel/CHANNEL_ID`);

  const urlParts = text.trim().split("/");
  const channelInvite = urlParts[urlParts.length - 1];
  if (!channelInvite) return m.reply([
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
    text: "```⏳ جـاري عـمـل فـولـو...```"
  }, { quoted: global.reply_status });

  for (const bots of res) {
    try {
      const subBot = await sub.get(bots.id);
      if (isUnfollow) {
        await subBot.sock.newsletterUnfollow(channelJid);
      } else {
        await subBot.sock.newsletterFollow(channelJid);
      }
      ids.push(bots.id);
      await new Promise(resolve => setTimeout(resolve, 500));
    } catch (err) {}
  }
  
  await conn.sendMessage(m.chat, {
    text: isUnfollow
      ? `✅ — تم الغاء فولو القناة بواسطة ${ids.length} بوت فرعي`
      : `✅ — تم عمل فولو للقناة بواسطة ${ids.length} بوت فرعي`,
    edit: loadingMsg.key
  });
};

run.command = ["فولو", "الغاء_فولو"];
run.noSub = true;
run.owner = true;
run.usage = ["فولو"];
run.category = "sub";
run.desc = "يجعل البوتات الفرعية تتابع قناة واتساب (.فولو رابط) أو تلغي متابعتها (.الغاء_فولو رابط)";
export default withPrimaryGuard(run, "follow");