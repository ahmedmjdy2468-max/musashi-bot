/**
 * 🔱 MUSASHI BOT · lib/animeSiteSupervisor.js
 * مشرف داخلي لموقع MUSASHI ANIME (anime-site/server.js) — يُقلع مع البوت
 * تلقائيًا فلا يحتاج المالك عملية يدوية ثانية على الاستضافة، ويُخدم
 * للعامة عبر بروكسي /anime فقط (lib/gamesWeb.js).
 *
 * الضمانات (على نمط lib/mangaSiteSupervisor.js):
 * - عملية ابن معزولة: سقوط موقع الأنمي لا يقتل البوت أبدًا، ويُعاد
 *   تشغيله بتراجع تدريجي (1ث ← 30ث كحد أقصى) بلا حلقة سريعة.
 * - إن كان الموقع يعمل أصلًا (تشغيل يدوي قديم) يُتبنّى كما هو ولا
 *   تُولد نسخة ثانية على نفس المنفذ؛ وإن مات لاحقًا يُقلع المشرف نسخته.
 *   التبنّي لا يتم إلا إذا ردّ /api/health بهوية MUSASHI ANIME فعلًا،
 *   فلا نتبنّى خدمة غريبة تحجز المنفذ بالصدفة.
 * - فحص صحة دوري خفيف على 127.0.0.1 فقط، والابن يُمرَّر له
 *   HOST=127.0.0.1 (إن دعمه anime-site/server.js ربط نفسه داخليًا؛
 *   الوصول العام عبر بروكسي /anime فقط).
 * - ANIME_SITE=off إيقاف كامل (لا إقلاع حتى بـ force)، و
 *   ANIME_SITE_AUTOSTART=off يترك التشغيل يدويًا كما كان.
 * - في NODE_ENV=test لا عملية ابن إلا بطلب صريح (force).
 * - عند خروج البوت يُقتل الابن معه (لا عملية يتيمة تحجز المنفذ).
 *
 * المنفذ الافتراضي 8899 (ANIME_SITE_PORT): لا تعارض مع منفذ البوت
 * العام (3000/PORT) ولا موقع التنصيب (3001) ولا باكند المانجا (8787).
 */
import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.join(__dirname, "..");
const DEFAULT_ENTRY = path.join(ROOT, "anime-site", "server.js");
const DEFAULT_CWD = path.join(ROOT, "anime-site");
const DEFAULT_DATA_DIR = path.join(DEFAULT_CWD, "data");
const HEALTH_PATH = "/api/health";
const BACKOFF_MS = [1000, 2000, 5000, 10000, 30000];

const off = (v) => /^(0|false|off|no)$/i.test(String(v || "").trim());

export function animeSitePort() {
  const port = Number(process.env.ANIME_SITE_PORT || 8899);
  return Number.isFinite(port) && port > 0 && port < 65536 ? port : 8899;
}

export function animeSiteEnabled() {
  return !off(process.env.ANIME_SITE);
}
export function animeSiteAutostart() {
  // في الاختبارات لا عمليات ابن حقيقية إلا بطلب صريح (force) من اختبار المشرف نفسه
  return animeSiteEnabled() && !off(process.env.ANIME_SITE_AUTOSTART) && process.env.NODE_ENV !== "test";
}

const state = {
  child: null,
  adopted: false, // موقع يدوي كان يعمل قبلنا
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
  supervising: false, // بدأنا الإشراف فعلًا: إعادة المحاولة لا تخضع لبوابة الإقلاع مجددًا
  opts: null,
};

export function animeSiteStatus() {
  return {
    enabled: animeSiteEnabled(),
    autostart: animeSiteAutostart(),
    port: state.opts?.port ?? animeSitePort(),
    healthy: state.healthy,
    pid: state.child?.pid ?? null,
    adopted: state.adopted,
    restarts: state.restarts,
    lastError: state.lastError || null,
    lastExit: state.lastExit || null,
  };
}

/**
 * فحص صحة: لا يكفي أن يرد شيء ما على المنفذ — يجب أن يكون MUSASHI
 * ANIME نفسه ({ ok:true, service:"musashi-anime-news" }) حتى لا نتبنّى
 * خدمة غريبة ولا نعلن «صحي» كذبًا.
 */
