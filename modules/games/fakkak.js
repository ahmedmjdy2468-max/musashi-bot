/**
 * 🔱 MUSASHI BOT · modules/games/fakkak.js
 * لعبة فكك بنمط Toki — كلمة مركّبة ملتصقة والجميع يفككها بأسرع وقت.
 * 5 كلمات في كل جلسة، والأسرع في كل كلمة يأخذ النقاط.
 */
import { IDENTITY } from "../../core/theme.js";
import {
  startSession,
  getSession,
  disposeSession,
  addScore,
  grantGameReward,
  formatRewardBadgesSafe,
  renderStandings,
  sessionMentions,
  normalizeText,
} from "./../../lib/tokiEngine.js";

const ROUNDS = 5;
const ROUND_POINTS = 10;
const ROUND_XP = 25;
const CHAMPION_XP = 80;
const ROUND_TIME_MS = 30_000;

const BANK = [
  { merged: "سكهحديد", answer: "سكه حديد" },
  { merged: "مركبفضائي", answer: "مركب فضائي" },
  { merged: "قطارسريع", answer: "قطار سريع" },
  { merged: "كرهقدم", answer: "كره قدم" },
  { merged: "عصيربرتقال", answer: "عصير برتقال" },
  { merged: "سلطهفواكه", answer: "سلطه فواكه" },
  { merged: "خبزتوست", answer: "خبز توست" },
  { merged: "شايبالنعناع", answer: "شاي بالنعناع" },
  { merged: "قهوهمختصه", answer: "قهوه مختصه" },
  { merged: "سيارهنسائي", answer: "سياره نسائي" },
  { merged: "بوابتاوان", answer: "بواب تاوان" },
  { merged: "مطبقسماك", answer: "مطبق سماك" },
  { merged: "هواتفحموله", answer: "هواتف حموله" },
  { merged: "برجالاوران", answer: "برج الاوران" },
  { merged: "زجاجعسلي", answer: "زجاج عسلي" },
  { merged: "فطورصباحي", answer: "فطور صباحي" },
];

function pickRounds(count) {
  const pool = [...BANK];
  const out = [];
  while (out.length < count && pool.length) {
    out.push(pool.splice(Math.floor(Math.random() * pool.length), 1)[0]);
  }
  return out;
}

function roundText(session) {
  return [
    `🧩 *لعبة فكك* — كلمة ${session.round + 1}/${ROUNDS}`,
    "",
    `🔗 ${session.word.merged}`,
    "",
    "✍️ اكتب الكلمة مفكّكة بأسرع وقت! (مثال: سكهحديد → سكه حديد)",
    renderStandings(session.scores),
  ].join("\n");
}

async function postRound(conn, chatId, session) {
  await conn
    .sendMessage(chatId, { text: roundText(session), mentions: sessionMentions(session) })
    .catch(() => {});
}

function startRoundTimer(chatId, session, conn) {
  if (session.timer) clearTimeout(session.timer);
  session.timer = setTimeout(() => {
    const live = getSession(chatId);
    if (!live || live !== session) return;
    nextRound(chatId, live, conn, `⏰ انتهى الوقت! الكلمة كانت: *${live.word.answer}*`);
  }, ROUND_TIME_MS);
}

function nextRound(chatId, session, conn, note = "") {
  session.round += 1;
  if (session.round >= ROUNDS) return endFakkak(conn, chatId, session);
  session.word = session.words[session.round];
  startRoundTimer(chatId, session, conn);
  return postRound(conn, chatId, session).then(() => {
    if (note) conn.sendMessage(chatId, { text: note }).catch(() => {});
  });
}

async function endFakkak(conn, chatId, session) {
  const top = [...session.scores.entries()].sort((a, b) => b[1] - a[1])[0];
  let extra = "";
  if (top && top[1] > 0) {
    const grant = grantGameReward(top[0], { xp: CHAMPION_XP, cookies: 6, source: "game:fakkak", isGameWin: true });
    extra = `\n\n🏆 البطل: @${top[0].split("@")[0]} 🎉\n🎁 +${grant.xpAdded || CHAMPION_XP} XP${formatRewardBadgesSafe(grant)}`;
  }
  await conn
    .sendMessage(chatId, {
      text: `🏁 *انتهت لعبة فكك!*\n\n${renderStandings(session.scores)}${extra}\n\n${IDENTITY.signature}`,
      mentions: sessionMentions(session),
    })
    .catch(() => {});
  disposeSession(chatId);
}

const handler = async (m, { conn, args = [] }) => {
  if (getSession(m.chat) && getSession(m.chat)?.type === "fakkak") {
    if (normalizeText(args[0] || "") === "الغاء" || normalizeText(args[0] || "") === "حذف") {
      disposeSession(m.chat);
      return m.reply("🗑️ تم إلغاء لعبة فكك.");
    }
    return m.reply("🧩 اللعبة جارية — فكّك الكلمة الظاهرة!");
  }

  const session = startSession(m.chat, { type: "fakkak", round: 0, words: pickRounds(ROUNDS), word: null });
  if (!session) return m.reply("⏳ توجد لعبة أخرى جارية في هذه المحادثة — أكملها أو ألغِها أولًا.");
  session.word = session.words[0];
  await m.react("🧩");
  startRoundTimer(m.chat, session, conn);
  return postRound(conn, m.chat, session);
};

handler.before = async (m, { conn }) => {
  const raw = String(m.text || "").trim();
  if (!raw || raw.startsWith(".")) return false;
  const session = getSession(m.chat);
  if (!session || session.type !== "fakkak" || !session.word) return false;

  const body = normalizeText(raw).replaceAll(" ", "");
  const answer = normalizeText(session.word.answer).replaceAll(" ", "");
  if (!body) return false;

  if (body === answer) {
    if (session.timer) clearTimeout(session.timer);
    const total = addScore(session, m.sender, ROUND_POINTS);
    const grant = grantGameReward(m.sender, { xp: ROUND_XP, source: "game:fakkak" });
    await conn
      .sendMessage(m.chat, {
        text: `🎉 @${m.sender.split("@")[0]} فكّكها! *${session.word.answer}* (+${ROUND_POINTS} نقاط → *${total}*)\n🎁 +${grant.xpAdded || ROUND_XP} XP${formatRewardBadgesSafe(grant)}`,
        mentions: [m.sender],
      })
      .catch(() => {});
    nextRound(m.chat, session, conn);
    return true;
  }
  return false;
};

handler.usage = ["فكك"];
handler.category = "games";
handler.command = ["فكك"];
handler.desc = "لعبة فكك — كلمة مركّبة ملتصقة، أول من يكتبها مفكّكة بأسرع وقت يفوز بالنقاط";
export default handler;
