/**
 * 🔱 MUSASHI BOT — نقطة التشغيل الرئيسية (مرتبة على نمط Al-Jin)
 * الهيكل: core/ · lib/ · modules/ · state/ · assets/ · fonts/ · docs/ · test/
 */
import "./core/loadEnv.js";
import { Client } from "#meowsab";
import { group, access, handleReceptionJoinRequest } from "./core/control.js";
import { getBotSettings, bindInstanceOwnerOnReady } from "./core/config.js";
import { IDENTITY, DEVELOPER, OFFICIAL_CHANNEL } from "./core/theme.js";
import UltraDB from "./core/UltraDB.js";
import sub from "./sub.js";
import { handleReceptionMessage } from "./core/reception.js";
import { cleanupOldTempFiles, getCacheStats } from "./lib/downloadManager.js";
import { registerArabicAliases } from "./core/arabicAliases.js";
import { installSendGuard } from "./core/sendGuard.js";
import { attachBotDiscoveryRecorder } from "./core/botDiscovery.js";
import { BOT_CONFIG } from "./config.js";
import { trackError, recordCommandError } from "./core/analytics.js";
import { restorePendingReminders } from "./modules/tools/daily_utilities.js";
import { installGroupMasterGate } from "./core/groupMaster.js";
import { installCommandPolicy } from "./core/commandPolicy.js";
import { restoreScheduledMessages } from "./core/groupTools.js";
import { startOptionalDashboard } from "./core/webDashboard.js";
import { startWebBridge } from "./core/webBridge.js";
import { startGamesWebServer } from "./lib/gamesWeb.js";
import { startTelegramBot } from "./lib/telegram.js";
import { attachStickerApi } from "./lib/stickerApi.js";
import { classifyDisconnect, memorySnapshot } from "./core/connPerf.js";
import { attachStickerPackApi } from "./lib/stickerPackApi.js";
import { startAntiBotVerificationSweeper } from "./core/antiBot.js";
import { startTrustedAdminSweeper } from "./core/trustedAdmins.js";
import { startErrorWatcher } from "./lib/errorWatcher.js";
import { notifyCommandError } from "./lib/commandErrorAlert.js";
import { installMediaQueue } from "./lib/mediaQueue.js";
import { installProcessGuards } from "./web/server/resilience.js";

// ميزات Al-Jin و ChisatoBOT السلبية (الشبح · الكشف التلقائي · مراقبة الحالات · مضاد المكالمات)
import { handleGhostMessage } from "./modules/stealth/ghost.js";
import { handlePeekMessage } from "./modules/stealth/peek.js";
import { handleLurkStatus } from "./modules/stealth/lurk.js";
import { handleIncomingCall } from "./modules/owner/anti_call.js";
import {
  renderStartupScreen,
  createSpinner,
  logInfo,
  logSuccess,
  logWarn,
  logError,
} from "./core/design/console.js";

/* =========== Database ========== */
if (!global.db) {
  global.db = new UltraDB();
}

let settings;
try {
  settings = getBotSettings();
} catch (error) {
  console.error("╔══════════════════════════════════════════════════╗");
  console.error("║  [MUSASHI] خطأ في الإعدادات — البوت لم يبدأ       ║");
  console.error("╚══════════════════════════════════════════════════╝");
  console.error("السبب:", error?.message || error);
  console.error("الحل: تأكد من وجود ملف .env بجانب index.js ويحتوي:");
  console.error("  BOT_PHONE_NUMBER=968xxxxxxxx");
  console.error("  OWNER_PHONE_NUMBER=968xxxxxxxx");
  process.exit(1);
}

if (global.db.settings?.ownerJid && global.db.settings?.ownerLocked) {
  settings.ownerJid = global.db.settings.ownerJid;
  settings.ownerPhoneNumber = global.db.settings.ownerPhone || settings.ownerJid.split("@")[0];
  settings.ownerName = global.db.settings.ownerName || settings.ownerName;
  if (global.db.settings.ownerLid) settings.ownerLid = global.db.settings.ownerLid;
} else {
  global.db.settings.ownerJid = settings.ownerJid;
  global.db.settings.ownerPhone = settings.ownerPhoneNumber;
  if (settings.ownerLid) global.db.settings.ownerLid = settings.ownerLid;
  global.db.settings.ownerName = settings.ownerName;
  global.db.settings.ownerLocked = true;
}

