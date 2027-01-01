/**
 * تفاعلات موساشي النصية. جلب GIF من واجهات غير رسمية أُوقف.
 */
import { SPARK_DIVIDER, plainCreditLine } from "../../core/menuStyle.js";
import { IDENTITY } from "../../core/theme.js";

const REACTIONS = {
  باكا: { text: "يقول للعضو المشار إليه: باكا!", self: "يقول: باكا!" },
  ابكي: { text: "يبكي بسبب العضو المشار إليه", self: "يبكي" },
  ارقص: { text: "يرقص مع العضو المشار إليه", self: "يرقص بفرح" },
  مصافحه: { text: "يصافح العضو المشار إليه", self: "يرفع يده للمصافحة" },
  حضن: { text: "يعانق العضو المشار إليه", self: "يرسل عناقاً دافئاً" },
  ضحك: { text: "يضحك مع العضو المشار إليه", self: "يضحك بصوت عالٍ" },
  صفع: { text: "يصفع العضو المشار إليه بقوة!", self: "يصفع نفسه!" },
};

const ALIASES = {
  baka: "باكا",
  cry: "ابكي",
  dance: "ارقص",
  highfive: "مصافحه",
  hug: "حضن",
  laugh: "ضحك",
  slap: "صفع",
};

export const REACTIONS_MAP = {
  بوسة: "airkiss",
  غضب: "angrystare",
  عض: "bite",
  لسان: "bleh",
  خجل: ["blush", "shy"],
  سلام: "brofist",
  احتفال: "celebrate",
  نخب: "cheers",
  تصفيق: ["clap", "slowclap"],
  ارتباك: "confused",
  كول: "cool",
  عياط: "cry",
  رقص: "dance",
  لعاب: "drool",
  شرير: "evillaugh",
  كف: "facepalm",
  ايد: "handhold",
  سعادة: "happy",
  هيدبانج: "headbang",
  هاه: "huh",
  حب: "love",
  توتر: "nervous",
  رفض: "no",
  احتضان: "nuzzle",
  دلع: "nyah",
  بطح: "pat",
  تطلع: "peek",
  قرصة: "pinch",
  نكز: "poke",
  عبووس: "pout",
  لكمية: "punch",
  تقلب: "roll",
  جري: "run",
  حزن: "sad",
  خوف: "scared",
  صياح: "shout",
  كتف: "shrug",
  تنهيدة: "sigh",
  غناء: "sing",
  رشفة: "sip",
  نوم: "sleep",
  ابتسامة: "smile",
  تعجرف: "smug",
  عطسة: "sneeze",
  اعتذار: "sorry",
  تحديق: "stare",
  توقف: "stop",
  مفاجأة: "surprised",
  عرق: "sweat",
  تحية: "thumbsup",
  دغدغة: "tickle",
  تعب: "tired",
  تلويح: "wave",
  غمزة: "wink",
  واو: "woah",
  تثاؤب: "yawn",
  ياي: "yay",
  موافقة: "yes",
};

export function reactionKeyFor(command) {
  const entry = REACTIONS_MAP[command];
  if (!entry) return null;
  const keys = Array.isArray(entry) ? entry : [entry];
  return keys[Math.floor(Math.random() * keys.length)];
}

/** جلب GIF من مصدر غير رسمي أُوقف. */
export async function fetchReactionGifUrl() {
  throw new Error("جلب رياكات GIF من مصدر غير رسمي غير متاح");
}

export function resolveReactionGifUrl() {
  throw new Error("مصدر GIF غير رسمي غير متاح");
}

export async function gifToMp4Buffer() {
  throw new Error("تحويل GIF غير الرسمي غير متاح");
}

function reactionLine(command, hasTarget) {
  const spec = REACTIONS[ALIASES[String(command || "").toLowerCase()] || command];
  if (spec) return hasTarget ? spec.text : spec.self;
  return hasTarget ? `يرسل تفاعل «${command}» إلى العضو المشار إليه` : `يرسل تفاعل «${command}»`;
}

async function sendTextReaction(m, conn, command, { requireTarget = false } = {}) {
  const target = m.mentionedJid?.[0] || m.quoted?.sender || null;
  if (requireTarget && (!target || target === m.sender)) {
    return m.reply(
      `${SPARK_DIVIDER}\n` +
        ` | 💞 : تفاعل — ${command}\n` +
        ` | ⌨️ : .${command} @شخص\n` +
        ` | ✏️ : منشن الشخص أو رد على رسالته\n` +
        ` | البوت لا يجلب GIF من مصدر غير رسمي.\n` +
        `${SPARK_DIVIDER}\n` +
        `> *${plainCreditLine()}*`,
    );
  }

  const hasTarget = Boolean(target && target !== m.sender);
  const mentions = [m.sender, ...(hasTarget ? [target] : [])].filter(Boolean);
  await conn.sendMessage(
    m.chat,
    {
      text:
        `${SPARK_DIVIDER}\n` +
        ` | 💞 : ${command}\n` +
        ` | ${reactionLine(command, hasTarget)}\n` +
        ` | التفاعل نصي. لا يُجلب GIF من مصدر غير رسمي.\n` +
        `${SPARK_DIVIDER}\n` +
        `> *${plainCreditLine()}*`,
      mentions,
    },
    { quoted: m },
  );
}

const handler = async (m, { command, conn }) => {
  if (REACTIONS_MAP[command]) return sendTextReaction(m, conn, command, { requireTarget: true });

  const key = ALIASES[String(command || "").toLowerCase()] || command;
  if (!REACTIONS[key]) return m.reply(`❌ رياكة غير معروفة: ${command}`);
  return sendTextReaction(m, conn, key);
};

handler.command = [...Object.keys(REACTIONS), ...Object.keys(REACTIONS_MAP)];
handler.category = "games";
handler.usage = [...Object.keys(REACTIONS), ...Object.keys(REACTIONS_MAP)];
handler.desc = `تفاعلات نصية صادقة (حضن، صفع، ضحك، ارقص، ابكي، باكا، مصافحه) + تفاعلات موسّعة (${Object.keys(REACTIONS_MAP).length} أمراً) بلا جلب GIF غير رسمي — ${IDENTITY.developerName}`;

export default handler;
