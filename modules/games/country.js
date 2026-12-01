import { fetchWithRetry } from "../../lib/apiHelper.js";
import { grantReward, formatRewardBadges } from "../../core/samurai.js";
import { recordGameResult } from "../../core/gamestats.js";
import { recordQuestProgress } from "../../core/quests.js";

export const FALLBACK_COUNTRIES = [
  { name: "عمان", img: "https://flagcdn.com/w640/om.png" },
  { name: "مصر", img: "https://flagcdn.com/w640/eg.png" },
  { name: "السعودية", img: "https://flagcdn.com/w640/sa.png" },
  { name: "اليابان", img: "https://flagcdn.com/w640/jp.png" },
  { name: "فلسطين", img: "https://flagcdn.com/w640/ps.png" },
  { name: "المغرب", img: "https://flagcdn.com/w640/ma.png" },
  { name: "الجزائر", img: "https://flagcdn.com/w640/dz.png" },
  { name: "الإمارات", img: "https://flagcdn.com/w640/ae.png" },
  { name: "قطر", img: "https://flagcdn.com/w640/qa.png" },
  { name: "الكويت", img: "https://flagcdn.com/w640/kw.png" },
  { name: "العراق", img: "https://flagcdn.com/w640/iq.png" },
  { name: "الأردن", img: "https://flagcdn.com/w640/jo.png" },
  { name: "تونس", img: "https://flagcdn.com/w640/tn.png" },
  { name: "البرازيل", img: "https://flagcdn.com/w640/br.png" },
  { name: "ألمانيا", img: "https://flagcdn.com/w640/de.png" },
];

async function handler(m, { conn }) {
  if (!global.gameActive) global.gameActive = {};

  if (global.gameActive[m.chat]) {
    clearTimeout(global.gameActive[m.chat].timeout);
    delete global.gameActive[m.chat];
  }

  const data = await fetchWithRetry(
    async (signal) => {
      const res = await fetch(
        "https://gist.githubusercontent.com/Kyutaka101/799d5646ceed992bf862026847473852/raw/dcbecff259b1d94615d7c48079ed1396ed42ef67/gistfile1.txt",
        { signal }
      );
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const json = await res.json();
      if (!Array.isArray(json) || !json.length) throw new Error("Empty flags list");
      return json;
    },
    {
      timeoutMs: 8000,
      fallbackFn: async () => FALLBACK_COUNTRIES,
    }
  );

  const country = data[Math.floor(Math.random() * data.length)];

  const msg = await conn.sendMessage(m.chat, {
    image: { url: country.img },
    caption: "🌍 *خمن العلم*\n\nلديك 30 ثانية للإجابة — رد على الرسالة باسم الدولة!",
  });

  global.gameActive[m.chat] = {
    answer: country.name.toLowerCase(),
    image: country.img,
    msgId: msg?.key?.id || "flag-msg",
    timeout: setTimeout(() => {
      if (global.gameActive[m.chat]) {
        const answer = global.gameActive[m.chat].answer;
        delete global.gameActive[m.chat];
        conn.sendMessage(m.chat, { text: `⏰ *انتهى الوقت!* الإجابة الصحيحة هي: *${answer}*` });
      }
    }, 30000),
  };
}

handler.before = async (m, { conn }) => {
  if (!m.quoted || !m.text) return;
  if (!global.gameActive?.[m.chat]) return;

  const game = global.gameActive[m.chat];
  if (m.quoted.id !== game.msgId) return;

  const cleanInput = m.text.toLowerCase().trim().replace(/^ال/, "");
  const cleanAnswer = game.answer.replace(/^ال/, "");

  if (m.text.toLowerCase().trim() === game.answer || cleanInput === cleanAnswer) {
    clearTimeout(game.timeout);
    delete global.gameActive[m.chat];

    const grant = grantReward(m.sender, { xp: 100, cookies: 2, isGameWin: true, source: "game:country" });
    recordQuestProgress(m.sender, "game", 1);
    recordGameResult(m.chat, m.sender, "country");

    await conn.sendMessage(m.chat, {
      image: { url: game.image },
      caption: `🎉 *إجابة صحيحة!* أحسنت في معرفة العلم (*+${grant.xpAdded} XP & +${grant.cookiesAdded} كوكيز*${formatRewardBadges(grant)})\n\n> اكتب *${m.prefix || "."}علم* للعب مرة أخرى`,
    });
    return true;
  }

  await m.reply("*❌ إجابة خاطئة، حاول مرة أخرى!*");
  return true;
};

handler.usage = ["علم"];
handler.category = "games";
handler.command = ["علم"];

export default handler;
