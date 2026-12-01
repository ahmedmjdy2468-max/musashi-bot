/**
 * 🔱 MUSASHI BOT · modules/games/rexgame.js
 * سباق ريكس بنمط Toki — 6 عقبات متتالية: قفز فوق الشوكران وانحنِ تحت الطيور.
 * أي أحد يشارك بكتابة الحركة الصحيحة في الدردشة، ومن يفقد قلوبه الثلاثة يُقصى.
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

const OBSTACLES = [
  { emoji: "🌵", kind: "شوكة", action: "قفز", hint: "قفز" },
  { emoji: "🦅", kind: "طائر", action: "انحن", hint: "انحن" },
  { emoji: "🪨", kind: "صخرة", action: "قفز", hint: "قفز" },
  { emoji: "🐝", kind: "نحلة", action: "انحن", hint: "انحن" },
  { emoji: "🌊", kind: "موجة", action: "قفز", hint: "قفز" },
  { emoji: "🗿", kind: "تمثال", action: "قفز", hint: "قفز" },
];

const OBSTACLE_POINTS = 5;
const OBSTACLE_XP = 10;
const START_HEARTS = 3;
const OBSTACLE_TIME_MS = 10_000;
const WINNER_XP = 80;
const WINNER_COOKIES = 6;

function heartsBar(hearts) {
  return "❤️".repeat(hearts) + "🖤".repeat(Math.max(0, START_HEARTS - hearts));
}

function obstacleText(session) {
  const obstacle = OBSTACLES[session.round];
  const alive = [...session.hearts.entries()].filter(([, h]) => h > 0);
  const lines = [
    `🦖 *سباق ريكس* — عقبة ${session.round + 1}/${OBSTACLES.length}`,
    "",
    `${obstacle.emoji} ظهرت ${obstacle.kind}! اكتب *${obstacle.hint}* بسرعة!`,
    "",
    alive.length
      ? alive.map(([jid, h]) => `@${jid.split("@")[0]} ${heartsBar(h)}`).join("\n")
      : "_لا يوجد لاعبون أحياء._",
  ];
  return lines.join("\n");
}

async function postObstacle(conn, chatId, session) {
  await conn
    .sendMessage(chatId, { text: obstacleText(session), mentions: sessionMentions(session) })
    .catch(() => {});
}

function startObstacleTimer(chatId, session, conn) {
  if (session.timer) clearTimeout(session.timer);
  session.timer = setTimeout(() => {
    const live = getSession(chatId);
    if (!live || live !== session) return;
    nextObstacle(chatId, live, conn, "⏰ انتهى الوقت — لا أحد تفادى العقبة!");
  }, OBSTACLE_TIME_MS);
}

function nextObstacle(chatId, session, conn, note = "") {
  session.round += 1;
  if (session.round >= OBSTACLES.length) return endRex(conn, chatId, session);
  startObstacleTimer(chatId, session, conn);
  return postObstacle(conn, chatId, session).then(() => {
    if (note) conn.sendMessage(chatId, { text: note }).catch(() => {});
  });
}

async function endRex(conn, chatId, session) {
  const top = [...session.scores.entries()].sort((a, b) => b[1] - a[1])[0];
  let extra = "";
  if (top && top[1] > 0) {
    const grant = grantGameReward(top[0], { xp: WINNER_XP, cookies: WINNER_COOKIES, source: "game:rex", isGameWin: true });
    extra = `\n\n🏆 البطل: @${top[0].split("@")[0]} 🎉\n🎁 +${grant.xpAdded || WINNER_XP} XP${formatRewardBadgesSafe(grant)}`;
  }
  await conn
    .sendMessage(chatId, {
      text: `🏁 *انتهى سباق ريكس!*\n\n${renderStandings(session.scores)}${extra}\n\n${IDENTITY.signature}`,
      mentions: sessionMentions(session),
    })
    .catch(() => {});
  disposeSession(chatId);
}

const handler = async (m, { conn, args = [] }) => {
  if (getSession(m.chat) && getSession(m.chat)?.type === "rex") {
    if (normalizeText(args[0] || "") === "الغاء" || normalizeText(args[0] || "") === "حذف") {
      disposeSession(m.chat);
      return m.reply("🗑️ تم إلغاء سباق ريكس.");
    }
    return m.reply("🦖 السباق جارٍ بالفعل — تفادَ العقبات: *قفز* أو *انحن*");
  }

  const session = startSession(m.chat, {
    type: "rex",
    round: 0,
    hearts: new Map(),
    timer: null,
  });
  if (!session) return m.reply("⏳ توجد لعبة أخرى جارية في هذه المحادثة — أكملها أو ألغِها أولًا.");

  session.hearts.set(m.sender, START_HEARTS);
  addScore(session, m.sender, 0);
  await m.react("🦖");
  await conn
    .sendMessage(m.chat, {
      text: `🦖 *سباق ريكس انطلق!*\n👥 أي أحد يشارك — اكتب الحركة الصحيحة أمام كل عقبة\n❤️ لكل لاعب ${START_HEARTS} قلوب فقط`,
      mentions: [m.sender],
    })
    .catch(() => {});
  startObstacleTimer(m.chat, session, conn);
  return postObstacle(conn, m.chat, session);
};

handler.before = async (m, { conn }) => {
  const raw = String(m.text || "").trim();
  if (!raw || raw.startsWith(".")) return false;
  const session = getSession(m.chat);
  if (!session || session.type !== "rex") return false;

  const body = normalizeText(raw);
  const obstacle = OBSTACLES[session.round];
  if (!obstacle) return false;
  if (body !== "قفز" && body !== "انحن") return false;

  const hearts = session.hearts.get(m.sender);
  if (hearts === undefined) {
    session.hearts.set(m.sender, START_HEARTS);
  }
  const currentHearts = session.hearts.get(m.sender) ?? START_HEARTS;
  if (currentHearts <= 0) {
    await m.react?.("👻").catch(() => {});
    return true;
  }

  if (body === obstacle.action) {
    const total = addScore(session, m.sender, OBSTACLE_POINTS);
    const grant = grantGameReward(m.sender, { xp: OBSTACLE_XP, source: "game:rex" });
    await conn
      .sendMessage(m.chat, {
        text: `✅ @${m.sender.split("@")[0]} تفادى ${obstacle.kind}! (+${OBSTACLE_POINTS} نقاط → *${total}*)\n🎁 +${grant.xpAdded || OBSTACLE_XP} XP${formatRewardBadgesSafe(grant)}`,
        mentions: [m.sender],
      })
      .catch(() => {});
    nextObstacle(m.chat, session, conn);
    return true;
  }

  const left = currentHearts - 1;
  session.hearts.set(m.sender, left);
  if (left <= 0) {
    await conn
      .sendMessage(m.chat, { text: `💀 @${m.sender.split("@")[0]} خرج من السباق!`, mentions: [m.sender] })
      .catch(() => {});
    const alive = [...session.hearts.entries()].filter(([, h]) => h > 0);
    if (!alive.length) return endRex(conn, m.chat, session), true;
    return true;
  }
  await m.react?.("💔").catch(() => {});
  return true;
};

handler.usage = ["ريكس"];
handler.category = "games";
handler.command = ["ريكس"];
handler.desc = "سباق ريكس — 6 عقبات، قفز أو انحنِ بأسرع وقت، 3 قلوب لكل لاعب والأخطاء تكلّفك قلبًا";
export default handler;
