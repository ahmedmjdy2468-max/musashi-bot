import { IDENTITY } from "../../core/theme.js";
import { grantReward, formatRewardBadges } from "../../core/samurai.js";
import { recordGameResult } from "../../core/gamestats.js";
import { recordQuestProgress } from "../../core/quests.js";
import { webPlayLine, chessStandaloneLine, chessStandaloneLink, gameLink, wasWebGameActiveRecently } from "../../lib/gamesWeb.js";
import { createGameRoom } from "../../core/gameRooms.js";
import { collectMessageSenderAliases } from "../../core/identity.js";
import { sendInteractiveCard, openWebviewButton } from "../../lib/interactive.js";

export const CHESS_WAITING_TIMEOUT_MS = 2 * 60 * 1000; // دقيقتان

const INITIAL_GRID = () => [
  ["a", "b", "c", "d", "e", "f", "g", "h"],
  ["♜", "♞", "♝", "♛", "♚", "♝", "♞", "♜"],
  ["♟", "♟", "♟", "♟", "♟", "♟", "♟", "♟"],
  ["·", "·", "·", "·", "·", "·", "·", "·"],
  ["·", "·", "·", "·", "·", "·", "·", "·"],
  ["·", "·", "·", "·", "·", "·", "·", "·"],
  ["·", "·", "·", "·", "·", "·", "·", "·"],
  ["♙", "♘", "♗", "♕", "♔", "♗", "♘", "♖"].map(() => "♙"),
  ["♖", "♘", "♗", "♕", "♔", "♗", "♘", "♖"],
];

const WHITE_PIECES = new Set(["♙", "♖", "♘", "♗", "♕", "♔"]);
const BLACK_PIECES = new Set(["♟", "♜", "♞", "♝", "♛", "♚"]);

export function createChessBoard() {
  const g = INITIAL_GRID();
  return g.slice(1);
}

export function renderChessBoard(board) {
  const header = "   a  b  c  d  e  f  g  h";
  const lines = board.map((row, idx) => {
    const rank = 8 - idx;
    return `${rank}  ${row.join("  ")}  ${rank}`;
  });
  return `\`\`\`\n${header}\n${lines.join("\n")}\n${header}\n\`\`\``;
}

export function parseSquare(coord) {
  if (!/^[a-h][1-8]$/i.test(coord)) return null;
  const col = coord.toLowerCase().charCodeAt(0) - 97;
  const row = 8 - parseInt(coord[1], 10);
  return { row, col };
}

