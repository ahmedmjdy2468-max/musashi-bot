import fs from "node:fs";
import path from "node:path";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { normalizeArabic } from "../../core/normalizeArabic.js";
import { getFfmpegBin } from "../../core/theme.js";

const execFileAsync = promisify(execFile);

const TMP_DIR = path.join(process.cwd(), "tmp");
if (!fs.existsSync(TMP_DIR)) {
  fs.mkdirSync(TMP_DIR, { recursive: true });
}

const VOICE_EFFECTS_LIST = [
  // السرعة والإيقاع (6)
  { cmd: "مسرع", alias: "fast", filter: "atempo=1.6", desc: "تسريع الصوت 1.6x" },
  { cmd: "سريع_جدا", alias: "veryfast", filter: "atempo=2.0", desc: "تسريع الصوت 2x" },
  { cmd: "بطيء", alias: "slow", filter: "atempo=0.7", desc: "تبطيء الصوت 0.7x" },
  { cmd: "بطيء_جدا", alias: "veryslow", filter: "atempo=0.5", desc: "تبطيء الصوت 0.5x" },
  { cmd: "نايتكور", alias: "nightcore", filter: "asetrate=44100*1.25,aresample=44100,atempo=1.05", desc: "تأثير Nightcore" },
  { cmd: "دايكور", alias: "daycore", filter: "asetrate=44100*0.78,aresample=44100,atempo=0.95", desc: "تأثير Daycore / Slowed" },
  // الطبقات والشخصيات (9)
  { cmd: "سنجاب", alias: "chipmunk", filter: "asetrate=44100*1.5,aresample=44100,atempo=0.95", desc: "صوت سنجاب حاد" },
  { cmd: "طفل", alias: "baby", filter: "asetrate=44100*1.35,aresample=44100,atempo=0.95", desc: "صوت طفل" },
  { cmd: "عميق", alias: "deep", filter: "asetrate=44100*0.75,aresample=44100,atempo=1.15", desc: "صوت عميق وفخم" },
  { cmd: "عملاق", alias: "giant", filter: "asetrate=44100*0.6,aresample=44100,atempo=1.25", desc: "صوت عملاق ضخم" },
  { cmd: "وحش", alias: "monster", filter: "asetrate=44100*0.55,aresample=44100,atempo=1.2,aecho=0.8:0.88:60:0.4", desc: "صوت وحش مرعب" },
  { cmd: "شيطان", alias: "demon", filter: "asetrate=44100*0.65,aresample=44100,atempo=1.1,vibrato=f=6:d=0.5", desc: "صوت شيطاني" },
  { cmd: "روبوت", alias: "robot", filter: "afftfilt=\"real='hypot(re,im)*sin(0)':imag='hypot(re,im)*cos(0)':win_size=512:overlap=0.75\"", desc: "صوت آلي (روبوت)" },
  { cmd: "فضائي", alias: "alien", filter: "asetrate=44100*1.15,aresample=44100,vibrato=f=12:d=0.8,aecho=0.8:0.88:40:0.4", desc: "صوت كائن فضائي" },
  { cmd: "شبح", alias: "ghost", filter: "asetrate=44100*0.85,aresample=44100,aecho=0.8:0.9:500|1000:0.3|0.2,areverse,aecho=0.8:0.8:200:0.2,areverse", desc: "صوت شبح" },
  // الفلاتر البيئية والصوتية (15)
  { cmd: "تضخيم", alias: "bass", filter: "equalizer=f=60:width_type=h:width=50:g=15,bass=g=12", desc: "تضخيم البيس Bass Boost" },
  { cmd: "بيس_قوي", alias: "superbass", filter: "bass=g=20:f=110:w=0.6", desc: "بيس فائق القوة" },
  { cmd: "تريبل", alias: "treble", filter: "treble=g=15:f=3000", desc: "توضيح الطبقات العالية" },
  { cmd: "صدى", alias: "echo", filter: "aecho=0.8:0.9:500:0.4", desc: "صدى صوت خفيف" },
  { cmd: "كهف", alias: "cave", filter: "aecho=0.8:0.88:600|1200:0.5|0.3", desc: "صدى كهف عميق" },
  { cmd: "قاعة", alias: "hall", filter: "aecho=0.8:0.9:250|500:0.35|0.25", desc: "صدى قاعة كبيرة" },
  { cmd: "راديو", alias: "radio", filter: "highpass=f=300,lowpass=f=3000,acrusher=level_in=2:level_out=1:bits=8:mode=log:aa=1", desc: "صوت راديو قديم" },
  { cmd: "هاتف", alias: "phone", filter: "highpass=f=400,lowpass=f=3400", desc: "صوت مكالمة هاتفية" },
  { cmd: "تحت_الماء", alias: "underwater", filter: "lowpass=f=350,vibrato=f=3:d=0.3", desc: "صوت تحت الماء" },
  { cmd: "معكوس", alias: "reverse", filter: "areverse", desc: "عكس الصوت من النهاية للبداية" },
  { cmd: "ارتجاف", alias: "vibrato", filter: "vibrato=f=8:d=0.7", desc: "اهتزاز وارتجاف الصوت" },
  { cmd: "تريمولو", alias: "tremolo", filter: "tremolo=f=10:d=0.7", desc: "تموج مستوى الصوت" },
  { cmd: "8d", alias: "surround8d", filter: "apulsator=hz=0.125", desc: "صوت محيطي 8D يتحرك بين الأذنين" },
  { cmd: "مكتوم", alias: "muffled", filter: "lowpass=f=500", desc: "صوت مكتوم خلف جدار" },
  { cmd: "نقي", alias: "crystal", filter: "highpass=f=80,lowpass=f=14000,dynaudnorm", desc: "تنقية وتوازن مستوى الصوت" },
];

