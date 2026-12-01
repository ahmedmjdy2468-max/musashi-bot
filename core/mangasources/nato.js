/**
 * 🔱 MUSASHI BOT · core/mangasources/nato.js
 * محوّل NatoManga (خليفة شبكة MangaKakalot) — شكل الموقع HTML عام بلا حماية تُتجاوَز.
 * البحث والتفاصيل من natomanga.com، الفصول عبر نقطة JSON الرسمية للموقع، وصفحات القراءة من saiyanmanga.com.
 * الصور WebP — تُخزَّن كما هي في CBZ، ولا تُضمّ في PDF (تراجع آمن إلى CBZ).
 */

const config = {
  searchBase: "https://www.natomanga.com",
  chaptersApiBase: "https://www.natomanga.com",
  readerBase: "https://www.saiyanmanga.com",
  timeoutMs: 15000,
  minIntervalMs: 900,
};

export function configureNato(overrides = {}) {
  Object.assign(config, overrides);
}

export function resetNatoConfig() {
  config.searchBase = "https://www.natomanga.com";
  config.chaptersApiBase = "https://www.natomanga.com";
  config.readerBase = "https://www.saiyanmanga.com";
  config.timeoutMs = 15000;
  config.minIntervalMs = 900;
}

const UA = "Mozilla/5.0 (Linux; Android 13) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Mobile Safari/537.36";
let lastCall = 0;

async function respectInterval() {
  const wait = lastCall + config.minIntervalMs - Date.now();
  if (wait > 0) await new Promise((r) => setTimeout(r, wait));
}

async function httpGet(url, { accept = "text/html,*/*" } = {}) {
  await respectInterval();
  lastCall = Date.now();
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), config.timeoutMs);
  try {
    const res = await fetch(url, { headers: { "User-Agent": UA, Accept: accept }, signal: controller.signal, redirect: "follow" });
    if (res.status === 403 || res.status === 503) throw new Error("SOURCE_CHALLENGE");
    if (!res.ok) throw new Error(`NATO_HTTP_${res.status}`);
    return res;
  } finally {
    clearTimeout(timer);
  }
}

