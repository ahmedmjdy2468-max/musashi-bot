/**
 * 🔱 MUSASHI BOT · core/mangasources/onma.js
 * محوّل Onma (onma.me) — موقع مانجا عربي.
 * البحث والتفاصيل تعمل برمجياً (تم اختبارها). صفحات القراءة تُحمّل عبر JavaScript وكابتشا
 * ولا تُقرأ برمجياً — لن نتجاوزها. لذلك: هذا المصدر بحث + رابط قراءة فقط.
 */

const config = {
  base: "https://onma.me",
  timeoutMs: 15000,
  minIntervalMs: 900,
};

export function configureOnma(overrides = {}) {
  Object.assign(config, overrides);
}

export function resetOnmaConfig() {
  config.base = "https://onma.me";
  config.timeoutMs = 15000;
  config.minIntervalMs = 900;
}

const UA = "Mozilla/5.0 (Linux; Android 13) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Mobile Safari/537.36";
let lastCall = 0;

async function httpGet(url) {
  const wait = lastCall + config.minIntervalMs - Date.now();
  if (wait > 0) await new Promise((r) => setTimeout(r, wait));
  lastCall = Date.now();
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), config.timeoutMs);
  try {
    const res = await fetch(url, { headers: { "User-Agent": UA, Accept: "text/html,*/*" }, signal: controller.signal, redirect: "follow" });
    if (res.status === 403 || res.status === 503) throw new Error("SOURCE_CHALLENGE");
    if (!res.ok) throw new Error(`ONMA_HTTP_${res.status}`);
    return res;
  } finally {
    clearTimeout(timer);
  }
}

export function stripTags(html) {
  return String(html || "")
    .replace(/<[^>]+>/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/\s+/g, " ")
    .trim();
}

function slugOf(url) {
  return String(url || "").split("/manga/")[1]?.split(/[?#]/)[0].replace(/\/+$/, "") || "";
}

export function parseSearchHtml(html, { limit = 6 } = {}) {
  const out = [];
  const seen = new Set();
  for (const m of html.matchAll(/<a[^>]+href="(https:\/\/onma\.me\/manga\/[^"]+)"[^>]*>([\s\S]{0,200}?)<\/a>/gi)) {
    if (out.length >= limit) break;
    const slug = slugOf(m[1]);
    if (!slug || seen.has(slug)) continue;
    const text = stripTags(m[2]);
    if (!text) continue;
    seen.add(slug);
    out.push({
      ref: `onma:${slug}`,
      title: text,
      titleEn: "",
      cover: null,
      statusLabel: "",
      lastChapter: null,
      lang: "ar",
    });
  }
  return out;
}

export async function searchOnma(query, { limit = 6 } = {}) {
  const res = await httpGet(`${config.base}/?s=${encodeURIComponent(query)}`);
  return parseSearchHtml(await res.text(), { limit });
}

export async function onmaDetails(ref) {
  const slug = String(ref).replace(/^onma:/, "");
  const res = await httpGet(`${config.base}/manga/${slug}`);
  const html = await res.text();
  const h1 = html.match(/<h1[^>]*>([^<]+)<\/h1>/)?.[1]?.trim();
  if (!h1) throw new Error("ONMA_NOT_FOUND");
  const cover = html.match(/class="[^"]*(?:thumb|poster)[^"]*"[^>]*(?:data-src|src)="([^"]+)"/i)?.[1]
    || html.match(/(?:data-src|src)="([^"]+\/uploads\/[^"]+\.(?:webp|jpg|jpeg|png)[^"]*)"/i)?.[1]
    || null;
  return {
    ref: `onma:${slug}`,
    title: h1,
    titleEn: "",
    cover,
    statusLabel: "",
    description: "",
    tags: [],
    lang: "ar",
    officialUrl: `${config.base}/manga/${slug}`,
  };
}
