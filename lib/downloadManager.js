/**
 * MUSASHI Download Manager
 * Provides caching, progress tracking, temp file cleanup, and retry logic
 * for media downloads across all download plugins.
 */

import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const CACHE_DIR = path.resolve(__dirname, "..", "tmp", "download_cache");
const TEMP_DIR = path.resolve(__dirname, "..", "tmp", "downloads");

// Ensure directories exist
if (!fs.existsSync(CACHE_DIR)) {
    fs.mkdirSync(CACHE_DIR, { recursive: true });
}
if (!fs.existsSync(TEMP_DIR)) {
    fs.mkdirSync(TEMP_DIR, { recursive: true });
}

// In-memory download cache: URL -> { filepath, timestamp, size, mime }
const downloadCache = new Map();

// Active downloads tracking: URL -> { status, progress, total, chunks }
const activeDownloads = new Map();

// Cleanup interval: remove cache entries older than 1 hour
const CACHE_TTL = 60 * 60 * 1000;
const MAX_CACHE_SIZE = 500 * 1024 * 1024; // 500 MB

let cleanupTimer = null;

function startCacheCleanup() {
    if (cleanupTimer) clearInterval(cleanupTimer);
    cleanupTimer = setInterval(() => {
        const now = Date.now();
        let totalSize = 0;
        const entries = [];

        for (const [url, entry] of downloadCache.entries()) {
            totalSize += entry.size || 0;
            entries.push({ url, entry });
        }

        // Remove expired entries
        for (const { url, entry } of entries) {
            if (now - entry.timestamp > CACHE_TTL) {
                try { if (fs.existsSync(entry.filepath)) fs.unlinkSync(entry.filepath); } catch {}
                downloadCache.delete(url);
            }
        }

        // If cache too large, remove oldest entries
        if (totalSize > MAX_CACHE_SIZE) {
            const sorted = entries.sort((a, b) => a.entry.timestamp - b.entry.timestamp);
            for (const { url, entry } of sorted) {
                if (totalSize <= MAX_CACHE_SIZE * 0.8) break;
                try { if (fs.existsSync(entry.filepath)) fs.unlinkSync(entry.filepath); } catch {}
                totalSize -= entry.size || 0;
                downloadCache.delete(url);
            }
        }
    }, 10 * 60 * 1000).unref?.();
}

startCacheCleanup();

/**
 * Generate a safe cache key from a URL.
 */
function cacheKeyFromUrl(url) {
    let hash = 0;
    for (let i = 0; i < url.length; i++) {
        const char = url.charCodeAt(i);
        hash = ((hash << 5) - hash) + char;
        hash = hash & hash; // Convert to 32bit integer
    }
    return `dl_${Math.abs(hash)}_${Date.now().toString(36)}`;
}

/**
 * Check if a URL has a cached download that is still valid.
 */
export function getCachedDownload(url) {
    // Simple key: use the URL directly for lookup
    for (const [key, entry] of downloadCache.entries()) {
        if (entry.url === url && Date.now() - entry.timestamp < CACHE_TTL) {
            if (fs.existsSync(entry.filepath)) {
                return entry;
            }
        }
    }
    return null;
}

/**
 * Store a downloaded file in cache.
 */
export function cacheDownload(url, filepath, size, mime) {
    downloadCache.set(url, {
        url,
        filepath,
        size,
        mime,
        timestamp: Date.now(),
    });
}

/**
 * Get download progress for an active download.
 */
export function getDownloadProgress(url) {
    return activeDownloads.get(url) || null;
}

/**
 * Set download progress for an active download.
 */
export function setDownloadProgress(url, { status, progress = 0, total = 0 }) {
    activeDownloads.set(url, { status, progress, total, updatedAt: Date.now() });
}

/**
 * Remove download progress tracking.
 */
export function removeDownloadProgress(url) {
    activeDownloads.delete(url);
}

