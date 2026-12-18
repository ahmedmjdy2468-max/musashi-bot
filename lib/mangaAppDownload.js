/**
 * 🔱 MUSASHI BOT · lib/mangaAppDownload.js
 * صفحة اختيار «مانجا موساشي»: تحميل التطبيق (Android APK) أو فتح الموقع،
 * + تقديم ملف الـAPK نفسه. الخياران متاحان دائمًا وببروز متوازن.
 *
 * - GET /manga/download      → صفحة عربية RTL (تحميل APK أو فتح الموقع + إصدار/حجم فعلي/خطوات تثبيت)
 * - GET /manga/download/apk  → ملف APK (MIME أندرويد + Content-Disposition)
 *
 * الـAPK محفوظ في المستودع كنص base64 (lib/mangaApp/musashi-manga.apk.b64)
 * لأن رفع الملفات الثنائية غير متاح في أدوات المشروع — نفس نمط أصول
 * الصور (.b64) في manga-site. يُفكّ مرة واحدة ويُخزَّن في الذاكرة.
 * الحجم والإصدار المعروضان من الملف الفعلي وملف meta المرافق، لا أرقام مكتوبة يدويًا في الصفحة.
 * التطبيق يفتح خدمة Musashi الحية نفسها؛ الموقع والباكند لا يتغيران.
 */
import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { fileURLToPath } from "node:url";
import { publicWebBase } from "./bankWeb.js";
import { withBuildVersion, NO_STORE_HEADERS, INLINE_PAGE_CSP } from "./buildVersion.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PAGE_FILE = path.join(__dirname, "webgames", "manga-download.html");
const APP_DIR = path.join(__dirname, "mangaApp");
const APK_B64_FILE = path.join(APP_DIR, "musashi-manga.apk.b64");
const META_FILE = path.join(APP_DIR, "musashi-manga.meta.json");
const ICON_B64_FILE = path.join(__dirname, "..", "manga-site", "icons", "icon-512.png.b64");

export const MANGA_SITE_PATH = "/manga";
export const MANGA_APP_DOWNLOAD_PATH = "/manga/download";
export const MANGA_APP_APK_PATH = "/manga/download/apk";

/** رابط صفحة تحميل التطبيق العام (بلا توكن) — null إن لم يُضبط عنوان HTTPS عام. */
export function mangaAppDownloadLink() {
  const base = publicWebBase();
  return base ? `${base}${MANGA_APP_DOWNLOAD_PATH}` : null;
}

/** رابط موقع المانجا العام (بلا توكن) — الخيار الثاني المتساوي مع التطبيق. */
export function mangaSiteLink() {
  const base = publicWebBase();
  // الشكل القانوني /manga/ (نطاق SW /manga/) + ?v=<build> خلف زر CTA فقط.
  return base ? withBuildVersion(`${base}${MANGA_SITE_PATH}/`) : null;
}

let cachedApk = null;
let cachedMeta = null;

export function mangaAppMeta() {
  if (!cachedMeta) {
    try {
      cachedMeta = JSON.parse(fs.readFileSync(META_FILE, "utf8"));
    } catch {
      cachedMeta = { versionName: "1.0.0", versionCode: 1, packageId: "com.musashi.manga" };
    }
  }
  return cachedMeta;
}

/** بايتات الـAPK الفعلية (مفكوكة من base64 مرة واحدة). null إن غاب الملف. */
export function mangaAppApkBuffer() {
  if (cachedApk) return cachedApk;
  try {
    const b64 = fs.readFileSync(APK_B64_FILE, "utf8").replace(/\s+/g, "");
    if (!b64) return null;
    cachedApk = Buffer.from(b64, "base64");
    return cachedApk.length ? cachedApk : null;
  } catch {
    return null;
  }
}

export function mangaAppApkSha256() {
  const buf = mangaAppApkBuffer();
  return buf ? crypto.createHash("sha256").update(buf).digest("hex") : null;
}

function iconDataUri() {
  try {
    const b64 = fs.readFileSync(ICON_B64_FILE, "utf8").replace(/\s+/g, "");
    return b64 ? `data:image/png;base64,${b64}` : "";
  } catch {
    return "";
  }
}

export function renderMangaDownloadPage() {
  const meta = mangaAppMeta();
  const apk = mangaAppApkBuffer();
  const sizeMb = apk ? (apk.length / (1024 * 1024)).toFixed(2) : "—";
  return fs.readFileSync(PAGE_FILE, "utf8")
    .replaceAll("{{VERSION}}", String(meta.versionName || "1.0.0"))
    .replaceAll("{{SIZE_MB}}", sizeMb)
    .replaceAll("{{ICON_DATA_URI}}", iconDataUri());
}

/**
 * معالج مساري التحميل. يرجع true إن تولّى الطلب.
 * يُستدعى قبل بروكسي موقع المانجا وقبل قارئ المانجا القديم حتى لا يبتلعاه.
 */
export function handleMangaAppDownloadRequest(req, res, url, parts) {
  if (!(parts[0] === "manga" && parts[1] === "download")) return false;

  if (parts.length === 2 && req.method === "GET") {
    if (!mangaAppApkBuffer()) {
      res.writeHead(503, { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store" });
      res.end("<!DOCTYPE html><html lang=\"ar\" dir=\"rtl\"><meta charset=\"utf-8\"><title>مانجا موساشي</title><body style=\"font-family:system-ui;text-align:center;padding:48px 20px;background:#0b0e13;color:#f3ead2\"><h1>📱 تطبيق مانجا موساشي</h1><p>ملف التطبيق غير متوفر على هذه الاستضافة بعد — حدّث نسخة البوت ثم حاول مجددًا، أو استخدم الموقع مباشرة الآن.</p><p><a style=\"color:#2ea86a\" href=\"/manga/\">🌐 افتح الموقع في المتصفح</a></p></body></html>");
      return true;
    }
    res.writeHead(200, {
      "Content-Type": "text/html; charset=utf-8",
      ...NO_STORE_HEADERS,
      "Content-Security-Policy": INLINE_PAGE_CSP,
      "X-Content-Type-Options": "nosniff",
    });
    res.end(renderMangaDownloadPage());
    return true;
  }

  if (parts.length === 3 && parts[2] === "apk" && (req.method === "GET" || req.method === "HEAD")) {
    const apk = mangaAppApkBuffer();
    if (!apk) {
      res.writeHead(404, { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" });
      res.end(JSON.stringify({ ok: false, error: "ملف تطبيق مانجا موساشي غير متوفر على هذه الاستضافة بعد" }));
      return true;
    }
    const meta = mangaAppMeta();
    const fileName = `musashi-manga-${meta.versionName || "1.0.0"}.apk`;
    res.writeHead(200, {
      "Content-Type": "application/vnd.android.package-archive",
      "Content-Disposition": `attachment; filename="${fileName}"`,
      "Content-Length": apk.length,
      "Cache-Control": "public, max-age=3600",
      "X-Content-Type-Options": "nosniff",
      "X-Apk-Sha256": mangaAppApkSha256() || "",
    });
    res.end(req.method === "HEAD" ? undefined : apk);
    return true;
  }

  return false;
}
