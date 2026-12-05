/**
 * 🔱 MUSASHI BOT · lib/mangaWeb.js
 * قارئ المانها/المانهوا الداخلي (نمط Tachiyomi) — يُخدَّم من عملية البوت نفسها عبر
 * خادم الألعاب (lib/gamesWeb.js) بلا أي خادم موقع منفصل:
 * - GET  /manga                       → صفحة القارئ (lib/webgames/manga.html)
 * - GET  /api/manga/state?t=          → مكتبة العضو (مفضلة/متابعات/آخر قراءة/الوضع الليلي)
 * - GET  /api/manga/browse?scope=&q=&t= → تصفح مصادر أضافها صاحب الجلسة فقط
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
  ensureMangaUser, toggleFavorite, toggleFollow, saveProgress, getProgress,
  listFavorites, listFollowing, getLastRead, getNightMode, toggleNightMode,
} from "../core/mangalib.js";
import { getDetails, getChapters, getChapterPages, searchAll } from "../core/mangasources/index.js";
import { searchNato, natoDetails, natoChapters, natoChapterPages } from "../core/mangasources/nato.js";
import {
  listUserSources, addUserSource, removeUserSource, testSource, syncUserAdapters,
  listRepoSources,
} from "../core/mangaSourcesUser.js";
import {
  listRepos, findRepo, addUserRepo, removeUserRepo,
  browseRepoSources, enableRepoSource, disableRepoSource, resetMangaReposForTests,
} from "../core/mangaRepos.js";
import {
  listShelves, shelfCreate, shelfDelete, shelfAddItem, shelfRemoveItem, listReadingStatuses, setReadingStatus,
} from "../core/mangaShelves.js";
import {
  listFreeRepos, addFreeRepo, removeFreeRepo, getFreeRepoIndex, findFreeManga,
  freeRepoChapterPages, resetFreeReposForTests,
} from "../core/mangaFreeRepos.js";
import { renderMadaraIndex, renderMadaraWork, renderMadaraChapter, escapeHtml } from "../core/mangaMadaraPages.js";
import {
  listMadaraSites, addMadaraSite, removeMadaraSite, syncMadaraAdapters,
} from "../core/mangaMadaraSites.js";
import {
  getMangaProfile, updateMangaProfile, recordReadingTime, recordChapterRead, READING_MAX_CHUNK_SECONDS,
} from "../core/mangaProfile.js";
import { askWebAssistant, sanitizeHistory as sanitizeAiHistory, stripSensitive } from "./webAssistant.js";
import { addMangaComment, listMangaComments, deleteMangaComment, suggestMangaToUser, listMangaSuggestions } from "../core/mangaSocial.js";
import { listMangaSiteLinks, addMangaSiteLink, removeMangaSiteLink } from "../core/mangaLinks.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
export const MANGA_PAGE = path.join(__dirname, "webgames", "manga.html");
export const MANGA_LINK_TTL_MS = 30 * 24 * 60 * 60 * 1000;
const MAX_BODY_BYTES = 64 * 1024;
const BROWSE_LIMIT = 12;
const RATE_WINDOW_MS = 60 * 1000;
const RATE_ACTIONS = 30;
const AI_WINDOW_MS = 5 * 60 * 1000;
const AI_ACTIONS = 8;
const READ_PING_MIN_MS = 15_000;
const READ_PING_MAX_MS = 75_000;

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

function readingPingStore() {
  global.__mangaReadingPings ??= new Map();
  return global.__mangaReadingPings;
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
  const token = signWebToken({ u: sender, c: chatId, ttlMs: MANGA_LINK_TTL_MS });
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
  const lastRead = getLastRead(jid) || null;
  try { syncUserAdapters(); } catch {}
  try { syncMadaraAdapters(); } catch {}
  return {
    ok: true,
    night: getNightMode(jid),
    favorites: listFavorites(jid).slice(0, 30),
    following: listFollowing(jid).slice(0, 30),
    lastRead,
    resumeProgress: lastRead?.id ? getProgress(jid, lastRead.id) || null : null,
    sources: listUserSources(jid),
    repoSources: listRepoSources(jid),
    repos: listRepos(jid),
    shelves: listShelves(jid),
    readingLists: listReadingStatuses(jid),
    suggestions: listMangaSuggestions(jid),
    siteLinks: listMangaSiteLinks(jid),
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
  const auth = requireUser(url, null, res);
  if (!auth) return;
  if (!checkRate(auth.jid)) return sendJson(res, 429, { ok: false, error: "طلبات كثيرة — انتظر قليلاً." });
  const scope = cleanText(url.searchParams.get("scope"), 12) || "popular";
  const q = cleanText(url.searchParams.get("q"), 60);
  try { syncUserAdapters(); } catch {}
  try { syncMadaraAdapters(); } catch {}
  try {
    const ownSources = [
      ...listUserSources(auth.jid),
      ...listRepoSources(auth.jid),
      ...listMadaraSites(auth.jid),
    ];
    const sourceIds = [...new Set(ownSources.map((source) => source.id).filter(Boolean))];
    const freeRepos = listFreeRepos(auth.jid);
    if (scope === "search" && !q) return sendJson(res, 400, { ok: false, error: "اكتب كلمة للبحث." });

    // Generic user-added sources support search. Free JSON repositories also
    // provide an in-site catalog and work without any built-in website list.
    // المصدر الحر الجاهز: ناتو مانجا — قراءة كاملة بلا MangaDex ولا مرايا،
    // يُدرج في كل بحث حتى لو لم يضِف العضو أي مصدر.
    const wantFreeSource = scope === "search";
    let adapterResults = { results: [], sourcesTried: [], sourcesFailed: [] };
    if (scope === "search" && (sourceIds.length || wantFreeSource)) {
      const effectiveIds = sourceIds.includes("nato") ? sourceIds : [...sourceIds, "nato"];
      adapterResults = await searchAll(q, { limitPerSource: BROWSE_LIMIT, sourceIds: effectiveIds });
    }
    const freeResults = [];
    const freeStates = await Promise.all(freeRepos.map(async (repo) => {
      const result = await getFreeRepoIndex(auth.jid, repo.id, { q: scope === "search" ? q : "" });
      if (!result.ok) return { id: repo.id, label: repo.name, ok: false, count: 0, results: [] };
      return { id: repo.id, label: repo.name, ok: true, count: result.total, results: result.items };
    }));
    for (const state of freeStates) freeResults.push(...state.results);
    const searchableStates = ownSources.map((source) => ({
      id: source.id,
      label: source.label || source.origin || source.baseUrl,
      ok: !adapterResults.sourcesFailed.includes(source.id),
      count: adapterResults.sourcesFailed.includes(source.id) ? 0 : undefined,
    }));
    if (wantFreeSource) {
      searchableStates.push({
        id: "nato",
        label: "ناتو مانجا — مصدر حر جاهز (قراءة كاملة بلا MangaDex)",
        ok: !adapterResults.sourcesFailed.includes("nato"),
        count: adapterResults.sourcesFailed.includes("nato") ? 0 : undefined,
      });
    }
    const sources = [...searchableStates, ...freeStates.map(({ id, label, ok, count }) => ({ id, label, ok, count }))];
    const results = [...adapterResults.results, ...freeResults].slice(0, BROWSE_LIMIT);
    const emptyMessage = scope === "search"
      ? (sourceIds.length
        ? "لا توجد نتائج من مصادرك — والبحث يعمل أيضاً على المصدر الحر «ناتو مانجا»."
        : "أنت تبحث على المصدر الحر «ناتو مانجا» (قراءة كاملة بلا MangaDex). ويمكنك إضافة مصادرك من تبويب «مصادري».")
      : (sources.length ? "لا توجد نتائج من مصادرك لهذه الصفحة." : "لا مصادر مضافة بعد — افتح تبويب البحث وستظهر النتائج من المصدر الحر «ناتو مانجا»، أو أضف مصدراً من «مصادري».");
    return sendJson(res, 200, {
      ok: true,
      scope: scope === "latest" ? "latest" : scope === "search" ? "search" : "popular",
      results,
      sources,
      emptyMessage,
    });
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
  if (op === "reading_status") {
    const r = setReadingStatus(jid, mangaId, cleanText(payload?.status, 20), meta);
    return sendJson(res, r.ok ? 200 : 400, r);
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
    const pings = readingPingStore();
    const now = Date.now();
    const previous = pings.get(jid);
    pings.set(jid, now);
    const elapsed = previous ? Math.floor((now - previous) / 1000) : 0;
    const seconds = elapsed >= READ_PING_MIN_MS / 1000 && elapsed <= READ_PING_MAX_MS / 1000 ? elapsed : 0;
    const r = recordReadingTime(jid, Math.min(seconds, READING_MAX_CHUNK_SECONDS));
    return sendJson(res, r.ok ? 200 : 400, r);
  }
  if (op === "comment_add") {
    const r = addMangaComment(jid, mangaId, { text: payload?.text, title: meta.title });
    return sendJson(res, r.ok ? 200 : 400, r);
  }
  if (op === "comment_delete") {
    const ownerJid = String(global.db?.settings?.ownerJid || "");
    if (!ownerJid || jid !== ownerJid) return sendJson(res, 403, { ok: false, error: "هذا الإجراء للمالك فقط." });
    const r = deleteMangaComment(mangaId, cleanText(payload?.commentId, 40));
    return sendJson(res, r.ok ? 200 : 404, r);
  }
  if (op === "suggest") {
    const r = suggestMangaToUser(jid, payload?.recipient, { mangaId, title: meta.title });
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
  if (op === "site_link_add") {
    const r = addMangaSiteLink(jid, payload?.url, { label: cleanText(payload?.label, 60) });
    return sendJson(res, r.ok ? 200 : 400, r);
  }
  if (op === "site_link_remove") {
    const r = removeMangaSiteLink(jid, cleanText(payload?.linkId, 50));
    return sendJson(res, r.ok ? 200 : 404, r);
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

function handleMangaComments(url, res) {
  const mangaId = cleanText(url.searchParams.get("id"), 120);
  if (!mangaId) return sendJson(res, 400, { ok: false, error: "معرّف العمل مفقود." });
  const auth = requireUser(url, null, res);
  if (!auth) return;
  return sendJson(res, 200, { ok: true, comments: listMangaComments(mangaId), owner: String(global.db?.settings?.ownerJid || "") === auth.jid });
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

const PUBLIC_MANGA_JID = String(process.env.PUBLIC_MANGA_JID || "public@musashi.local").trim();
const MADARA_SITE_NAME = "MUSASHI BOT · مكتبة المانجا";

function madaraSlug(repoId, mangaId) {
  return `${repoId}~${mangaId}`;
}

function chapterSlug(chapter) {
  return `chapter-${String(chapter || "").trim().toLowerCase().replace(/[^a-z0-9_-]+/g, "-").replace(/^-+|-+$/g, "") || "1"}`;
}

function publicCanonical(pathname, search = "") {
  return `${publicWebBase() || ""}${pathname}${search}`;
}

function sendMadaraHtml(res, html, status = 200) {
  res.writeHead(status, {
    "Content-Type": "text/html; charset=utf-8",
    "Cache-Control": "public, max-age=60, stale-while-revalidate=300",
    "X-Content-Type-Options": "nosniff",
  });
  return res.end(html);
}

const NATO_PUBLIC_ID = "nato";
const publicIndexCache = new Map();
const PUBLIC_INDEX_TTL_MS = 60_000;

/** أعمال الطبقة العامة: مستودعات JSON الحرة + المصدر الحر ناتو مانجا (بلا MangaDex). */
async function publicMangaItems(query = "", { withChapters = false } = {}) {
  const key = `${String(query || "").trim().toLowerCase()}:c${withChapters ? 1 : 0}`;
  const hit = publicIndexCache.get(key);
  if (hit && Date.now() - hit.at < PUBLIC_INDEX_TTL_MS) return hit.items;
  const items = [];
  for (const repo of listFreeRepos(PUBLIC_MANGA_JID)) {
    const result = await getFreeRepoIndex(PUBLIC_MANGA_JID, repo.id, { q: query });
    if (!result.ok) continue;
    for (const item of result.items) {
      const [, mangaId] = String(item.id).split(":");
      items.push({
        title: item.title,
        cover: item.coverUrl || "",
        href: `/manga/${encodeURIComponent(madaraSlug(repo.id, mangaId))}/`,
        repoId: repo.id,
        mangaId,
      });
    }
  }
  // المصدر الحر ناتو مانجا — كتالوج جاهز للفهرس/البحث بلا MangaDex ولا مرايا.
  // بلا استعلام وبلا مستودعات حرة نستخدم استعلاماً افتراضياً لكي لا يظهر الفهرس فارغاً.
  const q = String(query || "").trim() || (items.length ? "" : "manga");
  if (q) {
    try {
      const results = await searchNato(q, { limit: 12 });
      for (const r of results) {
        const slug = String(r.ref || "").replace(/^nato:/, "");
        if (!slug) continue;
        items.push({
          title: r.title,
          cover: r.cover || "",
          href: `/manga/${NATO_PUBLIC_ID}~${encodeURIComponent(slug)}/`,
          repoId: NATO_PUBLIC_ID,
          mangaId: slug,
        });
      }
    } catch {}
  }
  if (withChapters) {
    // أول 3 فصول لأول 6 أعمال — كي تجد إضافات Madara الفصول في View Source نفسه
    await Promise.allSettled(items.slice(0, 6).map(async (item) => {
      try {
        const chapters = await publicWorkChapters(item.repoId, item.mangaId);
        item.chapters = chapters.slice(0, 3).map((c) => ({ title: c.title, href: `${item.href}${c.key}/` }));
      } catch {}
    }));
  }
  publicIndexCache.set(key, { at: Date.now(), items });
  return items;
}

