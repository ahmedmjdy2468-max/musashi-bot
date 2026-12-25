/**
 * 📡 MUSASHI BOT · core/mangaSourcesUser.js
 * مصادر شخصية يضيفها العضو بنفسه من ويب المانها:
 * - كل مصدر = مرآة متوافقة مع MangaDex API (نفس المسارات) بعنوان HTTPS يختاره العضو.
 * - حتى 50 مصدراً يضيفها كل عضو، بلا تكرار، مع فحص HTTPS وDNS ومنع العناوين الداخلية.
 * - اختبار المصدر قبل الإضافة (/ping) وتسجيل المُحوّل ديناميكياً في محرك المصادر.
 * التخزين: global.db.manga.userSources[jid] = [{id, baseUrl, label, addedAt}] — UltraDB بلا فقدان بيانات.
 */

import { parseManga } from "./mangadex.js";
import { registerCustomAdapter, clearCustomAdapters } from "./mangasources/index.js";
import { lookup } from "node:dns/promises";
import { isIP } from "node:net";
import https from "node:https";
import { isPrivateIp } from "../lib/downloads/safeDownload.js";

export const USER_SOURCES_MAX = 50;
export const REPO_SOURCES_MAX = 50;
const BASE_MAX_LEN = 120;
const TEST_TIMEOUT_MS = 8000;
let resolveHost = lookup;
let httpGet = requestPinnedHttpsGet;

// نفس محلّل safeDownload الكامل: ::ffff:7f00:1 و::7f00:1 وNAT64/6to4/Teredo
// تُحكم بالـIPv4 المضمّن، لا بشكل كتابتها (الفحص النصي السابق كان يُتجاوز).
function isPrivateAddress(address) {
  return isPrivateIp(String(address || "").replace(/^\[|\]$/g, ""));
}

async function assertPublicTarget(base) {
  const u = new URL(base);
  const host = u.hostname.toLowerCase().replace(/^\[|\]$/g, "").replace(/\.$/, "");
  if (u.username || u.password || /(^|\.)(localhost|local|internal|test)$/i.test(host)) throw new Error("MIRROR_HOST_BLOCKED");
  if (isIP(host)) {
    if (isPrivateAddress(host)) throw new Error("MIRROR_HOST_BLOCKED");
    return { address: host, family: isIP(host) };
  }
  const records = await resolveHost(host, { all: true, verbatim: true });
  if (!records.length || records.some((record) => isPrivateAddress(record.address))) throw new Error("MIRROR_HOST_BLOCKED");
  return records[0];
}

export function setMangaHostResolverForTests(resolver = lookup) {
  resolveHost = resolver;
}

export function setMangaHttpGetForTests(client = requestPinnedHttpsGet) {
  httpGet = client;
}

function requestPinnedHttpsGet(url, { target, timeoutMs = TEST_TIMEOUT_MS, maxBytes = 2 * 1024 * 1024, binary = false } = {}) {
  const parsed = new URL(url);
  const hostname = parsed.hostname.replace(/^\[|\]$/g, "");
  return new Promise((resolve, reject) => {
    const request = https.get(parsed, {
      timeout: timeoutMs,
      servername: isIP(hostname) ? undefined : hostname,
      lookup: (_host, _options, callback) => callback(null, target.address, target.family),
      headers: { Accept: "application/json, text/plain;q=0.9, */*;q=0.8", "User-Agent": "MUSASHI-Manga/1.0" },
    }, (response) => {
      const chunks = [];
      let size = 0;
      response.on("data", (chunk) => {
        size += chunk.length;
        if (size > maxBytes) { request.destroy(new Error("MIRROR_RESPONSE_TOO_LARGE")); return; }
        chunks.push(chunk);
      });
      response.on("end", () => { const buf = Buffer.concat(chunks); resolve({ status: response.statusCode || 0, body: binary ? buf : buf.toString("utf8") }); });
    });
    request.on("timeout", () => request.destroy(new Error("MIRROR_TIMEOUT")));
    request.on("error", reject);
  });
}

function sourcesRoot() {
  if (!global.db) global.db = {};
  if (!global.db.manga || typeof global.db.manga !== "object") global.db.manga = {};
  if (!global.db.manga.userSources || typeof global.db.manga.userSources !== "object") {
    global.db.manga.userSources = {};
  }
  return global.db.manga.userSources;
}

