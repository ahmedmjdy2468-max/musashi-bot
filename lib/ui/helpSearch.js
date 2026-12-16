/**
 * 🔱 MUSASHI BOT · lib/ui/helpSearch.js
 * بحث أوامر مرتّب النتائج + «هل تقصد؟» — تنفيذ أصلي.
 * يعمل على أي قائمة أوامر بشكل {command:[...], desc, category, usage}.
 * التطبيع العربي يُحقن من المستدعي (core/normalizeArabic.js) أو يُستخدم
 * تطبيع داخلي خفيف عند غيابه، حتى تبقى الوحدة مستقلة وقابلة للاختبار.
 */
import { card, listCard, errorAr } from "./templates.js";

export function lightNormalize(text) {
  return String(text || "")
    .toLowerCase()
    .replace(/[ً-ٰٟ]/g, "") // تشكيل
    .replace(/[إأآ]/g, "ا")
    .replace(/ة/g, "ه")
    .replace(/ى/g, "ي")
    .replace(/[_\-\s]+/g, " ")
    .trim();
}

function levenshtein(a, b) {
  const m = a.length, n = b.length;
  if (!m) return n;
  if (!n) return m;
  let prev = Array.from({ length: n + 1 }, (_, j) => j);
  for (let i = 1; i <= m; i++) {
    const cur = [i];
    for (let j = 1; j <= n; j++) {
      cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    }
    prev = cur;
  }
  return prev[n];
}

/**
 * بحث مرتّب: تطابق اسم كامل > بداية اسم > احتواء اسم > احتواء وصف.
 * @returns {{primary:string, aliases:string[], desc:string, category:string, score:number}[]}
 */
export function searchCommands(commands = [], query = "", { normalize = lightNormalize, limit = 12 } = {}) {
  const q = normalize(String(query || "").replace(/^[./!#]+/, ""));
  if (!q) return [];
  const seen = new Set();
  const results = [];
  for (const cmd of commands || []) {
    const names = (Array.isArray(cmd?.command) ? cmd.command : [cmd?.command])
      .filter((x) => typeof x === "string" && x);
    if (!names.length) continue;
    const primary = names[0];
    if (seen.has(primary)) continue;
    const normNames = names.map((n) => normalize(n));
    const desc = String(cmd?.desc || cmd?.description || "");
    let score = 0;
    if (normNames.includes(q)) score = 100;
    else if (normNames.some((n) => n.startsWith(q))) score = 80;
    else if (normNames.some((n) => n.includes(q))) score = 60;
    else if (q.split(" ").every((w) => w && normalize(desc).includes(w))) score = 40;
    else if (normalize(desc).includes(q)) score = 30;
    if (!score) continue;
    seen.add(primary);
    results.push({ primary, aliases: names.slice(1), desc, category: String(cmd?.category || ""), score });
  }
  return results.sort((a, b) => b.score - a.score || a.primary.localeCompare(b.primary, "ar")).slice(0, limit);
}

/** أقرب اسم أمر لاستعلام خاطئ (مسافة تحرير ≤ ٢ أو نسبة تشابه عالية)، أو null. */
export function didYouMean(commands = [], query = "", { normalize = lightNormalize } = {}) {
  const q = normalize(String(query || "").replace(/^[./!#]+/, "")).replace(/ /g, "_");
  if (!q) return null;
  let best = null;
  for (const cmd of commands || []) {
    const names = (Array.isArray(cmd?.command) ? cmd.command : [cmd?.command])
      .filter((x) => typeof x === "string" && x);
    for (const name of names) {
      const cand = normalize(name).replace(/ /g, "_");
      const dist = levenshtein(q, cand);
      const threshold = Math.max(1, Math.floor(Math.max(q.length, cand.length) / 3));
      if (dist <= threshold && (!best || dist < best.dist)) best = { name, dist };
    }
  }
  return best?.name || null;
}

/** نص نتائج `.مساعدة <كلمة>` / `.بحث_امر <كلمة>` بصيغة موحّدة. */
export function renderSearchResults(results = [], query = "", { prefix = ".", footer = "" } = {}) {
  if (!results.length) {
    return errorAr("not_found", {
      detail: `لا توجد أوامر تطابق «${query}».`,
      hint: `جرّب كلمة أقصر، أو اكتب *${prefix}اوامر* لعرض الأقسام.`,
    });
  }
  return listCard({
    title: `نتائج البحث عن «${query}» (${results.length})`,
    icon: "🔎",
    footer,
    items: results.map((r) => ({
      title: `*${prefix}${r.primary}*${r.category ? ` · ${r.category}` : ""}`,
      desc: r.desc || (r.aliases.length ? `بدائل: ${r.aliases.slice(0, 4).join("، ")}` : ""),
    })),
  });
}

/** بطاقة شرح أمر واحد (لدمجها في modules/system/help.js بدل البناء اليدوي). */
export function renderCommandHelp(cmd, { prefix = ".", categoryLabel = "", footer = "" } = {}) {
  const names = (Array.isArray(cmd?.command) ? cmd.command : [cmd?.command]).filter(Boolean);
  const primary = names[0] || "";
  const usage = (Array.isArray(cmd?.usage) && cmd.usage.length ? cmd.usage : [primary])
    .map((u) => `${prefix}${u}`).join(" أو ");
  const perms = [];
  if (cmd?.owner) perms.push("👑 المالك");
  if (cmd?.admin) perms.push("🛡️ المشرفون");
  if (cmd?.group) perms.push("👥 المجموعات فقط");
  if (!perms.length) perms.push("🌐 متاح للجميع");
  return card({
    title: "شرح الأمر",
    icon: "📖",
    footer,
    lines: [
      `🔹 *${prefix}${primary}*`,
      cmd?.desc ? `_${cmd.desc}_` : null,
      categoryLabel ? `📂 القسم: ${categoryLabel}` : null,
      names.length > 1 ? `🔄 بدائل: ${names.slice(1, 9).map((a) => `\`${prefix}${a}\``).join(" ، ")}` : null,
      `🔐 الصلاحية: ${perms.join(" • ")}`,
      `💡 الاستخدام: \`${usage}\``,
    ],
  });
}
