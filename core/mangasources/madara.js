/**
 * 🔱 MUSASHI BOT · core/mangasources/madara.js
 * محرك مواقع Madara (ثيم ووردبريس شائع للمناهوا/المانجا).
 * يُمرَّر origin فقط (https://example.com) — بدون تجاوز Cloudflare/كابتشا.
 * إذا رد الموقع 403/503 يُرجع خطأ SOURCE_CHALLENGE بوضوح.
 */

import { isIP } from "node:net";
import { fetchChecked, isPrivateIp } from "../../lib/downloads/safeDownload.js";

const UA =
  "Mozilla/5.0 (Linux; Android 13) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Mobile Safari/537.36";

const DEFAULTS = {
  timeoutMs: 15000,
  minIntervalMs: 800,
  searchLimit: 12,
};

const lastCallByHost = new Map();

function hostKey(origin) {
  try {
    return new URL(origin).host;
  } catch {
    return "x";
  }
}

async function respectInterval(origin) {
  const key = hostKey(origin);
  const last = lastCallByHost.get(key) || 0;
  const wait = last + DEFAULTS.minIntervalMs - Date.now();
  if (wait > 0) await new Promise((r) => setTimeout(r, wait));
  lastCallByHost.set(key, Date.now());
}

export function stripTags(html) {
  return String(html || "")
    .replace(/<script[\s\S]*?<\/script>/gi, " ")
    .replace(/<style[\s\S]*?<\/style>/gi, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#0?39;/g, "'")
    .replace(/&nbsp;/gi, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function decodeEntities(s) {
  return String(s || "")
    .replace(/&amp;/g, "&")
    .replace(/&#0?39;/g, "'")
    .replace(/&quot;/g, '"')
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&#(\d+);/g, (_, n) => String.fromCharCode(Number(n)));
}

export function normalizeOrigin(raw) {
  let s = String(raw || "").trim();
  if (!s) return null;
  if (!/^https:\/\//i.test(s)) s = "https://" + s.replace(/^\/+/, "");
  try {
    const u = new URL(s);
    if (!u.hostname || u.hostname.length < 3) return null;
    // block local/private
    if (u.username || u.password) return null;
    const h = u.hostname.toLowerCase().replace(/^\[|\]$/g, "").replace(/\.$/, "");
    if (
      h === "localhost" || h.endsWith(".localhost") ||
      h.endsWith(".local") || h.endsWith(".internal") ||
      (isIP(h) && isPrivateIp(h))
    ) {
      return null;
    }
    return u.origin;
  } catch {
    return null;
  }
}

function absUrl(origin, href) {
  if (!href) return "";
  const h = decodeEntities(href).trim();
  if (!h || h.startsWith("data:")) return "";
  try {
    return new URL(h, origin).href;
  } catch {
    return "";
  }
}

/** صفحة فحص بوت ترد 200 HTML («One moment, please...») — ليست محتوى. */
export function isChallengeHtml(html) {
  const head = String(html || "").slice(0, 4000).toLowerCase();
  return ["one moment, please", "attention required", "cf-chl",
    "challenge-platform", "just a moment", "verify you are human"]
    .some((m) => head.includes(m));
}

async function httpGet(origin, pathOrUrl, { accept = "text/html,*/*" } = {}) {
  await respectInterval(origin);
  const url = pathOrUrl.startsWith("http") ? pathOrUrl : origin + pathOrUrl;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), DEFAULTS.timeoutMs);
  try {
    const res = await fetchChecked(url, {
      headers: {
        "User-Agent": UA,
        Accept: accept,
        "Accept-Language": "ar,en;q=0.8",
        Referer: origin + "/",
      },
      signal: controller.signal,
      allowDowngrade: false,
    });
    if (res.status === 403 || res.status === 503) throw new Error("SOURCE_CHALLENGE");
    if (!res.ok) throw new Error(`MADARA_HTTP_${res.status}`);
    try { if (isChallengeHtml(await res.clone().text())) throw new Error("SOURCE_CHALLENGE"); } catch (e) { if (e.message === "SOURCE_CHALLENGE") throw e; }
    return res;
  } finally {
    clearTimeout(timer);
  }
}

async function httpPostForm(origin, path, fields) {
  await respectInterval(origin);
  const body = fields == null ? "" : new URLSearchParams(fields).toString();
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), DEFAULTS.timeoutMs);
  try {
    const res = await fetchChecked(origin + path, {
      method: "POST",
      headers: {
        "User-Agent": UA,
        Accept: "*/*",
        "Content-Type": "application/x-www-form-urlencoded; charset=UTF-8",
        "X-Requested-With": "XMLHttpRequest",
        Referer: origin + "/",
      },
      body,
      signal: controller.signal,
      allowDowngrade: false,
    });
    if (res.status === 403 || res.status === 503) throw new Error("SOURCE_CHALLENGE");
    if (!res.ok) throw new Error(`MADARA_HTTP_${res.status}`);
    try { if (isChallengeHtml(await res.clone().text())) throw new Error("SOURCE_CHALLENGE"); } catch (e) { if (e.message === "SOURCE_CHALLENGE") throw e; }
    return res;
  } finally {
    clearTimeout(timer);
  }
}

/** استخراج عناصر بحث من HTML Madara الشائع */
export function parseMadaraSearchHtml(html, origin, { limit = 12 } = {}) {
  const out = [];
  const seen = new Set();
  // c-tabs-item__content / row c-tabs-item / tab-thumb / post-title
  const blocks = String(html || "").split(/class="[^"]*c-tabs-item__content[^"]*"/i).slice(1);
  const chunks = blocks.length ? blocks : String(html || "").split(/class="[^"]*row[^"]*c-tabs-item[^"]*"/i).slice(1);
  const use = chunks.length ? chunks : [String(html || "")];

  for (const block of use) {
    if (out.length >= limit) break;
    const href =
      block.match(/href="(https?:\/\/[^"]+\/manga\/[^"]+)"/i)?.[1] ||
      block.match(/href="(\/manga\/[^"]+)"/i)?.[1] ||
      block.match(/href="(https?:\/\/[^"]+\/series\/[^"]+)"/i)?.[1];
    if (!href) continue;
    const url = absUrl(origin, href).replace(/\/+$/, "");
    const slug = url.split("/manga/")[1]?.split("/")[0] || url.split("/series/")[1]?.split("/")[0];
    if (!slug || seen.has(slug)) continue;
    seen.add(slug);
    const title =
      stripTags(block.match(/class="[^"]*post-title[^"]*"[^>]*>[\s\S]*?<a[^>]*>([\s\S]*?)<\/a>/i)?.[1] || "") ||
      stripTags(block.match(/<h3[^>]*>([\s\S]*?)<\/h3>/i)?.[1] || "") ||
      slug;
    const cover =
      absUrl(origin, block.match(/data-src="([^"]+)"/i)?.[1] || "") ||
      absUrl(origin, block.match(/src="([^"]+)"/i)?.[1] || "");
    out.push({
      id: slug,
      title,
      coverUrl: cover,
      url,
    });
  }

  // fallback: any /manga/slug links
  if (!out.length) {
    const re = /href="((?:https?:\/\/[^"]+)?\/manga\/([a-z0-9][a-z0-9\-_%]+))\/?"/gi;
    let m;
    while ((m = re.exec(html)) && out.length < limit) {
      const slug = decodeURIComponent(m[2]);
      if (seen.has(slug)) continue;
      seen.add(slug);
      out.push({
        id: slug,
        title: slug.replace(/-/g, " "),
        coverUrl: "",
        url: absUrl(origin, m[1]).replace(/\/+$/, ""),
      });
    }
  }
  return out;
}

