/**
 * 🔱 MUSASHI BOT · modules/games/word_chain.js
 * لعبة سلسلة الكلمات العربية الجماعية (مستلهمة من Seaavey Bot — بدون تكرار لأي لعبة موجودة)
 * يكتب الأعضاء كلمات عربية تبدأ بآخر حرف من الكلمة السابقة دون تكرار حتى الوصول إلى 10 كلمات أو انتهاء الوقت.
 */
import { IDENTITY } from "../../core/theme.js";
import { normalizeArabic } from "../../core/normalizeArabic.js";
import { grantReward, formatRewardBadges } from "../../core/samurai.js";
import { recordGameResult } from "../../core/gamestats.js";
import { recordQuestProgress } from "../../core/quests.js";

const STARTER_WORDS = ["ساموراي", "موساشي", "طوكيو", "قمر", "سيف", "تنين", "نجم", "شمس", "بحر", "جبل"];
const TARGET_CHAIN_LENGTH = 10;
const TURN_TIMEOUT_MS = 35_000;

function normalizeWord(raw) {
  return normalizeArabic(String(raw || ""))
    .replace(/[^ء-ي]/g, "")
    .trim();
}

function getLastLetter(word) {
  const w = normalizeWord(word);
  if (!w) return "";
  return w[w.length - 1];
}

function getFirstLetter(word) {
  const w = normalizeWord(word);
  if (!w) return "";
  return w[0];
}

async function finishChain(chatId, conn, reasonText) {
  const game = global.wordChainGames?.[chatId];
  if (!game) return;
  clearTimeout(game.timer);
  delete global.wordChainGames[chatId];

  const entries = Object.entries(game.scores).sort((a, b) => b[1] - a[1]);
  if (!entries.length) {
    await conn.sendMessage(chatId, { text: `${reasonText}\nلم يشارك أحد بكلمة صحيحة هذه الجولة.` }).catch(() => {});
    return;
  }

  const winner = entries[0][0];
  const grant = grantReward(winner, { xp: 350, cookies: 18, isGameWin: true, source: "game:word_chain" });
  recordQuestProgress(winner, "game", 1);
  recordGameResult(chatId, winner, "word_chain");

  const board = entries.slice(0, 6).map(([jid, sc], i) => `${i + 1}. @${jid.split("@")[0]} — ${sc} كلمة`);
  await conn
    .sendMessage(chatId, {
      text: [
        `🔤 *انتهت لعبة سلسلة الكلمات!*`,
        reasonText,
        ``,
        ...board,
        ``,
        `🏆 الفائز: @${winner.split("@")[0]} (+${grant.xpAdded} XP · 🍪 +${grant.cookiesAdded} كوكيز${formatRewardBadges(grant)})`,
        `> *${IDENTITY.signature}*`,
      ].join("\n"),
      mentions: entries.slice(0, 6).map(([j]) => j),
    })
    .catch(() => {});
}

function armTurnTimer(chatId, conn) {
  const game = global.wordChainGames?.[chatId];
  if (!game) return;
  clearTimeout(game.timer);
  game.timer = setTimeout(() => {
    void finishChain(chatId, conn, `⏰ انتهى الوقت! كانت السلسلة بانتظار كلمة تبدأ بحرف *(${game.expectedLetter})*.`);
  }, TURN_TIMEOUT_MS);
  game.timer.unref?.();
}

const handler = async (m, { conn, text = "" }) => {
  if (!m.isGroup) return m.reply("🔤 لعبة سلسلة الكلمات مخصصة للمجموعات!");
  global.wordChainGames ??= {};

  const sub = String(text || "").trim().toLowerCase();
  if (["حذف", "ايقاف", "الغاء", "انهاء"].includes(sub)) {
    const existing = global.wordChainGames[m.chat];
    if (!existing) return m.reply("❌ لا توجد لعبة سلسلة كلمات نشطة حالياً.");
    if (existing.creator !== m.sender && !m.isAdmin && !m.isOwner) {
      return m.reply("🛡️ فقط منشئ اللعبة أو المشرف يمكنه إنهاؤها.");
    }
    clearTimeout(existing.timer);
    delete global.wordChainGames[m.chat];
    return m.reply("🗑️ تم إنهاء لعبة سلسلة الكلمات.");
  }

  if (global.wordChainGames[m.chat]) {
    const g = global.wordChainGames[m.chat];
    return m.reply(`🔤 توجد جولة نشطة! الكلمة الحالية: *${g.lastWord}* — اكتب كلمة عربية تبدأ بحرف *(${g.expectedLetter})* (${g.used.size}/${TARGET_CHAIN_LENGTH}).`);
  }

  const starter = STARTER_WORDS[Math.floor(Math.random() * STARTER_WORDS.length)];
  const expectedLetter = getLastLetter(starter);

  global.wordChainGames[m.chat] = {
    creator: m.sender,
    lastWord: starter,
    expectedLetter,
    lastPlayer: null,
    used: new Set([normalizeWord(starter)]),
    scores: {},
    timer: null,
  };
  armTurnTimer(m.chat, conn);

  return m.reply([
    `╭─┈─┈─⟞ 🔤 سلسلة الكلمات الجماعية ⟝─┈─┈─╮`,
    `┃ 🎯 كلمة البداية: *${starter}*`,
    `┃ 🔡 اكتب كلمة عربية (حرفين فأكثر) تبدأ بحرف: *« ${expectedLetter} »*`,
    `┃ 🏁 الهدف: إكمال *${TARGET_CHAIN_LENGTH}* كلمات (35 ثانية لكل كلمة)`,
    `╰─┈─┈─⟞ ⚔️ ⟝─┈─┈─╯`,
    `> للإلغاء: *.سلسلة_كلمات حذف*`,
  ].join("\n"));
};

handler.before = async (m, { conn }) => {
  const game = global.wordChainGames?.[m.chat];
  if (!game || !m.text) return false;

  const raw = String(m.text || "").trim();
  if (raw.startsWith(".") || raw.startsWith("/") || raw.startsWith("!") || raw.includes(" ")) return false;

  const norm = normalizeWord(raw);
  if (norm.length < 2 || norm.length > 24) return false;
  if (getFirstLetter(norm) !== game.expectedLetter) return false;

  if (game.used.has(norm)) {
    await m.reply(`⚠️ الكلمة *${raw}* استُخدمت من قبل! اكتب كلمة أخرى تبدأ بحرف *(${game.expectedLetter})*.`);
    return true;
  }

  game.used.add(norm);
  game.lastWord = raw;
  game.lastPlayer = m.sender;
  game.expectedLetter = getLastLetter(norm);
  game.scores[m.sender] = (game.scores[m.sender] || 0) + 1;

  if (game.used.size >= TARGET_CHAIN_LENGTH) {
    await finishChain(m.chat, conn, `🔥 أتمّت المجموعة السلسلة بنجاح (${game.used.size} كلمات)!`);
    return true;
  }

  armTurnTimer(m.chat, conn);
  await conn.sendMessage(
    m.chat,
    {
      text: `✅ *${raw}* (+1 لـ @${m.sender.split("@")[0]})\n🔡 الحرف التالي: *« ${game.expectedLetter} »* (${game.used.size}/${TARGET_CHAIN_LENGTH})`,
      mentions: [m.sender],
    },
    { quoted: m }
  );
  return true;
};

handler.command = ["سلسلة_كلمات"];
handler.usage = ["سلسلة_كلمات"];
handler.category = "games";
handler.group = true;
handler.desc = "لعبة سلسلة الكلمات الجماعية بالحرف الأخير مع جوائز الساموراي";
export default handler;