// فلاتر إضافية مساعدة (رفع/خفض الصوت والهمس)
const EXTRA_EFFECTS = [
  { cmd: "اعلى", alias: "louder", filter: "volume=2.5", desc: "رفع مستوى الصوت 250%" },
  { cmd: "اخفض", alias: "quieter", filter: "volume=0.4", desc: "خفض مستوى الصوت 40%" },
  { cmd: "همس", alias: "whisper", filter: "highpass=f=1000,volume=0.8", desc: "تأثير الهمس" },
];

export const VOICE_EFFECTS = VOICE_EFFECTS_LIST;

// فهرس مطبع لأسماء الفلاتر والأوامر البديلة (aliases)
const NORMALIZED_EFFECT_MAP = new Map();
for (const item of [...VOICE_EFFECTS_LIST, ...EXTRA_EFFECTS]) {
  NORMALIZED_EFFECT_MAP.set(normalizeArabic(item.cmd), item);
  NORMALIZED_EFFECT_MAP.set(normalizeArabic(item.alias), item);
  VOICE_EFFECTS[item.cmd] = item;
}

export const SUPPORTED_TTS_LANGS = new Set([
  "ar", "en", "fr", "es", "de", "ja", "ru", "tr", "it", "ko", "zh", "zh-cn", "hi", "id", "pt", "ur", "pl", "nl", "cs", "hu"
]);

// أوضاع أداء صوتي عامة؛ لا تستنسخ صوت ممثل أو شخصية بعينها.
export const TTS_STYLES = {
  joker: {
    aliases: ["جوكر", "joker"],
    gender: "ذكر",
    filter: "asetrate=44100*0.90,aresample=48000,atempo=1.111,bass=g=5:f=110,equalizer=f=260:width_type=o:width=1:g=2,aecho=0.8:0.82:85:0.16,dynaudnorm",
    description: "أداء مسرحي ياباني غامض بطبقة أعمق وصدى خفيف"
  },
  villain: {
    aliases: ["شرير", "villain"],
    gender: "ذكر",
    filter: "asetrate=44100*0.86,aresample=48000,atempo=1.163,bass=g=6:f=95,equalizer=f=220:width_type=o:width=1:g=2,aecho=0.8:0.82:110:0.14,dynaudnorm",
    description: "نبرة شرير عميقة وهادئة"
  },
  anime: {
    aliases: ["انمي", "anime"],
    gender: "ذكر",
    filter: "asetrate=44100*1.06,aresample=48000,atempo=0.943,treble=g=2:f=3200,dynaudnorm",
    description: "أداء أنمي حيوي وواضح"
  },
  dramatic: {
    aliases: ["درامي", "dramatic"],
    gender: "ذكر",
    filter: "atempo=0.90,aecho=0.8:0.84:180:0.18,equalizer=f=180:width_type=o:width=1:g=2,dynaudnorm",
    description: "إلقاء درامي بطيء وصدى سينمائي"
  },
  premium: {
    aliases: ["فخم", "premium", "deep"],
    gender: "ذكر",
    filter: "asetrate=44100*0.92,aresample=48000,atempo=1.087,bass=g=4:f=100,treble=g=2:f=4500,dynaudnorm",
    description: "صوت رجالي أعمق ونقي"
  },
  toji: {
    aliases: ["توجي", "toji"],
    gender: "ذكر",
    // عند ضبط FISH_AUDIO_API_KEY + FISH_VOICE_TOJI يُستخدم صوت Fish Audio مباشرة
    fishEnvKey: "FISH_VOICE_TOJI",
    filter: "asetrate=44100*0.82,aresample=48000,atempo=1.219,bass=g=7:f=90,equalizer=f=180:width_type=o:width=1.2:g=3,treble=g=-1:f=5200,acompressor=threshold=0.12:ratio=2.5:attack=15:release=180,dynaudnorm",
    description: "صوت توجي عبر Fish Audio عند توفر المفتاح، وإلا فلتر أداء محلي"
  }
};

const TTS_STYLE_MAP = new Map();
for (const [key, style] of Object.entries(TTS_STYLES)) {
  TTS_STYLE_MAP.set(normalizeArabic(key), key);
  for (const alias of style.aliases) TTS_STYLE_MAP.set(normalizeArabic(alias), key);
}

/**
 * 2) التحقق من صحة ملف الصوت (MP3) قبل التحويل أو الإرسال:
 * - يجب ألا يقل الحجم عن 1000 بايت
 * - يجب أن يبدأ بتوقيع ID3 (0x49 0x44 0x33) أو إطار تزامن MPEG (0xFF يتبعه 0xE0..0xFF مثل FF FB أو FF F3 أو FF F2)
 *
 * @param {Buffer} buffer
 * @returns {boolean}
 */
export function isValidMp3Buffer(buffer) {
  if (!Buffer.isBuffer(buffer) || buffer.length < 1000) {
    return false;
  }
  if (buffer[0] === 0x49 && buffer[1] === 0x44 && buffer[2] === 0x33) {
    return true;
  }
  if (buffer[0] === 0xff && (buffer[1] & 0xe0) === 0xe0 && (buffer[1] & 0x06) !== 0x00) {
    return true;
  }
  const scanLimit = Math.min(buffer.length - 4, 128);
  for (let i = 1; i < scanLimit; i++) {
    if (buffer[i] === 0x49 && buffer[i + 1] === 0x44 && buffer[i + 2] === 0x33) {
      return true;
    }
    if (buffer[i] === 0xff && (buffer[i + 1] & 0xe0) === 0xe0 && (buffer[i + 1] & 0x06) !== 0x00) {
      return true;
    }
  }
  return false;
}

