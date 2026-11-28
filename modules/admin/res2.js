import { recordSecurityEvent } from "../../core/securityLog.js";

import { withPrimaryGuard } from "../../core/primaryGuard.js";
const handler = async (m, { conn, text = "", bot }) => {
  if (bot?.isSubBot && !m.isOwner) {
    return m.reply("⛔ قبول الطلبات الجماعي غير متاح عبر البوت الفرعي دون تصريح المالك.");
  }
  try {
    if (typeof conn?.groupRequestParticipantsList !== "function") {
      return m.reply("⚠️ قبول طلبات الانضمام غير مدعوم في هذا الاتصال حالياً.");
    }
    const req = await conn.groupRequestParticipantsList(m.chat);
    if (!Array.isArray(req) || !req.length) return m.reply("📭 لا توجد طلبات انضمام معلّقة حالياً.");

    const rawArg = String(text || (m.text || "").split(/\s+/)[1] || "").trim();
    const arg = parseInt(rawArg, 10);
    const limit = Number.isFinite(arg) && arg > 0 ? Math.min(arg, req.length) : req.length;
    const list = req.slice(0, limit);

    let approved = 0;
    for (const r of list) {
      const target = r?.phone_number || r?.jid || r?.id;
      if (!target) continue;
      await conn.groupRequestParticipantsUpdate(m.chat, [target], "approve");
      approved += 1;
    }

    recordSecurityEvent({
      chatId: m.chat,
      sender: m.sender,
      type: "admin_approve_requests",
      reason: `قبول ${approved} طلب انضمام`,
      action: "approve",
    });

    await m.reply(`✅ تم قبول *${approved}* طلب انضمام بنجاح.`);
  } catch (err) {
    console.error("[MUSASHI][modules/admin/res2.js] exception", err?.message || err);
    await m.reply("❌ تعذّر قبول طلبات الانضمام. تأكد أن البوت مشرف في المجموعة.");
  }
};

handler.command = ["اقبل_ريكوستات", "اقبل_الطلبات", "قبول"];
handler.usage = ["قبول", "اقبل_الطلبات"];
handler.category = "admin";
handler.group = true;
handler.admin = true;
handler.botAdmin = true;
handler.noSub = true;
handler.desc = "قبول طلبات الانضمام المعلّقة في المجموعة";
export default withPrimaryGuard(handler, "res2");