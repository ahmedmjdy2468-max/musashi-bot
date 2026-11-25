const handler = async (m, { conn }) => {
  try {
    if (typeof conn?.groupRequestParticipantsList !== "function") {
      return m.reply("⚠️ عرض طلبات الانضمام غير مدعوم في هذا الاتصال حالياً.");
    }
    const req = await conn.groupRequestParticipantsList(m.chat);
    if (!Array.isArray(req) || !req.length) return m.reply("📭 لا توجد طلبات انضمام معلّقة حالياً.");

    const jids = req.map((r) => r?.phone_number || r?.jid || r?.id).filter(Boolean);
    const text = jids.map((j, i) => `${i + 1}- @${String(j).split("@")[0]}`).join("\n");

    await conn.sendMessage(
      m.chat,
      {
        text: `📥 *قائمة طلبات الانضمام (${jids.length}):*\n\n${text}`,
        mentions: jids,
      },
      { quoted: m }
    );
  } catch (err) {
    console.error("[MUSASHI][modules/admin/res.js] exception", err?.message || err);
    await m.reply("❌ تعذّر جلب طلبات الانضمام. تأكد أن البوت مشرف في المجموعة.");
  }
};

handler.command = ["الريكوستات", "الطلبات"];
handler.usage = ["الريكوستات"];
handler.category = "admin";
handler.group = true;
handler.admin = true;
handler.botAdmin = true;
handler.desc = "عرض طلبات الانضمام المعلّقة";
export default handler;
