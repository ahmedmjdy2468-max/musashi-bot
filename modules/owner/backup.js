import fs from "node:fs";
import path from "node:path";
import zlib from "node:zlib";
import { isDeveloper } from "../../core/config.js";
import { IDENTITY, normalizeArabic } from "../../core/theme.js";

import { withPrimaryGuard } from "../../core/primaryGuard.js";
export const BACKUPS_DIR = path.join(process.cwd(), "backups");
export const TMP_BACKUP_DIR = path.join(process.cwd(), "tmp");

// المجلدات المستثناة دائماً
export const ALWAYS_EXCLUDED_DIRS = new Set([
  "node_modules",
  "tmp",
  "logs",
  ".git",
  "backups",
]);

// مجلدات جلسات واتساب (تُستثنى في الوضع الافتراضي وتُضمّن فقط في ".نسخ_البوت كامل" بعد التأكيد)
export const SESSION_DIRS = new Set(["session", "sub", "auth_info_baileys"]);

const MAX_ZIP_BYTES = 100 * 1024 * 1024; // 100MB
const CONFIRM_TIMEOUT_MS = 30_000; // 30 ثانية
const AUTO_BACKUP_INTERVAL_MS = 6 * 60 * 60 * 1000; // 6 ساعات
const MAX_AUTO_BACKUPS = 5;

// حالات انتظار التأكيد للمطور (سواء للنسخ الكامل أو لاسترجاع قاعدة البيانات)
export const pendingBackupConfirmations = new Map();

// جدول CRC32 القياسي لبناء وقراءة ملفات ZIP بدون أي أوامر shell خارجية
const CRC32_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let i = 0; i < 256; i++) {
    let c = i;
    for (let k = 0; k < 8; k++) {
      c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    table[i] = c >>> 0;
  }
  return table;
})();

function crc32(buf) {
  let crc = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    crc = CRC32_TABLE[(crc ^ buf[i]) & 0xff] ^ (crc >>> 8);
  }
  return (crc ^ 0xffffffff) >>> 0;
}

/**
 * إنشاء أرشيف ZIP نقي في الذاكرة/الملف باستخدام zlib المدمج في Node.js (بدون أي shell أو حقن أوامر)
 * @param {Array<{ name: string, data: Buffer }>} entries
 * @returns {Buffer}
 */
export function buildZipBuffer(entries) {
  const localFileParts = [];
  const centralDirParts = [];
  let offset = 0;

  for (const entry of entries) {
    const cleanRelName = entry.name.replace(/\\/g, "/").replace(/^\/+/, "");
    const nameBuf = Buffer.from(cleanRelName, "utf8");
    const uncompressed = Buffer.isBuffer(entry.data)
      ? entry.data
      : Buffer.from(String(entry.data || ""), "utf8");

    const compressed = zlib.deflateRawSync(uncompressed, { level: 6 });
    const useStore = compressed.length >= uncompressed.length;
    const payload = useStore ? uncompressed : compressed;
    const method = useStore ? 0 : 8; // 0 = STORE, 8 = DEFLATE
    const crc = crc32(uncompressed);

    // Local file header (30 bytes + filename)
    const localHeader = Buffer.alloc(30);
    localHeader.writeUInt32LE(0x04034b50, 0); // signature
    localHeader.writeUInt16LE(20, 4); // version needed
    localHeader.writeUInt16LE(0x0800, 6); // UTF-8 flag
    localHeader.writeUInt16LE(method, 8);
    localHeader.writeUInt16LE(0, 10); // mod time
    localHeader.writeUInt16LE(0, 12); // mod date
    localHeader.writeUInt32LE(crc, 14);
    localHeader.writeUInt32LE(payload.length, 18);
    localHeader.writeUInt32LE(uncompressed.length, 22);
    localHeader.writeUInt16LE(nameBuf.length, 26);
    localHeader.writeUInt16LE(0, 28); // extra len

    localFileParts.push(localHeader, nameBuf, payload);

    // Central directory header (46 bytes + filename)
    const centralHeader = Buffer.alloc(46);
    centralHeader.writeUInt32LE(0x02014b50, 0); // signature
    centralHeader.writeUInt16LE(20, 4); // version made by
    centralHeader.writeUInt16LE(20, 6); // version needed
    centralHeader.writeUInt16LE(0x0800, 8); // UTF-8 flag
    centralHeader.writeUInt16LE(method, 10);
    centralHeader.writeUInt16LE(0, 12);
    centralHeader.writeUInt16LE(0, 14);
    centralHeader.writeUInt32LE(crc, 16);
    centralHeader.writeUInt32LE(payload.length, 20);
    centralHeader.writeUInt32LE(uncompressed.length, 24);
    centralHeader.writeUInt16LE(nameBuf.length, 28);
    centralHeader.writeUInt16LE(0, 30); // extra len
    centralHeader.writeUInt16LE(0, 32); // comment len
    centralHeader.writeUInt16LE(0, 34); // disk number
    centralHeader.writeUInt16LE(0, 36); // internal attrs
    centralHeader.writeUInt32LE(0, 38); // external attrs
    centralHeader.writeUInt32LE(offset, 42); // relative offset

    centralDirParts.push(centralHeader, nameBuf);
    offset += 30 + nameBuf.length + payload.length;
  }

  const centralDirBuffer = Buffer.concat(centralDirParts);
  const eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(0x06054b50, 0);
  eocd.writeUInt16LE(0, 4);
  eocd.writeUInt16LE(0, 6);
  eocd.writeUInt16LE(entries.length, 8);
  eocd.writeUInt16LE(entries.length, 10);
  eocd.writeUInt32LE(centralDirBuffer.length, 12);
  eocd.writeUInt32LE(offset, 16);
  eocd.writeUInt16LE(0, 20);

  return Buffer.concat([...localFileParts, centralDirBuffer, eocd]);
}