const extraOwners = Array.isArray(global.db.settings?.owners) ? global.db.settings.owners : [];

/* =========== Performance Monitoring ========== */
const startTime = Date.now();
let messageCount = 0;
let errorCount = 0;
let connectionState = "🟡 جاري الاتصال";
const commandTimes = new Map();

function recordCommandTime(command, duration) {
  const times = commandTimes.get(command) || [];
  times.push(duration);
  if (times.length > 100) times.shift();
  commandTimes.set(command, times);
}

function getAvgCommandTime(command) {
  const times = commandTimes.get(command);
  if (!times || !times.length) return 0;
  return times.reduce((a, b) => a + b, 0) / times.length;
}

function getMemoryUsage() {
  const used = process.memoryUsage();
  return {
    rss: Math.round(used.rss / 1024 / 1024),
    heapTotal: Math.round(used.heapTotal / 1024 / 1024),
    heapUsed: Math.round(used.heapUsed / 1024 / 1024),
    external: Math.round(used.external / 1024 / 1024),
  };
}

function getUptime() {
  return Date.now() - startTime;
}

/* =========== Periodic Cleanup ========== */
setInterval(() => {
  try {
    const cleaned = cleanupOldTempFiles(30);
    if (cleaned > 0) console.log(`[MUSASHI] Cleaned up ${cleaned} old temp files`);
  } catch {}
}, 30 * 60 * 1000).unref?.();

/* =========== Client ========== */
// وضع الاقتران بالـ QR البديل: PRINT_QR=true في .env يعرض رمز QR في الكونسول بدل كود الربط
const PRINT_QR = String(process.env.PRINT_QR || "").trim().toLowerCase() === "true";
if (PRINT_QR) {
  console.log("[MUSASHI] وضع اقتران QR مُفعّل (PRINT_QR=true) — سيظهر رمز QR في الكونسول للمسح من واتساب.");
}

const client = new Client({
  phoneNumber: settings.botPhoneNumber,
  prefix: BOT_CONFIG.prefixes,
  fromMe: false,
  printQR: PRINT_QR,
  owners: [
    {
      name: settings.ownerName,
      jid: settings.ownerJid,
      ...(settings.ownerLid ? { lid: settings.ownerLid } : {}),
    },
    ...extraOwners,
  ],
  settings: { noWelcome: false },
  commandsPath: BOT_CONFIG.modulesPath,
});

const originalOnGroupEvent = client.onGroupEvent.bind(client);
client.onGroupEvent = (handler) =>
  originalOnGroupEvent(async (ctx, event, eventType) => {
    try {
      messageCount++;
      return await handler(ctx, event, eventType);
    } catch (e) {
      errorCount++;
      recordCommandError({ command: `group:${eventType}`, file: "core/control.js", error: e });
      console.error(`[MUSASHI] Group event error (${eventType}):`, e?.message || e);
    }
  });

const originalOnCommandAccess = client.onCommandAccess.bind(client);
client.onCommandAccess = (handler) =>
  originalOnCommandAccess(async (msg, checkType, time) => {
    try {
      return await handler(msg, checkType, time);
    } catch (e) {
      errorCount++;
      recordCommandError({ command: `access:${checkType}`, file: "core/control.js", error: e });
      console.error(`[MUSASHI] Access check error (${checkType}):`, e?.message || e);
    }
  });

const originalOnMessage = client.onMessage.bind(client);
client.onMessage = (handler) =>
  originalOnMessage(async (message) => {
    try {
      return await handler(message);
    } catch (e) {
      errorCount++;
      recordCommandError({ command: "message", file: "core/reception.js", error: e });
      console.error(`[MUSASHI] Message handler error:`, e?.message || e);
    }
  });

// تنبيه أخطاء الأوامر للمالك بنفس شكل «أمر وقع»: النواة تسجّل الخطأ في
// client.errors() وتبتلعه، فالوسيط يقارن السجل قبل/بعد التنفيذ.
try {
  client.useMiddleware(async (m, next) => {
    const before = client.errors?.()?.[0] || null;
    await next();
    try {
      const rec = client.errors?.()?.[0] || null;
      if (rec && rec !== before) {
        recordCommandError({ command: rec.command, file: rec.file, error: rec.error });
        notifyCommandError(rec, m?.chat || m?.from || m?.key?.remoteJid || "");
      }
    } catch {}
  });
} catch {}