/** تفاصيل + فصول عمل عام (مستودع حر أو ناتو) بشكل موحّد. */
async function findPublicWork(repoId, mangaId) {
  if (repoId === NATO_PUBLIC_ID) {
    const ref = `nato:${mangaId}`;
    const details = await natoDetails(ref);
    const chapters = await natoChapters(ref);
    return {
      source: "nato",
      manga: {
        title: details.title,
        cover: details.cover || details.coverUrl || "",
        description: details.description || "",
      },
      chapters: (Array.isArray(chapters) ? chapters : []).map((c) => ({
        key: chapterSlug(c.chapter),
        title: c.title || c.chapter || "chapter",
        id: c.id,
      })),
    };
  }
  const found = await findFreeManga(PUBLIC_MANGA_JID, repoId, mangaId);
  if (!found.ok) throw new Error("NOT_FOUND");
  return {
    source: "free",
    manga: {
      title: found.details.title,
      cover: found.details.coverUrl || "",
      description: found.details.description || "",
    },
    chapters: found.chapters.map((c) => ({
      key: chapterSlug(c.chapter),
      title: c.title,
      id: c.id,
    })),
  };
}

async function publicWorkChapters(repoId, mangaId) {
  return (await findPublicWork(repoId, mangaId)).chapters;
}

