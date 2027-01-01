#!/usr/bin/env node
/**
 * 🔄 MUSASHI BOT · scripts/safe-update.js
 * تحديث آمن للبوت على الاستضافة (Pterodactyl أو أي خادم) دون فقدان أي بيانات:
 *
 *   node scripts/safe-update.js                ← يحدّث من مجلد musashi-bot/ (بعد فك ضغط الحزمة)
 *   node scripts/safe-update.js musashi-bot    ← مصدر مخصص
 *
 * ما يفعله:
 *   1) نسخة احتياطية تلقائية قبل أي شيء → backups/pre-update-<وقت>/ (قاعدة البيانات + جلسات واتساب)
 *   2) استبدال الكود القديم بالكامل (core, lib, commands, modules, system, scripts, test, ...)
 *   3) حماية مطلقة: state/ و session/ و sub/ و data/ و .env و node_modules/ و backups/ و tmp/
 *      و anime-site/data و manga-site/backend/data و manga-site/backend/uploads لا تُمس أبداً
 *
 * بعد التشغيل: نفّذ npm install --omit=dev ثم أعد تشغيل البوت.
 */
import fs from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";

/** مجلدات وملفات بيانات المستخدم — محمية مطلقة لا تُحدَّث ولا تُحذف أبداً. */
export const PROTECTED = new Set([
  "state",
  "session",
  "sub",
  "data",
  "node_modules",
  "backups",
  "tmp",
  "temp",
  "logs",
  ".env",
  ".git",
]);

/** بيانات تشغيل داخل مجلدات الكود — تُحفظ عند استبدال تلك المجلدات. */
export const NESTED_PROTECTED = [
  "anime-site/data",
  "manga-site/backend/data",
  "manga-site/backend/uploads",
];

/** مجلدات جلسات واتساب البديلة (Baileys). */
export const SESSION_DIRS = new Set(["session", "sub", "auth_info_baileys"]);

function isProtectedEntry(name) {
  return PROTECTED.has(name) || /^\.env(\.|$)/.test(name) || /^musashi-full-.*\.zip$/.test(name);
}

function copyDir(src, dest) {
  fs.mkdirSync(dest, { recursive: true });
  for (const entry of fs.readdirSync(src, { withFileTypes: true })) {
    const s = path.join(src, entry.name);
    const d = path.join(dest, entry.name);
    if (entry.isDirectory()) copyDir(s, d);
    else fs.copyFileSync(s, d);
  }
}

function snapshotNested(root) {
  const saved = [];
  for (const rel of NESTED_PROTECTED) {
    const live = path.join(root, rel);
    if (!fs.existsSync(live)) continue;
    const hold = fs.mkdtempSync(path.join(root, "tmp", "safe-update-hold-"));
    const dest = path.join(hold, "payload");
    if (fs.statSync(live).isDirectory()) copyDir(live, dest);
    else {
      fs.mkdirSync(path.dirname(dest), { recursive: true });
      fs.copyFileSync(live, dest);
    }
    saved.push({ rel, hold, dest, directory: fs.statSync(live).isDirectory() });
  }
  return saved;
}

function restoreNested(root, saved) {
  for (const item of saved) {
    const live = path.join(root, item.rel);
    fs.rmSync(live, { recursive: true, force: true });
    fs.mkdirSync(path.dirname(live), { recursive: true });
    if (item.directory) copyDir(item.dest, live);
    else fs.copyFileSync(item.dest, live);
    fs.rmSync(item.hold, { recursive: true, force: true });
  }
}

function backupNested(root, backupDir, log) {
  for (const rel of NESTED_PROTECTED) {
    const live = path.join(root, rel);
    if (!fs.existsSync(live)) continue;
    const dest = path.join(backupDir, rel);
    if (fs.statSync(live).isDirectory()) copyDir(live, dest);
    else {
      fs.mkdirSync(path.dirname(dest), { recursive: true });
      fs.copyFileSync(live, dest);
    }
    log(`💾 حُفظت نسخة احتياطية من ${rel}.`);
  }
}

