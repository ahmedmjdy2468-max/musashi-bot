/**
 * 🔱 MUSASHI BOT · modules/games/hirban.js
 * لعبة هربان (شبح Toki) — شبكة 4×4 من الإيموجي وواحد منها شبح 👻.
 * أول من يكتب رقم خانة الشبح يفوز بالنقاط — والجولة التالية بشبكة جديدة.
 */
import { IDENTITY } from "../../core/theme.js";
import {
  startSession,
  getSession,
  disposeSession,
  addScore,
  grantGameReward,
  formatRewardBadgesSafe,
  sessionMentions,
  normalizeText,
} from "./../../lib/tokiEngine.js";

const SIZE = 16;
const FACE_EMOJIS = ["👤", "🐼", "🐸", "🦊", "🐵", "🐯", "🐨", "🐷", "🐺", "🦁", "🐮", "🐹", "🐰", "🐻", "🐔", "🐧"];
const ROUND_POINTS = 10;
const ROUND_XP = 25;
const ROUNDS = 3;

function pick(arr) {
  return arr[Math.floor(Math.random() * arr.length)];
}

function buildGrid() {
  const cells = [];
  for (let i = 0; i < SIZE; i++) cells.push(pick(FACE_EMOJIS));
  cells[Math.floor(Math.random() * SIZE)] = "👻";
  return cells;
}

function newGrid(session) {
  session.grid = buildGrid();
  session.ghostIndex = session.grid.indexOf("👻");
}

function gridText(session) {
  const rows = [];
  for (let r = 0; r < 4; r++) {
    const cells = [];
    for (let c = 0; c < 4; c++) {
      const idx = r * 4 + c;
      cells.push(`${idx + 1}${session.grid[idx]}`);
    }
    rows.push(cells.join(" "));
  }
  return rows.join("\n");
}

async function postGrid(conn, chatId, session) {
  await conn
    .sendMessage(chatId, {
      text: [
        `👻 *لعبة هربان* — جولة ${session.round}/${ROUNDS}`,
        "",
        gridText(session),
        "",
        "✍️ الشبح 👻 مختفي بينهم — اكتب *رقم الخانة* اللي فيه الشبح بأسرع وقت!",
      ].join("\n"),
    })
    .catch(() => {});
}

async function endHirban(conn, chatId, session) {
  const top = [...session.scores.entries()].sort((a, b) => b[1] - a[1])[0];
  let extra = "";
  if (top && top[1] > 0) {
    const grant = grantGameReward(top[0], { xp: 80, cookies: 5, source: "game:hirban", isGameWin: true });
    extra = `\n\n🏆 البطل: @${top[0].split("@")[0]} 🎉\n🎁 +${grant.xpAdded || 80} XP${formatRewardBadgesSafe(grant)}`;
  }
  await conn
    .sendMessage(chatId, {
      text: `🏁 *انتهت لعبة هربان!*\n\nالنقاط: ${[...session.scores.entries()].map(([jid, p]) => `@${jid.split("@")[0]} — *${p}*`).join(" • ") || "لا أحد"}${extra}\n\n${IDENTITY.signature}`,
      mentions: sessionMentions(session),
    })
    .catch(() => {});
  disposeSession(chatId);
}

const handler = async (m, { conn, args = [] }) => {
  if (getSession(m.chat) && getSession(m.chat)?.type === "hirban") {
    if (normalizeText(args[0] || "") === "الغاء" || normalizeText(args[0] || "") === "حذف") {
      disposeSession(m.chat);
      return m.reply("🗑️ تم إلغاء لعبة هربان.");
    }
    return m.reply("👻 اللعبة جارية — اكتب رقم الخانة اللي فيه الشبح!");
  }

  const session = startSession(m.chat, { type: "hirban", round: 1, grid: [] });
  if (!session) return m.reply("⏳ توجد لعبة أخرى جارية في هذه المحادثة — أكملها أو ألغِها أولًا.");
  newGrid(session);
  await m.react("👻");
  return postGrid(conn, m.chat, session);
};

handler.before = async (m, { conn }) => {
  const raw = String(m.text || "").trim();
  if (!raw || raw.startsWith(".")) return false;
  const session = getSession(m.chat);
  if (!session || session.type !== "hirban") return false;

  if (normalizeText(raw) === "انضم" || normalizeText(raw) === "انضمام") {
    if (!session.scores.has(m.sender)) {
      session.scores.set(m.sender, 0);
      await conn
        .sendMessage(m.chat, { text: `👻 @${m.sender.split("@")[0]} انضم للصيد!`, mentions: [m.sender] })
        .catch(() => {});
    }
    return true;
  }

  if (!/^\s*(1[0-6]|[1-9])\s*$/u.test(raw)) return false;
  const guess = Number(raw.trim());

  if (guess === session.ghostIndex + 1) {
    const total = addScore(session, m.sender, ROUND_POINTS);
    const grant = grantGameReward(m.sender, { xp: ROUND_XP, source: "game:hirban" });
    await conn
      .sendMessage(m.chat, {
        text: `🎉 @${m.sender.split("@")[0]} مسك الشبح! (+${ROUND_POINTS} نقاط → *${total}*)\n🎁 +${grant.xpAdded || ROUND_XP} XP${formatRewardBadgesSafe(grant)}`,
        mentions: [m.sender],
      })
      .catch(() => {});
    if (session.round >= ROUNDS) return endHirban(conn, m.chat, session), true;
    session.round += 1;
    newGrid(session);
    return postGrid(conn, m.chat, session), true;
  }

  await m.react?.("❌").catch(() => {});
  return true;
};

handler.usage = ["هربان"];
handler.category = "games";
handler.command = ["هربان"];
handler.desc = "لعبة هربان — شبكة إيموجي وواحد منها شبح 👻، أول من يكتب رقم خانته يفوز (الشبح يتنقل 3 جولات)";
export default handler;
