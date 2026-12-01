/**
 * 💰 MUSASHI BOT · modules/games/millionaire.js
 * من سيربح المليون — سلّم 15 سؤالًا بمستويات جوائز، مساعدات (50:50 / اتصال / جمهور)،
 * ملاذات آمنة عند السؤال 5 و10، انسحاب مع احتفاظك بالمبلغ، مؤقت 3 دقائق لكل سؤال.
 * المنطق الخالص (السلّم، المساعدات، اختيار الأسئلة، تحليل الإجابة) مفصول عن واتساب وقابل للاختبار آليًا.
 * الأسئلة محلية قابلة للتعديل في state/millionaire_questions.json — النقاط في UltraDB عبر tokiEngine.
 */
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { IDENTITY } from "../../core/theme.js";
import { grantReward, formatRewardBadges } from "../../core/samurai.js";
import { recordGameResult } from "../../core/gamestats.js";
import { recordQuestProgress } from "../../core/quests.js";
import {
  startSession,
  getSession,
  disposeSession,
  addScore,
  grantGameReward,
  normalizeText,
} from "./../../lib/tokiEngine.js";

export const MONEY_LADDER = [5, 10, 20, 40, 75, 110, 150, 200, 260, 330, 410, 500, 600, 750, 1000];
export const SAFE_LEVELS = [5, 10];
export const QUESTION_TIME_MS = 3 * 60 * 1000;
export const CORRECT_POINTS = 10;
export const CHAMPION_BONUS_POINTS = 100;
const QUESTION_COUNT = 15;

const ARABIC_DIGITS = ["١", "٢", "٣", "٤"];
const OPTION_LETTERS = ["أ", "ب", "ج", "د"];

// ── المنطق الخالص ─────────────────────────────────────────────

export function walkAmount(level) {
  if (level <= 0) return 0;
  let best = 0;
  for (const s of SAFE_LEVELS) if (s <= level) best = MONEY_LADDER[s - 1];
  return best;
}

export function buildRun(bank, rng = Math.random) {
  const byLevel = new Map();
  for (const item of bank) {
    if (!item || typeof item.q !== "string") continue;
    const lvl = Math.max(1, Math.min(QUESTION_COUNT, Number(item.level) || 1));
    if (!byLevel.has(lvl)) byLevel.set(lvl, []);
    byLevel.get(lvl).push(item);
  }
  const run = [];
  for (let lvl = 1; lvl <= QUESTION_COUNT; lvl++) {
    let pool = byLevel.get(lvl);
    if (!pool?.length) {
      for (let d = 1; d <= QUESTION_COUNT && !pool?.length; d++) {
        pool = byLevel.get(lvl - d) || byLevel.get(lvl + d);
      }
    }
    if (!pool?.length) break;
    run.push(pool[Math.floor(rng() * pool.length)]);
  }
  return run;
}

export function loadQuestionBank() {
  const fallback = [
    { level: 1, q: "ما عاصمة اليابان؟", options: ["طوكيو", "أوساكا", "كيوتو", "سيول"], correct: 0 },
    { level: 5, q: "كم عدد أحرف اللغة العربية؟", options: ["28", "26", "29", "30"], correct: 0 },
    { level: 10, q: "في أي عام هبط الإنسان على القمر؟", options: ["1969", "1959", "1975", "1980"], correct: 0 },
  ];
  try {
    const path = fileURLToPath(new URL("./../../state/millionaire_questions.json", import.meta.url));
    const parsed = JSON.parse(readFileSync(path, "utf8"));
    if (Array.isArray(parsed?.questions) && parsed.questions.length >= QUESTION_COUNT) return parsed.questions;
    return fallback;
  } catch {
    return fallback;
  }
}

export function fiftyFifty(question, rng = Math.random) {
  const wrong = question.options.map((_, i) => i).filter((i) => i !== question.correct);
  const hidden = [];
  const shuffled = [...wrong].sort(() => rng() - 0.5);
  hidden.push(shuffled[0], shuffled[1]);
  return { hidden, kept: [0, 1, 2, 3].filter((i) => !hidden.includes(i)) };
}

