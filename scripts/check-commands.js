/**
 * 🔱 MUSASHI BOT · scripts/check-commands.js
 * يفحص جميع وحدات مجلد modules/ ويتأكد من عدم وجود تعارض أو تكرار في أسماء الأوامر.
 *
 * قواعد التدقيق:
 * - أسماء handler.command عربية فقط (الاختصارات اللاتينية مكانها handler.aliases).
 * - التعارض يُحسب بعد التطبيع العربي (أ/إ/آ→ا، ة→ه، ى→ي) لأن السجل يبحث
 *   بالمفتاح المطبّع ويستبدل المعالج السابق صامتاً عند التكرار.
 * - التعارض بين ملفين مختلفين خطأ قاتل (exit 1) لا تحذير فقط.
 * - تُحلّ الأوامر الديناميكية نصياً: const X = [...] / {...} / Object.keys(Y)
 *   وانتشارات ...Object.keys(Y) و...CONST داخل مصفوفة command،
 *   حتى لا تمر أوامر مولّدة (رياكشنز/شعارات/مؤثرات) بلا فحص.
 * - handler.aliases تُفحص للتعارض مع أوامر ملفات أخرى (لا لعربيتها).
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

function normalizeArabic(input) {
  return String(input || "")
    .replace(/[\u200E\u200F\u202A-\u202E\u2066-\u2069\u200B-\u200D\uFEFF\u061C]/g, "")
    .replace(/[\u064B-\u065F\u0670\u06D6-\u06ED\u0640]/g, "")
    .replace(/[أإآٱ]/g, "ا")
    .replace(/ى/g, "ي")
    .replace(/ة/g, "ه")
    .toLowerCase()
    .trim()
    .replace(/[-\s]+/g, "_")
    .replace(/_+/g, "_")
    .replace(/^_|_$/g, "");
}

function bracket(src, start) {
  let depth = 0;
  let quote = null;
  for (let i = start; i < src.length; i++) {
    const c = src[i];
    if (quote) {
      if (c === "\\") i++;
      else if (c === quote) quote = null;
    } else if (c === '"' || c === "'" || c === "`") quote = c;
    else if (c === "[") depth++;
    else if (c === "]") {
      depth--;
      if (depth === 0) return src.slice(start, i + 1);
    }
  }
  return src.slice(start);
}

function strings(txt) {
  const out = [];
  for (const m of txt.matchAll(/(["'])((?:\\.|(?!\1).)*?)\1|`([^`$]*)`/g)) {
    out.push(m[2] !== undefined ? m[2] : m[3]);
  }
  return out;
}

function objectKeys(src, name) {
  const m = src.match(new RegExp(`(?:const|let|var)\\s+${name}\\s*=\\s*\\{`));
  if (!m) return null;
  let i = m.index + m[0].length - 1;
  let depth = 0;
  let quote = null;
  const start = i;
  for (; i < src.length; i++) {
    const c = src[i];
    if (quote) {
      if (c === "\\") i++;
      else if (c === quote) quote = null;
    } else if (c === '"' || c === "'" || c === "`") quote = c;
    else if (c === "{") depth++;
    else if (c === "}") {
      depth--;
      if (depth === 0) break;
    }
  }
  const body = src.slice(start, i + 1);
  const keys = [];
  for (const line of body.split("\n").slice(1)) {
    const km = line.match(/^\s{2}(?:(["'])(.+?)\1|([^\s:{]+))\s*:/);
    if (km) keys.push(km[2] || km[3]);
  }
  return keys.length ? keys : null;
}

function constNames(src, name, depth = 0) {
  if (depth > 3) return null;
  const keysOf = src.match(new RegExp(`(?:const|let|var)\\s+${name}\\s*=\\s*Object\\.keys\\((\\w+)\\)`));
  if (keysOf) return constNames(src, keysOf[1], depth + 1);
  const flat = src.match(new RegExp(`(?:const|let|var)\\s+${name}\\s*=\\s*\\[([^\\]]*)\\]\\.flatMap`));
  if (flat) {
    const out = [];
    for (const sp of flat[1].matchAll(/\.\.\.([A-Za-z_$][\w$]*)/g)) {
      const list = src.match(new RegExp(`(?:const|let|var)\\s+${sp[1]}\\s*=\\s*\\[`));
      if (!list) continue;
      const txt = bracket(src, list.index + list[0].length - 1);
      for (const m of txt.matchAll(/(?:cmd|alias):\s*"([^"]+)"/g)) out.push(m[1]);
    }
    return out.length ? out : null;
  }
  const arr = src.match(new RegExp(`(?:const|let|var)\\s+${name}\\s*=\\s*\\[`));
  if (arr) {
    const txt = bracket(src, arr.index + arr[0].length - 1);
    // مصفوفة أزواج/كائنات ليست قائمة أوامر — لا نخمّن
    if (/^\[\s*\[/.test(txt) || /^\[\s*\{/.test(txt)) return null;
    const found = strings(txt.replace(/\.\.\.[^\],]+/g, ""));
    return found.length ? found : null;
  }
  return objectKeys(src, name);
}

function assignedNames(src, prop) {
  const names = [];
  const unresolved = [];
  for (const m of src.matchAll(new RegExp(`\\.${prop}\\s*=(?!=)\\s*`, "g"))) {
    const rest = src.slice(m.index + m[0].length, m.index + m[0].length + 160);
    if (rest.startsWith("[")) {
      const txt = bracket(src, m.index + m[0].length);
      names.push(...strings(txt.replace(/\.\.\.[^\],]+/g, "")));
      for (const sp of txt.matchAll(/\.\.\.Object\.keys\((\w+)\)/g)) {
        const v = constNames(src, sp[1]);
        if (v) names.push(...(/filter/.test(txt) ? v.filter((c) => !/[A-Za-z]/.test(c)) : v));
        else unresolved.push(sp[1]);
      }
      for (const sp of txt.matchAll(/\.\.\.([A-Za-z_$][\w$]*)/g)) {
        if (sp[1] === "Object") continue;
        let v = constNames(src, sp[1]);
        if (v) {
          // انتشار مفلتر في المصدر: ...X.filter((c) => !/[A-Za-z]/.test(c) && !SET.has(c))
          if (txt.includes("filter") && txt.includes("[A-Za-z]")) v = v.filter((c) => !/[A-Za-z]/.test(c));
          for (const setRef of txt.matchAll(/!([A-Za-z_$][\w$]*)\.has\(/g)) {
            const setDef = src.match(new RegExp(`(?:const|let|var)\\s+${setRef[1]}\\s*=\\s*new Set\\(\\[`));
            if (setDef) {
              const excluded = new Set(strings(bracket(src, setDef.index + setDef[0].length - 1)));
              v = v.filter((c) => !excluded.has(c));
            }
          }
          names.push(...v);
        } else unresolved.push(sp[1]);
      }
    } else {
      const mm = rest.match(/^Object\.keys\((\w+)\)/) || rest.match(/^([A-Za-z_$][\w$]*)/);
      if (mm) {
        const v = constNames(src, mm[1]);
        if (v) names.push(...v);
        else unresolved.push(mm[1]);
      }
    }
  }
  return { names, unresolved };
}

const files = walk(MODULES_DIR);
const seen = new Map(); // normalized -> { cmd, file }
const duplicates = [];
const nonArabic = [];
const unresolvedAll = [];

for (const file of files) {
  const rel = path.relative(process.cwd(), file).replaceAll("\\", "/");
  if (rel.startsWith("modules/auto/")) continue;
  const src = fs.readFileSync(file, "utf8");
  const { names: commands, unresolved } = assignedNames(src, "command");
  const { names: aliases } = assignedNames(src, "aliases");
  for (const u of unresolved) unresolvedAll.push({ name: u, file: rel });

  for (const raw of commands) {
    const cmd = String(raw).trim();
    if (!cmd) continue;
    if (/[a-z]/i.test(cmd)) nonArabic.push({ cmd, file: rel });
    const key = normalizeArabic(cmd);
    if (seen.has(key) && seen.get(key).file !== rel) {
      duplicates.push({ cmd, first: seen.get(key).file, second: rel });
    } else if (!seen.has(key)) {
      seen.set(key, { cmd, file: rel });
    }
  }
  for (const raw of aliases) {
    const cmd = String(raw).trim();
    if (!cmd) continue;
    const key = normalizeArabic(cmd);
    if (seen.has(key) && seen.get(key).file !== rel) {
      duplicates.push({ cmd: `${cmd} (alias)`, first: seen.get(key).file, second: rel });
    }
  }
}

console.log(`📦 تم فحص ${files.length} وحدة · ${seen.size} اسم أمر مسجّل (بعد التطبيع)`);
let failed = false;
if (nonArabic.length) {
  failed = true;
  console.error(`❌ وُجد ${nonArabic.length} أمر غير عربي في handler.command (انقله إلى handler.aliases):`);
  for (const x of nonArabic) console.error(`  • .${x.cmd} → ${x.file}`);
}
if (duplicates.length) {
  failed = true;
  console.error(`❌ وُجد ${duplicates.length} تعارض في أسماء الأوامر (السجل يستبدل السابق صامتاً):`);
  for (const d of duplicates) console.error(`  • .${d.cmd} → ${d.first}  ↔  ${d.second}`);
}
if (unresolvedAll.length) {
  console.warn(`⚠️ أوامر ديناميكية لم تُحلّ نصياً (${unresolvedAll.length}) — راجعها يدوياً:`);
  for (const x of unresolvedAll) console.warn(`  • ${x.name} → ${x.file}`);
}
if (failed) process.exitCode = 1;
else console.log("✅ جميع الأوامر عربية 100% ولا توجد أوامر مكررة أو متعارضة!");