/**
 * 3) تقسيم النصوص الطويلة (أكثر من 180-200 حرف) عند حدود الجمل أو المسافات إلى أجزاء بحد أقصى 180 حرفاً
 *
 * @param {string} text
 * @param {number} maxLen
 * @returns {string[]}
 */
export function splitTtsText(text, maxLen = 180) {
  if (typeof text !== "string") return [];
  const cleaned = text.replace(/\s+/g, " ").trim();
  if (!cleaned) return [];
  if (cleaned.length <= maxLen) return [cleaned];

  const chunks = [];
  let remaining = cleaned;

  while (remaining.length > 0) {
    if (remaining.length <= maxLen) {
      chunks.push(remaining);
      break;
    }

    const slice = remaining.slice(0, maxLen + 1);
    let splitIdx = -1;

    const sentencePunctuation = [". ", "! ", "? ", "؟ ", "، ", "؛ ", ".\n", "!\n"];
    for (const punct of sentencePunctuation) {
      const idx = slice.lastIndexOf(punct);
      if (idx > Math.floor(maxLen * 0.3) && idx + 1 > splitIdx) {
        splitIdx = idx + 1;
      }
    }

    if (splitIdx === -1) {
      const lastSpace = slice.lastIndexOf(" ");
      if (lastSpace > 0) {
        splitIdx = lastSpace;
      }
    }

    if (splitIdx <= 0) {
      splitIdx = maxLen;
    }

    const part = remaining.slice(0, splitIdx).trim();
    if (part) chunks.push(part);
    remaining = remaining.slice(splitIdx).trim();
  }

  return chunks;
}

/**
 * طلب HTTP مع مهلة 15 ثانية وإعادة محاولة ثانية
 * @param {string} url
 * @param {RequestInit} options
 * @param {number} timeoutMs
 * @returns {Promise<Buffer>}
 */
async function fetchAudioBufferWithRetry(url, options = {}, timeoutMs = 15000) {
  let lastErr = null;
  for (let attempt = 1; attempt <= 2; attempt++) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      const res = await fetch(url, {
        ...options,
        headers: {
          "User-Agent":
            "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36",
          ...(options.headers || {}),
        },
        signal: controller.signal,
      });
      if (!res.ok) {
        throw new Error(`HTTP ${res.status}`);
      }
      const arr = await res.arrayBuffer();
      const buf = Buffer.from(arr);
      if (!isValidMp3Buffer(buf)) {
        throw new Error("Invalid MP3 buffer received");
      }
      return buf;
    } catch (err) {
      lastErr = err;
    } finally {
      clearTimeout(timer);
    }
  }
  throw lastErr || new Error("Failed to fetch TTS audio");
}

/**
 * 4) جلب مقطع TTS لجزء نصي واحد مع مصادر احتياطية مجانية بدون مفتاح
 *
 * @param {string} chunkText
 * @param {string} lang
 * @param {"ذكر" | "انثى"} gender
 * @returns {Promise<Buffer>}
 */
export async function generateTtsChunkWithFallback(chunkText, lang = "ar", gender = "انثى") {
  const encoded = encodeURIComponent(chunkText);
  const seVoiceMap = {
    ar: gender === "ذكر" ? "Tarik" : "Zeina",
    en: gender === "ذكر" ? "Matthew" : "Joanna",
    fr: gender === "ذكر" ? "Mathieu" : "Celine",
    es: gender === "ذكر" ? "Enrique" : "Conchita",
    de: gender === "ذكر" ? "Hans" : "Marlene",
    ja: gender === "ذكر" ? "Takumi" : "Mizuki",
    ru: gender === "ذكر" ? "Maxim" : "Tatyana",
    tr: "Filiz",
    it: gender === "ذكر" ? "Giorgio" : "Carla",
    ko: gender === "ذكر" ? "Seoyeon" : "Seoyeon",
    zh: gender === "ذكر" ? "Zhiyu" : "Zhiyu",
  };
  const seVoice = seVoiceMap[lang] || "Zeina";
  const streamElementsUrl = `https://api.streamelements.com/kappa/v2/speech?voice=${encodeURIComponent(seVoice)}&text=${encoded}`;
  const googleTwObUrl = `https://translate.google.com/translate_tts?ie=UTF-8&q=${encoded}&tl=${lang}&total=1&idx=0&textlen=${chunkText.length}&client=tw-ob`;
  const googleGtxUrl = `https://translate.googleapis.com/translate_tts?ie=UTF-8&q=${encoded}&tl=${lang}&client=gtx`;

  // للّغة اليابانية نبدأ بصوت Polly المحدد (Takumi/Mizuki)، حتى لا يتجاوز Google اختيار الصوت.
  const sources = lang === "ja"
    ? [streamElementsUrl, googleTwObUrl, googleGtxUrl]
    : [googleTwObUrl, googleGtxUrl, streamElementsUrl];

  let lastError = null;
  for (const url of sources) {
    try {
      return await fetchAudioBufferWithRetry(url, {}, 15000);
    } catch (error) {
      lastError = error;
    }
  }
  throw lastError || new Error("تعذر توليد الصوت من جميع المصادر المتاحة حالياً.");
}