export function parseMadaraDetailsHtml(html, origin, slug) {
  const h1Title = stripTags(html.match(/<h1[^>]*>([\s\S]*?)<\/h1>/i)?.[1] || "");
  const ogTitle = stripTags(html.match(/property="og:title"\s+content="([^"]+)"/i)?.[1] || "");
  const suspicious = /^$|access denied|error|403|404|not found|\bforbidden\b/i;
  const title =
    (h1Title && !suspicious.test(h1Title) ? h1Title : "") ||
    (ogTitle && !suspicious.test(ogTitle) ? ogTitle : "") ||
    h1Title || slug;
  const cover =
    absUrl(origin, html.match(/property="og:image"\s+content="([^"]+)"/i)?.[1] || "") ||
    absUrl(origin, html.match(/class="[^"]*summary_image[\s\S]*?data-src="([^"]+)"/i)?.[1] || "") ||
    absUrl(origin, html.match(/class="[^"]*summary_image[\s\S]*?src="([^"]+)"/i)?.[1] || "");
  const description =
    stripTags(
      html.match(/class="[^"]*description-summary[\s\S]*?class="[^"]*summary__content[^"]*"[^>]*>([\s\S]*?)<\/div>/i)?.[1] ||
        html.match(/property="og:description"\s+content="([^"]+)"/i)?.[1] ||
        ""
    ).slice(0, 800);
  const author =
    stripTags(html.match(/class="[^"]*author-content[^"]*"[^>]*>([\s\S]*?)<\/div>/i)?.[1] || "").slice(0, 80);
  // post id for ajax chapters — يشمل نمط wp-manga-js-extra: manga_id":"113160"
  const postId =
    html.match(/data-post\s*=\s*"(\d+)"/i)?.[1] ||
    html.match(/id="post-(\d+)"/i)?.[1] ||
    html.match(/wp-manga-manga\s+(\d+)/i)?.[1] ||
    html.match(/manga_id[^0-9]{1,10}(\d+)/i)?.[1] ||
    null;
  return { title, coverUrl: cover, description, author, postId, url: `${origin}/manga/${slug}/` };
}