/**
 * Download a file with progress tracking, caching, and retry support.
 * @param {string} url - The URL to download
 * @param {Object} options - Download options
 * @param {number} options.timeoutMs - Timeout in milliseconds (default 120000)
 * @param {number} options.maxRetries - Maximum retry attempts (default 3)
 * @param {Function} options.onProgress - Progress callback (received, total)
 * @param {boolean} options.useCache - Whether to use cache (default true)
 * @returns {Promise<{ filepath, size, mime, url }>}
 */
export async function downloadWithCache(url, {
    timeoutMs = 120000,
    maxRetries = 3,
    onProgress = null,
    useCache = true,
} = {}) {
    // Check cache first
    if (useCache) {
        const cached = getCachedDownload(url);
        if (cached) {
            setDownloadProgress(url, { status: "cached", progress: 100, total: cached.size });
            return cached;
        }
    }

    // Check if already downloading
    const existing = activeDownloads.get(url);
    if (existing && existing.status === "downloading") {
        // Wait for the existing download to complete
        return new Promise((resolve, reject) => {
            const checkInterval = setInterval(() => {
                const entry = activeDownloads.get(url);
                if (!entry) {
                    clearInterval(checkInterval);
                    const cached = getCachedDownload(url);
                    if (cached) resolve(cached);
                    else reject(new Error("Download tracking lost"));
                } else if (entry.status === "completed") {
                    clearInterval(checkInterval);
                    const cached = getCachedDownload(url);
                    if (cached) resolve(cached);
                    else reject(new Error("Download completed but not cached"));
                } else if (entry.status === "failed") {
                    clearInterval(checkInterval);
                    reject(new Error(entry.error || "Download failed"));
                }
            }, 500);
        });
    }

    setDownloadProgress(url, { status: "downloading", progress: 0, total: 0 });

    let lastError = null;
    for (let attempt = 1; attempt <= maxRetries; attempt++) {
        const controller = new AbortController();
        // مؤقت يغطي الاتصال *وقراءة الجسم* معاً، ويُعاد ضبطه مع كل جزء يصل،
        // حتى لا يبقى التحميل معلّقاً إلى الأبد إذا توقّف المزوّد عن الإرسال.
        let timer = setTimeout(() => controller.abort(), timeoutMs);
        const resetTimer = () => {
            clearTimeout(timer);
            timer = setTimeout(() => controller.abort(), timeoutMs);
        };

        try {
            const res = await fetch(url, {
                signal: controller.signal,
                headers: {
                    // بعض المضيفين يرفضون وكيلاً معيناً (403) — نبدّل الوكيل مع كل محاولة
                    "user-agent": [
                        "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36",
                        "curl/8.5.0",
                        "Mozilla/5.0 (Macintosh; Intel Mac OS X 10.15; rv:126.0) Gecko/20100101 Firefox/126.0",
                    ][Math.min(attempt - 1, 2)],
                    accept: "*/*",
                },
            });

            if (!res.ok) throw new Error(`HTTP ${res.status}`);

            const total = Number(res.headers.get("content-length")) || 0;
            const mime = res.headers.get("content-type") || "application/octet-stream";

            // بعض المزوّدين يعيدون صفحة HTML/JSON بدل الملف الحقيقي — تُرفض فوراً
            if (/text\/html|application\/json/i.test(mime)) {
                throw new Error("المزوّد أعاد صفحة ويب بدل الملف (رابط غير مباشر)");
            }

            const ext = mime.includes("video") ? ".mp4" : mime.includes("audio") ? ".mp3" : mime.includes("image") ? ".jpg" : ".bin";

            const filepath = path.join(TEMP_DIR, `${cacheKeyFromUrl(url)}_${Date.now()}${ext}`);
            const fileStream = fs.createWriteStream(filepath);

            let received = 0;
            const body = res.body;

            if (!body) throw new Error("No response body");

            const reader = body.getReader();

            while (true) {
                resetTimer();
                const { done, value } = await reader.read();
                if (done) break;

                received += value.length;
                if (!fileStream.write(value)) {
                    await new Promise((resolve) => fileStream.once("drain", resolve));
                }

                if (onProgress) onProgress(received, total);
                setDownloadProgress(url, { status: "downloading", progress: total > 0 ? Math.round((received / total) * 100) : 0, total });
            }

            clearTimeout(timer);

            await new Promise((resolve, reject) => {
                fileStream.end(() => resolve());
                fileStream.on("finish", resolve);
                fileStream.on("error", reject);
            });

            const stat = fs.statSync(filepath);

            // ملف فارغ أو تالف = فشل، حتى لا نرسل شيئاً معطوباً للمستخدم
            if (stat.size < 1024) {
                try { fs.unlinkSync(filepath); } catch {}
                throw new Error("الملف الناتج فارغ أو تالف");
            }

            // فحص أول بايتات الملف: صفحة HTML متخفية ليست وسائط
            try {
                const fd = fs.openSync(filepath, "r");
                const probe = Buffer.alloc(64);
                fs.readSync(fd, probe, 0, 64, 0);
                fs.closeSync(fd);
                const head = probe.toString("utf8").trim().toLowerCase();
                if (head.startsWith("<!doctype") || head.startsWith("<html")) {
                    try { fs.unlinkSync(filepath); } catch {}
                    throw new Error("المحتوى المنزّل صفحة ويب وليس ملفاً");
                }
            } catch (sniffError) {
                if (sniffError?.message?.includes("صفحة ويب")) throw sniffError;
            }

            const result = {
                filepath,
                size: stat.size,
                mime,
                url,
            };

            // Cache the result
            if (useCache) {
                cacheDownload(url, filepath, stat.size, mime);
            }

            setDownloadProgress(url, { status: "completed", progress: 100, total: stat.size });
            return result;

        } catch (err) {
            clearTimeout(timer);
            lastError = err;
            setDownloadProgress(url, { status: "failed", progress: 0, total: 0, error: err.message });

            if (attempt < maxRetries) {
                // Wait before retry (exponential backoff)
                await new Promise(resolve => setTimeout(resolve, 1000 * attempt));
            }
        }
    }

    throw lastError || new Error("Download failed after all retries");
}

