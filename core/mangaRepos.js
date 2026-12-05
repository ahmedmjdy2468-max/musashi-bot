/**
 * 📦 MUSASHI BOT · core/mangaRepos.js
 * مستودعات المصادر بنمط تاتشيومي (Tachiyomi extension repos):
 * - العضو يضيف مستودعاته بنفسه (نفس روابط تاتشيومي).
 * - الجلب: <base>/index.min.json (فهرس الإضافات القياسي) مع تخزين مؤقت 10 دقائق.
 * - استعراض مصادر تاتشيومي (بحث + لغة). التفعيل يتطلب مرآة MangaDex API فقط.
 *   لإضافة مانجا بحرية بلا MangaDex استخدم core/mangaFreeRepos.js (مستودعات حرة).
 * - المصادر الموسومة 18+ تُمنع من التفعيل (سياسة المحتوى الآمن فقط).
 * التخزين: global.db.manga.userRepos[jid] = [{id,url,name,addedAt}] — UltraDB.
 */

import {
  addRepoSource,
  removeRepoSource,
  listRepoSources,
  testSource,
} from "./mangaSourcesUser.js";

export const USER_REPOS_MAX = 50;
// تم تقليلها من 10000 إلى 8000: أطول مسار repo_enable = فهرس (8ث) + ping (8ث) ≈ 16ث
// حتى لا يقطع بروكسي الاستضافة الطلب الطويل (كان يرجع HTML فيظهر «رد غير صالح»).
export const REPO_INDEX_TIMEOUT_MS = 8000;
export const REPO_INDEX_TTL_MS = 10 * 60 * 1000;
export const REPO_BROWSE_LIMIT = 60;

export const DEFAULT_REPOS = [];

const LANG_NAMES = {
  ar: "عربي",
  en: "إنجليزي",
  all: "متعدد",
  ja: "ياباني",
  ko: "كوري",
  zh: "صيني",
  "zh-hans": "صيني مبسّط",
  pt: "برتغالي",
  "pt-br": "برتغالي",
  es: "إسباني",
  fr: "فرنسي",
  id: "إندونيسي",
  ru: "روسي",
  tr: "تركي",
  vi: "فيتنامي",
  th: "تايلاندي",
};

const repoCache = new Map();

function reposRoot() {
  if (!global.db) global.db = {};
  if (!global.db.manga || typeof global.db.manga !== "object") global.db.manga = {};
  if (!global.db.manga.userRepos || typeof global.db.manga.userRepos !== "object") {
    global.db.manga.userRepos = {};
  }
  return global.db.manga.userRepos;
}

function hashRepoId(url) {
  const s = String(url || "");
  let h = 5381;
  for (let i = 0; i < s.length; i++) h = ((h << 5) + h + s.charCodeAt(i)) >>> 0;
  return `mr${h.toString(36)}`;
}

