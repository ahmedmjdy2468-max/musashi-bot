/* Al-Jin · lib/stickerApi.js
 * زرع واجهة conn.Sticker(jid, {file, audio, pack, author, full}, m) بنفس صيغة
 * نسخة meowsab الرسمية المحدَّثة (المجرَّبة في deveni0/Reze-Ai)، لكنها مبنية فوق
 * خط الأنابيب المحلي المُختبَر في lib/soundSticker.js — دون المساس بنواة meowsab.
 */
import { IDENTITY } from "../core/theme.js";
import {
  videoToSoundStickerParts,
  animateStickerForSound,
  extractAudioOgg,
  sendSoundStickerWithFallback,
} from "./soundSticker.js";
import { StickerPipeline, waStickerConverter, fetchWithLimit } from "./stickerFast.js";

// خط ملصقات سريع مربوط فعليًا: كاش محتوى + دمج طلبات متماثلة + تزامن محدود
// + سلّم جودة (lib/stickerFast.js كان يتيمًا). فشله يسقط للمسار القديم.
const fastStickers = new StickerPipeline({ convert: waStickerConverter(), concurrency: 2 });
export const stickerFastStats = () => fastStickers.snapshot();
const isImageBuffer = (b) => Buffer.isBuffer(b) && (
  (b[0] === 0x89 && b[1] === 0x50) || (b[0] === 0xff && b[1] === 0xd8) ||
  b.toString("ascii", 0, 4) === "GIF8");

const MAX_STICKER_SECONDS = 10;

function isWebpBuffer(buf) {
  return (
    Buffer.isBuffer(buf) &&
    buf.length > 12 &&
    buf.toString("ascii", 0, 4) === "RIFF" &&
    buf.toString("ascii", 8, 12) === "WEBP"
  );
}

async function loadMedia(source) {
  if (Buffer.isBuffer(source)) return source;
  if (typeof source === "string" && /^https?:\/\//i.test(source)) {
    return fetchWithLimit(source, { maxBytes: 16 * 1024 * 1024, timeoutMs: 20_000 });
  }
  throw new Error("Sticker: file must be a Buffer or a URL string");
}

export async function stickerWithAudio(conn, jid, params = {}) {
  const { file, audio = null, pack, author, full = false, m = null } = params;
  if (!file) throw new Error("Sticker: file is required");
  void full;

  const fileBuf = await loadMedia(file);
  const audioBuf = audio == null ? null : await loadMedia(audio);
  const sendOpts = m?.key ? { quoted: m } : {};
  const quoted = m?.key ? m : null;

  if (audioBuf == null) {
    if (isWebpBuffer(fileBuf)) {
      await conn.sendMessage(jid, { sticker: fileBuf }, sendOpts);
      return { ok: true, mode: "silent_sticker" };
    }
    if (isImageBuffer(fileBuf)) {
      try {
        const webp = await fastStickers.make(fileBuf, { pack: pack || "", author: author || "" });
        await conn.sendMessage(jid, { sticker: webp }, sendOpts);
        return { ok: true, mode: "fast_sticker", stats: fastStickers.snapshot() };
      } catch { /* سقوط آمن للمسار القديم أدناه */ }
    }
    const parts = await videoToSoundStickerParts(fileBuf, {
      maxSeconds: MAX_STICKER_SECONDS,
      pack,
      author,
    });
    if (parts.audioOgg == null) {
      await conn.sendMessage(jid, { sticker: parts.stickerWebp }, sendOpts);
      return { ok: true, mode: "silent_sticker" };
    }
    return sendSoundStickerWithFallback(conn, jid, {
      stickerWebp: parts.stickerWebp,
      audioOgg: parts.audioOgg,
      quoted,
    });
  }

  if (isWebpBuffer(fileBuf)) {
    const stickerWebp = await animateStickerForSound(fileBuf, { pack, author });
    const audioOgg = await extractAudioOgg(audioBuf, "mp4", { maxSeconds: MAX_STICKER_SECONDS });
    return sendSoundStickerWithFallback(conn, jid, { stickerWebp, audioOgg, quoted });
  }

  const parts = await videoToSoundStickerParts(fileBuf, {
    maxSeconds: MAX_STICKER_SECONDS,
    pack,
    author,
  });
  const sameSource = audioBuf.equals(fileBuf);
  const audioOgg = sameSource
    ? parts.audioOgg
    : await extractAudioOgg(audioBuf, "mp4", { maxSeconds: MAX_STICKER_SECONDS });
  return sendSoundStickerWithFallback(conn, jid, { stickerWebp: parts.stickerWebp, audioOgg, quoted });
}

export function attachStickerApi(conn) {
  if (!conn || typeof conn !== "object") return false;
  if (typeof conn.Sticker === "function") {
    return conn.__musashiStickerApi === true;
  }
  Object.defineProperty(conn, "Sticker", {
    value: (jid, params = {}, m = null) =>
      stickerWithAudio(conn, jid, {
        ...params,
        pack: params?.pack || IDENTITY?.botName,
        author: params?.author || IDENTITY?.developerName,
        m: m ?? params?.m ?? null,
      }),
    enumerable: false,
    writable: false,
    configurable: true,
  });
  conn.__musashiStickerApi = true;
  return true;
}
