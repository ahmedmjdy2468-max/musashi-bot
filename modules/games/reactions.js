/**
 * 🔱 MUSASHI BOT · modules/games/reactions.js
 * تفاعلات أنمي متحرّكة موحّدة (تم دمج 7 ملفات مكررة في ملف واحد منظم).
 * تم توسيعها برياكات GIF من Reze-Ai (plugins/gif/reaction.js) عبر api.otakugifs.xyz
 * — نفس المصدَر المستخدم في meowsab الرسمية — مع تحويل GIF→MP4 محلياً بـ FFmpeg.
 */
import axios from "axios";
import { exec } from "child_process";
import { promisify } from "util";
import fs from "fs";
import os from "os";
import path from "path";
import { SPARK_DIVIDER, plainCreditLine } from "../../core/menuStyle.js";
import { IDENTITY } from "../../core/theme.js";
import { ffmpegPath } from "../../lib/ffmpeg-resolver.js";
import { publicArabicFailure } from "../../core/publicCopy.js";

const execAsync = promisify(exec);

/* ── المجموعة الأصلية (nekos.best) — سلوكها كما هو دون تغيير ── */
const REACTIONS = {
  باكا: { endpoint: "baka", text: (a, b) => `@${a} يقول لـ @${b}: باكا! 💢`, self: (a) => `@${a} يقول: باكا! 💢` },
  ابكي: { endpoint: "cry", text: (a, b) => `@${a} يبكي بسبب @${b} 😭`, self: (a) => `@${a} يبكي 😭` },
  ارقص: { endpoint: "dance", text: (a, b) => `@${a} يرقص مع @${b} 💃`, self: (a) => `@${a} يرقص بفرح 💃` },
  مصافحه: { endpoint: "highfive", text: (a, b) => `@${a} يصافح @${b} ✋`, self: (a) => `@${a} يرفع يده للمصافحة ✋` },
  حضن: { endpoint: "hug", text: (a, b) => `@${a} يعانق @${b} بحب 🫂`, self: (a) => `@${a} يرسل عناقاً دافئاً 🫂` },
  ضحك: { endpoint: "laugh", text: (a, b) => `@${a} يضحك مع @${b} 😂`, self: (a) => `@${a} يضحك بصوت عالٍ 😂` },
  صفع: { endpoint: "slap", text: (a, b) => `@${a} يصفع @${b} بقوة! 👋`, self: (a) => `@${a} يصفع نفسه! 👋` },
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

/* ── رياكات GIF المضافة من Reze-Ai (api.otakugifs.xyz) ── */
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

const GIF_API = "https://api.otakugifs.xyz/gif";
/** المضيف الرسمي يعيد شهادة Bunny لا تطابق الاسم؛ نفس الملفات تُخدم على نطاق الشهادة الصحيح. */
const GIF_HOST_REWRITE = Object.freeze({
  "cdn.otakugifs.xyz": "otakugifs.b-cdn.net",
});
const GIF_ALLOWED_HOSTS = new Set(["cdn.otakugifs.xyz", "otakugifs.b-cdn.net"]);

export function reactionKeyFor(command) {
  const entry = REACTIONS_MAP[command];
  if (!entry) return null;
  const keys = Array.isArray(entry) ? entry : [entry];
  return keys[Math.floor(Math.random() * keys.length)];
}

/** يبقي التحميل على HTTPS ويحوّل مضيف الشهادة المكسورة إلى المضيف المطابق لها. */
export function resolveReactionGifUrl(raw) {
  let parsed;
  try { parsed = new URL(String(raw || "")); } catch {
    throw new Error("رابط GIF غير صالح");
  }
  if (parsed.protocol !== "https:") throw new Error("رابط GIF غير آمن");
  if (!GIF_ALLOWED_HOSTS.has(parsed.hostname)) throw new Error("مصدر GIF غير مسموح");
  const mapped = GIF_HOST_REWRITE[parsed.hostname];
  if (mapped) parsed.hostname = mapped;
  return parsed.toString();
}

export async function fetchReactionGifUrl(key) {
  const res = await fetch(`${GIF_API}?reaction=${encodeURIComponent(key)}&format=gif`);
  if (!res.ok) throw new Error(`GIF API ${res.status}`);
  const data = await res.json();
  if (!data?.url) throw new Error("لا يوجد رابط GIF في الرد");
  return resolveReactionGifUrl(data.url);
}

export async function gifToMp4Buffer(gifBuffer) {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "musashi-react-"));
  try {
    const gifPath = path.join(tmp, "r.gif");
    const mp4Path = path.join(tmp, "r.mp4");
    fs.writeFileSync(gifPath, gifBuffer);
    await execAsync(
      `"${ffmpegPath}" -y -i "${gifPath}" -movflags faststart -pix_fmt yuv420p ` +
        `-vf "scale=trunc(iw/2)*2:trunc(ih/2)*2" "${mp4Path}"`,
      { timeout: 60000, maxBuffer: 1024 * 1024 }
    );
    return fs.readFileSync(mp4Path);
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
}

