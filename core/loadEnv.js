/**
 * 🔱 MUSASHI BOT — تحميل ملف .env داخلياً
 * ------------------------------------------------------------
 * لماذا؟ بعض منصات الاستضافة (Wispbyte/Pterodactyl) تشغّل البوت بالأمر:
 *   node index.js
 * وليس: npm start  (الذي يمرّر --env-file-if-exists)
 * فتكون كل متغيرات البيئة فارغة ويسقط البوت بلا سجل واضح.
 *
 * هذا الملف يُستورد أولاً في index.js، فيضمن قراءة .env على أي منصة.
 */
import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";

const candidates = [".env", resolve(process.cwd(), ".env")];

function parseEnv(content) {
  const out = {};
  for (const rawLine of content.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith("#")) continue;

    const eq = line.indexOf("=");
    if (eq === -1) continue;

    const key = line.slice(0, eq).trim();
    if (!/^[A-Za-z_][A-Za-z0-9_]*$/.test(key)) continue;

    let value = line.slice(eq + 1).trim();

    // إزالة علامات الاقتباس المحيطة
    if (
      (value.startsWith('"') && value.endsWith('"')) ||
      (value.startsWith("'") && value.endsWith("'"))
    ) {
      value = value.slice(1, -1);
    } else {
      // إزالة تعليق في نهاية السطر غير المقتبس
      const hash = value.indexOf(" #");
      if (hash > -1) value = value.slice(0, hash).trim();
    }

    out[key] = value;
  }
  return out;
}

let loadedFile = null;

for (const candidate of [...new Set(candidates)]) {
  try {
    if (!existsSync(candidate)) continue;
    const parsed = parseEnv(readFileSync(candidate, "utf8"));

    let count = 0;
    for (const [key, value] of Object.entries(parsed)) {
      // لا نطمس متغيرات المنصة الحقيقية
      if (process.env[key] === undefined || process.env[key] === "") {
        process.env[key] = value;
        count += 1;
      }
    }

    loadedFile = candidate;
    console.log(`[MUSASHI] تم تحميل الإعدادات من ${candidate} (${count} متغير)`);
    break;
  } catch (err) {
    console.error(`[MUSASHI] تعذّر قراءة ${candidate}: ${err?.message || err}`);
  }
}

if (!loadedFile) {
  console.warn("[MUSASHI] لم يُعثر على ملف .env — سيتم الاعتماد على متغيرات المنصة فقط.");
}

export const ENV_FILE_LOADED = loadedFile;

export default { ENV_FILE_LOADED };
