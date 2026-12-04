import { grantReward, formatRewardBadges } from "../../core/samurai.js";
import { recordGameResult } from "../../core/gamestats.js";
import { recordQuestProgress } from "../../core/quests.js";
import { webPlayLine, wasWebGameActiveRecently, gameLink } from "../../lib/gamesWeb.js";
import { createGameRoom } from "../../core/gameRooms.js";
import { sendInteractiveCard, openWebviewButton } from "../../lib/interactive.js";

export const XO_WAITING_TIMEOUT_MS = 2 * 60 * 1000; // دقيقتان

async function handler(m, { command, text = "", conn, bot }) {
  // If user typed `.اكس https://x.com/...`, forward to X/Twitter downloader
  if (command === "اكس" && /(twitter\.com|x\.com)\//i.test(text)) {
    const xMod = await import("../downloads/x_and_edits.js");
    return xMod.default(m, { conn, bot, text, command: "اكس_تحميل" });
  }

  global.xoGames ??= {};
  const game = global.xoGames[m.chat];
  const [cmd] = text.trim().toLowerCase().split(/\s+/);
  const isDelete = cmd === "delete" || cmd === "حذف" || cmd === "الغاء";
  const isJoin = cmd === "join" || cmd === "انضمام";

  if (isDelete) {
    if (!game) return m.reply([
      `╭─┈─┈─⟞ ❌ خطأ ⟝─┈─┈─╮`,
      `┃ لا توجد لعبة XO نشطة للحذف!`,
      `╰─┈─┈─⟞ ⚔️ ⟝─┈─┈─╯`,
    ].join("\n"));
    if (game.player1 !== m.sender && game.player2 !== m.sender && !m.isAdmin && !m.isOwner) {
      return m.reply([
      `╭─┈─┈─⟞ ❌ خطأ ⟝─┈─┈─╮`,
      `┃ فقط اللاعبون أو المشرفون يمكنهم حذف اللعبة!`,
      `╰─┈─┈─⟞ ⚔️ ⟝─┈─┈─╯`,
    ].join("\n"));
    }
    clearTimeout(game.waitingTimer);
    delete global.xoGames[m.chat];
    return m.reply("🗑️ تم حذف لعبة XO!");
  }

  // If a game is currently waiting for an opponent, typing `.اكس` / `.xo` OR `.اكس انضمام` joins directly
  if (game && game.status === "waiting") {
    if (game.player1 === m.sender) {
      return m.reply([
      `╭─┈─┈─⟞ ❌ خطأ ⟝─┈─┈─╮`,
      `┃ لا يمكنك اللعب ضد نفسك! انتظر لاعباً آخر ليكتب *.اكس* أو *.اكس انضمام*`,
      `╰─┈─┈─⟞ ⚔️ ⟝─┈─┈─╯`,
    ].join("\n"));
    }

    clearTimeout(game.waitingTimer);
    game.waitingTimer = null;
    game.player2 = m.sender;
    game.status = "playing";

    return conn.sendMessage(m.chat, {
      text: `🎮 بدأت لعبة XO!\n\n${drawBoard(game.board)}\n\n@${game.player1.split("@")[0]} (❌) ضد @${game.player2.split("@")[0]} (⭕)\n\n🎯 @${game.player1.split("@")[0]} يبدأ! اختر رقماً من 1 إلى 9`,
      mentions: [game.player1, game.player2],
    });
  }

  if (game && game.status === "playing") {
    return m.reply([
      `╭─┈─┈─⟞ ❌ خطأ ⟝─┈─┈─╮`,
      `┃ توجد لعبة XO جارية بالفعل في هذه الدردشة! اكتب *.اكس حذف* لإلغائها.`,
      `╰─┈─┈─⟞ ⚔️ ⟝─┈─┈─╯`,
    ].join("\n"));
  }

  // Create a new waiting room
  const chatId = m.chat;
  const creator = m.sender;
  // فحص دوري كل دقيقتين: يتحقق من نشاط الويب (نفس الغرفة/الجلسة) قبل أي إلغاء —
  // ما دامت جلسة الويب حيّة تبقى الغرفة متاحة، وعند انطفائها يُلغى
  const waitingTimer = setInterval(async () => {
    if (global.xoGames?.[chatId]?.status !== "waiting") {
      clearInterval(waitingTimer);
      return;
    }
    if (wasWebGameActiveRecently("xo", chatId)) return;
    clearInterval(waitingTimer);
    // 🤫 إزالة صامتة — لا رسائل إلغاء في الجروب (طلب المالك: غرف أونلاين برمز بدل الإلغاء)
    delete global.xoGames[chatId];
  }, XO_WAITING_TIMEOUT_MS);

  global.xoGames[chatId] = {
    player1: creator,
    player2: null,
    board: Array(9).fill(null),
    turn: "X",
    status: "waiting",
    waitingTimer,
  };

    // البطاقة التفاعلية: الرابط عبر زر «افتح داخل واتساب» (open_webview) — لا رابط خام يفتح كروم الخارجي.
  // fallbackBody يحمل النص القديم كاملاً (مع الرابط نصاً) للأجهزة التي لا تدعم الأزرار التفاعلية.
  // 🏠 غرفة أونلاين برمز: تُنشأ تلقائياً مع كل أمر .اكس — الصديق يفتح اللعبة ويدخل الكود
  let xoRoomCode = "";
  let xoRoomParam = "";
  try {
    const made = createGameRoom("xo", { jid: creator, name: m.pushName });
    if (made.ok) {
      xoRoomCode = made.code || made.room?.code || "";
      xoRoomParam = `&room=${encodeURIComponent(made.roomId)}`;
      global.xoOnlineRooms ??= {};
      global.xoOnlineRooms[chatId] = made.roomId;
    }
  } catch {}
  const xoWebLink = gameLink("xo", chatId, creator, m.pushName);
  const xoJoinLink = xoWebLink && xoRoomParam ? `${xoWebLink}${xoRoomParam}` : xoWebLink;
  const xoCodeLine = xoRoomCode ? `\n🔑 كود الغرفة: *${xoRoomCode}*` : "";
  const xoHint = xoRoomCode
    ? `\n👇 اضغط الزر وادخل الكود داخل اللعبة للانضمام أونلاين.`
    : `\n👇 اضغط الزر للعب أونلاين.`;
  return sendInteractiveCard(conn, chatId, {
    title: "🎮 لعبة XO",
    body: `👾 @${creator.split("@")[0]} فتح غرفة XO أونلاين.${xoCodeLine}${xoHint}`,
    fallbackBody: `🎮 تم إنشاء لعبة XO!\n\n👾 @${creator.split("@")[0]} ينتظر خصما.${xoCodeLine}\n📥 أو اكتب *.اكس* للانضمام.${webPlayLine("xo", chatId, creator, m.pushName)}`,
    buttons: xoJoinLink ? [openWebviewButton("🎮 افتح XO على الويب", xoJoinLink)] : [],
    mentions: [creator],
  });
}

