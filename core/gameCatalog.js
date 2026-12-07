import fs from "node:fs";
import dns from "node:dns/promises";
import { isIP } from "node:net";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
export const GAME_CATALOG_PATH = path.join(ROOT, "data", "games.json");
// كتالوج افتراضي يُشحن مع الحزمة: يُستخدم فقط إذا لم يوجد data/games.json (نشر جديد)
// حتى لا يتعطل دليل الألعاب بـ ENOENT. ملف المستخدم الحقيقي له الأولوية دائماً.
export const GAME_CATALOG_DEFAULT_PATH = path.join(ROOT, "data", "games.default.json");
export const GAME_CATEGORIES = ["ألغاز", "أركيد", "سباق", "تفكير", "مهارة", "ألعاب نصية"];
export const TEXT_GAME_ENGINES = new Set(["guess-number", "text-rps", "riddle", "quiz", "math-sprint"]);
const LOCAL_LINK_RE = /^\/games\/[a-z0-9-]{1,48}$/;
let cache = { mtime: -1, games: [] };

export function normalizeGameUrl(raw) {
  if (!raw) return "";
  if (raw.startsWith("/")) return raw.replace(/\/$/, "");
  const url = new URL(raw);
  url.searchParams.sort();
  return url.href.replace(/\/$/, "");
}

export function validateGameEntry(entry, existing = []) {
  if (!entry || typeof entry !== "object" || Array.isArray(entry)) throw new Error("يجب أن تكون اللعبة كائناً منظمًا.");
  const fields = ["id", "name", "category", "type", "url", "description"];
  if (Object.keys(entry).sort().join("|") !== fields.slice().sort().join("|")) {
    throw new Error("الحقول المطلوبة حصراً: id, name, category, type, url, description.");
  }
  if (typeof entry.id !== "string" || !/^[a-z0-9][a-z0-9-]{1,47}$/.test(entry.id)) throw new Error("المعرّف يجب أن يكون إنجليزيًا صغيرًا ويفصل بين كلماته بشرطة.");
  if (typeof entry.name !== "string" || entry.name.trim().length < 2 || entry.name.trim().length > 48) throw new Error("اسم اللعبة مطلوب (2–48 حرفًا).");
  if (!GAME_CATEGORIES.includes(entry.category)) throw new Error(`التصنيف يجب أن يكون واحداً من: ${GAME_CATEGORIES.join("، ")}.`);
  if (!['link', 'text'].includes(entry.type)) throw new Error('النوع يجب أن يكون "link" أو "text".');
  if (entry.type === "text" && !TEXT_GAME_ENGINES.has(entry.id)) throw new Error("اللعبة النصية تحتاج محرّكاً في modules/games/catalog.js قبل إدراجها.");
  if (typeof entry.description !== "string" || entry.description.trim().length < 4 || entry.description.trim().length > 120) throw new Error("الوصف مطلوب (4–120 حرفًا).");
  if (entry.type === "text" && entry.url !== null) throw new Error("الألعاب النصية يجب أن يكون url لها null.");
  if (entry.type === "link") {
    if (typeof entry.url !== "string" || entry.url.length > 700) throw new Error("رابط اللعبة مطلوب.");
    if (!LOCAL_LINK_RE.test(entry.url)) {
      let url;
      try { url = new URL(entry.url); } catch { throw new Error("الرابط غير صالح."); }
      assertPublicHttps(url);
    }
  }
  const duplicateId = existing.find((g) => g.id.toLowerCase() === entry.id.toLowerCase());
  if (duplicateId) throw new Error(`المعرّف مستخدم مسبقاً في اللعبة «${duplicateId.name}».`);
  if (entry.url && existing.some((g) => g.url && normalizeGameUrl(g.url) === normalizeGameUrl(entry.url))) throw new Error("الرابط مستخدم مسبقاً في الكتالوج.");
  return { id: entry.id.trim(), name: entry.name.trim(), category: entry.category, type: entry.type, url: entry.url, description: entry.description.trim() };
}

