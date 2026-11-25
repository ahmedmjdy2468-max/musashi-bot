/**
 * 🔱 MUSASHI BOT · scripts/check-commands.js
 * يفحص جميع وحدات مجلد modules/ ويتأكد من عدم وجود تعارض أو تكرار في أسماء الأوامر.
 */
import fs from "node:fs";
import path from "node:path";

const MODULES_DIR = path.resolve(process.cwd(), "modules");

function walk(dir, out = []) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) walk(full, out);
    else if (entry.isFile() && entry.name.endsWith(".js")) out.push(full);
  }
  return out;
}

const files = walk(MODULES_DIR);
const seen = new Map();
const duplicates = [];
const nonArabic = [];

for (const file of files) {
  const rel = path.relative(process.cwd(), file).replaceAll("\\", "/");
  if (rel.startsWith("modules/auto/")) continue;
  const src = fs.readFileSync(file, "utf8");
  const matches = [...src.matchAll(/\.command\s*=\s*\[([^\]]*)\]/g)];
  for (const m of matches) {
    for (const q of m[1].matchAll(/['"`]([^'"`]+)['"`]/g)) {
      const cmd = q[1].trim().toLowerCase();
      if (!cmd) continue;
      if (/[a-z]/i.test(cmd)) {
        nonArabic.push({ cmd, file: rel });
      }
      if (seen.has(cmd) && seen.get(cmd) !== rel) {
        duplicates.push({ cmd, first: seen.get(cmd), second: rel });
      } else {
        seen.set(cmd, rel);
      }
    }
  }
}

console.log(`📦 تم فحص ${files.length} وحدة · ${seen.size} اسم أمر عربي مسجّل`);
if (nonArabic.length) {
  console.error(`❌ وُجد ${nonArabic.length} أمر غير عربي:`);
  for (const x of nonArabic) console.error(`  • .${x.cmd} → ${x.file}`);
  process.exitCode = 1;
}
if (duplicates.length) {
  console.warn(`⚠️ وُجد ${duplicates.length} تعارض في أسماء الأوامر:`);
  for (const d of duplicates) {
    console.warn(`  • .${d.cmd} → ${d.first}  ↔  ${d.second}`);
  }
} else if (!nonArabic.length) {
  console.log("✅ جميع الأوامر عربية 100% ولا توجد أوامر مكررة أو متعارضة!");
}
