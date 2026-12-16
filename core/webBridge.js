/**
 * 🔱 MUSASHI BOT · core/webBridge.js
 * جسر HTTP داخلي لموقع التنصيب — localhost فقط (127.0.0.1) ولا يُكشف للإنترنت أبداً.
 * الموقع (server.js على نفس السيرفر) يستدعي هذا الجسر عبر توكن مشترك من .env.
 * ميزات مدعومة: الإحصائيات · تسجيل بوت فرعي (كود إقران ثابت) · أحداث pair/ready/close
 * لحظية عبر SSE · إرسال كود تحقق الدخول عبر البوت الرئيسي · جرد البوتات.
 * لا تبعيات جديدة — node:http فقط. معطّل افتراضياً حتى ضبط BRIDGE_ENABLED=true و BRIDGE_TOKEN.
 */
import http from "node:http";
import crypto from "node:crypto";

const MAX_BODY_BYTES = 4096;
const RATE_WINDOW_MS = 60 * 1000;
const RATE_MAX_REQUESTS = 120;
const SSE_HEARTBEAT_MS = 25 * 1000;

function safeEqual(a, b) {
  const ba = Buffer.from(String(a || ""), "utf8");
  const bb = Buffer.from(String(b || ""), "utf8");
  if (ba.length !== bb.length) return false;
  return crypto.timingSafeEqual(ba, bb);
}

export function maskPhone(phone) {
  const digits = String(phone || "").replace(/\D/g, "");
  if (digits.length < 8) return "••••";
  return `${digits.slice(0, 4)}•••${digits.slice(-3)}`;
}

function isValidPhone(phone) {
  return /^\d{10,15}$/.test(String(phone || "").replace(/\D/g, ""));
}

