/* Al-Jin · lib/soundSticker.js
 * ملصقات واتساب الصوتية (Sound Stickers): ستيكر متحرك يحمل مساراً صوتياً.
 * البنية السلكية الحقيقية (موثّقة من هندسة عكسية لتطبيق واتساب 2.26.x وعمليات مفتوحة):
 *   Message.audioStickerMessage (134: FutureProofMessage)
 *     └─ FutureProofMessage.message (1: Message)
 *          └─ Message.stickerMessage (26: StickerMessage)
 *               └─ StickerMessage.audioMessage (26: AudioMessage)
 * حقلا 134 (على مستوى Message) و26 (على مستوى StickerMessage) غير معرَّفَين في
 * بروتوكول Baileys المثبَّت (7.0.0-rc14) لذلك نرقّع المُشفِّر وقت التشغيل فقط،
 * ودون المساس بأي رسالة أخرى.
 */
import { exec } from "child_process";
import { promisify } from "util";
import fs from "fs";
import os from "os";
import path from "path";
import { proto, prepareWAMessageMedia } from "@whiskeysockets/baileys";
import { ffmpegPath } from "./ffmpeg-resolver.js";
import { IDENTITY } from "../core/theme.js";

const execAsync = promisify(exec);

const MAX_MEDIA_BYTES = 1_000_000;

/* ─── خطأ موصوف يحمل رمزاً لمعالجته في واجهة الأمر ─── */
export class SoundStickerError extends Error {
  constructor(code, message) {
    super(message || code);
    this.name = "SoundStickerError";
    this.code = code;
  }
}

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
    const sm = sound?.message?.stickerMessage ?? sound?.stickerMessage;
    if (!sm) return origEncode(message, writer);

    writer = writer || (WriterCtor ? new WriterCtor() : origEncode({}, undefined));
    const rest = { ...message };
    delete rest.audioStickerMessage;
    origEncode(rest, writer);

    const inner = { ...sm };
    const audioMessage = inner.audioMessage;
    delete inner.audioMessage;

    writer.uint32(1074).fork(); // Message.audioStickerMessage = 134 (wire 2)
    writer.uint32(10).fork(); // FutureProofMessage.message = 1 (Message)
    writer.uint32(210).fork(); // Message.stickerMessage = 26 (wire 2)
    proto.Message.StickerMessage.encode(inner, writer);
    if (audioMessage != null) {
      writer.uint32(210).fork(); // StickerMessage.audioMessage = 26 (wire 2)
      proto.Message.AudioMessage.encode(audioMessage, writer);
      writer.ldelim();
    }
    writer.ldelim();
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

/* فحص سريع لوجود مسار فيديو/صوت باستخدام -map (يعمل بدون ffprobe) */
async function probeStream(inputPath, selector) {
  try {
    await runFfmpeg([`-v error -t 1 -i "${inputPath}" -map ${selector} -f null -`]);
    return true;
  } catch {
    return false;
  }
}

/* ─── EXIF واتساب داخل WebP (بدون webpmux) ─── */
const WA_EXIF_HEADER = Buffer.from([
  0x49, 0x49, 0x2a, 0x00, 0x08, 0x00, 0x00, 0x00,
  0x01, 0x00, 0x41, 0x57, 0x07, 0x00, 0x00, 0x00,
  0x00, 0x00, 0x16, 0x00, 0x00, 0x00,
]);

function buildStickerExif({ pack, author, emojis = ["🔊"] }) {
  const metadata = {
    "sticker-pack-id": "com.musashi.soundsticker",
    "sticker-pack-name": pack || IDENTITY?.botName || "MUSASHI",
    "sticker-pack-publisher": author || IDENTITY?.developerName || "AHMED MAGDI",
    emojis,
  };
  const jsonBuf = Buffer.from(JSON.stringify(metadata), "utf8");
  const header = Buffer.from(WA_EXIF_HEADER);
  header.writeUInt32LE(jsonBuf.length, 14);
  return Buffer.concat([header, jsonBuf]);
}

function buildRiffChunk(fourcc, payload) {
  const header = Buffer.alloc(8);
  header.write(fourcc, 0, 4, "ascii");
  header.writeUInt32LE(payload.length, 4);
  const pad = payload.length % 2 === 1 ? Buffer.from([0x00]) : Buffer.alloc(0);
  return Buffer.concat([header, payload, pad]);
}

