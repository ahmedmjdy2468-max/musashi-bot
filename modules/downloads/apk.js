import { SPARK_DIVIDER, plainCreditLine } from "../../core/menuStyle.js";

const BROWSER_UA =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36";

async function searchApk(query, limit = 5) {
  const res = await fetch(`https://apkcombo.com/search/?q=${encodeURIComponent(query)}`, {
    headers: { "User-Agent": BROWSER_UA },
    signal: AbortSignal.timeout(20000),
  });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const html = await res.text();

  const seen = new Set();
  const results = [];
  for (const match of html.matchAll(/href="(https:\/\/apkcombo\.com\/([a-z0-9-]+)\/([a-z0-9._]+))\/?"/g)) {
    const [, url, slug, pkg] = match;
    if (/feed|comments|wp-content|category|tag|search|developer|group/.test(url)) continue;
    if (seen.has(pkg)) continue;
    seen.add(pkg);
    results.push({
      name: slug.replace(/-/g, " ").replace(/\b\w/g, (c) => c.toUpperCase()),
      pkg,
      pageUrl: `${url}/download`,
    });
    if (results.length >= limit) break;
  }
  return results;
}

const handler = async (m, { command, text = "" }) => {
  const query = String(text || "").trim();

  if (!query) {
    return m.reply(
      `${SPARK_DIVIDER}\n` +
        ` | 📱 : بحث وتحميل التطبيقات\n` +
        ` | ⌨️ : .تطبيق <اسم التطبيق>\n` +
        ` | ✏️ : مثال: .تطبيق whatsapp\n` +
        `${SPARK_DIVIDER}\n` +
        `> *${plainCreditLine()}*`
    );
  }

  try {
    await m.react?.("⏳");
    const results = await searchApk(query);

    if (!results.length) {
      await m.react?.("❌");
      return m.reply(`❌ لم أجد تطبيقاً بهذا الاسم: *${query}* — جرّب اسماً بالإنجليزية.`);
    }

    const rows = results.map(
      (r, i) => `  | ${i + 1} | 📱 : ${r.name}\n  |   | 📦 : ${r.pkg}\n  |   | 🔗 : ${r.pageUrl}`
    );

    await m.react?.("✅");
    return m.reply(
      [
        `✅ نتائج البحث عن *${query}* :`,
        SPARK_DIVIDER,
        ...rows,
        SPARK_DIVIDER,
        `> *${plainCreditLine()}*`,
      ].join("\n")
    );
  } catch (err) {
    await m.react?.("❌");
    return m.reply(`❌ تعذّر البحث عن التطبيق: ${err?.message || "حاول لاحقاً"}\n> *${plainCreditLine()}*`);
  }
};

handler.command = ["تطبيق", "ترايد", "تطبيقات"];
handler.category = "downloads";
handler.usage = ["تطبيق <اسم التطبيق>"];
handler.desc = "بحث عن تطبيقات أندرويد (APK) مع روابط التحميل من APKCombo";

export default handler;