export function createWebBridge({
  token,
  getStats,
  registerSubBot,
  listSubBots,
  sendVerification,
}) {
  const rateMap = new Map();
  const sseClients = new Set();

  function allowRequest(ip) {
    const now = Date.now();
    const entry = rateMap.get(ip) || { count: 0, windowStart: now };
    if (now - entry.windowStart > RATE_WINDOW_MS) {
      entry.count = 0;
      entry.windowStart = now;
    }
    entry.count += 1;
    rateMap.set(ip, entry);
    if (rateMap.size > 5000) rateMap.clear();
    return entry.count <= RATE_MAX_REQUESTS;
  }

  function sendJson(res, status, obj) {
    const body = JSON.stringify(obj);
    res.writeHead(status, {
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "no-store",
    });
    res.end(body);
  }

  function readJsonBody(req) {
    return new Promise((resolve, reject) => {
      let size = 0;
      const chunks = [];
      req.on("data", (chunk) => {
        size += chunk.length;
        if (size > MAX_BODY_BYTES) {
          reject(new Error("body too large"));
          req.destroy();
          return;
        }
        chunks.push(chunk);
      });
      req.on("end", () => {
        if (!chunks.length) return resolve({});
        try {
          resolve(JSON.parse(Buffer.concat(chunks).toString("utf8")));
        } catch {
          reject(new Error("invalid json"));
        }
      });
      req.on("error", reject);
    });
  }

  function emitBridgeEvent(type, payload) {
    const data = `event: ${type}\ndata: ${JSON.stringify(payload)}\n\n`;
    for (const res of sseClients) {
      try {
        res.write(data);
      } catch {}
    }
  }

  function wireSubBotEvents(subBots) {
    if (!subBots?.on || subBots.__bridgeWired) return;
    subBots.__bridgeWired = true;
    subBots.on("pair", (uid, code) => {
      emitBridgeEvent("pair", { uid, pairCode: String(code || ""), at: Date.now() });
    });
    subBots.on("ready", (uid) => {
      emitBridgeEvent("ready", { uid, at: Date.now() });
    });
    subBots.on("close", (uid) => {
      emitBridgeEvent("close", { uid, at: Date.now() });
    });
    subBots.on("badSession", (uid) => {
      emitBridgeEvent("badSession", { uid, at: Date.now() });
    });
  }

  const server = http.createServer(async (req, res) => {
    const ip = req.socket?.remoteAddress || "unknown";
    if (!allowRequest(ip)) {
      return sendJson(res, 429, { ok: false, error: "طلبات كثيرة جداً — انتظر قليلاً." });
    }

    if (!safeEqual(req.headers["x-bridge-token"], token)) {
      return sendJson(res, 401, { ok: false, error: "توكن غير صالح." });
    }

    const url = new URL(req.url, "http://127.0.0.1");
    const path = url.pathname;

    try {
      if (req.method === "GET" && path === "/health") {
        return sendJson(res, 200, { ok: true, bridge: "MUSASHI web bridge", at: Date.now() });
      }

      if (req.method === "GET" && path === "/stats") {
        return sendJson(res, 200, { ok: true, ...(getStats?.() || {}), at: Date.now() });
      }

      if (req.method === "GET" && path === "/subbots/list") {
        return sendJson(res, 200, { ok: true, bots: listSubBots?.() || [], at: Date.now() });
      }

      if (req.method === "POST" && path === "/subbots/register") {
        const body = await readJsonBody(req);
        const phone = String(body?.phone || "").replace(/\D/g, "");
        if (!isValidPhone(phone)) {
          return sendJson(res, 400, { ok: false, error: "رقم واتساب غير صالح — اكتبه بصيغة دولية بدون + (مثال: 966501234567)." });
        }
        const result = await registerSubBot(phone);
        if (!result?.ok) {
          return sendJson(res, 409, { ok: false, error: result?.error || "تعذّر تسجيل البوت." });
        }
        return sendJson(res, 200, {
          ok: true,
          uid: result.uid || null,
          message: result.message || "تم بدء التنصيب — استخدم كود الإقران في واتساب.",
          at: Date.now(),
        });
      }

      if (req.method === "POST" && path === "/send-verification") {
        const body = await readJsonBody(req);
        const phone = String(body?.phone || "").replace(/\D/g, "");
        const code = String(body?.code || "").trim();
        if (!isValidPhone(phone)) {
          return sendJson(res, 400, { ok: false, error: "رقم واتساب غير صالح." });
        }
        if (!/^\d{6}$/.test(code)) {
          return sendJson(res, 400, { ok: false, error: "كود التحقق يجب أن يكون 6 أرقام." });
        }
        const result = await sendVerification(phone, code);
        if (!result?.ok) {
          return sendJson(res, 502, { ok: false, error: result?.error || "تعذّر إرسال كود التحقق حالياً." });
        }
        return sendJson(res, 200, { ok: true, at: Date.now() });
      }

      if (req.method === "GET" && path === "/events") {
        res.writeHead(200, {
          "Content-Type": "text/event-stream",
          "Cache-Control": "no-store",
          Connection: "keep-alive",
        });
        res.write(": connected\n\n");
        sseClients.add(res);
        const heartbeat = setInterval(() => {
          try {
            res.write(": heartbeat\n\n");
          } catch {}
        }, SSE_HEARTBEAT_MS);
        req.on("close", () => {
          clearInterval(heartbeat);
          sseClients.delete(res);
        });
        return;
      }

      return sendJson(res, 404, { ok: false, error: "مسار غير موجود." });
    } catch (err) {
      const message = String(err?.message || err || "");
      if (message.includes("already running")) {
        return sendJson(res, 409, { ok: false, error: "هذا الرقم مفعّل بالفعل — البوت يعمل حالياً." });
      }
      if (message.includes("Invalid phone")) {
        return sendJson(res, 400, { ok: false, error: "رقم واتساب غير صالح." });
      }
      return sendJson(res, 500, { ok: false, error: "تعذّر إتمام التنصيب الآن — البوت ما زال يُقلع أو مشغول. انتظر دقيقة ثم أعد المحاولة؛ إن تكرر أعد تشغيل البوت من الاستضافة." });
    }
  });

  return { server, emitBridgeEvent, wireSubBotEvents };
}