export function audienceVote(question, hidden = [], rng = Math.random) {
  const total = 100;
  const visible = [0, 1, 2, 3].filter((i) => !hidden.includes(i));
  const weights = visible.map((i) => (i === question.correct ? 40 + Math.floor(rng() * 35) : 3 + Math.floor(rng() * 12)));
  const sum = weights.reduce((a, b) => a + b, 0) || 1;
  const result = [0, 0, 0, 0];
  let assigned = 0;
  visible.forEach((i, idx) => {
    const value = idx === visible.length - 1 ? total - assigned : Math.floor((weights[idx] / sum) * total);
    result[i] = value;
    assigned += value;
  });
  return result;
}

export function friendHint(question, hidden = [], rng = Math.random) {
  const visible = [0, 1, 2, 3].filter((i) => !hidden.includes(i));
  if (rng() < 0.75) return question.correct;
  const wrong = visible.filter((i) => i !== question.correct);
  return wrong.length ? wrong[Math.floor(rng() * wrong.length)] : question.correct;
}

export function parseAnswerIndex(raw) {
  const t = normalizeText(raw);
  if (!t) return null;
  if (/^[1-4]$/.test(t)) return Number(t) - 1;
  if (/^[١-٤]$/.test(t)) return ARABIC_DIGITS.indexOf(t);
  const letters = OPTION_LETTERS.map((l) => normalizeText(l));
  const idx = letters.indexOf(t[0]);
  return idx >= 0 ? idx : null;
}

// ── الرسم ─────────────────────────────────────────────────────

export function drawLadder(level) {
  return MONEY_LADDER.map((amount, i) => {
    const n = i + 1;
    const safe = SAFE_LEVELS.includes(n);
    const marker = n === level ? "▶" : safe ? "🛡️" : " ";
    const label = `${String(n).padStart(2, "0")} ─ 🍪 ${amount}`;
    return n === level ? `*${marker} ${label}*` : `${marker} ${label}`;
  })
    .reverse()
    .join("\n");
}

function questionText(session) {
  const q = session.current;
  const amount = MONEY_LADDER[session.qi] ?? MONEY_LADDER[MONEY_LADDER.length - 1];
  const lifelines = session.lifelines;
  const badge = (used) => (used ? "~~" : "");
  return [
    `> ┃ ⌯💰︙ *السؤال ${session.qi + 1}/15* — الجائزة: 🍪 *${amount} كوكيز*`,
    `> ┃ ⌯❓︙ *${q.q}*`,
    ...q.options.map((opt, i) => {
      if (session.hidden?.includes(i)) return `> ┃ ⌯${ARABIC_DIGITS[i]}︙ ━━ محذوف ━━`;
      return `> ┃ ⌯${ARABIC_DIGITS[i]}︙ ${opt}`;
    }),
    `> ┃ ⌯⏱️︙ 3 دقائق — أجب برقم (1-4) أو الحرف (أ/ب/ج/د)`,
    `> ┃ ⌯🆘︙ مساعدات: ${badge(!lifelines.fifty)}50:50 — .مليون 50${badge(!lifelines.fifty)} | ${badge(!lifelines.friend)}اتصال — .مليون اتصال${badge(!lifelines.friend)} | ${badge(!lifelines.audience)}جمهور — .مليون جمهور${badge(!lifelines.audience)}`,
    `> ┃ ⌯🚪︙ انسحاب مع المبلغ المضمون: .مليون انسحاب`,
  ].join("\n");
}

// ── المؤقت ────────────────────────────────────────────────────

function armQuestionTimer(chatId, conn) {
  const session = getSession(chatId);
  if (!session) return;
  clearTimeout(session.timer);
  session.timer = setTimeout(() => {
    void endRun(chatId, conn, "⏰ انتهى الوقت!", false);
  }, QUESTION_TIME_MS);
  session.timer.unref?.();
}

async function postQuestion(chatId, conn) {
  const session = getSession(chatId);
  if (!session) return;
  await conn.sendMessage(chatId, { text: questionText(session) }).catch(() => {});
  armQuestionTimer(chatId, conn);
}

// ── النهاية والمكافآت ─────────────────────────────────────────

