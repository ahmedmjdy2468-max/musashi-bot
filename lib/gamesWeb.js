/**
 * 🔱 MUSASHI BOT · lib/gamesWeb.js
 * خادم ألعاب الويب المدمج (node:http بدون أي مكتبات خارجية).
 * - يقدّم ألعاب HTML5 من مجلد lib/webgames/ تعمل داخل متصفح واتساب الداخلي.
 * - يستقبل النقاط عبر POST /api/score ويحفظ أفضل نتيجة لكل لاعب في UltraDB.
 * - الروابط تُرسل للدردشة عبر زر cta_url «🎮 افتح للعب» من lib/interactive.js
 *   فتبقى اللعبة داخل واتساب نفسه دون الخروج منه.
 */
import http from "node:http";
import os from "node:os";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const WEBGAMES_DIR = path.join(__dirname, "webgames");
const MAX_ENTRIES_PER_BOARD = 50;
const MAX_BODY_BYTES = 64 * 1024;

export const WEB_GAMES = {
  doom: { file: "doom.html", title: "DOOM MAZE 3D", icon: "🔥", desc: "متاهة ثلاثية الأبعاد" },
  xo: { file: "xo.html", title: "اكس او", icon: "❌", desc: "اكس او ضد البوت" },
  sonic: { file: "sonic.html", title: "سونيك العدّاء", icon: "💨", desc: "جري بلا توقف" },
  snake: { file: "snake.html", title: "الثعبان", icon: "🐍", desc: "كلاسيك الثعبان" },
  memory: { file: "memory.html", title: "الذاكرة", icon: "🧠", desc: "اختبر ذاكرتك" },
};

export const DEFAULT_GAMES_PORT = Number(process.env.GAMES_PORT || 3000);

function scoreStore() {
  global.webGameScores ??= new Map();
  return global.webGameScores;
}

function boardKey(game, chat) {
  return `${game}|${chat || "خاص"}`;
}

function isValidGame(game) {
  return typeof game === "string" && Object.hasOwn(WEB_GAMES, game);
}

function cleanText(value, maxLen) {
  return String(value || "").replace(/[\u0000-\u001f<>]/g, "").trim().slice(0, maxLen);
}

/**
 * تسجيل نتيجة لاعب في لوحة نقاط لعبة/محادثة معيّنة (ذاكرة + أفضل نتيجة في UltraDB).
 */
export function recordWebScore({ game, chat, player, name, score }) {
  if (!isValidGame(game)) return { ok: false, reason: "لعبة غير معروفة" };
  const value = Number(score);
  if (!Number.isFinite(value) || value < 0) return { ok: false, reason: "نتيجة غير صالحة" };
  const points = Math.min(Math.floor(value), 10_000_000);
  const who = cleanText(player, 64) || "مجهول";
  const displayName = cleanText(name, 32) || who.split("@")[0] || "لاعب";
  const chatId = cleanText(chat, 64);

  const store = scoreStore();
  const key = boardKey(game, chatId);
  const board = store.get(key) ?? [];
  const prevBest = board.filter((e) => e.player === who).reduce((max, e) => Math.max(max, e.score), 0);
  const entry = { player: who, name: displayName, score: points, at: Date.now() };
  board.push(entry);
  board.sort((a, b) => b.score - a.score || a.at - b.at);
  if (board.length > MAX_ENTRIES_PER_BOARD) board.length = MAX_ENTRIES_PER_BOARD;
  store.set(key, board);

  const rank = board.filter((e) => e.score > points).length + 1;
  try {
    if (global.db?.users) {
      global.db.users[who] ??= {};
      global.db.users[who].webGames ??= {};
      const games = global.db.users[who].webGames;
      if (!Number.isFinite(Number(games[game])) || points > Number(games[game])) {
        games[game] = points;
        games[`${game}_at`] = entry.at;
      }
      global.db.touch?.();
    }
  } catch {}

  return {
    ok: true,
    rank,
    total: board.length,
    best: Math.max(points, prevBest),
    isNewBest: points > prevBest,
  };
}

export function getWebScores(game, chat, topN = 10) {
  if (!isValidGame(game)) return [];
  const board = scoreStore().get(boardKey(game, chat)) ?? [];
  return board.slice(0, Math.max(1, topN));
}

export function getWebLeaderboard(game, chat, { topN = 10 } = {}) {
  const meta = WEB_GAMES[game];
  if (!meta) return null;
  const board = getWebScores(game, chat, topN);
  if (!board.length) return null;
  const medals = ["🥇", "🥈", "🥉"];
  const lines = board.map((entry, i) => {
    const medal = medals[i] || ` ${i + 1}.`;
    const who = entry.player.includes("@") ? `@${entry.player.split("@")[0]}` : entry.name;
    return `${medal} ${who} — *${entry.score}* نقطة`;
  });
  return [
    `${meta.icon} *لوحة نقاط ${meta.title}* ${meta.icon}`,
    ...lines,
    "",
    "𝐁𝐘┇AHMED MAGDI",
  ].join("\n");
}