export function normalizeRepoUrl(raw) {
  let s = String(raw || "").trim();
  if (!s) return null;
  if (!/^https:\/\//i.test(s)) return null;
  try {
    const u = new URL(s);
    if (!u.hostname || u.hostname.length < 4) return null;
    if (u.pathname && u.pathname !== "/" && !/^\/[A-Za-z0-9\-_./]*$/.test(u.pathname)) return null;
    let path = u.pathname.replace(/\/+$/, "");
    path = path.replace(/\/index(\.min)?\.json$/i, "");
    return `${u.origin}${path}`;
  } catch {
    return null;
  }
}

export function listRepos(jid) {
  const mine = reposRoot()[jid];
  const userRepos = Array.isArray(mine)
    ? mine.map((r) => ({ ...r, builtin: false }))
    : [];
  return userRepos;
}

export function findRepo(jid, repoRef) {
  const ref = String(repoRef || "").trim();
  if (!ref) return null;
  return listRepos(jid).find((r) => r.id === ref || r.url === ref) || null;
}

export function addUserRepo(jid, rawUrl, { now = Date.now() } = {}) {
  const url = normalizeRepoUrl(rawUrl);
  if (!url) return { ok: false, error: "رابط المستودع يجب أن يكون HTTPS صالحًا (نفس روابط مستودعات تاتشيومي)." };
  const store = reposRoot();
  const arr = Array.isArray(store[jid]) ? store[jid] : [];
  if (arr.some((r) => r.url === url) || DEFAULT_REPOS.some((r) => r.url === url)) {
    return { ok: false, error: "هذا المستودع مضاف عندك بالفعل." };
  }
  if (arr.length >= USER_REPOS_MAX) {
    return { ok: false, error: `الحد الأقصى ${USER_REPOS_MAX} مستودعات شخصية — احذف واحدًا أولًا.` };
  }
  const entry = { id: hashRepoId(url), url, name: safeHost(url), addedAt: now };
  arr.push(entry);
  store[jid] = arr;
  global.db.touch?.();
  return { ok: true, repo: { ...entry }, repos: listRepos(jid) };
}

export function removeUserRepo(jid, repoRef) {
  const url = normalizeRepoUrl(repoRef);
  const store = reposRoot();
  const arr = Array.isArray(store[jid]) ? store[jid] : [];
  const idx = arr.findIndex((r) => r.id === String(repoRef || "") || (url && r.url === url));
  if (idx < 0) return { ok: false, error: "لم أجد هذا المستودع في قائمتك." };
  const [removed] = arr.splice(idx, 1);
  store[jid] = arr;
  global.db.touch?.();
  return { ok: true, removed: { ...removed }, repos: listRepos(jid) };
}

function indexUrlFor(repoUrl) {
  return `${repoUrl}/index.min.json`;
}

export function resetMangaReposForTests() {
  repoCache.clear();
}

function parseIndexData(data) {
  if (Array.isArray(data)) return data;
  const exts = data?.extensionList?.extensions;
  if (!Array.isArray(exts)) return null;
  return exts.map((ext) => {
    const sources = (Array.isArray(ext.sources) ? ext.sources : []).map((s) => ({
      name: String(s?.name || ext.name || "مصدر"),
      id: String(s?.id || ""),
      baseUrl: String(s?.homeUrl || ""),
      lang: String(s?.language || "all").toLowerCase(),
    }));
    return {
      name: String(ext.name || "إضافة"),
      pkg: String(ext.packageName || ""),
      lang: String(sources[0]?.lang || "all"),
      nsfw: ext.contentWarning && ext.contentWarning !== "CONTENT_WARNING_SAFE" ? 1 : 0,
      sources,
    };
  });
}

async function fetchJsonCandidate(url) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), REPO_INDEX_TIMEOUT_MS);
  try {
    const res = await fetch(url, { signal: controller.signal });
    if (!res.ok) return { ok: false, status: res.status };
    const text = await res.text();
    try {
      return { ok: true, data: JSON.parse(text) };
    } catch {
      return { ok: false, status: 0 };
    }
  } catch (e) {
    return { ok: false, abort: e?.name === "AbortError" };
  } finally {
    clearTimeout(timer);
  }
}

export async function fetchRepoIndex(repoUrl, { now = Date.now() } = {}) {
  const base = normalizeRepoUrl(repoUrl);
  if (!base) return { ok: false, error: "رابط مستودع غير صالح — يجب أن يكون HTTPS." };
  const hit = repoCache.get(base);
  if (hit && now - hit.at < REPO_INDEX_TTL_MS) return { ok: true, entries: hit.entries, cached: true };
  // جلب الملفين بالتوازي بدل تسلسلياً — سقف الزمن 8 ثوانٍ بدل 20
  const [primary, fallback] = await Promise.all([
    fetchJsonCandidate(`${base}/index.json`),
    fetchJsonCandidate(`${base}/index.min.json`),
  ]);
  let parsed = null;
  let lastStatus = 0;
  let aborted = false;
  for (const r of [primary, fallback]) {
    if (!parsed && r.ok) {
      const candidate = parseIndexData(r.data);
      if (Array.isArray(candidate) && candidate.length) { parsed = candidate; break; }
    } else if (!r.ok) {
      if (r.abort) aborted = true;
      else lastStatus = r.status;
    }
  }
  if (!parsed) {
    if (aborted) return { ok: false, error: "انتهت مهلة جلب فهرس المستودع." };
    if (lastStatus) return { ok: false, error: `المستودع رد بحالة HTTP ${lastStatus}.` };
    return { ok: false, error: "تعذّر الوصول إلى فهرس المستودع." };
  }
  repoCache.set(base, { at: now, entries: parsed });
  return { ok: true, entries: parsed };
}

