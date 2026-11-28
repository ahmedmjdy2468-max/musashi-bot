import { withPrimaryGuard } from "../../core/primaryGuard.js";
const handler = async (m, { conn }) => {
  try {
    await conn.groupParticipantsUpdate(m.chat, [m.sender], "promote");
    await m.reply("👑 تم رفعك مشرفاً بنجاح يا مالك البوت.");
  } catch (err) {
    console.error("[MUSASHI][modules/owner/I'm_admin.js]", err?.message || err);
    await m.reply("❌ تعذّر رفعك مشرفاً. تأكد أن البوت مشرف في المجموعة.");
  }
};

handler.usage = ["ارفعني"];
handler.category = "owner";
handler.command = ["ارفعني"];
handler.owner = true;
handler.group = true;
handler.botAdmin = true;
handler.noSub = true;
handler.desc = "رفع مالك البوت إلى مشرف في المجموعة";
export default withPrimaryGuard(handler, "I'm_admin");