async function publicChapterPages(repoId, chapterId) {
  if (repoId === NATO_PUBLIC_ID) {
    const res = await natoChapterPages(chapterId);
    return Array.isArray(res) ? res : (res?.pages || []);
  }
  return (await freeRepoChapterPages(chapterId)) || [];
}

/** فهرس Madara عام (بلا توكن) — لإضافات Mihon/Tachiyomi التي تفتح /manga/ مباشرة. */
async function serveMadaraIndexPage(url, res) {
  const items = await publicMangaItems("", { withChapters: true });
  return sendMadaraHtml(res, renderMadaraIndex({
    siteName: MADARA_SITE_NAME, items, query: "",
    canonical: publicCanonical("/manga"),
  }));
}

function parseMadaraSlug(raw) {
  let decoded;
  try { decoded = decodeURIComponent(raw); } catch { return null; }
  const at = decoded.indexOf("~");
  if (at < 1) return null;
  const repoId = decoded.slice(0, at);
  const mangaId = decoded.slice(at + 1);
  if (repoId === NATO_PUBLIC_ID) {
    if (!/^[A-Za-z0-9_-]{1,100}$/.test(mangaId)) return null;
    return { repoId, mangaId };
  }
  if (!/^fr[a-z0-9]+$/i.test(repoId) || !/^[A-Za-z0-9_-]{1,80}$/.test(mangaId)) return null;
  return { repoId, mangaId };
}

