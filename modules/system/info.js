import os from 'os';
import { IDENTITY, DEVELOPER, OFFICIAL_CHANNEL, getThemeImage, createAdReplyContext } from "../../core/theme.js";
import { resolveInstanceOwner } from "../../core/config.js";
import { renderBotIntroCard } from "../../core/design/cards.js";
import { sendInteractiveCard, ctaUrlButton, quickReplyButton } from "../../lib/interactive.js";

const handler = async (m, { conn, bot }) => {
  const usedRam = (process.memoryUsage().rss / 1024 / 1024).toFixed(1);
  const heapUsed = (process.memoryUsage().heapUsed / 1024 / 1024).toFixed(1);
  const heapTotal = (process.memoryUsage().heapTotal / 1024 / 1024).toFixed(1);
  const totalRam = (os.totalmem() / 1024 / 1024 / 1024).toFixed(1);
  const freeRam = (os.freemem() / 1024 / 1024 / 1024).toFixed(1);
  const cpuCores = os.cpus().length;
  const cpuModel = os.cpus()[0]?.model || "CPU";
  const cpuSpeed = ((os.cpus()[0]?.speed || 2000) / 1000).toFixed(1);
  const cpuUsage = (os.loadavg()[0] * 100).toFixed(1);
  const platform = os.platform();
  const arch = os.arch();
  const hostname = os.hostname();
  const uptime = process.uptime();
  const uptimeHours = Math.floor(uptime / 3600);
  const uptimeMins = Math.floor((uptime % 3600) / 60);
  const uptimeSecs = Math.floor(uptime % 60);
  
  const groups = (await conn.groupFetchAllParticipating?.().catch(() => ({}))) || {};
  const groupCount = Object.values(groups).length;
  
  const subBots = global.subBots;
  const subCount = subBots?.list?.()?.length || 0;
  const subConnected = subBots?.list?.()?.filter(b => b.connected)?.length || 0;
  const instance = resolveInstanceOwner({ bot, conn });
  const botNumber = conn.user?.id?.split(':')[0] || IDENTITY.botPhone;
  
  const msg = `
╭─┈─┈─⟞ 🔱 معلومات البوت ⟝─┈─┈─╮
┃ ⚔️ *البوت:* ${IDENTITY.officialBotName} (${IDENTITY.botName})
┃ 📱 *رقم البوت:* \`wa.me/+${botNumber}\`
┃ 👑 *مالك النسخة:* \`${instance.ownerName}\` (\`+${instance.ownerPhone}\`)
┃ 🚀 *التشغيل:* \`${uptimeHours.toString().padStart(2, '0')}:${uptimeMins.toString().padStart(2, '0')}:${uptimeSecs.toString().padStart(2, '0')}\`
╰─┈─┈─⟞ 🟣 ⟝─┈─┈─╯

╭─┈─┈─⟞ 👨🏻‍💻 المطور والقناة الرسمية ⟝─┈─┈─╮
┃ 👨🏻‍💻 *المطور الأصلي:* \`${DEVELOPER.name}\` (${DEVELOPER.displayName})
┃ 📞 *تواصل المطور:* \`${DEVELOPER.formattedPhone}\`
┃ 🆔 *JID المطور:* \`${DEVELOPER.jid}\`
┃ 📢 *اسم القناة:* \`${OFFICIAL_CHANNEL.name}\`
┃ 🔗 *رابط القناة:* ${OFFICIAL_CHANNEL.inviteUrl}
╰─┈─┈─⟞ 🟡 ⟝─┈─┈─╯

╭─┈─┈─⟞ 💻 النظام والذاكرة ⟝─┈─┈─╮
┃ 🖥️ *النظام:* \`${platform} ${arch} (${hostname})\`
┃ ⚙️ *المعالج:* \`${cpuModel.slice(0, 28)} (${cpuCores} أنوية @ ${cpuSpeed}GHz)\`
┃ 🧠 *الرام المستخدم:* \`${usedRam}MB / ${totalRam}GB\`
┃ 🔋 *الرام الفارغ:* \`${freeRam}GB\`
┃ 📦 *Heap:* \`${heapUsed}MB / ${heapTotal}MB\`
╰─┈─┈─⟞ 🟣 ⟝─┈─┈─╯

╭─┈─┈─⟞ 📊 الإحصائيات ⟝─┈─┈─╮
┃ 👥 *المجموعات:* \`${groupCount}\`
┃ 🟢 *البوتات الفرعية:* \`${subConnected} متصل / ${subCount} إجمالي\`
╰─┈─┈─⟞ 🔱 ⟝─┈─┈─╯
> *MUSASHI BOT — Developed by ${DEVELOPER.name}*
> *${IDENTITY.signature}*`.trim();

  const introCard = await renderBotIntroCard({
    botName: IDENTITY.officialBotName,
    version: "v5.0 Cyber-Samurai",
    ownerName: instance.ownerName,
    developerName: DEVELOPER.displayName,
    totalCommands: typeof bot?.getAllCommands === "function" ? bot.getAllCommands().length : 358,
    modulesCount: 163,
  }).catch(() => null);

  if (introCard) {
    try {
      await sendInteractiveCard(
        conn,
        m.chat,
        {
          title: IDENTITY.botName,
          body: msg,
          footer: IDENTITY.signature,
          image: introCard,
          buttons: [
            ctaUrlButton("📢 القناة الرسمية", OFFICIAL_CHANNEL.inviteUrl),
            quickReplyButton("📂 قائمة الأوامر", ".اوامر"),
          ],
        },
        global.reply_status || m
      );
      return;
    } catch {}
  }

  await conn.sendMessage(m.chat, {
    text: msg,
    contextInfo: createAdReplyContext(m.sender, { bot, img: getThemeImage(bot) })
  }, { quoted: global.reply_status || m });
};

handler.command = ["معلومات", "حالة"];
handler.category = "info";
handler.usage = ["معلومات"];

handler.desc = "عرض معلومات البوت والنظام والمالك";
export default handler;