async function sendOtakuReaction(m, { conn, command }) {
  const target = m.mentionedJid?.[0] || m.quoted?.sender;

  if (!target || target === m.sender) {
    return m.reply(
      `${SPARK_DIVIDER}\n` +
        ` | 💞 : رياكة GIF — ${command}\n` +
        ` | ⌨️ : .${command} @شخص\n` +
        ` | ✏️ : منشن الشخص أو رد على رسالته\n` +
        `${SPARK_DIVIDER}\n` +
        `> *${plainCreditLine()}*`
    );
  }

  await m.react?.("⏳");
  try {
    const key = reactionKeyFor(command);
    if (!key) return m.reply(`❌ رياكة غير معروفة: ${command}`);

    const url = await fetchReactionGifUrl(key);
    const gifRes = await fetch(url);
    if (!gifRes.ok) throw new Error(`فشل تحميل GIF (${gifRes.status})`);
    const mp4 = await gifToMp4Buffer(Buffer.from(await gifRes.arrayBuffer()));

    await conn.sendMessage(
      m.chat,
      {
        video: mp4,
        gifPlayback: true,
        mimetype: "video/mp4",
        caption:
          `${SPARK_DIVIDER}\n` +
          ` | 💞 : ${command}\n` +
          ` | 👤 من: @${String(m.sender || "").split("@")[0]}\n` +
          ` | 🎯 إلى: @${String(target).split("@")[0]}\n` +
          `${SPARK_DIVIDER}\n` +
          `> *${plainCreditLine()}*`,
        mentions: [m.sender, target].filter(Boolean),
      },
      { quoted: m }
    );
    await m.react?.("✅");
  } catch (err) {
    await m.react?.("❌");
    return m.reply(
      `❌ تعذّر إرسال الرياكة: ${publicArabicFailure(err, "حاول لاحقاً")}\n> *${plainCreditLine()}*`
    );
  }
}

const handler = async (m, { command, conn }) => {
  if (REACTIONS_MAP[command]) return sendOtakuReaction(m, { conn, command });

  const key = ALIASES[String(command || "").toLowerCase()] || command;
  const spec = REACTIONS[key];
  if (!spec) return m.reply(`❌ رياكة غير معروفة: ${command}`);

  const senderNum = String(m.sender || "").split("@")[0];
  const targetJid = m.mentionedJid?.[0] || m.quoted?.sender || null;
  const targetNum = targetJid ? String(targetJid).split("@")[0] : null;
  const caption = targetNum && targetJid !== m.sender ? spec.text(senderNum, targetNum) : spec.self(senderNum);
  const mentions = [m.sender, ...(targetJid ? [targetJid] : [])];

  try {
    const { data } = await axios.get(`https://nekos.best/api/v2/${spec.endpoint}`, { timeout: 10000 });
    const gifUrl = data?.results?.[0]?.url;
    if (!gifUrl) return m.reply(caption);

    await conn.sendMessage(
      m.chat,
      { video: { url: gifUrl }, gifPlayback: true, caption, mentions },
      { quoted: m }
    );
  } catch {
    return m.reply(caption);
  }
};

handler.command = [...Object.keys(REACTIONS), ...Object.keys(REACTIONS_MAP)];
handler.category = "games";
handler.usage = [...Object.keys(REACTIONS), ...Object.keys(REACTIONS_MAP)];
handler.desc = `تفاعلات أنمي متحركة (حضن، صفع، ضحك، ارقص، ابكي، باكا، مصافحه) + رياكات GIF موسّعة (${Object.keys(REACTIONS_MAP).length} أمراً عبر otakugifs) بجوهرة ${IDENTITY.developerName}`;

export default handler;
