import { SPARK_DIVIDER, plainCreditLine } from "../../core/menuStyle.js";
import { publicArabicFailure } from "../../core/publicCopy.js";

const BROWSER_UA =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36";
const APK_HOST = "apkcombo.com";

/**
 * التحقق من المصدر: نقبل فقط روابط https لنطاق APKCombo نفسه.
 * أي رابط آخر (http، نطاقات مشابهة، روابط مختصرة، ملفات مباشرة) يُرفض.
 */
export function isTrustedApkUrl(url) {
  try {
    const u = new URL(String(url));
    if (u.protocol !== "https:") return false;
    const host = u.hostname.toLowerCase();
    if (host !== APK_HOST && !host.endsWith(`.${APK_HOST}`)) return false;
    if (!u.pathname || !/^[a-zA-Z0-9\-._\/]+$/.test(u.pathname)) return false;
    if (/\.(apk|xapk|apkm|exe|zip|rar)$/i.test(u.pathname)) return false;
    return true;
  } catch {
    return false;
  }
}

/**
 * يستخرج الإصدار والمطور والحجم من صفحة التطبيق عندما تتوفر — بدون أي بيانات وهمية.
 */
export function parseApkDetails(html) {
  const text = String(html || "");
  const details = {};
  const clean = (v) => String(v || "").replace(/\s+/g, " ").trim();

  const version =
    text.match(/[Vv]ersion[^0-9]{0,40}([0-9][0-9A-Za-z.\-_]{0,20})/) ||
    text.match(/"version"\s*:\s*"([^"]{1,25})"/);
  if (version) details.version = clean(version[1]);

  const developer =
    text.match(/developer[^>]*>\s*([^<]{2,60})</i) ||
    text.match(/"author"\s*:\s*"([^"]{2,60})"/) ||
    text.match(/class="developer"[^>]*>\s*<[^>]*>([^<]{2,60})</);
  if (developer) details.developer = clean(developer[1]);

  const size = text.match(/([0-9]+(?:\.[0-9]+)?)\s?(KB|MB|GB)\b/i);
  if (size) details.size = `${size[1]}${size[2].toUpperCase()}`;

  return details;
}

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
    const pageUrl = `${url}/download`;
    if (!isTrustedApkUrl(pageUrl)) continue;
    seen.add(pkg);
    results.push({
      name: slug.replace(/-/g, " ").replace(/\b\w/g, (c) => c.toUpperCase()),
      pkg,
      pageUrl,
    });
    if (results.length >= limit) break;
  }
  return results;
}

export async function fetchApkDetails(pageUrl) {
  if (!isTrustedApkUrl(pageUrl)) return {};
  try {
    const res = await fetch(pageUrl, {
      headers: { "User-Agent": BROWSER_UA },
      signal: AbortSignal.timeout(15000),
    });
    if (!res.ok) return {};
    return parseApkDetails(await res.text());
  } catch {
    return {};
  }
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
      return m.reply(`❌ لم أجد تطبيقاً بهذا الاسم: *${query}* — جرّب اسماً بالإنجليزية.\n> *${plainCreditLine()}*`);
    }

    const detailsList = await Promise.all(results.map((r) => fetchApkDetails(r.pageUrl)));

    const rows = results.map((r, i) => {
      const d = detailsList[i] || {};
      const infoParts = [];
      if (d.version) infoParts.push(`الإصدار ${d.version}`);
      if (d.developer) infoParts.push(`المطور ${d.developer}`);
      if (d.size) infoParts.push(`الحجم ${d.size}`);
      const lines = [`  | ${i + 1} | 📱 : ${r.name}`, `  |   | 📦 : ${r.pkg}`];
      if (infoParts.length) lines.push(`  |   | ℹ️ : ${infoParts.join(" · ")}`);
      lines.push(`  |   | 🔗 : صفحة التحميل: ${r.pageUrl}`);
      return lines.join("\n");
    });

    await m.react?.("✅");
    return m.reply(
      [
        `✅ نتائج البحث عن *${query}* :`,
        SPARK_DIVIDER,
        ...rows,
        SPARK_DIVIDER,
        `ℹ️ الرابط يفتح *صفحة التحميل* في APKCombo وليس ملف APK مباشراً — حمّل الإصدار الرسمي فقط.`,
        `🛡️ البوت لا ينزّل ولا ينفّذ ملفات APK داخل النظام.`,
        `> *${plainCreditLine()}*`,
      ].join("\n")
    );
  } catch (err) {
    await m.react?.("❌");
    return m.reply(`❌ تعذّر البحث عن التطبيق: ${publicArabicFailure(err, "حاول لاحقاً")}\n> *${plainCreditLine()}*`);
  }
};

handler.command = ["تطبيق", "ترايد", "تطبيقات"];
handler.category = "downloads";
handler.usage = ["تطبيق <اسم التطبيق>"];
handler.desc = "بحث عن تطبيقات أندرويد مع صفحات التحميل من APKCombo والإصدار والمطور والحجم عند توفرها";

export default handler;
