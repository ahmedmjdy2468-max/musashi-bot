/**
 * 🔱 MUSASHI BOT · modules/games/rps.js
 * حجر ورقة مقص بنمط Toki — العب ضد البوت فورًا (.احجار حجر) أو تحدَّ أصدقاءك
 * في المجموعة: كل لاعب يختار بسرّية، وعندما يكمل الاثنين يظهر الفائز.
 */
import { IDENTITY } from "../../core/theme.js";
import {
  startSession,
  getSession,
  disposeSession,
  addScore,
  grantGameReward,
  formatRewardBadgesSafe,
  normalizeText,
} from "./../../lib/tokiEngine.js";

const CHOICES = {
  "حجر": "🪨",
  "ورقه": "📄",
  "مقص": "✂️",
};
const BEATS = { "حجر": "مقص", "مقص": "ورقه", "ورقه": "حجر" };
const WIN_POINTS = 10;
const WIN_XP = 20;

function botChoice() {
  const keys = Object.keys(CHOICES);
  return keys[Math.floor(Math.random() * keys.length)];
}

function outcomeText(playerPick, opponentPick, opponentName) {
  const mine = CHOICES[playerPick];
  const theirs = CHOICES[opponentPick];
  if (playerPick === opponentPick) {
    return `🤝 تعادل! اخترت ${mine} و${opponentName} اختار ${theirs} — جرب مرة ثانية!`;
  }
  if (BEATS[playerPick] === opponentPick) {
    return `🎉 فزت! ${mine} ضد ${theirs} — ${opponentName} اختار ${theirs}`;
  }
  return `💀 خسرت! ${mine} ضد ${theirs} — ${opponentName} اختار ${theirs}`;
}

const handler = async (m, { conn, args = [] }) => {
  const pickWord = normalizeText(args[0] || "");
  const existing = getSession(m.chat);
  const rpsSession = existing && existing.type === "rps" ? existing : null;

  if (CHOICES[pickWord]) {
    if (rpsSession && rpsSession.mode === "duel") {
      if (rpsSession.picks.has(m.sender)) {
        return m.reply("🤫 اخترت بالفعل — انتظر خصمك!");
      }
      rpsSession.picks.set(m.sender, pickWord);
      await m.react("🤫");
      if (rpsSession.picks.size < 2) {
        return conn
          .sendMessage(m.chat, { text: `🤫 @${m.sender.split("@")[0]} اختار بسرّية! باقي لاعب — اكتب *.احجار حجر/ورقه/مقص*`, mentions: [m.sender] })
          .catch(() => {});
      }
      const [[a, pickA], [b, pickB]] = [...rpsSession.picks.entries()];
      let extra;
      if (pickA === pickB) extra = `🤝 تعادل! الاثنان اختارا ${CHOICES[pickA]}`;
      else {
        const aWon = BEATS[pickA] === pickB;
        const winner = aWon ? a : b;
        const winnerPick = aWon ? pickA : pickB;
        const loserPick = aWon ? pickB : pickA;
        const total = addScore(rpsSession, winner, WIN_POINTS);
        const grant = grantGameReward(winner, { xp: WIN_XP, source: "game:rps" });
        extra = `🏆 الفائز: @${winner.split("@")[0]} (${CHOICES[winnerPick]} ضد ${CHOICES[loserPick]})\n🎁 +${WIN_POINTS} نقاط (الإجمالي *${total}*) • +${grant.xpAdded || WIN_XP} XP${formatRewardBadgesSafe(grant)}`;
        addScore(rpsSession, aWon ? b : a, 0);
      }
      await conn
        .sendMessage(m.chat, { text: `${extra}\n\n${IDENTITY.signature}`, mentions: [a, b] })
        .catch(() => {});
      return disposeSession(m.chat);
    }

    const botPick = botChoice();
    const won = BEATS[pickWord] === botPick;
    let extra = outcomeText(pickWord, botPick, "البوت");
    if (won) {
      const session = startSession(m.chat, { type: "rps", mode: "bot", picks: new Map() }) || existing;
      const total = addScore(session, m.sender, WIN_POINTS);
      const grant = grantGameReward(m.sender, { xp: WIN_XP, source: "game:rps" });
      extra += `\n🎁 +${WIN_POINTS} نقطة (الإجمالي *${total}*) • +${grant.xpAdded || WIN_XP} XP${formatRewardBadgesSafe(grant)}`;
      disposeSession(m.chat);
    }
    await m.react(won ? "🎉" : "🪨");
    return m.reply(`${extra}\n\n${IDENTITY.signature}`);
  }

  if (rpsSession && rpsSession.mode === "duel") {
    if (normalizeText(args[0] || "") === "الغاء" || normalizeText(args[0] || "") === "حذف") {
      disposeSession(m.chat);
      return m.reply("🗑️ تم إلغاء لعبة الاحجار.");
    }
    return m.reply("✍️ اختر سلاحك: `.احجار حجر` أو `.احجار ورقه` أو `.احجار مقص`");
  }

  if (!m.isGroup) {
    return m.reply("✍️ الاستخدام: `.احجار حجر` أو `.احجار ورقه` أو `.احجار مقص` — وفي المجموعات اكتب `.احجار` لتحدي الأصدقاء.");
  }

  const session = startSession(m.chat, { type: "rps", mode: "duel", picks: new Map() });
  if (!session) return m.reply("⏳ توجد لعبة أخرى جارية في هذه المحادثة — أكملها أو ألغِها أولًا.");
  addScore(session, m.sender, 0);
  await m.react("✊");
  return conn.sendMessage(
    m.chat,
    {
      text: [
        "✊ *حجر ورقة مقص — تحدي جماعي!*",
        "",
        "👥 أي اثنين يقدرون يلعبون — كل واحد يختار بسرّية",
        "✍️ اختر الآن: `.احجار حجر` • `.احجار ورقه` • `.احجار مقص`",
        "🗑️ للإلغاء: `.احجار الغاء`",
      ].join("\n"),
    },
    { quoted: m }
  );
};

handler.usage = ["احجار"];
handler.category = "games";
handler.command = ["احجار"];
handler.desc = "حجر ورقة مقص — ضد البوت فورًا أو تحدي جماعي باختيار سري لكل لاعب";
export default handler;