/**
 * تنفيذ التحديث الآمن. يعيد تقريراً: { ok, updated, protected, backupPath, error }.
 * @param {{ source?: string, root?: string, log?: (msg: string) => void }} opts
 */
export function runSafeUpdate({ source = "musashi-bot", root = process.cwd(), log = () => {} } = {}) {
  const report = { ok: false, updated: [], protected: [], backupPath: null, error: null };
  const src = path.resolve(root, source);
  try {
    if (!fs.existsSync(path.join(src, "package.json")) || !fs.existsSync(path.join(src, "core"))) {
      report.error = `❌ المجلد «${source}» ليس حزمة MUSASHI صحيحة — فك ضغط الحزمة أولاً ثم أعد المحاولة.`;
      return report;
    }

    // 1) نسخة احتياطية تلقائية قبل أي تعديل
    const stamp = new Date().toISOString().replace(/[:.]/g, "-").slice(0, 19);
    const backupDir = path.join(root, "backups", `pre-update-${stamp}`);
    fs.mkdirSync(backupDir, { recursive: true });
    const dbPath = path.join(root, "state", "database.json");
    if (fs.existsSync(dbPath)) {
      fs.copyFileSync(dbPath, path.join(backupDir, "database.json"));
      log("💾 حُفظت نسخة احتياطية من قاعدة البيانات (state/database.json).");
    }
    for (const dir of SESSION_DIRS) {
      const s = path.join(root, dir);
      if (fs.existsSync(s) && fs.statSync(s).isDirectory()) {
        copyDir(s, path.join(backupDir, dir));
        log(`💾 حُفظت نسخة احتياطية من جلسة واتساب (${dir}/).`);
      }
    }
    for (const f of [".env"]) {
      const s = path.join(root, f);
      if (fs.existsSync(s)) fs.copyFileSync(s, path.join(backupDir, f));
    }
    backupNested(root, backupDir, log);
    report.backupPath = path.relative(root, backupDir);

    // 2) استبدال الكود + حماية البيانات
    fs.mkdirSync(path.join(root, "tmp"), { recursive: true });
    const nestedHold = snapshotNested(root);
    const skipInSource = [];
    try {
      for (const entry of fs.readdirSync(src, { withFileTypes: true })) {
        const name = entry.name;
        if (isProtectedEntry(name)) {
          skipInSource.push(name);
          continue;
        }
        const dest = path.join(root, name);
        if (fs.existsSync(dest)) fs.rmSync(dest, { recursive: true, force: true });
        if (entry.isDirectory()) copyDir(path.join(src, name), dest);
        else fs.copyFileSync(path.join(src, name), dest);
        report.updated.push(name);
      }
    } finally {
      restoreNested(root, nestedHold);
    }
    report.protected = skipInSource;
    report.ok = true;
    log(`✅ تحديث مكتمل: ${report.updated.length} عنصراً جديداً.`);
    if (skipInSource.length) log(`🛡️ محميّات لم تُمس: ${skipInSource.join("، ")}.`);
    log(`📦 النسخة الاحتياطية: ${report.backupPath}`);
    log("▶️ الخطوة الأخيرة: npm install --omit=dev ثم أعد تشغيل البوت.");
    return report;
  } catch (e) {
    report.error = `❌ فشل التحديث: ${String(e?.message || e)} — لا شيء تالف: نسختك الاحتياطية في ${report.backupPath || "backups/"}`;
    return report;
  }
}

function main() {
  const source = process.argv[2] || "musashi-bot";
  console.log("🔄 التحديث الآمن لـ MUSASHI BOT — بياناتك محمية تماماً");
  const report = runSafeUpdate({ source, log: (m) => console.log(m) });
  if (!report.ok) {
    console.error(report.error);
    process.exit(1);
  }
}

if (import.meta.url === pathToFileURL(process.argv[1] || "").href) main();
