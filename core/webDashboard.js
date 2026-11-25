/**
 * 🔱 MUSASHI BOT · core/webDashboard.js
 * لوحة تحكم ويب اختيارية وآمنة (مستلهمة من فكرة ChisatoBOT، مكتوبة من الصفر باستخدام Node.js المدمج فقط).
 * - متوقفة افتراضياً؛ لا تعمل إلا إذا تم ضبط DASHBOARD_ENABLED=true و DASHBOARD_PASSWORD في .env.
 * - محمية بكلمة مرور (timingSafeEqual) + حماية ضد التخمين (Rate Limit) + جلسة موقعة بـ HMAC-SHA256 (HttpOnly; SameSite=Strict).
 * - لا تعرض أبداً أي توكنات أو مفاتيح API أو متغيرات ENV أو بيانات اتصال حساسة.
 */
import http from "node:http";
import crypto from "node:crypto";
import { getAnalyticsSnapshot, getRecentErrors } from "./analytics.js";
import { getSecurityEvents } from "./securityLog.js";
import { FEATURE_REGISTRY } from "./features.js";

const SESSION_TTL_MS = 4 * 60 * 60 * 1000;
const LOGIN_WINDOW_MS = 15 * 60 * 1000;
const MAX_LOGIN_ATTEMPTS = 5;

