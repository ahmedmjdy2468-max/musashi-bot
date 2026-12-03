/**
 * 🔱 MUSASHI BOT · lib/mangaWeb.js
 * قارئ المانها/المانهوا الداخلي (نمط Tachiyomi) — يُخدَّم من عملية البوت نفسها عبر
 * خادم الألعاب (lib/gamesWeb.js) بلا أي خادم موقع منفصل:
 * - GET  /manga                       → صفحة القارئ (lib/webgames/manga.html)
 * - GET  /api/manga/state?t=          → مكتبة العضو (مفضلة/متابعات/آخر قراءة/الوضع الليلي)
 * - GET  /api/manga/browse?scope=&q=  → الأكثر شعبية / الأحدث / بحث متعدد المصادر (عام)
 * - GET  /api/manga/details?id=       → تفاصيل العمل (عام)
 * - GET  /api/manga/chapters?id=      → فصول العمل (عام)
 * - GET  /api/manga/pages?chapterId=  → روابط صفحات الفصل من API@Home الرسمي (عام، مؤقتة) — ويدعم فصول المستودعات الحرة (fr…)
 * - GET  /api/manga/free-index?repoId=&q=&t= → فهرس أعمال مستودع موساشي الحر (خاص بالعضو).
 * - GET  /api/manga/free-manga?repoId=&id=&t= → تفاصيل عمل حر + فصوله بصيغة موساشي (خاص بالعضو).
 * - POST /api/manga/action            → fav/follow/progress/night بتوكّن موقع (خاص بالعضو) + freerepo_add/freerepo_remove
 * كل البيانات من UltraDB الحقيقية عبر core/mangalib.js والمصادر من core/mangasources.
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { signWebToken, verifyWebToken } from "./bankWeb.js";
import { publicWebBase } from "./bankWeb.js";
import {
  ensureMangaUser, toggleFavorite, toggleFollow, saveProgress,
  listFavorites, listFollowing, getLastRead, getNightMode, toggleNightMode,
} from "../core/mangalib.js";
import { searchAll, getDetails, getChapters, getChapterPages } from "../core/mangasources/index.js";
import {
  listUserSources, addUserSource, removeUserSource, testSource, syncUserAdapters,
  listRepoSources,
} from "../core/mangaSourcesUser.js";
import {
  listRepos, findRepo, addUserRepo, removeUserRepo,
  browseRepoSources, enableRepoSource, disableRepoSource, resetMangaReposForTests,
} from "../core/mangaRepos.js";
import {
  listShelves, shelfCreate, shelfDelete, shelfAddItem, shelfRemoveItem,
} from "../core/mangaShelves.js";
import {
  listFreeRepos, addFreeRepo, removeFreeRepo, getFreeRepoIndex, findFreeManga,
  freeRepoChapterPages, resetFreeReposForTests,
} from "../core/mangaFreeRepos.js";
import {
  listMadaraSites, addMadaraSite, removeMadaraSite, syncMadaraAdapters,
} from "../core/mangaMadaraSites.js";
import {
  getMangaProfile, updateMangaProfile, recordReadingTime, recordChapterRead, READING_MAX_CHUNK_SECONDS,
} from "../core/mangaProfile.js";
import { listPopular, listLatest } from "../core/mangadex.js";
import { askWebAssistant, sanitizeHistory as sanitizeAiHistory, stripSensitive } from "./webAssistant.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
export const MANGA_PAGE = path.join(__dirname, "webgames", "manga.html");
const MAX_BODY_BYTES = 64 * 1024;
const BROWSE_LIMIT = 12;
const RATE_WINDOW_MS = 60 * 1000;
const RATE_ACTIONS = 30;
const AI_WINDOW_MS = 5 * 60 * 1000;
const AI_ACTIONS = 8;

function sendJson(res, status, payload) {
  if (res.headersSent) { try { res.end(); } catch {} return; }
  const body = JSON.stringify(payload);
  res.writeHead(status, { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff" });
  res.end(body);
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    let size = 0;
    const chunks = [];
    req.on("data", (chunk) => {
      size += chunk.length;
      if (size > MAX_BODY_BYTES) { reject(new Error("body too large")); req.destroy(); return; }
      chunks.push(chunk);
    });
    req.on("end", () => resolve(Buffer.concat(chunks).toString("utf8")));
    req.on("error", reject);
  });
}

function cleanText(value, maxLen) {
  return String(value || "").replace(/[\u0000-\u001f<>]/g, "").trim().slice(0, maxLen);
}

function rateStore() {
  global.__mangaWebRate ??= new Map();
  return global.__mangaWebRate;
}

function checkRate(jid, now = Date.now()) {
  const store = rateStore();
  const entry = store.get(jid);
  if (!entry || now - entry.start > RATE_WINDOW_MS) {
    store.set(jid, { start: now, count: 1 });
    return true;
  }
  entry.count += 1;
  return entry.count <= RATE_ACTIONS;
}

/** رابط قارئ المانها الموقّع — null إذا لم يُضبط عنوان HTTPS عام. */
function aiRateStore() {
  global.__mangaWebAiRate ??= new Map();
  return global.__mangaWebAiRate;
}

