/**
 * 🛡️ MUSASHI BOT · core/devauthority.js
 * تحقق مزدوج من صلاحيات مطور اللعبة (RPG Overhaul):
 * 1) المالك الأساسي/مالك النسخة (isDevOwnerJid من جهة الخادم).
 * 2) قائمة مطوري قاعدة البيانات global.db.developers (يديرها المالك فقط).
 * لا صلاحيات من اسم الأمر أو إخفائه — التحقق من الخادم فقط.
 */

import { isDevOwnerJid } from "./devpanel.js";

export function getDevelopersList() {
  const list = global.db?.developers;
  return Array.isArray(list) ? list.filter((j) => typeof j === "string") : [];
}

export function addDeveloper(jid) {
  if (!jid || typeof jid !== "string") return { ok: false, error: "معرّف غير صالح." };
  if (!global.db) global.db = {};
  if (!Array.isArray(global.db.developers)) global.db.developers = [];
  if (global.db.developers.includes(jid)) return { ok: false, error: "مُضاف مسبقاً." };
  global.db.developers.push(jid);
  global.db?.touch?.();
  return { ok: true, list: [...global.db.developers] };
}

export function removeDeveloper(jid) {
  const list = getDevelopersList();
  if (!list.includes(jid)) return { ok: false, error: "غير موجود في قائمة المطورين." };
  global.db.developers = list.filter((j) => j !== jid);
  global.db?.touch?.();
  return { ok: true, list: [...global.db.developers] };
}

/** هل هذا المُرسِل مطوّر لعبة مصرّح له من جهة الخادم؟ */
export function isGameDeveloper(jid) {
  if (!jid || typeof jid !== "string") return false;
  if (isDevOwnerJid(jid)) return true;
  return getDevelopersList().includes(jid);
}
