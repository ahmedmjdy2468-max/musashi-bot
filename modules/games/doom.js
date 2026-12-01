/**
 * 🔱 MUSASHI BOT · modules/games/doom.js
 * معركة دوم بنمط Toki — اللاعب ضد البوت أو تحدي صديق (.دوم @منشن).
 * الجميع يلعب من الدردشة مباشرة: اضرب / اطعن / شفاء — والفائز يأخذ XP ونقاط.
 */
import { IDENTITY } from "../../core/theme.js";
import { openWebviewButton, sendInteractiveCard } from "./../../lib/interactive.js";
import { gameLink, getWebLeaderboard } from "./../../lib/gamesWeb.js";
import { sendWebLinkCard } from "./../../lib/webLinkCards.js";
import {
  startSession,
  getSession,
  disposeSession,
  addScore,
  grantGameReward,
  formatRewardBadgesSafe,
  normalizeText,
} from "./../../lib/tokiEngine.js";

const MAX_HP = 100;
const BOT_KEY = "بوت-دوم";

const ACTIONS = {
  "اضرب": { label: "⚔️ ضربة" },
  "اطعن": { label: "🗡️ طعنة" },
  "شفاء": { label: "💚 شفاء" },
};

function hpBar(hp) {
  const clamped = Math.max(0, Math.min(MAX_HP, hp));
  const filled = Math.round((clamped / MAX_HP) * 10);
  return "▰".repeat(filled) + "▱".repeat(10 - filled) + ` ${clamped}/${MAX_HP}`;
}

function battleText(session) {
  const names = session.players.map((jid) =>
    jid === BOT_KEY ? "👹 دوم" : `@${jid.split("@")[0]}`
  );
  return [
    "🔥 *معركة دوم* 🔥",
    `🧑 ${names[0]}`,
    `┃ ${hpBar(session.hp.get(session.players[0]) || 0)}`,
    `👹 ${names[1]}`,
    `┃ ${hpBar(session.hp.get(session.players[1]) || 0)}`,
    "",
    `🎯 دوره الآن: ${session.turn === BOT_KEY ? "👹 دوم" : `@${session.turn.split("@")[0]}`}`,
    "✍️ الأوامر: *اضرب* • *اطعن* • *شفاء*",
    "✍️ للإلغاء: `.دوم الغاء`",
  ].join("\n");
}

async function postBattle(conn, chatId, session, extra = "") {
  await conn
    .sendMessage(chatId, { text: `${battleText(session)}${extra ? `\n\n${extra}` : ""}`, mentions: session.players.filter((j) => j !== BOT_KEY) })
    .catch(() => {});
}

async function finishDoom(conn, chatId, session, winnerJid) {
  const loserKey = winnerJid === BOT_KEY
    ? session.players.find((j) => j !== BOT_KEY)
    : BOT_KEY;
  const winnerName = winnerJid === BOT_KEY ? "👹 دوم" : `@${winnerJid.split("@")[0]}`;
  let extra = `🏆 *${winnerName} فاز بالمعركة!* 🎉`;
  if (winnerJid !== BOT_KEY) {
    const total = addScore(session, winnerJid, 30);
    const grant = grantGameReward(winnerJid, { xp: 100, cookies: 8, source: "game:doom", isGameWin: true });
    extra += `\n🎁 +30 نقطة (الإجمالي *${total}*) • +${grant.xpAdded || 100} XP${formatRewardBadgesSafe(grant)}`;
  } else if (loserKey) {
    extra += "\n💪 حاول مرة أخرى — اكتب `.دوم` لبدء معركة جديدة!";
  }
  await conn
    .sendMessage(chatId, { text: extra, mentions: [winnerJid, loserKey].filter((j) => j && j !== BOT_KEY) })
    .catch(() => {});
  disposeSession(chatId);
}

function botStrike(session, chatId, conn) {
  const target = session.players.find((j) => j !== BOT_KEY);
  if (!target) return;
  const dmg = 8 + Math.floor(Math.random() * 13);
  const hp = Math.max(0, (session.hp.get(target) || 0) - dmg);
  session.hp.set(target, hp);
  if (hp <= 0) {
    finishDoom(conn, chatId, session, BOT_KEY);
    return;
  }
  session.turn = target;
  postBattle(conn, chatId, session, `👹 دوم ردّ بالضرب! (-${dmg} ❤️)`);
}

