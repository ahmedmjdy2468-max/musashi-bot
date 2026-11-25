const handler = async (m, { conn }) => {
  const g = global.db?.groups?.[m.chat] || {};
  const w = g.warnings || {};
  const id = m.sender;
  const count = w[id] || 0;

  if (!count) {
    return conn.sendMessage(m.chat, {
      text: `📊 @${id.split("@")[0]} سجلّك نظيف، ليس لديك أي إنذارات ✅`,
      mentions: [id]
    }, { quoted: global.reply_status || m });
  }

  await conn.sendMessage(m.chat, {
    text: `📊 @${id.split("@")[0]} عدد إنذاراتك الحالي: ${count} / 3\n⚠️ عند الوصول إلى 3 إنذارات يتم الطرد تلقائياً`,
    mentions: [id]
  }, { quoted: global.reply_status || m });
};

handler.command = ["انذاراتي", "الانذارات"];
handler.usage = ["الانذارات"];
handler.category = "admin";


handler.desc = "عرض تحذيراتك المسجّلة في المجموعة";
export default handler;