function checkAiRate(jid, now = Date.now()) {
  const store = aiRateStore();
  const entry = store.get(jid);
  if (!entry || now - entry.start > AI_WINDOW_MS) {
    store.set(jid, { start: now, count: 1 });
    return true;
  }
  entry.count += 1;
  return entry.count <= AI_ACTIONS;
}

/** سياق قراءة آمن للمساعد: عناوين فقط، بلا أي معرّفات أو أرقام شخصية. */
function mangaAssistantContext(jid) {
  try {
    const favorites = listFavorites(jid).slice(0, 8).map((f) => String(f?.title || "").slice(0, 60)).filter(Boolean);
    const last = getLastRead(jid);
    let profile = null;
    try { profile = getMangaProfile(jid) || null; } catch {}
    const parts = [];
    if (favorites.length) parts.push(`المفضلة: ${favorites.join("، ")}`);
    if (last?.title) parts.push(`آخر قراءة: ${String(last.title).slice(0, 60)} (فصل ${String(last.chapter || "؟").slice(0, 6)})`);
    if (profile) {
      if (profile.hoursRead) parts.push(`ساعات القراءة: ${profile.hoursRead}`);
      if (profile.rank) parts.push(`الرتبة: ${profile.rank}`);
    }
    return stripSensitive(parts.join(" — "));
  } catch {
    return "";
  }
}

export function mangaLink(chatId, sender, pushName = "") {
  const base = publicWebBase();
  if (!base) return null;
  const token = signWebToken({ u: sender, c: chatId });
  const params = new URLSearchParams({ c: String(chatId || ""), u: String(sender || ""), n: String(pushName || ""), t: token });
  return `${base}/manga?${params.toString()}`;
}

function requireUser(url, payload, res) {
  const token = verifyWebToken(String(url?.searchParams.get("t") || payload?.token || ""));
  if (!token.ok) { sendJson(res, 401, { ok: false, error: token.reason }); return null; }
  const jid = token.payload.u;
  if (!jid || !/^(?:\d{6,20})@s\.whatsapp\.net$/.test(jid)) {
    sendJson(res, 401, { ok: false, error: "توكّن غير صالح" });
    return null;
  }
  return { jid, chat: token.payload.c || "" };
}

function mangaState(jid) {
  ensureMangaUser(jid);
  try { syncUserAdapters(); } catch {}
  try { syncMadaraAdapters(); } catch {}
  return {
    ok: true,
    night: getNightMode(jid),
    favorites: listFavorites(jid).slice(0, 30),
    following: listFollowing(jid).slice(0, 30),
    lastRead: getLastRead(jid) || null,
    sources: listUserSources(jid),
    repoSources: listRepoSources(jid),
    repos: listRepos(jid),
    shelves: listShelves(jid),
    freeRepos: listFreeRepos(jid),
    madaraSites: listMadaraSites(jid),
  };
}

async function handleState(url, res) {
  const auth = requireUser(url, null, res);
  if (!auth) return;
  if (!checkRate(auth.jid)) return sendJson(res, 429, { ok: false, error: "طلبات كثيرة — انتظر قليلاً." });
  return sendJson(res, 200, mangaState(auth.jid));
}

