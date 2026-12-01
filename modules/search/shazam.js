/**
 * 🔱 MUSASHI BOT · modules/search/shazam.js
 * .شازام — التعرف على الأغنية: ردّ على صوت/فيديو/ملصق صوتي يحدّد الأغنية (العنوان، الفنان، الألبوم)
 * يعمل بدون أي مفتاح API عبر بصمة Shazam الصوتية (shazamio-core) + نقطة discovery المجانية.
 */
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { IDENTITY, normalizeArabic } from "../../core/theme.js";
import { ffmpegPath } from "../../lib/ffmpeg-resolver.js";

const execFileAsync = promisify(execFile);

const TMP_DIR = path.join(process.cwd(), "tmp");
if (!fs.existsSync(TMP_DIR)) {
  fs.mkdirSync(TMP_DIR, { recursive: true });
}

const SHAZAM_DISCOVERY_URL = "https://amp.shazam.com/discovery/v5/";

const SHAZAM_HEADERS = {
  "User-Agent": "Shazam/14.1.0 (iPhone; iOS 14.4; Scale/3.00)",
  "X-Shazam-Platform": "IPHONE",
  "X-Shazam-AppVersion": "14.1.0",
  Accept: "application/json",
  "Content-Type": "application/json",
};

async function getRecognizeBytes() {
  const mod = await import("shazamio-core");
  return mod.recognizeBytes || mod.default?.recognizeBytes;
}

