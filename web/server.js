import fs from "node:fs";
import { loadConfig, ensurePersistentSessionSecret } from "./server/config.js";
import { createStore } from "./server/store.js";
import { createApp } from "./server/app.js";
import { createMockAdapter } from "./server/adapters/mock.js";
import { installProcessGuards, logSafe } from "./server/resilience.js";

// قراءة .env اختيارياً (Node >= 20.12) دون مكتبات.
if (fs.existsSync(".env")) process.loadEnvFile?.(".env");

/**
 * يشغّل الموقع. عند التضمين داخل البوت مرّر adapter حقيقياً:
 *   startWeb({ adapter: createLazyAdapter({ getSubBots, createReal, mainSock }) })
 * exitOnSignal: true فقط عند التشغيل المستقل — داخل البوت يملك index.js
 * الإغلاق (حفظ قاعدة البوت) فلا نزاحمه بـ process.exit.
 */
export function startWeb({ adapter, env = process.env, exitOnSignal = false } = {}) {
  installProcessGuards();
  // حارس idempotent: البوت قد يبدأ الموقع من index.js ومن sub.js — لا تُشغّله مرّتين.
  // مقبض غير مستمع (فشل ربط سابق) لا يحجب إعادة المحاولة.
  if (global.__mstWebHandle?.listening) {
    return { server: global.__mstWebHandle, alreadyRunning: true };
  }
  const cfg = loadConfig(env);
  if (!adapter) {
    if (cfg.adapter !== "mock") throw new Error("BOT_ADAPTER=real يتطلب تمرير adapter من ملف تشغيل البوت (startWeb({ adapter })).");
    adapter = createMockAdapter();
  }
  const store = createStore(cfg.dataFile || null);
  // الجلسات تبقى بعد إعادة التشغيل — السر يُولَّد مرة واحدة ويُحفظ في قاعدة بيانات اللوحة
  try { ensurePersistentSessionSecret(cfg, store); }
  catch (e) { logSafe("session-secret", e); console.error("[WEB] تعذّر حفظ سر الجلسات على القرص — الجلسات قد تنتهي عند إعادة التشغيل. تحقق من صلاحيات مجلد البيانات."); }
  const { app } = createApp({ cfg, store, adapter });
  // ─── ربط المنفذ مع تنقّب تلقائي عند EADDRINUSE + إعادة محاولة موثّقة ───
  // المنفذ العام هو خادم الألعاب/البروكسي؛ هذا منفذ داخلي (SITE_PORT).
  // إن فشل الربط لا نترك مقبضًا ميتًا يمنع أي محاولة لاحقة (كان سبب 502 دائم).
  let server = null;
  let portTries = 0;
  let retryTimer = null;
  const bindSite = (port) => {
    const s = app.listen(port, cfg.host, () => {
      process.env.SITE_PORT = String(port);
      console.log(`MUSASHI site على http://${cfg.host}:${port}  (adapter: ${cfg.adapter})${port !== cfg.port ? ` — المنفذ ${cfg.port} كان مشغولاً فتم استخدام ${port}` : ""}`);
      if (cfg.ephemeralSecret) console.warn("⚠️ SESSION_SECRET غير مضبوط: سيُولَّد عشوائياً وتنتهي الجلسات عند كل إعادة تشغيل.");
      if (!cfg.devPasswordHash) console.warn("⚠️ DEV_PASSWORD_HASH غير مضبوط: لوحة المطور معطّلة. ولّده بـ: npm run hash-password");
    });
    // مهلات اتصال: keep-alive أطول من مهلة Cloudflare الشائعة (60ث) حتى لا
    // يقطع الخادم اتصالات البروكسي فيرد 502؛ مهلة الطلب نفسه في app.js.
    s.keepAliveTimeout = 65_000;
    s.headersTimeout = 66_000;
    s.requestTimeout = 0; // SSE/الصوت طويل — المهلة لكل مسار في requestTimeoutMiddleware
    s.on("error", (err) => {
      if (err?.code === "EADDRINUSE" && portTries < 10) {
        portTries++;
        console.warn(`⚠️ [WEB] المنفذ ${port} مشغول (EADDRINUSE) — جارٍ تجربة ${port + 1}…`);
        server = bindSite(port + 1);
        global.__mstWebHandle = server;
      } else {
        logSafe("listen", err);
        console.error(`⚠️ [WEB] تعذّر ربط موقع التنصيب على ${cfg.host}:${port} (${err?.code || err?.message}) — ستُعاد المحاولة بعد 5 ثوانٍ. إن استمر: المنفذ محجوز لعملية أخرى أو WEB_HOST غير صالح في الاستضافة.`);
        if (global.__mstWebHandle === s) global.__mstWebHandle = undefined;
        clearTimeout(retryTimer);
        retryTimer = setTimeout(() => { portTries = 0; server = bindSite(cfg.port); global.__mstWebHandle = server; }, 5_000);
        retryTimer.unref?.();
      }
    });
    return s;
  };
  server = bindSite(cfg.port);
  global.__mstWebHandle = server;
  if (!global.__mstWebSignalHandlers) {
    global.__mstWebSignalHandlers = true;
    const stop = () => {
      try { store.flush(); } catch { /* سُجّل في store */ }
      try { server?.close?.(); } catch {}
      if (exitOnSignal) setTimeout(() => process.exit(0), 250).unref?.();
    };
    process.on("SIGINT", stop); process.on("SIGTERM", stop);
  }
  return { server, app };
}

if (import.meta.url === `file://${process.argv[1]}`) startWeb({ exitOnSignal: true });
