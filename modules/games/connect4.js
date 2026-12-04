import { IDENTITY } from "../../core/theme.js";
import { grantReward, formatRewardBadges } from "../../core/samurai.js";
import { recordGameResult } from "../../core/gamestats.js";
import { recordQuestProgress } from "../../core/quests.js";
import { wasWebGameActiveRecently, webPlayLine, gameLink } from "../../lib/gamesWeb.js";
import { createGameRoom } from "../../core/gameRooms.js";
import { sendInteractiveCard, openWebviewButton } from "../../lib/interactive.js";

const ROWS = 6;
const COLS = 7;
export const C4_WAITING_TIMEOUT_MS = 2 * 60 * 1000; // دقيقتان

function createBoard() {
  return Array.from({ length: ROWS }, () => Array(COLS).fill(null));
}

export function renderConnect4Board(board) {
  const colHeader = "1️⃣ 2️⃣ 3️⃣ 4️⃣ 5️⃣ 6️⃣ 7️⃣";
  const rowsStr = board
    .map((row) => row.map((cell) => (cell === "R" ? "🔴" : cell === "Y" ? "🟡" : "⚪")).join(" "))
    .join("\n");
  return `${colHeader}\n${rowsStr}`;
}

export function dropDisc(board, col, symbol) {
  if (col < 0 || col >= COLS) return -1;
  for (let r = ROWS - 1; r >= 0; r--) {
    if (!board[r][col]) {
      board[r][col] = symbol;
      return r;
    }
  }
  return -1;
}

export function checkConnect4Winner(board) {
  for (let r = 0; r < ROWS; r++) {
    for (let c = 0; c <= COLS - 4; c++) {
      const v = board[r][c];
      if (v && v === board[r][c + 1] && v === board[r][c + 2] && v === board[r][c + 3]) return v;
    }
  }
  for (let c = 0; c < COLS; c++) {
    for (let r = 0; r <= ROWS - 4; r++) {
      const v = board[r][c];
      if (v && v === board[r + 1][c] && v === board[r + 2][c] && v === board[r + 3][c]) return v;
    }
  }
  for (let r = 0; r <= ROWS - 4; r++) {
    for (let c = 0; c <= COLS - 4; c++) {
      const v = board[r][c];
      if (v && v === board[r + 1][c + 1] && v === board[r + 2][c + 2] && v === board[r + 3][c + 3]) return v;
    }
  }
  for (let r = 3; r < ROWS; r++) {
    for (let c = 0; c <= COLS - 4; c++) {
      const v = board[r][c];
      if (v && v === board[r - 1][c + 1] && v === board[r - 2][c + 2] && v === board[r - 3][c + 3]) return v;
    }
  }
  return null;
}

const handler = async (m, { conn, text = "" }) => {
  global.c4Games ??= {};
  const game = global.c4Games[m.chat];
  const [sub] = text.trim().toLowerCase().split(/\s+/);

  if (sub === "حذف" || sub === "delete" || sub === "الغاء") {
    if (!game) return m.reply([
      `╭─┈─┈─⟞ ❌ خطأ ⟝─┈─┈─╮`,
      `┃ لا توجد لعبة Connect 4 نشطة حالياً.`,
      `╰─┈─┈─⟞ ⚔️ ⟝─┈─┈─╯`,
    ].join("\n"));
    if (game.player1 !== m.sender && game.player2 !== m.sender && !m.isAdmin && !m.isOwner) {
      return m.reply([
      `╭─┈─┈─⟞ ❌ خطأ ⟝─┈─┈─╮`,
      `┃ فقط اللاعبون أو المشرفون يمكنهم إنهاء اللعبة.`,
      `╰─┈─┈─⟞ ⚔️ ⟝─┈─┈─╯`,
    ].join("\n"));
    }
    clearTimeout(game.waitingTimer);
    delete global.c4Games[m.chat];
    return m.reply("🗑️ تم إنهاء لعبة Connect 4.");
  }

  if (game && game.status === "waiting") {
    if (game.player1 === m.sender) {
      return m.reply([
      `╭─┈─┈─⟞ ❌ خطأ ⟝─┈─┈─╮`,
      `┃ لا يمكنك اللعب ضد نفسك! انتظر لاعباً آخر ليكتب *.كونكت* أو *.كونكت انضمام* للانضمام.`,
      `╰─┈─┈─⟞ ⚔️ ⟝─┈─┈─╯`,
    ].join("\n"));
    }
    clearTimeout(game.waitingTimer);
    game.waitingTimer = null;
    game.player2 = m.sender;
    game.status = "playing";
    return conn.sendMessage(m.chat, {
      text: [
        `🎮 *بدأت لعبة Connect 4 (الأربع كرات)!*`,
        ``,
        renderConnect4Board(game.board),
        ``,
        `🔴 @${game.player1.split("@")[0]} ضد 🟡 @${game.player2.split("@")[0]}`,
        `🎯 دور @${game.player1.split("@")[0]} (🔴) — أرسل رقم العمود من *1 إلى 7*`,
        `> *${IDENTITY.signature}*`,
      ].join("\n"),
      mentions: [game.player1, game.player2],
    });
  }

  if (game && game.status === "playing") {
    return m.reply([
      `╭─┈─┈─⟞ ❌ خطأ ⟝─┈─┈─╮`,
      `┃ توجد مباراة Connect 4 جارية بالفعل! اكتب *.كونكت حذف* لإلغائها.`,
      `╰─┈─┈─⟞ ⚔️ ⟝─┈─┈─╯`,
    ].join("\n"));
  }

  const chatId = m.chat;
  // فحص دوري كل دقيقتين — نشاط الويب (نفس الغرفة/الجلسة) يمنع الإلغاء ويُبقي الغرفة
  const waitingTimer = setInterval(async () => {
    if (global.c4Games?.[chatId]?.status !== "waiting") {
      clearInterval(waitingTimer);
      return;
    }
    if (wasWebGameActiveRecently("connect4", chatId)) return;
    clearInterval(waitingTimer);
    // 🤫 إزالة صامتة — لا رسائل إلغاء في الجروب (غرف أونلاين برمز بدل الإلغاء)
    delete global.c4Games[chatId];
  }, C4_WAITING_TIMEOUT_MS);

  global.c4Games[chatId] = {
    player1: m.sender,
    player2: null,
    board: createBoard(),
    turn: "R",
    status: "waiting",
    waitingTimer,
  };

  // 🏠 غرفة أونلاين برمز: تُنشأ تلقائياً مع كل أمر .كونكت — الصديق يفتح اللعبة ويدخل الكود
  let c4RoomCode = "";
  let c4RoomParam = "";
  try {
    const made = createGameRoom("connect4", { jid: m.sender, name: m.pushName });
    if (made.ok) {
      c4RoomCode = made.code || made.room?.code || "";
      c4RoomParam = `&room=${encodeURIComponent(made.roomId)}`;
      global.c4OnlineRooms ??= {};
      global.c4OnlineRooms[chatId] = made.roomId;
    }
  } catch {}
  const c4WebLink = gameLink("connect4", chatId, m.sender, m.pushName);
  const c4JoinLink = c4WebLink && c4RoomParam ? `${c4WebLink}${c4RoomParam}` : c4WebLink;
  const c4CodeLine = c4RoomCode ? `\n🔑 كود الغرفة: *${c4RoomCode}*` : "";
  const c4Hint = c4RoomCode
    ? `\n👇 اضغط الزر وادخل الكود داخل اللعبة للانضمام أونلاين.`
    : `\n👇 اضغط الزر للعب أونلاين.`;
  return sendInteractiveCard(conn, chatId, {
    title: "🔴🟡 لعبة Connect 4",
    body: `👾 @${m.sender.split("@")[0]} فتح غرفة Connect 4 أونلاين.${c4CodeLine}${c4Hint}`,
    fallbackBody: `🎮 تم إنشاء غرفة لعبة Connect 4!\n\n👤 المنشئ: @${m.sender.split("@")[0]}.${c4CodeLine}\n📥 أو اكتب *.كونكت* للانضمام كمنافس.${webPlayLine("connect4", chatId, m.sender, m.pushName)}`,
    buttons: c4JoinLink ? [openWebviewButton("🔴 افتح Connect 4 على الويب", c4JoinLink)] : [],
    mentions: [m.sender],
  });
};

