/* Al-Jin · modules/sticker/voicenote.js
 * .صوتي — أوامر الصوت الذكية:
 *  · رد على فيديو        → ملصق صوتي (ستيكر متحرك + صوت)
 *  · رد على ملصق         → يطلب منك إرسال صوت/فيديو لدمجه مع الملصق
 *  · رد على صوت/فيديو (بعد ملصق) → ملصق صوتي بصورة الملصق
 *  · رد على صوت فقط      → رسالة صوتية (ptt)
 */
import { exec } from "child_process";
import { promisify } from "util";
import fs from "fs";
import path from "path";
import os from "os";
import { SPARK_DIVIDER, plainCreditLine } from "../../core/menuStyle.js";
import { IDENTITY } from "../../core/theme.js";
import { ffmpegPath } from "../../lib/ffmpeg-resolver.js";
import { publicArabicFailure } from "../../core/publicCopy.js";
import {
  videoToSoundStickerParts,
  animateStickerForSound,
  extractAudioOgg,
  sendSoundStickerWithFallback,
  sendNativeSoundSticker,
  hasNativeSoundSticker,
  SoundStickerError,
} from "../../lib/soundSticker.js";

const execAsync = promisify(exec);
const PENDING_TTL = 120000;

/* حالة دمج ملصق + صوت: `${chat}:${sender}` → { stickerBuffer, expires } */
const pendingSound = new Map();

function pendingKey(m) {
  return `${m.chat || ""}:${m.sender || ""}`;
}

function takePending(m) {
  const key = pendingKey(m);
  const entry = pendingSound.get(key);
  if (!entry) return null;
  if (Date.now() > entry.expires) {
    pendingSound.delete(key);
    return null;
  }
  pendingSound.delete(key);
  return entry;
}

async function toVoiceNote(m, conn, q) {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "musashi-voice-"));
  try {
    const inputBuffer = await q.download();
    const ext = q.mimetype?.includes("video") ? "mp4" : "m4a";
    const inputPath = path.join(tmp, `input.${ext}`);
    const outputPath = path.join(tmp, "voice.opus");
    fs.writeFileSync(inputPath, inputBuffer);

    await execAsync(
      `"${ffmpegPath}" -i "${inputPath}" -vn -ac 1 -ar 16000 -c:a libopus -b:a 48k "${outputPath}" -y`,
      { timeout: 120000, maxBuffer: 1024 * 1024 }
    );

    const voice = fs.readFileSync(outputPath);
    await m.react?.("✅");
    await conn.sendMessage(
      m.chat,
      { audio: voice, mimetype: "audio/ogg; codecs=opus", ptt: true },
      { quoted: m }
    );
    return m.reply(
      `🎙️ تم إنشاء الملف الصوتي بنجاح\n> *${plainCreditLine()}*`
    );
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
}

async function toSoundSticker(m, { conn, bot }, { stickerWebp, audioSource, audioExt }) {
  if (hasNativeSoundSticker(conn)) {
    try {
      await sendNativeSoundSticker(conn, m.chat, {
        file: stickerWebp,
        audio: audioSource,
        pack: IDENTITY?.botName,
        author: IDENTITY?.developerName,
        m,
      });
      await m.react?.("\u2705");
      return m.reply(soundStickerReply({ mode: "native_sound_sticker" }));
    } catch (nativeErr) {
      console.error("[MUSASHI][voicenote] native Sticker failed, using local pipeline", nativeErr?.stack || nativeErr);
    }
  }
  const audioOgg = await extractAudioOgg(audioSource, audioExt);
  const visual = await animateStickerForSound(stickerWebp);
  if (audioOgg == null) {
    await sendSoundStickerWithFallback(conn, m.chat, {
      stickerWebp: visual,
      audioOgg: null,
      quoted: m.quoted ? m : null,
    });
    await m.react?.("🔇");
    return m.reply(silentStickerReply());
  }
  const result = await sendSoundStickerWithFallback(conn, m.chat, {
    stickerWebp: visual,
    audioOgg,
    quoted: m.quoted ? m : null,
  });
  await m.react?.("✅");
  return m.reply(soundStickerReply(result));
}

function silentStickerReply() {
  return (
    `🔇 المقطع لا يحتوي على صوت — تم إرسال ملصق متحرك صامت\n` +
    `> *${plainCreditLine()}*`
  );
}

function soundStickerReply(result) {
  if (result?.mode === "fallback") {
    return (
      `⚠️ الملصق الصوتي غير مدعوم هنا — تم إرسال الملصق والصوت منفصلين\n` +
      `> *${plainCreditLine()}*`
    );
  }
  return (
    `🔊 تم إنشاء ملصق صوت بنجاح — اضغط على أيقونة الصوت لتشغيله\n` +
    `> *${plainCreditLine()}*`
  );
}