/** يدمج مصادر كل المستودعات (الجاهزة + الخاصة) ويصفيها بالبحث واللغة. */
export async function browseRepoSources(jid, { q = "", lang = "", limit = REPO_BROWSE_LIMIT, repoFilter = "" } = {}) {
  let repos = listRepos(jid);
  if (repoFilter) repos = repos.filter((r) => r.id === repoFilter || r.url === repoFilter);
  const needle = String(q || "").trim().toLowerCase();
  const langKey = String(lang || "").trim().toLowerCase();
  const seen = new Set();
  const items = [];
  for (const repo of repos) {
    const idx = await fetchRepoIndex(repo.url);
    if (!idx.ok) continue;
    for (const ext of idx.entries) {
      if (!ext || !Array.isArray(ext.sources)) continue;
      for (const src of ext.sources) {
        if (!src?.baseUrl || !/^https:\/\//i.test(src.baseUrl)) continue;
        const key = `${src.id || ""}|${src.baseUrl}`;
        if (seen.has(key)) continue;
        seen.add(key);
        const name = String(src.name || ext.name || "مصدر").trim();
        if (needle && !name.toLowerCase().includes(needle) && !String(ext.name || "").toLowerCase().includes(needle)) continue;
        const srcLang = String(src.lang || ext.lang || "all").toLowerCase();
        if (langKey && langKey !== "all" && srcLang !== langKey) continue;
        items.push({
          repoId: repo.id,
          repoUrl: repo.url,
          repoName: repo.name,
          pkg: String(ext.pkg || ""),
          extName: String(ext.name || ""),
          lang: srcLang,
          langName: LANG_NAMES[srcLang] || srcLang,
          nsfw: Number(ext.nsfw) === 1,
          baseUrl: String(src.baseUrl),
          label: name,
        });
      }
    }
  }
  items.sort((a, b) => {
    if (a.lang === "ar" && b.lang !== "ar") return -1;
    if (b.lang === "ar" && a.lang !== "ar") return 1;
    return a.label.localeCompare(b.label, "ar");
  });
  return { ok: true, total: items.length, items: items.slice(0, Math.max(1, Math.min(200, Number(limit) || REPO_BROWSE_LIMIT))) };
}

/** تفعيل مصدر من مستودع: فحص 18+ ثم اختبار توافق API ثم حفظه كمصدر مفعّل. */
export async function enableRepoSource(jid, { repoUrl, baseUrl, label }, { now = Date.now() } = {}) {
  const idx = await fetchRepoIndex(repoUrl);
  if (!idx.ok) return { ok: false, error: idx.error };
  let match = null;
  for (const ext of idx.entries) {
    if (!ext || !Array.isArray(ext.sources)) continue;
    const hit = ext.sources.find((s) => s && String(s.baseUrl || "") === String(baseUrl || ""));
    if (hit) {
      match = { ...hit, extNsfw: Number(ext.nsfw) === 1, extName: ext.name };
      break;
    }
  }
  if (!match) return { ok: false, error: "لم أجد هذا المصدر في فهرس المستودع — حدّث المستودع وأعد المحاولة." };
  if (match.extNsfw) return { ok: false, error: "المصادر الموسومة 18+ غير مسموح تفعيلها في البوت." };
  const ping = await testSource(match.baseUrl);
  if (!ping.ok) {
    return {
      ok: false,
      error: `هذا المصدر من تاتشايومي يحتاج مرآة MangaDex API. البديل الفوري: ابحث مباشرة في تبويب البحث — المصدر الحر «ناتو مانجا» يعمل بلا MangaDex بقراءة كاملة. ولإضافة أي مانجا بحرية استخدم تبويب «مستودعاتي» (مستودع JSON حر) — لا يعتمد على MangaDex. التفاصيل: ${ping.error}`,
    };
  }
  const saved = addRepoSource(jid, match.baseUrl, {
    label: String(label || match.name || match.extName || safeHost(match.baseUrl)),
    lang: String(match.lang || "all"),
    repoUrl: String(repoUrl || ""),
    now,
  });
  if (!saved.ok) return saved;
  return { ok: true, source: saved.source, repoSources: saved.repoSources, latencyMs: ping.latencyMs };
}

export function disableRepoSource(jid, sourceId) {
  return removeRepoSource(jid, sourceId);
}

export { listRepoSources };

function safeHost(base) {
  try { return new URL(base).hostname; } catch { return "مستودع"; }
}
