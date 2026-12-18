/**
 * 🔱 MUSASHI BOT · lib/buildVersion.js
 * مصدر واحد لرقم البناء (build version) المستخدم في كسر الكاش:
 * - الرقم الأساسي من package.json الجذري (مكان واحد يُرفع عند الإصدار).
 * - بصمة محتوى قصيرة من ملفات الهيكل (أنمي/مانجا/واجهة مشتركة) تُحسب
 *   تلقائيًا، فأي إصلاح ساخن دون رفع رقم الإصدار يغيّر البناء وحده
 *   وتصل النسخة الجديدة فورًا (واتساب WebView + Service Worker).
 * روابط البوت تضيف ?v=<build> خلف زر CTA الأخضر فقط — لا رابط طويل
 * ظاهر في نص الرسالة أبدًا.
 * هنا أيضًا ثوابت ترويسات الكاش/CSP المشتركة لخوادم الويب حتى لا
 * تتفرق القيم بين الملفات.
 */
import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { fileURLToPath } from "node:url";

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");

/* ملفات الهيكل التي تغييرها يجب أن يكسر كاش العميل فورًا. */
const SHELL_FILES = [
  "anime-site/public/index.html",
  "anime-site/public/app.js",
  "anime-site/public/styles.css",
  "anime-site/public/sw.js",
  "manga-site/index.html",
  "manga-site/sw.js",
  "lib/webgames/musashi-ui.js",
];

let cached = { key: "", value: "" };

function computeBuildVersion() {
  let base = "0.0.0";
  try {
    base = String(JSON.parse(fs.readFileSync(path.join(ROOT, "package.json"), "utf8")).version || base);
  } catch { /* غياب package.json لا يكسر الروابط */ }
  const stats = SHELL_FILES.map((rel) => {
    try {
      const st = fs.statSync(path.join(ROOT, rel));
      return `${rel}:${st.size}:${Math.trunc(st.mtimeMs)}`;
    } catch { return `${rel}:missing`; }
  });
  const key = `${base}|${stats.join("|")}`;
  if (cached.key === key && cached.value) return cached.value;
  const hash = crypto.createHash("sha256");
  for (const rel of SHELL_FILES) {
    try { hash.update(fs.readFileSync(path.join(ROOT, rel))); } catch { hash.update(rel); }
    hash.update("\0");
  }
  const value = `${base}-${hash.digest("hex").slice(0, 10)}`;
  cached = { key, value };
  return value;
}

/** رقم البناء الحالي — يُعاد حسابه عند تغيّر أي ملف هيكل على القرص. */
export function buildVersion() {
  return computeBuildVersion();
}

/** إضافة ?v=<build> لرابط (قبل #) دون تكرار إن وُجد v أصلًا. */
export function withBuildVersion(url) {
  const raw = String(url || "");
  if (!raw) return raw;
  const [beforeHash, ...hashParts] = raw.split("#");
  const hash = hashParts.length ? `#${hashParts.join("#")}` : "";
  if (/[?&]v=/.test(beforeHash)) return raw;
  const sep = beforeHash.includes("?") ? "&" : "?";
  return `${beforeHash}${sep}v=${encodeURIComponent(buildVersion())}${hash}`;
}

/* ── ترويسات كاش موحّدة ──────────────────────────────────────────
 * SW وHTML: لا نسخة قديمة أبدًا. no-store للـSW تحديدًا لأن بعض
 * طبقات الكاش الوسيطة (قواعد CDN للامتدادات الثابتة) كانت تفرض
 * max-age=14400 على sw.js رغم no-cache من الأصل؛ CDN-Cache-Control
 * يطلب من الـCDN نفسه عدم التخزين. */
export const NO_STORE_CACHE = "no-store, no-cache, must-revalidate";
export const REVALIDATE_CACHE = "no-cache, must-revalidate";
export const NO_STORE_HEADERS = Object.freeze({
  "Cache-Control": NO_STORE_CACHE,
  "CDN-Cache-Control": "no-store",
  "Cloudflare-CDN-Cache-Control": "no-store",
});
export const REVALIDATE_HEADERS = Object.freeze({
  "Cache-Control": REVALIDATE_CACHE,
  "CDN-Cache-Control": "no-store",
  "Cloudflare-CDN-Cache-Control": "no-store",
});

/* CSP لصفحات الويب الداخلية ذات السكربت/الستايل المضمّن
 * (بنك/مركز ألعاب/عشائر/شطرنج/ألعاب): inline ضروري لبنيتها الحالية،
 * وما عداه مقفل على نفس الأصل + خطوط Google + صور https (أفاتار). */
export const INLINE_PAGE_CSP =
  "default-src 'self'; script-src 'self' 'unsafe-inline'; " +
  "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; " +
  "font-src 'self' data: https://fonts.gstatic.com; " +
  "img-src 'self' data: blob: https:; media-src 'self' data: blob:; " +
  "connect-src 'self'; worker-src 'self' blob:; manifest-src 'self'; " +
  "object-src 'none'; base-uri 'self'; form-action 'self'; frame-ancestors 'self'";

/* أصول مشتركة غير مُبصّمة باسم الملف: تُحقن نسخة البناء في مرجعها
 * داخل HTML عند التقديم، فلا يخدم أي كاش وسيط نسخة قديمة منها. */
const SHARED_ASSET_RE = /(\/(?:ui|shared)\/(?:musashi-ui\.js|musashi-audio\.css|musashi-brand\.css|music-admin\.js))(?=["'])/g;
export function injectBuildVersion(html) {
  return String(html).replace(SHARED_ASSET_RE, `$1?v=${encodeURIComponent(buildVersion())}`);
}