function probe(port, timeoutMs = 1500) {
  return new Promise((resolve) => {
    const req = http.request(
      { host: "127.0.0.1", port, path: HEALTH_PATH, method: "GET", timeout: timeoutMs },
      (res) => {
        let data = "";
        res.setEncoding("utf8");
        res.on("data", (c) => { if (data.length < 4096) data += c; });
        res.on("end", () => {
          if (res.statusCode !== 200) return resolve(false);
          try {
            const j = JSON.parse(data);
            resolve(j?.ok === true && /anime/i.test(String(j?.service || "")));
          } catch { resolve(false); }
        });
      }
    );
    req.on("timeout", () => { req.destroy(); resolve(false); });
    req.on("error", () => resolve(false));
    req.end();
  });
}

function scheduleRetry() {
  if (state.stopping || state.timer) return;
  const delay = BACKOFF_MS[Math.min(state.failures, BACKOFF_MS.length - 1)];
  state.timer = setTimeout(() => { state.timer = null; void ensureAnimeSite({ ...(state.opts || {}), force: state.supervising }); }, delay);
  state.timer.unref?.();
}

/**
 * بيئة عملية موقع الأنمي: ترث بيئة البوت (ومنها SMTP_* وANASTASIA_*
 * وMAIL_FROM ومفاتيح الذكاء GEMINI_API_KEY/GROQ_API_KEY/OPENAI_API_KEY/
 * OPENROUTER_API_KEY/AI_API_KEY/AI_KEY وTRANSLATE_* لتعريب قصص الأنمي،
 * من .env جذر البوت — الموقع لا يقرأ ملف .env بنفسه).
 * - PORT منفذ المشرف الداخلي، HOST=127.0.0.1 إن دعمها الموقع.
 * - ADMIN_TOKEN من ANIME_ADMIN_TOKEN أولًا ثم ADMIN_TOKEN العام؛
 *   بلا أيٍّ منهما يُحذف المتغير فيرد الموقع admin_not_configured بصدق.
 * - DATA_DIR: opts.env ثم ANIME_DATA_DIR ثم DATA_DIR ثم anime-site/data.
 * - NODE_ENV=production افتراضيًا ما لم يُضبط صراحةً في opts.env أو
 *   بيئة البوت — وقيمة test من بيئة البوت لا تُمرَّر أبدًا لأن
 *   anime-site/server.js لا يستمع أصلًا في NODE_ENV=test، فكان
 *   force في الاختبارات سيولّد ابنًا صامتًا لا يرد.
 */
export function animeSiteChildEnv(port, env = {}) {
  const explicit = String(env.NODE_ENV || "").trim();
  const inherited = String(process.env.NODE_ENV || "").trim();
  const adminToken = String(
    env.ADMIN_TOKEN || process.env.ANIME_ADMIN_TOKEN || process.env.ADMIN_TOKEN || ""
  ).trim();
  const dataDir = String(
    env.DATA_DIR || process.env.ANIME_DATA_DIR || process.env.DATA_DIR || DEFAULT_DATA_DIR
  ).trim();
  const childEnv = {
    ...process.env, ...env,
    NODE_ENV: explicit || (inherited && inherited !== "test" ? inherited : "production"),
    PORT: String(port), HOST: "127.0.0.1",
    DATA_DIR: dataDir,
  };
  if (adminToken) childEnv.ADMIN_TOKEN = adminToken;
  else delete childEnv.ADMIN_TOKEN;
  return childEnv;
}

function spawnBackend({ port, entry, cwd, env }) {
  let child;
  try {
    child = spawn(process.execPath, [entry], {
      cwd,
      stdio: ["ignore", "pipe", "pipe"],
      env: animeSiteChildEnv(port, env),
    });
  } catch (err) {
    state.lastError = String(err?.message || err).slice(0, 200);
    state.failures += 1;
    scheduleRetry();
    return null;
  }
  state.child = child;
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
        console.log(`[anime-site] ✅ موقع موساشي أنمي يعمل على 127.0.0.1:${port} (داخلي — العام عبر /anime)`);
      }
    }
  }, 500);
  quick.unref?.();
  const log = (buf) => {
    for (const line of String(buf).split("\n")) {
      const clean = line.trim();
      if (clean) console.log(`[anime-site] ${clean.slice(0, 300)}`);
    }
  };
  child.stdout?.on("data", log);
  child.stderr?.on("data", log);
  child.on("error", (err) => {
    state.lastError = String(err?.message || err).slice(0, 200);
    console.warn(`[anime-site] تعذّر تشغيل موقع الأنمي: ${state.lastError} — البوت مستمر وسيُعاد المحاولة تلقائيًا.`);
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
    console.warn(`[anime-site] توقف موقع الأنمي (${state.lastExit}) — البوت مستمر، إعادة تشغيل تلقائية بعد لحظات. إن تكرر: تحقق أن مجلد anime-site/data قابل للكتابة وأن ANIME_SITE_PORT لا يتعارض.`);
    scheduleRetry();
  });
  return child;
}