client.onGroupEvent(group);
client.onCommandAccess(access);
client.onMessage(handleReceptionMessage);

/* =========== Config ========== */
const { config } = client;
config.info = {
  nameBot: IDENTITY.botName,
  officialBotName: IDENTITY.officialBotName,
  shortName: IDENTITY.shortName,
  developer: DEVELOPER,
  developerName: DEVELOPER.name,
  developerDisplayName: DEVELOPER.displayName,
  developerPhone: DEVELOPER.phone,
  developerJid: DEVELOPER.jid,
  developerLid: DEVELOPER.lid,
  signature: IDENTITY.signature,
  nameChannel: settings.channelName || OFFICIAL_CHANNEL.name,
  idChannel: settings.channelJid || OFFICIAL_CHANNEL.jid,
  urls: {
    repo: process.env.BOT_REPOSITORY_URL?.trim() || "",
    api: "https://emam-api.web.id",
    channel: settings.channelInviteUrl || OFFICIAL_CHANNEL.inviteUrl,
    developer: DEVELOPER.whatsappUrl,
    owner: settings.ownerWhatsAppUrl,
  },
  copyright: {
    pack: IDENTITY.officialBotName,
    author: `${DEVELOPER.name} (${DEVELOPER.formattedPhone})`,
  },
  images: IDENTITY.images,
};

/* =========== Start & Socket Hooks ========== */
const bindWhatsAppEvents = () => {
  const sock = client?.sock;
  if (!sock?.ev) return false;

  bindInstanceOwnerOnReady({ sock, bot: client, isSubBot: false });
  installSendGuard(client);
  attachStickerApi(sock);
  attachStickerPackApi(sock);
  attachBotDiscoveryRecorder(sock, () => global.db);
  try { restorePendingReminders(sock); } catch {}
  try { restoreScheduledMessages(sock); } catch {}
  try { startAntiBotVerificationSweeper(sock, client); } catch {}
  try { startTrustedAdminSweeper(sock, client); } catch {}
  try { startErrorWatcher(); } catch {}
  try { installMediaQueue(); } catch {}

  if (!sock.ev.__musashiJoinRequestHandler) {
    const joinRequestHandler = (request) => {
      void handleReceptionJoinRequest(client, request);
    };
    sock.ev.on("group.join-request", joinRequestHandler);
    sock.ev.__musashiJoinRequestHandler = joinRequestHandler;
  }

  // ربط ميزات Al-Jin (Ghost / Peek / Lurk) بأحداث الرسائل الواردة
  if (!sock.ev.__musashiStealthHandler) {
    const stealthHandler = async ({ messages, type } = {}) => {
      if (!Array.isArray(messages)) return;
      // رسائل المزامنة القديمة (append) لا تُعالَج حتى لا يُعيد الشبح الإبلاغ عن حذف/تعديل قديم
      const isReplay = type === "append";
      for (const msg of messages) {
        if (!msg?.key) continue;
        if (msg.key.remoteJid === "status@broadcast") {
          void handleLurkStatus(sock, msg, client);
        } else {
          void handleGhostMessage(sock, msg, client, { replay: isReplay });
          void handlePeekMessage(sock, msg, client);
        }
      }
    };
    sock.ev.on("messages.upsert", stealthHandler);
    sock.ev.__musashiStealthHandler = stealthHandler;
  }

  // ربط مضاد المكالمات (ChisatoBOT)
  if (!sock.ev.__musashiAntiCallHandler) {
    const antiCallHandler = (events) => {
      void handleIncomingCall(sock, events, client);
    };
    sock.ev.on("call", antiCallHandler);
    sock.ev.__musashiAntiCallHandler = antiCallHandler;
  }

  // متابعة حالة اتصال واتساب للوحة إحصائيات المالك
  if (!sock.ev.__musashiConnStateHandler) {
    const connStateHandler = (update) => {
      const { connection } = update || {};
      if (connection === "open") connectionState = "🟢 متصل بواتساب";
      else if (connection === "connecting") connectionState = "🟡 جاري الاتصال";
      else if (connection === "close") connectionState = "🔴 منقطع (جاري إعادة المحاولة)";
      // مراقب connPerf مربوط فعليًا: تصنيف سبب الانقطاع + صحة تظهر في /health
      // واللوحة. إعادة الاتصال نفسها تبقى بيد meowsab — لا محرك ثانٍ يزاحمه
      // فيضاعف المحاولات؛ المشرف الكامل موثّق في docs/WIRING.md.
      try {
        // مقبس واتساب الحالي للويب (صور top عبر lib/bank/avatars.js) — يُضبط
        // عند الفتح ويُمسح عند الإغلاق إن كان هو نفسه، فلا يُستخدم مقبس ميت.
        if (connection === "open") global.__musashiSock = sock;
        else if (connection === "close" && global.__musashiSock === sock) global.__musashiSock = undefined;
        const err = update?.lastDisconnect?.error;
        global.__musashiConnHealth = {
          state: connection || "unknown", at: new Date().toISOString(),
          ...(connection === "close" && err ? { disconnect: classifyDisconnect(err) } : {}),
          memory: memorySnapshot(),
        };
        if (connection === "close" && err) {
          const c = classifyDisconnect(err);
          console.warn(`[MUSASHI][conn] انقطاع مصنّف: ${c.kind} (fatal=${c.fatal}) — ${c.reason || ""}`);
        }
      } catch { /* المراقب لا يكسر الاتصال أبدًا */ }
    };
    sock.ev.on("connection.update", connStateHandler);
    sock.ev.__musashiConnStateHandler = connStateHandler;
  }

  return true;
};

