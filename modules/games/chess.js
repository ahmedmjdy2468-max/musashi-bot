/**
 * شطرنج واتساب — قوانين كاملة عبر core/chessEngine.js (لا نقلات غير قانونية،
 * لا فوز بأسر الملك)، جلسة دائمة على القرص تبقى بعد إعادة التشغيل.
 * .شطرنج — إنشاء/انضمام · .شطرنج e2 e4 [q] — نقلة · .شطرنج بوت 5 — ضد المحرك
 * .شطرنج استسلام|تعادل|قبول|رفض|pgn|fen|رقعة|حذف
 */
import { IDENTITY } from "../../core/theme.js";
import { grantReward, formatRewardBadges } from "../../core/samurai.js";
import { recordGameResult } from "../../core/gamestats.js";
import { recordQuestProgress } from "../../core/quests.js";
import { chessLink } from "../../lib/gamesWeb.js";
import { createGameRoom } from "../../core/gameRooms.js";
import { collectMessageSenderAliases } from "../../core/identity.js";
import { sendInteractiveCard, openWebviewButton } from "../../lib/interactive.js";
import {
  newChessGame, chessFromFen, chessFen, chessPlayMove, chessStatus,
  chessBoard64, chessBestMove, chessInCheck,
} from "../../core/chessEngine.js";
import { gameSessions } from "../../lib/games/sessionStore.js";
import { sendHtmlGame, HTML_GAME_BY_COMMAND } from "./htmlGames.js";
import { detectOpening, toPgn } from "../../lib/chess/legend.js";

export const CHESS_WAITING_TIMEOUT_MS = 2 * 60 * 1000;
const GLYPH = { K: "♔", Q: "♕", R: "♖", B: "♗", N: "♘", P: "♙", k: "♚", q: "♛", r: "♜", b: "♝", n: "♞", p: "♟" };
const REASON_AR = { checkmate: "كش مات", stalemate: "جمود", fifty: "قاعدة الخمسين نقلة", threefold: "تكرار ثلاثي", material: "مواد غير كافية" };

export function renderChessBoard(state) {
  const b = chessBoard64(state);
  const lines = [];
  for (let r = 0; r < 8; r++)
    lines.push(`${8 - r}  ${b.slice(r * 8, r * 8 + 8).map((c) => GLYPH[c] || "·").join("  ")}  ${8 - r}`);
  return `\`\`\`\n   a  b  c  d  e  f  g  h\n${lines.join("\n")}\n   a  b  c  d  e  f  g  h\`\`\``;
}
const key = (chat) => `chess:${chat}`;
const load = (chat) => gameSessions().get(key(chat));
const save = (chat, s) => gameSessions().set(key(chat), s);
const stateOf = (s) => {
  const st = chessFromFen(s.fen);
  if (st) {
    st.sans = [...(s.sans || [])];
    // مفاتيح التكرار الثلاثي تُحفظ في الجلسة — FEN وحده يفقدها فلا يُكشف
    // التكرار أبدًا عبر إعادة التحميل بين النقلات.
    if (Array.isArray(s.keys) && s.keys.length) st.keys = [...s.keys];
  }
  return st;
};
const persistState = (s, st) => { s.sans = st.sans; s.fen = chessFen(st); s.keys = [...st.keys]; };

function finish(m, conn, s, resultText, winnerJid) {
  gameSessions().delete(key(m.chat));
  let reward = "";
  if (winnerJid && !String(winnerJid).startsWith("bot")) {
    try {
      const grant = grantReward(winnerJid, { xp: 1000, cookies: 20, isGameWin: true, source: "game:chess" });
      recordQuestProgress(winnerJid, "game", 1);
      recordGameResult(m.chat, winnerJid, "chess");
      reward = `\n🏆 الجائزة: +${grant.xpAdded} XP | 🪙 +${grant.cookiesAdded} مون${formatRewardBadges(grant)}`;
    } catch {}
  }
  const mentions = [s.white, s.black].filter((j) => j && !String(j).startsWith("bot"));
  return conn.sendMessage(m.chat, { text: `${resultText}${reward}\n\n${toPgn(s.sans || [], { result: s.result || "*" })}`, mentions });
}

