import { SubBots } from '#meowsab';
import { bindInstanceOwnerOnReady, normalizeJid } from "./core/config.js";
import { group, handleReceptionJoinRequest } from "./core/control.js";
import { attachBotDiscoveryRecorder } from "./core/botDiscovery.js";
import { startAntiBotVerificationSweeper, stopAntiBotVerificationSweeper } from "./core/antiBot.js";
import { startTrustedAdminSweeper, stopTrustedAdminSweeper } from "./core/trustedAdmins.js";
import { handleReceptionMessage } from "./core/reception.js";
import { getScopedGroupsMap } from "./core/botScope.js";
import { IDENTITY, DEVELOPER } from "./core/theme.js";
import { attachStickerApi } from "./lib/stickerApi.js";
import { classifyDisconnect, SubBotGovernor } from "./core/connPerf.js";
import { attachStickerPackApi } from "./lib/stickerPackApi.js";
import { installGroupMasterGate } from "./core/groupMaster.js";

function buildSubContext(uid, sock, botEntry, clientConfig) {
  const rawPhone = botEntry?.phone || botEntry?.phoneNumber || normalizeJid(sock?.user?.id)?.phone || "";
  const phoneDigits = String(rawPhone).replace(/\D/g, "");
  const subId = String(phoneDigits || uid);
  const ownerJid = phoneDigits ? `${phoneDigits}@s.whatsapp.net` : (sock?.user?.id || "");
  if (botEntry && typeof botEntry === "object") {
    botEntry.subId = subId;
    if (ownerJid) botEntry.ownerJid = ownerJid;
  }
  return {
    isSubBot: true,
    id: uid,
    subId,
    ownerJid,
    ownerName: sock?.user?.name || "مالك النسخة الفرعية",
    sock,
    config: {
      ...(clientConfig || {}),
      owners: ownerJid ? [{ jid: ownerJid, name: sock?.user?.name || "مالك النسخة الفرعية" }] : [],
    },
  };
}

function wireSubBotSocketEvents(subCtx) {
  const sock = subCtx?.sock;
  if (!sock?.ev || typeof sock.ev.on !== "function") return false;

  attachStickerApi(sock);
  attachStickerPackApi(sock);
  // حاكم بوتات فرعية + تصنيف انقطاع لكل فرعي (كانا يتيمين في core/connPerf.js)
  global.__musashiSubGovernor ??= new SubBotGovernor({});
  global.__musashiSubGovernor.register(subCtx.subId, { phone: subCtx.subId, state: "open" });
  if (!sock.ev.__musashiSubConnObserver) {
    sock.ev.on("connection.update", (update) => {
      try {
        if (update?.connection === "close" && update?.lastDisconnect?.error) {
          const c = classifyDisconnect(update.lastDisconnect.error);
          console.warn(`[SubBot ${subCtx.subId}][conn] انقطاع مصنّف: ${c.kind} (fatal=${c.fatal})`);
          global.__musashiSubGovernor.setState(subCtx.subId, c.fatal ? "fatal" : "disconnected");
        }
        if (update?.connection === "open") global.__musashiSubGovernor.setState(subCtx.subId, "open");
      } catch { /* عزل */ }
    });
    sock.ev.__musashiSubConnObserver = true;
  }
  attachBotDiscoveryRecorder(sock, () => ({
    groups: getScopedGroupsMap(subCtx),
    flushSync: () => global.db?.flushSync?.(),
  }));

  if (!sock.ev.__musashiSubWired) {
    sock.ev.on("group-participants.update", (ev) => {
      if (!ev?.id) return;
      void group(subCtx, { ...ev, chat: ev.id }, ev.action).catch((err) => {
        console.error(`[SubBot ${subCtx.subId}] group event error:`, err?.message || err);
      });
    });

    sock.ev.on("group.join-request", (req) => {
      void handleReceptionJoinRequest(subCtx, req).catch((err) => {
        console.error(`[SubBot ${subCtx.subId}] join-request error:`, err?.message || err);
      });
    });

    sock.ev.__musashiSubWired = true;
  }

  try { startAntiBotVerificationSweeper(sock, subCtx); } catch {}
  try { startTrustedAdminSweeper(sock, subCtx); } catch {}
  return true;
}