async function serveMadaraSearch(url, res) {
  const query = String(url.searchParams.get("s") || "").trim().slice(0, 80);
  const items = await publicMangaItems(query, { withChapters: true });
  const search = `?s=${encodeURIComponent(query)}&post_type=wp-manga`;
  return sendMadaraHtml(res, renderMadaraIndex({
    siteName: MADARA_SITE_NAME, items, query,
    canonical: publicCanonical(`/manga`, search),
  }));
}

async function serveMadaraWorkOrChapter(parts, res) {
  const parsed = parseMadaraSlug(parts[1] || "");
  if (!parsed || parts.length > 3) return sendMadaraHtml(res, "<!doctype html><meta charset=utf-8><h1>العمل غير موجود</h1>", 404);
  let work;
  try {
    work = await findPublicWork(parsed.repoId, parsed.mangaId);
  } catch {
    return sendMadaraHtml(res, "<!doctype html><meta charset=utf-8><h1>العمل غير موجود</h1>", 404);
  }
  const workPath = `/manga/${encodeURIComponent(`${parsed.repoId}~${parsed.mangaId}`)}/`;
  const chapters = work.chapters.map((chapter) => ({
    title: chapter.title,
    key: chapter.key,
    id: chapter.id,
    href: `${workPath}${chapter.key}/`,
  }));
  if (parts.length === 2) {
    // SSR كامل: قائمة الفصول داخل HTML الصفحة نفسها — بلا AJAX
    return sendMadaraHtml(res, renderMadaraWork({
      siteName: MADARA_SITE_NAME, manga: work.manga, chapters,
      canonical: publicCanonical(workPath),
    }));
  }
  let chapterPath;
  try { chapterPath = decodeURIComponent(parts[2]); } catch { chapterPath = ""; }
  const chapter = chapters.find((entry) => entry.key === chapterPath);
  if (!chapter) return sendMadaraHtml(res, "<!doctype html><meta charset=utf-8><h1>الفصل غير موجود</h1>", 404);
  let pages = [];
  try { pages = (await publicChapterPages(parsed.repoId, chapter.id)) || []; } catch {}
  // SSR كامل: صور القراءة داخل reading-content بـ src + data-src — بلا JavaScript
  return sendMadaraHtml(res, renderMadaraChapter({
    siteName: MADARA_SITE_NAME, manga: work.manga,
    chapter: { title: chapter.title }, pages,
    canonical: publicCanonical(`${workPath}${chapter.key}/`),
  }));
}

