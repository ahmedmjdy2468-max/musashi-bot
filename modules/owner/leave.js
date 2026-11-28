import { withPrimaryGuard } from "../../core/primaryGuard.js";
const handler = async (m, { conn }) => {
  try {
    await m.reply("👋 جاري مغادرة المجموعة بأمر المالك...");
    if (typeof conn?.groupLeave === "function") {
      await conn.groupLeave(m.chat);
    }
  } catch (err) {
    console.error("[MUSASHI][modules/owner/leave.js]", err?.message || err);
    await m.reply("❌ تعذّرت مغادرة المجموعة.");
  }
};

handler.usage = ["اخرج"];
handler.category = "owner";
handler.command = ["اخرج"];
handler.owner = true;
handler.group = true;
handler.noSub = true;
handler.desc = "إخراج البوت من المجموعة الحالية (للمالك فقط)";
export default withPrimaryGuard(handler, "leave");