/**
 * قراءة أسماء ومحتويات الملفات داخل أرشيف ZIP بدون أي أوامر خارجية
 * @param {Buffer} zipBuffer
 * @returns {Array<{ name: string, data: Buffer }>}
 */
export function readZipEntries(zipBuffer) {
  if (!Buffer.isBuffer(zipBuffer) || zipBuffer.length < 22) {
    throw new Error("ملف ZIP غير صالح أو تالف");
  }

  const results = [];
  let pos = 0;

  while (pos + 30 <= zipBuffer.length) {
    const sig = zipBuffer.readUInt32LE(pos);
    if (sig !== 0x04034b50) break;

    const method = zipBuffer.readUInt16LE(pos + 8);
    const compressedSize = zipBuffer.readUInt32LE(pos + 18);
    const fileNameLen = zipBuffer.readUInt16LE(pos + 26);
    const extraLen = zipBuffer.readUInt16LE(pos + 28);

    const nameStart = pos + 30;
    const dataStart = nameStart + fileNameLen + extraLen;
    const dataEnd = dataStart + compressedSize;
    if (dataEnd > zipBuffer.length) break;

    const name = zipBuffer.subarray(nameStart, nameStart + fileNameLen).toString("utf8");
    const rawPayload = zipBuffer.subarray(dataStart, dataEnd);

    let data = rawPayload;
    if (method === 8) {
      data = zlib.inflateRawSync(rawPayload);
    }

    results.push({ name, data });
    pos = dataEnd;
  }

  return results;
}

export function formatBackupTimestamp(date = new Date()) {
  const yyyy = date.getFullYear();
  const mm = String(date.getMonth() + 1).padStart(2, "0");
  const dd = String(date.getDate()).padStart(2, "0");
  const hh = String(date.getHours()).padStart(2, "0");
  const min = String(date.getMinutes()).padStart(2, "0");
  return `${yyyy}-${mm}-${dd}_${hh}-${min}`;
}

function formatSize(bytes) {
  if (bytes < 1024) return `${bytes} B`;
  const kb = bytes / 1024;
  if (kb < 1024) return `${kb.toFixed(1)} KB`;
  return `${(kb / 1024).toFixed(2)} MB`;
}

/**
 * جمع ملفات المشروع المطلوبة للنسخة الاحتياطية مع تطبيق الاستثناءات بصرامة
 * @param {object} options
 * @param {string} [options.rootDir]
 * @param {boolean} [options.includeSession]
 * @param {boolean} [options.excludeAssets]
 * @returns {Array<{ name: string, data: Buffer }>}
 */