const originalStart = client.start.bind(client);
client.start = async (...args) => {
  const result = await originalStart(...args);
  bindWhatsAppEvents();
  return result;
};

// الموقع العام يقلع فورًا ولا ينتظر اكتمال اتصال واتساب: كان تعليق/فشل
// client.start() يترك المنفذ مغلقًا فيرد Cloudflare بـ502 وتبدو كل
// الطلبات «خطأ غير متوقع». المحوّل الكسول يفعّل التنصيب عند جاهزية SubBots،
// وقبلها يرد health/الإحصاءات ورسائل «جارٍ التهيئة/الرئيسي غير متصل» الصادقة.
async function startPublicWebEarly() {
  try {
    const games = startGamesWebServer();
    logInfo("GAMES", `🌐 خادم الويب العام يعمل على المنفذ ${games.port} (GAMES_PORT أو PORT الاستضافة أو 3000)`);
  } catch (error) { logError("GAMES", error); }
  if (process.env.WEB_ENABLED === "false") return;
  try {
    const { startWeb } = await import("./web/server.js");
    const { createRealAdapter } = await import("./web/server/adapters/real.js");
    const { createLazyAdapter } = await import("./web/server/adapters/lazy.js");
    startWeb({
      adapter: createLazyAdapter({
        getSubBots: () => global.subBots,
        createReal: createRealAdapter,
        mainSock: () => client?.sock,
        modulesDir: new URL("./modules/", import.meta.url).pathname,
      }),
      env: {
        ...process.env,
        BOT_ADAPTER: process.env.BOT_ADAPTER || "real",
        SUB_PAIR_CODE: process.env.SUB_PAIR_CODE || "ABCD1234",
        PORT: process.env.SITE_PORT || "3001",
        HOST: process.env.WEB_HOST || "127.0.0.1",
        NODE_ENV: process.env.WEB_NODE_ENV || "development",
        DIST_DIR: process.env.DIST_DIR || "./web/dist",
      },
    });
    logInfo("SITE", "🌐 موقع التنصيب الداخلي يعمل (SITE_PORT أو 3001) خلف المنفذ العام");
  } catch (error) { logError("SITE", error); }
}
void startPublicWebEarly();
try { const tg = startTelegramBot(); if (tg.enabled) logInfo("TELEGRAM", "✈️ بوت تيليجرام يعمل"); } catch (e) { logError("TELEGRAM", e); }