const handler = async (m, { conn, text = "" }) => {
  const args = String(text || "").trim().split(/\s+/).filter(Boolean);
  const sub = (args[0] || "").toLowerCase();
  let s = load(m.chat);
  // طاولة انتظار منسية تنتهي بعد المهلة بدل حجز المحادثة للأبد
  if (s?.status === "waiting" && Date.now() - (s.updatedAt || 0) > CHESS_WAITING_TIMEOUT_MS) {
    gameSessions().delete(key(m.chat)); s = null;
  }

  if (["حذف", "delete", "الغاء", "إلغاء"].includes(sub)) {
    if (!s) return m.reply("❌ لا توجد مباراة شطرنج نشطة.");
    if (s.white !== m.sender && s.black !== m.sender && !m.isAdmin && !m.isOwner)
      return m.reply("❌ فقط اللاعبون أو المشرفون يمكنهم إنهاء المباراة.");
    gameSessions().delete(key(m.chat));
    return m.reply("🗑️ تم إنهاء مباراة الشطرنج.");
  }

  if (sub === "بوت" || sub === "bot") {
    if (s?.status === "playing") return m.reply("♟️ توجد مباراة جارية! *.شطرنج حذف* أولاً.");
    if (s?.status === "waiting" && s.white !== m.sender)
      return m.reply("♟️ توجد طاولة بانتظار خصم — اكتب *.شطرنج* للانضمام بدل إلغائها.");
    const level = Math.max(1, Math.min(10, parseInt(args[1], 10) || 3));
    const st = newChessGame();
    save(m.chat, { white: m.sender, black: "bot", level, fen: chessFen(st), sans: [], keys: [...st.keys], status: "playing", drawOffer: null });
    return conn.sendMessage(m.chat, {
      text: `🤖 *مباراة ضد المحرك (مستوى ${level}/10)*\nأنت الأبيض ♔\n${renderChessBoard(st)}\n🎯 نقلتك: *.شطرنج e2 e4*`,
      mentions: [m.sender],
    });
  }

  if (s?.status === "playing" && ["استسلام", "resign"].includes(sub)) {
    if (s.white !== m.sender && s.black !== m.sender) return m.reply("❌ لست لاعباً في هذه المباراة.");
    const winner = s.white === m.sender ? s.black : s.white;
    s.result = winner === s.white ? "1-0" : "0-1";
    return finish(m, conn, s, `🏳️ استسلم @${m.sender.split("@")[0]} — الفائز ${winner === "bot" ? "المحرك 🤖" : `@${winner.split("@")[0]}`}`, winner);
  }
  if (s?.status === "playing" && sub === "تعادل") {
    if (s.white !== m.sender && s.black !== m.sender) return m.reply("❌ لست لاعباً في هذه المباراة.");
    if (s.black === "bot") { s.result = "1/2-1/2"; return finish(m, conn, s, "🤝 قبل المحرك التعادل.", null); }
    s.drawOffer = m.sender; save(m.chat, s);
    const other = s.white === m.sender ? s.black : s.white;
    return conn.sendMessage(m.chat, { text: `🤝 @${m.sender.split("@")[0]} يعرض التعادل على @${other.split("@")[0]} — *.شطرنج قبول* أو *.شطرنج رفض*`, mentions: [other] });
  }
  if (s?.status === "playing" && ["قبول", "رفض"].includes(sub)) {
    if (s.white !== m.sender && s.black !== m.sender) return m.reply("❌ لست لاعباً في هذه المباراة.");
    if (!s.drawOffer || s.drawOffer === m.sender) return m.reply("❌ لا يوجد عرض تعادل موجّه إليك.");
    if (sub === "رفض") { s.drawOffer = null; save(m.chat, s); return m.reply("❌ رُفض عرض التعادل — تستمر المباراة."); }
    s.result = "1/2-1/2"; return finish(m, conn, s, "🤝 انتهت المباراة بالتعادل بالاتفاق.", null);
  }
  if (s && sub === "pgn") return m.reply(toPgn(s.sans || [], { result: s.result || "*" }));
  if (s && sub === "fen") return m.reply(`\`${s.fen}\``);
  if (s && ["رقعة", "board"].includes(sub)) {
    const st = stateOf(s);
    if (!st) { gameSessions().delete(key(m.chat)); return m.reply("❌ جلسة الشطرنج تالفة وتم حذفها — ابدأ من جديد بـ *.شطرنج*."); }
    return m.reply(`${renderChessBoard(st)}\n${detectOpening(s.sans)?.ar ? `📖 الافتتاحية: ${detectOpening(s.sans).ar}\n` : ""}الدور: ${st.turn === 0 ? "الأبيض ♔" : "الأسود ♚"}${chessInCheck(st) ? " — كش!" : ""}`);
  }

  // نقلة: .شطرنج e2 e4 [q]
  if (args.length >= 2 && /^[a-h][1-8]$/i.test(args[0]) && /^[a-h][1-8]$/i.test(args[1])) {
    if (!s || s.status !== "playing") return m.reply("❌ لا توجد مباراة جارية. اكتب *.شطرنج* أو *.شطرنج بوت 5*.");
    const st = stateOf(s);
    if (!st) { gameSessions().delete(key(m.chat)); return m.reply("❌ جلسة الشطرنج تالفة وتم حذفها — ابدأ من جديد بـ *.شطرنج*."); }
    const turnJid = st.turn === 0 ? s.white : s.black;
    if (m.sender !== turnJid) return m.reply(`⏳ ليس دورك! الدور لـ ${turnJid === "bot" ? "المحرك" : `@${turnJid.split("@")[0]}`}`, null, { mentions: turnJid === "bot" ? [] : [turnJid] });
    // تحقق قانونية قبل حجز معرّف النقلة: نقلة خاطئة لا تستهلك الحجز
    // ولا تمنع إعادة المحاولة الصحيحة، ولا تُسجَّل مرتين في moveIds.
    const probe = chessPlayMove(structuredClone(st), { from: args[0].toLowerCase(), to: args[1].toLowerCase(), promo: args[2]?.toLowerCase() });
    if (!probe.ok) return m.reply(`❌ ${probe.error} مثال: *.شطرنج e2 e4*`);
    const moveId = `${s.sans.length}:${args[0]}${args[1]}${args[2] || ""}:${m.sender}`;
    if (!gameSessions().claimMove(key(m.chat), moveId)) return m.reply("⚠️ نقلة مكررة — تم تجاهلها.");
    const played = chessPlayMove(st, { from: args[0].toLowerCase(), to: args[1].toLowerCase(), promo: args[2]?.toLowerCase() });
    if (!played.ok) return m.reply(`❌ ${played.error} مثال: *.شطرنج e2 e4*`);
    persistState(s, st); s.drawOffer = null;
    let status = played.status;
    let botLine = "";
    if (!status.over && s.black === "bot") {
      const bm = chessBestMove(st, s.level || 3);
      if (bm) {
        const bp = chessPlayMove(st, bm);
        if (bp.ok) { botLine = `\n🤖 المحرك: *${bp.san}*`; persistState(s, st); status = bp.status; }
      }
    }
    if (status.over) {
      s.result = status.result === "draw" ? "1/2-1/2" : status.result === "w" ? "1-0" : "0-1";
      const winner = status.result === "draw" ? null : status.result === "w" ? s.white : s.black;
      return finish(m, conn, s, `${renderChessBoard(st)}\n${status.result === "draw" ? "🤝 تعادل" : `👑 فاز ${winner === "bot" ? "المحرك 🤖" : `@${winner.split("@")[0]}`}`} — ${REASON_AR[status.reason] || status.reason}${botLine}`, winner);
    }
    save(m.chat, s);
    const next = st.turn === 0 ? s.white : s.black;
    const opening = detectOpening(s.sans);
    return conn.sendMessage(m.chat, {
      text: `♟️ *${played.san}*${botLine}\n${renderChessBoard(st)}${opening ? `\n📖 ${opening.ar} (${opening.name})` : ""}\n🎯 الدور: ${next === "bot" ? "المحرك" : `@${next.split("@")[0]}`} (${st.turn === 0 ? "♔" : "♚"})${status.check ? " — كش!" : ""}`,
      mentions: next === "bot" ? [] : [next],
    });
  }

  if (s?.status === "waiting") {
    if (s.white === m.sender) return m.reply("❌ لا يمكنك اللعب ضد نفسك! انتظر خصماً يكتب *.شطرنج*.");
    s.black = m.sender; s.status = "playing"; save(m.chat, s);
    const st = stateOf(s);
    return conn.sendMessage(m.chat, {
      text: `♟️ *بدأت المباراة!*\n♔ @${s.white.split("@")[0]} ضد ♚ @${s.black.split("@")[0]}\n${renderChessBoard(st)}\n🎯 يبدأ الأبيض: *.شطرنج e2 e4*`,
      mentions: [s.white, s.black],
    });
  }
  if (s?.status === "playing") return m.reply("♟️ مباراة جارية! النقلة: *.شطرنج e2 e4* · الرقعة: *.شطرنج رقعة* · إنهاء: *.شطرنج حذف*");

  // .شطرنج بلا وسائط: شطرنج HTML داخل واتساب مثل .شطرنج_موساشي (ضد الكمبيوتر)
  if (!args.length) {
    const mode = await sendHtmlGame(m, conn, HTML_GAME_BY_COMMAND.get("شطرنج_موساشي"));
    if (mode === "rich") return;
  }
  const st = newChessGame();
  save(m.chat, { white: m.sender, black: null, fen: chessFen(st), sans: [], keys: [...st.keys], status: "waiting", drawOffer: null });
  let roomCode = "";
  try {
    const made = createGameRoom("chess", { jid: m.sender, name: m.pushName, aliases: collectMessageSenderAliases(m) });
    if (made.ok) roomCode = made.code || made.room?.code || "";
  } catch {}
  // شطرنج واحد موحّد: رابط واحد يفتح اختيار الوضع (غرفة/محرك/لغز) — لا بدء تلقائي
  const baseLink = chessLink(m.chat, m.sender, m.pushName, collectMessageSenderAliases(m));
  const joinLink = baseLink
    ? `${baseLink}&mode=room${roomCode ? `&room=${encodeURIComponent(roomCode)}` : ""}`
    : null;
  return sendInteractiveCard(conn, m.chat, {
    title: "♟️ شطرنج موساشي",
    body: `♔ الأبيض: @${m.sender.split("@")[0]}${roomCode ? `\n🔑 كود الغرفة: *${roomCode}*` : ""}\n👇 افتح الشطرنج واختر وضعك، أو انتظر خصماً يكتب *.شطرنج* · ضد المحرك: *.شطرنج بوت 5*`,
    fallbackBody: `♟️ طاولة شطرنج جاهزة!\n♔ @${m.sender.split("@")[0]}${roomCode ? `\n🔑 كود الغرفة: *${roomCode}*` : ""}\n📥 *.شطرنج* للانضمام · *.شطرنج بوت 5* ضد المحرك${joinLink ? `\n♟ *الشطرنج الموحّد:* افتحه من زر CTA الأخضر — إن لم يظهر الزر حدّث واتساب وأعد إرسال *.شطرنج*.` : ""}`,
    buttons: [
      ...(joinLink ? [openWebviewButton("♟️ افتح الشطرنج", joinLink)] : []),
    ],
    mentions: [m.sender],
  });
};

handler.usage = ["شطرنج"];
handler.category = "games";
handler.command = ["شطرنج"];
handler.desc = "شطرنج واحد موحّد بقوانين كاملة: غرفة صديق أو محرك 1-10 أو ألغاز، تعادل/استسلام/PGN/FEN";
export default handler;