export function collectBackupEntries(options = {}) {
  const rootDir = options.rootDir || process.cwd();
  const includeSession = Boolean(options.includeSession);
  const excludeAssets = Boolean(options.excludeAssets);

  const entries = [];
  const addedPaths = new Set();

  const addFileEntry = (relPath, fullPath) => {
    const normalizedRel = relPath.replace(/\\/g, "/");
    if (addedPaths.has(normalizedRel)) return;
    const topSegment = normalizedRel.split("/")[0];
    if (ALWAYS_EXCLUDED_DIRS.has(topSegment)) return;
    if (!includeSession && SESSION_DIRS.has(topSegment)) return;
    if (excludeAssets && topSegment === "assets") return;

    try {
      if (fs.existsSync(fullPath) && fs.statSync(fullPath).isFile()) {
        entries.push({
          name: normalizedRel,
          data: fs.readFileSync(fullPath),
        });
        addedPaths.add(normalizedRel);
      }
    } catch {}
  };

  const walkDir = (dirRel) => {
    const topSegment = dirRel.split(/[\\/]/)[0];
    if (ALWAYS_EXCLUDED_DIRS.has(topSegment)) return;
    if (!includeSession && SESSION_DIRS.has(topSegment)) return;
    if (excludeAssets && topSegment === "assets") return;

    const fullDir = path.join(rootDir, dirRel);
    if (!fs.existsSync(fullDir)) return;

    let items = [];
    try {
      items = fs.readdirSync(fullDir, { withFileTypes: true });
    } catch {
      return;
    }

    for (const item of items) {
      if (ALWAYS_EXCLUDED_DIRS.has(item.name)) continue;
      if (!includeSession && SESSION_DIRS.has(item.name)) continue;

      const itemRel = path.posix.join(dirRel.replace(/\\/g, "/"), item.name);
      const itemFull = path.join(fullDir, item.name);

      if (item.isDirectory()) {
        walkDir(itemRel);
      } else if (item.isFile()) {
        addFileEntry(itemRel, itemFull);
      }
    }
  };

  // 1) المجلدات الأساسية
  const targetDirs = ["plugins", "system", "assets", "test", "data"];
  if (includeSession) {
    targetDirs.push("session", "sub");
  }
  for (const dir of targetDirs) {
    walkDir(dir);
  }

  // 2) ملفات المشروع الأساسية في الجذر
  const rootFiles = [
    "package.json",
    "index.js",
    "sub.js",
    ".env.example",
    "database.json",
  ];
  for (const file of rootFiles) {
    addFileEntry(file, path.join(rootDir, file));
  }

  // إضافة أي ملفات بيانات JSON أخرى في الجذر (ما عدا package-lock.json)
  try {
    const rootItems = fs.readdirSync(rootDir, { withFileTypes: true });
    for (const item of rootItems) {
      if (
        item.isFile() &&
        item.name.endsWith(".json") &&
        item.name !== "package-lock.json"
      ) {
        addFileEntry(item.name, path.join(rootDir, item.name));
      }
    }
  } catch {}

  // 3) ضمان وجود database.json دائماً داخل الأرشيف
  if (!addedPaths.has("database.json")) {
    const dataDbPath = path.join(rootDir, "data", "database.json");
    if (fs.existsSync(dataDbPath)) {
      entries.push({
        name: "database.json",
        data: fs.readFileSync(dataDbPath),
      });
      addedPaths.add("database.json");
    } else {
      const dbFallback =
        global.db && typeof global.db === "object"
          ? global.db
          : { users: {}, groups: {}, settings: {} };
      entries.push({
        name: "database.json",
        data: Buffer.from(JSON.stringify(dbFallback, null, 2), "utf8"),
      });
      addedPaths.add("database.json");
    }
  }

  return entries;
}