function duelStrike(session, chatId, conn, attackerJid, dmg, label) {
  const defender = session.players.find((j) => j !== attackerJid);
  if (!defender) return false;
  const hp = Math.max(0, (session.hp.get(defender) || 0) - dmg);
  session.hp.set(defender, hp);
  if (hp <= 0) {
    finishDoom(conn, chatId, session, attackerJid);
    return true;
  }
  session.turn = defender;
  postBattle(conn, chatId, session, `${label} على @${defender.split("@")[0]}! (-${dmg} ❤️)`);
  return true;
}

async function sendDoomGameCard(m, conn) {
  const link = gameLink("doom", m.chat, m.sender, m.pushName);
  const body = [
    "🔥 *DOOM MAZE 3D* 🔥",
    "🧟 متاهة ثلاثية الأبعاد كاملة تفتح داخل واتساب نفسه!",
    "",
    "🎮 تحرّك بالأسهم على الشاشة (أو WASD)",
    "🔫 3 أسلحة: مسمار • رشاش • صاروخ",
    "💀 اقتل كل الوحوش لتنتقل للفل التالي",
    "🧡 صحة 100 • ذخيرة + تعبئة • نقاط و XP ولفلات",
    "🏆 نتيجتك تُسجّل تلقائيًا في لوحة نقاط هذه المحادثة",
    "",
    "✍️ معركة نصية: `.دوم بوت` • تحدي صديق: `.دوم @منشن` • النقاط: `.دوم نقاط`",
  ].join("\n");
  try {
    await sendInteractiveCard(
      conn,
      m.chat,
      {
        title: "🔥 DOOM MAZE 3D",
        body,
        footer: "MUSASHI BOT • BY AHMED MAGDI",
        buttons: link ? [openWebviewButton("🎮 افتح للعب", link)] : [],
      },
      m
    );
  } catch {
    await m.reply(body);
  }
  if (link && !String(m.chat || "").endsWith("@g.us")) {
    void sendWebLinkCard(conn, m.chat, "doom", link, { quoted: m }).catch(() => {});
  }
}

const handler = async (m, { conn, args = [] }) => {
  const sub = normalizeText(args[0] || "");
  if (sub === "نقاط" || sub === "النقاط") {
    const board = getWebLeaderboard("doom", m.chat);
    return m.reply(board || "🏆 لا توجد نتائج مسجّلة بعد — العب الآن عبر `.دوم`!");
  }

  const existing = getSession(m.chat);
  if (existing && existing.type === "doom") {
    if (sub === "الغاء" || sub === "حذف") {
      disposeSession(m.chat);
      return m.reply("🗑️ تم إلغاء معركة دوم.");
    }
    return m.reply("⚔️ توجد معركة جارية بالفعل — تابع الأوامر: *اضرب* • *اطعن* • *شفاء*");
  }

  const mention = Array.isArray(m.mentionedJid) && m.mentionedJid[0] !== m.sender ? m.mentionedJid[0] : null;
  if (!mention && sub !== "بوت") {
    await m.react("🔥");
    return sendDoomGameCard(m, conn);
  }

  const vsBot = !mention;
  const session = startSession(m.chat, {
    type: "doom",
    mode: vsBot ? "bot" : "duel",
    players: vsBot ? [m.sender, BOT_KEY] : [m.sender, mention],
    hp: new Map(),
    turn: m.sender,
  });
  if (!session) return m.reply("⏳ توجد لعبة أخرى جارية في هذه المحادثة — أكملها أو ألغِها أولًا.");

  for (const p of session.players) session.hp.set(p, MAX_HP);

  if (session.mode === "duel") {
    addScore(session, m.sender, 0);
    addScore(session, mention, 0);
    await m.react("⚔️");
    return postBattle(conn, m.chat, session, `🔔 @${mention.split("@")[0]} تم تحديك! ابدأوا المعركة — أول ضربة لـ @${m.sender.split("@")[0]}`);
  }
  await m.react("🔥");
  return postBattle(conn, m.chat, session, "✍️ هجومك الأول: اكتب *اضرب* أو *اطعن* أو *شفاء*");
};