export function normalizeSourceBase(raw) {
  let s = String(raw || "").trim();
  if (!s) return null;
  if (!/^https:\/\//i.test(s)) return null;
  try {
    const u = new URL(s);
    if (u.username || u.password) return null;
    if (!u.hostname || u.hostname.length < 4) return null;
    if (u.pathname && u.pathname !== "/" && !/^\/[A-Za-z0-9\-_/]*$/.test(u.pathname)) return null;
    return `${u.origin}${u.pathname.replace(/\/+$/, "")}`;
  } catch {
    return null;
  }
}

export function hashSourceId(baseUrl) {
  const s = String(baseUrl || "");
  let h = 5381;
  for (let i = 0; i < s.length; i++) h = ((h << 5) + h + s.charCodeAt(i)) >>> 0;
  return `um${h.toString(36)}`;
}

export function listUserSources(jid) {
  const arr = sourcesRoot()[jid];
  return Array.isArray(arr) ? arr.map((s) => ({ ...s })) : [];
}

export function addUserSource(jid, rawBaseUrl, { now = Date.now() } = {}) {
  const base = normalizeSourceBase(rawBaseUrl);
  if (!base) return { ok: false, error: "عنوان المصدر يجب أن يكون رابط HTTPS صالحاً (مرآة متوافقة مع MangaDex API)." };
  const store = sourcesRoot();
  const arr = Array.isArray(store[jid]) ? store[jid] : [];
  if (arr.some((s) => s.baseUrl === base)) return { ok: false, error: "هذا المصدر مضاف عندك بالفعل." };
  if (arr.length >= USER_SOURCES_MAX) {
    return { ok: false, error: `الحد الأقصى ${USER_SOURCES_MAX} مصادر شخصية — احذف واحداً أولاً.` };
  }
  const entry = { id: hashSourceId(base), baseUrl: base, label: safeHost(base), addedAt: now };
  arr.push(entry);
  store[jid] = arr;
  global.db.touch?.();
  return { ok: true, source: { ...entry }, sources: arr.map((s) => ({ ...s })) };
}

function repoSourcesRoot() {
  if (!global.db) global.db = {};
  if (!global.db.manga || typeof global.db.manga !== "object") global.db.manga = {};
  if (!global.db.manga.repoSources || typeof global.db.manga.repoSources !== "object") {
    global.db.manga.repoSources = {};
  }
  return global.db.manga.repoSources;
}

export function listRepoSources(jid) {
  const arr = repoSourcesRoot()[jid];
  return Array.isArray(arr) ? arr.map((s) => ({ ...s })) : [];
}

export function addRepoSource(jid, rawBaseUrl, { label = "", lang = "all", repoUrl = "", now = Date.now() } = {}) {
  const base = normalizeSourceBase(rawBaseUrl);
  if (!base) return { ok: false, error: "عنوان المصدر غير صالح — يجب أن يكون HTTPS." };
  const store = repoSourcesRoot();
  const arr = Array.isArray(store[jid]) ? store[jid] : [];
  if (arr.some((s) => s.baseUrl === base)) return { ok: false, error: "هذا المصدر مفعّل عندك بالفعل." };
  if (arr.length >= REPO_SOURCES_MAX) {
    return { ok: false, error: `الحد الأقصى ${REPO_SOURCES_MAX} مصادر من المستودعات — عطّل واحدًا أولًا.` };
  }
  const entry = { id: hashSourceId(base), baseUrl: base, label, lang, repoUrl, addedAt: now };
  arr.push(entry);
  store[jid] = arr;
  global.db.touch?.();
  return { ok: true, source: { ...entry }, repoSources: arr.map((s) => ({ ...s })) };
}

export function removeRepoSource(jid, sourceId) {
  const store = repoSourcesRoot();
  const arr = Array.isArray(store[jid]) ? store[jid] : [];
  const idx = arr.findIndex((s) => s.id === String(sourceId || ""));
  if (idx < 0) return { ok: false, error: "لم أجد هذا المصدر المفعّل في قائمتك." };
  const [removed] = arr.splice(idx, 1);
  store[jid] = arr;
  global.db.touch?.();
  return { ok: true, removed: { ...removed }, repoSources: arr.map((s) => ({ ...s })) };
}

export function removeUserSource(jid, sourceId) {
  const store = sourcesRoot();
  const arr = Array.isArray(store[jid]) ? store[jid] : [];
  const idx = arr.findIndex((s) => s.id === String(sourceId || ""));
  if (idx < 0) return { ok: false, error: "لم أجد هذا المصدر في قائمتك." };
  const [removed] = arr.splice(idx, 1);
  store[jid] = arr;
  global.db.touch?.();
  return { ok: true, removed: { ...removed }, sources: arr.map((s) => ({ ...s })) };
}

function safeHost(base) {
  try { return new URL(base).hostname; } catch { return "مصدر"; }
}

export async function testSource(rawBaseUrl) {
  const base = normalizeSourceBase(rawBaseUrl);
  if (!base) return { ok: false, error: "عنوان غير صالح — يجب أن يكون رابط HTTPS." };
  const started = Date.now();
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TEST_TIMEOUT_MS);
  try {
    const target = await assertPublicTarget(base);
    const res = await httpGet(`${base}/ping`, { target, timeoutMs: TEST_TIMEOUT_MS });
    if (res.status >= 300 && res.status < 400) return { ok: false, error: "تحويلات المصدر غير مسموحة لأسباب أمنية." };
    const text = String(res.body || "").trim().toLowerCase();
    if (res.status < 200 || res.status >= 300) return { ok: false, error: `المصدر رد بحالة HTTP ${res.status}.` };
    if (text && !text.includes("pong")) return { ok: false, error: "الاستجابة ليست من نقطة MangaDex API متوافقة." };
    return { ok: true, latencyMs: Date.now() - started, baseUrl: base, label: safeHost(base) };
  } catch (e) {
    return { ok: false, error: e?.name === "AbortError" ? "انتهت مهلة الاتصال بالمصدر." : "تعذّر الاتصال بالمصدر." };
  } finally {
    clearTimeout(timer);
  }
}

