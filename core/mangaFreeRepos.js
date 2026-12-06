/**
 * 🏪 MUSASHI BOT · core/mangaFreeRepos.js
 * مستودعات موساشي الحرة — نظام إضافي بالكامل (لا يلمس MangaDكس ولا مستودعات تاتشيومي):
 * - العضو يضيف أي مستودع خاص به بصيغة JSON بسيطة (يُستضاف في أي مكان: GitHub raw، أي موقع HTTPS، ...).
 * - صيغة المستودع (مرنة — بلا MangaDex):
 *   {
 *     "name": "اسم المستودع",
 *     "manga": [   // أو items / series / works
 *       { "id": "slug", "title": "عنوان", "cover": "https://...",
 *         "chapters": [ { "number": "1", "pages": ["https://.../p1.jpg"] } ] }
 *         // pages أو images — روابط HTTPS لصور الصفحات
 *     ]
 *   }
 * - حقل format اختياري. لا يعتمد على MangaDex إطلاقاً.
 * - حماية: HTTPS فقط، حجب المضيفين المحليين/الخاصين (SSRF)، مهلة 10 ثوانٍ، حد حجم 3MB،
 *   500 عمل كحد أقصى، 400 فصل للعمل، 2000 صفحة للفصل، وذاكرة مؤقتة 10 دقائق.
 * - التخزين: global.db.manga.freeRepos[jid] = [{id,url,name,addedAt}] — UltraDB.
 */

export const FREE_REPOS_MAX = 50;
export const FREE_FETCH_TIMEOUT_MS = 10000;
export const FREE_CACHE_TTL_MS = 10 * 60 * 1000;
export const FREE_REPO_MAX_BYTES = 3 * 1024 * 1024;
export const FREE_MANGA_MAX = 500;
export const FREE_CHAPTERS_MAX = 400;
export const FREE_PAGES_MAX = 2000;
export const FREE_REPO_FORMAT = "musashi-manga-repo";

const INDEX_SLUG_RE = /^[A-Za-z0-9_-]{1,80}$/;
const freeCache = new Map();

function freeReposRoot() {
  if (!global.db) global.db = {};
  if (!global.db.manga || typeof global.db.manga !== "object") global.db.manga = {};
  if (!global.db.manga.freeRepos || typeof global.db.manga.freeRepos !== "object") {
    global.db.manga.freeRepos = {};
  }
  return global.db.manga.freeRepos;
}

function hashFreeRepoId(url) {
  const s = String(url || "");
  let h = 5381;
  for (let i = 0; i < s.length; i++) h = ((h << 5) + h + s.charCodeAt(i)) >>> 0;
  return `fr${h.toString(36)}`;
}

function safeHost(url) {
  try { return new URL(url).hostname; } catch { return "مستودع"; }
}

function isBlockedHost(hostname) {
  const h = String(hostname || "").toLowerCase().replace(/\.$/, "");
  if (!h || h.length < 4) return true;
  if (h === "localhost" || h.endsWith(".localhost") || h.endsWith(".local") || h.endsWith(".internal")) return true;
  if (h === "0.0.0.0" || h === "::1" || h === "[::1]") return true;
  // عناوين IPv4 — حجب الخاص/المحلي/الوِرد
  const v4 = h.match(/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/);
  if (v4) {
    const [a, b] = [Number(v4[1]), Number(v4[2])];
    if (a === 0 || a === 10 || a === 127) return true;
    if (a === 169 && b === 254) return true;
    if (a === 172 && b >= 16 && b <= 31) return true;
    if (a === 192 && b === 168) return true;
    if (a === 100 && b >= 64 && b <= 127) return true;
    if (a >= 224) return true; // multicast/reserved
    return false;
  }
  // عناوين IPv6 بين أقواس
  const v6 = h.replace(/^\[|\]$/g, "");
  if (v6.includes(":")) {
    const low = v6.toLowerCase();
    if (low === "::1" || low === "::" || low.startsWith("fc") || low.startsWith("fd") || low.startsWith("fe80")) return true;
  }
  return false;
}