const handler = async (m, ctx = {}) => {
  const { conn, bot } = ctx;
  const q = m.quoted;
  const mime = String(q?.mimetype || "");

  const pending = takePending(m);
  const quotedIsSticker = Boolean(q && (mime.includes("webp") || mime.includes("image/webp")));
  const quotedIsAudio = Boolean(q && mime.startsWith("audio/"));
  const quotedIsVideo = Boolean(q && mime.startsWith("video/"));

  if (quotedIsSticker) {
    try {
      const stickerBuffer = await q.download();
      pendingSound.set(pendingKey(m), {
        stickerBuffer,
        expires: Date.now() + PENDING_TTL,
      });
      return m.reply(
        `${SPARK_DIVIDER}\n` +
          ` | 🔊 : إنشاء ملصق صوت\n` +
          ` | 💡 : أرسل الآن مقطع صوت أو فيديو لدمج صوته مع هذا الملصق\n` +
          ` | ⏱️ : لديك دقيقتان\n` +
          `${SPARK_DIVIDER}\n` +
          `> *${plainCreditLine()}*`
      );
    } catch (err) {
      return m.reply(`❌ تعذّر قراءة الملصق: ${publicArabicFailure(err, "حاول لاحقًا")}\n> *${plainCreditLine()}*`);
    }
  }

  if (quotedIsVideo || quotedIsAudio) {
    await m.react?.("⏳");
    try {
      const buffer = await q.download();

      if (pending) {
        return await toSoundSticker(m, { conn, bot }, {
          stickerWebp: pending.stickerBuffer,
          audioSource: buffer,
          audioExt: quotedIsVideo ? "mp4" : "m4a",
        });
      }

      if (quotedIsAudio) return await toVoiceNote(m, conn, q);

      if (hasNativeSoundSticker(conn)) {
        try {
          await sendNativeSoundSticker(conn, m.chat, {
            file: buffer,
            audio: buffer,
            pack: IDENTITY?.botName,
            author: IDENTITY?.developerName,
            m,
          });
          await m.react?.("\u2705");
          return m.reply(soundStickerReply({ mode: "native_sound_sticker" }));
        } catch (nativeErr) {
          console.error("[MUSASHI][voicenote] native Sticker failed, using local pipeline", nativeErr?.stack || nativeErr);
        }
      }

      const { stickerWebp, audioOgg } = await videoToSoundStickerParts(buffer);
      if (audioOgg == null) {
        await sendSoundStickerWithFallback(conn, m.chat, {
          stickerWebp,
          audioOgg: null,
          quoted: m,
        });
        await m.react?.("🔇");
        return m.reply(silentStickerReply());
      }
      const result = await sendSoundStickerWithFallback(conn, m.chat, {
        stickerWebp,
        audioOgg,
        quoted: m,
      });
      await m.react?.("✅");
      return m.reply(soundStickerReply(result));
    } catch (err) {
      await m.react?.("❌");
      const msg = String(err?.message || err);
      const needsFfmpeg = /ffmpeg|enoent|not found/i.test(msg);
      const friendly = err instanceof SoundStickerError && err.code === "CORRUPT_VIDEO"
        ? "الملف تالف أو ليس فيديو صالحاً"
        : needsFfmpeg
          ? "أداة تحويل الصوت غير جاهزة على الخادم"
          : publicArabicFailure(err, "حاول لاحقًا");
      return m.reply(
        `❌ تعذّر إنشاء الملصق الصوتي: ${friendly}\n` +
          `> *${plainCreditLine()}*`
      );
    }
  }

  if (pending) {
    return m.reply(
      `⏳ في انتظار مقطع صوت أو فيديو لدمجه مع الملصق — أعد المحاولة وأرسل الملف مباشرة\n> *${plainCreditLine()}*`
    );
  }

  return m.reply(
    `${SPARK_DIVIDER}\n` +
      ` | 🔊 : ملصق صوت — ميزة واتساب الجديدة\n` +
      ` | 🎬 : رد على فيديو → ملصق متحرك بصوت\n` +
      ` | 🖼️ : رد على ملصق ثم أرسل صوت/فيديو لدمجه\n` +
      ` | 🎙️ : رد على ملف صوت → رسالة صوتية\n` +
      ` | ⌨️ : .صوتي\n` +
      `${SPARK_DIVIDER}\n` +
      `> *${plainCreditLine()}*`
  );
};

handler.command = ["صوتي", "ملصق_صوت"];
handler.category = "voices";
handler.usage = ["صوتي"];
handler.desc = `ملصق صوت (ستيكر متحرك يحمل صوتًا) من فيديو أو ملصق + صوت، أو رسالة صوتية — بواسطة ${IDENTITY.developerName}`;

export default handler;
