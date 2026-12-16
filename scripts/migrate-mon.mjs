#!/usr/bin/env node
/**
 * migrate-mon.mjs — هجرة أرصدة database.json من cookies إلى mon (المون 🪙)
 *
 * الاستخدام (والبوت متوقف، أو قبل أول تشغيل بالنسخة الجديدة):
 *   node scripts/migrate-mon.mjs [path/to/database.json]          # dry-run
 *   node scripts/migrate-mon.mjs [path/to/database.json] --apply  # تنفيذ
 * المسار الافتراضي: state/database.json (أو BOT_DB_PATH إن ضُبط).
 *
 * الأمان: نسخة احتياطية مؤرخة (database.json.bak-mon-<ts>) قبل الكتابة،
 * كتابة ذرية، idempotent (التكرار لا يغيّر شيئاً)، وتقرير كامل بالمجاميع
 * قبل/بعد — يجب أن يتساوى مجموع المحافظ، وإلا لا تُكتب النتيجة.
 * البنك وخزائن العشائر والغاتشا والأسلحة لا تُمسّ (مفاتيحها عامة).
 */
import path from "node:path";
import { migrateDatabaseFile, formatMon } from "../lib/economy/currency.js";

const args = process.argv.slice(2);
const apply = args.includes("--apply");
const fileArg = args.find((a) => !a.startsWith("--"));
const file = fileArg
  ? path.resolve(fileArg)
  : process.env.BOT_DB_PATH?.trim()
    ? path.resolve(process.env.BOT_DB_PATH.trim())
    : path.resolve(process.cwd(), "state", "database.json");

const report = migrateDatabaseFile(file, { dryRun: !apply });

console.log(`🪙 هجرة المون — ${report.dryRun ? "dry-run (لا كتابة)" : "تنفيذ"}`);
console.log(`الملف: ${report.file}`);
console.log(`مستخدمون فُحصوا: ${report.usersScanned} · هُوجروا: ${report.usersMigrated} (نقل ${report.moved} · تكرار محذوف ${report.duplicatesRemoved})`);
console.log(`مجموع المحافظ قبل: ${formatMon(report.walletTotalBefore)} · بعد: ${formatMon(report.walletTotalAfter)}`);
console.log(`تحقق فقط — بنك (رصيد+وديعة): ${formatMon(report.bankTotal)} · خزائن عشائر: ${formatMon(report.clanTreasuryTotal)}`);
if (report.conflicts.length) {
  console.log(`⚠️ تعارضات صُولحت بالجمع (بلا فقد): ${report.conflicts.length}`);
  for (const c of report.conflicts) console.log(`   ${c.jid} ${c.field}: قديم ${c.legacy} + جديد ${c.current} = ${c.result}`);
}
if (report.invalid.length) {
  console.log(`⚠️ قيم قديمة تالفة أُزيلت: ${report.invalid.length}`);
  for (const c of report.invalid) console.log(`   ${c.jid} ${c.field}: ${JSON.stringify(c.raw)}`);
}
if (report.fractionalDropped) console.log(`كسور قُصّت (عملة صحيحة): ${report.fractionalDropped}`);
if (report.backupPath) console.log(`💾 نسخة احتياطية: ${report.backupPath}`);
if (!report.changed) console.log("✅ لا شيء للهجرة — البيانات على المون أصلاً.");
else if (report.dryRun) console.log("شغّل بـ --apply للتنفيذ (مع نسخة احتياطية تلقائية).");

if (report.walletTotalBefore !== report.walletTotalAfter) {
  console.error("❌ مجموع المحافظ تغيّر! راجع التقرير قبل أي تشغيل.");
  process.exit(1);
}
