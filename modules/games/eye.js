import { grantReward, formatRewardBadges } from "../../core/samurai.js";
import { recordGameResult } from "../../core/gamestats.js";
import { recordQuestProgress } from "../../core/quests.js";

const MAX_ROUNDS = 10;

const getPrize = (rank) => {
  if (rank === 0) return { xp: 500, cookies: 10, emoji: "🎉" };
  if (rank === 1) return { xp: 300, cookies: 5, emoji: "🎖" };
  return { xp: 100, cookies: 2, emoji: "⭐" };
};

const UNAVAILABLE =
  "👁 لعبة العين تحتاج صورة مرخّصة للشخصية. لا توجد صورة مرخّصة الآن، لذلك لم تبدأ الجولة ولم تُعرض صورة بديلة. جرّب *.العاب_مباشرة*.";

const handler = async (m, { conn }) => {
  const chatId = m.chat;
  if (!global.gameEye) global.gameEye = {};

  const g = global.gameEye[chatId];
  if (g?.current) {
    return await conn.sendMessage(chatId, {
      text: g.current.caption || UNAVAILABLE,
    });
  }

  if (g && g.round >= MAX_ROUNDS) {
    const sorted = Object.entries(g.scores).sort((a, b) => b[1] - a[1]);
    const prizes = [];

    for (let i = 0; i < sorted.length; i++) {
      const [id, score] = sorted[i];
      const prize = getPrize(i);
      const grant = grantReward(id, {
        xp: prize.xp,
        cookies: prize.cookies,
        isGameWin: i === 0,
        source: "game:eye",
      });
      recordQuestProgress(id, "game", 1);
      recordGameResult(chatId, id, "eye");
      prizes.push(`${prize.emoji} @${id.split("@")[0]} - ${score} نقطة (+${grant.xpAdded} XP · 🪙 +${grant.cookiesAdded} مون)${formatRewardBadges(grant)}`);
    }

    await conn.sendMessage(chatId, {
      text: `🏆 *انتهت اللعبة*\n\n${prizes.join("\n")}`,
      mentions: sorted.map((s) => s[0]),
    });
    delete global.gameEye[chatId];
  }

  return m.reply(UNAVAILABLE);
};

handler.before = async (m) => {
  const g = global.gameEye?.[m.chat];
  if (!g?.current) return;
  if (g.current.timer) clearTimeout(g.current.timer);
  g.current = null;
  return m.reply(UNAVAILABLE);
};

handler.usage = ["عين"];
handler.command = ["عين"];
handler.category = "games";
handler.desc = "لعبة العين تتوقف بصدق حتى تتوفر صورة مرخّصة، بلا صورة بديلة";
export default handler;
