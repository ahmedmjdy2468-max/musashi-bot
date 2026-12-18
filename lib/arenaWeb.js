/**
 * ⚔️ MUSASHI BOT · lib/arenaWeb.js
 * ساحة القتال الداخلية على الويب — تُخدَّم من عملية البوت نفسها (بلا خادم موقع منفصل):
 * - GET /arena              → صفحة الساحة (lib/webgames/arena.html)
 * - GET /api/arena/state?t= → ملفك القتالي: سلاحك، فريقك، المتصدرون، سجل مبارزاتك، تحديك النشط، البانر الحالي
 * للقراءة فقط (لا قتال من الويب) — تنفيذ المبارزات يبقى في واتساب عبر core/duels.js.
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { signWebToken, verifyWebToken, publicWebBase } from "./bankWeb.js";
import { injectBuildVersion, NO_STORE_HEADERS, INLINE_PAGE_CSP } from "./buildVersion.js";
import {
  buildCombatProfile, getDuelLeaderboard, getDuelHistory,
  getActiveDuelForPlayer, getWeaponInfo, getCurrentWeaponBanner,
} from "../core/duels.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
export const ARENA_PAGE = path.join(__dirname, "webgames", "arena.html");

function sendJson(res, status, payload) {
  if (res.headersSent) { try { res.end(); } catch {} return; }
  res.writeHead(status, { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff" });
  res.end(JSON.stringify(payload));
}

/** رابط ساحة القتال الموقّع — null إذا لم يُضبط عنوان HTTPS عام. */
export function arenaLink(chatId, sender, pushName = "") {
  const base = publicWebBase();
  if (!base) return null;
  const token = signWebToken({ u: sender, c: chatId });
  const params = new URLSearchParams({ c: String(chatId || ""), u: String(sender || ""), n: String(pushName || ""), t: token });
  return `${base}/arena?${params.toString()}`;
}

function shortName(jid, fallback = "مقاتل") {
  // لا أي جزء من رقم الهاتف — اسم عام فقط عند غياب الاسم الحقيقي
  return fallback;
}
/** اسم عرض آمن: يرفض الأسماء التي هي رقم هاتف/معرّف. */
function safeName(raw, fallback = "مقاتل") {
  const name = String(raw || "").replace(/[\u0000-\u001f<>]/g, "").trim().slice(0, 24);
  if (!name || name.includes("@") || /^\+?[\d\s()-]{6,}$/.test(name)) return fallback;
  return name;
}

function duelView(d, now) {
  if (!d) return null;
  return {
    id: d.id || "",
    challenger: shortName(d.challengerJid || d.p1 || ""),
    target: shortName(d.targetJid || d.p2 || ""),
    phase: String(d.phase || d.state || "challenge"),
    turn: d.turn === d.p1 ? 1 : d.turn === d.p2 ? 2 : 0,
    hp1: Number(d.hp1 || 0),
    hp2: Number(d.hp2 || 0),
    bet: Number(d.bet || 0),
    expiresAt: Number(d.expiresAt || 0),
    remainingMs: Math.max(0, Number(d.expiresAt || 0) - now),
  };
}

export function arenaState(jid, { now = Date.now() } = {}) {
  const profile = buildCombatProfile(jid, shortName(jid));
  const weapon = getWeaponInfo(jid);
  const active = getActiveDuelForPlayer(jid, now);
  const banner = getCurrentWeaponBanner(now);
  return {
    ok: true,
    now,
    profile: {
      name: safeName(profile?.name),
      hp: Math.round(Number(profile?.maxHp || profile?.hp || 0)),
      atk: Math.round(Number(profile?.atk || 0)),
      def: Math.round(Number(profile?.def || 0)),
      spd: Math.round(Number(profile?.spd || 0)),
      crit: Math.round(Number(profile?.critRate || 0) * 100),
      character: profile?.charName || null,
      charElement: profile?.element || null,
      charRarity: profile?.charRarity || null,
      weaponName: profile?.weaponName || "",
      samuraiLevel: Number(global.db?.users?.[jid]?.level || 0),
    },
    weapon: {
      name: weapon?.name || "بلا سلاح",
      level: Number(weapon?.level || 0),
      rarity: weapon?.rarityMeta?.badge || "",
      atkBonus: Number(weapon?.atkBonus || 0),
      defBonus: Number(weapon?.defBonus || 0),
      refinement: weapon?.refinementLabel || "",
    },
    banner: banner
      ? {
          title: banner.title || "",
          featured: (banner.featuredWeapons || []).map((w) => w?.name || "").filter(Boolean),
          endsInMs: 7 * 24 * 60 * 60 * 1000 - (now % (7 * 24 * 60 * 60 * 1000)),
        }
      : null,
    leaderboard: (getDuelLeaderboard(10) || []).map((e) => ({
      name: safeName(e.name),
      wins: Number(e.wins || 0),
      losses: Number(e.losses || 0),
      bestStreak: Number(e.bestStreak || 0),
    })),
    history: (getDuelHistory(8, jid) || []).map((h) => {
      const won = h.winnerJid === jid;
      return {
        result: won ? "فوز" : "خسارة",
        opponent: shortName(won ? h.loserJid : h.winnerJid),
        opponentName: safeName(won ? h.loserName : h.winnerName, "خصم"),
        rounds: Number(h.rounds || 0),
        practice: Boolean(h.practice),
        at: Number(h.at || 0),
      };
    }),
    active: duelView(active, now),
  };
}

async function handleState(url, res) {
  const token = verifyWebToken(url.searchParams.get("t") || "");
  if (!token.ok) return sendJson(res, 401, { ok: false, error: token.reason });
  const jid = token.payload.u;
  if (!jid || !/^(?:\d{6,20})@s\.whatsapp\.net$/.test(jid)) {
    return sendJson(res, 401, { ok: false, error: "توكّن غير صالح" });
  }
  return sendJson(res, 200, arenaState(jid));
}

export function serveArenaPage(res) {
  if (!fs.existsSync(ARENA_PAGE)) return sendJson(res, 404, { ok: false, error: "صفحة الساحة غير موجودة" });
  res.writeHead(200, {
    "Content-Type": "text/html; charset=utf-8",
    ...NO_STORE_HEADERS,
    "Content-Security-Policy": INLINE_PAGE_CSP,
    "X-Content-Type-Options": "nosniff",
  });
  return res.end(injectBuildVersion(fs.readFileSync(ARENA_PAGE, "utf8")));
}

/**
 * نقطة دخول المسارات — تُستدعى من مُوجِّه lib/gamesWeb.js:
 * parts[0]==="arena" أو parts[0]==="api" && parts[1]==="arena".
 */
export async function handleArenaWebRequest(req, res, url, parts) {
  if (parts[0] === "arena" && (req.method === "GET" || req.method === "HEAD")) return serveArenaPage(res);
  if (parts[0] === "api" && parts[1] === "arena" && parts[2] === "state" && req.method === "GET") {
    return handleState(url, res);
  }
  return sendJson(res, 404, { ok: false, error: "غير موجود" });
}
