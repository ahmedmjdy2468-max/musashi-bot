#!/usr/bin/env node
// ══════════════════════════════════════════════════════════════
// 🔱 MUSASHI BOT — منشئ حزم التوزيع (ZIP سليم ومتحقَّق منه)
// ══════════════════════════════════════════════════════════════
// الاستخدام:
//   node scripts/package-archive.js --out musashi-full-<hash>.zip --format=zip --mode=full
//   node scripts/package-archive.js --out musashi-direct-<hash>.zip --format=zip --mode=direct
//
// mode=full   → كل الملفات داخل مجلد جذر «musashi-bot/» + مدخلات المجلدات
//               (مناسب لفك الضغط كمشروع كامل).
// mode=direct → كل الملفات في جذر الأرشيف مباشرة بدون مجلد غلاف
//               (مناسب للفك المباشر في /home/container).
//
// الضمانات:
//  1. ZIP سليم بنيوياً (مكتوب عبر archiver → مجرى قياسي، يُفتح بأي أداة).
//  2. يقرأ الأرشيف بعد الكتابة ويتحقق من صلاحيته (تنزيع كامل).
//  3. يفشل بصوت عالٍ إن لم توجد ملفات إلزامية (BUILD_INFO, package.json,
//     index.js, assets/musashi/*) أو إذا كان عدد الملفات < 10.
//  4. لا يتضمن node_modules أو .git أو حزم ZIP سابقة أو مخلفات البيئة.
//  5. يتضمن state/ (بيانات التشغيل الحقيقية)،
//     باستثناء state/database.json (قاعدة البيانات الحية) لحماية بيانات النشر القائم
//     من المحو عند فك الضغط فوق نسخة قائمة — البوت ينشئها تلقائياً إن غابت.
//  6. لا يتضمن .env إطلاقاً — ملف البيئة الخاص بالمالك (مفاتيح المنافذ والتشفير)
//     يجب ألا يُطمس عند فك الضغط فوق نسخة قائمة؛ فقده كان يُفسد GAMES_PORT
//     وWEB_SECRET وSESSION_SECRET وDEV_PASSWORD_HASH في النشر الحي.
// ══════════════════════════════════════════════════════════════

import fs from "node:fs";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { createRequire } from "node:module";
const { ZipArchive } = createRequire(import.meta.url)("archiver");

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), "..");

// ── قراءة المعاملات ──
const args = process.argv.slice(2);
function argOf(name, fallback = "") {
  // يدعم الصيغتين: --name value و --name=value
  const eq = args.find((a) => a.startsWith(`--${name}=`));
  if (eq) return eq.slice(name.length + 3);
  const i = args.indexOf(`--${name}`);
  return i >= 0 && args[i + 1] && !args[i + 1].startsWith("--") ? args[i + 1] : fallback;
}
const OUT = argOf("out");
const FORMAT = argOf("format", "zip");
const MODE = argOf("mode", "full");

if (!OUT) {
  console.error("✗ يجب تمرير --out <path>");
  process.exit(1);
}
if (FORMAT !== "zip") {
  console.error(`✗ صيغة غير مدعومة: ${FORMAT} (المدعوم: zip)`);
  process.exit(1);
}
if (!["full", "direct"].includes(MODE)) {
  console.error(`✗ وضع غير مدعوم: ${MODE} (المُدعوم: full أو direct)`);
  process.exit(1);
}

// ── استبعادات الحزم ──
const SKIP_DIRS = new Set([
  "node_modules", ".git", ".vibe", ".cache", ".npm",
  ".tmp", "tmp", "logs", "session", "sessions", ".github_sessions",
]);
const SKIP_FILES = new Set([".gitignore", ".npmrc", ".dockerignore", ".env"]);
// ملفات حية لا تُغلَّف أبداً — فك الضغط فوق نشر قائم لن يمحو بيانات المستخدمين
const SKIP_REL = new Set(["state/database.json", "musashi-bot/state/database.json"]);
const SKIP_EXT = new Set([".zip", ".tar.gz", ".tgz", ".log"]);

