/* Al-Jin · lib/soundSticker.js
 * ملصقات واتساب الصوتية (Sound Stickers): ستيكر متحرك يحمل مسارًا صوتيًا
 * عبر Message.audioStickerMessage (حقل 134) و StickerMessage.audioMessage (حقل 26)
 * — حقول غير معرّفة في بروتوكول Baileys لذا نرقّع المُشفّر وقت التشغيل.
 */
import { exec } from "child_process";
import { promisify } from "util";
import fs from "fs";
import os from "os";
import path from "path";
import { proto, prepareWAMessageMedia } from "@whiskeysockets/baileys";
import { ffmpegPath } from "./ffmpeg-resolver.js";

const execAsync = promisify(exec);

/* ─── ترقيع بروتوكول الإرسال (مرة واحدة لكل عملية) ─── */
let patched = false;

export function ensureProtoPatch() {
  if (patched || !proto?.Message?.encode) return;
  if (proto.Message.__musashiSoundSticker) {
    patched = true;
    return;
  }
  const origEncode = proto.Message.encode;
  let WriterCtor = null;
  try {
    WriterCtor = origEncode({}, undefined)?.constructor || null;
  } catch {
    WriterCtor = null;
  }

  proto.Message.encode = function encode(message, writer) {
    const sound = message && message.audioStickerMessage;
    if (!sound || !sound.stickerMessage) return origEncode(message, writer);

    writer = writer || (WriterCtor ? new WriterCtor() : origEncode({}, undefined));
    const rest = { ...message };
    delete rest.audioStickerMessage;
    origEncode(rest, writer);

    const sm = { ...sound.stickerMessage };
    const audioMessage = sm.audioMessage;
    delete sm.audioMessage;

    writer.uint32(1074).fork(); // Message.audioStickerMessage (id 134, wire 2)
    writer.uint32(10).fork(); // FutureProofMessage.stickerMessage (id 1, wire 2)
    proto.Message.StickerMessage.encode(sm, writer);
    if (audioMessage != null) {
      writer.uint32(210).fork(); // StickerMessage.audioMessage (id 26, wire 2)
      proto.Message.AudioMessage.encode(audioMessage, writer);
      writer.ldelim();
    }
    writer.ldelim();
    writer.ldelim();
    return writer;
  };
  proto.Message.__musashiSoundSticker = true;
  patched = true;
}

/* ─── أدوات ffmpeg ─── */
async function runFfmpeg(args) {
  await execAsync(`"${ffmpegPath}" ${args.join(" ")} -hide_banner -loglevel error`, {
    timeout: 120000,
    maxBuffer: 1024 * 1024,
  });
}

function withTempDir() {
  return fs.mkdtempSync(path.join(os.tmpdir(), "musashi-sound-"));
}

export function isAnimatedWebp(buffer) {
  try {
    return buffer.slice(0, 512).includes(Buffer.from("ANIM"));
  } catch {
    return false;
  }
}

