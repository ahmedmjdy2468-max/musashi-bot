/**
 * 🏪 MUSASHI BOT · core/mangaMadaraSites.js
 * مواقع Madara تكشط صفحات غير مرخّصة، لذلك لا تُضاف ولا تُبحث.
 * المواقع المحفوظة سابقاً تبقى في القائمة حتى يحذفها العضو.
 * التخزين: global.db.manga.madaraSites[jid] = [{id, origin, label, addedAt}]
 */

import { normalizeOrigin } from "./mangasources/madara.js";

export const MADARA_SITES_MAX = 50;

function sitesRoot() {
  if (!global.db) global.db = {};
  if (!global.db.manga || typeof global.db.manga !== "object") global.db.manga = {};
  if (!global.db.manga.madaraSites || typeof global.db.manga.madaraSites !== "object") {
    global.db.manga.madaraSites = {};
  }
  return global.db.manga.madaraSites;
}

export function listMadaraSites(jid) {
  const arr = sitesRoot()[jid];
  return Array.isArray(arr) ? arr.map((s) => ({ ...s })) : [];
}

export function findMadaraSite(jid, siteIdOrOrigin) {
  const key = String(siteIdOrOrigin || "");
  return listMadaraSites(jid).find(
    (s) => s.id === key || s.origin === key || s.origin === normalizeOrigin(key)
  ) || null;
}

/**
 * مواقع Madara تكشط صفحات غير مرخّصة، لذلك لا تُضاف ولا تُبحث.
 * المواقع المحفوظة سابقاً تبقى قابلة للحذف فقط.
 */
export async function addMadaraSite(jid, rawUrl, { label = "", skipTest = false } = {}) {
  void jid;
  void label;
  void skipTest;
  const origin = normalizeOrigin(rawUrl);
  if (!origin) {
    return { ok: false, error: "رابط غير صالح — مثال: https://example.com" };
  }
  return { ok: false, error: "مواقع Madara غير مرخّصة، لذلك لا تُضاف ولا تُقرأ. استخدم MangaDex أو مستودع JSON مرخّص." };
}

export function removeMadaraSite(jid, siteIdOrOrigin) {
  const store = sitesRoot();
  const arr = Array.isArray(store[jid]) ? store[jid] : [];
  const idx = arr.findIndex(
    (s) => s.id === String(siteIdOrOrigin || "") || s.origin === String(siteIdOrOrigin || "")
  );
  if (idx < 0) return { ok: false, error: "لم أجد هذا الموقع في قائمتك." };
  const [removed] = arr.splice(idx, 1);
  store[jid] = arr;
  global.db?.touch?.();
  syncMadaraAdapters();
  return { ok: true, removed, sites: arr.map((s) => ({ ...s })) };
}

/** مواقع Madara المحفوظة لا تُسجَّل للقراءة أو البحث. */
export function syncMadaraAdapters() {
  return { added: 0 };
}

export function resetMadaraSitesForTests() {
  const root = sitesRoot();
  for (const k of Object.keys(root)) delete root[k];
}

export default {
  listMadaraSites,
  addMadaraSite,
  removeMadaraSite,
  syncMadaraAdapters,
  findMadaraSite,
  MADARA_SITES_MAX,
};