handler.before = async (m, { conn }) => {
  const game = global.c4Games?.[m.chat];
  if (!game || game.status !== "playing" || !m.text) return false;

  const currentPlayer = game.turn === "R" ? game.player1 : game.player2;
  if (m.sender !== currentPlayer) return false;

  const trimmed = m.text.trim();
  if (!/^[1-7]$/.test(trimmed)) return false;

  const col = parseInt(trimmed, 10) - 1;
  const row = dropDisc(game.board, col, game.turn);
  if (row === -1) {
    await m.reply([
      `╭─┈─┈─⟞ ❌ خطأ ⟝─┈─┈─╮`,
      `┃ هذا العمود ممتلئ! اختر عموداً آخر من 1 إلى 7.`,
      `╰─┈─┈─⟞ ⚔️ ⟝─┈─┈─╯`,
    ].join("\n"));
    return true;
  }

  const winner = checkConnect4Winner(game.board);
  const isFull = game.board[0].every((cell) => cell !== null);

  if (winner || isFull) {
    let msg;
    const mentions = [game.player1, game.player2];
    if (winner) {
      const winJid = winner === "R" ? game.player1 : game.player2;
      const grant = grantReward(winJid, { xp: 600, cookies: 12, isGameWin: true, source: "game:connect4" });
      recordQuestProgress(winJid, "game", 1);
      recordGameResult(m.chat, winJid, "connect4");
      msg = [
        renderConnect4Board(game.board),
        ``,
        `🎉 *فاز المحارب @${winJid.split("@")[0]} في Connect 4!*`,
        `🏆 الجائزة: +${grant.xpAdded} XP | 🍪 +${grant.cookiesAdded} كوكيز${formatRewardBadges(grant)}`,
      ].join("\n");
    } else {
      msg = `${renderConnect4Board(game.board)}\n\n🤝 *انتهت المباراة بالتعادل!*`;
    }
    clearTimeout(game.waitingTimer);
    delete global.c4Games[m.chat];
    await conn.sendMessage(m.chat, { text: msg, mentions });
    return true;
  }

  game.turn = game.turn === "R" ? "Y" : "R";
  const nextPlayer = game.turn === "R" ? game.player1 : game.player2;
  const badge = game.turn === "R" ? "🔴" : "🟡";

  await conn.sendMessage(m.chat, {
    text: `${renderConnect4Board(game.board)}\n\n🎯 دور @${nextPlayer.split("@")[0]} (${badge}) — اختر عموداً (1-7)`,
    mentions: [nextPlayer],
  });
  return true;
};

handler.usage = ["كونكت", "اربع_كرات"];
handler.category = "games";
handler.command = ["كونكت", "اربع_كرات"];


handler.desc = "لعبة الكرات الأربع";
export default handler;
