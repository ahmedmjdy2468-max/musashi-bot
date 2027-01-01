/**
 * بحث التطبيقات عبر المتجر الرسمي فقط.
 * لا كشط لصفحات التحميل، ولا روابط خام في الرد، ولا تنزيل أو تنفيذ لملفات APK.
 */
import { SPARK_DIVIDER, plainCreditLine } from "../../core/menuStyle.js";
import { ctaUrlButton, sendInteractiveCard, webCtaFallback } from "../../lib/interactive.js";

export function officialStoreSearchUrl(query) {
  const q = String(query || "").trim().slice(0, 80);
  return `https://play.google.com/store/search?q=${encodeURIComponent(q)}&c=apps`;
}

function storeBody(query) {
  return (
    `📱 *بحث رسمي عن:* ${query}\n\n` +
    `المتجر الرسمي فقط. البوت لا يكشط مواقع التحميل، ولا يعرض رابطاً خاماً، ولا ينزّل أو ينفّذ ملفات APK.\n` +
    `> *${plainCreditLine()}*`
  );
}

async function sendOfficialStore(m, conn, command, query) {
  const body = storeBody(query);
  const fallback = webCtaFallback(body, `.${command}`);
  const sent = await sendInteractiveCard(
    conn,
    m.chat,
    {
      title: "متجر رسمي",
      body,
      fallbackBody: fallback,
      buttons: [ctaUrlButton("متجر Google Play", officialStoreSearchUrl(query))],
    },
    m,
  );
  if (!sent) await m.reply(fallback);
}

const handler = async (m, { conn, command, text = "" }) => {
  const query = String(text || "").trim();

  if (!query) {
    return m.reply(
      `${SPARK_DIVIDER}\n` +
        ` | 📱 : بحث التطبيقات من المتجر الرسمي\n` +
        ` | ⌨️ : .تطبيق <اسم التطبيق>\n` +
        ` | ✏️ : مثال: .تطبيق whatsapp\n` +
        `${SPARK_DIVIDER}\n` +
        `> *${plainCreditLine()}*`
    );
  }

  await m.react?.("⏳");
  await sendOfficialStore(m, conn, command, query);
  await m.react?.("✅");
};

handler.command = ["تطبيق", "ترايد", "تطبيقات"];
handler.category = "downloads";
handler.usage = ["تطبيق <اسم التطبيق>"];
handler.desc = "يفتح بحث المتجر الرسمي للتطبيق بزر أخضر، بلا كشط وبلا رابط خام";

export default handler;