export function startWebBridge({ bot = null, conn = null } = {}) {
  const enabled = String(process.env.BRIDGE_ENABLED || "").toLowerCase() === "true";
  const token = process.env.BRIDGE_TOKEN || "";
  if (!enabled) {
    console.log("ℹ️ [BRIDGE] جسر الموقع معطّل (اضبط BRIDGE_ENABLED=true لتشغيله).");
    return null;
  }
  if (!token || token.length < 24) {
    console.error("❌ [BRIDGE] BRIDGE_TOKEN مطلوب (24 حرفاً على الأقل) — الجسر لا يعمل بدونه.");
    return null;
  }

  function subBots() {
    return global.subBots || null;
  }

  function connectionStatus() {
    if (conn?.user?.id) return "متصل ✅";
    if (global.musashiMetrics?.getConnectionState) {
      return global.musashiMetrics.getConnectionState();
    }
    return "غير متصل";
  }

  const bridge = createWebBridge({
    token,
    getStats: () => {
      const bots = subBots()?.list?.() || [];
      const active = bots.filter((b) => b.connected).length;
      const maxBots = Number(process.env.BRIDGE_MAX_BOTS || 100);
      return {
        botsActive: active,
        botsTotal: bots.length,
        placesAvailable: Math.max(maxBots - bots.length, 0),
        commandsLoaded: typeof bot?.getAllCommands === "function" ? bot.getAllCommands().length : 0,
        connection: connectionStatus(),
      };
    },
    registerSubBot: async (phone) => {
      const manager = subBots();
      if (!manager?.add) return { ok: false, error: "نظام البوتات الفرعية غير جاهز بعد." };
      const uid = await manager.add(phone);
      return { ok: true, uid, message: "تم بدء التنصيب — استخدم كود الإقران في واتساب." };
    },
    listSubBots: () => {
      return (subBots()?.list?.() || []).map((b) => ({
        uid: b.id,
        phone: maskPhone(b.phoneNumber || b.phone),
        name: b.name || "",
        connected: Boolean(b.connected),
      }));
    },
    sendVerification: async (phone, code) => {
      const sock = conn?.user?.id ? conn : bot?.sock;
      if (!sock?.user?.id || typeof sock.sendMessage !== "function") {
        return { ok: false, error: "البوت الرئيسي غير متصل حالياً." };
      }
      const jid = `${phone}@s.whatsapp.net`;
      const text = [
        "╭─┬─┬─⇠ 🔐 كود دخول MUSASHI ⇢─┬─┬─╮",
        `│ كود الدخول: *${code}*`,
        "│ صالح لمدة 5 دقائق ومرة واحدة فقط.",
        "│ لم تطلب هذا الكود؟ تجاهل هذه الرسالة.",
        "╰─┬─┬─⇠ ⚔️ ⇢─┬─┬─╯",
      ].join("\n");
      await sock.sendMessage(jid, { text });
      return { ok: true };
    },
  });

  if (global.subBots) {
    bridge.wireSubBotEvents(global.subBots);
  } else {
    let attempts = 0;
    const poll = setInterval(() => {
      attempts += 1;
      if (global.subBots) {
        clearInterval(poll);
        bridge.wireSubBotEvents(global.subBots);
        console.log("🔗 [BRIDGE] تم ربط أحداث البوتات الفرعية بالجسر.");
      } else if (attempts >= 60) {
        clearInterval(poll);
        console.error("❌ [BRIDGE] لم يتم العثور على نظام البوتات الفرعية خلال دقيقة.");
      }
    }, 1000);
  }

  const port = Number(process.env.BRIDGE_PORT || 3020);
  bridge.server.listen(port, "127.0.0.1", () => {
    console.log(`🌐 [BRIDGE] جسر الموقع يعمل على http://127.0.0.1:${port} (محلي فقط).`);
  });
  bridge.server.on("error", (err) => {
    console.error(`❌ [BRIDGE] فشل تشغيل الجسر: ${err?.message || err}`);
  });
  return bridge;
}