export function parseMadaraChaptersHtml(html, origin, slug) {
  const out = [];
  const seen = new Set();
  // li class="wp-manga-chapter"
  const re =
    /<li[^>]*class="[^"]*wp-manga-chapter[^"]*"[^>]*>[\s\S]*?<a[^>]+href="([^"]+)"[^>]*>([\s\S]*?)<\/a>/gi;
  let m;
  while ((m = re.exec(html))) {
    const href = absUrl(origin, m[1]).replace(/\/+$/, "");
    const name = stripTags(m[2]);
    if (!href || seen.has(href)) continue;
    seen.add(href);
    // chapter key = path after /manga/slug/
    let key = href.split(`/manga/${slug}/`)[1] || href.split("/").filter(Boolean).pop() || String(out.length + 1);
    key = key.replace(/\/+$/, "");
    out.push({
      id: key,
      key,
      title: name || key,
      number: name.match(/[\d.]+/)?.[0] || String(out.length + 1),
      url: href,
    });
  }
  return out;
}

export function parseMadaraPagesHtml(html, origin) {
  const pages = [];
  const seen = new Set();
  let im;
  const collect = (re, scope) => {
    while ((im = re.exec(scope))) {
      const tag = im[0];
      const src =
        tag.match(/data-src="([^"]+)"/i)?.[1] ||
        tag.match(/data-lazy-src="([^"]+)"/i)?.[1] ||
        tag.match(/data-cfsrc="([^"]+)"/i)?.[1] ||
        tag.match(/src="([^"]+)"/i)?.[1];
      const url = absUrl(origin, src);
      if (!url || seen.has(url)) continue;
      if (/\.svg(\?|$)/i.test(url) || /avatar|logo|icon|placeholder/i.test(url)) continue;
      seen.add(url);
      pages.push(url);
    }
  };
  // 0) الأدق: صور فصول Madara الصريحة في الصفحة كاملة —
  //    كلاس wp-manga-chapter-img دليل قاطع (بعض القوالب تُدخل
  //    أغلفة/أيقونات داخل القسم أو يُقطع القسم مبكراً)
  collect(/<img[^>]+class="[^"]*wp-manga-chapter-img[^"]*"[^>]*>/gi, html);
  if (pages.length) return pages;
  // reading-content images
  const section =
    html.match(/class="[^"]*reading-content[\s\S]*?(?=<div[^>]+class="[^"]*entry-header|<footer|$)/i)?.[0] ||
    html.match(/class="[^"]*read-container[\s\S]*?(?=<div[^>]+class="[^"]*entry-header|<footer|$)/i)?.[0] ||
    html;

  // احتياطاً: أي صور داخل القسم (لمواضيع Madara المعدّلة)
  collect(/<img[^>]+>/gi, section);

  // page_image in JS vars (some themes)
  if (!pages.length) {
    const jsRe = /["'](https?:\/\/[^"']+\.(?:jpg|jpeg|png|webp|gif)[^"']*)["']/gi;
    let jm;
    while ((jm = jsRe.exec(html))) {
      const url = jm[1];
      if (seen.has(url) || /avatar|logo|icon/i.test(url)) continue;
      seen.add(url);
      pages.push(url);
    }
  }
  return pages;
}