export function hasLocalGameRoute(entry) {
  if (!entry?.url?.startsWith("/games/")) return true;
  const id = entry.url.slice("/games/".length);
  const escaped = id.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const source = fs.readFileSync(path.join(ROOT, "lib", "gamesWeb.js"), "utf8");
  const match = source.match(new RegExp(`(?:["']${escaped}["']|\\b${escaped})\\s*:\\s*\\{\\s*file:\\s*["']([^"']+)["']`));
  if (!match) return false;
  const htmlPath = path.join(ROOT, "lib", "webgames", match[1]);
  if (!fs.existsSync(htmlPath)) return false;
  return /<meta\s+[^>]*name=["']viewport["']/i.test(fs.readFileSync(htmlPath, "utf8"));
}

function parseCatalog(games) {
  if (!Array.isArray(games)) throw new Error("ملف كتالوج الألعاب يجب أن يحتوي مصفوفة JSON.");
  const seen = new Set();
  const valid = [];
  for (const game of games) {
    let clean;
    try {
      clean = validateGameEntry(game, []);
    } catch {
      continue; // إدخال تالف: يُتخطى بدل تعطيل الدليل كاملاً
    }
    if (seen.has(clean.id)) continue;
    if (clean.type === "link" && clean.url.startsWith("/games/") && !hasLocalGameRoute(clean)) continue;
    seen.add(clean.id);
    valid.push(clean);
  }
  return valid;
}

export function loadGameCatalog() {
  let stat = null;
  try {
    stat = fs.statSync(GAME_CATALOG_PATH);
  } catch {
    stat = null; // الملف غير موجود (نشر جديد) — لا نرمي الخطأ
  }
  if (!stat) {
    try {
      const defStat = fs.statSync(GAME_CATALOG_DEFAULT_PATH);
      const defKey = `default:${defStat.mtimeMs}`;
      if (cache.mtime === defKey) return cache.games;
      const games = parseCatalog(JSON.parse(fs.readFileSync(GAME_CATALOG_DEFAULT_PATH, "utf8")));
      cache = { mtime: defKey, games };
      return games;
    } catch {
      return []; // لا يوجد حتى الافتراضي: كتالوج فارغ بدل انهيار الدليل
    }
  }
  if (cache.mtime === stat.mtimeMs) return cache.games;
  const games = parseCatalog(JSON.parse(fs.readFileSync(GAME_CATALOG_PATH, "utf8")));
  cache = { mtime: stat.mtimeMs, games };
  return games;
}

function assertPublicHttps(url) {
  if (url.protocol !== "https:" || url.username || url.password || url.hash) throw new Error("استخدم رابط HTTPS عامًا بلا بيانات دخول أو جزء #.");
  const host = url.hostname.toLowerCase().replace(/^\[|\]$/g, "");
  if (host === "localhost" || host.endsWith(".localhost") || host.endsWith(".local") || host.endsWith(".internal") || !host.includes(".")) {
    if (!isIP(host)) throw new Error("لا تقبل روابط المضيف المحلي أو الشبكة الخاصة.");
  }
  const parts = host.split(".").map(Number);
  if (isIP(host) === 4 && (parts[0] === 0 || parts[0] === 10 || parts[0] === 127 || parts[0] >= 224 ||
      (parts[0] === 169 && parts[1] === 254) || (parts[0] === 172 && parts[1] >= 16 && parts[1] <= 31) ||
      (parts[0] === 192 && parts[1] === 168) || (parts[0] === 100 && parts[1] >= 64 && parts[1] <= 127))) {
    throw new Error("لا تقبل روابط عناوين IP خاصة أو محلية.");
  }
  if (isIP(host) === 6 && (host === "::" || host === "::1" || /^f[cd]/i.test(host) || /^fe[89ab]/i.test(host) || /^ff/i.test(host) || host.toLowerCase().startsWith("::ffff:"))) {
    throw new Error("لا تقبل روابط عناوين IP خاصة أو محلية.");
  }
}

async function assertPublicTarget(url) {
  assertPublicHttps(url);
  if (isIP(url.hostname)) return;
  const addresses = await dns.lookup(url.hostname, { all: true }).catch(() => []);
  if (!addresses.length) throw new Error("تعذر العثور على عنوان عام لهذا النطاق.");
  for (const address of addresses) {
    const ipHost = isIP(address.address) === 6 ? `[${address.address}]` : address.address;
    assertPublicHttps(new URL(`https://${ipHost}/`));
  }
}

/** تحقق خارجي اختياري عند إدراج رابط ويب جديد: HTTPS، استجابة HTML، ووسم viewport ملائم للجوال. */
export async function checkMobileGameUrl(rawUrl, { timeoutMs = 6000 } = {}) {
  const url = new URL(rawUrl);
  await assertPublicTarget(url);
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    let response;
    for (let redirects = 0; redirects <= 4; redirects += 1) {
      response = await fetch(url, { signal: controller.signal, redirect: "manual", headers: { Accept: "text/html" } });
      if (![301, 302, 303, 307, 308].includes(response.status)) break;
      const location = response.headers.get("location");
      if (!location || redirects === 4) throw new Error("إعادة توجيه غير صالحة أو طويلة جداً.");
      url = new URL(location, url);
      await assertPublicTarget(url);
    }
    if (!response.ok) throw new Error(`الرابط أعاد HTTP ${response.status}.`);
    const type = response.headers.get("content-type") || "";
    if (!type.includes("text/html")) throw new Error("الرابط لا يشير إلى صفحة HTML مباشرة.");
    const reader = response.body?.getReader();
    if (!reader) throw new Error("تعذر قراءة صفحة اللعبة.");
    const decoder = new TextDecoder();
    let html = "", total = 0;
    while (total < 1_000_000) {
      const { done, value } = await reader.read();
      if (done) break;
      total += value.byteLength;
      html += decoder.decode(value, { stream: true });
    }
    await reader.cancel().catch(() => {});
    const viewport = html.match(/<meta\s+[^>]*name=["']viewport["'][^>]*content=["']([^"']+)["']/i)?.[1] ||
      html.match(/<meta\s+[^>]*content=["']([^"']+)["'][^>]*name=["']viewport["']/i)?.[1] || "";
    if (!/width\s*=\s*device-width/i.test(viewport)) throw new Error("لم أجد وسم viewport بعرض شاشة الجهاز؛ اختبرها أو استضف نسخة متجاوبة قبل إضافتها.");
    return { ok: true, finalUrl: response.url };
  } catch (error) {
    if (error?.name === "AbortError") throw new Error("انتهت مهلة التحقق من الرابط.");
    throw error;
  } finally {
    clearTimeout(timer);
  }
}