async function handleBrowse(url, res) {
  const scope = cleanText(url.searchParams.get("scope"), 12) || "popular";
  const q = cleanText(url.searchParams.get("q"), 60);
  try { syncUserAdapters(); } catch {}
  try {
    if (scope === "search") {
      if (!q) return sendJson(res, 400, { ok: false, error: "اكتب كلمة للبحث." });
      const results = await searchAll(q, { limitPerSource: 6 });
      return sendJson(res, 200, { ok: true, scope, results: results.slice(0, BROWSE_LIMIT) });
    }
    if (scope === "latest") {
      const results = await listLatest({ limit: BROWSE_LIMIT });
      return sendJson(res, 200, { ok: true, scope, results });
    }
    const results = await listPopular({ limit: BROWSE_LIMIT });
    return sendJson(res, 200, { ok: true, scope: "popular", results });
  } catch (e) {
    return sendJson(res, 502, { ok: false, error: "تعذّر الوصول إلى مصادر المانها الآن." });
  }
}

async function handleDetails(url, res) {
  const id = cleanText(url.searchParams.get("id"), 120);
  if (!id) return sendJson(res, 400, { ok: false, error: "معرّف العمل مفقود." });
  try {
    return sendJson(res, 200, { ok: true, details: await getDetails(id) });
  } catch {
    return sendJson(res, 502, { ok: false, error: "تعذّر جلب التفاصيل من المصدر." });
  }
}

async function handleChapters(url, res) {
  const id = cleanText(url.searchParams.get("id"), 120);
  if (!id) return sendJson(res, 400, { ok: false, error: "معرّف العمل مفقود." });
  try {
    return sendJson(res, 200, { ok: true, chapters: await getChapters(id) });
  } catch {
    return sendJson(res, 502, { ok: false, error: "تعذّر جلب الفصول من المصدر." });
  }
}

async function handlePages(url, res) {
  const chapterId = cleanText(url.searchParams.get("chapterId"), 160);
  if (!chapterId) return sendJson(res, 400, { ok: false, error: "معرّف الفصل مفقود." });
  if (chapterId.startsWith("fr")) {
    // فصل من مستودع موساشي الحر — صفحات مباشرة بصيغة موساشي (إضافي).
    try {
      const pages = await freeRepoChapterPages(chapterId);
      if (!pages) return sendJson(res, 502, { ok: false, error: "لم أجد هذا الفصل في المستودع الحر." });
      return sendJson(res, 200, { ok: true, pages: { pages } });
    } catch {
      return sendJson(res, 502, { ok: false, error: "تعذّر جلب صفحات الفصل من المستودع الحر." });
    }
  }
  try {
    return sendJson(res, 200, { ok: true, pages: await getChapterPages(chapterId) });
  } catch {
    return sendJson(res, 502, { ok: false, error: "تعذّر جلب صفحات الفصل." });
  }
}

/** فهرس مستودع حر — GET /api/manga/free-index?repoId=&q=&t= */
async function handleFreeIndex(url, res) {
  const auth = requireUser(url, null, res);
  if (!auth) return;
  if (!checkRate(auth.jid)) return sendJson(res, 429, { ok: false, error: "طلبات كثيرة — انتظر قليلًا." });
  try {
    const r = await getFreeRepoIndex(auth.jid, url.searchParams.get("repoId"), { q: url.searchParams.get("q") });
    return sendJson(res, r.ok ? 200 : (r.error?.includes("لم أجد") ? 400 : 502), r);
  } catch {
    return sendJson(res, 502, { ok: false, error: "تعذّر جلب فهرس المستودع الحر." });
  }
}

/** تفاصيل عمل حر + فصوله — GET /api/manga/free-manga?repoId=&id=&t= */
async function handleFreeManga(url, res) {
  const auth = requireUser(url, null, res);
  if (!auth) return;
  if (!checkRate(auth.jid)) return sendJson(res, 429, { ok: false, error: "طلبات كثيرة — انتظر قليلًا." });
  try {
    const r = await findFreeManga(auth.jid, url.searchParams.get("repoId"), url.searchParams.get("id"));
    return sendJson(res, r.ok ? 200 : (r.error?.includes("لم أجد") ? 400 : 502), r);
  } catch {
    return sendJson(res, 502, { ok: false, error: "تعذّر جلب تفاصيل العمل من المستودع الحر." });
  }
}