/** يحوّل أي صوت/فيديو إلى WAV أحادي 16kHz جاهز للبصمة */
export async function toMonoWav(inputBuffer) {
  const id = `${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
  const inPath = path.join(TMP_DIR, `shazam_in_${id}.bin`);
  const outPath = path.join(TMP_DIR, `shazam_out_${id}.wav`);
  try {
    fs.writeFileSync(inPath, inputBuffer);
    await execFileAsync(
      ffmpegPath,
      ["-y", "-i", inPath, "-ar", "16000", "-ac", "1", "-t", "15", outPath],
      { timeout: 60000 }
    );
    return fs.readFileSync(outPath);
  } finally {
    if (fs.existsSync(inPath)) try { fs.unlinkSync(inPath); } catch {}
    if (fs.existsSync(outPath)) try { fs.unlinkSync(outPath); } catch {}
  }
}

/** يرسل بصمة صوتية إلى Shazam ويعيد استجابة JSON الخام */
export async function shazamDiscover(signature, { country = "SA", language = "ar", timezone = "Asia/Riyadh" } = {}) {
  const uuid1 = crypto.randomUUID().toUpperCase();
  const uuid2 = crypto.randomUUID().toLowerCase();
  const url = `${SHAZAM_DISCOVERY_URL}${language}/${country}/android/-/tag/${uuid1}/${uuid2}?sync=true&webv3=true&sampling=true&connected=&shazamapiversion=v3&sharehub=true&video=v3`;
  const res = await fetch(url, {
    method: "POST",
    headers: SHAZAM_HEADERS,
    body: JSON.stringify({
      timezone,
      signature: { uri: signature.uri, samplems: signature.samplems },
      timestamp: Date.now(),
      context: {},
      geolocation: {},
    }),
    signal: AbortSignal.timeout(30000),
  });
  if (!res.ok) throw new Error(`Shazam HTTP ${res.status}`);
  return await res.json();
}

/** يستخرج معلومات الأغنية من استجابة Shazam */
export function parseShazamTrack(data) {
  const track = data?.track;
  if (!track) return null;
  let album = null;
  let label = null;
  let released = null;
  if (Array.isArray(track.sections)) {
    for (const section of track.sections) {
      if (section.type === "SONG" && Array.isArray(section.metadata)) {
        for (const meta of section.metadata) {
          const t = String(meta.title || "").toLowerCase();
          if (t === "album") album = meta.text;
          if (t === "label") label = meta.text;
          if (t === "released") released = meta.text;
        }
      }
    }
  }
  return {
    id: track.key,
    title: track.title || "غير معروف",
    artist: track.subtitle || "غير معروف",
    album,
    label,
    released,
    genre: track.genres?.primary || null,
    cover: track.images?.coverarthq || track.images?.coverart || null,
    shareUrl: track.share?.href || track.url || null,
  };
}

/** خط التعرف الكامل: بايتات صوت → معلومات الأغنية أو null */
export async function recognizeAudioBuffer(audioBytes) {
  const recognizeBytes = await getRecognizeBytes();
  const wav = await toMonoWav(audioBytes);
  const signatures = recognizeBytes(wav, 0, 12);
  if (!signatures || !signatures.length) throw new Error("failed to build audio signature");
  for (const sig of signatures) {
    const data = await shazamDiscover(sig);
    const info = parseShazamTrack(data);
    if (info) return info;
  }
  return null;
}

const ERROR_BOX =
  "╭─┈─┈─❰ ❌ خطأ ❱─┈─┈─╮\n│ تعذّر تنفيذ الأمر. حاول مرة أخرى.\n╰─┈─┈─❰ ⚔️ ❱─┈─┈─╯";

const handler = async (m, { conn, command }) => {
  const quoted = m.quoted;
  const mime = (quoted?.msg || quoted || {}).mimetype || quoted?.mediaType || "";

  if (!/audio|video|ogg|octet-stream/.test(mime) || !quoted) {
    return m.reply(
      "🎧 *التعرف على الأغاني — شازام*\n" +
        "✍️ *الطريقة:* ردّ على رسالة صوت أو فيديو أو أغنية بأمر `.شازام`\n" +
        "💡 *(سجّل 5 ثوانٍ من الأغنية على الأقل للنتيجة الأفضل)*"
    );
  }

  try {
    await m.react?.("⏳");
    const audioBuf = await quoted.download();
    if (!audioBuf || !Buffer.isBuffer(audioBuf)) {
      await m.react?.("❌");
      return m.reply("❌ تعذّر تنزيل المقاطع الصوتي.");
    }

    const info = await recognizeAudioBuffer(audioBuf);
    if (!info) {
      await m.react?.("❌");
      return m.reply(
        "🔍 *لم أتعرّف على الأغنية.*\n" +
          "💡 تأكد أن الصوت واضح وطويل بما يكفي (5 ثوانٍ على الأقل) وحاول مرة أخرى."
      );
    }

    await m.react?.("✅");
    const caption =
      `🎧 *تم التعرف على الأغنية!*\n\n` +
      `🎵 *العنوان:* ${info.title}\n` +
      `🎤 *الفنان:* ${info.artist}\n` +
      (info.album ? `💿 *الألبوم:* ${info.album}\n` : "") +
      (info.released ? `📅 *الإصدار:* ${info.released}\n` : "") +
      (info.genre ? `🏷️ *النوع:* ${info.genre}\n` : "") +
      (info.shareUrl ? `🔗 ${info.shareUrl}\n` : "") +
      `\n> *${IDENTITY.signature}*`;

    const payload = info.cover
      ? { image: { url: info.cover }, caption }
      : { text: caption };
    return await conn.sendMessage(m.chat, payload, { quoted: m });
  } catch (err) {
    console.error("[MUSASHI][plugins/search/shazam.js] exception", err?.stack || err);
    await m.react?.("❌").catch?.(() => {});
    return m.reply(ERROR_BOX);
  }
};

handler.command = ["شازام", "ما_هذه_الاغنيه", "تعرف_على_الاغنيه"];
handler.category = "search";
handler.usage = ["شازام (رد على صوت/فيديو)"];
handler.desc =
  "التعرف على الأغنية — ردّ على صوت أو فيديو أو مقطع موسيقي يحدّد اسم الأغنية والفنان والألبوم مع الغلاف (مثل شازام)";

export default handler;
