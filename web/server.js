/**
 * ⚔️ MUSASHI BOT · web/server.js
 * خادم موقع التنصيب — يقدّم الواجهة المبنية (web/dist) ويمرّر طلبات /api/* إلى
 * جسر البوت الداخلي (core/webBridge.js على 127.0.0.1) مع التوكن المشترك.
 * بدون أي اعتماديات — node:http + node:fs + node:path فقط.
 *
 * تشغيل (على نفس سيرفر البوت):
 *   BRIDGE_TOKEN=<نفس توكن البوت> SITE_PORT=3000 node web/server.js
 * الافتراضي يستمع على 127.0.0.1 — لجعله متاحاً للعالم ضع SITE_HOST=0.0.0.0
 * وأمامه بروكسي عكسي بـ HTTPS (nginx/caddy) — لا تعرض المنفذ الخام مباشرة.
 */
import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DIST_DIR = path.join(__dirname, "dist");

const SITE_PORT = Number(process.env.SITE_PORT || 3000);
const SITE_HOST = process.env.SITE_HOST || "127.0.0.1";
const BRIDGE_HOST = "127.0.0.1";
const BRIDGE_PORT = Number(process.env.BRIDGE_PORT || 3020);
const BRIDGE_TOKEN = process.env.BRIDGE_TOKEN || "";
const MAX_PROXY_BODY = 4096;

const MIME = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".webp": "image/webp",
  ".ico": "image/x-icon",
  ".mp3": "audio/mpeg",
  ".woff2": "font/woff2",
};

function serveStatic(req, res, pathname) {
  const safePath = path.normalize(decodeURIComponent(pathname)).replace(/^(\.\.[/\\])+/, "");
  let filePath = path.join(DIST_DIR, safePath === "/" ? "index.html" : safePath);
  if (!filePath.startsWith(DIST_DIR)) {
    res.writeHead(403);
    return res.end("Forbidden");
  }
  fs.stat(filePath, (err, stat) => {
    if (err || !stat.isFile()) {
      filePath = path.join(DIST_DIR, "index.html");
    }
    fs.readFile(filePath, (readErr, data) => {
      if (readErr) {
        res.writeHead(404, { "Content-Type": "text/plain; charset=utf-8" });
        return res.end("dist غير موجود — شغّل: npm run build داخل مجلد web");
      }
      const ext = path.extname(filePath).toLowerCase();
      res.writeHead(200, {
        "Content-Type": MIME[ext] || "application/octet-stream",
        "Cache-Control": ext === ".html" ? "no-store" : "public, max-age=3600",
      });
      res.end(data);
    });
  });
}

function proxy(req, res, pathname) {
  if (!BRIDGE_TOKEN || BRIDGE_TOKEN.length < 24) {
    res.writeHead(503, { "Content-Type": "application/json; charset=utf-8" });
    return res.end(JSON.stringify({ ok: false, error: "BRIDGE_TOKEN غير مضبوط على الخادم." }));
  }
  const target = pathname.replace(/^\/api/, "") || "/";
  const headers = { "X-Bridge-Token": BRIDGE_TOKEN };
  if (req.headers["content-type"]) headers["Content-Type"] = req.headers["content-type"];
  if (req.headers.accept) headers.Accept = req.headers.accept;

  const upstream = http.request(
    { host: BRIDGE_HOST, port: BRIDGE_PORT, path: target, method: req.method, headers },
    (up) => {
      res.writeHead(up.statusCode || 502, {
        "Content-Type": up.headers["content-type"] || "application/json; charset=utf-8",
        "Cache-Control": "no-store",
      });
      up.pipe(res);
    },
  );
  upstream.on("error", () => {
    res.writeHead(502, { "Content-Type": "application/json; charset=utf-8" });
    res.end(JSON.stringify({ ok: false, error: "جسر البوت لا يستجيب — تأكد أن البوت يعمل وBRIDGE_ENABLED=true." }));
  });

  if (req.method === "GET" || req.method === "HEAD") return upstream.end();
  let size = 0;
  req.on("data", (chunk) => {
    size += chunk.length;
    if (size > MAX_PROXY_BODY) {
      upstream.destroy();
      req.destroy();
      return;
    }
    upstream.write(chunk);
  });
  req.on("end", () => upstream.end());
}

const server = http.createServer((req, res) => {
  const pathname = new URL(req.url, "http://localhost").pathname;
  if (pathname === "/api/site") {
    res.writeHead(200, { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" });
    return res.end(JSON.stringify({ ok: true, site: "MUSASHI", bridgeConfigured: BRIDGE_TOKEN.length >= 24 }));
  }
  if (pathname.startsWith("/api/")) return proxy(req, res, pathname);
  return serveStatic(req, res, pathname);
});

server.listen(SITE_PORT, SITE_HOST, () => {
  console.log(`🌐 [SITE] موقع MUSASHI يعمل على http://${SITE_HOST}:${SITE_PORT}`);
  if (!BRIDGE_TOKEN || BRIDGE_TOKEN.length < 24) {
    console.error("⚠️ [SITE] BRIDGE_TOKEN غير مضبوط — الواجهة تعمل لكن /api/* سيرجع 503.");
  }
});

server.on("error", (err) => {
  console.error(`❌ [SITE] فشل تشغيل الموقع: ${err?.message || err}`);
  process.exit(1);
});
