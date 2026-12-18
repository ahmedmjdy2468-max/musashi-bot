/**
 * 🎛️ MUSASHI BOT · lib/unifiedPanelWeb.js
 * «لوحة تحكم البوت» الموحّدة — مدخل واحد يجمع اللوحات الثلاث:
 *   GET /panel                  → lib/webgames/panel.html
 *   GET /panel/panel-core.js    → lib/panel/panelCore.js (منطق مشترك)
 *   GET /control|/panel.html|/dashboard|/games → 302 إلى /panel#قسم (حفظ ?t=)
 * الصفحات الوظيفية القديمة (/hub /clanwars /bank /manga /#install…) لا تُلمس.
 * تُركَّب في مُوجِّه lib/gamesWeb.js قبل proxyToSite (انظر docs/UNIFIED_PANEL.md).
 * لا حالة ولا أسرار هنا: الصلاحيات تُحسم في كل قسم بخادمه الأصلي.
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { legacyRedirect } from "./panel/panelCore.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
export const PANEL_PAGE = path.join(__dirname, "webgames", "panel.html");
export const PANEL_CORE = path.join(__dirname, "panel", "panelCore.js");

const CSP = "default-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; " +
  "img-src 'self' data:; connect-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'";

function send(res, status, type, body, extra = {}) {
  res.writeHead(status, {
    "Content-Type": type, "Cache-Control": "no-store",
    "X-Content-Type-Options": "nosniff", "Referrer-Policy": "no-referrer",
    "Content-Security-Policy": CSP, ...extra,
  });
  return res.end(body);
}
const sendJson = (res, status, obj) => send(res, status, "application/json; charset=utf-8", JSON.stringify(obj));

/** رابط اللوحة الموقّع — يُبنى في البوت بـ signWebToken من bankWeb (انظر التوثيق). */
export function unifiedPanelPath() { return "/panel"; }

/**
 * نقطة دخول المسارات — بنمط handleClanWarsWebRequest.
 * @returns {Promise<boolean>} true إن عولج الطلب.
 */
export async function handleUnifiedPanelWebRequest(req, res, url, parts) {
  const pathname = url?.pathname || `/${(parts || []).join("/")}`;
  const isPanel = parts?.[0] === "panel";
  const redirect = legacyRedirect(pathname, url?.search || "");
  if (!isPanel && !redirect) return false;
  if (req.method !== "GET" && req.method !== "HEAD") {
    sendJson(res, 405, { ok: false, error: "الطريقة غير مسموحة" });
    return true;
  }
  if (redirect) {
    res.writeHead(302, { Location: redirect, "Cache-Control": "no-store", "Referrer-Policy": "no-referrer" });
    res.end();
    return true;
  }
  if (parts.length === 1) {
    // /panel/ بشرطة أخيرة: حوّل للشكل القانوني حتى لا تنكسر المراجع النسبية
    if (pathname === "/panel/") {
      res.writeHead(302, { Location: "/panel" + (url?.search || ""), "Cache-Control": "no-store", "Referrer-Policy": "no-referrer" });
      res.end();
      return true;
    }
    if (!fs.existsSync(PANEL_PAGE)) { sendJson(res, 404, { ok: false, error: "صفحة اللوحة غير موجودة" }); return true; }
    send(res, 200, "text/html; charset=utf-8", req.method === "HEAD" ? "" : fs.readFileSync(PANEL_PAGE));
    return true;
  }
  if (parts.length === 2 && parts[1] === "panel-core.js") {
    if (!fs.existsSync(PANEL_CORE)) { sendJson(res, 404, { ok: false, error: "ملف اللوحة غير موجود" }); return true; }
    send(res, 200, "text/javascript; charset=utf-8", req.method === "HEAD" ? "" : fs.readFileSync(PANEL_CORE),
      { "Cache-Control": "no-cache, must-revalidate", "CDN-Cache-Control": "no-store" });
    return true;
  }
  sendJson(res, 404, { ok: false, error: "المسار غير موجود" });
  return true;
}