const handler = async (m, { conn, text = "" }) => {
  global.chessGames ??= {};
  const game = global.chessGames[m.chat];
  const args = text.trim().split(/\s+/).filter(Boolean);
  const sub = args[0]?.toLowerCase();

  if (sub === "حذف" || sub === "استسلام" || sub === "delete" || sub === "الغاء") {
    if (!game) return m.reply([
      `╭─┈─┈─⟞ ❌ خطأ ⟝─┈─┈─╮`,
      `┃ لا توجد مباراة شطرنج نشطة.`,
      `╰─┈─┈─⟞ ⚔️ ⟝─┈─┈─╯`,
    ].join("\n"));
    if (game.white !== m.sender && game.black !== m.sender && !m.isAdmin && !m.isOwner) {
      return m.reply([
      `╭─┈─┈─⟞ ❌ خطأ ⟝─┈─┈─╮`,
      `┃ فقط اللاعبون أو المشرفون يمكنهم إنهاء المباراة.`,
      `╰─┈─┈─⟞ ⚔️ ⟝─┈─┈─╯`,
    ].join("\n"));
    }
    clearTimeout(game.waitingTimer);
    delete global.chessGames[m.chat];
    return m.reply("🏳️ تم إنهاء مباراة الشطرنج.");
  }

  // Move syntax: .شطرنج e2 e4
  if (args.length === 2 && parseSquare(args[0]) && parseSquare(args[1])) {
    if (!game || game.status !== "playing") {
      return m.reply([
      `╭─┈─┈─⟞ ❌ خطأ ⟝─┈─┈─╮`,
      `┃ لا توجد مباراة شطرنج جارية حالياً. اكتب *.شطرنج* لبدء مباراة.`,
      `╰─┈─┈─⟞ ⚔️ ⟝─┈─┈─╯`,
    ].join("\n"));
    }
    const currentJid = game.turn === "W" ? game.white : game.black;
    if (m.sender !== currentJid) {
      return m.reply(`⏳ ليس دورك! الدور الآن لـ @${currentJid.split("@")[0]}`, null, {
        mentions: [currentJid],
      });
    }

    const from = parseSquare(args[0]);
    const to = parseSquare(args[1]);
    const piece = game.board[from.row][from.col];
    const target = game.board[to.row][to.col];

    if (piece === "·") {
      return m.reply([
      `╭─┈─┈─⟞ ❌ خطأ ⟝─┈─┈─╮`,
      `┃ المربع ${args[0]} فارغ!`,
      `╰─┈─┈─⟞ ⚔️ ⟝─┈─┈─╯`,
    ].join("\n"));
    }
    if (game.turn === "W" && !WHITE_PIECES.has(piece)) {
      return m.reply([
      `╭─┈─┈─⟞ ❌ خطأ ⟝─┈─┈─╮`,
      `┃ هذه القطعة ليست من قطعك البيضاء!`,
      `╰─┈─┈─⟞ ⚔️ ⟝─┈─┈─╯`,
    ].join("\n"));
    }
    if (game.turn === "B" && !BLACK_PIECES.has(piece)) {
      return m.reply([
      `╭─┈─┈─⟞ ❌ خطأ ⟝─┈─┈─╮`,
      `┃ هذه القطعة ليست من قطعك السوداء!`,
      `╰─┈─┈─⟞ ⚔️ ⟝─┈─┈─╯`,
    ].join("\n"));
    }
    if (game.turn === "W" && WHITE_PIECES.has(target)) {
      return m.reply([
      `╭─┈─┈─⟞ ❌ خطأ ⟝─┈─┈─╮`,
      `┃ لا يمكنك أكل قطعتك الخاصة!`,
      `╰─┈─┈─⟞ ⚔️ ⟝─┈─┈─╯`,
    ].join("\n"));
    }
    if (game.turn === "B" && BLACK_PIECES.has(target)) {
      return m.reply([
      `╭─┈─┈─⟞ ❌ خطأ ⟝─┈─┈─╮`,
      `┃ لا يمكنك أكل قطعتك الخاصة!`,
      `╰─┈─┈─⟞ ⚔️ ⟝─┈─┈─╯`,
    ].join("\n"));
    }

    game.board[to.row][to.col] = piece;
    game.board[from.row][from.col] = "·";

    if (piece === "♙" && to.row === 0) game.board[to.row][to.col] = "♕";
    if (piece === "♟" && to.row === 7) game.board[to.row][to.col] = "♛";

    if (target === "♚" || target === "♔") {
      const grant = grantReward(currentJid, { xp: 1000, cookies: 20, isGameWin: true, source: "game:chess" });
      recordQuestProgress(currentJid, "game", 1);
      recordGameResult(m.chat, currentJid, "chess");
      clearTimeout(game.waitingTimer);
      delete global.chessGames[m.chat];
      return conn.sendMessage(m.chat, {
        text: [
          renderChessBoard(game.board),
          `👑 *كش ملك! فاز @${currentJid.split("@")[0]} بالمباراة!*`,
          `🏆 الجائزة: +${grant.xpAdded} XP | 🍪 +${grant.cookiesAdded} كوكيز${formatRewardBadges(grant)}`,
        ].join("\n"),
        mentions: [currentJid],
      });
    }

    game.turn = game.turn === "W" ? "B" : "W";
    const nextJid = game.turn === "W" ? game.white : game.black;
    const sideLabel = game.turn === "W" ? "الأبيض ♔" : "الأسود ♚";

    return conn.sendMessage(m.chat, {
      text: [
        `♟️ تحركت القطعة (${piece}) من *${args[0]}* إلى *${args[1]}*`,
        renderChessBoard(game.board),
        `🎯 الدور الآن: @${nextJid.split("@")[0]} (${sideLabel})`,
        `💡 للتحريك اكتب مثلاً: *.شطرنج e7 e5*`,
      ].join("\n"),
      mentions: [nextJid],
    });
  }

  if (game && game.status === "waiting") {
    if (game.white === m.sender) {
      return m.reply([
      `╭─┈─┈─⟞ ❌ خطأ ⟝─┈─┈─╮`,
      `┃ لا يمكنك اللعب ضد نفسك! انتظر خصماً ليكتب *.شطرنج* أو *.شطرنج انضمام* للانضمام.`,
      `╰─┈─┈─⟞ ⚔️ ⟝─┈─┈─╯`,
    ].join("\n"));
    }
    clearTimeout(game.waitingTimer);
    game.waitingTimer = null;
    game.black = m.sender;
    game.status = "playing";
    return conn.sendMessage(m.chat, {
      text: [
        `♟️ *بدأت مباراة الشطرنج!*`,
        `♔ الأبيض: @${game.white.split("@")[0]}`,
        `♚ الأسود: @${game.black.split("@")[0]}`,
        renderChessBoard(game.board),
        `🎯 يبدأ @${game.white.split("@")[0]} — اكتب الحركة مثل: *.شطرنج e2 e4*`,
      ].join("\n"),
      mentions: [game.white, game.black],
    });
  }

  if (game && game.status === "playing") {
    return m.reply("♟️ توجد مباراة شطرنج جارية! للتحريك اكتب: *.شطرنج e2 e4* أو للإنهاء *.شطرنج حذف*");
  }

  const chatId = m.chat;
  // فحص دوري كل دقيقتين — نشاط الويب (نفس الغرفة/الجلسة) يمنع الإلغاء ويُبقي الطاولة
  const waitingTimer = setInterval(async () => {
    if (global.chessGames?.[chatId]?.status !== "waiting") {
      clearInterval(waitingTimer);
      return;
    }
    if (wasWebGameActiveRecently("chess", chatId)) return;
    clearInterval(waitingTimer);
    // 🤫 إزالة صامتة — لا رسائل إلغاء في الجروب (غرف أونلاين برمز بدل الإلغاء)
    delete global.chessGames[chatId];
  }, CHESS_WAITING_TIMEOUT_MS);

  global.chessGames[chatId] = {
    white: m.sender,
    black: null,
    board: createChessBoard(),
    turn: "W",
    status: "waiting",
    waitingTimer,
  };

    // البطاقة التفاعلية: زران «افتح داخل واتساب» — نسخة الويب الفورية + الواجهة المطورة — لا روابط خام.
  // 🏠 غرفة أونلاين برمز: تُنشأ تلقائياً مع كل أمر .شطرنج — الخصم يفتح اللعبة ويدخل الكود
  let chessRoomCode = "";
  let chessRoomParam = "";
  try {
    const made = createGameRoom("chess", { jid: m.sender, name: m.pushName, aliases: collectMessageSenderAliases(m) });
    if (made.ok) {
      chessRoomCode = made.code || made.room?.code || "";
      chessRoomParam = `&room=${encodeURIComponent(made.roomId)}`;
      global.chessOnlineRooms ??= {};
      global.chessOnlineRooms[chatId] = made.roomId;
    }
  } catch {}
  const chessWebLink = gameLink("chess", chatId, m.sender, m.pushName);
  const chessJoinLink = chessWebLink && chessRoomParam ? `${chessWebLink}${chessRoomParam}` : chessWebLink;
  const chessStdLink = chessStandaloneLink(chatId, m.sender, m.pushName, collectMessageSenderAliases(m));
  const chessCodeLine = chessRoomCode ? `\n🔑 كود الغرفة: *${chessRoomCode}*` : "";
  const chessHint = chessRoomCode
    ? `\n👇 اضغط الزر وادخل الكود داخل اللعبة للانضمام أونلاين بالقطع السوداء ♚.`
    : `\n👇 اضغط الزر للعب أونلاين.`;
  return sendInteractiveCard(conn, chatId, {
    title: "♟️ شطرنج الساموراي",
    body: `♔ الأبيض: @${m.sender.split("@")[0]}${chessCodeLine}${chessHint}`,
    fallbackBody: `♟️ تم إنشاء طاولة شطرنج الساموراي!\n\n♔ الأبيض: @${m.sender.split("@")[0]}.${chessCodeLine}\n📥 أو اكتب *.شطرنج* للانضمام بالقطع السوداء ♚.${webPlayLine("chess", chatId, m.sender, m.pushName)}${chessStandaloneLine(chatId, m.sender, m.pushName)}`,
    buttons: [
      ...(chessJoinLink ? [openWebviewButton("♟️ افتح الشطرنج على الويب", chessJoinLink)] : []),
      ...(chessStdLink ? [openWebviewButton("⚔️ الواجهة المطورة", chessStdLink)] : []),
    ],
    mentions: [m.sender],
  });
};

handler.usage = ["شطرنج"];
handler.category = "games";
handler.command = ["شطرنج"];


handler.desc = "بدء مباراة شطرنج بين لاعبين";
export default handler;
