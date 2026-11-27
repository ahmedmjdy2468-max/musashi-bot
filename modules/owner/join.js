import { withPrimaryGuard } from "../../core/primaryGuard.js";
const handler = async (m, { conn, text = "", bot }) => {
  const link = String(text || "").trim();
  const match = link.match(/https?:\/\/chat\.whatsapp\.com\/([A-Za-z0-9_-]{10,})/i);

  if (!m.isOwner) {
    if (!match) {
      return m.reply("🔗 أرسل رابط دعوة مجموعة واتساب صحيح لطلب إضافة البوت.\nمثال: *.انضم https://chat.whatsapp.com/XXXXX*");
    }
    const ownerJid = global.db?.settings?.ownerJid || bot?.config?.owners?.[0]?.jid;
    if (ownerJid && typeof conn?.sendMessage === "function") {
      await conn
        .sendMessage(ownerJid, {
          text: `🔔 *طلب دخول مجموعة*\n👤 من: @${m.sender.split("@")[0]}\n🔗 الرابط: ${match[0]}`,
          mentions: [m.sender],
        })
        .catch(() => {});
    }
    return m.reply("✅ تم إرسال طلبك للمالك للمراجعة.");
  }

  if (!match) {
    return m.reply([
      `╭─┈─┈─⟞ ❌ خطأ ⟝─┈─┈─╮`,
      `┃ أرسل رابط دعوة مجموعة واتساب صحيح (https://chat.whatsapp.com/...).`,
      `╰─┈─┈─⟞ ⚔️ ⟝─┈─┈─╯`,
    ].join("\n"));
  }

  try {
    await m.react?.("📂");
    if (typeof conn?.groupJoin === "function") {
      await conn.groupJoin(match[0]);
    } else if (typeof conn?.groupAcceptInvite === "function") {
      await conn.groupAcceptInvite(match[1]);
    } else {
      return m.reply("❌ ميزة الانضمام للرابط غير متوفرة في الاتصال الحالي.");
    }
    await m.reply("✅ تم الانضمام للمجموعة بنجاح.");
  } catch (err) {
    console.error("[MUSASHI][modules/owner/join.js]", err?.message || err);
    await m.reply("❌ تعذّر الدخول للمجموعة. تأكد من صلاحية الرابط.");
  }
};

handler.usage = ["انضم"];
handler.category = "owner";
handler.command = ["انضم", "ادخل", "انضمو"];
handler.noSub = true;
handler.desc = "انضمام البوت لمجموعة عبر رابط دعوة (أو إرسال طلب للمالك)";
export default withPrimaryGuard(handler, "join");