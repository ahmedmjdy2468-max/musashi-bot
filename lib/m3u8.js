// ─────────────────────────────────────────────
// Al-Jin · lib/m3u8.js
// Dedicated HLS downloader wrapper (lazy @lzwme/m3u8-dl with built-in FFmpeg fallback)
// ─────────────────────────────────────────────

import fs from 'node:fs';
import path from 'node:path';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { ffmpegPath } from './ffmpeg-resolver.js';
import { getMaxDownloadBytes, fmtMB } from '../core/limits.js';

const execFileAsync = promisify(execFile);
const TMP_M3U8_DIR = path.join(process.cwd(), 'vault', 'tmp', 'm3u8');

let _m3u8Mod = undefined;
async function loadM3u8Module() {
  if (_m3u8Mod !== undefined) return _m3u8Mod;
  try {
    _m3u8Mod = await import('@lzwme/m3u8-dl');
  } catch {
    _m3u8Mod = null;
  }
  return _m3u8Mod;
}

/**
 * Closes the background worker pool if active to prevent idle worker handles.
 */
export function closeM3u8Pool() {
  try {
    if (_m3u8Mod?.workPollPublic && typeof _m3u8Mod.workPollPublic.close === 'function') {
      _m3u8Mod.workPollPublic.close();
    }
  } catch {}
}

async function downloadWithFfmpeg(url, targetPath, headers = {}) {
  const args = ['-y'];
  const headerLines = Object.entries(headers || {})
    .filter(([k, v]) => k && v)
    .map(([k, v]) => `${k}: ${v}`)
    .join('\r\n');
  if (headerLines) {
    args.push('-headers', `${headerLines}\r\n`);
  }
  args.push('-i', url, '-c', 'copy', '-bsf:a', 'aac_adtstoasc', '-movflags', '+faststart', targetPath);
  await execFileAsync(ffmpegPath || 'ffmpeg', args, { timeout: 10 * 60 * 1000 });
  return targetPath;
}

/**
 * Downloads an HLS .m3u8 stream to a local MP4 file.
 * Uses @lzwme/m3u8-dl if installed, otherwise falls back cleanly to FFmpeg without crashing boot.
 */
export async function downloadHlsStream(url, opts = {}) {
  fs.mkdirSync(TMP_M3U8_DIR, { recursive: true });
  const maxBytes = getMaxDownloadBytes();
  const filename = opts.filename || `hls_${Date.now()}_${Math.floor(Math.random() * 1000)}`;
  const targetPath = path.join(TMP_M3U8_DIR, `${filename}.mp4`);

  const mod = await loadM3u8Module();
  if (!mod?.m3u8Download) {
    try {
      await downloadWithFfmpeg(url, targetPath, opts.headers || {});
      if (!fs.existsSync(targetPath)) {
        throw new Error('HLS download via FFmpeg failed to produce output file');
      }
      const stat = fs.statSync(targetPath);
      if (stat.size > maxBytes) {
        try { fs.unlinkSync(targetPath); } catch {}
        throw new Error(`File size (${fmtMB(stat.size)} MB) exceeds limit (${fmtMB(maxBytes)} MB)`);
      }
      return targetPath;
    } catch (err) {
      if (fs.existsSync(targetPath)) {
        try { fs.unlinkSync(targetPath); } catch {}
      }
      throw err;
    }
  }

  let aborted = false;
  const dlOptions = {
    url,
    saveDir: TMP_M3U8_DIR,
    filename,
    ffmpegPath,
    delCache: true,
    showProgress: false,
    headers: opts.headers || {},
    onProgress: (_finished, _total, _info, stats) => {
      if (stats?.downloadedSize && stats.downloadedSize > maxBytes) {
        aborted = true;
        mod.m3u8DLStop?.(url);
      }
      if (typeof opts.onProgress === 'function') {
        opts.onProgress(stats);
      }
    },
  };

  try {
    const res = await mod.m3u8Download(url, dlOptions);

    if (aborted) {
      throw new Error(`Download exceeded maximum allowed limit (${fmtMB(maxBytes)} MB)`);
    }

    const finalPath = res?.filepath || targetPath;
    if (!fs.existsSync(finalPath)) {
      throw new Error(res?.errmsg || 'HLS download failed to produce output file');
    }

    const stat = fs.statSync(finalPath);
    if (stat.size > maxBytes) {
      try { fs.unlinkSync(finalPath); } catch {}
      throw new Error(`File size (${fmtMB(stat.size)} MB) exceeds limit (${fmtMB(maxBytes)} MB)`);
    }

    return finalPath;
  } catch (err) {
    mod.m3u8DLStop?.(url);
    if (fs.existsSync(targetPath)) {
      try { fs.unlinkSync(targetPath); } catch {}
    }
    throw err;
  } finally {
    closeM3u8Pool();
  }
}