let lastMirrorCall = 0;

async function mirrorGet(base, path, params = {}) {
  const gap = Date.now() - lastMirrorCall;
  if (gap < 250) await new Promise((r) => setTimeout(r, 250 - gap));
  lastMirrorCall = Date.now();
  const qs = params instanceof URLSearchParams ? params.toString() : new URLSearchParams(params).toString();
  const url = `${base}${path}${qs ? `?${qs}` : ""}`;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 15000);
  try {
    const target = await assertPublicTarget(base);
    const res = await httpGet(url, { target, timeoutMs: 15000 });
    if (res.status >= 300 && res.status < 400) throw new Error("MIRROR_REDIRECT_BLOCKED");
    if (res.status < 200 || res.status >= 300) throw new Error(`MIRROR_HTTP_${res.status}`);
    return JSON.parse(res.body);
  } finally {
    clearTimeout(timer);
  }
}

function mirrorChapterOf(item) {
  const a = item?.attributes || {};
  if (a.externalUrl) return null;
  return {
    id: item.id,
    key: a.chapter != null ? `ch:${a.chapter}` : `id:${item.id}`,
    chapter: a.chapter != null ? String(a.chapter) : null,
    title: (a.title || "").trim(),
    pages: Number(a.pages || 0),
    lang: a.translatedLanguage || "",
    langRank: a.translatedLanguage === "ar" ? 0 : 1,
    publishAt: a.publishAt || "",
  };
}

