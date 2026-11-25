/**
 * 🔱 MUSASHI BOT · core/limits.js
 * إدارة حدود حجم التحميل وجودة الفيديو (منقول من Al-Jin).
 */
import { inState } from "./paths.js";
import { readJson, writeJsonAtomic } from "./state-io.js";

const FILE = () => inState("limits.json");
const read = () => readJson(FILE(), {});
const save = (patch) => writeJsonAtomic(FILE(), { ...read(), ...patch });

export const DEFAULT_MAX_MB = 300;
export const HARD_MAX_MB = 1500;
export const DEFAULT_VIDEO_AS_DOC_MB = 64;
export const DEFAULT_VIDEO_HEIGHT = 480;
const MIN_MB = 5;

const clampMB = (n) => Math.min(HARD_MAX_MB, Math.max(MIN_MB, Math.round(n)));
const num = (v) => {
  const n = Number(v);
  return Number.isFinite(n) && n > 0 ? n : 0;
};

export function getMaxDownloadMB() {
  const fromSetting = num(read().maxDownloadMB);
  if (fromSetting) return clampMB(fromSetting);
  const fromEnv = num(process.env.MAX_DOWNLOAD_MB || process.env.WRAITH_MAX_DOWNLOAD_MB);
  if (fromEnv) return clampMB(fromEnv);
  return DEFAULT_MAX_MB;
}

export const getMaxDownloadBytes = () => getMaxDownloadMB() * 1024 * 1024;

export function setMaxDownloadMB(mb) {
  if (mb === null || mb === undefined) {
    save({ maxDownloadMB: 0 });
    return getMaxDownloadMB();
  }
  save({ maxDownloadMB: clampMB(mb) });
  return getMaxDownloadMB();
}

export function getDocThresholdBytes() {
  const mb = num(read().videoAsDocMB) || num(process.env.VIDEO_AS_DOC_MB) || DEFAULT_VIDEO_AS_DOC_MB;
  return mb * 1024 * 1024;
}

export function getVideoHeight() {
  const h = num(read().videoHeight) || num(process.env.VIDEO_HEIGHT);
  return h >= 144 && h <= 2160 ? Math.round(h) : DEFAULT_VIDEO_HEIGHT;
}

export function setVideoHeight(h) {
  save({ videoHeight: h ? Math.min(2160, Math.max(144, Math.round(h))) : 0 });
  return getVideoHeight();
}

export function getDownloadTimeoutMs() {
  return Math.min(60 * 60 * 1000, Math.max(120_000, getMaxDownloadMB() * 4000));
}

export const fmtMB = (bytes) => (bytes / (1024 * 1024)).toFixed(1);

export function parseSizeToMB(text) {
  const m = String(text || "").trim().toLowerCase().match(/^(\d+(?:\.\d+)?)\s*(mb|m|gb|g)?$/);
  if (!m) return null;
  const n = parseFloat(m[1]);
  return /^g/.test(m[2] || "") ? n * 1024 : n;
}
