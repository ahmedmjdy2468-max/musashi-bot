import { fetchWithRetry } from "../../lib/apiHelper.js";
import { grantReward, formatRewardBadges } from "../../core/samurai.js";
import { recordGameResult } from "../../core/gamestats.js";
import { recordQuestProgress } from "../../core/quests.js";

const FALLBACK_QUIZ = [
  { question: "موساشي", response: "موساشي" },
  { question: "ساموراي", response: "ساموراي" },
  { question: "كاتانا", response: "كاتانا" },
  { question: "إيتاتشي", response: "إيتاتشي" },
  { question: "ون بيس", response: "ون بيس" },
];

handler.before = async (m, { conn }) => {
  if (!m.text || !global.quiz?.games[m.chat] || !global.quiz?.scores[m.chat]) return;

  const game = global.quiz.games[m.chat];
  const player = m.sender;

  if (m.text.trim() !== game.answer) return;

  clearTimeout(game.timeout);
  delete global.quiz.games[m.chat];

  if (!global.quiz.scores[m.chat][player]) global.quiz.scores[m.chat][player] = 0;
  global.quiz.scores[m.chat][player]++;

  let total = 0;
  for (let id in global.quiz.scores[m.chat]) {
    total += global.quiz.scores[m.chat][id];
  }

  if (total >= 20) {
    const entries = Object.entries(global.quiz.scores[m.chat]).sort((a, b) => b[1] - a[1]);

    const sorted = entries.map(([id, score], i) => `${i + 1}. @${id.split("@")[0]} - ${score} نقطة`);
    const mentions = entries.map(([id]) => id);
    const winner = entries[0][0];

    const grant = grantReward(winner, { xp: 500, cookies: 10, isGameWin: true, source: "game:typing" });
    recordQuestProgress(winner, "game", 1);
    recordGameResult(m.chat, winner, "typing");

    await conn.sendMessage(m.chat, {
      text: `🏆 *الفائزون*\n\n${sorted.join("\n")}\n\n🏅 @${winner.split("@")[0]} حصل على +${grant.xpAdded} XP و 🍪 +${grant.cookiesAdded} كوكيز${formatRewardBadges(grant)}`,
      mentions,
    });
    delete global.quiz.scores[m.chat];
    return;
  }

  await m.reply(`✅ أحسنت! رصيدك الآن: ${global.quiz.scores[m.chat][player]} نقطة`);
  handler(m, { conn });
};

async function handler(m, { conn }) {
  if (!global.quiz) global.quiz = { games: {}, scores: {} };

  if (global.quiz.games[m.chat]) {
    clearTimeout(global.quiz.games[m.chat].timeout);
    delete global.quiz.games[m.chat];
  }

  const data = await fetchWithRetry(
    async (signal) => {
      const res = await fetch(
        "https://raw.githubusercontent.com/Xov445447533/Xov11111/master/src/JSON/venom-%D9%83%D8%AA%D8%A7%D8%A8%D9%87.json",
        { signal }
      );
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      return await res.json();
    },
    {
      timeoutMs: 10000,
      fallbackFn: async () => FALLBACK_QUIZ,
    }
  );

  const q = data[Math.floor(Math.random() * data.length)];

  await m.reply(
    `╭─┈─┈─┈─⟞🍧⟝─┈─┈─┈─╮\n┃ *⌯︙ ${q.question}*\n╰─┈─┈─┈─⟞🍬⟝─┈─┈─┈─╯\n> _*اكتب الكلمة بسرعة خلال 30 ثانية لتكسب نقطة!*_`
  );

  if (!global.quiz.scores[m.chat]) global.quiz.scores[m.chat] = {};

  global.quiz.games[m.chat] = {
    answer: q.response,
    timeout: setTimeout(() => {
      if (global.quiz.games[m.chat]) {
        delete global.quiz.games[m.chat];
        delete global.quiz.scores[m.chat];
        m.reply("`⏰: انتهى الوقت`");
      }
    }, 30000),
  };
}

handler.usage = ["مسابقه"];
handler.category = "games";
handler.command = ["مسابقه"];
export default handler;
