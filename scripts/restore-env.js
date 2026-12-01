// استرجاع تلقائي لملف .env من تاريخ المستودع (commit d0e3d66)
// يعمل عبر npm lifecycle hook "prepare" — بدون أي رموز خاصة في لوحة الاستضافة.
import { spawnSync } from 'node:child_process';
import { existsSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ENV_COMMIT = 'd0e3d66';
const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const envPath = join(root, '.env');

if (existsSync(envPath)) {
  console.log('✅ ملف .env موجود بالفعل — لا حاجة للاسترجاع.');
  process.exit(0);
}

const res = spawnSync('git', ['show', `${ENV_COMMIT}:.env`], { cwd: root, encoding: 'utf8' });
if (res.status === 0 && res.stdout && res.stdout.trim()) {
  writeFileSync(envPath, res.stdout);
  console.log(`✅ تم استرجاع ملف .env كاملاً من تاريخ المستودع (commit ${ENV_COMMIT}).`);
} else {
  console.log('ℹ️ لم يُسترجع .env (استنساخ سطحي أو git غير متاح) — سيشغّل البوت بدون ملف بيئة والمالك يُسجَّل تلقائياً.');
}