/**
 * إنشاء ملف النسخة الاحتياطية مع فحص حد الـ 100MB
 * @param {object} options
 * @param {string} [options.rootDir]
 * @param {boolean} [options.includeSession]
 * @param {number} [options.maxBytes]
 * @returns {{ zipPath: string, fileName: string, sizeBytes: number, filesCount: number, assetsExcluded: boolean, timestampStr: string }}
 */
export function createBotBackupZip(options = {}) {
  if (!fs.existsSync(TMP_BACKUP_DIR)) {
    fs.mkdirSync(TMP_BACKUP_DIR, { recursive: true });
  }

  const maxBytes = options.maxBytes || MAX_ZIP_BYTES;
  const timestampStr = formatBackupTimestamp(options.date || new Date());
  const fileName = `musashi-backup-${timestampStr}.zip`;
  const zipPath = path.join(TMP_BACKUP_DIR, `${fileName}.${Date.now()}.tmp.zip`);

  let entries = collectBackupEntries({
    rootDir: options.rootDir,
    includeSession: options.includeSession,
    excludeAssets: false,
  });
  let zipBuffer = buildZipBuffer(entries);
  let assetsExcluded = false;

  // إذا تجاوز الحجم 100MB، نستثني مجلد assets ونخبر المطور
  if (zipBuffer.length > maxBytes) {
    entries = collectBackupEntries({
      rootDir: options.rootDir,
      includeSession: options.includeSession,
      excludeAssets: true,
    });
    zipBuffer = buildZipBuffer(entries);
    assetsExcluded = true;
  }

  fs.writeFileSync(zipPath, zipBuffer);

  return {
    zipPath,
    fileName,
    sizeBytes: zipBuffer.length,
    filesCount: entries.length,
    assetsExcluded,
    timestampStr,
  };
}

/**
 * الحصول على مسار قاعدة البيانات الحالية في المشروع
 * @param {string} [rootDir]
 * @returns {string}
 */
export function resolveDatabaseFilePath(rootDir = process.cwd()) {
  const rootDb = path.join(rootDir, "database.json");
  const dataDb = path.join(rootDir, "data", "database.json");
  if (fs.existsSync(rootDb)) return rootDb;
  if (fs.existsSync(dataDb)) return dataDb;
  return rootDb;
}

/**
 * 7) نسخ احتياطي تلقائي لقاعدة البيانات فقط إلى مجلد backups/ مع الاحتفاظ بآخر 5 نسخ فقط
 * @param {string} [rootDir]
 * @returns {string | null} مسار النسخة التي تم إنشاؤها
 */
export function createDatabaseBackupSnapshot(rootDir = process.cwd()) {
  const backupsDir = path.join(rootDir, "backups");
  if (!fs.existsSync(backupsDir)) {
    fs.mkdirSync(backupsDir, { recursive: true });
  }

  const dbPath = resolveDatabaseFilePath(rootDir);
  let dbContent = null;

  if (fs.existsSync(dbPath)) {
    dbContent = fs.readFileSync(dbPath);
  } else if (global.db && typeof global.db === "object") {
    dbContent = Buffer.from(JSON.stringify(global.db, null, 2), "utf8");
  } else {
    dbContent = Buffer.from(JSON.stringify({ users: {}, groups: {}, settings: {} }, null, 2), "utf8");
  }

  const now = new Date();
  const stamp = `${formatBackupTimestamp(now)}_${String(now.getSeconds()).padStart(2, "0")}_${String(now.getMilliseconds()).padStart(3, "0")}`;
  const outName = `db-backup-${stamp}.json`;
  const outPath = path.join(backupsDir, outName);
  fs.writeFileSync(outPath, dbContent);

  // الاحتفاظ بآخر 5 نسخ فقط
  try {
    const files = fs
      .readdirSync(backupsDir)
      .filter((f) => f.startsWith("db-backup-") && f.endsWith(".json"))
      .map((f) => {
        const full = path.join(backupsDir, f);
        return { name: f, full, mtime: fs.statSync(full).mtimeMs };
      })
      .sort((a, b) => b.mtime - a.mtime);

    for (const old of files.slice(MAX_AUTO_BACKUPS)) {
      try {
        fs.unlinkSync(old.full);
      } catch {}
    }
  } catch {}

  return outPath;
}