function escapeHtml(str) {
  return String(str || "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function safeEqual(a, b) {
  const ba = Buffer.from(String(a || ""), "utf8");
  const bb = Buffer.from(String(b || ""), "utf8");
  if (ba.length !== bb.length) return false;
  return crypto.timingSafeEqual(ba, bb);
}

function parseCookies(header) {
  const out = {};
  for (const part of String(header || "").split(";")) {
    const idx = part.indexOf("=");
    if (idx <= 0) continue;
    out[part.slice(0, idx).trim()] = decodeURIComponent(part.slice(idx + 1).trim());
  }
  return out;
}

export function buildSafeDashboardSnapshot({ bot = null, conn = null } = {}) {
  const analytics = getAnalyticsSnapshot();
  const recentErrors = getRecentErrors(12);
  const secEvents = getSecurityEvents({ limit: 15 });
  const mem = process.memoryUsage();
  const usersObj = global.db?.users || {};
  const groupsObj = global.db?.groups || {};
  const loadedCommands = typeof bot?.getAllCommands === "function" ? bot.getAllCommands().length : 0;

  let connectionStatus = "غير متصل";
  if (global.musashiMetrics?.getConnectionState) {
    connectionStatus = global.musashiMetrics.getConnectionState();
  } else if (conn?.user?.id || bot?.sock?.user?.id) {
    connectionStatus = "🟢 متصل بواتساب";
  }

  return {
    botName: "MUSASHI BOT",
    nodeVersion: process.version,
    uptimeSeconds: Math.floor(process.uptime()),
    connectionStatus,
    loadedCommands,
    ramRssMB: Math.round(mem.rss / 1024 / 1024),
    heapUsedMB: Math.round(mem.heapUsed / 1024 / 1024),
    totalUsers: Object.keys(usersObj).length,
    totalGroups: Object.keys(groupsObj).length,
    totalMessages: analytics.totalMessages,
    totalErrors: analytics.totalErrors,
    totalViolations: analytics.totalViolations,
    duplicatesDeleted: analytics.duplicatesDeleted,
    topCommands: analytics.topCommands,
    activeGroupsCount: analytics.topGroups.length,
    protectionFeaturesCount: FEATURE_REGISTRY.filter((f) => f.category === "حماية").length,
    recentErrors,
    recentSecurityEventsCount: secEvents.length,
    externalServices: {
      aiConfigured: Boolean(process.env.GEMINI_API_KEY || process.env.OPENAI_API_KEY || process.env.GROQ_API_KEY),
      nexrayConfigured: Boolean(process.env.NEXRAY_API_BASE),
    },
  };
}

export function createDashboardServer({ password, secret, bot = null, conn = null } = {}) {
  const pass = String(password || "").trim();
  if (pass.length < 6) {
    throw new Error("DASHBOARD_PASSWORD must be at least 6 characters");
  }
  const hmacSecret = String(secret || crypto.randomBytes(32).toString("hex"));
  const loginAttempts = new Map(); // ip -> { count, resetAt }

  function signSession(exp) {
    const payload = `musashi:${exp}`;
    const sig = crypto.createHmac("sha256", hmacSecret).update(payload).digest("hex");
    return `${exp}.${sig}`;
  }

  function verifySession(token) {
    if (!token || typeof token !== "string") return false;
    const [expStr, sig] = token.split(".");
    const exp = Number(expStr);
    if (!Number.isFinite(exp) || exp <= Date.now() || !sig) return false;
    const expected = crypto.createHmac("sha256", hmacSecret).update(`musashi:${exp}`).digest("hex");
    return safeEqual(sig, expected);
  }

  function isAuthenticated(req) {
    const cookies = parseCookies(req.headers.cookie);
    return verifySession(cookies.musashi_dash);
  }

  function checkLoginRate(ip) {
    const now = Date.now();
    const rec = loginAttempts.get(ip);
    if (!rec || rec.resetAt <= now) {
      loginAttempts.set(ip, { count: 0, resetAt: now + LOGIN_WINDOW_MS });
      return true;
    }
    return rec.count < MAX_LOGIN_ATTEMPTS;
  }

  function recordFailedLogin(ip) {
    const now = Date.now();
    const rec = loginAttempts.get(ip) || { count: 0, resetAt: now + LOGIN_WINDOW_MS };
    if (rec.resetAt <= now) {
      rec.count = 1;
      rec.resetAt = now + LOGIN_WINDOW_MS;
    } else {
      rec.count += 1;
    }
    loginAttempts.set(ip, rec);
  }

  const server = http.createServer((req, res) => {
    const url = new URL(req.url || "/", "http://127.0.0.1");
    const ip = req.socket?.remoteAddress || "unknown";
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.setHeader("X-Frame-Options", "DENY");
    res.setHeader("Referrer-Policy", "no-referrer");

    if (req.method === "POST" && url.pathname === "/login") {
      if (!checkLoginRate(ip)) {
        res.writeHead(429, { "Content-Type": "application/json; charset=utf-8" });
        return res.end(JSON.stringify({ ok: false, error: "Too many attempts" }));
      }
      let body = "";
      req.on("data", (chunk) => {
        body += chunk;
        if (body.length > 4096) req.destroy();
      });
      req.on("end", () => {
        let submitted = "";
        try {
          if ((req.headers["content-type"] || "").includes("application/json")) {
            submitted = String(JSON.parse(body)?.password || "");
          } else {
            submitted = new URLSearchParams(body).get("password") || "";
          }
        } catch {}
        if (!safeEqual(submitted, pass)) {
          recordFailedLogin(ip);
          res.writeHead(401, { "Content-Type": "application/json; charset=utf-8" });
          return res.end(JSON.stringify({ ok: false, error: "Invalid credentials" }));
        }
        const token = signSession(Date.now() + SESSION_TTL_MS);
        res.writeHead(200, {
          "Content-Type": "application/json; charset=utf-8",
          "Set-Cookie": `musashi_dash=${encodeURIComponent(token)}; HttpOnly; SameSite=Strict; Path=/; Max-Age=${Math.floor(SESSION_TTL_MS / 1000)}`,
        });
        return res.end(JSON.stringify({ ok: true }));
      });
      return;
    }

    if (req.method === "POST" && url.pathname === "/logout") {
      res.writeHead(200, {
        "Content-Type": "application/json; charset=utf-8",
        "Set-Cookie": "musashi_dash=; HttpOnly; SameSite=Strict; Path=/; Max-Age=0",
      });
      return res.end(JSON.stringify({ ok: true }));
    }

    if (url.pathname === "/api/stats") {
      if (!isAuthenticated(req)) {
        res.writeHead(401, { "Content-Type": "application/json; charset=utf-8" });
        return res.end(JSON.stringify({ ok: false, error: "Unauthorized" }));
      }
      const snap = buildSafeDashboardSnapshot({ bot, conn });
      res.writeHead(200, { "Content-Type": "application/json; charset=utf-8" });
      return res.end(JSON.stringify({ ok: true, data: snap }));
    }

    if (url.pathname === "/") {
      if (!isAuthenticated(req)) {
        res.writeHead(200, { "Content-Type": "text/html; charset=utf-8" });
        return res.end(`<!doctype html><html dir="rtl" lang="ar"><head><meta charset="utf-8"><title>MUSASHI Dashboard</title>
<style>body{background:#0f0a1e;color:#f3e8ff;font-family:system-ui;display:flex;justify-content:center;align-items:center;height:100vh;margin:0}
form{background:#1b1136;border:1px solid #d4af37;padding:28px;border-radius:14px;width:320px;box-shadow:0 0 30px rgba(147,51,234,.3)}
h2{color:#f5c542;margin-top:0}input{width:100%;padding:10px;border-radius:8px;border:1px solid #6b21a8;background:#0f0a1e;color:#fff;box-sizing:border-box}
button{width:100%;margin-top:14px;padding:10px;border:0;border-radius:8px;background:linear-gradient(90deg,#7e22ce,#d4af37);color:#fff;font-weight:700;cursor:pointer}</style></head>
<body><form onsubmit="event.preventDefault();fetch('/login',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({password:pw.value})}).then(r=>r.ok?location.reload():alert('كلمة المرور غير صحيحة'))">
<h2>🔱 لوحة تحكم MUSASHI</h2><input id="pw" type="password" placeholder="كلمة مرور اللوحة" required><button type="submit">دخول آمن</button></form></body></html>`);
      }

      const d = buildSafeDashboardSnapshot({ bot, conn });
      const topCmdRows = d.topCommands.map(([c, n]) => `<li>.${escapeHtml(c)} — <b>${n}</b></li>`).join("") || "<li>لا توجد بيانات بعد</li>";
      const errRows = d.recentErrors.map((e) => `<li><code>${escapeHtml(e.file)}</code> (${escapeHtml(e.command)}): ${escapeHtml(e.error)}</li>`).join("") || "<li>✅ لا توجد أخطاء مسجلة</li>";

      res.writeHead(200, { "Content-Type": "text/html; charset=utf-8" });
      return res.end(`<!doctype html><html dir="rtl" lang="ar"><head><meta charset="utf-8"><title>MUSASHI Dashboard</title>
<style>body{background:#0f0a1e;color:#f3e8ff;font-family:system-ui;margin:0;padding:24px}
h1{color:#f5c542}.grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(180px,1fr));gap:14px;margin:20px 0}
.card{background:#1b1136;border:1px solid #7e22ce;border-radius:12px;padding:16px}.val{font-size:24px;font-weight:700;color:#f5c542}
.box{background:#1b1136;border:1px solid #4c1d95;border-radius:12px;padding:16px;margin-top:16px}</style></head>
<body><h1>🔱 لوحة مراقبة MUSASHI BOT</h1>
<div class="grid">
<div class="card"><div>الحالة</div><div class="val">${escapeHtml(d.connectionStatus)}</div></div>
<div class="card"><div>الأوامر المحمّلة</div><div class="val">${d.loadedCommands}</div></div>
<div class="card"><div>الأعضاء / المجموعات</div><div class="val">${d.totalUsers} / ${d.totalGroups}</div></div>
<div class="card"><div>الرسائل / الأخطاء</div><div class="val">${d.totalMessages} / ${d.totalErrors}</div></div>
<div class="card"><div>الذاكرة (RAM)</div><div class="val">${d.ramRssMB} MB</div></div>
<div class="card"><div>المخالفات المحظورة</div><div class="val">${d.totalViolations}</div></div>
</div>
<div class="box"><h3>🔥 أكثر الأوامر استخداماً</h3><ul>${topCmdRows}</ul></div>
<div class="box"><h3>🛠️ آخر الأخطاء (منقّاة)</h3><ul>${errRows}</ul></div>
</body></html>`);
    }

    res.writeHead(404, { "Content-Type": "application/json; charset=utf-8" });
    res.end(JSON.stringify({ ok: false, error: "Not found" }));
  });

  return server;
}

export function startOptionalDashboard({ bot = null, conn = null } = {}) {
  if (String(process.env.DASHBOARD_ENABLED || "").toLowerCase() !== "true") return null;
  const password = String(process.env.DASHBOARD_PASSWORD || "").trim();
  if (password.length < 6) {
    console.warn("[MUSASHI] DASHBOARD_ENABLED=true requires DASHBOARD_PASSWORD (>= 6 chars). Dashboard disabled.");
    return null;
  }
  const port = Number(process.env.DASHBOARD_PORT || 3080);
  const host = String(process.env.DASHBOARD_HOST || "127.0.0.1");
  const server = createDashboardServer({
    password,
    secret: process.env.DASHBOARD_SECRET,
    bot,
    conn,
  });
  server.listen(port, host, () => {
    console.log(`[MUSASHI] Secure Web Dashboard listening on http://${host}:${port}`);
  });
  return server;
}
