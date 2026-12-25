/**
 * 🔱 MUSASHI BOT · lib/mangaSiteSupervisor.js
 * مشرف داخلي لباكند موقع المانجا (manga-site/backend) — يُقلع مع البوت
 * تلقائيًا فلا يحتاج المالك عملية يدوية ثانية على الاستضافة (كانت هذه
 * هي المشكلة: الباكند لا يعمل أصلًا فيرد البروكسي 502، وإن توقفت
 * العملية العامة كلها رد Cloudflare بـ502 Host Error).
 *
 * الضمانات:
 * - عملية ابن معزولة: سقوط الباكند لا يقتل البوت أبدًا، ويُعاد تشغيله
 *   بتراجع تدريجي (1ث ← 30ث كحد أقصى) بلا حلقة سريعة تحرق المعالج.
 * - إن كان الباكند يعمل أصلًا (تشغيل يدوي قديم) يُتبنّى كما هو ولا
 *   تُولد نسخة ثانية على نفس المنفذ؛ وإن مات لاحقًا يُقلع المشرف نسخته.
 * - فحص صحة دوري خفيف على 127.0.0.1 فقط؛ الباكند لا يُربط بواجهة
 *   عامة (HOST=127.0.0.1) — الوصول العام عبر بروكسي /manga فقط.
 * - MANGA_SITE=off يوقف كل شيء (القارئ القديم)، و
 *   MANGA_SITE_AUTOSTART=off يترك التشغيل يدويًا كما كان.
 * - عند خروج البوت يُقتل الابن معه (لا عملية يتيمة تحجز المنفذ).
 */
import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.join(__dirname, "..");
const DEFAULT_ENTRY = path.join(ROOT, "manga-site", "backend", "server.js");
const DEFAULT_CWD = path.join(ROOT, "manga-site");
const HEALTH_PATH = "/api/sources";
const BACKOFF_MS = [1000, 2000, 5000, 10000, 30000];

const off = (v) => /^(0|false|off|no)$/i.test(String(v || "").trim());

export function mangaSitePort() {
  const port = Number(process.env.MANGA_SITE_PORT || 8787);
  return Number.isFinite(port) && port > 0 && port < 65536 ? port : 8787;
}

export function mangaSiteEnabled() {
  return !off(process.env.MANGA_SITE);
}
export function mangaSiteAutostart() {
  // في الاختبارات لا عمليات ابن حقيقية إلا بطلب صريح (force) من اختبار المشرف نفسه
  return mangaSiteEnabled() && !off(process.env.MANGA_SITE_AUTOSTART) && process.env.NODE_ENV !== "test";
}

const state = {
  child: null,
  adopted: false, // باكند يدوي كان يعمل قبلنا
  healthy: false,
  healthySince: 0,
  restarts: 0,
  failures: 0,
  lastError: "",
  lastExit: "",
  startedAt: 0,
  timer: null,
  healthTimer: null,
  stopping: false,
  healthFailures: 0, // فحوص صحة متتالية فاشلة والابن حي (معلّق)
  supervising: false, // بدأنا الإشراف فعلًا: إعادة المحاولة لا تخضع لبوابة الإقلاع مجددًا
  opts: null,
};

export function mangaSiteStatus() {
  return {
    enabled: mangaSiteEnabled(),
    autostart: mangaSiteAutostart(),
    port: state.opts?.port ?? mangaSitePort(),
    healthy: state.healthy,
    pid: state.child?.pid ?? null,
    adopted: state.adopted,
    restarts: state.restarts,
    lastError: state.lastError || null,
    lastExit: state.lastExit || null,
  };
}

function probe(port, timeoutMs = 1500) {
  return new Promise((resolve) => {
    const req = http.request(
      { host: "127.0.0.1", port, path: HEALTH_PATH, method: "GET", timeout: timeoutMs },
      (res) => {
        // لا يكفي أي رد <500: خدمة غريبة على المنفذ (404/403) كانت
        // تُتبنّى كباكند مانجا فيبقى /manga مكسورًا بصمت. الصحة = 200
        // من /api/sources بجسم JSON فيه مصفوفة sources.
        if (res.statusCode !== 200) { res.resume(); resolve(false); return; }
        let body = "";
        res.setEncoding("utf8");
        res.on("data", (chunk) => { if (body.length < 65536) body += chunk; });
        res.on("end", () => {
          try { resolve(Array.isArray(JSON.parse(body)?.sources)); }
          catch { resolve(false); }
        });
        res.on("error", () => resolve(false));
      }
    );
    req.on("timeout", () => { req.destroy(); resolve(false); });
    req.on("error", () => resolve(false));
    req.end();
  });
}