/* فيديو → ستيكر متحرك مربّع (512×512) + مسار صوتي ogg/opus */
export async function videoToSoundStickerParts(videoBuffer, { fps = 10, maxSeconds = 30, maxFrames = 240 } = {}) {
  const tmp = withTempDir();
  try {
    const input = path.join(tmp, "input.mp4");
    fs.writeFileSync(input, videoBuffer);

    const visual = path.join(tmp, "visual.webp");
    await runFfmpeg([
      `-y -t ${maxSeconds} -i "${input}"`,
      `-vf "fps=${fps},scale=512:512:force_original_aspect_ratio=increase,crop=512:512,setsar=1"`,
      `-frames:v ${maxFrames}`,
      `-c:v libwebp -lossless 0 -q:v 70 -loop 0 -an "${visual}"`,
    ]);

    const audio = path.join(tmp, "audio.ogg");
    await runFfmpeg([
      `-y -i "${input}"`,
      `-vn -ac 1 -ar 16000 -c:a libopus -b:a 32k "${audio}"`,
    ]);

    return {
      stickerWebp: fs.readFileSync(visual),
      audioOgg: fs.readFileSync(audio),
    };
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
}

/* ستيكر ثابت → ستيكر متحرك (تقريب ناعم) ليصلح كملصق صوتي */
export async function animateStickerForSound(stickerBuffer) {
  if (isAnimatedWebp(stickerBuffer)) return stickerBuffer;
  const tmp = withTempDir();
  try {
    const input = path.join(tmp, "sticker.webp");
    fs.writeFileSync(input, stickerBuffer);
    const visual = path.join(tmp, "visual.webp");
    await runFfmpeg([
      `-y -loop 1 -i "${input}"`,
      `-vf "scale=512:512:force_original_aspect_ratio=increase,crop=512:512,setsar=1,zoompan=z='min(zoom+0.0020,1.25)':d=75:x='iw/2-(iw/zoom/2)':y='ih/2-(ih/zoom/2)':fps=25"`,
      `-frames:v 75`,
      `-c:v libwebp -lossless 0 -q:v 80 -loop 0 -an "${visual}"`,
    ]);
    return fs.readFileSync(visual);
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
}

/* استخراج الصوت فقط من ملف (لدمجه مع ملصق) */
export async function extractAudioOgg(mediaBuffer, ext = "mp4") {
  const tmp = withTempDir();
  try {
    const input = path.join(tmp, `input.${ext}`);
    fs.writeFileSync(input, mediaBuffer);
    const audio = path.join(tmp, "audio.ogg");
    await runFfmpeg([
      `-y -i "${input}"`,
      `-vn -ac 1 -ar 16000 -c:a libopus -b:a 32k "${audio}"`,
    ]);
    return fs.readFileSync(audio);
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
}

/* إرسال الملصق الصوتي عبر رقعة البروتوكول */
export async function sendSoundSticker(conn, jid, { stickerWebp, audioOgg, quoted = null }) {
  ensureProtoPatch();

  const stickerMedia = await prepareWAMessageMedia(
    { sticker: stickerWebp },
    { upload: conn.waUploadToServer }
  );
  const stickerMessage = { ...stickerMedia.stickerMessage };

  if (quoted?.key && quoted?.message) {
    stickerMessage.contextInfo = {
      stanzaId: quoted.key.id,
      participant: quoted.key.participant || quoted.key.remoteJid,
      quotedMessage: quoted.message,
    };
  }

  const audioMedia = await prepareWAMessageMedia(
    { audio: audioOgg, mimetype: "audio/ogg; codecs=opus" },
    { upload: conn.waUploadToServer }
  );

  await conn.relayMessage(jid, {
    audioStickerMessage: {
      stickerMessage: { ...stickerMessage, audioMessage: audioMedia.audioMessage },
    },
  }, {});
}

/* إرسال الملصق الصوتي مع fallback آمن: إذا فشل المسار المتقدم
 * (ترقيع البروتوكول، رفع الوسائط، أو relayMessage) يُرسل الملصق المتحرك
 * والصوت كرسالتين عاديتين بدل إخفاق الميزة بالكامل. */
export async function sendSoundStickerWithFallback(conn, jid, { stickerWebp, audioOgg, quoted = null } = {}) {
  try {
    await sendSoundSticker(conn, jid, { stickerWebp, audioOgg, quoted });
    return { ok: true, mode: "sound_sticker" };
  } catch (err) {
    const sendOpts = quoted?.key ? { quoted } : {};
    await conn.sendMessage(jid, { sticker: stickerWebp }, sendOpts);
    await conn.sendMessage(
      jid,
      { audio: audioOgg, mimetype: "audio/ogg; codecs=opus", ptt: true },
      sendOpts
    );
    return { ok: true, mode: "fallback", fallbackReason: String(err?.message || err) };
  }
}