handler.before = async (m, { conn }) => {
  const raw = String(m.text || "").trim();
  if (!raw || raw.startsWith(".")) return false;
  const session = getSession(m.chat);
  if (!session || session.type !== "doom") return false;

  const action = normalizeText(raw);
  if (!ACTIONS[action]) return false;
  if (session.turn !== m.sender) {
    await m.react?.("⏳").catch(() => {});
    return true;
  }

  if (action === "اضرب") {
    const dmg = 12 + Math.floor(Math.random() * 17);
    if (session.mode === "bot") {
      const hp = Math.max(0, (session.hp.get(BOT_KEY) || 0) - dmg);
      session.hp.set(BOT_KEY, hp);
      if (hp <= 0) return finishDoom(conn, m.chat, session, m.sender), true;
      session.turn = BOT_KEY;
      await postBattle(conn, m.chat, session, `⚔️ ضربة قوية! (-${dmg} ❤️)`);
      setTimeout(() => {
        const live = getSession(m.chat);
        if (live && live === session && live.turn === BOT_KEY) botStrike(live, m.chat, conn);
      }, 1500);
      return true;
    }
    return duelStrike(session, m.chat, conn, m.sender, dmg, "⚔️ ضربة");
  }

  if (action === "اطعن") {
    const missed = Math.random() < 0.4;
    if (missed) {
      if (session.mode === "bot") {
        session.turn = BOT_KEY;
        await postBattle(conn, m.chat, session, "💨 الطعنة أخفقت!");
        setTimeout(() => {
          const live = getSession(m.chat);
          if (live && live === session && live.turn === BOT_KEY) botStrike(live, m.chat, conn);
        }, 1500);
        return true;
      }
      session.turn = session.players.find((j) => j !== m.sender);
      await postBattle(conn, m.chat, session, "💨 الطعنة أخفقت!");
      return true;
    }
    const dmg = 18 + Math.floor(Math.random() * 23);
    if (session.mode === "bot") {
      const hp = Math.max(0, (session.hp.get(BOT_KEY) || 0) - dmg);
      session.hp.set(BOT_KEY, hp);
      if (hp <= 0) return finishDoom(conn, m.chat, session, m.sender), true;
      session.turn = BOT_KEY;
      await postBattle(conn, m.chat, session, `🗡️ طعنة قاتلة! (-${dmg} ❤️)`);
      setTimeout(() => {
        const live = getSession(m.chat);
        if (live && live === session && live.turn === BOT_KEY) botStrike(live, m.chat, conn);
      }, 1500);
      return true;
    }
    return duelStrike(session, m.chat, conn, m.sender, dmg, "🗡️ طعنة");
  }

  const before = session.hp.get(m.sender) || 0;
  const heal = Math.min(MAX_HP, before + 15);
  session.hp.set(m.sender, heal);
  if (session.mode === "bot") {
    session.turn = BOT_KEY;
    await postBattle(conn, m.chat, session, `💚 استعدت ${heal - before} نقطة صحة... لكن انتبه!`);
    setTimeout(() => {
      const live = getSession(m.chat);
      if (live && live === session && live.turn === BOT_KEY) botStrike(live, m.chat, conn);
    }, 1500);
    return true;
  }
  session.turn = session.players.find((j) => j !== m.sender);
  await postBattle(conn, m.chat, session, "💚 تعافيت قليلًا!");
  return true;
};

handler.usage = ["دوم"];
handler.category = "games";
handler.command = ["دوم"];
handler.desc = "لعبة دوم ثلاثية الأبعاد (DOOM MAZE 3D) تفتح داخل واتساب بزر «افتح للعب» — أو معركة نصية ضد البوت (.دوم بوت) وتحدي صديق (.دوم @منشن) ولوحة نقاط (.دوم نقاط)";
export default handler;
