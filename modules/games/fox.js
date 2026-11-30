import { grantReward, formatRewardBadges } from "../../core/samurai.js";
import { recordGameResult } from "../../core/gamestats.js";
import { recordQuestProgress } from "../../core/quests.js";
import { wasWebGameActiveRecently } from "../../lib/gamesWeb.js";

export const FOX_WAITING_TIMEOUT_MS = 2 * 60 * 1000; // دقيقتان

const FOX_QUESTIONS = [
  { majority: "ما هي فاكهتك الصيفية المفضلة؟", minority: "ما هي فاكهتك الشتوية المفضلة؟" },
  { majority: "ما هو أفضل أنمي قتالي شاهدته؟", minority: "ما هو أفضل فيلم كرتون شاهدته في طفولتك؟" },
  { majority: "صف القهوة في كلمة واحدة", minority: "صف الشاي في كلمة واحدة" },
  { majority: "لو سافرت اليابان ما أول مكان ستزوره؟", minority: "لو سافرت مصر ما أول مكان ستزوره؟" },
  { majority: "ما هي وجبة العشاء المثالية لديك؟", minority: "ما هي وجبة الإفطار المثالية لديك؟" },
];

const handler = async (m, { conn, text = "" }) => {
  global.foxGames ??= {};
  const game = global.foxGames[m.chat];
  const args = text.trim().split(/\s+/).filter(Boolean);
  const sub = args[0]?.toLowerCase();

  if (sub === "حذف" || sub === "delete" || sub === "الغاء") {
    if (!game) return m.reply([
      `╭─┈─┈─⟞ ❌ خطأ ⟝─┈─┈─╮`,
      `┃ لا توجد لعبة ثعلب نشطة.`,
      `╰─┈─┈─⟞ ⚔️ ⟝─┈─┈─╯`,
    ].join("\n"));
    clearTimeout(game.waitingTimer);
    delete global.foxGames[m.chat];
    return m.reply("🗑️ تم إنهاء لعبة الثعلب الماكر.");
  }

  if (sub === "ابدا" || sub === "start") {
    if (!game) return m.reply([
      `╭─┈─┈─⟞ ❌ خطأ ⟝─┈─┈─╮`,
      `┃ اكتب *.ثعلب* أولاً لفتح غرفة اللعب.`,
      `╰─┈─┈─⟞ ⚔️ ⟝─┈─┈─╯`,
    ].join("\n"));
    if (game.players.length < 3) {
      return m.reply("⚠️ تحتاج لعبة الثعلب إلى 3 لاعبين على الأقل! اكتب *.ثعلب* للانضمام.");
    }
    clearTimeout(game.waitingTimer);
    game.waitingTimer = null;
    game.status = "playing";
    const foxIdx = Math.floor(Math.random() * game.players.length);
    game.fox = game.players[foxIdx];
    const qPair = FOX_QUESTIONS[Math.floor(Math.random() * FOX_QUESTIONS.length)];
    game.questionPair = qPair;

    for (const p of game.players) {
      const q = p === game.fox ? qPair.minority : qPair.majority;
      try {
        await conn.sendMessage(p, {
          text: `🦊 *لعبة الثعلب الماكر (رسالة سرية)*\n\n❓ سؤالك السري هو:\n*${q}*\n\nأجب عن هذا السؤال داخل المجموعة بدون أن تكشف السؤال، ثم حاولوا اكتشاف من هو الثعلب المختلف!`,
        });
      } catch {}
    }

    return conn.sendMessage(m.chat, {
      text: [
        `🦊 *بدأت لعبة الثعلب الماكر!*`,
        `👥 اللاعبون (${game.players.length}):`,
        game.players.map((p, i) => `${i + 1}. @${p.split("@")[0]}`).join("\n"),
        ``,
        `📩 تم إرسال السؤال السري لكل لاعب في الخاص!`,
        `💬 ناقشوا إجاباتكم هنا، ثم صوتوا على الثعلب بكتابة: *.ثعلب تصويت @منشن*`,
      ].join("\n"),
      mentions: game.players,
    });
  }

  if (sub === "تصويت" || sub === "vote") {
    if (!game || game.status !== "playing") {
      return m.reply([
      `╭─┈─┈─⟞ ❌ خطأ ⟝─┈─┈─╮`,
      `┃ لا توجد جولة تصويت نشطة.`,
      `╰─┈─┈─⟞ ⚔️ ⟝─┈─┈─╯`,
    ].join("\n"));
    }
    if (!game.players.includes(m.sender)) {
      return m.reply([
      `╭─┈─┈─⟞ ❌ خطأ ⟝─┈─┈─╮`,
      `┃ أنت لست ضمن اللاعبين في هذه الجولة.`,
      `╰─┈─┈─⟞ ⚔️ ⟝─┈─┈─╯`,
    ].join("\n"));
    }
    const target = m.mentionedJid?.[0] || m.quoted?.sender;
    if (!target || !game.players.includes(target)) {
      return m.reply("🎯 منشن لاعباً مشاركاً للتصويت عليه: *.ثعلب تصويت @اللاعب*");
    }

    game.votes[m.sender] = target;
    const totalVotes = Object.keys(game.votes).length;

    if (totalVotes < game.players.length) {
      return m.reply(`🗳️ تم تسجيل صوتك! (${totalVotes}/${game.players.length})`);
    }

    const counts = {};
    for (const v of Object.values(game.votes)) {
      counts[v] = (counts[v] || 0) + 1;
    }
    const mostVoted = Object.entries(counts).sort((a, b) => b[1] - a[1])[0][0];
    const foxCaught = mostVoted === game.fox;

    let rewardSummary = "";
    if (foxCaught) {
      const winnerLines = [];
      for (const p of game.players) {
        if (p !== game.fox) {
          const grant = grantReward(p, { xp: 300, cookies: 6, isGameWin: true, source: "game:fox" });
          recordQuestProgress(p, "game", 1);
          recordGameResult(m.chat, p, "fox");
          winnerLines.push(`• @${p.split("@")[0]}: +${grant.xpAdded} XP · 🍪 +${grant.cookiesAdded}${formatRewardBadges(grant)}`);
        }
      }
      rewardSummary = `🎉 *نجح اللاعبون في كشف الثعلب!*\n${winnerLines.join("\n")}`;
    } else {
      const grant = grantReward(game.fox, { xp: 600, cookies: 12, isGameWin: true, source: "game:fox" });
      recordQuestProgress(game.fox, "game", 1);
      recordGameResult(m.chat, game.fox, "fox");
      rewardSummary = `🔥 *خدعكم الثعلب الماكر وفاز بالجولة!* (+${grant.xpAdded} XP · 🍪 +${grant.cookiesAdded}${formatRewardBadges(grant)})`;
    }

    const resultText = [
      `🦊 *نتيجة لعبة الثعلب الماكر!*`,
      ``,
      `🕵️ الثعلب الحقيقي كان: @${game.fox.split("@")[0]}`,
      `🗳️ الأعلى تصويتاً: @${mostVoted.split("@")[0]}`,
      ``,
      rewardSummary,
    ].join("\n");

    clearTimeout(game.waitingTimer);
    delete global.foxGames[m.chat];
    return conn.sendMessage(m.chat, { text: resultText, mentions: game.players });
  }

  if (!game) {
    const chatId = m.chat;
    // فحص دوري كل دقيقتين — نشاط الويب (نفس الغرفة/الجلسة) يمنع الإلغاء ويُبقي الغرفة
    const waitingTimer = setInterval(async () => {
      if (global.foxGames?.[chatId]?.status !== "waiting") {
        clearInterval(waitingTimer);
        return;
      }
      if (wasWebGameActiveRecently("fox", chatId)) return;
      clearInterval(waitingTimer);
      delete global.foxGames[chatId];
      try {
        await conn.sendMessage(chatId, {
          text: "⏰ تم إلغاء غرفة الثعلب الماكر تلقائياً لعدم بدء اللعبة خلال دقيقتين.",
        });
      } catch {}
    }, FOX_WAITING_TIMEOUT_MS);

    global.foxGames[chatId] = {
      players: [m.sender],
      votes: {},
      fox: null,
      status: "waiting",
      waitingTimer,
    };
    return conn.sendMessage(chatId, {
      text: `🦊 *تم فتح غرفة لعبة الثعلب الماكر!*\n\n👤 المنشئ: @${m.sender.split("@")[0]}\n📥 اكتب *.ثعلب* أو *.ثعلب انضمام* للانضمام (يتطلب 3 لاعبين فأكثر)\n▶️ ثم اكتب *.ثعلب ابدا* لبدء اللعبة (تُلغى تلقائياً بعد دقيقتين)!`,
      mentions: [m.sender],
    });
  }

  if (game.status === "waiting") {
    if (game.players.includes(m.sender)) {
      return m.reply([
      `╭─┈─┈─⟞ ❌ خطأ ⟝─┈─┈─╮`,
      `┃ أنت منضم بالفعل ولا يمكنك الانضمام لنفسك! انتظر بقية اللاعبين أو اكتب *.ثعلب ابدا*`,
      `╰─┈─┈─⟞ ⚔️ ⟝─┈─┈─╯`,
    ].join("\n"));
    }
    game.players.push(m.sender);
    return conn.sendMessage(m.chat, {
      text: `✅ انضم @${m.sender.split("@")[0]} للعبة الثعلب! (العدد الحالي: ${game.players.length})\n▶️ عند الاكتمال اكتب *.ثعلب ابدا*`,
      mentions: game.players,
    });
  }

  return m.reply("🦊 اللعبة جارية! للتصويت اكتب *.ثعلب تصويت @منشن* أو للإنهاء *.ثعلب حذف*");
};

handler.usage = ["ثعلب", "لعبة_الثعلب"];
handler.category = "games";
handler.command = ["ثعلب", "لعبة_الثعلب"];


handler.desc = "لعبة من هو الثعلب";
export default handler;