function startHealthLoop() {
  if (state.healthTimer) return;
  state.healthTimer = setInterval(async () => {
    if (state.stopping) return;
    const port = state.opts?.port ?? animeSitePort();
    const ok = await probe(port);
    if (ok && !state.healthy) {
      state.healthy = true;
      state.healthySince = Date.now();
      console.log(`[anime-site] ✅ موقع موساشي أنمي يعمل على 127.0.0.1:${port} (داخلي — العام عبر /anime)`);
    } else if (!ok && state.healthy) {
      state.healthy = false;
      state.healthySince = 0;
      if (!state.child) {
        // كان متبنّى يدويًا ومات: أقلع نسختنا بدل ترك /anime ميتًا
        state.adopted = false;
        console.warn("[anime-site] موقع الأنمي اليدوي توقف — المشرف يُقلع نسخته تلقائيًا.");
        void ensureAnimeSite({ ...(state.opts || {}), force: state.supervising });
      }
    }
  }, 15_000);
  state.healthTimer.unref?.();
}

let exitHookInstalled = false;
function installExitHook() {
  if (exitHookInstalled) return;
  exitHookInstalled = true;
  process.once("exit", () => { try { state.child?.kill("SIGTERM"); } catch {} });
  // SIGTERM/SIGINT (إيقاف الاستضافة) لا يُطلقان حدث exit — بدونهما يبقى
  // الموقع يتيمًا يحجز المنفذ. نقتل الابن ثم نعيد رفع الإشارة بسلوكها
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
 * تأكد أن موقع الأنمي يعمل (idempotent، لا يرمي أبدًا).
 * opts للاختبار فقط: { port, entry, cwd, env }.
 * ANIME_SITE=off إيقاف كامل: لا إقلاع حتى بـ force.
 */
export async function ensureAnimeSite(opts = {}) {
  try {
    if (!animeSiteEnabled()) return animeSiteStatus();
    if (!animeSiteAutostart() && !opts.force) return animeSiteStatus();
    state.supervising = true;
    if (state.stopping) state.stopping = false;
    const port = opts.port ?? animeSitePort();
    state.opts = { port, entry: opts.entry || DEFAULT_ENTRY, cwd: opts.cwd || DEFAULT_CWD, env: opts.env || {} };
    installExitHook();
    startHealthLoop();
    if (await probe(port)) {
      if (!state.child) state.adopted = true;
      if (!state.healthy) { state.healthy = true; state.healthySince = Date.now(); }
      return animeSiteStatus();
    }
    if (state.child) return animeSiteStatus(); // يُقلع الآن — فحص الصحة سيؤكد
    if (!fs.existsSync(state.opts.entry)) {
      state.lastError = "anime-site/server.js غير موجود — حدّث نسخة البوت كاملة";
      console.warn(`[anime-site] ${state.lastError}`);
      return animeSiteStatus();
    }
    spawnBackend(state.opts);
    return animeSiteStatus();
  } catch (err) {
    state.lastError = String(err?.message || err).slice(0, 200);
    return animeSiteStatus();
  }
}

/** إيقاف نظيف (للاختبارات/إعادة الضبط) — لا يمس موقعًا متبنّى يدويًا. */
export function stopAnimeSite() {
  state.stopping = true;
  state.supervising = false;
  if (state.timer) { clearTimeout(state.timer); state.timer = null; }
  if (state.healthTimer) { clearInterval(state.healthTimer); state.healthTimer = null; }
  try { state.child?.kill("SIGTERM"); } catch {}
  state.child = null;
  state.healthy = false;
  state.adopted = false;
  state.opts = null; // حتى يعكس /health المنفذ الحالي من البيئة لا جلسة سابقة
}
