import { grantReward, formatRewardBadges } from "../../core/samurai.js";
import { recordGameResult } from "../../core/gamestats.js";
import { recordQuestProgress } from "../../core/quests.js";
import { webPlayLine, wasWebGameActiveRecently, gameLink } from "../../lib/gamesWeb.js";
import { sendInteractiveCard, openWebviewButton } from "../../lib/interactive.js";

export const LADDERS = { 4: 14, 9: 31, 20: 38, 28: 84, 40: 59, 51: 67, 63: 81, 71: 91 };
export const SNAKES = { 17: 7, 54: 34, 62: 19, 64: 60, 87: 24, 93: 73, 95: 75, 99: 78 };
export const SNAKES_WAITING_TIMEOUT_MS = 2 * 60 * 1000; // دقيقتان

export function moveOnBoard(currentPos, dice) {
  let next = currentPos + dice;
  let event = null;
  if (next > 100) {
    return { position: currentPos, event: "تجاوز الـ 100! يبقى في مكانه." };
  }
  if (LADDERS[next]) {
    const dest = LADDERS[next];
    event = `🪜 صعد سُلّماً من ${next} إلى ${dest}!`;
    next = dest;
  } else if (SNAKES[next]) {
    const dest = SNAKES[next];
    event = `🐍 لدغه ثعبان عند ${next} ونزل إلى ${dest}!`;
    next = dest;
  }
  return { position: next, event };
}

