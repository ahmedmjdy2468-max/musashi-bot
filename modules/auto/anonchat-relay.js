/**
 * 🔱 MUSASHI BOT · modules/auto/anonchat-relay.js
 * توصيل الرسائل النصية تلقائياً بين طرفي الدردشة المجهولة في الخاص.
 */
import { getAnonPartner } from "../games/anonchat.js";

export default async function before(m, { conn } = {}) {
  try {
    if (!m || m.fromMe || m.isGroup || !m.chat) return false;
    const partner = getAnonPartner(m.chat);
    if (!partner) return false;

    const text = String(m.body || m.text || "").trim();
    if (!text) return false;
    // لا تعترض أوامر البوت التي تبدأ ببادئة
    if (/^[./!]/.test(text)) return false;

    if (conn?.sendMessage) {
      await conn.sendMessage(partner, { text: `🎭 *مجهول:*\n${text}` }).catch(() => {});
    }
    return true;
  } catch {
    return false;
  }
}