/**
 * نقطة admin-ajax المتوافقة مع إضافات Madara (Mihon/Tachiyomi):
 * - action=manga_get_chapters&manga=<repoId~mangaId> → HTML قائمة <li.wp-manga-chapter>.
 * - action=wp-manga-search-manga&title=<q> → JSON مصفوفة نتائج [{title, url, type}].
 */
export async function handleMadaraAjax(req, res, url) {
  let params = url.searchParams;
  if (String(req.method || "GET").toUpperCase() === "POST") {
    try {
      const body = (await readBody(req)) || "";
      const form = new URLSearchParams(body);
      const merged = new URLSearchParams(url.search);
      for (const [k, v] of form) if (!merged.has(k)) merged.set(k, v);
      params = merged;
    } catch {}
  }
  const action = String(params.get("action") || "").trim();
  if (action === "manga_get_chapters") {
    const parsed = parseMadaraSlug(String(params.get("manga") || params.get("post_id") || ""));
    if (!parsed) return sendMadaraHtml(res, "", 404);
    let work;
    try { work = await findPublicWork(parsed.repoId, parsed.mangaId); }
    catch { return sendMadaraHtml(res, "", 404); }
    const base = `/manga/${encodeURIComponent(`${parsed.repoId}~${parsed.mangaId}`)}/`;
    const lis = work.chapters
      .map((c) => `<li class="wp-manga-chapter"><a href="${base}${c.key}/">${escapeHtml(c.title)}</a></li>`)
      .join("");
    return sendMadaraHtml(res, `<ul class="main version-chap">${lis}</ul>`);
  }
  if (action === "wp-manga-search-manga") {
    const q = String(params.get("title") || "").trim().slice(0, 80);
    if (!q) return sendJson(res, 200, []);
    const items = await publicMangaItems(q);
    return sendJson(res, 200, items.slice(0, 12).map((it) => ({
      title: it.title, url: it.href, img: it.cover || "", type: "manga",
    })));
  }
  return sendJson(res, 400, { ok: false, error: "action غير مدعوم" });
}


