/**
 * 🏪 MUSASHI BOT · core/mangaMadaraSites.js
 * مواقع Madara التي يضيفها العضو بنفسه (دومين فقط — مثل تطبيقات القراءة).
 * التخزين: global.db.manga.madaraSites[jid] = [{id, origin, label, addedAt}]
 * عند الإضافة: اختبار وصول + تسجيل محوّل في mangasources.
 */

import {
  normalizeOrigin,
  testMadaraSite,
  buildMadaraAdapter,
} from "./mangasources/madara.js";
import { registerCustomAdapter, clearCustomAdapters } from "./mangasources/index.js";

export const MADARA_SITES_MAX = 50;

function sitesRoot() {
  if (!global.db) global.db = {};
  if (!global.db.manga || typeof global.db.manga !== "object") global.db.manga = {};
  if (!global.db.manga.madaraSites || typeof global.db.manga.madaraSites !== "object") {
    global.db.manga.madaraSites = {};
  }
  return global.db.manga.madaraSites;
}

function hashSiteId(origin) {
  const s = String(origin || "");
  let h = 5381;
  for (let i = 0; i < s.length; i++) h = ((h << 5) + h + s.charCodeAt(i)) >>> 0;
  return `madara_${h.toString(36)}`;
}

function labelOf(origin) {
  try {
    return new URL(origin).hostname.replace(/^www\./, "");
  } catch {
    return "madara";
  }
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
 * إضافة موقع Madara بعد اختبار الوصول.
 * لا يتجاوز Cloudflare — إن فشل الاختبار يُرفض بوضوح.
 */
export async function addMadaraSite(jid, rawUrl, { label = "", skipTest = false } = {}) {
  const origin = normalizeOrigin(rawUrl);
  if (!origin) {
    return { ok: false, error: "رابط غير صالح — مثال: https://example.com" };
  }
  const store = sitesRoot();
  const arr = Array.isArray(store[jid]) ? store[jid] : [];
  if (arr.some((s) => s.origin === origin)) {
    return { ok: false, error: "هذا الموقع مضاف عندك بالفعل." };
  }
  if (arr.length >= MADARA_SITES_MAX) {
    return { ok: false, error: `الحد الأقصى ${MADARA_SITES_MAX} مواقع — احذف واحداً أولاً.` };
  }

  if (!skipTest) {
    const test = await testMadaraSite(origin);
    if (!test.ok) return { ok: false, error: test.error || "فشل اختبار الموقع." };
  }

  const id = hashSiteId(origin);
  const entry = {
    id,
    origin,
    label: String(label || labelOf(origin)).slice(0, 40),
    addedAt: Date.now(),
  };
  arr.push(entry);
  store[jid] = arr;
  global.db?.touch?.();

  // register adapter immediately
  try {
    const adapter = buildMadaraAdapter(origin, { id, label: entry.label });
    registerCustomAdapter(adapter);
  } catch {}

  return { ok: true, site: { ...entry }, sites: arr.map((s) => ({ ...s })) };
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
  // re-sync adapters
  syncMadaraAdapters();
  return { ok: true, removed, sites: arr.map((s) => ({ ...s })) };
}

/** تسجيل محوّلات كل مواقع Madara المحفوظة لكل الأعضاء */
export function syncMadaraAdapters() {
  // لا نمسح كل custom adapters لأن مرايا MangaDex تستخدمها أيضاً —
  // نسجّل فقط ما ينقص. (registerCustomAdapter يتجاهل المكرر)
  let added = 0;
  const root = sitesRoot();
  for (const arr of Object.values(root)) {
    if (!Array.isArray(arr)) continue;
    for (const s of arr) {
      if (!s?.origin || !s?.id) continue;
      try {
        const adapter = buildMadaraAdapter(s.origin, { id: s.id, label: s.label });
        if (registerCustomAdapter(adapter)) added++;
      } catch {}
    }
  }
  return { added };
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