const handler = async (m, { conn, text = "" }) => {
  global.snakesGames ??= {};
  const game = global.snakesGames[m.chat];
  const [sub] = text.trim().toLowerCase().split(/\s+/);

  if (sub === "حذف" || sub === "delete" || sub === "الغاء") {
    if (!game) return m.reply([
      `╭─┈─┈─⟞ ❌ خطأ ⟝─┈─┈─╮`,
      `┃ لا توجد لعبة سلم وثعبان نشطة.`,
      `╰─┈─┈─⟞ ⚔️ ⟝─┈─┈─╯`,
    ].join("\n"));
    clearTimeout(game.waitingTimer);
    delete global.snakesGames[m.chat];
    return m.reply("🗑️ تم إنهاء لعبة السلم والثعبان.");
  }

  if (sub === "رمي" || sub === "نرد" || sub === "roll") {
    if (!game || game.status !== "playing") {
      return m.reply([
      `╭─┈─┈─⟞ ❌ خطأ ⟝─┈─┈─╮`,
      `┃ لا توجد لعبة جارية. اكتب *.سلم* لإنشاء غرفة ثم *.سلم ابدا* لبدء اللعب.`,
      `╰─┈─┈─⟞ ⚔️ ⟝─┈─┈─╯`,
    ].join("\n"));
    }
    const currentJid = game.players[game.turnIndex];
    if (m.sender !== currentJid) {
      return m.reply(`⏳ ليس دورك الآن! الدور عند @${currentJid.split("@")[0]}`, null, {
        mentions: [currentJid],
      });
    }

    const dice = Math.floor(Math.random() * 6) + 1;
    const oldPos = game.positions[currentJid] || 0;
    const { position: newPos, event } = moveOnBoard(oldPos, dice);
    game.positions[currentJid] = newPos;

    if (newPos === 100) {
      const grant = grantReward(currentJid, { xp: 700, cookies: 15, isGameWin: true, source: "game:snakes" });
      recordQuestProgress(currentJid, "game", 1);
      recordGameResult(m.chat, currentJid, "snakes");
      clearTimeout(game.waitingTimer);
      delete global.snakesGames[m.chat];
      return conn.sendMessage(m.chat, {
        text: [
          `🎲 رمى @${currentJid.split("@")[0]} النرد وحصل على: *${dice}*`,
          event ? `${event}` : "",
          `🏁 وصل إلى المربع *100* وفاز باللعبة! 🎉`,
          `🏆 الجائزة: +${grant.xpAdded} XP | 🍪 +${grant.cookiesAdded} كوكيز${formatRewardBadges(grant)}`,
        ]
          .filter(Boolean)
          .join("\n"),
        mentions: [currentJid],
      });
    }

    game.turnIndex = (game.turnIndex + 1) % game.players.length;
    const nextPlayer = game.players[game.turnIndex];

    const statusLines = game.players.map((p, idx) => {
      const icons = ["🔴", "🔵", "🟢", "🟡"];
      return `${icons[idx] || "🔸"} @${p.split("@")[0]}: المربع *${game.positions[p]}*`;
    });

    return conn.sendMessage(m.chat, {
      text: [
        `🎲 رمى @${currentJid.split("@")[0]} النرد وحصل على: *${dice}*`,
        `📍 تحرك من ${oldPos} إلى *${newPos}*`,
        event ? `${event}` : "",
        ``,
        `📊 *مواقع اللاعبين:*`,
        ...statusLines,
        ``,
        `🎯 الدور القادم: @${nextPlayer.split("@")[0]} (اكتب *.سلم رمي*)`,
      ]
        .filter(Boolean)
        .join("\n"),
      mentions: [...game.players],
    });
  }

  if (sub === "ابدا" || sub === "start") {
    if (!game) return m.reply([
      `╭─┈─┈─⟞ ❌ خطأ ⟝─┈─┈─╮`,
      `┃ أنشئ اللعبة أولاً بكتابة *.سلم*`,
      `╰─┈─┈─⟞ ⚔️ ⟝─┈─┈─╯`,
    ].join("\n"));
    if (game.players.length < 2) return m.reply("⚠️ يجب انضمام لاعبين على الأقل! اكتب *.سلم* للانضمام.");
    clearTimeout(game.waitingTimer);
    game.waitingTimer = null;
    game.status = "playing";
    const first = game.players[0];
    return conn.sendMessage(m.chat, {
      text: `🐍🪜 *بدأت لعبة السلم والثعبان!*\n\n👥 اللاعبون (${game.players.length}):\n${game.players.map((p) => `- @${p.split("@")[0]}`).join("\n")}\n\n🎲 دور @${first.split("@")[0]} — اكتب *.سلم رمي* لرمي النرد!`,
      mentions: game.players,
    });
  }

  // Create or join waiting room
  if (!game) {
    const chatId = m.chat;
    // فحص دوري كل دقيقتين — نشاط الويب (نفس الغرفة/الجلسة) يمنع الإلغاء ويُبقي الغرفة
    const waitingTimer = setInterval(async () => {
      if (global.snakesGames?.[chatId]?.status !== "waiting") {
        clearInterval(waitingTimer);
        return;
      }
      if (wasWebGameActiveRecently("snake", chatId)) return;
      clearInterval(waitingTimer);
      delete global.snakesGames[chatId];
      try {
        await conn.sendMessage(chatId, {
          text: "⏰ تم إلغاء غرفة السلم والثعبان تلقائياً لعدم بدء اللعبة خلال دقيقتين.",
        });
      } catch {}
    }, SNAKES_WAITING_TIMEOUT_MS);

    global.snakesGames[chatId] = {
      players: [m.sender],
      positions: { [m.sender]: 0 },
      turnIndex: 0,
      status: "waiting",
      waitingTimer,
    };
      // البطاقة التفاعلية: الرابط عبر زر «افتح داخل واتساب» — لا رابط خام (نفس آلية xo).
  const snakeWebLink = gameLink("snake", chatId, m.sender, m.pushName);
  return sendInteractiveCard(conn, chatId, {
    title: "🐍🪜 السلم والثعبان",
    body: `👤 المنشئ: @${m.sender.split("@")[0]}\n📥 اكتب *.سلّم* أو *.سلّم انضمام* للانضمام (حتى 4 لاعبين)\n▶️ اكتب *.سلّم ابدأ* لبدء المباراة (تُلغى تلقائياً بعد دقيقتين)!`,
    fallbackBody: `🐍🪜 تم فتح غرفة لعبة السلم والثعبان!\n\n👤 المنشئ: @${m.sender.split("@")[0]}\n📥 اكتب *.سلّم* أو *.سلّم انضمام* للانضمام (حتى 4 لاعبين)\n▶️ اكتب *.سلّم ابدأ* لبدء المباراة (تُلغى تلقائياً بعد دقيقتين)!${webPlayLine("snake", chatId, m.sender, m.pushName)}`,
    buttons: snakeWebLink ? [openWebviewButton("🎮 افتح السلم والثعبان على الويب", snakeWebLink)] : [],
    mentions: [m.sender],
  });
  }

  if (game.status === "waiting") {
    if (game.players.includes(m.sender)) {
      return m.reply([
      `╭─┈─┈─⟞ ❌ خطأ ⟝─┈─┈─╮`,
      `┃ أنت منضم بالفعل ولا يمكنك الانضمام لنفسك! انتظر بقية اللاعبين أو اكتب *.سلم ابدا*`,
      `╰─┈─┈─⟞ ⚔️ ⟝─┈─┈─╯`,
    ].join("\n"));
    }
    if (game.players.length >= 4) {
      return m.reply("⚠️ اكتمل العدد (4 لاعبين)! اكتب *.سلم ابدا*");
    }
    game.players.push(m.sender);
    game.positions[m.sender] = 0;
    return conn.sendMessage(m.chat, {
      text: `✅ انضم @${m.sender.split("@")[0]} إلى لعبة السلم والثعبان! (${game.players.length}/4)\n▶️ اكتب *.سلم ابدا* للبدء.`,
      mentions: game.players,
    });
  }

  return m.reply("🎲 اللعبة جارية! اكتب *.سلم رمي* إذا كان دورك، أو *.سلم حذف* لإنهائها.");
};

handler.usage = ["سلم", "سلم_وثعبان"];
handler.category = "games";
handler.command = ["سلم", "سلم_وثعبان"];


handler.desc = "لعبة السلم والثعبان";
export default handler;
