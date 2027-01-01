/**
 * لعبة ختم موساشي: تسلسل أختام عربي يُحفظ ثم يُعاد بالترتيب.
 * المحتوى محلي بالكامل، بلا شبكة وبلا بيانات وهمية.
 */
import { IDENTITY } from "../../core/theme.js";
import { normalizeArabic } from "../../core/normalizeArabic.js";
import { grantReward, formatRewardBadges } from "../../core/samurai.js";
import { recordGameResult } from "../../core/gamestats.js";
import { recordQuestProgress } from "../../core/quests.js";

export const SEALS = Object.freeze(["سيف", "قمر", "تنين", "صقر", "موج", "نجمة", "درع", "ريشة"]);
const START_LENGTH = 3;
const MAX_LENGTH = 6;
const TURN_TIMEOUT_MS = 45_000;
const WIN_XP = 220;
const WIN_MON = 12;

function store() {
  global.sealMemoryGames ??= {};
  return global.sealMemoryGames;
}

export function normalizeSeal(raw) {
  return normalizeArabic(String(raw || "")).replace(/[^ء-ي]/g, "").trim();
}

export function parseSealAnswer(raw) {
  return String(raw || "")
    .split(/[\s،,|/_-]+/)
    .map(normalizeSeal)
    .filter(Boolean);
}

export function buildSealSequence(length, random = Math.random) {
  const size = Math.max(START_LENGTH, Math.min(MAX_LENGTH, Number(length) || START_LENGTH));
  const pool = [...SEALS];
  const out = [];
  while (out.length < size && pool.length) {
    const idx = Math.floor(random() * pool.length);
    out.push(pool.splice(idx, 1)[0]);
  }
  return out;
}

export function sealsMatch(expected, given) {
  if (!Array.isArray(expected) || !Array.isArray(given)) return false;
  if (expected.length !== given.length) return false;
  return expected.every((seal, i) => normalizeSeal(seal) === normalizeSeal(given[i]));
}

function sequenceText(sequence) {
  return sequence.map((seal, i) => `${i + 1}) ${seal}`).join("  ");
}

function armTimer(chatId, conn) {
  const game = store()[chatId];
  if (!game) return;
  clearTimeout(game.timer);
  game.timer = setTimeout(() => {
    const current = store()[chatId];
    if (!current) return;
    delete store()[chatId];
    void conn.sendMessage(chatId, {
      text: `⏰ انتهى وقت ختم موساشي. التسلسل كان: ${sequenceText(current.sequence)}`,
    }).catch(() => {});
  }, TURN_TIMEOUT_MS);
  game.timer.unref?.();
}

function clearGame(chatId) {
  const game = store()[chatId];
  if (game?.timer) clearTimeout(game.timer);
  delete store()[chatId];
}

async function finishWin(m, conn, game) {
  clearGame(m.chat);
  let rewardLine = "الجائزة تُحفظ عند توفر سجل اللاعب.";
  try {
    const grant = grantReward(m.sender, {
      xp: WIN_XP,
      cookies: WIN_MON,
      isGameWin: true,
      source: "game:seal_memory",
    });
    recordQuestProgress(m.sender, "game", 1);
    recordGameResult(m.chat, m.sender, "seal_memory");
    rewardLine = `🏆 اكتمل الختم (+${grant.xpAdded || WIN_XP} XP · 🪙 +${grant.cookiesAdded || WIN_MON} مون${formatRewardBadges(grant) || ""})`;
  } catch {
    // اللعب يبقى صادقاً حتى لو تعذّر حفظ الجائزة.
  }
  await conn.sendMessage(
    m.chat,
    {
      text: [
        `🔏 *اكتمل ختم موساشي*`,
        `آخر تسلسل: ${sequenceText(game.sequence)}`,
        rewardLine,
        `> *${IDENTITY.signature}*`,
      ].join("\n"),
      mentions: [m.sender],
    },
    { quoted: m },
  );
}

const handler = async (m, { conn, text = "" }) => {
  const sub = String(text || "").trim();
  const games = store();

  if (["حذف", "ايقاف", "الغاء", "انهاء"].includes(normalizeSeal(sub) || sub)) {
    const existing = games[m.chat];
    if (!existing) return m.reply("لا توجد جولة ختم موساشي نشطة الآن.");
    if (existing.creator !== m.sender && !m.isAdmin && !m.isOwner) {
      return m.reply("إنهاء الجولة متاح لمن بدأها أو للمشرف.");
    }
    clearGame(m.chat);
    return m.reply("أُنهيت جولة ختم موساشي.");
  }

  if (games[m.chat] && sub) {
    m.text = sub;
    return handler.before(m, { conn });
  }

  if (games[m.chat]) {
    const game = games[m.chat];
    return m.reply(
      `جولة قائمة. أعد الأختام بالترتيب (${game.sequence.length}): ${sequenceText(game.sequence)}\nللإلغاء: *.ختم_موساشي حذف*`,
    );
  }

  const sequence = buildSealSequence(START_LENGTH);
  games[m.chat] = {
    creator: m.sender,
    sequence,
    round: 1,
    timer: null,
  };
  armTimer(m.chat, conn);

  return m.reply([
    `╭─┈─┈─⟞ 🔏 ختم موساشي ⟝─┈─┈─╮`,
    `┃ احفظ الترتيب ثم أعد كتابته.`,
    `┃ ${sequenceText(sequence)}`,
    `┃ الجولة 1 — ${START_LENGTH} أختام — 45 ثانية`,
    `┃ أكمل حتى ${MAX_LENGTH} أختام للفوز بالمون.`,
    `╰─┈─┈─⟞ ⚔️ ⟝─┈─┈─╯`,
    `> مثال الرد: ${sequence.join(" ")}`,
    `> للإلغاء: *.ختم_موساشي حذف*`,
  ].join("\n"));
};

handler.before = async (m, { conn }) => {
  const game = store()[m.chat];
  if (!game || !m.text) return false;

  const raw = String(m.text || "").trim();
  if (!raw || raw.startsWith(".") || raw.startsWith("/") || raw.startsWith("!")) return false;

  const given = parseSealAnswer(raw);
  if (!given.length) return false;
  if (given.some((seal) => !SEALS.map(normalizeSeal).includes(seal))) return false;

  if (!sealsMatch(game.sequence, given)) {
    await m.reply(`الترتيب غير مطابق. أعد المحاولة قبل انتهاء الوقت.\nالطول المطلوب: ${game.sequence.length}`);
    return true;
  }

  if (game.sequence.length >= MAX_LENGTH) {
    await finishWin(m, conn, game);
    return true;
  }

  game.round += 1;
  game.sequence = buildSealSequence(game.sequence.length + 1);
  armTimer(m.chat, conn);
  await conn.sendMessage(
    m.chat,
    {
      text: [
        `✅ ترتيب صحيح.`,
        `الجولة ${game.round}: احفظ ${game.sequence.length} أختام.`,
        sequenceText(game.sequence),
      ].join("\n"),
      mentions: [m.sender],
    },
    { quoted: m },
  );
  return true;
};

handler.command = ["ختم_موساشي"];
handler.usage = ["ختم_موساشي"];
handler.category = "games";
handler.desc = "لعبة ذاكرة محلية: احفظ تسلسل أختام موساشي ثم أعده بالترتيب حتى ستة أختام، مع جائزة مون عند الإكمال";
export default handler;