/**
 * Clean up a downloaded file from temp directory.
 */
export function cleanupFile(filepath) {
    try {
        if (fs.existsSync(filepath)) {
            fs.unlinkSync(filepath);
        }
    } catch {}
}

/**
 * Clean up all temp download files older than specified minutes.
 */
export function cleanupOldTempFiles(maxAgeMinutes = 30) {
    const maxAge = maxAgeMinutes * 60 * 1000;
    const now = Date.now();
    let cleaned = 0;

    try {
        const files = fs.readdirSync(TEMP_DIR);
        for (const file of files) {
            const filePath = path.join(TEMP_DIR, file);
            try {
                const stat = fs.statSync(filePath);
                if (now - stat.mtimeMs > maxAge) {
                    fs.unlinkSync(filePath);
                    cleaned++;
                }
            } catch {}
        }
    } catch {}

    return cleaned;
}

/**
 * Get cache statistics.
 */
export function getCacheStats() {
    let totalSize = 0;
    for (const entry of downloadCache.values()) {
        totalSize += entry.size || 0;
    }
    return {
        entries: downloadCache.size,
        totalSize,
        activeDownloads: activeDownloads.size,
    };
}

/**
 * Get the temp directory path.
 */
export function getTempDir() {
    return TEMP_DIR;
}

/**
 * Get the cache directory path.
 */
export function getCacheDir() {
    return CACHE_DIR;
}

export default {
    downloadWithCache,
    getCachedDownload,
    cacheDownload,
    getDownloadProgress,
    setDownloadProgress,
    removeDownloadProgress,
    cleanupFile,
    cleanupOldTempFiles,
    getCacheStats,
    getTempDir,
    getCacheDir,
};