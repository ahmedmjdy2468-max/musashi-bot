import { grantReward, formatRewardBadges } from "../../core/samurai.js";
import { recordGameResult } from "../../core/gamestats.js";
import { recordQuestProgress } from "../../core/quests.js";

export const BREAK_WORDS = [
  "مكتبة", "حديقة", "مدرسة", "قلم", "كتاب", "نافذة", "طريق", "مدينة",
  "سفينة", "جسر", "مصباح", "دفتر", "مفتاح", "سحابة", "نهر", "واحة",
];

export function spacedLetters(word) {
  return [...String(word)].join(" ");
}

handler.before = async (m, { conn }) => {
  if (!m.text || !global.break?.games[m.chat] || !global.break?.scores[m.chat]) return;

  const game = global.break.games[m.chat];
  const player = m.sender;

  if (m.text.trim() !== game.answer) return;

  clearTimeout(game.timeout);
  delete global.break.games[m.chat];

  if (!global.break.scores[m.chat][player]) global.break.scores[m.chat][player] = 0;
  global.break.scores[m.chat][player]++;

  let total = 0;
  for (let id in global.break.scores[m.chat]) {
    total += global.break.scores[m.chat][id];
  }

  if (total >= 20) {
    const entries = Object.entries(global.break.scores[m.chat]).sort((a, b) => b[1] - a[1]);

    const sorted = entries.map(([id, score], i) => `${i + 1}. @${id.split("@")[0]} - ${score} نقطة`);
    const mentions = entries.map(([id]) => id);
    const winner = entries[0][0];

    const grant = grantReward(winner, { xp: 500, cookies: 10, isGameWin: true, source: "game:break" });
    recordQuestProgress(winner, "game", 1);
    recordGameResult(m.chat, winner, "break");

    await conn.sendMessage(m.chat, {
      text: `🏆 *الفائزون في التفكيك*\n\n${sorted.join("\n")}\n\n🏅 @${winner.split("@")[0]} حصل على +${grant.xpAdded} XP و 🪙 +${grant.cookiesAdded} مون${formatRewardBadges(grant)}`,
      mentions,
    });
    delete global.break.scores[m.chat];
    return;
  }

  await m.reply(`✅ أحسنت! رصيدك الآن: ${global.break.scores[m.chat][player]} نقطة`);
  handler(m, { conn });
};

async function handler(m, { conn }) {
  if (!global.break) global.break = { games: {}, scores: {} };

  if (global.break.games[m.chat]) {
    clearTimeout(global.break.games[m.chat].timeout);
    delete global.break.games[m.chat];
  }

  const word = BREAK_WORDS[Math.floor(Math.random() * BREAK_WORDS.length)];

  await m.reply(
    `╭─┈─┈─┈─⟞🔨⟝─┈─┈─┈─╮\n┃ *⌯︙ ${word}*\n╰─┈─┈─┈─⟞⚙️⟝─┈─┈─┈─╯\n> _*فكك الكلمة بسرعة خلال 30 ثانية لتكسب نقطة!*_`
  );

  if (!global.break.scores[m.chat]) global.break.scores[m.chat] = {};

  global.break.games[m.chat] = {
    answer: spacedLetters(word),
    timeout: setTimeout(() => {
      if (global.break.games[m.chat]) {
        delete global.break.games[m.chat];
        delete global.break.scores[m.chat];
        m.reply("`⏰: انتهى الوقت`");
      }
    }, 30000),
  };
}

handler.usage = ["تفكيك"];
handler.category = "games";
handler.command = ["تفكيك"];
handler.desc = "لعبة تفكيك كلمات عربية من قائمة محلية، بلا جلب خارجي";
export default handler;