export function stripTags(html) {
  return String(html || "")
    .replace(/<[^>]+>/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#039;|&#39;/g, "'")
    .replace(/&nbsp;/gi, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function decodeEntities(s) {
  return String(s || "").replace(/&amp;/g, "&").replace(/&#0?39;/g, "'").replace(/&quot;/g, '"').replace(/&lt;/g, "<").replace(/&gt;/g, ">");
}

export function slugOf(url) {
  return String(url || "").split("/manga/")[1]?.replace(/\/+$/, "") || "";
}

export function parseSearchHtml(html, { limit = 8 } = {}) {
  const out = [];
  const blocks = html.split('class="story_item"').slice(1);
  for (const block of blocks) {
    if (out.length >= limit) break;
    const url = block.match(/href="(https:\/\/(?:www\.)?(?:natomanga\.com|mangakakalot\.[a-z]+)\/manga\/[^"]+)"/)?.[1];
    const title = block.match(/<h3[^>]*>\s*<a[^>]*>([\s\S]*?)<\/a>/)?.[1] || block.match(/title="([^"]+)"/)?.[1];
    const cover = block.match(/<img[^>]+src="([^"]+)"[^>]*alt="[^"]*"/)?.[1] || block.match(/<img[^>]+src="([^"]+\.(?:webp|jpg|jpeg|png)[^"]*)"/)?.[1];
    const latest = block.match(/([\d.]+)\s*chap/i)?.[1];
    if (!url || !title) continue;
    out.push({
      ref: `nato:${slugOf(url)}`,
      title: decodeEntities(stripTags(title)),
      titleEn: decodeEntities(stripTags(title)),
      cover: cover || null,
      statusLabel: "",
      lastChapter: latest || null,
      lang: "en",
    });
  }
  return out;
}

export async function searchNato(query, { limit = 8 } = {}) {
  const res = await httpGet(`${config.searchBase}/search/story/${encodeURIComponent(query)}`);
  return parseSearchHtml(await res.text(), { limit });
}

/** يستخرج قيمة حقل بعد تسميته (Author(s): / Status:) متوقفاً عند أول تسمية تالية — يتحمّل بنية <li> أو <p>. */
function fieldAfter(html, markerRe, stopLabels) {
  const m = html.match(markerRe);
  if (!m) return "";
  const chunk = stripTags(html.slice(m.index + m[0].length, m.index + m[0].length + 500));
  let stop = chunk.length;
  for (const s of stopLabels) {
    const at = chunk.toLowerCase().indexOf(s.toLowerCase());
    if (at >= 0 && at < stop) stop = at;
  }
  return chunk.slice(0, stop).replace(/[\s:,]+$/, "").trim();
}

export function parseDetailsHtml(html) {
  const h1 = html.match(/manga-info-text">\s*<li>\s*<h1>([^<]+)<\/h1>/)?.[1]
    || html.match(/<h1[^>]*>([^<]+)<\/h1>/)?.[1];
  const author = fieldAfter(html, /Author\(s\)\s*:\s*/i, ["status", "last updated", "view", "rating", "genre"]);
  const status = fieldAfter(html, /\bStatus\s*:\s*/i, ["last updated", "view", "rating", "genre", "summary"]);
  const cover = html.match(/manga-info-pic">\s*<img[^>]*src="([^"]+)"/)?.[1]
    || html.match(/<img[^>]+src="([^"]+\.(?:webp|jpg|jpeg|png)[^"]*)"/i)?.[1]
    || null;

  const summaryMatch = html.match(/summary:\s*<\/(?:p|h2|h3)>\s*([\s\S]{0,3000}?)(?:SHOW MORE|<\/div>|$)/i);
  let description = summaryMatch ? stripTags(summaryMatch[1]).slice(0, 900) : "";
  if (!description) {
    const descStart = html.indexOf('class="description"');
    if (descStart >= 0) {
      const chunk = html.slice(descStart, descStart + 4000);
      const end = chunk.indexOf("</div>") >= 0 ? chunk.indexOf("</div>") : 4000;
      const text = stripTags(chunk.slice(0, end));
      if (!/New Feature|MangaNato/i.test(text)) description = text.slice(0, 900);
    }
  }

  const scopeAt = html.indexOf('class="genres"');
  const scope = scopeAt >= 0 ? html.slice(scopeAt, scopeAt + 4000) : html.slice(0, 20000);
  const genres = [];
  for (const m of scope.matchAll(/(?:manga-list\/category|\/genre)\/[^"]*"[^>]*>([^<]+)</g)) {
    const g = decodeEntities(m[1]).trim();
    if (g && g !== "Genres" && !genres.includes(g)) genres.push(g);
    if (genres.length >= 10) break;
  }

  return {
    title: decodeEntities(h1 || "").trim(),
    titleEn: decodeEntities(h1 || "").trim(),
    author,
    statusLabel: status,
    cover,
    description,
    tags: genres,
  };
}

export async function natoDetails(ref) {
  const slug = String(ref).replace(/^nato:/, "");
  const res = await httpGet(`${config.searchBase}/manga/${slug}`);
  const d = parseDetailsHtml(await res.text());
  if (!d.title) throw new Error("NATO_NOT_FOUND");
  return { ...d, ref: `nato:${slug}`, lang: "en", officialUrl: `${config.searchBase}/manga/${slug}` };
}

export function parseChaptersJson(json, slug) {
  const arr = json?.data?.chapters;
  if (!Array.isArray(arr)) throw new Error("NATO_CHAPTERS_BAD");
  return arr.map((c) => ({
    id: `nato:${slug}:${c.chapter_slug}`,
    chapter: String(c.chapter_num ?? ""),
    title: c.chapter_name ? String(c.chapter_name).replace(/^Chapter\s*/i, "") : "",
    pages: null,
    lang: "en",
  }));
}

export async function natoChapters(ref) {
  const slug = String(ref).replace(/^nato:/, "");
  const res = await httpGet(`${config.chaptersApiBase}/api/manga/${slug}/chapters`, { accept: "application/json" });
  const json = await res.json();
  return parseChaptersJson(json, slug);
}

export function parseChapterPageImages(html) {
  const urls = [...html.matchAll(/(?:data-src|src)="(https?:\/\/[^"]+\.(?:webp|jpg|jpeg|png)[^"]*)"/gi)]
    .map((m) => m[1])
    .filter((u) => !/thumb|logo|icon|favicon|banner|avatar/i.test(u));
  return [...new Set(urls)];
}

export async function natoChapterPages(chapterRef) {
  const rest = String(chapterRef).replace(/^nato:/, "");
  const [slug, chapterSlug] = rest.split(":");
  if (!slug || !chapterSlug) throw new Error("NATO_BAD_CHAPTER_REF");
  const res = await httpGet(`${config.readerBase}/manga/${slug}/${chapterSlug}`);
  const pages = parseChapterPageImages(await res.text());
  if (!pages.length) throw new Error("NO_PAGES");
  return { baseUrl: config.readerBase, hash: chapterSlug, pages };
}

const imgLastCall = { value: 0 };

export async function natoFetchImageBuffer(url) {
  const wait = imgLastCall.value + config.minIntervalMs - Date.now();
  if (wait > 0) await new Promise((r) => setTimeout(r, wait));
  imgLastCall.value = Date.now();
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), config.timeoutMs);
  try {
    const res = await fetch(url, { headers: { "User-Agent": UA }, signal: controller.signal, redirect: "follow" });
    if (!res.ok) throw new Error(`NATO_IMG_HTTP_${res.status}`);
    return Buffer.from(await res.arrayBuffer());
  } finally {
    clearTimeout(timer);
  }
}