async function handleAction(payload, url, res) {
  const auth = requireUser(url, payload, res);
  if (!auth) return;
  if (!checkRate(auth.jid)) return sendJson(res, 429, { ok: false, error: "طلبات كثيرة — انتظر قليلاً." });
  const jid = auth.jid;
  const op = cleanText(payload?.op, 20);
  const mangaId = cleanText(payload?.mangaId, 120);
  const meta = {
    title: cleanText(payload?.title, 80),
    coverUrl: cleanText(payload?.coverUrl, 300),
  };
  if (op === "night") {
    const toggled = toggleNightMode(jid);
    return sendJson(res, 200, { ok: true, night: Boolean(toggled?.enabled) });
  }
  if (op === "fav") {
    if (!mangaId) return sendJson(res, 400, { ok: false, error: "معرّف العمل مفقود." });
    const toggled = toggleFavorite(jid, mangaId, meta);
    return sendJson(res, 200, { ok: true, favorited: Boolean(toggled?.favorited), entry: toggled?.entry ?? null });
  }
  if (op === "follow") {
    if (!mangaId) return sendJson(res, 400, { ok: false, error: "معرّف العمل مفقود." });
    const toggled = toggleFollow(jid, mangaId, meta);
    return sendJson(res, 200, { ok: true, following: Boolean(toggled?.following), entry: toggled?.entry ?? null });
  }
  if (op === "src_add") {
    const added = addUserSource(jid, payload?.baseUrl);
    if (!added.ok) return sendJson(res, 400, { ok: false, error: added.error });
    const ping = await testSource(added.source.baseUrl);
    if (!ping.ok) {
      removeUserSource(jid, added.source.id);
      return sendJson(res, 502, { ok: false, error: `فشل اختبار المصدر: ${ping.error}` });
    }
    try { syncUserAdapters(); } catch {}
    return sendJson(res, 200, { ok: true, source: added.source, sources: added.sources, latencyMs: ping.latencyMs });
  }
  if (op === "src_remove") {
    const removed = removeUserSource(jid, cleanText(payload?.sourceId, 40));
    if (!removed.ok) return sendJson(res, 400, { ok: false, error: removed.error });
    return sendJson(res, 200, { ok: true, sources: removed.sources });
  }
  if (op === "src_test") {
    const ping = await testSource(cleanText(payload?.baseUrl, 120));
    if (!ping.ok) return sendJson(res, 502, { ok: false, error: ping.error });
    return sendJson(res, 200, { ok: true, latencyMs: ping.latencyMs, label: ping.label });
  }
  if (op === "repo_add") {
    const added = addUserRepo(jid, payload?.url);
    if (!added.ok) return sendJson(res, 400, { ok: false, error: added.error });
    return sendJson(res, 200, { ok: true, repo: added.repo, repos: added.repos });
  }
  if (op === "repo_remove") {
    const removed = removeUserRepo(jid, cleanText(payload?.repoId || payload?.url, 200));
    if (!removed.ok) return sendJson(res, 400, { ok: false, error: removed.error });
    return sendJson(res, 200, { ok: true, repos: removed.repos });
  }
  if (op === "repo_browse") {
    const repo = findRepo(jid, cleanText(payload?.repoId || payload?.url, 200));
    if (!repo) return sendJson(res, 400, { ok: false, error: "لم أجد هذا المستودع." });
    const browse = await browseRepoSources(jid, {
      q: cleanText(payload?.q, 60),
      lang: cleanText(payload?.lang, 10),
      limit: 60,
      repoFilter: repo.url,
    });
    if (!browse.ok) return sendJson(res, 502, { ok: false, error: browse.error });
    return sendJson(res, 200, {
      ok: true,
      repo,
      items: browse.items,
      total: browse.total,
      enabled: listRepoSources(jid).map((s) => s.baseUrl),
    });
  }
  if (op === "repo_enable") {
    const repo = findRepo(jid, cleanText(payload?.repoId || payload?.url, 200));
    if (!repo) return sendJson(res, 400, { ok: false, error: "لم أجد هذا المستودع." });
    const r = await enableRepoSource(jid, {
      repoUrl: repo.url,
      baseUrl: cleanText(payload?.baseUrl, 200),
      label: cleanText(payload?.label, 60),
    });
    if (!r.ok) {
      const msg = r.error || "";
      const code = /18\+/u.test(msg) ? 403 : (/الحد الأقصى|مفعّل/u.test(msg) ? 400 : 502);
      return sendJson(res, code, { ok: false, error: r.error });
    }
    try { syncUserAdapters(); } catch {}
    return sendJson(res, 200, { ok: true, source: r.source, repoSources: r.repoSources, latencyMs: r.latencyMs });
  }
  if (op === "repo_disable") {
    const r = disableRepoSource(jid, cleanText(payload?.sourceId, 40));
    if (!r.ok) return sendJson(res, 400, { ok: false, error: r.error });
    return sendJson(res, 200, { ok: true, repoSources: r.repoSources });
  }
  if (op === "shelf_create") {
    const r = shelfCreate(jid, payload?.name);
    if (!r.ok) return sendJson(res, 400, { ok: false, error: r.error });
    return sendJson(res, 200, { ok: true, shelves: r.shelves });
  }
  if (op === "shelf_delete") {
    const r = shelfDelete(jid, cleanText(payload?.shelfId, 40));
    if (!r.ok) return sendJson(res, 400, { ok: false, error: r.error });
    return sendJson(res, 200, { ok: true, shelves: r.shelves });
  }
  if (op === "shelf_add") {
    const r = shelfAddItem(jid, cleanText(payload?.shelfId, 40), {
      mangaId: cleanText(payload?.mangaId, 80),
      title: cleanText(payload?.title, 80),
      coverUrl: cleanText(payload?.coverUrl, 300),
    });
    if (!r.ok) return sendJson(res, 400, { ok: false, error: r.error });
    return sendJson(res, 200, { ok: true, shelves: r.shelves });
  }
  if (op === "freerepo_add") {
    const added = await addFreeRepo(jid, payload?.url);
    if (!added.ok) {
      const code = /الحد الأقصى|مضاف بالفعل|لم أجد|يجب أن يكون/.test(added.error || "") ? 400 : 502;
      return sendJson(res, code, { ok: false, error: added.error });
    }
    return sendJson(res, 200, { ok: true, repo: added.repo, repos: added.repos, count: added.count });
  }
  if (op === "freerepo_remove") {
    const removed = removeFreeRepo(jid, cleanText(payload?.repoId || payload?.url, 200));
    if (!removed.ok) return sendJson(res, 400, { ok: false, error: removed.error });
    return sendJson(res, 200, { ok: true, repos: removed.repos });
  }
  if (op === "shelf_remove") {
    const r = shelfRemoveItem(jid, cleanText(payload?.shelfId, 40), cleanText(payload?.mangaId, 80));
    if (!r.ok) return sendJson(res, 400, { ok: false, error: r.error });
    return sendJson(res, 200, { ok: true, shelves: r.shelves });
  }
  if (op === "progress") {
    if (!mangaId) return sendJson(res, 400, { ok: false, error: "معرّف العمل مفقود." });
    saveProgress(jid, mangaId, {
      chapter: cleanText(payload?.chapter, 20),
      page: Math.max(0, Math.floor(Number(payload?.page) || 0)),
      totalPages: Math.max(0, Math.floor(Number(payload?.totalPages) || 0)),
      title: meta.title,
    });
    return sendJson(res, 200, { ok: true, saved: true });
  }
  if (op === "reading_time") {
    const seconds = Math.floor(Number(payload?.seconds) || 0);
    const r = recordReadingTime(jid, Math.min(seconds, READING_MAX_CHUNK_SECONDS));
    return sendJson(res, r.ok ? 200 : 400, r);
  }
  if (op === "chapter_read") {
    if (!mangaId) return sendJson(res, 400, { ok: false, error: "معرّف العمل مفقود." });
    const r = recordChapterRead(jid, mangaId, cleanText(payload?.chapter, 30));
    return sendJson(res, r.ok ? 200 : 400, r);
  }
  if (op === "profile_update") {
    const patch = {};
    if (payload?.displayName !== undefined) patch.displayName = payload.displayName;
    if (payload?.bio !== undefined) patch.bio = payload.bio;
    if (payload?.avatarUrl !== undefined) patch.avatarUrl = payload.avatarUrl;
    if (payload?.isPublic !== undefined) patch.isPublic = payload.isPublic;
    const r = updateMangaProfile(jid, patch);
    if (!r.ok) return sendJson(res, 400, { ok: false, error: r.error || "تعذّر تحديث الملف." });
    return sendJson(res, 200, { ok: true, profile: r.profile });
  }
  if (op === "madara_add") {
    const r = await addMadaraSite(jid, payload?.url || payload?.origin, { label: payload?.label || "" });
    if (!r.ok) return sendJson(res, r.error?.includes("محمي") ? 502 : 400, { ok: false, error: r.error });
    return sendJson(res, 200, { ok: true, site: r.site, sites: r.sites, madaraSites: r.sites });
  }
  if (op === "madara_remove") {
    const r = removeMadaraSite(jid, cleanText(payload?.siteId || payload?.url || payload?.origin, 200));
    if (!r.ok) return sendJson(res, 400, { ok: false, error: r.error });
    return sendJson(res, 200, { ok: true, sites: r.sites, madaraSites: r.sites });
  }
  return sendJson(res, 400, { ok: false, error: "عملية غير معروفة." });
}