handler.before = async (m, { conn }) => {
  if (!m.text || !global.xoGames?.[m.chat]) return false;
  const game = global.xoGames[m.chat];
  if (game.status !== "playing") return false;

  const currentPlayer = game.turn === "X" ? game.player1 : game.player2;
  if (m.sender !== currentPlayer) return false;

  const move = parseInt(m.text.trim(), 10) - 1;
  if (move < 0 || move > 8 || isNaN(move)) return false;
  if (game.board[move] !== null) {
    await m.reply([
      `╭─┈─┈─⟞ ❌ خطأ ⟝─┈─┈─╮`,
      `┃ هذا المربع مشغول بالفعل!`,
      `╰─┈─┈─⟞ ⚔️ ⟝─┈─┈─╯`,
    ].join("\n"));
    return true;
  }

  game.board[move] = game.turn;
  const winner = checkWinner(game.board);

  if (winner || game.board.every((cell) => cell)) {
    let text;
    let winnerJid;

    if (winner) {
      winnerJid = winner === "X" ? game.player1 : game.player2;
      const grant = grantReward(winnerJid, { xp: 500, cookies: 10, isGameWin: true, source: "game:xo" });
      recordQuestProgress(winnerJid, "game", 1);
      recordGameResult(m.chat, winnerJid, "xo");
      text = `${drawBoard(game.board)}\n\n🎉 @${winnerJid.split("@")[0]} فاز!\n\n🏆 +${grant.xpAdded} XP | 🍪 +${grant.cookiesAdded} كوكيز${formatRewardBadges(grant)}`;
    } else {
      text = `${drawBoard(game.board)}\n\n🤝 تعادل!`;
    }

    clearTimeout(game.waitingTimer);
    delete global.xoGames[m.chat];
    await conn.sendMessage(m.chat, { text, mentions: winnerJid ? [winnerJid] : undefined });
    return true;
  }

  game.turn = game.turn === "X" ? "O" : "X";
  const nextPlayer = game.turn === "X" ? game.player1 : game.player2;
  await conn.sendMessage(m.chat, {
    text: `${drawBoard(game.board)}\n\n@${nextPlayer.split("@")[0]} دورك! (${game.turn})`,
    mentions: [nextPlayer],
  });
  return true;
};

handler.usage = ["اكس"];
handler.category = "games";
handler.command = ["اكس"];
handler.aliases = ["xo"];
handler.usePrefix = true;
export default handler;

export const drawBoard = (b) =>
  [0, 3, 6]
    .map((i) =>
      b
        .slice(i, i + 3)
        .map((c, idx) => (c ? (c === "X" ? "❌" : "⭕") : `${i + idx + 1}️⃣`))
        .join(" | ")
    )
    .join("\n");

export const checkWinner = (b) => {
  const lines = [
    [0, 1, 2],
    [3, 4, 5],
    [6, 7, 8],
    [0, 3, 6],
    [1, 4, 7],
    [2, 5, 8],
    [0, 4, 8],
    [2, 4, 6],
  ];
  for (const [a, c, d] of lines) if (b[a] && b[a] === b[c] && b[a] === b[d]) return b[a];
  return null;
};