export async function handleMadaraRootSearch(url, res) {
  if (url.searchParams.get("post_type") !== "wp-manga" || !url.searchParams.has("s")) return false;
  await serveMadaraSearch(url, res);
  return true;
}

/**
 * نقطة دخول المسارات — تُستدعى من مُوجِّه lib/gamesWeb.js:
 * parts[0]==="api" && parts[1]==="manga" أو parts[0]==="manga".
 */
export async function handleMangaWebRequest(req, res, url, parts) {
  if (parts[0] === "manga" && req.method === "GET") {
    if (parts.length > 1) return serveMadaraWorkOrChapter(parts, res);
    if (url.searchParams.get("post_type") === "wp-manga" && url.searchParams.has("s")) return serveMadaraSearch(url, res);
    // قارئ الأعضاء (SPA) يبقى كما هو عند وجود توكن — بلا توكن: فهرس Madara عام
    // لإضافات Mihon/Tachiyomi التي تفتح /manga/ مباشرة (SSR بلا AJAX).
    if (url.searchParams.has("t")) return serveMangaPage(res);
    return serveMadaraIndexPage(url, res);
  }
  if (parts[0] !== "api") return sendJson(res, 404, { ok: false, error: "غير موجود" });

  const op = parts[2];
  if (op === "profile" && req.method === "GET") return handleMangaProfile(url, res);
  if (op === "comments" && req.method === "GET") return handleMangaComments(url, res);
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
    // دفاعي: أي استثناء غير متوقع في منطق العمليات يرد JSON وليس صفحة خطأ HTML —
    // الرد غير JSON كان يظهر للعضو كـ «رد غير صالح» عند قطع البروكسي أو خطأ داخلي.
    try {
      return await handleAction(payload, url, res);
    } catch (e) {
      return sendJson(res, 500, { ok: false, error: "خطأ داخلي غير متوقع — أعد المحاولة" });
    }
  }
  return sendJson(res, 404, { ok: false, error: "غير موجود" });
}

/** إعادة ضبط حالة الاختبار. */
export async function resetMangaWebForTests() {
  if (global.__mangaWebRate) global.__mangaWebRate.clear();
  if (global.__mangaWebAiRate) global.__mangaWebAiRate.clear();
  if (global.__mangaReadingPings) global.__mangaReadingPings.clear();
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
    const { resetMangaSiteLinksForTests } = await import("../core/mangaLinks.js");
    resetMangaSiteLinksForTests();
  } catch {}
  try {
    resetFreeReposForTests();
  } catch {}
}