export async function madaraSearch(origin, query, { limit = DEFAULTS.searchLimit } = {}) {
  const q = String(query || "").trim();
  if (!q) return [];
  // 1) AJAX search
  try {
    const res = await httpPostForm(origin, "/wp-admin/admin-ajax.php", {
      action: "wp-manga-search-manga",
      title: q,
    });
    const text = await res.text();
    // sometimes JSON array of {title, url, type}
    try {
      const json = JSON.parse(text);
      if (Array.isArray(json) && json.length) {
        return json.slice(0, limit).map((it, i) => {
          const url = absUrl(origin, it.url || it.href || "").replace(/\/+$/, "");
          const slug =
            url.split("/manga/")[1]?.split("/")[0] ||
            String(it.slug || it.id || `r${i}`).replace(/[^a-z0-9\-_]/gi, "");
          return {
            id: slug,
            title: stripTags(it.title || it.name || slug),
            coverUrl: absUrl(origin, it.thumb || it.cover || it.image || ""),
            url: url || `${origin}/manga/${slug}/`,
          };
        });
      }
    } catch {
      // HTML fragment
      const parsed = parseMadaraSearchHtml(text, origin, { limit });
      if (parsed.length) return parsed;
    }
  } catch (e) {
    if (e?.message === "SOURCE_CHALLENGE") throw e;
  }

  // 2) Fallback GET search
  const res = await httpGet(origin, `/?s=${encodeURIComponent(q)}&post_type=wp-manga`);
  const html = await res.text();
  return parseMadaraSearchHtml(html, origin, { limit });
}

export async function madaraDetails(origin, slug) {
  const s = String(slug || "").replace(/^\/+|\/+$/g, "");
  const res = await httpGet(origin, `/manga/${s.split("/").map(encodeURIComponent).join("/")}/`);
  const html = await res.text();
  return parseMadaraDetailsHtml(html, origin, s);
}

export async function madaraChapters(origin, slug, postId = null) {
  const s = String(slug || "").replace(/^\/+|\/+$/g, "");
  // 0) النمط الحديث (كما تفعل إضافات Mihon/Tachiyomi الرسمية):
  //    POST {origin}/manga/{slug}/ajax/chapters/ بجسم فارغ وترويسات XHR
  try {
    const res = await httpPostForm(origin, `/manga/${s.split("/").map(encodeURIComponent).join("/")}/ajax/chapters/`, null);
    const html = await res.text();
    const chs = parseMadaraChaptersHtml(html, origin, s);
    if (chs.length) return chs;
  } catch (e) {
    if (e?.message === "SOURCE_CHALLENGE") throw e;
  }
  // 1) النمط القديم: admin-ajax manga_get_chapters بالمعرّف الرقمي
  if (postId) {
    try {
      const res = await httpPostForm(origin, "/wp-admin/admin-ajax.php", {
        action: "manga_get_chapters",
        manga: String(postId),
      });
      const html = await res.text();
      const chs = parseMadaraChaptersHtml(html, origin, s);
      if (chs.length) return chs;
    } catch (e) {
      if (e?.message === "SOURCE_CHALLENGE") throw e;
    }
  }
  const res = await httpGet(origin, `/manga/${s.split("/").map(encodeURIComponent).join("/")}/`);
  const html = await res.text();
  let chs = parseMadaraChaptersHtml(html, origin, s);
  if (!chs.length) {
    // try extract post id then ajax
    const d = parseMadaraDetailsHtml(html, origin, s);
    if (d.postId) {
      try {
        const res2 = await httpPostForm(origin, "/wp-admin/admin-ajax.php", {
          action: "manga_get_chapters",
          manga: String(d.postId),
        });
        chs = parseMadaraChaptersHtml(await res2.text(), origin, s);
      } catch {}
    }
  }
  return chs;
}