async function endRun(chatId, conn, reasonText, { won = false, walked = false } = {}) {
  const session = getSession(chatId);
  if (!session) return;
  clearTimeout(session.timer);
  disposeSession(chatId);

  const player = session.player;
  const level = session.qi;
  const amount = won ? MONEY_LADDER[level - 1] ?? 0 : walkAmount(level);

  let text;
  if (won) {
    const grant = grantReward(player, {
      xp: 800,
      cookies: amount,
      isGameWin: true,
      source: "game:millionaire",
    });
    recordQuestProgress(player, "game", 1);
    recordGameResult(chatId, player, "millionaire");
    addScore(session, player, CHAMPION_BONUS_POINTS);
    text = [
      `🏆 *مليونير جديد!*`,
      reasonText,
      `👤 @${player.split("@")[0]} أجاب على الأسئلة الـ 15 كلها!`,
      `🍪 الجائزة الكبرى: *${amount} كوكيز* | 🎁 +${grant.xpAdded} XP${formatRewardBadges(grant)}`,
      `> *${IDENTITY.signature}*`,
    ].join("\n");
  } else if (walked) {
    if (amount > 0) {
      grantReward(player, { xp: 60, cookies: amount, isGameWin: false, source: "game:millionaire" });
    }
    text = [
      `🚪 *انسحاب ذكي!*`,
      reasonText,
      `👤 @${player.split("@")[0]} انسحب عند السؤال ${level}.`,
      `🍪 المبلغ المضمون: *${amount} كوكيز*`,
      `> *${IDENTITY.signature}*`,
    ].join("\n");
  } else {
    const correct = session.current;
    const safe = amount;
    if (safe > 0) {
      grantReward(player, { xp: 30, cookies: safe, isGameWin: false, source: "game:millionaire" });
    }
    text = [
      `💔 *إجابة خاطئة!*`,
      reasonText,
      `✅ الإجابة الصحيحة: *${correct.options[correct.correct]}*`,
      `🛡️ @${player.split("@")[0]} يغادر بالمبلغ المضمون: *${safe} كوكيز*`,
      `> *${IDENTITY.signature}*`,
    ].join("\n");
  }

  await conn.sendMessage(chatId, { text, mentions: [player] }).catch(() => {});
  return true;
}

// ── الأوامر ───────────────────────────────────────────────────

