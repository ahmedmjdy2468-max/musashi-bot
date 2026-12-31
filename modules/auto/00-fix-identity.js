/**
 * Normalize sender/chat when Baileys leaves participant empty (common in DMs)
 * or when LID/PN aliases confuse ownership checks.
 */
import { jidNormalizedUser } from "@whiskeysockets/baileys";
import { adoptVerifiedIdentity } from "../../core/walletIdentity.js";

export default async function before(m, { conn }) {
  try {
    const key = m?.key || m?.raw?.key;
    if (!key) return false;

    const remote = key.remoteJid || m.chat || "";
    const isGroup = String(remote).endsWith("@g.us");

    // Recover sender in private chats: remoteJid is the peer.
    if (!m.sender || m.sender === "" || m.sender === "@s.whatsapp.net") {
      if (!isGroup && remote && !remote.endsWith("@broadcast")) {
        m.sender = jidNormalizedUser(remote);
      } else {
        const alt =
          key.participantAlt ||
          key.remoteJidAlt ||
          key.participant ||
          key.participantPn ||
          "";
        if (alt) m.sender = jidNormalizedUser(alt);
      }
    }

    // Verified LID+PN on the same message: one wallet, phone JID wins.
    adoptVerifiedIdentity(m);

    // Never treat missing chat as bot self-chat for command replies.
    if (!m.chat && remote) m.chat = remote;
    if (m.chat && conn?.user?.id) {
      const botJid = jidNormalizedUser(conn.user.id);
      const botLid = conn.user?.lid ? jidNormalizedUser(conn.user.lid) : null;
      // If somehow chat resolved to the bot itself while this is a group event, keep remote.
      if ((m.chat === botJid || (botLid && m.chat === botLid)) && isGroup) {
        m.chat = remote;
      }
    }
  } catch (err) {
    console.error("[MUSASHI] fix-identity:", err?.message || err);
  }
  return false;
}
