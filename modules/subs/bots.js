import { IDENTITY, getThemeImage, createAdReplyContext } from "../../core/theme.js";

import { withPrimaryGuard } from "../../core/primaryGuard.js";
const run = async (m, { conn, bot }) => {
  const sub = global.subBots;
  if (!sub) return m.reply([
      `╭─┈─┈─⟞ ❌ خطأ ⟝─┈─┈─╮`,
      `┃ نظام البوتات الفرعية غير متاح حالياً.`,
      `╰─┈─┈─⟞ ⚔️ ⟝─┈─┈─╯`,
    ].join("\n"));

  const bots = sub.list();
  if (bots.length === 0) return m.reply("📭 لا توجد بوتات فرعية منصّبة حالياً.");

  let text = [
    `╭─┈─┈─⟞ 🟢 البوتات الفرعية ⟝─┈─┈─╮`,
    `┃ 🔱 *${IDENTITY.botName}*`,
    `╰─┈─┈─⟞ 🟣 ⟝─┈─┈─╯`
  ].join("\n") + "\n\n";
  
  const mentions = [];
  
  bots.forEach((b, i) => {
    const jid = b.phone ? `${b.phone}@s.whatsapp.net` : null;
    if (jid) mentions.push(jid);
    const subCfg = global.db?.subConfigs?.[b.phone || b.id] || {};
    const ownerName = subCfg.ownerName || "مالك النسخة";
    const modeLabel = subCfg.mode === "private" ? "خاص 🔒" : "عام 🔓";
    
    text += `╭─ ⚔️ *نسخة #${i + 1}*\n`;
    text += `┃ 👑 *المالك:* ${ownerName}\n`;
    text += `┃ 📱 *الرقم:* ${jid ? `@${b.phone}` : b.phone || 'غير معروف'}\n`;
    text += `┃ 📍 *الحالة:* ${b.connected ? '🟢 متصل' : '🔴 غير متصل'}\n`;
    text += `┃ 🌐 *الوضع:* ${modeLabel}\n`;
    text += `┃ 📨 *الرسائل:* ${b.messages || 0}\n`;
    text += `╰──────────────────\n`;
  });
  
  text += `\n> *📊 إجمالي النسخ الفرعية: ${bots.length}*\n> *${IDENTITY.signature}*`;

  const img = getThemeImage(bot);

  await conn.sendMessage(m.chat, {
    text,
    mentions,
    contextInfo: createAdReplyContext(m.sender, { bot, img })
  }, { quoted: m });
};

run.command = ["البوتات", "الفرعيات"];
run.noSub = true;
run.usage = ["البوتات"];
run.category = "sub";


run.desc = "عرض قائمة البوتات الفرعية";
export default withPrimaryGuard(run, "bots");