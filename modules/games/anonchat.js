/**
 * 🔱 MUSASHI BOT · modules/games/anonchat.js
 * دردشة مجهولة عشوائية في المحادثة الخاصة (منقول من ChisatoBOT):
 *   .دردشة_مجهولة    ← البحث عن شريك عشوائي للدردشة بسرّية تامة
 *   .التالي          ← إنهاء المحادثة الحالية والبحث عن شخص آخر
 *   .انهاء_الدردشة   ← الخروج من الدردشة المجهولة
 */
import { IDENTITY } from "../../core/theme.js";

const queue = []; // array of jids waiting
const partners = new Map(); // jid -> partnerJid

export function getAnonPartner(jid) {
  return partners.get(jid) || null;
}

function removeFromQueue(jid) {
  const idx = queue.indexOf(jid);
  if (idx !== -1) queue.splice(idx, 1);
}

async function disconnectPair(jid, conn, notifyPartner = true) {
  removeFromQueue(jid);
  const partner = partners.get(jid);
  if (!partner) return false;
  partners.delete(jid);
  partners.delete(partner);
  if (notifyPartner && conn?.sendMessage) {
    await conn
      .sendMessage(partner, {
        text: "👋 أنهى الطرف الآخر الدردشة المجهولة.\nاكتب `.دردشة_مجهولة` للبحث عن شريك جديد.",
      })
      .catch(() => {});
  }
  return true;
}

async function joinQueue(jid, m, conn) {
  if (partners.has(jid)) {
    return m.reply("💬 أنت بالفعل في دردشة مجهولة! اكتب `.التالي` للتبديل أو `.انهاء_الدردشة` للخروج.");
  }
  if (queue.includes(jid)) {
    return m.reply("⏳ أنت بالفعل في قائمة الانتظار... سيتم ربطك فور انضمام شخص آخر.");
  }

  if (queue.length > 0) {
    const partner = queue.shift();
    if (partner === jid) {
      queue.push(jid);
      return m.reply("⏳ جاري البحث عن شريك مجهول...");
    }
    partners.set(jid, partner);
    partners.set(partner, jid);
    const welcome = [
      `╭─┈─┈─⟞ 🎭 تم العثور على شريك مجهول! ⟝─┈─┈─╮`,
      `┃ ابدأ الكتابة الآن وسيتم توصيل رسائلك بسرّية.`,
      `┃ • \`.التالي\` للانتقال لشخص آخر`,
      `┃ • \`.انهاء_الدردشة\` للخروج`,
      `╰─┈─┈─⟞ ⚔️ ⟝─┈─┈─╯`,
    ].join("\n");
    await m.reply(welcome);
    await conn.sendMessage(partner, { text: welcome }).catch(() => {});
    return;
  }

  queue.push(jid);
  return m.reply(
    `🔍 *تم إدخالك قائمة انتظار الدردشة المجهولة...*\nسيتم تنبيهك فور العثور على شريك.\n> للخروج اكتب \`.انهاء_الدردشة\`\n> *${IDENTITY.signature}*`
  );
}

const handler = async (m, { command, conn }) => {
  if (m.isGroup) {
    return m.reply("🔒 الدردشة المجهولة تعمل في *المحادثة الخاصة* مع البوت فقط للحفاظ على خصوصيتك.");
  }

  const jid = m.chat;

  if (command === "انهاء_الدردشة" || command === "خروج_الدردشة") {
    const wasInQueue = queue.includes(jid);
    const wasPaired = await disconnectPair(jid, conn, true);
    if (!wasInQueue && !wasPaired) {
      return m.reply("ℹ️ لست منضماً لأي دردشة مجهولة حالياً.");
    }
    return m.reply("✅ تم إنهاء الدردشة المجهولة بنجاح.");
  }

  if (command === "التالي") {
    await disconnectPair(jid, conn, true);
    return joinQueue(jid, m, conn);
  }

  return joinQueue(jid, m, conn);
};

handler.command = ["دردشة_مجهولة", "التالي", "انهاء_الدردشة", "خروج_الدردشة"];
handler.category = "games";
handler.usage = ["دردشة_مجهولة", "التالي", "انهاء_الدردشة"];
handler.desc = "دردشة مجهولة عشوائية 1 ضد 1 في الخاص بدون كشف الأرقام";

export default handler;