function handleMangaProfile(url, res) {
  const auth = requireUser(url, null, res);
  if (!auth) return;
  const profile = getMangaProfile(auth.jid);
  if (!profile) return sendJson(res, 500, { ok: false, error: "تعذر تحميل الملف الشخصي." });
  return sendJson(res, 200, { ok: true, profile });
}

export function serveMangaPage(res) {
  if (!fs.existsSync(MANGA_PAGE)) return sendJson(res, 404, { ok: false, error: "صفحة القارئ غير موجودة" });
  res.writeHead(200, {
    "Content-Type": "text/html; charset=utf-8",
    "Cache-Control": "no-store",
    "X-Content-Type-Options": "nosniff",
  });
  return res.end(fs.readFileSync(MANGA_PAGE));
}

/**
 * نقطة دخول المسارات — تُستدعى من مُوجِّه lib/gamesWeb.js:
 * parts[0]==="api" && parts[1]==="manga" أو parts[0]==="manga".
 */
export async function handleMangaWebRequest(req, res, url, parts) {
  if (parts[0] === "manga" && req.method === "GET") return serveMangaPage(res);
  if (parts[0] !== "api") return sendJson(res, 404, { ok: false, error: "غير موجود" });

  const op = parts[2];
  if (op === "profile" && req.method === "GET") return handleMangaProfile(url, res);
  if (op === "state" && req.method === "GET") return handleState(url, res);
  if (op === "browse" && req.method === "GET") return handleBrowse(url, res);
  if (op === "details" && req.method === "GET") return handleDetails(url, res);
  if (op === "chapters" && req.method === "GET") return handleChapters(url, res);
  if (op === "pages" && req.method === "GET") return handlePages(url, res);
  if (op === "free-index" && req.method === "GET") return handleFreeIndex(url, res);
  if (op === "free-manga" && req.method === "GET") return handleFreeManga(url, res);
  if (op === "assistant" && req.method === "POST") {
    let payload;
    try {
      payload = JSON.parse((await readBody(req)) || "{}");
    } catch {
      return sendJson(res, 400, { ok: false, error: "JSON غير صالح" });
    }
    const auth = requireUser(null, payload, res);
    if (!auth) return;
    if (!checkAiRate(auth.jid)) return sendJson(res, 429, { ok: false, error: "أسئلة كثيرة — انتظر قليلاً قبل سؤال جديد." });
    const history = sanitizeAiHistory(payload?.history);
    const context = mangaAssistantContext(auth.jid);
    const out = await askWebAssistant({ domain: "manga", question: payload?.question, history, context });
    return sendJson(res, out.ok ? 200 : 400, out);
  }
  if (op === "action" && req.method === "POST") {
    let payload;
    try {
      payload = JSON.parse((await readBody(req)) || "{}");
    } catch {
      return sendJson(res, 400, { ok: false, error: "JSON غير صالح" });
    }
    return handleAction(payload, url, res);
  }
  return sendJson(res, 404, { ok: false, error: "غير موجود" });
}

/** إعادة ضبط حالة الاختبار. */
export async function resetMangaWebForTests() {
  if (global.__mangaWebRate) global.__mangaWebRate.clear();
  if (global.__mangaWebAiRate) global.__mangaWebAiRate.clear();
  try {
    const { resetMangaSourcesUserForTests } = await import("../core/mangaSourcesUser.js");
    resetMangaSourcesUserForTests();
  } catch {}
  try {
    const { resetMangaShelvesForTests } = await import("../core/mangaShelves.js");
    resetMangaShelvesForTests();
  } catch {}
  try {
    const { resetMangaReposForTests } = await import("../core/mangaRepos.js");
    resetMangaReposForTests();
  } catch {}
  try {
    resetFreeReposForTests();
  } catch {}
}
