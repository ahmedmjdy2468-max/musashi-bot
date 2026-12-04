/**
 * 🔱 MUSASHI BOT · modules/games/speed_games.js
 * ألعاب سرعة جماعية بنمط Toki:
 * .مزمار  → أسرع من يكتب الكلمة الظاهرة
 * .دراجه  → سباق: انتظر إشارة الانطلاق ثم اكتب ووش
 * .نينجا  → فك ترتيب الحروف المبعثرة بأسرع وقت
 * .سونيك  → أسرع من يحل العملية الحسابية
 * ثلاث جولات، والفائز بكل جولة يأخذ النقاط.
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
import { webPlayLine, gameLink } from "./../../lib/gamesWeb.js";
import { sendInteractiveCard, openWebviewButton } from "./../../lib/interactive.js";

const ROUNDS = 3;
const ROUND_POINTS = 10;
const GO_WORDS = ["ووش", "يلا", "انطلق"];
const WORDS = [
  "شمندرة", "محبرية", "كهربائية", "معلوماتية", "استكشافية",
  "مغامرة", "شينوبي", "كوناي", "ساموراي", "هاتوري",
  "كاتانا", "برقية", "مكتبة", "شبكة", "طائرة",
];
const SCRAMBLE_WORDS = ["نينجا", "مغامرة", "ساموراي", "شبح", "سيف", "برق", "درع", "سهم"];

const GAMES = {
  "مزمار": { emoji: "🎺", title: "المزمار — أسرع كتابة" },
  "دراجه": { emoji: "🏍️", title: "سباق الدراجات" },
  "نينجا": { emoji: "🥷", title: "النينجا — فك الحروف" },
  "سونيك": { emoji: "🦔", title: "سونيك — حساب سريع" },
};

const GAME_KEYS = Object.keys(GAMES);

function scramble(word) {
  return [...word].sort(() => Math.random() - 0.5).join("");
}

function newRound(session, { conn, chatId }) {
  const meta = GAMES[session.game];
  session.round += 1;
  if (session.round > ROUNDS) {
    return endSpeedGame(chatId, { conn });
  }

  if (session.game === "مزمار") {
    const word = WORDS[Math.floor(Math.random() * WORDS.length)];
    session.answer = word;
    session.phase = "await";
    announce(session, { conn, chatId }, [
      `${meta.emoji} *الجولة ${session.round}/${ROUNDS}*`,
      ``,
      `📝 اكتب هذه الكلمة بأسرع وقت:`,
      ``,
      `*${word}*`,
    ]);
  } else if (session.game === "دراجه") {
    session.answer = null;
    session.phase = "countdown";
    announce(session, { conn, chatId }, [
      `${meta.emoji} *الجولة ${session.round}/${ROUNDS}*`,
      ``,
      `🚦 استعدوا... اكتبوا *ووش* لحظة إشارة الانطلاق!`,
    ]);
    const delay = 2500 + Math.floor(Math.random() * 4000);
    if (session.timer) clearTimeout(session.timer);
    const localChat = chatId;
    const localRound = session.round;
    session.timer = setTimeout(async () => {
      const live = getSession(localChat);
      if (!live || live.game !== "دراجه" || live.round !== localRound) return;
      live.phase = "go";
      live.answer = "ووش";
      live.goAt = Date.now();
      await conn.sendMessage(localChat, { text: `🏁 *انطلق! (GO!)* — أول من يكتب *ووش* يفوز بالجولة!` }).catch(() => {});
    }, delay);
  } else if (session.game === "نينجا") {
    const word = SCRAMBLE_WORDS[Math.floor(Math.random() * SCRAMBLE_WORDS.length)];
    session.answer = word;
    session.phase = "await";
    announce(session, { conn, chatId }, [
      `${meta.emoji} *الجولة ${session.round}/${ROUNDS}*`,
      ``,
      `🔀 فك ترتيب الحروف واكتب الكلمة الصحيحة:`,
      ``,
      `*${scramble(word)}*`,
    ]);
  } else if (session.game === "سونيك") {
    const a = 12 + Math.floor(Math.random() * 88);
    const b = 12 + Math.floor(Math.random() * 88);
    const useMul = Math.random() < 0.35;
    const [x, y] = useMul ? [2 + Math.floor(Math.random() * 9), 2 + Math.floor(Math.random() * 9)] : [a, b];
    session.answer = String(useMul ? x * y : x + y);
    session.phase = "await";
    announce(session, { conn, chatId }, [
      `${meta.emoji} *الجولة ${session.round}/${ROUNDS}*`,
      ``,
      `🧮 احسب بأسرع وقت:`,
      ``,
      `*${x} ${useMul ? "×" : "+"} ${y} = ؟*`,
    ]);
  }
}

function announce(session, { conn, chatId }, lines) {
  const text = [
    ...lines,
    ``,
    renderStandings(session.scores),
    ``,
    `> *${IDENTITY.signature}*`,
  ].join("\n");
  conn.sendMessage(chatId, { text, mentions: sessionMentions(session) }).catch(() => {});
}

function endSpeedGame(chatId, { conn }) {
  const session = getSession(chatId);
  if (!session) return;
  const meta = GAMES[session.game];
  const winner = [...session.scores.entries()].sort((a, b) => b[1] - a[1])[0];
  let rewardText = "";
  const mentions = sessionMentions(session);
  if (winner && winner[1] > 0) {
    const grant = grantGameReward(winner[0], {
      xp: 100,
      cookies: 8,
      isGameWin: true,
      source: `game:speed:${session.game}`,
    });
    rewardText = `\n🏆 الفائز: @${winner[0].split("@")[0]}\n🎁 +${grant.xpAdded || 100} XP | 🍪 +${grant.cookiesAdded || 8} كوكيز${formatRewardBadgesSafe(grant)}`;
  }
  disposeSession(chatId);
  conn
    .sendMessage(chatId, {
      text: [
        `${meta.emoji} *انتهت لعبة ${meta.title}!*`,
        ``,
        `🏅 *الترتيب النهائي:*`,
        renderStandings(session.scores),
        rewardText,
        ``,
        `🔄 للعب من جديد: *.${session.game}*`,
        `> *${IDENTITY.signature}*`,
      ].join("\n"),
      mentions,
    })
    .catch(() => {});
}

const handler = async (m, { conn, command, text = "" }) => {
  const game = String(command || "").trim();
  if (!GAMES[game]) return;
  const sub = normalizeText(text).split(" ")[0];
  const session = getSession(m.chat);

  if (sub === "الغاء" || sub === "حذف") {
    if (!session) return m.reply("🈚 لا توجد لعبة جارية.");
    const name = session.game;
    disposeSession(m.chat);
    return m.reply(`🗑️ تم إلغاء لعبة *${name}*.`);
  }

  if (session) {
    return m.reply(`⚠️ توجد لعبة جارية في هذه المحادثة (*${session.game}*). أنهِها أولاً بـ *.${session.game} الغاء*.`);
  }

  const fresh = startSession(m.chat, { type: "speed", game, round: 0, phase: "idle", scores: new Map() });
  if (!fresh) return m.reply("⚠️ توجد لعبة جارية بالفعل.");
  const sonicWebLink = game === "سونيك" ? gameLink("sonic", m.chat, m.sender, m.pushName) : null;
  await sendInteractiveCard(conn, m.chat, {
      title: `🎮 بدأت ${GAMES[game].title}!`,
      body: `👥 الجميع يقدر يشارك — *${ROUNDS} جولات* وكل جولة *${ROUND_POINTS}* نقاط`,
      fallbackBody: [
        `🎮 *بدأت ${GAMES[game].title}!*`,
        `👥 الجميع يقدر يشارك — *${ROUNDS} جولات* وكل جولة *${ROUND_POINTS}* نقاط`,
        ...(game === "سونيك" && webPlayLine("sonic", m.chat, m.sender, m.pushName) ? [webPlayLine("sonic", m.chat, m.sender, m.pushName).replace("\n", "")] : []),
      ].join("\n"),
      buttons: game === "سونيك" && sonicWebLink ? [openWebviewButton("🎮 افتح سونيك على الويب", sonicWebLink)] : [],
    }).catch(() => {});
  newRound(fresh, { conn, chatId: m.chat });
};

handler.before = async (m, { conn }) => {
  const raw = String(m.text || "").trim();
  if (!raw || raw.startsWith(".")) return false;
  const session = getSession(m.chat);
  if (!session || session.type !== "speed") return false;

  const body = normalizeText(raw);

  if (session.phase === "go" && GO_WORDS.includes(body)) {
    if (session.timer) clearTimeout(session.timer);
    const total = addScore(session, m.sender, ROUND_POINTS);
    const grant = grantGameReward(m.sender, { xp: 30, source: `game:speed:${session.game}` });
    await conn
      .sendMessage(m.chat, {
        text: `🏁 @${m.sender.split("@")[0]} كان الأسرع! (+${ROUND_POINTS} نقاط → *${total}*)\n🎁 +${grant.xpAdded || 30} XP${formatRewardBadgesSafe(grant)}`,
        mentions: [m.sender],
      })
      .catch(() => {});
    newRound(session, { conn, chatId: m.chat });
    return true;
  }

  if (session.phase === "await" && session.answer && body === normalizeText(session.answer)) {
    const total = addScore(session, m.sender, ROUND_POINTS);
    const grant = grantGameReward(m.sender, { xp: 30, source: `game:speed:${session.game}` });
    await conn
      .sendMessage(m.chat, {
        text: `⚡ @${m.sender.split("@")[0]} كان الأسرع! (+${ROUND_POINTS} نقاط → *${total}*)\n🎁 +${grant.xpAdded || 30} XP${formatRewardBadgesSafe(grant)}`,
        mentions: [m.sender],
      })
      .catch(() => {});
    newRound(session, { conn, chatId: m.chat });
    return true;
  }

  return false;
};

handler.usage = GAME_KEYS;
handler.category = "games";
handler.command = GAME_KEYS;
handler.desc = "ألعاب سرعة جماعية بنمط Toki — أسرع لاعب في المحادثة يفوز بالنقاط";
export default handler;