// تشغيل الجدولة التلقائية كل 6 ساعات (مع unref حتى لا تعطل إغلاق الاختبارات)
let _autoBackupTimer = null;
export function startAutoDatabaseBackupScheduler() {
  if (_autoBackupTimer) return _autoBackupTimer;
  _autoBackupTimer = setInterval(() => {
    try {
      createDatabaseBackupSnapshot();
    } catch {}
  }, AUTO_BACKUP_INTERVAL_MS);
  if (typeof _autoBackupTimer.unref === "function") {
    _autoBackupTimer.unref();
  }
  return _autoBackupTimer;
}

startAutoDatabaseBackupScheduler();

async function sendBackupZipToDeveloper(m, conn, includeSession = false) {
  let backupInfo = null;
  try {
    backupInfo = createBotBackupZip({ includeSession });
    const modeText = includeSession
      ? "شامل (مع جلسة واتساب session/sub ⚠️)"
      : "قياسي آمن (بدون جلسة واتساب)";
    const assetsWarning = backupInfo.assetsExcluded
      ? "\n⚠️ *ملاحظة:* تم استثناء مجلد `assets/` لأن حجم النسخة تجاوز 100MB."
      : "";

    const caption = [
      `╭─┈─┈─⟞ 📦 النسخة الاحتياطية للبوت ⟝─┈─┈─╮`,
      `┃ 📄 *الملف:* \`${backupInfo.fileName}\``,
      `┃ 📦 *الحجم:* ${formatSize(backupInfo.sizeBytes)}`,
      `┃ 📁 *عدد الملفات:* ${backupInfo.filesCount} ملف`,
      `┃ 🕒 *التاريخ:* ${backupInfo.timestampStr.replace("_", " ")}`,
      `┃ 🔐 *النوع:* ${modeText}`,
      `╰─┈─┈─⟞ 🟣 ⟝─┈─┈─╯${assetsWarning}`,
      `> *${IDENTITY.signature}*`,
    ].join("\n");

    await conn.sendMessage(
      m.chat,
      {
        document: fs.readFileSync(backupInfo.zipPath),
        fileName: backupInfo.fileName,
        mimetype: "application/zip",
        caption,
      },
      { quoted: m }
    );
  } finally {
    if (backupInfo?.zipPath && fs.existsSync(backupInfo.zipPath)) {
      try {
        fs.unlinkSync(backupInfo.zipPath);
      } catch {}
    }
  }
}

/**
 * استخراج محتوى قاعدة البيانات فقط من ملف ZIP أو JSON
 * @param {Buffer} fileBuffer
 * @returns {object}
 */
export function extractDatabaseObjectFromBackup(fileBuffer) {
  if (!Buffer.isBuffer(fileBuffer) || fileBuffer.length === 0) {
    throw new Error("ملف النسخة الاحتياطية فارغ");
  }

  // إذا كان ملف ZIP (يبدأ بـ PK\x03\x04)
  if (
    fileBuffer.length >= 4 &&
    fileBuffer.readUInt32LE(0) === 0x04034b50
  ) {
    const entries = readZipEntries(fileBuffer);
    const dbEntry =
      entries.find((e) => e.name === "database.json") ||
      entries.find((e) => e.name === "data/database.json") ||
      entries.find((e) => e.name.endsWith("/database.json"));

    if (!dbEntry) {
      throw new Error("لم يتم العثور على ملف database.json داخل الأرشيف");
    }

    const parsed = JSON.parse(dbEntry.data.toString("utf8"));
    if (!parsed || typeof parsed !== "object") {
      throw new Error("محتوى database.json غير صالح");
    }
    return parsed;
  }

  // إذا كان ملف JSON مباشر
  const parsed = JSON.parse(fileBuffer.toString("utf8"));
  if (!parsed || typeof parsed !== "object") {
    throw new Error("ملف JSON غير صالح");
  }
  return parsed;
}