function primaryLanIp() {
  for (const list of Object.values(os.networkInterfaces())) {
    for (const net of list || []) {
      if (net.family === "IPv4" && !net.internal && net.address) return net.address;
    }
  }
  return "127.0.0.1";
}

function activePort() {
  const server = global.__gamesWebServer;
  if (server?.listening) return server.address()?.port || DEFAULT_GAMES_PORT;
  return DEFAULT_GAMES_PORT;
}

/**
 * بناء رابط لعبة ويب — يُفتح بمتصفح واتساب الداخلي عبر زر «افتح للعب».
 * يمكن ضبط دومين عام عبر GAMES_URL في .env (مثل نشر على منصة استضافة).
 */
export function gameLink(game, chatId, sender, pushName = "") {
  const base = (process.env.GAMES_URL || `http://${primaryLanIp()}:${activePort()}`).replace(/\/+$/, "");
  const params = new URLSearchParams({
    c: String(chatId || ""),
    u: String(sender || ""),
    n: String(pushName || ""),
  });
  return `${base}/games/${game}?${params.toString()}`;
}

/** سطر «نسخة ويب» يُضاف لرسائل بدء الألعاب النصية. */
export function webPlayLine(game, chatId, sender, pushName = "") {
  if (!isValidGame(game)) return "";
  return `\n🎮 *نسخة ويب فورية:* ${gameLink(game, chatId, sender, pushName)}`;
}

function sendJson(res, status, payload) {
  const body = JSON.stringify(payload);
  res.writeHead(status, {
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "no-store",
    "X-Content-Type-Options": "nosniff",
  });
  res.end(body);
}

function serveGameFile(res, name) {
  const meta = WEB_GAMES[name];
  if (!meta) return sendJson(res, 404, { ok: false, error: "اللعبة غير موجودة" });
  const filePath = path.join(WEBGAMES_DIR, meta.file);
  if (!filePath.startsWith(WEBGAMES_DIR) || !fs.existsSync(filePath)) {
    return sendJson(res, 404, { ok: false, error: "ملف اللعبة غير موجود" });
  }
  const html = fs.readFileSync(filePath);
  res.writeHead(200, {
    "Content-Type": "text/html; charset=utf-8",
    "Cache-Control": "no-store",
    "X-Content-Type-Options": "nosniff",
  });
  res.end(html);
}

function readBody(req) {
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
    req.on("end", () => resolve(Buffer.concat(chunks).toString("utf8")));
    req.on("error", reject);
  });
}

export async function handleGamesWebRequest(req, res) {
  const url = new URL(req.url || "/", "http://localhost");
  const parts = url.pathname.split("/").filter(Boolean);

  if (parts[0] === "games" && req.method === "GET") {
    return serveGameFile(res, parts[1] || "");
  }
  if (parts[0] === "health") {
    return sendJson(res, 200, { ok: true, bot: "MUSASHI", games: Object.keys(WEB_GAMES) });
  }
  if (parts[0] === "api" && parts[1] === "scores" && req.method === "GET") {
    const game = url.searchParams.get("game") || "";
    const chat = url.searchParams.get("chat") || "";
    if (!isValidGame(game)) return sendJson(res, 400, { ok: false, error: "لعبة غير معروفة" });
    return sendJson(res, 200, { ok: true, game, scores: getWebScores(game, chat, 10) });
  }
  if (parts[0] === "api" && parts[1] === "score" && req.method === "POST") {
    let payload;
    try {
      payload = JSON.parse((await readBody(req)) || "{}");
    } catch {
      return sendJson(res, 400, { ok: false, error: "JSON غير صالح" });
    }
    const result = recordWebScore(payload);
    return sendJson(res, result.ok ? 200 : 400, result);
  }
  return sendJson(res, 404, { ok: false, error: "غير موجود" });
}

/**
 * تشغيل خادم الألعاب (مرة واحدة فقط لكل عملية).
 * الافتراضي: منفذ GAMES_PORT أو 3000 على كل واجهات الجهاز ليصل إليه واتساب.
 * في الاختبارات مرّر { host: "127.0.0.1", port: 0 }.
 */
export function startGamesWebServer({ host, port } = {}) {
  if (global.__gamesWebServer?.listening) {
    return { server: global.__gamesWebServer, port: global.__gamesWebServer.address()?.port, alreadyRunning: true };
  }
  const server = http.createServer((req, res) => {
    handleGamesWebRequest(req, res).catch(() => sendJson(res, 500, { ok: false, error: "خطأ داخلي" }));
  });
  server.on("clientError", (_err, socket) => socket.end("HTTP/1.1 400 Bad Request\r\n\r\n"));
  const listenHost = host || process.env.GAMES_HOST || "0.0.0.0";
  const listenPort = port ?? DEFAULT_GAMES_PORT;
  server.listen(listenPort, listenHost);
  global.__gamesWebServer = server;
  return { server, port: listenPort, alreadyRunning: false };
}