export function applyStickerExif(webpBuf, { pack, author, emojis } = {}) {
  if (!Buffer.isBuffer(webpBuf) || webpBuf.length < 12 ||
    webpBuf.toString("ascii", 0, 4) !== "RIFF" ||
    webpBuf.toString("ascii", 8, 12) !== "WEBP") {
    return webpBuf;
  }
  const exifPayload = buildStickerExif({ pack, author, emojis });
  const chunks = [];
  let hasVp8x = false;
  let offset = 12;
  while (offset + 8 <= webpBuf.length) {
    const fourcc = webpBuf.toString("ascii", offset, offset + 4);
    const size = webpBuf.readUInt32LE(offset + 4);
    const dataStart = offset + 8;
    const dataEnd = dataStart + size;
    if (dataEnd > webpBuf.length) break;
    const paddedEnd = dataEnd + (size % 2);
    if (fourcc !== "EXIF") {
      const payload = Buffer.from(webpBuf.subarray(dataStart, dataEnd));
      if (fourcc === "VP8X") {
        payload[0] |= 0x08;
        hasVp8x = true;
      }
      chunks.push(buildRiffChunk(fourcc, payload));
    }
    offset = paddedEnd;
  }
  if (!hasVp8x) {
    const vp8x = Buffer.alloc(10);
    vp8x[0] = 0x08;
    vp8x.writeUIntLE(511, 4, 3);
    vp8x.writeUIntLE(511, 7, 3);
    chunks.unshift(buildRiffChunk("VP8X", vp8x));
  }
  chunks.push(buildRiffChunk("EXIF", exifPayload));
  const body = Buffer.concat(chunks);
  const riffHeader = Buffer.alloc(12);
  riffHeader.write("RIFF", 0, 4, "ascii");
  riffHeader.writeUInt32LE(4 + body.length, 4);
  riffHeader.write("WEBP", 8, 4, "ascii");
  return Buffer.concat([riffHeader, body]);
}

/* ─── سلم تحويل WebP: يبدأ بجودة عالية ويهبط حتى تجاوز حد الحجم ─── */
const WEBP_LADDER = [
  [512, 70, 10],
  [512, 60, 10],
  [384, 55, 8],
  [320, 45, 6],
];

async function renderAnimatedWebp(inputPath, tmp, { maxSeconds, pack, author }) {
  let lastError = null;
  for (const [size, quality, fps] of WEBP_LADDER) {
    const visual = path.join(tmp, `visual-${size}-${quality}.webp`);
    try {
      await runFfmpeg([
        `-y -t ${maxSeconds} -i "${inputPath}"`,
        `-vf "fps=${fps},scale=${size}:${size}:force_original_aspect_ratio=increase,crop=${size}:${size},setsar=1"`,
        `-c:v libwebp -lossless 0 -q:v ${quality} -loop 0 -an "${visual}"`,
      ]);
    } catch (err) {
      lastError = err;
      continue;
    }
    const raw = fs.readFileSync(visual);
    const stamped = applyStickerExif(raw, { pack, author });
    if (stamped.length <= MAX_MEDIA_BYTES) return stamped;
    lastError = new SoundStickerError("WEBP_TOO_LARGE", `webp ${stamped.length}B > ${MAX_MEDIA_BYTES}B`);
  }
  if (lastError) throw lastError;
  throw new SoundStickerError("WEBP_TOO_LARGE", "فشل تحويل الفيديو إلى ملصق متحرك");
}

async function renderAudioOgg(inputPath, tmp, { maxSeconds }) {
  const step1 = path.join(tmp, "audio-64k.ogg");
  const audio = path.join(tmp, "audio-32k.ogg");
  await runFfmpeg([
    `-y -t ${maxSeconds} -i "${inputPath}"`,
    `-vn -map 0:a:0 -c:a libopus -b:a 64k "${step1}"`,
  ]);
  await runFfmpeg([
    `-y -i "${step1}"`,
    `-ac 1 -c:a libopus -b:a 32k "${audio}"`,
  ]);
  const ogg = fs.readFileSync(audio);
  if (ogg.length > MAX_MEDIA_BYTES) {
    await runFfmpeg([
      `-y -i "${step1}"`,
      `-ac 1 -c:a libopus -b:a 24k "${audio}"`,
    ]);
    return fs.readFileSync(audio);
  }
  return ogg;
}

