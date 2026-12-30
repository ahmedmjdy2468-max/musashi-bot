/**
 * 🔱 MUSASHI BOT · lib/commandErrorAlert.js
 * تنبيه فوري للمالك عند وقوع خطأ في أي أمر، بنفس شكل التنبيه الذي طلبه أحمد:
 *
 * *⪩ أمر وقع ↯ •*
 * ── ⋅ ⋅ ── 🌒 ── ⋅ ⋅ ──
 * *⦑ 🧩 ⦒ ⦂ الأمر ↜ ⟦ .اضافه ⟧*
 * *⦑ 📄 ⦒ ⦂ الملف ↜ ⟦ ./modules/admin/add.js ⟧*
 * *⦑ 💥 ⦒ ⦂ الخطأ ↜ ⟦ Connection Closed ⟧*
 * *⦑ 📍 ⦒ ⦂ حصل في ↜ ⟦ 120363...@g.us ⟧*
 * ── ⋅ ⋅ ── 🌒 ── ⋅ ⋅ ──
 *
 * يُرسل لخاص المالك عبر global.__mstNotify (لا إغراق للمجموعة)،
 * مع منع تكرار نفس الأمر+الخطأ 10 دقائق وسقف 10 تنبيهات/ساعة.
 */
export const COMMAND_ERROR_DEDUP_MS = 10 * 60 * 1000;
export const COMMAND_ERROR_MAX_PER_HOUR = 10;

const lastSent = new Map();
let sentTimes = [];

function clean(value, max = 160) {
  return String(value ?? "")
    .replace(/(Bearer\s+)[A-Za-z0-9._\-]+/gi, "$1[REDACTED]")
    .replace(/([A-Z0-9_]*(?:KEY|TOKEN|SECRET|PASSWORD|PASS|AUTH)[A-Z0-9_]*\s*[=:]\s*)[^\s,;]+/gi, "$1[REDACTED]")
    .replace(/AIza[0-9A-Za-z\-_]{20,}/g, "[REDACTED]")
    .replace(/sk-[0-9A-Za-z\-_]{16,}/g, "[REDACTED]")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, max);
}

export function relativeCommandFile(file) {
  const raw = String(file || "unknown").replace(/\\/g, "/");
  const idx = raw.indexOf("/modules/");
  if (idx >= 0) return `.${raw.slice(idx)}`;
  const coreIdx = raw.indexOf("/core/");
  if (coreIdx >= 0) return `.${raw.slice(coreIdx)}`;
  return raw.startsWith("./") || raw === "unknown" ? raw : `./${raw.split("/").pop()}`;
}

export function formatCommandErrorAlert({ command = "unknown", file = "unknown", error = "", chat = "" } = {}) {
  const cmd = clean(String(command).split(",")[0], 60) || "unknown";
  const err = clean(error?.message || error, 160) || "Unknown error";
  return [
    "*⪩ أمر وقع ↯ •*",
    "── ⋅ ⋅ ── 🌒 ── ⋅ ⋅ ──",
    `*⦑ 🧩 ⦒ ⦂ الأمر ↜ ⟦ .${cmd.replace(/^\./, "")} ⟧*`,
    `*⦑ 📄 ⦒ ⦂ الملف ↜ ⟦ ${relativeCommandFile(file)} ⟧*`,
    `*⦑ 💥 ⦒ ⦂ الخطأ ↜ ⟦ ${err} ⟧*`,
    `*⦑ 📍 ⦒ ⦂ حصل في ↜ ⟦ ${clean(chat, 60) || "غير معروف"} ⟧*`,
    "── ⋅ ⋅ ── 🌒 ── ⋅ ⋅ ──",
  ].join("\n");
}

/** إرسال التنبيه للمالك مع منع التكرار/الإغراق. يعيد true إن أُرسل. */
export function notifyCommandError(rec, chat, deps = {}) {
  const now = deps.now ?? Date.now();
  const key = `${rec?.command || ""}|${clean(rec?.error?.message || rec?.error, 120)}`;
  if (lastSent.has(key) && now - lastSent.get(key) < COMMAND_ERROR_DEDUP_MS) return false;
  sentTimes = sentTimes.filter((t) => now - t < 60 * 60 * 1000);
  if (sentTimes.length >= COMMAND_ERROR_MAX_PER_HOUR) return false;
  const ownerJid = deps.ownerJid ?? global.db?.settings?.ownerJid ?? "";
  const notify = deps.notify ?? global.__mstNotify;
  if (!ownerJid || typeof notify !== "function") return false;
  try {
    notify(ownerJid, formatCommandErrorAlert({ ...rec, chat }));
  } catch {
    return false;
  }
  lastSent.set(key, now);
  sentTimes.push(now);
  return true;
}

export function resetCommandErrorAlertForTests() {
  lastSent.clear();
  sentTimes = [];
}
