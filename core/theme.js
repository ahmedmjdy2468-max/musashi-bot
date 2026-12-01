/**
 * 🔱 MUSASHI BOT — Official Developer, Bot, Channel & Instance Configuration 🔱
 * Centralized source of truth for developer identity, official channel, and default instance configuration.
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { normalizeArabic, parseFlexibleCommand } from "./normalizeArabic.js";

const execFileAsync = promisify(execFile);

const __dirname = path.dirname(fileURLToPath(import.meta.url));
export const ASSETS_DIR = path.resolve(__dirname, "..", "assets");
export const MUSASHI_MEDIA_DIR = path.join(ASSETS_DIR, "musashi");
export const VIDEO_CACHE_DIR = path.resolve(__dirname, "..", "tmp", "video_cache");

let _cachedFfmpegBin = null;

/**
 * الحصول على مسار ffmpeg المتاح (ffmpeg-static أو متغير البيئة أو ffmpeg في النظام)
 * @returns {Promise<string>}
 */
export async function getFfmpegBin() {
    if (_cachedFfmpegBin) return _cachedFfmpegBin;
    if (process.env.FFMPEG_PATH && fs.existsSync(process.env.FFMPEG_PATH)) {
        _cachedFfmpegBin = process.env.FFMPEG_PATH;
        return _cachedFfmpegBin;
    }
    try {
        const installerMod = await import("@ffmpeg-installer/ffmpeg");
        const installerPath = (installerMod.default || installerMod)?.path;
        if (typeof installerPath === "string" && fs.existsSync(installerPath)) {
            try { fs.chmodSync(installerPath, 0o755); } catch {}
            _cachedFfmpegBin = installerPath;
            return _cachedFfmpegBin;
        }
    } catch {}
    try {
        const mod = await import("ffmpeg-static");
        const binPath = mod.default || mod;
        if (typeof binPath === "string") {
            if (!fs.existsSync(binPath)) {
                const installScript = path.join(path.dirname(binPath), "install.js");
                if (fs.existsSync(installScript)) {
                    try {
                        await execFileAsync(process.execPath, [installScript], { timeout: 60000 });
                    } catch {}
                }
            }
            if (fs.existsSync(binPath)) {
                try { fs.chmodSync(binPath, 0o755); } catch {}
                _cachedFfmpegBin = binPath;
                return _cachedFfmpegBin;
            }
        }
    } catch {}
    const localScratchBin = path.resolve(__dirname, "..", "..", "ffmpeg-bin", "node_modules", "ffmpeg-static", process.platform === "win32" ? "ffmpeg.exe" : "ffmpeg");
    if (fs.existsSync(localScratchBin)) {
        _cachedFfmpegBin = localScratchBin;
        return _cachedFfmpegBin;
    }
    _cachedFfmpegBin = "ffmpeg";
    return _cachedFfmpegBin;
}

try {
    if (!fs.existsSync(MUSASHI_MEDIA_DIR)) {
        fs.mkdirSync(MUSASHI_MEDIA_DIR, { recursive: true });
    }
} catch {}

const IMAGE_EXTENSIONS = new Set([".jpg", ".jpeg", ".png", ".webp"]);
const VIDEO_EXTENSIONS = new Set([".mp4", ".mov", ".mkv", ".webm"]);

/**
 * قراءة جميع ملفات الصور الموجودة في assets/musashi/ تلقائياً بدون اشتراط أسماء محددة
 * @returns {string[]}
 */
export function getMusashiImages() {
    const found = [];
    try {
        if (fs.existsSync(MUSASHI_MEDIA_DIR)) {
            const entries = fs.readdirSync(MUSASHI_MEDIA_DIR, { withFileTypes: true });
            for (const entry of entries) {
                if (entry.isFile()) {
                    const ext = path.extname(entry.name).toLowerCase();
                    if (IMAGE_EXTENSIONS.has(ext)) {
                        found.push(path.join(MUSASHI_MEDIA_DIR, entry.name));
                    }
                }
            }
        }
    } catch {}

    if (found.length > 0) return found;

    // احتياطي من مجلد assets العام إذا كان مجلد musashi فارغاً
    try {
        if (fs.existsSync(ASSETS_DIR)) {
            const entries = fs.readdirSync(ASSETS_DIR, { withFileTypes: true });
            for (const entry of entries) {
                if (entry.isFile()) {
                    const ext = path.extname(entry.name).toLowerCase();
                    if (IMAGE_EXTENSIONS.has(ext)) {
                        found.push(path.join(ASSETS_DIR, entry.name));
                    }
                }
            }
        }
    } catch {}

    return found.length > 0
        ? found
        : [
              path.join(ASSETS_DIR, "musashi3.jpg"),
              path.join(ASSETS_DIR, "musashi1.png"),
              path.join(ASSETS_DIR, "musashi2.png"),
          ];
}