/**
 * 1) تحويل الصوت إلى OGG/Opus متوافق 100% مع رسائل واتساب الصوتية (ptt: true)
 * باستخدام الإعدادات المطلوبة:
 * -vn -c:a libopus -b:a 32k -ar 48000 -ac 1 -f ogg
 *
 * @param {Buffer | string} inputBufferOrPath
 * @param {string | null} audioFilter
 * @returns {Promise<Buffer>}
 */
export async function convertToOpusVoiceNote(inputBufferOrPath, audioFilter = null) {
  const id = `${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
  const inPath =
    typeof inputBufferOrPath === "string"
      ? inputBufferOrPath
      : path.join(TMP_DIR, `tts_in_${id}.audio`);
  const outPath = path.join(TMP_DIR, `tts_out_${id}.ogg`);
  const shouldDeleteInput = typeof inputBufferOrPath !== "string";

  try {
    if (shouldDeleteInput) {
      fs.writeFileSync(inPath, inputBufferOrPath);
    }

    const ffmpegBin = await getFfmpegBin();
    const args = ["-y", "-i", inPath];
    if (audioFilter) {
      args.push("-af", audioFilter);
    }
    args.push("-vn", "-c:a", "libopus", "-b:a", "32k", "-ar", "48000", "-ac", "1", "-f", "ogg", outPath);

    await execFileAsync(ffmpegBin, args, { timeout: 45000 });

    if (!fs.existsSync(outPath)) {
      throw new Error("فشل تحويل الصوت إلى OGG/Opus");
    }
    const outBuf = fs.readFileSync(outPath);
    if (!outBuf || outBuf.length < 100) {
      throw new Error("ملف OGG/Opus الناتج فارغ أو تالف");
    }
    return outBuf;
  } finally {
    if (shouldDeleteInput && fs.existsSync(inPath)) {
      try { fs.unlinkSync(inPath); } catch {}
    }
    if (fs.existsSync(outPath)) {
      try { fs.unlinkSync(outPath); } catch {}
    }
  }
}

/**
 * دمج عدة مقاطع MP3 عبر ffmpeg concat ثم تحويلها إلى OGG/Opus
 *
 * @param {Buffer[]} mp3Buffers
 * @param {string | null} audioFilter
 * @returns {Promise<Buffer>}
 */
export async function concatAndConvertToOpus(mp3Buffers, audioFilter = null) {
  if (!Array.isArray(mp3Buffers) || mp3Buffers.length === 0) {
    throw new Error("لا توجد مقاطع صوتية للدمج");
  }

  if (mp3Buffers.length === 1) {
    return convertToOpusVoiceNote(mp3Buffers[0], audioFilter);
  }

  const id = `${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
  const partFiles = [];
  const listFile = path.join(TMP_DIR, `concat_list_${id}.txt`);
  const mergedMp3 = path.join(TMP_DIR, `merged_${id}.mp3`);

  try {
    for (let i = 0; i < mp3Buffers.length; i++) {
      const partPath = path.join(TMP_DIR, `part_${id}_${i}.mp3`);
      fs.writeFileSync(partPath, mp3Buffers[i]);
      partFiles.push(partPath);
    }

    const listContent = partFiles
      .map((p) => `file '${p.replace(/\\/g, "/").replace(/'/g, "'\\''")}'`)
      .join("\n");
    fs.writeFileSync(listFile, listContent, "utf8");

    const ffmpegBin = await getFfmpegBin();
    await execFileAsync(
      ffmpegBin,
      ["-y", "-f", "concat", "-safe", "0", "-i", listFile, "-c:a", "libmp3lame", "-b:a", "128k", mergedMp3],
      { timeout: 45000 }
    );

    return await convertToOpusVoiceNote(mergedMp3, audioFilter);
  } finally {
    for (const p of partFiles) {
      if (fs.existsSync(p)) {
        try { fs.unlinkSync(p); } catch {}
      }
    }
    if (fs.existsSync(listFile)) {
      try { fs.unlinkSync(listFile); } catch {}
    }
    if (fs.existsSync(mergedMp3)) {
      try { fs.unlinkSync(mergedMp3); } catch {}
    }
  }
}

/**
 * تحليل معاملات أمر .انطق لاستخراج (الجنس: ذكر/انثى) و(اللغة: ar/en/fr...) والنص المطلوب نطقه
 *
 * @param {string} rawText
 * @param {string} quotedText
 * @returns {{ text: string, lang: string, gender: "ذكر" | "انثى" }}
 */
export function parseTtsInput(rawText = "", quotedText = "") {
  const tokens = String(rawText || "").trim().split(/\s+/).filter(Boolean);
  let gender = "انثى";
  let explicitLang = null;
  let style = null;
  const langAliases = new Map([
    ["jp", "ja"], ["japanese", "ja"], ["ياباني", "ja"], ["يابانية", "ja"], ["اليابانية", "ja"],
    ["chinese", "zh-cn"], ["mandarin", "zh-cn"], ["صيني", "zh-cn"], ["الصينية", "zh-cn"],
    ["انجليزي", "en"], ["انجليزية", "en"], ["عربي", "ar"], ["عربية", "ar"]
  ]);

  // قبول محددات اللغة والجنس والوضع بأي ترتيب قبل بداية النص.
  while (tokens.length) {
    const norm = normalizeArabic(tokens[0]);
    if (["ذكر", "رجل", "male", "m"].includes(norm)) {
      gender = "ذكر";
      tokens.shift();
      continue;
    }
    if (["انثي", "بنت", "female", "f"].includes(norm)) {
      gender = "انثى";
      tokens.shift();
      continue;
    }
    const lang = langAliases.get(norm) || norm;
    if (SUPPORTED_TTS_LANGS.has(lang)) {
      explicitLang = lang;
      tokens.shift();
      continue;
    }
    if (TTS_STYLE_MAP.has(norm)) {
      style = TTS_STYLE_MAP.get(norm);
      gender = TTS_STYLES[style].gender || gender;
      tokens.shift();
      continue;
    }
    break;
  }

  const remainingText = tokens.join(" ").trim();
  const finalText = remainingText || String(quotedText || "").trim();
  const hasJapanese = /[\u3040-\u30ff\u4e00-\u9fff]/.test(finalText);
  const hasArabic = /[\u0600-\u06FF]/.test(finalText);
  const lang = explicitLang || (hasJapanese ? "ja" : hasArabic ? "ar" : "en");

  // استنتاج اليابانية من الحروف اليابانية؛ وعند الرغبة بصوت ياباني لنص آخر يمكن تحديد ja صراحةً.
  return { text: finalText, lang, gender, style };
}

/**
 * توليد مقطع صوتي كامل من النص (قصير أو طويل > 200 حرف) بصيغة OGG/Opus
 *
 * @param {string} text
 * @param {object} options
 * @param {string} [options.lang]
 * @param {"ذكر" | "انثى"} [options.gender]
 * @param {string} [options.style]
 * @returns {Promise<Buffer>}
 */
/**
 * يرسل النص إلى خادم XTTS-v2 مستقل. يبقى بوت واتساب على Wispbyte خفيفاً؛
 * النموذج نفسه يجب أن يعمل على جهاز/خادم منفصل يملك RAM كافية.
 * الخادم يعيد WAV، ثم نحوله هنا إلى OGG/Opus.
 */
/**
 * Fish Audio TTS — https://api.fish.audio/v1/tts
 * Env:
 *   FISH_AUDIO_API_KEY (required)
 *   FISH_AUDIO_MODEL   (default: s2.1-pro-free)
 *   FISH_VOICE_TOJI    (reference_id for Toji-style voice)
 *   FISH_AUDIO_VOICE   (default reference_id for any request)
 */
export async function generateFishAudioChunk(chunkText, referenceId) {
  const apiKey = String(process.env.FISH_AUDIO_API_KEY || process.env.FISH_API_KEY || "").trim();
  if (!apiKey) throw new Error("FISH_AUDIO_API_KEY غير مضبوط");
  if (!referenceId) throw new Error("reference_id لصوت Fish Audio غير مضبوط");

  const model = String(process.env.FISH_AUDIO_MODEL || "s2.1-pro-free").trim();
  const maxAttempts = 2;

  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), Number(process.env.FISH_AUDIO_TIMEOUT_MS || 90000));
    try {
      const response = await fetch("https://api.fish.audio/v1/tts", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${apiKey}`,
          "Content-Type": "application/json",
          model,
        },
        body: JSON.stringify({
          text: chunkText,
          reference_id: referenceId,
          format: "mp3",
          mp3_bitrate: 128,
          normalize: true,
          latency: "normal",
        }),
        signal: controller.signal,
      });

      if (!response.ok) {
        const detail = (await response.text().catch(() => "")).slice(0, 400);
        // لا تطبع المفتاح أبداً
        console.error(`[Fish Audio] HTTP ${response.status} (attempt ${attempt}/${maxAttempts}): ${detail}`);
        const retriable = response.status === 429 || (response.status >= 500 && response.status < 600);
        if (retriable && attempt < maxAttempts) {
          await new Promise((r) => setTimeout(r, 1200 * attempt));
          continue;
        }
        throw new Error(`Fish Audio HTTP ${response.status}${detail ? `: ${detail}` : ""}`);
      }

      const audio = Buffer.from(await response.arrayBuffer());
      if (!isValidMp3Buffer(audio) && audio.length < 500) {
        throw new Error("استجابة Fish Audio ليست صوت MP3 صالحاً");
      }
      return audio;
    } catch (err) {
      if (attempt >= maxAttempts) throw err;
      const msg = String(err?.message || err);
      console.error(`[Fish Audio] attempt ${attempt} failed: ${msg.slice(0, 200)}`);
      // أعد المحاولة فقط على أخطاء الشبكة/المهلة أو 429/5xx (التي رُميت أعلاه)
      if (/abort|network|fetch|ECONN|ETIMEDOUT|429|5\d\d/i.test(msg)) {
        await new Promise((r) => setTimeout(r, 1200 * attempt));
        continue;
      }
      throw err;
    } finally {
      clearTimeout(timer);
    }
  }
  throw new Error("Fish Audio: فشلت كل المحاولات");
}

/**
 * اختيار reference_id لصوت Fish Audio حسب النمط/اللغة/الجنس.
 * - .انطق توجي → FISH_VOICE_TOJI
 * - نص ياباني أو lang=ja مع "ذكر" → FISH_VOICE_JA_MALE
 * - مع "انثى" أو بدون جنس → FISH_VOICE_JA_FEMALE
 * - الأوضاع الأخرى (جوكر، شرير، انمي...) على ja تستخدم نفس صوت ja حسب الجنس
 * - العربي/الإنجليزي يبقى على المسار القديم إلا لو حدد المستخدم توجي
 */
function resolveFishReferenceId(styleKey, styleObj, lang = "ar", gender = "انثى") {
  // توجي له أولوية مطلقة عند طلبه
  if (styleKey === "toji" || styleObj?.fishEnvKey === "FISH_VOICE_TOJI") {
    const toji = String(process.env.FISH_VOICE_TOJI || process.env.FISH_REFERENCE_ID_TOJI || "").trim();
    if (toji) return toji;
  }
  if (styleObj?.fishEnvKey) {
    const fromStyle = String(process.env[styleObj.fishEnvKey] || "").trim();
    if (fromStyle) return fromStyle;
  }
  // اليابانية: اختيار حسب الجنس
  if (lang === "ja" || lang === "jp") {
    const isMale = gender === "ذكر" || gender === "male" || gender === "m";
    if (isMale) {
      const male = String(process.env.FISH_VOICE_JA_MALE || "").trim();
      if (male) return male;
    } else {
      const female = String(process.env.FISH_VOICE_JA_FEMALE || "").trim();
      if (female) return female;
    }
  }
  return String(process.env.FISH_AUDIO_VOICE || process.env.FISH_REFERENCE_ID || "").trim() || null;
}

export async function generateXttsChunk(chunkText, lang = "ar") {
  const endpoint = String(process.env.XTTS_API_URL || "").trim().replace(/\/$/, "");
  if (!endpoint) throw new Error("XTTS_API_URL غير مضبوط");

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), Number(process.env.XTTS_TIMEOUT_MS || 90000));
  try {
    const headers = { "Content-Type": "application/json" };
    if (process.env.XTTS_API_KEY) headers["x-api-key"] = process.env.XTTS_API_KEY;
    const response = await fetch(`${endpoint}/tts`, {
      method: "POST",
      headers,
      body: JSON.stringify({ text: chunkText, language: lang === "zh" ? "zh-cn" : lang }),
      signal: controller.signal,
    });
    if (!response.ok) {
      const detail = (await response.text().catch(() => "")).slice(0, 300);
      throw new Error(`XTTS HTTP ${response.status}${detail ? `: ${detail}` : ""}`);
    }
    const audio = Buffer.from(await response.arrayBuffer());
    if (audio.length < 1000 || audio.subarray(0, 4).toString("ascii") !== "RIFF") {
      throw new Error("استجابة XTTS ليست ملف WAV صالحاً");
    }
    return audio;
  } finally {
    clearTimeout(timer);
  }
}

export async function generateVoiceNoteTTS(text, options = {}) {
  const cleanText = String(text || "").trim();
  if (!cleanText) {
    throw new Error("النص فارغ");
  }

  const hasArabic = /[\u0600-\u06FF]/.test(cleanText);
  const lang = options.lang || (hasArabic ? "ar" : "en");
  const gender = options.gender || "انثى";
  const styleKey = options.style || null;
  const style = (styleKey && TTS_STYLES[styleKey]) || null;

  const chunks = splitTtsText(cleanText, 180);
  const mp3Buffers = [];

  const fishKey = String(process.env.FISH_AUDIO_API_KEY || process.env.FISH_API_KEY || "").trim();
  const fishRef = fishKey ? resolveFishReferenceId(styleKey, style, lang, gender) : null;
  let useFish = Boolean(fishKey && fishRef);
  let fishFailed = false;
  const useXtts = Boolean(String(process.env.XTTS_API_URL || "").trim());

  for (const chunk of chunks) {
    let chunkBuf;
    if (useFish && !fishFailed) {
      try {
        // Fish Audio: صوت شخصي ثابت (مثل توجي أو أصوات JA) عبر reference_id
        chunkBuf = await generateFishAudioChunk(chunk, fishRef);
      } catch (fishErr) {
        console.error("[TTS] Fish Audio failed, falling back to free providers:", String(fishErr?.message || fishErr).slice(0, 300));
        fishFailed = true;
        useFish = false;
        // سقوط تلقائي للمزودات المجانية
        if (useXtts) {
          chunkBuf = await generateXttsChunk(chunk, lang);
        } else {
          chunkBuf = await generateTtsChunkWithFallback(chunk, lang, gender);
        }
      }
    } else if (useXtts) {
      chunkBuf = await generateXttsChunk(chunk, lang);
    } else {
      chunkBuf = await generateTtsChunkWithFallback(chunk, lang, gender);
    }
    mp3Buffers.push(chunkBuf);
  }

  // مع Fish Audio الصوت أصلي؛ لا نطبّق فلاتر ffmpeg على صوت Fish
  const maleFilter =
    gender === "ذكر"
      ? "asetrate=44100*0.92,aresample=48000,atempo=1.087"
      : null;
  const audioFilter = useFish && !fishFailed ? null : (style?.filter || maleFilter);

  const oggBuffer = await concatAndConvertToOpus(mp3Buffers, audioFilter);
  // إرجاع علم منفصل عبر خاصية غير قابلة للتعداد على الـ Buffer (لا يؤثر على الإرسال)
  if (fishFailed) {
    try {
      Object.defineProperty(oggBuffer, "__fishFallback", { value: true, enumerable: false });
    } catch {}
  }
  return oggBuffer;
}

/**
 * تطبيق فلتر ffmpeg على ملف صوتي وإرجاع إما OGG/Opus (للرسائل الصوتية ptt: true)
 * أو MP3 صالح ومفحوص بـ isValidMp3Buffer (للملفات الصوتية العادية ptt: false)
 *
 * @param {Buffer} inputBuffer
 * @param {string} filterStr
 * @param {boolean} asVoiceNote
 * @returns {Promise<{ buffer: Buffer, mimetype: string, ptt: boolean }>}
 */
export async function applyAudioFilter(inputBuffer, filterStr, asVoiceNote = true) {
  if (asVoiceNote) {
    const oggBuf = await convertToOpusVoiceNote(inputBuffer, filterStr);
    return {
      buffer: oggBuf,
      mimetype: "audio/ogg; codecs=opus",
      ptt: true,
    };
  }

  const id = `${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
  const inPath = path.join(TMP_DIR, `fx_in_${id}.tmp`);
  const outPath = path.join(TMP_DIR, `fx_out_${id}.mp3`);

  try {
    fs.writeFileSync(inPath, inputBuffer);
    const ffmpegBin = await getFfmpegBin();
    await execFileAsync(
      ffmpegBin,
      [
        "-y",
        "-i",
        inPath,
        "-af",
        filterStr,
        "-vn",
        "-c:a",
        "libmp3lame",
        "-b:a",
        "128k",
        "-ar",
        "44100",
        outPath,
      ],
      { timeout: 45000 }
    );

    const outBuf = fs.readFileSync(outPath);
    if (!isValidMp3Buffer(outBuf)) {
      throw new Error("ملف MP3 الناتج غير صالح");
    }
    return {
      buffer: outBuf,
      mimetype: "audio/mpeg",
      ptt: false,
    };
  } finally {
    if (fs.existsSync(inPath)) {
      try { fs.unlinkSync(inPath); } catch {}
    }
    if (fs.existsSync(outPath)) {
      try { fs.unlinkSync(outPath); } catch {}
    }
  }
}

const handler = async (m, { conn, command, text, args }) => {
  const rawCmd = command?.toLowerCase() || "";
  const normCmd = normalizeArabic(rawCmd);

  // 1. استعراض قائمة المؤثرات الصوتية
  if (normCmd === normalizeArabic("فلاتر_صوت") || normCmd === normalizeArabic("الاصوات") || normCmd === "voicelist") {
    const list = [...VOICE_EFFECTS_LIST, ...EXTRA_EFFECTS]
      .map((info, idx) => `${idx + 1}. *.${info.cmd}* (${info.alias}) — ${info.desc}`)
      .join("\n");

    const msg = `🎙️ *استوديو المؤثرات الصوتية وتغيير الأصوات (30+ فلتر)* 🎙️

📌 *طريقة الاستخدام:*
رد على أي رسالة صوتية أو مقطع صوتي بأحد الأوامر التالية:

${list}

🎚️ *تحكم حر في النبرة والسرعة:*
• *.نبرة <0.5 إلى 2.0>* — تغيير سرعة الصوت (مثال: \`.نبرة 1.3\`)
• *.طبقة <0.5 إلى 2.0>* — تغيير طبقة الصوت Pitch (مثال: \`.طبقة 0.8\`)

🗣️ *تحويل النص إلى كلام (TTS):*
• *.انطق <النص>* — نطق نص بصوت واضح (يدعم النصوص الطويلة تلقائياً)
• *.انطق ذكر <النص>* — نطق بصوت رجالي
• *.انطق انثى <النص>* — نطق بصوت نسائي
• *.انطق en <النص>* — نطق بلغة محددة (\`ar\`, \`en\`, \`fr\`, \`es\`, \`ja\`, \`tr\`...)`;

    return m.reply(msg);
  }

  // 2. تحويل النص إلى صوت (TTS) بصيغة OGG/Opus متوافقة مع واتساب
  if (normCmd === normalizeArabic("انطق") || normCmd === normalizeArabic("قول") || normCmd === "tts") {
    const quotedText = m.quoted?.text || m.quoted?.caption || "";
    const parsed = parseTtsInput(text, quotedText);

    if (!parsed.text) {
      return m.reply(
        "*🗣️ أرسل النص الذي تريد نطقه أو رد على رسالة نصية!*\n" +
          "*مثال:* `.انطق السلام عليكم ورحمة الله`\n" +
          "*أوضاع الأداء:*\n" +
          "• `.انطق توجي こんにちは` — صوت توجي (Fish Audio)\n" +
          "• `.انطق ja توجي よろしくお願いします`\n" +
          "• `.انطق ja جوكر こんにちは`\n" +
          "• `.انطق جوكر こんにちは` (ياباني تلقائياً)\n" +
          "• `.انطق ja شرير / انمي / درامي / فخم ...`\n" +
          "• `.انطق ذكر مرحبا بكم` أو `.انطق en Welcome`"
      );
    }

    try {
      const oggBuffer = await generateVoiceNoteTTS(parsed.text, {
        lang: parsed.lang,
        gender: parsed.gender,
        style: parsed.style,
      });

      await conn.sendMessage(
        m.chat,
        {
          audio: oggBuffer,
          mimetype: "audio/ogg; codecs=opus",
          ptt: true,
        },
        { quoted: m }
      );

      if (oggBuffer?.__fishFallback) {
        await m.reply("⚠️ تعذّر استخدام صوت Fish Audio، تم التحويل تلقائياً إلى صوت احتياطي.");
      }
    } catch (e) {
      console.error("[TTS Error]:", e);
      return m.reply([
      `╭─┈─┈─⟞ ❌ خطأ ⟝─┈─┈─╮`,
      `┃ تعذر توليد المقطع الصوتي حالياً، يرجى المحاولة مرة أخرى.`,
      `╰─┈─┈─⟞ ⚔️ ⟝─┈─┈─╯`,
    ].join("\n"));
    }
    return;
  }

  // 2b. فحص أصوات Fish (للمطور فقط)
  if (normCmd === normalizeArabic("فحص_صوت") || normCmd === "checkvoice") {
    const isOwner = m.isOwner || m.sender === global?.owner || (Array.isArray(global?.owner) && global.owner.some((o) => String(o).includes(m.sender.split("@")[0])));
    if (!isOwner) {
      return m.reply("⚠️ هذا الأمر للمطور فقط.");
    }
    const apiKey = String(process.env.FISH_AUDIO_API_KEY || process.env.FISH_API_KEY || "").trim();
    if (!apiKey) {
      return m.reply([
      `╭─┈─┈─⟞ ❌ خطأ ⟝─┈─┈─╮`,
      `┃ FISH_AUDIO_API_KEY غير مضبوط.`,
      `╰─┈─┈─⟞ ⚔️ ⟝─┈─┈─╯`,
    ].join("\n"));
    }
    const voices = [
      { name: "توجي", id: String(process.env.FISH_VOICE_TOJI || "").trim() },
      { name: "JA أنثى", id: String(process.env.FISH_VOICE_JA_FEMALE || "").trim() },
      { name: "JA ذكر", id: String(process.env.FISH_VOICE_JA_MALE || "").trim() },
    ];
    const results = [];
    for (const v of voices) {
      if (!v.id) {
        results.push(`• ${v.name}: ❌ غير مضبوط (المتغير فارغ)`);
        continue;
      }
      try {
        const buf = await generateFishAudioChunk("テストです。", v.id);
        results.push(`• ${v.name}: ✅ نجح (${buf.length} بايت)`);
      } catch (err) {
        results.push(`• ${v.name}: ❌ فشل — ${String(err?.message || err).slice(0, 120)}`);
      }
    }
    return m.reply("🔬 *نتيجة فحص أصوات Fish Audio:*\n\n" + results.join("\n"));
  }

  // 3. التحكم الحر في السرعة (.نبرة) أو الطبقة (.طبقة) أو الفلاتر الجاهزة
  const quoted = m.quoted ? m.quoted : m;
  const mime = (quoted.msg || quoted).mimetype || quoted.mediaType || "";

  if (!/audio|video/.test(mime)) {
    return m.reply(`*🎙️ يرجى الرد على رسالة صوتية أو مقطع صوتي لتطبيق تأثير (${command})!*`);
  }

  let filterStr = "";
  if (normCmd === normalizeArabic("نبرة")) {
    const rate = parseFloat(args[0]);
    if (isNaN(rate) || rate < 0.5 || rate > 2.0) {
      return m.reply("*⚠️ حدد قيمة بين 0.5 و 2.0*\n*مثال:* `.نبرة 1.25`");
    }
    filterStr = `atempo=${rate}`;
  } else if (normCmd === normalizeArabic("طبقة")) {
    const pitch = parseFloat(args[0]);
    if (isNaN(pitch) || pitch < 0.5 || pitch > 2.0) {
      return m.reply("*⚠️ حدد قيمة بين 0.5 و 2.0*\n*مثال:* `.طبقة 0.8`");
    }
    const tempoFix = Math.min(2.0, Math.max(0.5, +(1 / pitch).toFixed(2)));
    filterStr = `asetrate=44100*${pitch},aresample=44100,atempo=${tempoFix}`;
  } else {
    const effect = NORMALIZED_EFFECT_MAP.get(normCmd);
    if (!effect) return m.reply("🎙️ مؤثر صوتي غير معروف — اكتب *.فلاتر_صوت* لعرض القائمة.");
    filterStr = effect.filter;
  }

  try {
    const media = await quoted.download();
    if (!media || !Buffer.isBuffer(media) || media.length === 0) {
      return m.reply([
      `╭─┈─┈─⟞ ❌ خطأ ⟝─┈─┈─╮`,
      `┃ تعذر تحميل المقطع الصوتي.`,
      `╰─┈─┈─⟞ ⚔️ ⟝─┈─┈─╯`,
    ].join("\n"));
    }

    const sendAsVoiceNote = quoted.ptt !== false;
    const processed = await applyAudioFilter(media, filterStr, sendAsVoiceNote);

    await conn.sendMessage(
      m.chat,
      {
        audio: processed.buffer,
        mimetype: processed.mimetype,
        ptt: processed.ptt,
      },
      { quoted: m }
    );
  } catch (err) {
    console.error("[Voice Effect Error]:", err);
    return m.reply([
      `╭─┈─┈─⟞ ❌ خطأ ⟝─┈─┈─╮`,
      `┃ حدث خطأ أثناء معالجة الصوت، تأكد من أن المقطع الصوتي صالح.`,
      `╰─┈─┈─⟞ ⚔️ ⟝─┈─┈─╯`,
    ].join("\n"));
  }
};

const allEffectCommands = [...VOICE_EFFECTS_LIST, ...EXTRA_EFFECTS].flatMap((e) => [e.cmd, e.alias]);

const duplicateEffectCommands = new Set([
  "ثقيل", "صوت_عميق", "سريع", "بطيء", "نايتكور", "عكس_صوت", "روبوت", "صدى",
  "ثلاثي_الابعاد", "ترديد", "فلانجر", "ارتجاف", "كورس", "طبقة_عالية",
  "مشوه", "مضخم", "صاخب", "سمين", "سنجاب", "نبض", "ناعم", "عميق", "شبح",
]);
handler.command = [
  "فلاتر_صوت",
  "الاصوات",
  "انطق",
  "قول",
  "فحص_صوت",
  "نبرة",
  "طبقة",
  ...allEffectCommands.filter((c) => c && !/[A-Za-z]/.test(c) && !duplicateEffectCommands.has(c)),
];
handler.category = "voices";
handler.usage = [
  "فلاتر_صوت",
  "انطق <نص>",
  "فحص_صوت",
  "نبرة <0.5-2.0>",
  "طبقة <0.5-2.0>",
  ...[...VOICE_EFFECTS_LIST, ...EXTRA_EFFECTS]
    .map((e) => e.cmd)
    .filter((c) => c && !/[A-Za-z]/.test(c) && !duplicateEffectCommands.has(c)),
];

export default handler;