const bootSpinner = await createSpinner("جاري تهيئة نواة MUSASHI BOT وتحميل الوحدات...");
const startPromise = client.start();
Promise.resolve(startPromise)
  .then(async () => {
    if (client.commandSystem) {
      sub(client);
      try { installGroupMasterGate(client.commandSystem); } catch (error) { logError("GROUP-MASTER", error); }
      try { installCommandPolicy(client.commandSystem); } catch (error) { logError("COMMAND-POLICY", error); }
    }
    try {
      registerArabicAliases(client);
    } catch (error) {
      logError("ALIASES", error);
    }
    try {
      startOptionalDashboard({ bot: client, conn: client.sock });
    } catch (error) {
      logError("DASHBOARD", error);
    }
    try {
      startWebBridge({ bot: client, conn: client.sock });
    } catch (error) {
      logError("BRIDGE", error);
    }
    try {
      const games = startGamesWebServer();
      logInfo("GAMES", `🌐 خادم ألعاب الويب يعمل على المنفذ ${games.port}`);
    } catch (error) {
      logError("GAMES", error);
    }
    try {
      // حقن قناة إشعارات واتساب لعمليات الويب (أسلحة/بنك/غاتشا) — تلخيص العملية في الخاص
      global.__mstNotify = (jid, text) => {
        try {
          const sock = client?.sock;
          if (!sock || !jid || !text) return;
          Promise.resolve(sock.sendMessage(jid, { text: String(text).slice(0, 600) })).catch(() => {});
        } catch {}
      };
    } catch (error) {
      logError("NOTIFY", error);
    }
    try {
      if (process.env.WEB_ENABLED !== "false") {
        const { startWeb } = await import("./web/server.js");
        const { createRealAdapter } = await import("./web/server/adapters/real.js");
        startWeb({
          adapter: createRealAdapter({
            SubBots: global.subBots,
            mainSock: () => client?.sock,
            modulesDir: new URL("./modules/", import.meta.url).pathname,
          }),
          env: {
            ...process.env,
            BOT_ADAPTER: process.env.BOT_ADAPTER || "real",
            SUB_PAIR_CODE: process.env.SUB_PAIR_CODE || "ABCD1234",
            PORT: process.env.SITE_PORT || "3001",
            HOST: process.env.WEB_HOST || "127.0.0.1",
            NODE_ENV: process.env.WEB_NODE_ENV || "development",
            DIST_DIR: process.env.DIST_DIR || "./web/dist",
          },
        });
        logInfo("SITE", "🌐 موقع التنصيب المدمج يعمل من نفس العملية (بلا اعتماد على sub)");
      }
    } catch (error) {
      logError("SITE", error);
    }
    const loadedModules = typeof client.getAllCommands === "function" ? client.getAllCommands().length : 0;
    const usersCount = Object.keys(global.db?.users || {}).length;
    const groupsCount = Object.keys(global.db?.groups || {}).length;
    bootSpinner.succeed("تم تحميل النواة وجميع الوحدات بنجاح!");
    await renderStartupScreen({
      botName: IDENTITY.botName,
      version: "5.0.0",
      connectionStatus: "متصل وجاهز لاستقبال الأوامر 🟢",
      dbStatus: "UltraDB جاهزة ✅",
      usersCount,
      groupsCount,
      modulesCount: loadedModules,
      ownerPhone: settings.ownerPhoneNumber,
      botPhone: settings.botPhoneNumber,
    });
  })
  .catch((error) => {
    bootSpinner.fail("فشل بدء تشغيل البوت");
    logError("STARTUP", error);
  });

/* =========== Error Handling ========== */
// استثناء واحد لا يقتل البوت/الموقع، لكن سيلًا منه يعني عملية زومبي ترد
// 502 — عندها حفظ + خروج ليعيد مشرف الاستضافة التشغيل نظيفًا.
installProcessGuards({
  onError: (_kind, e) => { errorCount++; try { trackError(); } catch {} if (e?.message?.includes("rate-overlimit")) return; },
  onFatal: () => { try { global.db?.flushSync?.(); } catch {} process.exit(1); },
});

for (const sig of ["SIGTERM", "SIGINT"]) {
  process.on(sig, () => {
    logWarn("SHUTDOWN", "جاري حفظ قاعدة البيانات وإغلاق البوت بأمان...");
    try {
      global.db?.flushSync?.();
    } catch {}
    logSuccess("SHUTDOWN", "تم الإغلاق بأمان.");
    process.exit(0);
  });
}

global.musashiMetrics = {
  getUptime,
  getMemoryUsage,
  getMessageCount: () => messageCount,
  getErrorCount: () => errorCount,
  getConnectionState: () => connectionState,
  getAvgCommandTime,
  getCacheStats,
  recordCommandTime,
};