/**
 * قراءة جميع ملفات الفيديو الموجودة في assets/musashi/ تلقائياً
 * @returns {string[]}
 */
export function getMusashiVideos() {
    const found = [];
    try {
        if (fs.existsSync(MUSASHI_MEDIA_DIR)) {
            const entries = fs.readdirSync(MUSASHI_MEDIA_DIR, { withFileTypes: true });
            for (const entry of entries) {
                if (entry.isFile()) {
                    const ext = path.extname(entry.name).toLowerCase();
                    if (VIDEO_EXTENSIONS.has(ext)) {
                        found.push(path.join(MUSASHI_MEDIA_DIR, entry.name));
                    }
                }
            }
        }
    } catch {}

    if (found.length > 0) return found.sort((a, b) => path.basename(a).localeCompare(path.basename(b)));

    // احتياطي من assets/ping.mp4 إن وجد
    const legacyPingVideo = path.join(ASSETS_DIR, "ping.mp4");
    if (fs.existsSync(legacyPingVideo)) {
        return [legacyPingVideo];
    }
    return [];
}

/**
 * اختيار صورة عشوائية من assets/musashi/
 * @returns {string}
 */
export function getRandomMusashiImage() {
    const images = getMusashiImages();
    return images[Math.floor(Math.random() * images.length)];
}

let _lastPickedVideo = null;

/**
 * اختيار فيديو عشوائي من assets/musashi/ مع تجنّب تكرار نفس الفيديو مرتين متتاليتين
 * @returns {string | null}
 */
export function getRandomMusashiVideo() {
    const videos = getMusashiVideos();
    if (!videos.length) return null;
    if (videos.length === 1) return videos[0];
    const pool = videos.filter((v) => v !== _lastPickedVideo);
    const chosen = (pool.length ? pool : videos)[Math.floor(Math.random() * (pool.length ? pool.length : videos.length))];
    _lastPickedVideo = chosen;
    return chosen;
}

/**
 * اختيار فيديو محدد برقمه (1..N) من assets/musashi/
 * @param {number} index1Based
 * @returns {string | null}
 */
export function getMusashiVideoByIndex(index1Based) {
    const videos = getMusashiVideos();
    const n = Number(index1Based);
    if (!Number.isInteger(n) || n < 1 || n > videos.length) return null;
    return videos[n - 1];
}

/**
 * فحص الفيديو وضغطه/تحويله بـ ffmpeg تلقائياً إذا كان أكبر من 10MB أو ليس بصيغة H.264/AAC
 * حتى يعمل على كل الهواتف في واتساب
 * @param {string} videoPath
 * @returns {Promise<string>} مسار الفيديو الجاهز للإرسال
 */
export async function ensureOptimizedVideo(videoPath) {
    if (!videoPath || !fs.existsSync(videoPath)) return videoPath;

    try {
        const stat = fs.statSync(videoPath);
        const MAX_BYTES = 10 * 1024 * 1024; // 10MB
        const isTooLarge = stat.size > MAX_BYTES;

        if (!fs.existsSync(VIDEO_CACHE_DIR)) {
            fs.mkdirSync(VIDEO_CACHE_DIR, { recursive: true });
        }

        const baseName = path.basename(videoPath, path.extname(videoPath));
        const cacheFile = path.join(
            VIDEO_CACHE_DIR,
            `${baseName}_${stat.size}_${Math.floor(stat.mtimeMs)}_h264.mp4`
        );

        if (fs.existsSync(cacheFile) && fs.statSync(cacheFile).size > 1000) {
            return cacheFile;
        }

        // فحص الترميز عبر ffmpeg -i
        const ffmpegBin = await getFfmpegBin();
        let isH264 = false;
        let isAacOrNoAudio = true;
        try {
            await execFileAsync(ffmpegBin, ["-hide_banner", "-i", videoPath], { timeout: 10000 });
        } catch (err) {
            const stderr = String(err?.stderr || "");
            isH264 = /Video:\s*h264/i.test(stderr);
            const hasAudio = /Audio:\s*/i.test(stderr);
            isAacOrNoAudio = !hasAudio || /Audio:\s*aac/i.test(stderr);
        }

        if (!isTooLarge && isH264 && isAacOrNoAudio) {
            return videoPath;
        }

        // ضغط وتحويل إلى H.264 / AAC متوافق مع جميع الهواتف
        await execFileAsync(
            ffmpegBin,
            [
                "-y",
                "-i",
                videoPath,
                "-c:v",
                "libx264",
                "-preset",
                "fast",
                "-crf",
                isTooLarge ? "28" : "24",
                "-pix_fmt",
                "yuv420p",
                "-vf",
                "scale='min(720,iw)':-2",
                "-c:a",
                "aac",
                "-b:a",
                "128k",
                "-movflags",
                "+faststart",
                cacheFile,
            ],
            { timeout: 60000 }
        );

        if (fs.existsSync(cacheFile) && fs.statSync(cacheFile).size > 1000) {
            return cacheFile;
        }
    } catch {}

    return videoPath;
}