/* فيديو → ملصق متحرك مربّع (512×512) + مسار صوتي ogg/opus
 * يُعيد audioOgg = null إذا لم يكن في الفيديو أي مسار صوتي. */
export async function videoToSoundStickerParts(videoBuffer, { maxSeconds = 30, pack, author } = {}) {
  const tmp = withTempDir();
  try {
    const input = path.join(tmp, "input.mp4");
    fs.writeFileSync(input, videoBuffer);

    const hasVideo = await probeStream(input, "0:v:0");
    if (!hasVideo) {
      throw new SoundStickerError("CORRUPT_VIDEO", "الملف لا يحتوي مسار فيديو صالحاً");
    }
    const hasAudio = await probeStream(input, "0:a:0");

    const stickerWebp = await renderAnimatedWebp(input, tmp, { maxSeconds, pack, author });
    const audioOgg = hasAudio ? await renderAudioOgg(input, tmp, { maxSeconds }) : null;

    return { stickerWebp, audioOgg };
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
}

/* ملصق ثابت → ملصق متحرك (زوم-بان ناعم) ليصلح كملصق صوتي */
export async function animateStickerForSound(stickerBuffer, { pack, author } = {}) {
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
    return applyStickerExif(fs.readFileSync(visual), { pack, author });
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
}

/* استخراج الصوت فقط من ملف (لدمجه مع ملصق) — يُعيد null إن لم يوجد صوت */
export async function extractAudioOgg(mediaBuffer, ext = "mp4", { maxSeconds = 30 } = {}) {
  const tmp = withTempDir();
  try {
    const input = path.join(tmp, `input.${ext}`);
    fs.writeFileSync(input, mediaBuffer);
    if (!(await probeStream(input, "0:a:0"))) return null;
    return await renderAudioOgg(input, tmp, { maxSeconds });
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
}

/* ─── إرسال الملصق الصوتي عبر رقعة البروتوكول ─── */
export function hasNativeSoundSticker(conn) {
  return typeof conn?.Sticker === "function";
}

export async function sendNativeSoundSticker(conn, jid, { file, audio = null, pack, author, m = null } = {}) {
  if (!hasNativeSoundSticker(conn)) return false;
  const params = { file, pack, author, full: false };
  if (audio != null) params.audio = audio;
  await conn.Sticker(jid, params, m);
  return true;
}

export async function sendSoundSticker(conn, jid, { stickerWebp, audioOgg, quoted = null }) {
  ensureProtoPatch();

  const stickerMedia = await prepareWAMessageMedia(
    { sticker: stickerWebp },
    { upload: conn.waUploadToServer }
  );
  const stickerMessage = { ...stickerMedia.stickerMessage };
  stickerMessage.isAnimated = true;
  if (!stickerMessage.width) stickerMessage.width = 512;
  if (!stickerMessage.height) stickerMessage.height = 512;

  if (quoted?.key && quoted?.message) {
    stickerMessage.contextInfo = {
      stanzaId: quoted.key.id,
      participant: quoted.key.participant || quoted.key.remoteJid,
      quotedMessage: quoted.message,
    };
  }

  if (audioOgg != null) {
    const audioMedia = await prepareWAMessageMedia(
      { audio: audioOgg, mimetype: "audio/ogg; codecs=opus" },
      { upload: conn.waUploadToServer }
    );
    stickerMessage.audioMessage = audioMedia.audioMessage;
  }

  await conn.relayMessage(jid, {
    audioStickerMessage: {
      message: { stickerMessage },
    },
  }, {});
}

/* إرسال مع احتياط آمن: عند فشل المسار المتقدم (ترقيع البروتوكول، رفع الوسائط،
 * أو relayMessage) تُرسل رسالتان منفصلتان بدل إخفاق الميزة بالكامل.
 * عند غياب الصوت (audioOgg = null) يُرسل ملصقاً متحركاً صامتاً فقط. */
export async function sendSoundStickerWithFallback(conn, jid, { stickerWebp, audioOgg, quoted = null } = {}) {
  if (audioOgg == null) {
    const sendOpts = quoted?.key ? { quoted } : {};
    await conn.sendMessage(jid, { sticker: stickerWebp }, sendOpts);
    return { ok: true, mode: "silent_sticker" };
  }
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
