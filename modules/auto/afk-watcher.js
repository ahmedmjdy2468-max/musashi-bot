/**
 * 🔱 MUSASHI BOT · modules/auto/afk-watcher.js
 * مراقب تلقائي لوضع الغائب (منقول من ChisatoBOT):
 *  - يلغي الغياب ويرحب بالعضو فور إرساله رسالة جديدة.
 *  - ينبّه من يذكر أو يردّ على عضو غائب بسببه ومدة غيابه.
 */
import { formatAfkDuration } from "../group/afk.js";

export default async function before(m, { conn } = {}) {
  try {
    if (!m || m.fromMe || !m.sender) return false;
    const users = global.db?.users;
    if (!users) return false;

    // 1) إذا عاد العضو الغائب (ولم يكن الأمر الحالي هو .غائب نفسه)
    const body = String(m.body || m.text || "").trim();
    const isSettingAfk = /^[./!]?(?:غائب|مشغول)(?:\s|$)/.test(body);
    const senderData = users[m.sender];
    if (senderData?.afk?.status && !isSettingAfk) {
      const duration = formatAfkDuration(senderData.afk.since);
      const reason = senderData.afk.reason || "بدون سبب";
      senderData.afk = { status: false, reason: null, since: 0 };
      const num = String(m.sender).split("@")[0];
      if (conn?.sendMessage) {
        await conn
          .sendMessage(
            m.chat,
            {
              text: `👋 أهلاً بعودتك @${num}!\n⏱️ مدة الغياب: *${duration}*\n📝 السبب: ${reason}`,
              mentions: [m.sender],
            },
            { quoted: m }
          )
          .catch(() => {});
      }
      return false;
    }

    if (!m.isGroup) return false;

    // 2) فحص المنشن أو الرد على عضو غائب
    const targets = new Set();
    if (Array.isArray(m.mentionedJid)) {
      for (const j of m.mentionedJid) if (j && j !== m.sender) targets.add(j);
    }
    if (m.quoted?.sender && m.quoted.sender !== m.sender) {
      targets.add(m.quoted.sender);
    }

    for (const jid of targets) {
      const afk = users[jid]?.afk;
      if (afk?.status) {
        const duration = formatAfkDuration(afk.since);
        const num = String(jid).split("@")[0];
        if (conn?.sendMessage) {
          await conn
            .sendMessage(
              m.chat,
              {
                text: `💤 العضو @${num} *غائب حالياً*\n⏱️ منذ: *${duration}*\n📝 السبب: ${afk.reason || "بدون سبب"}`,
                mentions: [jid],
              },
              { quoted: m }
            )
            .catch(() => {});
        }
        break;
      }
    }
  } catch {}
  return false;
}