export async function madaraChapterPages(origin, slug, chapterKey) {
  const s = String(slug || "").replace(/^\/+|\/+$/g, "");
  const ch = String(chapterKey || "").replace(/^\/+|\/+$/g, "");
  const path = `/manga/${s.split("/").map(encodeURIComponent).join("/")}/${ch.split("/").map(encodeURIComponent).join("/")}/`;
  const res = await httpGet(origin, path);
  const html = await res.text();
  const pages = parseMadaraPagesHtml(html, origin);
  if (!pages.length) throw new Error("NO_PAGES");
  return pages;
}

export async function madaraFetchImageBuffer(url, origin = null) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), DEFAULTS.timeoutMs);
  try {
    const res = await fetchChecked(url, {
      headers: {
        "User-Agent": UA,
        Accept: "image/avif,image/webp,image/*,*/*;q=0.8",
        Referer: origin ? origin + "/" : undefined,
      },
      signal: controller.signal,
      allowDowngrade: false,
    });
    if (res.status === 403 || res.status === 503) throw new Error("SOURCE_CHALLENGE");
    if (!res.ok) throw new Error(`IMAGE_HTTP_${res.status}`);
    const cap = 25 * 1024 * 1024;
    if (Number(res.headers.get("content-length") || 0) > cap) throw new Error("IMAGE_TOO_LARGE");
    const buf = Buffer.from(await res.arrayBuffer());
    if (buf.length > cap) throw new Error("IMAGE_TOO_LARGE");
    return buf;
  } finally {
    clearTimeout(timer);
  }
}

/** اختبار سريع: هل الموقع يبدو Madara ومتاح؟ */
export async function testMadaraSite(rawOrigin) {
  const origin = normalizeOrigin(rawOrigin);
  if (!origin) return { ok: false, error: "رابط غير صالح — استخدم https://example.com" };
  try {
    const res = await httpGet(origin, "/");
    const html = await res.text();
    const looksMadara =
      /wp-manga|madara|manga-title|wp-manga-chapter|c-tabs-item/i.test(html) ||
      /\/manga\//i.test(html);
    // soft check — still allow if homepage loads (some themes hide keywords)
    return {
      ok: true,
      origin,
      looksMadara,
      note: looksMadara
        ? "يبدو موقع Madara — يمكن إضافته"
        : "تم الوصول للموقع — إن لم يكن Madara قد يفشل البحث/الفصول",
    };
  } catch (e) {
    if (e?.message === "SOURCE_CHALLENGE") {
      return { ok: false, error: "الموقع محمي (Cloudflare/تحدّي) — لا يمكن إضافته حالياً." };
    }
    if (e?.name === "AbortError") return { ok: false, error: "انتهت مهلة الاتصال بالموقع." };
    if (e?.code === "blocked_host") return { ok: false, error: "هذا العنوان يشير إلى شبكة داخلية/خاصة وتم رفضه لأسباب أمنية." };
    if (e?.code === "network") return { ok: false, error: "لم أستطع الوصول للموقع — تعذّر حل عنوانه. تأكد أن الرابط مكتوب صحيحاً." };
    const cause = String(e?.cause?.code || e?.code || "");
    if (/ENOTFOUND|EAI_AGAIN/i.test(cause)) return { ok: false, error: "لم أستطع الوصول للموقع — تعذّر حل عنوانه. تأكد أن الرابط مكتوب صحيحاً." };
    if (/ECONNREFUSED/i.test(cause)) return { ok: false, error: "الموقع رفض الاتصال — قد يكون معطلاً أو يحجب السيرفرات." };
    if (/CERT/i.test(cause)) return { ok: false, error: "شهادة الأمان (HTTPS) في هذا الموقع غير سليمة." };
    if (/^MADARA_HTTP_404$/i.test(e?.message || "")) return { ok: false, error: "الموقع رد 404 (غير موجود) — تأكد أن الرابط صحيح ويعمل من المتصفح." };
    if (/^MADARA_HTTP_5\d\d$/i.test(e?.message || "")) return { ok: false, error: `الموقع يعطي عطلاً مؤقتاً (${String(e.message).replace("MADARA_HTTP_", "")}) — أعد المحاولة بعد قليل.` };
    return { ok: false, error: `تعذّر الوصول للموقع (${e?.message || "خطأ شبكة"}) — تأكد أن الرابط HTTPS يعمل من المتصفح.` };
  }
}

