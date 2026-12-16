#!/usr/bin/env node
/**
 * rename-cookies-to-mon.mjs — استبدال شامل وموثّق: كوكيز 🍪 ← مون 🪙
 *
 * الاستخدام (من جذر مستودع musashi-bot):
 *   node scripts/rename-cookies-to-mon.mjs            # dry-run: تقرير فقط
 *   node scripts/rename-cookies-to-mon.mjs --apply    # تنفيذ الاستبدال
 *   node scripts/rename-cookies-to-mon.mjs --check    # فحص: يخرج 1 إن بقيت بقايا
 *   node scripts/rename-cookies-to-mon.mjs --root <dir> --apply
 *
 * ماذا يستبدل (في modules/ lib/ core/ config.js index.js — .js و .html):
 *   نصوص ظاهرة : الكوكيز→المون · كوكيزك→مونك · كوكيز→مون · 🍪→🪙
 *   أوامر       : تحويل_كوكيز→تحويل_مون (القديم يبقى مرادفاً في arabicAliases)
 *   مفاتيح/معرّفات: .cookies→.mon · cookies:→mon: · {cookies}→{mon}
 *                   remainingCookies→remainingMon · cookiesAdded→monAdded
 *                   dailyBonusCookies→dailyBonusMon · earnCookies→earnMon ... إلخ
 * لأن الاستبدال متسق في الخادم وصفحات الويب معاً، تبقى حقول JSON
 * بين lib/gamesWeb.js و lib/webgames/*.html متطابقة بعد التحويل.
 *
 * استثناءات مقصودة (لا تُلمس):
 *   core/webDashboard.js   — cookies هنا كوكيز HTTP حقيقية (parseCookies)
 *   lib/economy/currency.js— تعريف العملة والهجرة يذكر المفتاح القديم عمداً
 *   core/arabicAliases.js  — مفاتيح المرادفات القديمة (تحويل_كوكيز/كوكيز)
 *   ملفات .md و .env و state/ وبيانات database.json (الهجرة لها سكربت آخر)
 *
 * تحذير دمج: طبّقه مرة واحدة على الفرع النهائي بعد دمج أعمال الوكلاء
 * الآخرين، لا على كل فرع على حدة — حتى لا تتضارب 87 ملفاً.
 */
import fs from "node:fs";
import path from "node:path";

const args = process.argv.slice(2);
const apply = args.includes("--apply");
const check = args.includes("--check");
const rootIdx = args.indexOf("--root");
const ROOT = path.resolve(rootIdx >= 0 ? args[rootIdx + 1] : process.cwd());

const SCAN_DIRS = ["modules", "lib", "core"];
const SCAN_FILES = ["config.js", "index.js"];
const EXCLUDE = new Set([
  "core/webDashboard.js",
  "lib/economy/currency.js",
  "core/arabicAliases.js",
]);

// ترتيب مهم: الأطول أولاً حتى لا يلتهم الاستبدال العام الأخصّ.
const REPLACEMENTS = [
  ["تحويل_كوكيز", "تحويل_مون"],
  ["الكوكيز", "المون"],
  ["كوكيزك", "مونك"],
  ["كوكيز", "مون"],
  ["🍪", "🪙"],
  ["DAILY_BONUS_COOKIES_CAP", "DAILY_BONUS_MON_CAP"],
  ["dailyBonusCookies", "dailyBonusMon"],
  ["remainingCookies", "remainingMon"],
  ["cookiesAdded", "monAdded"],
  ["cookiesCapped", "monCapped"],
  ["bypassCookieCap", "bypassMonCap"],
  ["earnCookies", "earnMon"],
  ["spendCookies", "spendMon"],
  ["transferCookies", "transferMon"],
  ["distributeCookies", "distributeMon"],
  ["getCookies", "getMon"],
  ["refundCookies", "refundMon"],
  ["gainedCookies", "gainedMon"],
  ["bonusCookies", "bonusMon"],
  ["baseCookies", "baseMon"],
  ["grantCookies", "grantMon"],
  ["rewardCookies", "rewardMon"],
  ["totalCookies", "totalMon"],
  ["boostedCookies", "boostedMon"],
  ["maxCookies", "maxMon"],
];

const REGEX_REPLACEMENTS = [
  // .cookies / ?.cookies — مفتاح الرصيد في الكائنات وJSON الويب
  [/(\?\.)cookies\b/g, "$1mon"],
  [/\.cookies\b/g, ".mon"],
  // cookies: كقيمة/مفتاح كائن ومعامل grantReward({ cookies: N })
  [/\bcookies\s*:/g, "mon:"],
  // { cookies } اختصار كائن / تفكيك
  [/\{\s*cookies\s*\}/g, "{ mon }"],
  // "cookies" كنص مفتاح صريح
  [/(["'])cookies\1/g, "$1mon$1"],
];

export function transformText(text) {
  let out = String(text);
  let count = 0;
  for (const [from, to] of REPLACEMENTS) {
    const parts = out.split(from);
    if (parts.length > 1) count += parts.length - 1;
    out = parts.join(to);
  }
  for (const [re, to] of REGEX_REPLACEMENTS) {
    out = out.replace(re, (...m) => { count += 1; return to.replace("$1", m[1] || ""); });
  }
  return { text: out, count };
}

function walk(dir, acc = []) {
  if (!fs.existsSync(dir)) return acc;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) walk(full, acc);
    else if (/\.(js|html)$/.test(entry.name)) acc.push(full);
  }
  return acc;
}

function main() {
  const files = [
    ...SCAN_DIRS.flatMap((d) => walk(path.join(ROOT, d))),
    ...SCAN_FILES.map((f) => path.join(ROOT, f)).filter((f) => fs.existsSync(f)),
  ].filter((f) => !EXCLUDE.has(path.relative(ROOT, f).split(path.sep).join("/")));

  let totalFiles = 0;
  let totalReplacements = 0;
  const leftovers = [];

  for (const file of files) {
    const rel = path.relative(ROOT, file).split(path.sep).join("/");
    const before = fs.readFileSync(file, "utf8");
    const { text: after, count } = transformText(before);
    if (count > 0) {
      totalFiles += 1;
      totalReplacements += count;
      console.log(`${apply ? "✏️ " : "· "}${rel}: ${count} استبدال`);
      if (apply) fs.writeFileSync(file, after);
    }
    if (check && /كوكيز|🍪|\.cookies\b/.test(before)) leftovers.push(rel);
  }

  console.log(`\nالمجموع: ${totalReplacements} استبدال في ${totalFiles} ملف (${apply ? "طُبّق" : "dry-run — لم يُكتب شيء"})`);
  if (check) {
    if (leftovers.length) {
      console.log(`❌ بقايا كوكيز في ${leftovers.length} ملف:\n${leftovers.map((f) => `  - ${f}`).join("\n")}`);
      process.exit(1);
    }
    console.log("✅ لا بقايا كوكيز خارج الاستثناءات الموثقة.");
  }
}

if (import.meta.url === `file://${process.argv[1]}`) main();
