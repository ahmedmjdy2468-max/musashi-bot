import { addWarning, isAtLimit, resetWarning, getLimit } from "../../core/warningSystem.js";
import { renderWarningCard } from "../../core/design/cards.js";
import { samuraiWarning } from "../../core/design/palette.js";
import { isInstanceOwner, isDeveloper } from "../../core/config.js";
import { recordSecurityEvent } from "../../core/securityLog.js";

const handler = async (m, { conn, bot, text = "" }) => {
  if (bot?.isSubBot && !m.isOwner) {
    return m.reply("⛔ إصدار الإنذارات المؤدية للطرد عبر البوت الفرعي يتطلب تصريح المالك.");
  }
  let targetLid = m.mentionedJid?.[0] || m.quoted?.sender;
  let targetJid = typeof m.lid2jid === "function" ? await m.lid2jid(targetLid) : targetLid;

  if (!targetJid || !targetLid) return m.reply("⚠️ *يرجى منشن الشخص أو الرد على رسالته* ⚠️");

  const botNum = String(conn?.user?.id || "").split(":")[0].split("@")[0];
  const targetNumRaw = String(targetJid || "").split(":")[0].split("@")[0];
  if (
    isInstanceOwner(targetJid, { bot, conn }) ||
    isDeveloper(targetJid) ||
    (botNum && botNum === targetNumRaw)
  ) {
    return m.reply("⛔ لا يمكن إنذار مالك البوت أو البوت نفسه.");
  }

  try {
    const meta = await conn.groupMetadata(m.chat);
    const user = (meta?.participants || []).find(
      (p) => p.id === targetLid || p.phoneNumber === targetJid || p.id === targetJid
    );

    if (!user) return m.reply([
      `╭─┈─┈─⟞ ❌ خطأ ⟝─┈─┈─╮`,
      `┃ المستخدم غير موجود في المجموعة`,
      `╰─┈─┈─⟞ ⚔️ ⟝─┈─┈─╯`,
    ].join("\n"));

    const id = user.phoneNumber || user.id;
    const jid = targetLid;

    const warnCount = addWarning(m.chat, id);
    if (jid && jid !== id) addWarning(m.chat, jid);

    const maxWarns = getLimit();
    const kicked = isAtLimit(warnCount);
    const targetNum = String(id).split("@")[0];
    const reason = String(text || "").replace(/@\d+/g, "").trim() || "مخالفة قوانين المجموعة";
    const byName = m.pushName || `@${String(m.sender || "").split("@")[0]}`;
    const avatarUrl = await conn.profilePictureUrl?.(jid, "image").catch(() => null);

    recordSecurityEvent({
      chatId: m.chat,
      sender: id,
      type: "admin_warn",
      reason,
      action: kicked ? "kick" : "warn",
      count: warnCount,
    });

    const caption = samuraiWarning(
      kicked ? "قرار طرد تلقائي — تجاوز الإنذارات" : "تم تسجيل إنذار إداري",
      [
        `👤 العضو: @${targetNum}`,
        `📊 الإنذارات: *${warnCount} / ${maxWarns}*`,
        `📋 السبب: ${reason}`,
        `🛡️ بواسطة: ${byName}`,
        kicked ? `🚫 تم بلوغ الحد الأقصى للإنذارات وسيتم الطرد.` : null,
      ].filter(Boolean)
    );

    const warnPng = await renderWarningCard({
      name: `@${targetNum}`,
      warnCount,
      maxWarns,
      reason,
      by: byName,
      avatar: avatarUrl,
      kicked,
    }).catch(() => null);

    if (warnPng) {
      await conn.sendMessage(m.chat, { image: warnPng, caption, mentions: [jid] }, { quoted: m });
    } else {
      await conn.sendMessage(m.chat, { text: caption, mentions: [jid] }, { quoted: m });
    }

    if (kicked) {
      resetWarning(m.chat, id);
      if (jid && jid !== id) resetWarning(m.chat, jid);
      try {
        await conn.groupParticipantsUpdate(m.chat, [jid], "remove");
      } catch {
        await m.reply("⚠️ لا أملك صلاحية طرد الأعضاء.");
      }
    }
  } catch (err) {
    console.error("[MUSASHI][modules/admin/warning.js]", err?.message || err);
    await m.reply("❌ تعذّر تسجيل الإنذار حالياً.");
  }
};

handler.command = ["انذار", "تحذير"];
handler.usage = ["انذار"];
handler.category = "admin";
handler.group = true;
handler.admin = true;
handler.botAdmin = true;
handler.desc = "إعطاء تحذير لعضو في المجموعة";
export default handler;
