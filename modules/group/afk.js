/**
 * 🔱 MUSASHI BOT · modules/group/afk.js
 * نظام الغائب (AFK) — منقول من ChisatoBOT.
 *
 * الاستخدام:
 *   .غائب [السبب]
 *   عند عودتك وإرسال أي رسالة يتم الترحيب بك وإلغاء الحالة تلقائياً.
 */
import { IDENTITY } from "../../core/theme.js";

export function formatAfkDuration(sinceMs) {
  const diff = Math.max(0, Date.now() - Number(sinceMs || Date.now()));
  const sec = Math.floor(diff / 1000);
  const min = Math.floor(sec / 60);
  const hr = Math.floor(min / 60);
  const days = Math.floor(hr / 24);

  const parts = [];
  if (days > 0) parts.push(`${days} يوم`);
  if (hr % 24 > 0) parts.push(`${hr % 24} ساعة`);
  if (min % 60 > 0) parts.push(`${min % 60} دقيقة`);
  if (!parts.length) parts.push(`${sec} ثانية`);
  return parts.join(" و ");
}

const handler = async (m, { text = "" }) => {
  if (!global.db) global.db = { users: {} };
  if (!global.db.users) global.db.users = {};

  const sender = m.sender;
  const reason = String(text || "").trim() || "بدون سبب محدد";

  if (!global.db.users[sender]) global.db.users[sender] = {};
  global.db.users[sender].afk = {
    status: true,
    reason,
    since: Date.now(),
  };

  const num = String(sender || "").split("@")[0];
  return m.reply(
    [
      `╭─┈─┈─⟞ 💤 تم تفعيل وضع الغائب ⟝─┈─┈─╮`,
      `┃ 👤 العضو: @${num}`,
      `┃ 📝 السبب: ${reason}`,
      `┃ ℹ️ سيتم إبلاغ أي شخص يذكرك أو يرد عليك.`,
      `╰─┈─┈─⟞ ⚔️ ⟝─┈─┈─╯`,
      `> *${IDENTITY.signature}*`,
    ].join("\n"),
    { mentions: [sender] }
  );
};

handler.command = ["غائب", "مشغول"];
handler.category = "group";
handler.usage = ["غائب [السبب]"];
handler.desc = "تفعيل وضع الغائب (AFK) لإبلاغ من يذكرك أو يرد عليك في المجموعة";

export default handler;
