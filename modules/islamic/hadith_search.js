/**
 * 🔱 MUSASHI BOT — البحث في الأحاديث
 * يجلب نتائج بحث نصية من واجهة الدرر، دون حفظ استعلام المستخدم.
 */
const MIN_QUERY_LENGTH = 3;
const MAX_REPLY_LENGTH = 3500;

function stripHtml(value) {
  return String(value || "")
    .replace(/<br\s*\/?\s*>/giu, "\n")
    .replace(/<\/(?:p|div|li|tr|h[1-6])\s*>/giu, "\n")
    .replace(/<[^>]*>/gu, " ")
    .replace(/&nbsp;|&#160;/giu, " ")
    .replace(/&quot;|&#34;/giu, '"')
    .replace(/&#39;|&#x27;/giu, "'")
    .replace(/&lt;/giu, "<")
    .replace(/&gt;/giu, ">")
    .replace(/&amp;/giu, "&")
    .replace(/[ \t]+/gu, " ")
    .replace(/\n\s*\n\s*\n+/gu, "\n\n")
    .trim();
}

async function searchHadith(query) {
  const url = new URL("https://dorar.net/dorar_api.json");
  url.searchParams.set("skey", query);
  const response = await fetch(url, {
    headers: { "accept": "application/json", "user-agent": "MUSASHI WhatsApp Bot" },
    signal: AbortSignal.timeout(15000),
  });
  if (!response.ok) throw new Error(`Hadith search returned ${response.status}`);

  const data = await response.json();
  const raw = data?.ahadith?.result;
  const result = stripHtml(raw).split(/\n\s*المزيد\b/u)[0].trim();
  if (!result) return "";
  return Array.from(result).slice(0, MAX_REPLY_LENGTH).join("");
}

const handler = async (m, { text }) => {
  const query = String(text || m.text || m.args?.join(" ") || "").trim();
  if (query.length < MIN_QUERY_LENGTH) {
    return m.reply("اكتب كلمة أو عبارة من ثلاثة أحرف على الأقل للبحث في الأحاديث.");
  }

  try {
    await m.react?.("🔎");
    const result = await searchHadith(query);
    if (!result) return m.reply("لم أعثر على نتائج مطابقة. جرّب كلمة أخرى.");
    return m.reply(`📚 *نتائج البحث في الأحاديث*\n\n${result}`);
  } catch (error) {
    console.error("[MUSASHI][plugins/islamic/hadith_search.js] exception", error?.stack || error);
    await m.react?.("❌");
    return m.reply("تعذّر البحث في الأحاديث الآن. حاول لاحقاً.");
  }
};

handler.usage = ["بحث_حديث"];
handler.category = "islamic";
handler.command = ["بحث_حديث"];

export default handler;