const handler = async (m, { conn, command, args }) => {
  // 1) للمطور الأصلي فقط
  if (!isDeveloper(m.sender)) {
    return m.reply("⛔ هذا الأمر مخصص للمطور الأصلي فقط.");
  }

  // 2) يعمل في المحادثة الخاصة فقط
  const isGroup = Boolean(m.isGroup || String(m.chat || "").endsWith("@g.us"));
  if (isGroup) {
    return m.reply("اكتبه في الخاص");
  }

  const normCmd = normalizeArabic(command || "");

  // =========================================================================
  // أ) أمر ".نسخ_قاعدة": إرسال آخر نسخة احتياطية لقاعدة البيانات من مجلد backups/
  // =========================================================================
  if (normCmd === normalizeArabic("نسخ_قاعدة") || normCmd === "db_backup") {
    let latestPath = null;
    if (fs.existsSync(BACKUPS_DIR)) {
      const files = fs
        .readdirSync(BACKUPS_DIR)
        .filter((f) => f.startsWith("db-backup-") && f.endsWith(".json"))
        .map((f) => {
          const full = path.join(BACKUPS_DIR, f);
          return { name: f, full, mtime: fs.statSync(full).mtimeMs };
        })
        .sort((a, b) => b.mtime - a.mtime);
      if (files.length > 0) {
        latestPath = files[0].full;
      }
    }

    if (!latestPath) {
      latestPath = createDatabaseBackupSnapshot();
    }

    const buf = fs.readFileSync(latestPath);
    const fileName = path.basename(latestPath);
    return await conn.sendMessage(
      m.chat,
      {
        document: buf,
        fileName,
        mimetype: "application/json",
        caption:
          `🗄️ *آخر نسخة احتياطية لقاعدة البيانات*\n` +
          `📄 *الملف:* \`${fileName}\`\n` +
          `📦 *الحجم:* ${formatSize(buf.length)}\n` +
          `> *${IDENTITY.signature}*`,
      },
      { quoted: m }
    );
  }

  // =========================================================================
  // ب) أمر ".استرجاع": استعادة قاعدة البيانات فقط بعد أخذ نسخة احتياطية والتأكيد
  // =========================================================================
  if (normCmd === normalizeArabic("استرجاع") || normCmd === "restore") {
    const quoted = m.quoted;
    if (!quoted || typeof quoted.download !== "function") {
      return m.reply(
        "⚠️ يرجى الرد على ملف النسخة الاحتياطية (`.zip` أو `.json`) بالأمر *.استرجاع*."
      );
    }

    let fileBuffer = null;
    try {
      fileBuffer = await quoted.download();
    } catch {
      return m.reply([
      `╭─┈─┈─⟞ ❌ خطأ ⟝─┈─┈─╮`,
      `┃ تعذر تنزيل ملف النسخة المقتبس.`,
      `╰─┈─┈─⟞ ⚔️ ⟝─┈─┈─╯`,
    ].join("\n"));
    }

    let restoredDbObj = null;
    try {
      restoredDbObj = extractDatabaseObjectFromBackup(fileBuffer);
    } catch (err) {
        console.error("[MUSASHI][plugins/owner/backup.js] exception", err?.stack || err);
      return m.reply(`╭─┈─┈─⟞ ❌ خطأ ⟝─┈─┈─╮
┃ تعذّر تنفيذ الأمر. حاول مرة أخرى.
╰─┈─┈─⟞ ⚔️ ⟝─┈─┈─╯`);
    }

    const prevTimer = pendingBackupConfirmations.get(m.sender)?.timer;
    if (prevTimer) clearTimeout(prevTimer);

    const timer = setTimeout(() => {
      pendingBackupConfirmations.delete(m.sender);
    }, CONFIRM_TIMEOUT_MS);
    if (typeof timer.unref === "function") timer.unref();

    pendingBackupConfirmations.set(m.sender, {
      type: "restore_db",
      dbObject: restoredDbObj,
      chat: m.chat,
      timer,
      expiresAt: Date.now() + CONFIRM_TIMEOUT_MS,
    });

    return m.reply(
      `⚠️ *تأكيد استرجاع قاعدة البيانات*\n\n` +
        `سيتم أخذ نسخة احتياطية من قاعدة البيانات الحالية في \`backups/\` ثم استبدال بيانات قاعدة البيانات فقط (بدون تعديل ملفات الكود).\n\n` +
        `⏳ أرسل كلمة *"تأكيد"* خلال 30 ثانية لإتمام الاسترجاع.`
    );
  }

  // =========================================================================
  // ج) أمر ".نسخ_البوت" أو ".نسخ_البوت كامل"
  // =========================================================================
  const subArg = normalizeArabic(args?.[0] || "");
  if (subArg === normalizeArabic("كامل") || subArg === "full") {
    const prevTimer = pendingBackupConfirmations.get(m.sender)?.timer;
    if (prevTimer) clearTimeout(prevTimer);

    const timer = setTimeout(() => {
      pendingBackupConfirmations.delete(m.sender);
    }, CONFIRM_TIMEOUT_MS);
    if (typeof timer.unref === "function") timer.unref();

    pendingBackupConfirmations.set(m.sender, {
      type: "full_backup",
      chat: m.chat,
      timer,
      expiresAt: Date.now() + CONFIRM_TIMEOUT_MS,
    });

    return m.reply(
      `🚨 *تحذير أمني هام!* 🚨\n\n` +
        `أنت تطلب إنشاء نسخة احتياطية شاملة تتضمن *جلسة واتساب (session / sub)*.\n` +
        `⚠️ ملفات الجلسة تمنح *صلاحية كاملة ومباشرة* على رقم البوت لأي شخص يحصل على الملف!\n\n` +
        `⏳ إذا كنت متأكداً، أرسل كلمة *"تأكيد"* خلال 30 ثانية لبدء النسخ الكامل.`
    );
  }

  // الوضع الافتراضي (بدون جلسات واتساب)
  await sendBackupZipToDeveloper(m, conn, false);
};