async function sub(client) {

  global.subBots = new SubBots(client.commandSystem);
  // ⚡ بوابة المفتاح الرئيسي للجروبات (تشغيل/إيقاف من لوحة الويب) — تغليف آمن واحد يغطي الرئيسي والفرعية
  try { installGroupMasterGate(client.commandSystem); } catch {}
  const subContexts = new Map();
  
  SubBots.pariCode(process.env.SUB_PAIR_CODE || "ABCD1234"); // كود إقران ثابت من .env (8 حروف/أرقام)
 
  const { config } = client;

  await global.subBots.setConfig({
    commandsPath: config.commandsPath || './plugins',
    owners: config.owners,
    prefix: config.prefix,
    info: config.info,
    printQR: false
  });

  global.subBots.on('error', (uid, error) => {
    console.error(`❌ [SubBot ${uid}] Error:`, error?.message || error);
  });

  const loadedCount = await global.subBots.load();
  console.log(`✅ [MUSASHI] Loaded ${loadedCount} saved sub-bots`);

  if (process.env.WEB_ENABLED !== "false") {
    try {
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
    } catch (webError) {
      console.error("⚠️ [WEB] تعذّر تشغيل موقع التنصيب:", webError?.message || webError);
    }
  }

  global.subBots.on('ready', async (uid, sock) => {
    console.log(`✅ [SubBot ${uid}] Connected!`);
    try {
      const botEntry = global.subBots.get(uid);
      const subCtx = buildSubContext(uid, sock, botEntry, config);
      subContexts.set(uid, subCtx);

      bindInstanceOwnerOnReady({
        sock,
        bot: subCtx,
        isSubBot: true,
        subId: subCtx.subId,
        installerJid: subCtx.ownerJid || sock?.user?.id,
        installerName: sock?.user?.name || null,
      });

      // ربط كامل أنظمة الحماية والاستقبال ومضاد البوتات والمشرفين المعتمدين داخل مساحة هذا البوت الفرعي المعزولة فقط
      wireSubBotSocketEvents(subCtx);
      console.log(`🛡️ [SubBot ${subCtx.subId}] Isolated protection, reception & multi-management wired.`);
    } catch (e) {
      console.error(`⚠️ [SubBot ${uid}] Owner bind / isolation wire warning:`, e?.message || e);
    }
  });

  global.subBots.on('pair', (uid, code) => {
    console.log(`🔐 [SubBot ${uid}] Pairing code generated`);
  });

  global.subBots.on('message', async (uid, msg) => {
    if (msg?.key?.id?.includes("3EB0")) return;

    const body = getMessageText(msg);
    const bot = global.subBots.get(uid);
    const sock = bot?.sock;

    if (!sock || !body) return;

    try {
      if (body === "تست") {
        await sock.sendMessage(msg.key.remoteJid, {
          react: { text: "🔱", key: msg.key }
        });
      }

      // معالجة ردود الاستقبال (اختيار اللقب والداعي) داخل مساحة البوت الفرعي المعزولة
      const remoteJid = msg?.key?.remoteJid || "";
      if (remoteJid.endsWith("@g.us") && !msg?.key?.fromMe && !/^[.!/]/.test(body.trim())) {
        const subCtx = subContexts.get(uid) || buildSubContext(uid, sock, bot, config);
        subContexts.set(uid, subCtx);
        const sender = msg.key.participant || msg.key.participantAlt || "";
        if (sender) {
          const replyText = await handleReceptionMessage({
            isGroup: true,
            chat: remoteJid,
            sender,
            key: msg.key,
            body,
            sock,
            bot: subCtx,
            client: async () => sock,
          });
          if (typeof replyText === "string" && replyText.trim()) {
            await sock.sendMessage(remoteJid, { text: replyText }, { quoted: msg });
          }
        }
      }
    } catch (error) {
      console.error(`❌ [SubBot ${uid}] Send error:`, error?.message || error);
    }
  });

  global.subBots.on('close', (uid) => {
    const subCtx = subContexts.get(uid);
    if (subCtx) {
      try { stopAntiBotVerificationSweeper(subCtx); } catch {}
      try { stopTrustedAdminSweeper(subCtx); } catch {}
    }
    console.log(`🔌 [SubBot ${uid}] Disconnected`);
  });

  global.subBots.on('badSession', (uid) => {
    const subCtx = subContexts.get(uid);
    const subPhone = String(subCtx?.subId || uid || "").replace(/\D/g, "") || String(uid || "");
    if (subCtx) {
      try { stopAntiBotVerificationSweeper(subCtx); } catch {}
      try { stopTrustedAdminSweeper(subCtx); } catch {}
      subContexts.delete(uid);
    }
    console.log(`⚠️ [SubBot ${uid}] Bad session, removed`);
    // 🔔 إشعار المطور عبر البوت الأساسي بدل الإزالة الصامتة — مع خطوات الإعادة
    try {
      const sock = client?.sock;
      const devJid = DEVELOPER?.jid || (process.env.DEVELOPER_PHONE ? `${String(process.env.DEVELOPER_PHONE).replace(/\D/g, "")}@s.whatsapp.net` : "");
      if (sock && devJid) {
        void sock.sendMessage(devJid, {
          text: [
            `╭───┈┈┈✦ ⚠️ انقطاع جلسة بوت فرعي ✦┈┈┈───╮`,
            `┃`,
            `┃ ⌯📱︙ *الرقم:* \`${subPhone}\``,
            `┃ ⌯❌︙ *السبب:* جلسة فاسدة/منتهية (Bad session)`,
            `┃ ⌯🗑️︙ أُزيل تلقائياً لحماية النظام.`,
            `┃`,
            `┃ 🔧 *لإعادته:*`,
            `┃ • أرسل *.اتصال_فرعي ${subPhone}* ثم أدخل كود الاقتران من جديد.`,
            `┃ • أو ثبّته من موقع التنصيب بكود الاقتران.`,
            `┃`,
            `┃ 💡 يحدث هذا إذا خرج الجهاز من واتساب Web/Linked`,
            `┃    Devices أو انقطع اتصاله طويلاً.`,
            `╰───┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈╯`,
          ].join("\n"),
        }).catch(() => {});
      }
    } catch {}
  });

  return global.subBots;
}

function getMessageText(msg) {
  if (!msg.message) return null;
  if (msg.message.conversation) return msg.message.conversation;
  if (msg.message.extendedTextMessage?.text) return msg.message.extendedTextMessage.text;
  if (msg.message.imageMessage?.caption) return msg.message.imageMessage.caption;
  if (msg.message.videoMessage?.caption) return msg.message.videoMessage.caption;
  return msg.body || null;
}

export default sub;