/** فك أصول الصور (.b64) مرة واحدة إن غابت — نفس خطوة npm start في manga-site. */
function restoreAssetsOnce() {
  try {
    const assetsDir = path.join(DEFAULT_CWD, "assets");
    const missing = fs.existsSync(assetsDir) && fs.readdirSync(assetsDir)
      .some((n) => n.endsWith(".b64") && !fs.existsSync(path.join(assetsDir, n.slice(0, -4))));
    if (!missing) return;
    const tool = path.join(DEFAULT_CWD, "tools", "restore-assets.mjs");
    const child = spawn(process.execPath, [tool], { cwd: DEFAULT_CWD, stdio: "ignore" });
    child.on("error", () => {});
    // لا ننتظره: الصور تظهر عند اكتماله، والباكند يخدم الصفحة بدونه مؤقتًا
  } catch { /* الأصول لا تكسر الإقلاع */ }
}

function scheduleRetry() {
  if (state.stopping || state.timer) return;
  const delay = BACKOFF_MS[Math.min(state.failures, BACKOFF_MS.length - 1)];
  state.timer = setTimeout(() => { state.timer = null; void ensureMangaSite({ ...(state.opts || {}), force: state.supervising }); }, delay);
  state.timer.unref?.();
}

/**
 * بيئة عملية الباكند: ترث بيئة البوت (ومنها SMTP_* من .env جذر البوت —
 * الباكند لا يقرأ ملف .env بنفسه)، وNODE_ENV=production افتراضيًا ما لم
 * يُضبط صراحةً في opts.env أو بيئة البوت. بلا هذا كان الباكند على
 * الاستضافة بلا NODE_ENV فيُعامل كتطوير وتظهر رموز التحقق للزوار.
 */
export function mangaSiteChildEnv(port, env = {}) {
  const explicit = String(env.NODE_ENV || process.env.NODE_ENV || "").trim();
  return {
    ...process.env, ...env,
    NODE_ENV: explicit || "production",
    PORT: String(port), HOST: "127.0.0.1",
  };
}

function spawnBackend({ port, entry, cwd, env }) {
  restoreAssetsOnce();
  let child;
  try {
    child = spawn(process.execPath, [entry], {
      cwd,
      stdio: ["ignore", "pipe", "pipe"],
      env: mangaSiteChildEnv(port, env),
    });
  } catch (err) {
    state.lastError = String(err?.message || err).slice(0, 200);
    state.failures += 1;
    scheduleRetry();
    return null;
  }
  state.child = child;
  state.healthFailures = 0;
  state.adopted = false;
  state.startedAt = Date.now();
  // تأكيد صحة سريع بعد الإقلاع (لا انتظار فحص الـ15ث) حتى يصدق /health فورًا
  let probes = 0;
  const quick = setInterval(async () => {
    probes += 1;
    if (state.child !== child || probes > 20) { clearInterval(quick); return; }
    if (await probe(port, 800)) {
      clearInterval(quick);
      if (!state.healthy) {
        state.healthy = true;
        state.healthySince = Date.now();
        console.log(`[manga-site] ✅ باكند المانجا يعمل على 127.0.0.1:${port} (داخلي — العام عبر /manga)`);
      }
    }
  }, 500);
  quick.unref?.();
  const log = (buf) => {
    for (const line of String(buf).split("\n")) {
      const clean = line.trim();
      if (clean) console.log(`[manga-site] ${clean.slice(0, 300)}`);
    }
  };
  child.stdout?.on("data", log);
  child.stderr?.on("data", log);
  child.on("error", (err) => {
    state.lastError = String(err?.message || err).slice(0, 200);
    console.warn(`[manga-site] تعذّر تشغيل الباكند: ${state.lastError} — البوت مستمر وسيُعاد المحاولة تلقائيًا.`);
  });
  child.on("exit", (code, signal) => {
    if (state.child === child) state.child = null;
    state.healthy = false;
    state.lastExit = `code=${code ?? "-"} signal=${signal ?? "-"}`;
    if (state.stopping) return;
    // عاش طويلًا بصحة جيدة؟ صفّر التراجع — سقوط عابر لا يستحق عقوبة 30ث
    if (state.healthySince && Date.now() - state.healthySince > 60_000) state.failures = 0;
    state.healthySince = 0;
    state.failures += 1;
    state.restarts += 1;
    console.warn(`[manga-site] توقف الباكند (${state.lastExit}) — البوت مستمر، إعادة تشغيل تلقائية بعد لحظات. إن تكرر: تحقق أن مجلد manga-site/backend/data قابل للكتابة وأن Node >= 22.5.`);
    scheduleRetry();
  });
  return child;
}