function walk(dir, base = dir, acc = []) {
  let entries = [];
  try {
    entries = fs.readdirSync(dir, { withFileTypes: true });
  } catch {
    return acc;
  }
  entries.sort((a, b) => a.name.localeCompare(b.name));
  for (const ent of entries) {
    const abs = path.join(dir, ent.name);
    const rel = path.relative(base, abs).split(path.sep).join("/");
    if (ent.isDirectory()) {
      if (SKIP_DIRS.has(ent.name)) continue;
      walk(abs, base, acc);
    } else if (ent.isFile()) {
      if (SKIP_FILES.has(ent.name)) continue;
      if (SKIP_REL.has(rel)) continue;
      if (SKIP_EXT.has(path.extname(ent.name))) continue;
      if (rel.endsWith(".tar.gz")) continue;
      acc.push({ abs, rel });
    }
  }
  return acc;
}

const files = walk(ROOT);
if (files.length < 10) {
  console.error(`✗ عدد الملفات المجمَّعة صغير جداً (${files.length}) — إحصاء خاطئ؟`);
  process.exit(1);
}

// ── الكتابة عبر archiver (مجرى قياسي → ZIP سليم بنيوياً) ──
const PREFIX = MODE === "full" ? "musashi-bot/" : "";
const archive = new ZipArchive({ zlib: { level: 9 } });
const out = fs.createWriteStream(OUT);

const done = new Promise((resolve, reject) => {
  out.on("close", () => resolve(archive.pointer()));
  out.on("error", reject);
  archive.on("error", reject);
  archive.pipe(out);

  // مدخلات المجلدات في وضع full (تشبه git archive)
  if (MODE === "full") {
    const dirs = new Set();
    for (const f of files) {
      const parts = f.rel.split("/");
      for (let i = 1; i < parts.length; i++) dirs.add(parts.slice(0, i).join("/") + "/");
    }
    for (const d of [...dirs].sort()) archive.append("", { name: PREFIX + d });
  }

  for (const f of files) {
    archive.append(fs.createReadStream(f.abs), { name: PREFIX + f.rel });
  }
  void archive.finalize();
});

let bytes;
try {
  bytes = await done;
} catch (err) {
  console.error("✗ فشل كتابة الأرشيف:", err?.message || err);
  process.exit(1);
}

// ── التحقق: قراءة الأرشيف كاملاً وتأكيد سلامته ──
const { default: AdmZip } = await import("adm-zip");
let zip;
try {
  zip = new AdmZip(OUT); // يرمي إن كان الأرشيف تالفاً
  const entries = zip.getEntries().filter((e) => !e.isDirectory);
  if (entries.length < 10) throw new Error(`عدد ملفات الأرشيف ${entries.length} < 10`);
  const names = new Set(entries.map((e) => e.entryName));
  const required = ["BUILD_INFO", "package.json", "index.js"];
  for (const req of required) {
    if (MODE === "full") {
      if (!names.has(PREFIX + req)) throw new Error(`ملف إلزامي مفقود: ${req}`);
    } else if (!names.has(req)) {
      throw new Error(`ملف إلزامي مفقود: ${req}`);
    }
  }
  const hasMusashi = entries.some((e) => e.entryName.includes("assets/musashi/"));
  if (!hasMusashi) throw new Error("مجلد assets/musashi/ مفقود من الأرشيف");
} catch (err) {
  console.error("✗ فشل التحقق من الأرشيف:", err?.message || err);
  process.exit(1);
}

// ── تحقق ثانٍ عبر python zipfile (كشف BadZipFile إن وُجد) ──
try {
  execFileSync("python3", [
    "-c",
    `import sys, zipfile
z = zipfile.ZipFile(${JSON.stringify(OUT)})
bad = z.testzip()
if bad is not None:
    sys.exit("ملف تالف داخل الأرشيف: " + bad)
n = len([x for x in z.infolist() if not x.is_dir()])
print("python-zipfile-OK", n)`,
  ], { stdio: "inherit" });
} catch {
  console.error("✗ فشل تحقق python zipfile");
  process.exit(1);
}

const build = fs.readFileSync(path.join(ROOT, "BUILD_INFO"), "utf8").trim();
console.log(`✅ ${path.basename(OUT)} — ${bytes} بايت · mode=${MODE} · BUILD_INFO=${build}`);