/**
 * يبني محوّل مصادر موحّد لموقع Madara واحد.
 * ref format: madara_<hash>:<slug>
 * chapter ref: madara_<hash>:<slug>:<chapterKey>
 */
export function buildMadaraAdapter(origin, { id, label } = {}) {
  const o = normalizeOrigin(origin);
  if (!o) throw new Error("INVALID_ORIGIN");
  const adapterId = id || `madara_${hostKey(o).replace(/[^a-z0-9]/gi, "").slice(0, 24)}`;
  const name = label || hostKey(o);

  return {
    id: adapterId,
    label: name,
    kind: "scrape",
    official: false,
    reading: "full",
    origin: o,
    search: async (q, opts = {}) => {
      const items = await madaraSearch(o, q, opts);
      return items.map((it) => ({
        id: `${adapterId}:${it.id}`,
        title: it.title,
        coverUrl: it.coverUrl,
        sourceLabel: name,
        sourceReading: "full",
      }));
    },
    details: async (ref) => {
      const slug = String(ref).replace(new RegExp(`^${adapterId}:`), "");
      const d = await madaraDetails(o, slug);
      return {
        id: `${adapterId}:${slug}`,
        title: d.title,
        coverUrl: d.coverUrl,
        description: d.description,
        author: d.author,
        url: d.url,
        postId: d.postId,
        sourceLabel: name,
      };
    },
    chapters: async (ref) => {
      const slug = String(ref).replace(new RegExp(`^${adapterId}:`), "");
      let postId = null;
      try {
        const d = await madaraDetails(o, slug);
        postId = d.postId;
      } catch {}
      const chs = await madaraChapters(o, slug, postId);
      return chs.map((c) => ({
        id: `${adapterId}:${slug}:${c.key}`,
        key: c.key,
        title: c.title,
        number: c.number,
        url: c.url,
      }));
    },
    chapterPages: async (chapterRef) => {
      const raw = String(chapterRef || "");
      const parts = raw.split(":");
      // madara_xxx:slug:chapter
      const slug = parts[1];
      const chapterKey = parts.slice(2).join(":");
      if (!slug || !chapterKey) throw new Error("BAD_CHAPTER_REF");
      return madaraChapterPages(o, slug, chapterKey);
    },
    fetchImageBuffer: (url) => madaraFetchImageBuffer(url, o),
    officialUrl: (ref) => {
      const slug = String(ref).replace(new RegExp(`^${adapterId}:`), "").split(":")[0];
      return `${o}/manga/${slug}/`;
    },
  };
}

export default {
  normalizeOrigin,
  testMadaraSite,
  buildMadaraAdapter,
  madaraSearch,
  madaraDetails,
  madaraChapters,
  madaraChapterPages,
};
