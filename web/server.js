import fs from "node:fs";
import { loadConfig, ensurePersistentSessionSecret } from "./server/config.js";
import { createStore } from "./server/store.js";
import { createApp } from "./server/app.js";
import { createMockAdapter } from "./server/adapters/mock.js";

// قراءة .env اختيارياً (Node >= 20.12) دون مكتبات.
if (fs.existsSync(".env")) process.loadEnvFile?.(".env");

/**
 * يشغّل الموقع. عند التضمين داخل البوت مرّر adapter حقيقياً:
 *   startWeb({ adapter: createRealAdapter({ SubBots, mainSock }) })
 */
export function startWeb({ adapter, env = process.env } = {}) {
  // حارس idempotent: البوت قد يبدأ الموقع من index.js ومن sub.js — لا تُشغّله مرّتين.
  if (global.__mstWebHandle) {
    return { server: global.__mstWebHandle, alreadyRunning: Boolean(global.__mstWebHandle.listening) };
  }
  const cfg = loadConfig(env);
  if (!adapter) {
    if (cfg.adapter !== "mock") throw new Error("BOT_ADAPTER=real يتطلب تمرير adapter من ملف تشغيل البوت (startWeb({ adapter })).");
    adapter = createMockAdapter();
  }
  const store = createStore(cfg.dataFile || null);
  // الجلسات تبقى بعد إعادة التشغيل — السر يُولَّد مرة واحدة ويُحفظ في قاعدة بيانات اللوحة
  ensurePersistentSessionSecret(cfg, store);
  const { app } = createApp({ cfg, store, adapter });
  // ─── ربط المنفذ مع تنقّب تلقائي عند EADDRINUSE ───
  // لو كان المنفذ مشغولاً (مثلاً خادم الألعاب أخذ 3000 لغياب GAMES_PORT،
  // أو عملية قديمة لم تُغلق بعد) نجرّب المنفذ التالي بدلاً من الانهيار،
  // ونحدّث SITE_PORT لكي يُوجّه بروكسي خادم الألعاب الطلبات إلى الميناء الصحيح.
  let server = null;
  let portTries = 0;
  const bindSite = (port) => {
    const s = app.listen(port, cfg.host, () => {
      if (port !== cfg.port) {
        process.env.SITE_PORT = String(port);
        console.log(`MUSASHI site على http://${cfg.host}:${port}  (adapter: ${cfg.adapter}) — المنفذ ${cfg.port} كان مشغولاً فتم استخدام ${port}`);
      } else {
        console.log(`MUSASHI site على http://${cfg.host}:${cfg.port}  (adapter: ${cfg.adapter})`);
      }
      if (cfg.ephemeralSecret) console.warn("⚠️ SESSION_SECRET غير مضبوط: سيُولَّد عشوائياً وتنتهي الجلسات عند كل إعادة تشغيل.");
      if (!cfg.devPasswordHash) console.warn("⚠️ DEV_PASSWORD_HASH غير مضبوط: لوحة المطور معطّلة. ولّده بـ: npm run hash-password");
    });
    s.on("error", (err) => {
      if (err?.code === "EADDRINUSE" && portTries < 10) {
        portTries++;
        console.warn(`⚠️ [WEB] المنفذ ${port} مشغول (EADDRINUSE) — جارٍ تجربة ${port + 1}…`);
        server = bindSite(port + 1);
        global.__mstWebHandle = server;
      } else {
        console.error("⚠️ [WEB] خطأ خادم موقع التنصيب:", err?.code || err?.message || err);
      }
    });
    return s;
  };
  server = bindSite(cfg.port);
  global.__mstWebHandle = server;
  const stop = () => { store.flush(); server.close(() => process.exit(0)); };
  process.on("SIGINT", stop); process.on("SIGTERM", stop);
  return { server, app };
}

if (import.meta.url === `file://${process.argv[1]}`) startWeb();