/**
 * معالج التقاط كلمة "تأكيد" خلال 30 ثانية للنسخ الكامل أو الاسترجاع
 */
handler.before = async (m, { conn }) => {
  if (!isDeveloper(m.sender)) return false;
  const pending = pendingBackupConfirmations.get(m.sender);
  if (!pending) return false;

  if (Date.now() > pending.expiresAt) {
    clearTimeout(pending.timer);
    pendingBackupConfirmations.delete(m.sender);
    return false;
  }

  const rawText = (m.text || m.body || "").trim();
  if (normalizeArabic(rawText) !== normalizeArabic("تأكيد")) {
    return false;
  }

  clearTimeout(pending.timer);
  pendingBackupConfirmations.delete(m.sender);

  if (pending.type === "full_backup") {
    await m.reply("⏳ تم التأكيد، جاري إنشاء النسخة الاحتياطية الكاملة (شاملة الجلسة)...");
    await sendBackupZipToDeveloper(m, conn, true);
    return true;
  }

  if (pending.type === "restore_db") {
    try {
      const backupSnap = createDatabaseBackupSnapshot();
      const targetDbPath = resolveDatabaseFilePath();
      const targetDir = path.dirname(targetDbPath);
      if (!fs.existsSync(targetDir)) {
        fs.mkdirSync(targetDir, { recursive: true });
      }
      fs.writeFileSync(targetDbPath, JSON.stringify(pending.dbObject, null, 2), "utf8");
      if (global.db && typeof global.db === "object") {
        Object.assign(global.db, pending.dbObject);
      }
      await m.reply(
        `✅ *تم استرجاع قاعدة البيانات بنجاح!*\n` +
          `🛡️ تم حفظ نسخة من القاعدة السابقة في: \`backups/${path.basename(backupSnap)}\``
      );
    } catch (err) {
        console.error("[MUSASHI][plugins/owner/backup.js] exception", err?.stack || err);
      await m.reply(`╭─┈─┈─⟞ ❌ خطأ ⟝─┈─┈─╮
┃ تعذّر تنفيذ الأمر. حاول مرة أخرى.
╰─┈─┈─⟞ ⚔️ ⟝─┈─┈─╯`);
    }
    return true;
  }

  return false;
};

handler.command = ["نسخ_البوت", "استرجاع", "نسخ_قاعدة"];
handler.category = "owner";
handler.usage = ["نسخ_البوت", "نسخ_البوت كامل", "استرجاع", "نسخ_قاعدة"];
handler.noSub = true;

export default withPrimaryGuard(handler, "backup");