function startHealthLoop() {
  const intervalMs = state.opts?.healthIntervalMs ?? 15_000;
  const maxFailures = state.opts?.maxHealthFailures ?? 3;
  if (state.healthTimer) return;
  state.healthTimer = setInterval(async () => {
    if (state.stopping) return;
    const port = state.opts?.port ?? mangaSitePort();
    const ok = await probe(port);
    if (ok) state.healthFailures = 0;
    if (ok && !state.healthy) {
      state.healthy = true;
      state.healthySince = Date.now();
      console.log(`[manga-site] ✅ باكند المانجا يعمل على 127.0.0.1:${port} (داخلي — العام عبر /manga)`);
    } else if (!ok && state.child) {
      // ابن حي لكن لا يرد (معلّق): كان يبقى للأبد بلا إعادة تشغيل.
      // بعد فحوص متتالية فاشلة نقتله فيتولى معالج exit إعادة الإقلاع.
      state.healthFailures += 1;
      if (state.healthFailures >= maxFailures) {
        state.healthFailures = 0;
        state.healthy = false;
        state.healthySince = 0;
        console.warn("[manga-site] الباكند لا يرد على فحص الصحة — إعادة تشغيله تلقائيًا.");
        try { state.child.kill("SIGKILL"); } catch {}
      }
    } else if (!ok && state.healthy) {
      state.healthy = false;
      state.healthySince = 0;
      if (!state.child) {
        // كان متبنّى يدويًا ومات: أقلع نسختنا بدل ترك /manga ميتًا
        state.adopted = false;
        console.warn("[manga-site] الباكند اليدوي توقف — المشرف يُقلع نسخته تلقائيًا.");
        void ensureMangaSite({ ...(state.opts || {}), force: state.supervising });
      }
    }
  }, intervalMs);
  state.healthTimer.unref?.();
}

let exitHookInstalled = false;
function installExitHook() {
  if (exitHookInstalled) return;
  exitHookInstalled = true;
  process.once("exit", () => { try { state.child?.kill("SIGTERM"); } catch {} });
  // SIGTERM/SIGINT (إيقاف الاستضافة) لا يُطلقان حدث exit — بدونهما يبقى
  // الباكند يتيمًا يحجز المنفذ. نقتل الابن ثم نعيد رفع الإشارة بسلوكها
  // الافتراضي (بعد دورة واحدة حتى تعمل أي معالجات أخرى للبوت).
  for (const signal of ["SIGTERM", "SIGINT"]) {
    const handler = () => {
      try { state.child?.kill("SIGTERM"); } catch {}
      process.removeListener(signal, handler);
      setImmediate(() => process.kill(process.pid, signal));
    };
    process.once(signal, handler);
  }
}

/**
 * تأكد أن باكند المانجا يعمل (idempotent، لا يرمي أبدًا).
 * opts للاختبار فقط: { port, entry, cwd, env }.
 */
export async function ensureMangaSite(opts = {}) {
  try {
    if (!mangaSiteAutostart() && !opts.force) return mangaSiteStatus();
    state.supervising = true;
    if (state.stopping) state.stopping = false;
    const port = opts.port ?? mangaSitePort();
    state.opts = { port, entry: opts.entry || DEFAULT_ENTRY, cwd: opts.cwd || DEFAULT_CWD, env: opts.env || {}, healthIntervalMs: opts.healthIntervalMs, maxHealthFailures: opts.maxHealthFailures };
    installExitHook();
    startHealthLoop();
    if (await probe(port)) {
      if (!state.child) state.adopted = true;
      if (!state.healthy) { state.healthy = true; state.healthySince = Date.now(); }
      return mangaSiteStatus();
    }
    if (state.child) return mangaSiteStatus(); // يُقلع الآن — فحص الصحة سيؤكد
    if (!fs.existsSync(state.opts.entry)) {
      state.lastError = "manga-site/backend/server.js غير موجود — حدّث نسخة البوت كاملة";
      console.warn(`[manga-site] ${state.lastError}`);
      return mangaSiteStatus();
    }
    spawnBackend(state.opts);
    return mangaSiteStatus();
  } catch (err) {
    state.lastError = String(err?.message || err).slice(0, 200);
    return mangaSiteStatus();
  }
}

/** إيقاف نظيف (للاختبارات/إعادة الضبط) — لا يمس باكندًا متبنّى يدويًا. */
export function stopMangaSite() {
  state.stopping = true;
  state.supervising = false;
  if (state.timer) { clearTimeout(state.timer); state.timer = null; }
  if (state.healthTimer) { clearInterval(state.healthTimer); state.healthTimer = null; }
  try { state.child?.kill("SIGTERM"); } catch {}
  state.child = null;
  state.healthy = false;
  state.adopted = false;
}