export function buildMirrorAdapter(baseUrl, label = "") {
  const base = normalizeSourceBase(baseUrl);
  if (!base) throw new Error("MIRROR_BASE_INVALID");
  const id = hashSourceId(base);
  return {
    id,
    label: label || safeHost(base),
    kind: "api",
    official: false,
    reading: "full",
    search: async (q, { limit = 6 } = {}) => {
      const json = await mirrorGet(base, "/manga", {
        title: String(q).slice(0, 80),
        limit: String(limit),
        "includes[]": "cover_art",
        "contentRating[]": "safe",
        hasAvailableChapters: "true",
      });
      return (json.data || []).map(parseManga);
    },
    details: async (ref) => {
      const uuid = String(ref).replace(new RegExp(`^${id}:`), "");
      const json = await mirrorGet(base, `/manga/${encodeURIComponent(uuid)}`, { "includes[]": "cover_art" });
      return json?.data ? parseManga(json.data) : null;
    },
    chapters: async (ref) => {
      const uuid = String(ref).replace(new RegExp(`^${id}:`), "");
      const feedParams = new URLSearchParams();
      feedParams.append("limit", "500");
      feedParams.append("order[chapter]", "desc");
      feedParams.append("contentRating[]", "safe");
      feedParams.append("translatedLanguage[]", "ar");
      feedParams.append("translatedLanguage[]", "en");
      const json = await mirrorGet(base, `/manga/${encodeURIComponent(uuid)}/feed`, feedParams);
      const out = [];
      for (const item of json.data || []) {
        const ch = mirrorChapterOf(item);
        if (!ch) continue;
        const existing = out.findIndex((c) => c.key === ch.key);
        if (existing >= 0) {
          if (ch.langRank < out[existing].langRank) out[existing] = ch;
          continue;
        }
        out.push(ch);
      }
      return out;
    },
    chapterPages: async (chapterRef) => {
      const cid = String(chapterRef).replace(new RegExp(`^${id}:`), "");
      const json = await mirrorGet(base, `/at-home/server/${encodeURIComponent(cid)}`);
      const h = json?.chapter || {};
      // baseUrl يأتي من المرآة نفسها: لا نقبل إلا HTTPS بلا بيانات دخول،
      // وإلا صارت روابط الصفحات بوابة لعناوين داخلية/غير آمنة في القارئ.
      let pageBase = "";
      try {
        const u = new URL(String(json?.baseUrl || ""));
        const ph = u.hostname.toLowerCase().replace(/^\[|\]$/g, "").replace(/\.$/, "");
        const literalPrivate = isIP(ph) ? isPrivateAddress(ph)
          : ph === "localhost" || ph.endsWith(".localhost") || ph.endsWith(".local") || ph.endsWith(".internal");
        if (u.protocol === "https:" && !u.username && !u.password && !literalPrivate)
          pageBase = u.href.replace(/\/+$/, "");
      } catch {}
      if (!pageBase || !Array.isArray(h.data) || !h.data.length) throw new Error("NO_PAGES");
      return { baseUrl: pageBase, hash: h.hash, pages: h.data.map((f) => `${pageBase}/data/${encodeURIComponent(h.hash)}/${encodeURIComponent(f)}`) };
    },
    fetchImageBuffer: async (url) => {
      const gap = Date.now() - lastMirrorCall;
      if (gap < 250) await new Promise((r) => setTimeout(r, 250 - gap));
      lastMirrorCall = Date.now();
      // نفس طبقة الاتصال الآمن لباقي طلبات المرآة: HTTPS فقط، فحص DNS
      // ضد العناوين الخاصة وتثبيت IP، بلا تحويلات، مهلة وسقف حجم.
      // fetch المباشر السابق كان يتجاوزها كلها برابط تتحكم فيه المرآة.
      let parsed;
      try { parsed = new URL(String(url || "")); } catch { throw new Error("IMAGE_URL_INVALID"); }
      if (parsed.protocol !== "https:" || parsed.username || parsed.password) throw new Error("IMAGE_URL_INVALID");
      const target = await assertPublicTarget(parsed.href);
      const res = await httpGet(parsed.href, { target, timeoutMs: 30000, maxBytes: 25 * 1024 * 1024, binary: true });
      if (res.status >= 300 && res.status < 400) throw new Error("IMAGE_REDIRECT_BLOCKED");
      if (res.status < 200 || res.status >= 300) throw new Error(`IMAGE_HTTP_${res.status}`);
      return Buffer.isBuffer(res.body) ? res.body : Buffer.from(String(res.body || ""), "binary");
    },
    officialUrl: (ref) => `${base}/title/${String(ref).replace(new RegExp(`^${id}:`), "")}`,
  };
}

const registered = new Map();

/** يسجّل مُحوّلات كل المصادر الشخصية المحفوظة في UltraDB (يُستدعى قبل أي بحث). */
export function syncUserAdapters() {
  const store = sourcesRoot();
  const repoStore = repoSourcesRoot();
  let added = 0;
  for (const arr of [...Object.values(store), ...Object.values(repoStore)]) {
    if (!Array.isArray(arr)) continue;
    for (const s of arr) {
      if (!s?.baseUrl || registered.has(s.id)) continue;
      try {
        registerCustomAdapter(buildMirrorAdapter(s.baseUrl, s.label));
        registered.set(s.id, s.baseUrl);
        added++;
      } catch {}
    }
  }
  return { registered: registered.size, added };
}

export function unregisterCustomAdapters() {
  clearCustomAdapters();
  registered.clear();
}

export function resetMangaSourcesUserForTests() {
  unregisterCustomAdapters();
  resolveHost = lookup;
  httpGet = requestPinnedHttpsGet;
  if (global.db?.manga) {
    delete global.db.manga.userSources;
    delete global.db.manga.repoSources;
  }
}