export const BOT = Object.freeze({
    name: "MUSASHI BOT",
    decoratedName: "🔱 MUSASHI BOT 🔱",
    shortName: "MUSASHI",
    phone: "96877843313",
});

export const CURRENT_INSTANCE_OWNER = Object.freeze({
    name: "Ahmed Magdi",
    phone: "96892800531",
    jid: "96892800531@s.whatsapp.net",
    lid: "278430365020405@lid",
});

/**
 * 🔱 MUSASHI owns every credit, signature, label and link in this build.
 * No other project's author names, phone numbers, channels or repositories are shipped.
 *
 * DEVELOPER_* env vars only let THIS instance point the "developer" identity at the
 * person running the bot (defaults to the instance owner), so owner-grade commands
 * such as .نسخ_احتياطي / .التحكم_بالإضافات stay usable without exposing foreign credits.
 */
const _developerPhone =
    String(process.env.DEVELOPER_PHONE || CURRENT_INSTANCE_OWNER.phone).replace(/\D/g, "") ||
    CURRENT_INSTANCE_OWNER.phone;
const _developerName = String(process.env.DEVELOPER_NAME || "AHMED MAGDI").trim() || "AHMED MAGDI";
const _developerLid = String(process.env.DEVELOPER_LID || "").trim();

export const DEVELOPER = Object.freeze({
    name: _developerName,
    displayName: "𝐀𝐇𝐌𝐄𝐃 𝐌𝐀𝐆𝐃𝐈",
    phone: _developerPhone,
    formattedPhone: `+${_developerPhone}`,
    whatsappUrl: `https://wa.me/${_developerPhone}`,
    jid: `${_developerPhone}@s.whatsapp.net`,
    lid: _developerLid,
});

export const OFFICIAL_CHANNEL = Object.freeze({
    name: "MUSASHI",
    inviteUrl: "https://whatsapp.com/channel/0029Vb92AZxK0IBcXxUWEl3L",
    jid: "120363432546133683@newsletter",
});

