/**
 * Fake "status" quote for richer cards. MUST be rebuilt per message so it never
 * freezes on the first user forever, and never overrides the real destination chat.
 */
export default async function before(m) {
  if (!m?.sender) return false;

  const phone = String(m.sender).split("@")[0].split(":")[0];
  const display = m.pushName || m.name || phone || "User";

  global.reply_status = {
    key: {
      participant: `${phone}@s.whatsapp.net`,
      remoteJid: "status@broadcast",
      fromMe: false,
    },
    message: {
      contactMessage: {
        displayName: display,
        vcard:
          `BEGIN:VCARD\nVERSION:3.0\nFN:${display}\n` +
          `item1.TEL;waid=${phone}:${phone}\nEND:VCARD`,
      },
    },
    participant: "0@s.whatsapp.net",
  };

  return false;
}