const handler = async (m, { conn, text = "" }) => {
  if (!m.isGroup) return m.reply("💰 لعبة *من سيربح المليون* مخصصة للمجموعات!");
  const sub = normalizeText(text).split(" ")[0];
  const session = getSession(m.chat);
  const ours = session?.type === "millionaire";

  if (ours) {
    const canStop = session.player === m.sender || m.isAdmin || m.isOwner;
    if (["ايقاف", "حذف", "الغاء", "انهاء"].includes(sub)) {
      if (!canStop) return m.reply("🛡️ فقط صاحب اللعبة أو المشرف يمكنه الإيقاف.");
      clearTimeout(session.timer);
      disposeSession(m.chat);
      return m.reply("🗑️ تم إلغاء لعبة المليون.");
    }
    if (session.player !== m.sender) return;
    if (["انسحاب", "توقف"].includes(sub)) {
      return endRun(m.chat, conn, `💰 انسحب اللاعب عند السؤال *${session.qi + 1}*.`, { walked: true });
    }
    if (["50", "نصف", "5050"].includes(sub)) {
      if (!session.lifelines.fifty) return m.reply("❌ استخدمت مساعدة 50:50 بالفعل!");
      session.lifelines.fifty = false;
      session.hidden = fiftyFifty(session.current).hidden;
      await conn.sendMessage(m.chat, { text: `✂️ *50:50* — حُذف خياران خاطئان!\n\n${questionText(session)}` }).catch(() => {});
      return;
    }
    if (["اتصال", "صديق"].includes(sub)) {
      if (!session.lifelines.friend) return m.reply("❌ استخدمت مساعدة الاتصال بالفعل!");
      session.lifelines.friend = false;
      const hint = friendHint(session.current, session.hidden || []);
      await conn
        .sendMessage(m.chat, {
          text: `📞 *صديقك يقول:* «أعتقد بقوة أن الإجابة هي *${OPTION_LETTERS[hint]} — ${session.current.options[hint]}*»`,
        })
        .catch(() => {});
      return;
    }
    if (["جمهور", "استفتاء"].includes(sub)) {
      if (!session.lifelines.audience) return m.reply("❌ استخدمت مساعدة الجمهور بالفعل!");
      session.lifelines.audience = false;
      const votes = audienceVote(session.current, session.hidden || []);
      await conn
        .sendMessage(m.chat, {
          text: [
            `📊 *تصويت الجمهور:*`,
            ...votes.map((v, i) => `> ┃ ⌯${ARABIC_DIGITS[i]}︙ ${"▓".repeat(Math.round(v / 5))} ${v}%`),
          ].join("\n"),
        })
        .catch(() => {});
      return;
    }
    return conn.sendMessage(m.chat, { text: questionText(session) }).catch(() => {});
  }

  if (session) {
    return m.reply(`⚠️ توجد لعبة جارية في هذه المحادثة (*${session.type}*). أنهِها أولاً أو انتظر انتهاءها.`);
  }
  for (const store of [global.gameActive, global.xoGames, global.c4Games, global.wordChainGames]) {
    if (store?.[m.chat]) {
      return m.reply("⚠️ توجد لعبة أخرى جارية في هذه المجموعة. أنهِها أولاً.");
    }
  }

  const run = buildRun(loadQuestionBank());
  if (run.length < QUESTION_COUNT) return m.reply("⚠️ بنك الأسئلة غير كافٍ — راجع state/millionaire_questions.json");

  const fresh = startSession(m.chat, {
    type: "millionaire",
    player: m.sender,
    creator: m.sender,
    run,
    qi: 0,
    current: run[0],
    hidden: null,
    lifelines: { fifty: true, friend: true, audience: true },
  });
  if (!fresh) return m.reply("⚠️ توجد لعبة جارية بالفعل.");

  await conn
    .sendMessage(m.chat, {
      text: [
        `💰 *من سيربح المليون* — MUSASHI`,
        `👤 @${m.sender.split("@")[0]} يتسابق على 🍪 *1000 كوكيز*!`,
        `🛡️ ملاذان آمنان: السؤال 5 (🍪 75) والسؤال 10 (🍪 330).`,
        `🆘 ثلاث مساعدات: 50:50، اتصال، جمهور.`,
        `⏱️ 3 دقائق لكل سؤال — بالتوفيق!`,
        `> *${IDENTITY.signature}*`,
      ].join("\n"),
      mentions: [m.sender],
    })
    .catch(() => {});
  await postQuestion(m.chat, conn);
};

handler.before = async (m, { conn }) => {
  const raw = String(m.text || "").trim();
  if (!raw || raw.startsWith(".")) return false;
  const session = getSession(m.chat);
  if (!session || session.type !== "millionaire" || !session.current) return false;
  if (m.sender !== session.player) return false;

  const index = parseAnswerIndex(raw);
  if (index === null) return false;
  if (session.hidden?.includes(index)) return true;

  if (index === session.current.correct) {
    addScore(session, session.player, CORRECT_POINTS);
    grantGameReward(session.player, { xp: 30, cookies: 0, source: "game:millionaire" });
    session.qi += 1;
    session.hidden = null;
    if (session.qi >= session.run.length) {
      return endRun(m.chat, conn, "✅ أجاب على كل الأسئلة!", { won: true });
    }
    session.current = session.run[session.qi];
    await conn
      .sendMessage(m.chat, {
        text: `✅ *إجابة صحيحة!* (+${CORRECT_POINTS} نقطة توكي)\n🧭 ننتقل للسؤال ${session.qi + 1} — الجائزة: 🍪 *${MONEY_LADDER[session.qi]} كوكيز*`,
      })
      .catch(() => {});
    await postQuestion(m.chat, conn);
    return true;
  }

  return endRun(m.chat, conn, "❌ أخطأت في هذا السؤال!", { walked: false, won: false });
};

handler.usage = ["مليون"];
handler.category = "games";
handler.command = ["مليون"];
handler.aliases = ["مليونيرة", "millionaire"];
handler.desc = "من سيربح المليون — 15 سؤالًا بمستويات جوائز وملاذات آمنة ومساعدات (50:50، اتصال، جمهور) وانسحاب؛ النقاط تُحفظ في UltraDB";
export default handler;