const _officialSiteUrl = (() => {
    const raw = String(process.env.SITE_PUBLIC_URL || "").trim().replace(/\/+$/, "");
    return /^https:\/\/[^\s/$.?#].[^\s]*$/i.test(raw) ? raw : "https://musashi.cc.cd";
})();

export const OFFICIAL_SITE = Object.freeze({
    name: "MUSASHI Official Site",
    url: _officialSiteUrl,
});

export const IDENTITY = Object.freeze({
    botName: BOT.decoratedName,
    officialBotName: BOT.name,
    shortName: BOT.shortName,
    botPhone: BOT.phone,
    developerName: DEVELOPER.name,
    developerDisplayName: DEVELOPER.displayName,
    developerPhone: DEVELOPER.phone,
    developerFormattedPhone: DEVELOPER.formattedPhone,
    developerJid: DEVELOPER.jid,
    developerLid: DEVELOPER.lid,
    developerWhatsAppUrl: DEVELOPER.whatsappUrl,
    channelName: OFFICIAL_CHANNEL.name,
    channelInviteUrl: OFFICIAL_CHANNEL.inviteUrl,
    channelJid: OFFICIAL_CHANNEL.jid,
    siteUrl: OFFICIAL_SITE.url,
    signature: `موساشي • ${DEVELOPER.name}`,
    creditsFooter: `🔱 MUSASHI BOT 🔱\nالمطور: ${DEVELOPER.name}\nالقناة الرسمية: ${OFFICIAL_CHANNEL.inviteUrl}`,
    themeStyle: "Samurai • Anime • Tech • Purple & Gold",
    colors: {
        primary: "#7B2CBF",   // Royal Samurai Purple
        secondary: "#FFD700", // Katana Gold
        accent: "#00F5D4",    // Cyber Jade Green
    },
    get images() {
        return getMusashiImages();
    },
});

/**
 * In-memory cache of processed 300x300 JPEG thumbnails (quality 70)
 */
export const thumbnailCache = new Map();

/**
 * Loads a local fallback image buffer from assets/musashi or assets directory
 */
export function getFallbackAssetBuffer() {
    const candidates = getMusashiImages();
    for (const imgPath of candidates) {
        try {
            if (fs.existsSync(imgPath)) {
                return fs.readFileSync(imgPath);
            }
        } catch {}
    }
    // 1x1 valid JPEG fallback if assets directory was somehow missing
    return Buffer.from(
        "/9j/4AAQSkZJRgABAQEASABIAAD/2wBDAP//////////////////////////////////////////////////////////////////////////////////////wgALCAABAAEBAREA/8QAFBABAAAAAAAAAAAAAAAAAAAAAP/aAAgBAQABPxA=",
        "base64"
    );
}

/**
 * Downloads or reads an image once, converts it with sharp to a 300x300 JPEG (quality 70),
 * caches it in thumbnailCache (Map), and returns a Buffer for externalAdReply.thumbnail.
 * Falls back to local assets image if download or processing fails.
 */
export async function getThumbnailBuffer(source) {
    const cacheKey = Buffer.isBuffer(source)
        ? `buf:${source.length}:${source.subarray(0, 16).toString("hex")}`
        : typeof source === "string" && source.trim()
          ? source.trim()
          : "default_fallback";

    if (thumbnailCache.has(cacheKey)) {
        return thumbnailCache.get(cacheKey);
    }

    let rawBuffer = null;

    try {
        if (Buffer.isBuffer(source)) {
            rawBuffer = source;
        } else if (source && typeof source === "object" && Buffer.isBuffer(source.buffer)) {
            rawBuffer = source.buffer;
        } else if (typeof source === "string" && source.trim()) {
            const target = source.trim();
            if (/^https?:\/\//i.test(target)) {
                const controller = new AbortController();
                const timer = setTimeout(() => controller.abort(), 8000);
                try {
                    const res = await fetch(target, { signal: controller.signal });
                    if (res.ok) {
                        rawBuffer = Buffer.from(await res.arrayBuffer());
                    }
                } finally {
                    clearTimeout(timer);
                }
            } else {
                const resolvedPath = path.isAbsolute(target)
                    ? target
                    : path.resolve(process.cwd(), target);
                if (fs.existsSync(resolvedPath)) {
                    rawBuffer = fs.readFileSync(resolvedPath);
                }
            }
        }
    } catch {
        rawBuffer = null;
    }

    const isFallback = !rawBuffer || rawBuffer.length === 0;
    if (isFallback) {
        const randomAsset = getRandomMusashiImage();
        if (randomAsset && fs.existsSync(randomAsset)) {
            try {
                rawBuffer = fs.readFileSync(randomAsset);
            } catch {
                rawBuffer = getFallbackAssetBuffer();
            }
        } else {
            rawBuffer = getFallbackAssetBuffer();
        }
    }

    let processedBuffer = rawBuffer;
    try {
        const sharpMod = await import("sharp");
        const sharp = sharpMod.default || sharpMod;
        processedBuffer = await sharp(rawBuffer)
            .resize(300, 300, { fit: "cover" })
            .jpeg({ quality: 70 })
            .toBuffer();
    } catch {
        if (!isFallback) {
            try {
                const fallbackRaw = getFallbackAssetBuffer();
                const sharpMod = await import("sharp");
                const sharp = sharpMod.default || sharpMod;
                processedBuffer = await sharp(fallbackRaw)
                    .resize(300, 300, { fit: "cover" })
                    .jpeg({ quality: 70 })
                    .toBuffer();
            } catch {
                processedBuffer = getFallbackAssetBuffer();
            }
        }
    }

    thumbnailCache.set(isFallback ? "default_fallback" : cacheKey, processedBuffer);
    return processedBuffer;
}

/**
 * Picks a random theme image from assets/musashi/ (or custom bot config if overridden)
 */
export function getThemeImage(bot) {
    const musashiImgs = getMusashiImages();
    if (musashiImgs.length > 0) {
        return musashiImgs[Math.floor(Math.random() * musashiImgs.length)];
    }
    const imgs = bot?.config?.info?.images;
    if (Array.isArray(imgs) && imgs.length > 0) {
        return imgs[Math.floor(Math.random() * imgs.length)];
    }
    if (typeof imgs === "string" && imgs.trim()) return imgs;
    return path.join(ASSETS_DIR, "musashi3.jpg");
}

/**
 * Generates standard WhatsApp contextInfo with externalAdReply in MUSASHI style
 */
export function createAdReplyContext(jid, options = {}) {
    const img = options.img || getThemeImage(options.bot);
    const title = options.title || `${IDENTITY.botName} • ${DEVELOPER.displayName}`;
    const body = options.body || `Developed by ${DEVELOPER.name} (${DEVELOPER.formattedPhone})`;
    const sourceUrl = options.sourceUrl || "";

    // نستخدم فقط الصور المصغّرة المضغوطة (<= 45KB) لمنع فشل تسليم الرسالة (صح واحد ✓) في واتساب
    let thumbBuffer = null;
    if (Buffer.isBuffer(img) && img.length <= 45_000) {
        thumbBuffer = img;
    } else if (typeof img === "string" && thumbnailCache.has(img)) {
        const cached = thumbnailCache.get(img);
        if (Buffer.isBuffer(cached) && cached.length <= 45_000) thumbBuffer = cached;
    }

    const ctx = {
        mentionedJid: Array.isArray(jid) ? jid : jid ? [jid] : [],
    };

    // نرفق externalAdReply فقط عند توفر مصغّرة صغيرة صالحة (أو طلب صريح) لضمان وصول الرسالة بصحّين ✓✓
    if (options.ad === true && thumbBuffer) {
        ctx.externalAdReply = {
            title,
            body,
            thumbnail: thumbBuffer,
            sourceUrl,
            mediaType: 1,
            renderLargerThumbnail: options.large === true,
        };
    }

    // إيقاف forwardedNewsletterMessageInfo الافتراضي (serverMessageId: 0) لأنه يسبب توقف التسليم عند صح واحد (✓) لدى المستلمين
    const allowNewsletter = options.channel === true || process.env.ENABLE_NEWSLETTER_FORWARD === "true";
    if (allowNewsletter) {
        ctx.isForwarded = true;
        ctx.forwardingScore = 1;
        ctx.forwardedNewsletterMessageInfo = {
            newsletterJid: OFFICIAL_CHANNEL.jid,
            newsletterName: OFFICIAL_CHANNEL.name,
            serverMessageId: 0,
        };
    }

    return ctx;
}

/**
 * Formats a unified card / frame with Samurai / Japanese tech styling
 */
export function formatBox(title, lines = [], icon = "⚔️", footer = IDENTITY.signature) {
    const bodyLines = Array.isArray(lines) ? lines : String(lines).split("\n");
    const formattedBody = bodyLines
        .filter(line => line !== null && line !== undefined)
        .map(line => (String(line).trim() ? `┃ ${line}` : "┃"))
        .join("\n");

    return [
        `╭─━─┈─┈─⟞ ${icon} ⟝─┈─┈─━─╮`,
        `┃ *${title}*`,
        `╰─━─┈─┈─⟞ 🟣 ⟝─┈─┈─━─╯`,
        formattedBody,
        `╭─━─┈─┈─⟞ 🔱 ⟝─┈─┈─━─╮`,
        `┃ *${IDENTITY.botName}*`,
        `╰─━─┈─┈─⟞ 🟡 ⟝─┈─┈─━─╯`,
        footer ? `> *${footer}*` : "",
    ]
        .filter(Boolean)
        .join("\n");
}

/**
 * Unified reply wrapper: wraps plain replies in the single MUSASHI frame & signature if not already framed
 */
export function formatUnifiedReply(text, title = IDENTITY.botName, icon = "🔱") {
    if (typeof text !== "string" || !text.trim()) return "";
    const trimmed = text.trim();
    if (trimmed.includes(IDENTITY.signature) || trimmed.includes("╭─┈─┈─⟞")) {
        return trimmed;
    }
    return formatBox(title, trimmed.split("\n"), icon, IDENTITY.signature);
}

/**
 * Formats a section list or status block
 */
export function formatStatusBadge(enabled, activeText = "مفعّل 🟢", inactiveText = "متوقف 🔴") {
    return enabled ? activeText : inactiveText;
}

export { normalizeArabic, parseFlexibleCommand };
