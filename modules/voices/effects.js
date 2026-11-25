import { spawn } from "node:child_process";
import { mkdtemp, writeFile, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";

import { getFfmpegBin, IDENTITY } from "../../core/theme.js";

/**
 * 🔱 MUSASHI BOT — مؤثرات صوتية (ffmpeg محلي، بلا أي API)
 * ------------------------------------------------------------
 * ردّ على مقطع صوتي/رسالة صوتية بأحد الأوامر ليعود مقطعاً معدّلاً.
 *
 *  bass · deep · fast · slow · nightcore · reverse · robot · echo
 *  8d · reverb · flanger · tremolo · chorus · pitch · distorted · blown
 *  earrape · fat · squirrel · apulsator · smooth
 */

const EFFECTS = {
  bass: ["-af", "equalizer=f=94:width_type=o:width=2:g=20"],
  deep: ["-af", "asetrate=44100*0.8,atempo=1.25"],
  fast: ["-af", "atempo=1.5"],
  slow: ["-af", "atempo=0.75"],
  nightcore: ["-af", "asetrate=44100*1.25,atempo=0.8"],
  reverse: ["-af", "areverse"],
  robot: ["-af", "vibrato=f=20:d=1,aecho=0.7:0.4:30|60:0.5|0.3"],
  echo: ["-af", "aecho=0.8:0.9:1000:0.3"],
  "8d": ["-af", "apulsator=hz=0.125:amount=1"],
  reverb: ["-af", "aecho=0.8:0.9:1000:0.3,aecho=0.8:0.9:500:0.5"],
  flanger: ["-af", "flanger=delay=0:depth=2:regen=0:width=71:speed=0.5"],
  tremolo: ["-af", "tremolo=f=6:d=0.8"],
  chorus: ["-af", "chorus=0.7:0.9:55:0.4:0.25:2"],
  pitch: ["-af", "asetrate=48000*1.15,atempo=0.87"],
  distorted: ["-af", "acrusher=level_in=8:level_out=18:bits=8:mode=log"],
  blown: ["-af", "acrusher=.1:1:64:0:log"],
  earrape: ["-af", "volume=8"],
  fat: ["-af", "atempo=1.3,asetrate=44100*0.9"],
  squirrel: ["-af", "asetrate=44100*1.4,atempo=0.72"],
  apulsator: ["-af", "apulsator=hz=4"],
  smooth: ["-af", "highpass=f=200,lowpass=f=3000"],
};

const ARABIC_ALIASES = {
  ثقيل: "bass",
  صوت_عميق: "deep",
  سريع: "fast",
  بطيء: "slow",
  نايتكور: "nightcore",
  عكس_صوت: "reverse",
  روبوت: "robot",
  صدى: "echo",
  ثلاثي_الابعاد: "8d",
  ترديد: "reverb",
  فلانجر: "flanger",
  ارتجاف: "tremolo",
  كورس: "chorus",
  طبقة_عالية: "pitch",
  مشوه: "distorted",
  مضخم: "blown",
  صاخب: "earrape",
  سمين: "fat",
  سنجاب: "squirrel",
  نبض: "apulsator",
  ناعم: "smooth",
};

/** يطبّق مؤثراً على بُفَر صوتي ويعيد mp3 */
export async function applyEffect(inputBuffer, effectKey) {
  const key = ARABIC_ALIASES[effectKey] || effectKey;
  const filter = EFFECTS[key];
  if (!filter) throw new Error("❌ مؤثر غير معروف.");

  const ffmpeg = await getFfmpegBin();
  const dir = await mkdtemp(path.join(tmpdir(), "musashi-af-"));
  const input = path.join(dir, "in.bin");
  const output = path.join(dir, "out.mp3");

  try {
    await writeFile(input, inputBuffer);

    await new Promise((resolve, reject) => {
      const proc = spawn(ffmpeg, ["-y", "-hide_banner", "-loglevel", "error", "-i", input, ...filter, "-b:a", "128k", output]);
      let stderr = "";
      proc.stderr.on("data", (d) => (stderr += d.toString()));
      proc.on("error", reject);
      proc.on("close", (code) => (code === 0 ? resolve() : reject(new Error(stderr.slice(-300) || `ffmpeg exit ${code}`))));
    });

    const out = await readFile(output);
    if (out.length < 1024) throw new Error("❌ الناتج الصوتي تالف.");
    return out;
  } finally {
    await rm(dir, { recursive: true, force: true }).catch(() => {});
  }
}

const handler = async (m, { conn, command }) => {
  const cmd = String(command || "").toLowerCase();
  const effectName = ARABIC_ALIASES[cmd] || cmd;

  if (!EFFECTS[effectName]) return;

  const target = m.quoted || m;
  const isAudio = target?.isAudio || /audio|voice/i.test(String(target?.mimetype || ""));

  if (!isAudio) {
    return m.reply(
      `🎧 *${command}*\n\n` +
        `ردّ على رسالة صوتية ثم اكتب:\n> *.${command}*\n\n` +
        `*المؤثرات:* ${Object.keys(ARABIC_ALIASES).join(" · ")}\n\n` +
        `> *${IDENTITY.signature}*`
    );
  }

  try {
    await m.react?.("🎛️");

    const buffer = await target.download?.();
    if (!buffer || buffer.length < 1024) throw new Error("❌ تعذّر قراءة المقطع الصوتي.");

    const result = await applyEffect(Buffer.from(buffer), effectName);

    await conn.sendMessage(
      m.chat,
      { audio: result, mimetype: "audio/mpeg", ptt: false },
      { quoted: m }
    );

    await m.react?.("✅");
  } catch (err) {
        console.error("[MUSASHI][plugins/voices/effects.js] exception", err?.stack || err);
    await m.react?.("❌");
    return m.reply(`╭─┈─┈─⟞ ❌ خطأ ⟝─┈─┈─╮
┃ تعذّر تنفيذ الأمر. حاول مرة أخرى.
╰─┈─┈─⟞ ⚔️ ⟝─┈─┈─╯`);
  }
};

handler.usage = ["ثقيل", "صدى", "روبوت", "بطيء", "سريع", "عكس_صوت", "سنجاب", "ثلاثي_الابعاد"];
handler.category = "voices";
handler.command = Object.keys(ARABIC_ALIASES);
handler.desc = "تطبيق مؤثرات صوتية احترافية على الرسائل الصوتية";

export default handler;

