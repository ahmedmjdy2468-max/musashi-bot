/** Per-reader HTTPS links to external manga websites. These links are never fetched by the bot. */
import { isIP } from "node:net";

export const MANGA_LINKS_MAX = 30;
const URL_MAX = 500;

function privateIp(host) {
  const h = host.toLowerCase().replace(/^\[|\]$/g, "");
  if (isIP(h) === 4) {
    const [a,b] = h.split(".").map(Number);
    return a === 0 || a === 10 || a === 127 || a >= 224 || (a === 169 && b === 254)
      || (a === 172 && b >= 16 && b <= 31) || (a === 192 && (b === 0 || b === 168))
      || (a === 100 && b >= 64 && b <= 127);
  }
  if (isIP(h) === 6) return h === "::" || h === "::1" || h.startsWith("fc") || h.startsWith("fd") || h.startsWith("fe8") || h.startsWith("fe9") || h.startsWith("fea") || h.startsWith("feb") || h.startsWith("ff");
  return false;
}

export function normalizeMangaSiteLink(raw) {
  try {
    const url = new URL(String(raw || "").trim());
    const host = url.hostname.toLowerCase();
    if (url.protocol !== "https:" || url.username || url.password || url.href.length > URL_MAX) return null;
    if (!host || /(^|\.)(localhost|local|internal|test)$/i.test(host) || privateIp(host)) return null;
    return url.href;
  } catch { return null; }
}

function root() {
  if (!global.db) global.db = {};
  global.db.manga ??= {};
  global.db.manga.siteLinks ??= {};
  return global.db.manga.siteLinks;
}

export function listMangaSiteLinks(jid) {
  const list = root()[jid];
  return Array.isArray(list) ? list.map((x) => ({ ...x })) : [];
}

export function addMangaSiteLink(jid, rawUrl, { label = "", now = Date.now() } = {}) {
  const url = normalizeMangaSiteLink(rawUrl);
  if (!url) return { ok:false, error:"أدخل رابط HTTPS عام صحيحاً؛ الروابط المحلية غير مسموحة." };
  const store = root();
  const list = Array.isArray(store[jid]) ? store[jid] : [];
  if (list.some((x) => x.url === url)) return { ok:false, error:"هذا الموقع مضاف بالفعل." };
  if (list.length >= MANGA_LINKS_MAX) return { ok:false, error:`الحد الأقصى ${MANGA_LINKS_MAX} رابطاً لكل مستخدم.` };
  const host = new URL(url).hostname;
  const entry = { id:`ml${now.toString(36)}${Math.random().toString(36).slice(2,7)}`, url, label:String(label || host).replace(/[<>\u0000-\u001f]/g, "").trim().slice(0,60) || host, addedAt:now };
  store[jid] = [...list, entry];
  global.db?.touch?.();
  return { ok:true, link:{ ...entry }, links:listMangaSiteLinks(jid) };
}

export function removeMangaSiteLink(jid, linkId) {
  const store = root();
  const list = Array.isArray(store[jid]) ? store[jid] : [];
  const kept = list.filter((x) => x.id !== String(linkId || ""));
  if (kept.length === list.length) return { ok:false, error:"لم أجد هذا الرابط." };
  store[jid] = kept;
  global.db?.touch?.();
  return { ok:true, links:kept.map((x) => ({ ...x })) };
}

export function resetMangaSiteLinksForTests() {
  if (global.db?.manga) delete global.db.manga.siteLinks;
}

