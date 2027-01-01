/**
 * القناة الرسمية تُفتح بزر أخضر. معلومات قناة أخرى تُعرض بلا رابط أو معرّف مكشوف.
 */
import { IDENTITY, OFFICIAL_CHANNEL } from "../../core/theme.js";
import { ctaUrlButton, sendInteractiveCard, webCtaFallback } from "../../lib/interactive.js";

async function openOfficialChannel(m, conn, command) {
  const body =
    `📢 *القناة الرسمية*\n\n` +
    `الاسم: ${OFFICIAL_CHANNEL.name}\n` +
    `الفتح من الزر الأخضر. الرابط لا يظهر في نص الرد.\n` +
    `> *${IDENTITY.signature}*`;
  const fallback = webCtaFallback(body, `.${command || "قناة"}`);
  const sent = await sendInteractiveCard(
    conn,
    m.chat,
    {
      title: "القناة الرسمية",
      body,
      fallbackBody: fallback,
      buttons: [ctaUrlButton("📢 افتح القناة", OFFICIAL_CHANNEL.inviteUrl)],
    },
    m,
  );
  if (!sent) await m.reply(fallback);
}

const handler = async (m, { conn, text, command }) => {
  if (!String(text || "").trim()) {
    return openOfficialChannel(m, conn, command);
  }

  try {
    const invite = text.includes("https")
      ? text.split("/").pop().split("?")[0]
      : text.trim();

    const res = await conn.newsletterMetadata("invite", invite);
    const meta = res.thread_metadata;

    const name = meta.name?.text || "غير معروف";
    const desc = meta.description?.text || "لا يوجد وصف";
    const subs = meta.subscribers_count || "0";
    const created = meta.creation_time
      ? new Date(parseInt(meta.creation_time, 10) * 1000).toLocaleString("ar-EG")
      : "غير معروف";
    const status = res.state?.type || "غير معروف";
    const verify = meta.verification || "غير معروف";

    let msg = `📢 *معلومات القناة*\n\n`;
    msg += `👤 الاسم: ${name}\n`;
    msg += `👥 المشتركين: ${subs}\n`;
    msg += `📅 تاريخ الإنشاء: ${created}\n`;
    msg += `📡 الحالة: ${status}\n`;
    msg += `✔️ التوثيق: ${verify}\n\n`;
    msg += `📝 الوصف:\n${desc}\n`;
    msg += `الرابط والمعرّف لا يظهران في نص الرد.`;

    const img = meta.preview?.direct_path
      ? "https://mmg.whatsapp.net" + meta.preview.direct_path
      : null;

    await conn.sendMessage(
      m.chat,
      img ? { image: { url: img }, caption: msg } : { text: msg },
      { quoted: m },
    );
  } catch {
    m.reply([
      `╭─┈─┈─⟞ ❌ خطأ ⟝─┈─┈─╮`,
      `┃ حدث خطأ، تأكد من صحة رابط القناة أو الكود.`,
      `╰─┈─┈─⟞ ⚔️ ⟝─┈─┈─╯`,
    ].join("\n"));
  }
};

handler.usage = ["قناة"];
handler.category = "group";
handler.command = ["قناة"];
handler.desc = "يفتح القناة الرسمية بزر أخضر، أو يعرض معلومات قناة بلا رابط مكشوف";
export default handler;