/** تطبيع رابط المستودع الحر: HTTPS فقط + حجب المضيفين الخاصين — null إن كان مرفوضًا. */
export function normalizeFreeRepoUrl(raw) {
  let s = String(raw || "").trim();
  if (!s) return null;
  // لصق رابط صفحة GitHub (blob/raw) — حوّله تلقائياً إلى رابط الملف الخام
  s = s.replace(
    /^https?:\/\/(?:www\.)?github\.com\/([^/\s]+)\/([^/\s]+)\/(?:blob|raw)\/([^/\s]+)\/(.+)$/i,
    "https://raw.githubusercontent.com/$1/$2/$3/$4",
  );
  // بلا بروتوكول (مثل raw.githubusercontent.com/.../repo.json) — أضف https تلقائياً
  if (!/^https?:\/\//i.test(s)) {
    if (/^[a-z0-9][a-z0-9.-]*\.[a-z]{2,}(?:\/|$)/i.test(s)) s = "https://" + s;
    else return null;
  }
  if (!/^https:\/\//i.test(s)) return null;
  try {
    const u = new URL(s);
    if (u.username || u.password) return null;
    if (isBlockedHost(u.hostname)) return null;
    if (u.pathname && u.pathname !== "/" && !/^\/[A-Za-z0-9\-_./%]*$/.test(u.pathname)) return null;
    return `${u.origin}${u.pathname.replace(/\/+$/, "")}${u.search || ""}`;
  } catch {
    return null;
  }
}

function cleanField(v, maxLen) {
  return String(v ?? "").replace(/[\u0000-\u001f<>]/g, "").trim().slice(0, maxLen);
}

function httpsUrl(v, maxLen) {
  const s = cleanField(v, maxLen);
  return /^https:\/\/\S+$/i.test(s) ? s : null;
}

function slugifyId(raw, fallbackIndex) {
  let s = String(raw || "")
    .trim()
    .toLowerCase()
    .replace(/\s+/g, "-")
    .replace(/[^a-z0-9_-]/g, "")
    .slice(0, 80);
  if (!s || !INDEX_SLUG_RE.test(s)) s = `item-${fallbackIndex + 1}`;
  return s;
}

function extractPages(c) {
  // Accept: pages[], images[], image[], urls[], or single page/image string
  const candidates = [];
  if (Array.isArray(c.pages)) candidates.push(...c.pages);
  if (Array.isArray(c.images)) candidates.push(...c.images);
  if (Array.isArray(c.image)) candidates.push(...c.image);
  if (Array.isArray(c.urls)) candidates.push(...c.urls);
  if (typeof c.page === "string") candidates.push(c.page);
  if (typeof c.image === "string") candidates.push(c.image);
  if (typeof c.url === "string") candidates.push(c.url);
  const pages = [];
  for (const p of candidates.slice(0, FREE_PAGES_MAX)) {
    const u = httpsUrl(p, 500);
    if (u) pages.push(u);
  }
  return pages;
}

function normalizeFreeDoc(doc) {
  if (!doc || typeof doc !== "object" || Array.isArray(doc)) {
    return { ok: false, error: "ملف المستودع يجب أن يكون كائن JSON صالحًا." };
  }
  // format اختياري — إن وُجد نقبله إن كان musashi أو generic/open
  if (doc.format !== undefined) {
    const fmt = String(doc.format).toLowerCase();
    const allowed = new Set([
      FREE_REPO_FORMAT.toLowerCase(),
      "musashi",
      "open",
      "generic",
      "manga-repo",
      "manga",
    ]);
    if (!allowed.has(fmt)) {
      return {
        ok: false,
        error: `صيغة المستودع "${doc.format}" غير معروفة. احذف حقل format أو ضع "${FREE_REPO_FORMAT}".`,
      };
    }
  }
  // Accept manga | items | series | works | data
  const rawList =
    (Array.isArray(doc.manga) && doc.manga) ||
    (Array.isArray(doc.items) && doc.items) ||
    (Array.isArray(doc.series) && doc.series) ||
    (Array.isArray(doc.works) && doc.works) ||
    (Array.isArray(doc.data) && doc.data) ||
    null;
  if (!rawList || !rawList.length) {
    return {
      ok: false,
      error: "المستودع لا يحتوي قائمة أعمال — استخدم المفتاح manga أو items أو series مع مصفوفة أعمال.",
    };
  }
  if (rawList.length > FREE_MANGA_MAX) {
    return { ok: false, error: `المستودع يتجاوز الحد الأقصى ${FREE_MANGA_MAX} عمل.` };
  }
  const manga = [];
  const seen = new Set();
  rawList.forEach((m, idx) => {
    if (!m || typeof m !== "object") return;
    const title = cleanField(m.title || m.name || m.mangaTitle, 120);
    if (!title) return;
    let id = cleanField(m.id || m.slug || m.key, 80);
    if (!id || !INDEX_SLUG_RE.test(id)) id = slugifyId(title, idx);
    if (seen.has(id)) id = slugifyId(`${id}-${idx + 1}`, idx);
    seen.add(id);

    const chapters = [];
    const rawChapters = Array.isArray(m.chapters)
      ? m.chapters
      : Array.isArray(m.vols)
        ? m.vols
        : Array.isArray(m.episodes)
          ? m.episodes
          : [];
    rawChapters.slice(0, FREE_CHAPTERS_MAX).forEach((c, cIdx) => {
      if (!c || typeof c !== "object") return;
      const number =
        cleanField(c.number ?? c.num ?? c.chapter ?? c.ch ?? c.id ?? String(cIdx + 1), 20) ||
        String(cIdx + 1);
      const pages = extractPages(c);
      if (!pages.length) return;
      chapters.push({
        number,
        title: cleanField(c.title || c.name || `فصل ${number}`, 100),
        pages,
      });
    });
    if (!chapters.length) return;
    manga.push({
      id,
      title,
      author: cleanField(m.author || m.artist || "", 80),
      cover: httpsUrl(m.cover || m.coverUrl || m.thumbnail || m.thumb, 300) || "",
      description: cleanField(m.description || m.desc || m.summary || "", 500),
      tags: (Array.isArray(m.tags) ? m.tags : Array.isArray(m.genres) ? m.genres : [])
        .slice(0, 12)
        .map((t) => cleanField(t, 24))
        .filter(Boolean),
      chapters,
    });
  });
  if (!manga.length) {
    return {
      ok: false,
      error:
        "لا يوجد عمل صالح — كل عمل يحتاج: عنوان (title) + فصل واحد على الأقل فيه صفحات صور HTTPS (pages أو images).",
    };
  }
  return {
    ok: true,
    name: cleanField(doc.name || doc.title || doc.repoName, 60) || "",
    manga,
  };
}

async function defaultFetchText(url) {
  const res = await fetch(url, {
    signal: AbortSignal.timeout(FREE_FETCH_TIMEOUT_MS),
    redirect: "follow",
    headers: { "Accept": "application/json" },
  });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const len = Number(res.headers.get("content-length") || 0);
  if (len > FREE_REPO_MAX_BYTES) throw new Error("too-large");
  const text = await res.text();
  if (Buffer.byteLength(text, "utf8") > FREE_REPO_MAX_BYTES) throw new Error("too-large");
  return text;
}

/** جلب + تحقّق مستودع حر. fetchImpl قابل للحقن للاختبارات (بلا شبكة). */
export async function fetchFreeRepoDoc(url, { fetchImpl = defaultFetchText } = {}) {
  let text;
  const host = safeHost(url);
  try {
    text = await fetchImpl(url);
  } catch (e) {
    const msg = String(e?.message || "");
    const cause = String(e?.cause?.code || e?.code || e?.cause?.message || "");
    if (msg === "too-large") return { ok: false, error: `حجم المستودع يتجاوز الحد الأقصى (${Math.round(FREE_REPO_MAX_BYTES / 1048576)}MB).` };
    if (/abort|timeout/i.test(msg)) return { ok: false, error: "انتهت مهلة جلب المستودع — تأكد أن الرابط يعمل." };
    if (/ENOTFOUND|EAI_AGAIN/i.test(cause)) return { ok: false, error: `لم أستطع الوصول إلى ${host} — تعذّر حل عنوان الموقع. تأكد أن الرابط مكتوب صحيحاً.` };
    if (/ECONNREFUSED/i.test(cause)) return { ok: false, error: `الموقع ${host} رفض الاتصال — قد يكون معطلاً أو يحجب السيرفرات.` };
    if (/CERT/i.test(cause)) return { ok: false, error: `شهادة الأمان (HTTPS) في ${host} غير سليمة.` };
    if (/^HTTP 404\b/i.test(msg)) return { ok: false, error: "الملف غير موجود عند هذا الرابط (404) — تأكد أن الرابط يشير إلى ملف المستودع .json مباشرة وليس صفحة ويب." };
    if (/^HTTP 403\b/i.test(msg)) return { ok: false, error: `الموقع ${host} رفض الطلب (403) — قد يكون محمياً أو يحجب السيرفرات.` };
    if (/^HTTP 5\d\d\b/i.test(msg)) return { ok: false, error: `الموقع ${host} يعطي عطلاً مؤقتاً (${msg.replace(/^HTTP /, "")}) — أعد المحاولة بعد قليل.` };
    return { ok: false, error: `تعذّر الوصول إلى ${host} — تأكد أن الرابط HTTPS عام وصحيح ويعمل من المتصفح.` };
  }
  let json;
  try {
    json = JSON.parse(String(text).replace(/^\uFEFF/, "").trimStart());
  } catch {
    const head = String(text).trimStart().slice(0, 60).toLowerCase();
    if (head.startsWith("<") || /<html|<!doctype/i.test(head)) {
      return { ok: false, error: "هذا الرابط يُعيد صفحة ويب (HTML) وليس ملف مستودع — استخدم رابط ملف .json مباشرة (في GitHub استخدم زر Raw)." };
    }
    return { ok: false, error: "الرابط لا يُعيد JSON صالحًا — تأكد من صيغة مستودع موساشي (name + manga[])." };
  }
  return normalizeFreeDoc(json);
}

/** فحص مستودع حر (اسم + عدد الأعمال) — يُستخدم قبل الإضافة وأمر .مستودع فحص. */
export async function testFreeRepo(rawUrl, opts = {}) {
  const url = normalizeFreeRepoUrl(rawUrl);
  if (!url) return { ok: false, error: "رابط المستودع يجب أن يكون HTTPS عامًا صالحًا (يُرفض المحلي والخاص)." };
  const doc = await fetchFreeRepoDoc(url, opts);
  if (!doc.ok) return doc;
  return { ok: true, url, name: doc.name || safeHost(url), count: doc.manga.length };
}

export function listFreeRepos(jid) {
  const mine = freeReposRoot()[jid];
  return Array.isArray(mine) ? mine.map((r) => ({ ...r })) : [];
}

function findFreeRepoGlobal(repoRef) {
  const ref = String(repoRef || "").trim();
  if (!ref) return null;
  const root = freeReposRoot();
  for (const arr of Object.values(root)) {
    if (!Array.isArray(arr)) continue;
    const hit = arr.find((r) => r && (r.id === ref || r.url === ref));
    if (hit) return hit;
  }
  return null;
}

function cachedDoc(url) {
  const hit = freeCache.get(url);
  if (hit && Date.now() - hit.at < FREE_CACHE_TTL_MS) return hit.doc;
  return null;
}

async function loadFreeDoc(url, opts = {}) {
  const hit = cachedDoc(url);
  if (hit) return hit;
  const doc = await fetchFreeRepoDoc(url, opts);
  if (doc.ok) freeCache.set(url, { at: Date.now(), doc });
  return doc;
}

/** إضافة مستودع حر بعد فحصه — validate قابل للحقن في الاختبارات. */
export async function addFreeRepo(jid, rawUrl, { validate = testFreeRepo, now = Date.now() } = {}) {
  const url = normalizeFreeRepoUrl(rawUrl);
  if (!url) return { ok: false, error: "رابط المستودع يجب أن يكون HTTPS عامًا صالحًا (يُرفض المحلي والخاص)." };
  const store = freeReposRoot();
  const arr = Array.isArray(store[jid]) ? store[jid] : [];
  if (arr.some((r) => r.url === url)) return { ok: false, error: "هذا المستودع مضاف عندك بالفعل." };
  if (arr.length >= FREE_REPOS_MAX) {
    return { ok: false, error: `الحد الأقصى ${FREE_REPOS_MAX} مستودعات حرة — احذف واحدًا أولًا.` };
  }
  const test = await validate(url);
  if (!test.ok) return { ok: false, error: `فشل اختبار المستودع: ${test.error}` };
  const entry = { id: hashFreeRepoId(url), url, name: cleanField(test.name, 60) || safeHost(url), addedAt: now };
  arr.push(entry);
  store[jid] = arr;
  global.db.touch?.();
  return { ok: true, repo: { ...entry }, repos: listFreeRepos(jid), count: test.count ?? null };
}

export function removeFreeRepo(jid, repoRef) {
  const ref = String(repoRef || "").trim();
  const store = freeReposRoot();
  const arr = Array.isArray(store[jid]) ? store[jid] : [];
  const idx = arr.findIndex((r) => r && (r.id === ref || r.url === normalizeFreeRepoUrl(ref)));
  if (idx === -1) return { ok: false, error: "لم أجد هذا المستودع في قائمتك." };
  const [removed] = arr.splice(idx, 1);
  store[jid] = arr;
  global.db.touch?.();
  return { ok: true, removed, repos: listFreeRepos(jid) };
}

/** فهرس الأعمال (خفيف) للاستعراض في الويب — نتائج بمعرّف مركّب fr…:mangaId. */
export async function getFreeRepoIndex(jid, repoRef, { q = "", fetchImpl } = {}) {
  const ref = String(repoRef || "").trim();
  const mine = listFreeRepos(jid);
  const repo = mine.find((r) => r.id === ref || r.url === ref);
  if (!repo) return { ok: false, error: "لم أجد هذا المستودع — أضفه أولًا." };
  const doc = await loadFreeDoc(repo.url, { fetchImpl });
  if (!doc.ok) return doc;
  const needle = cleanField(q, 60).toLowerCase();
  let items = doc.manga.map((m) => ({
    id: `${repo.id}:${m.id}`,
    title: m.title,
    coverUrl: m.cover,
    sourceLabel: repo.name,
    tags: m.tags,
  }));
  if (needle) {
    items = items.filter((it) =>
      it.title.toLowerCase().includes(needle) ||
      (it.tags || []).some((t) => t.toLowerCase().includes(needle)));
  }
  return { ok: true, repo: { ...repo }, items, total: items.length };
}

/** تفاصيل عمل حر + فصوله (بمعرّف مركّب fr…:mangaId). */
export async function findFreeManga(jid, repoRef, mangaId, { fetchImpl } = {}) {
  const ref = String(repoRef || "").trim();
  const mine = listFreeRepos(jid);
  const repo = mine.find((r) => r.id === ref || r.url === ref);
  if (!repo) return { ok: false, error: "لم أجد هذا المستودع — أضفه أولًا." };
  const id = cleanField(mangaId, 80);
  if (!id) return { ok: false, error: "معرّف العمل مفقود." };
  const doc = await loadFreeDoc(repo.url, { fetchImpl });
  if (!doc.ok) return doc;
  const m = doc.manga.find((x) => x.id === id);
  if (!m) return { ok: false, error: "لم أجد هذا العمل داخل المستودع." };
  return {
    ok: true,
    repo: { ...repo },
    details: {
      id: `${repo.id}:${m.id}`,
      title: m.title,
      author: m.author,
      coverUrl: m.cover,
      description: m.description,
      tags: m.tags,
      statusLabel: "📚 مستودع موساشي",
      sourceLabel: repo.name,
    },
    chapters: m.chapters.map((c) => ({
      id: `${repo.id}:${m.id}:${c.number}`,
      chapter: c.number,
      title: c.title,
      pages: c.pages.length,
      lang: "ar",
    })),
  };
}

/** روابط صفحات فصل حر — بمعرّف فصل مركّب fr…:mangaId:number (عام مثل باقي نقاط القراءة). */
export async function freeRepoChapterPages(chapterId, { fetchImpl } = {}) {
  const parts = String(chapterId || "").split(":");
  if (parts.length !== 3 || !parts[0].startsWith("fr")) return null;
  const [, mangaId, number] = parts;
  const repo = findFreeRepoGlobal(parts[0]);
  if (!repo) return null;
  const doc = await loadFreeDoc(repo.url, { fetchImpl });
  if (!doc.ok) return null;
  const m = doc.manga.find((x) => x.id === mangaId);
  if (!m) return null;
  const c = m.chapters.find((x) => x.number === number);
  if (!c) return null;
  return c.pages.map((u) => u);
}

/** عنوان مستودع حر حسب معرّفه (للعرض في الواجهة). */
export function freeRepoName(repoRef) {
  const repo = findFreeRepoGlobal(repoRef);
  return repo ? repo.name : "";
}

export function resetFreeReposForTests() {
  try {
    if (global.db?.manga) delete global.db.manga.freeRepos;
  } catch {}
  freeCache.clear();
}
