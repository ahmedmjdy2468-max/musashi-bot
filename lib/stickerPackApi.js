/* Al-Jin · lib/stickerPackApi.js
 * زرع واجهة conn.StickerPack(jid, {files|images|file, pack, author, contextInfo}, m)
 * بنفس صيغة نسخة meowsab الرسمية المُحدَّثة (deveni0/meowsab — MIT) كما فُحصت حرفياً من
 * dist/index.mjs: حزمة ZIP من ملصقات WebP 512×512 (بأسماء base64url(sha256)) مع
 * tray_icon.webp، تُرفَع عبر IQ «w:m» ثم POST مباشر إلى /mms/sticker-pack بمفاتيح
 * HKDF «WhatsApp Sticker Pack Keys»، وتُرسَل كـ stickerPackMessage.
 * زرع فقط — دون مساس بنواة meowsab المُخطَّطة (الاستبدال الكامل مرفوض).
 */
import crypto from "node:crypto";
import https from "node:https";
import { spawn } from "node:child_process";
import { exec } from "node:child_process";
import { promisify } from "node:util";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { generateWAMessageFromContent } from "@whiskeysockets/baileys";
import { IDENTITY } from "../core/theme.js";
import { ffmpegPath } from "./ffmpeg-resolver.js";
import { isAnimatedWebp, applyStickerExif } from "./soundSticker.js";

const execAsync = promisify(exec);

export const MAX_PACK_ITEMS = 20;
const DEFAULT_PACK_ITEMS = 10;
const PACK_HKDF_INFO = "WhatsApp Sticker Pack Keys";
const THUMB_HKDF_INFO = "WhatsApp Sticker Pack Thumbnail Keys";
const PACK_MEDIA_PATH = "/mms/sticker-pack";
const THUMB_MEDIA_PATH = "/mms/thumbnail-sticker-pack";

/* ─── أدوات مساعدة ─── */
function sha256(buf) {
  return crypto.createHash("sha256").update(buf).digest();
}

function base64url(buf) {
  return Buffer.from(buf).toString("base64").replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
}

function isWebpBuffer(buf) {
  return (
    Buffer.isBuffer(buf) &&
    buf.length > 12 &&
    buf.toString("ascii", 0, 4) === "RIFF" &&
    buf.toString("ascii", 8, 12) === "WEBP"
  );
}

function isStaticImageBuffer(buf) {
  if (!Buffer.isBuffer(buf) || buf.length < 12) return false;
  const hex = buf.slice(0, 12).toString("hex");
  return (
    hex.startsWith("ffd8ff") ||
    hex.startsWith("89504e470d0a1a0a") ||
    hex.startsWith("424d")
  );
}

function isGifBuffer(buf) {
  return Buffer.isBuffer(buf) && buf.length > 6 && buf.slice(0, 6).toString("ascii").startsWith("GIF8");
}

async function loadPackMedia(source) {
  if (Buffer.isBuffer(source)) return source;
  if (typeof source === "string" && /^https?:\/\//i.test(source)) {
    const res = await fetch(source, { signal: AbortSignal.timeout(60000) });
    if (!res.ok) throw new Error(`StickerPack: download failed (${res.status})`);
    return Buffer.from(await res.arrayBuffer());
  }
  if (source && typeof source === "object" && source.file !== undefined) {
    return loadPackMedia(source.file);
  }
  throw new Error("StickerPack: file must be a Buffer or a URL string");
}

/* ─── تحويل إلى WebP 512×512 عبر FFmpeg (نفس أرجومنتات meowsab الرسمية) ─── */
export async function renderPackWebp(input, { isStatic = false } = {}) {
  const vf =
    "scale=512:512:force_original_aspect_ratio=decrease:flags=fast_bilinear,pad=512:512:(ow-iw)/2:(oh-ih)/2:color=#00000000";
  const args = [
    "-y",
    "-threads",
    "0",
    "-i",
    "pipe:0",
    "-vf",
    isStatic ? `setsar=1,${vf}` : `fps=12,setsar=1,${vf}`,
    "-vcodec",
    "libwebp",
    "-lossless",
    "0",
    "-q:v",
    "75",
    "-compression_level",
    "3",
    "-pix_fmt",
    "yuva420p",
    "-an",
  ];
  if (isStatic) args.push("-frames:v", "1");
  else args.push("-loop", "0");
  args.push("-f", "webp", "pipe:1");

  return new Promise((resolve, reject) => {
    const proc = spawn(ffmpegPath, args, { stdio: ["pipe", "pipe", "pipe"] });
    const out = [];
    const err = [];
    proc.stdout.on("data", (c) => out.push(c));
    proc.stderr.on("data", (c) => err.push(c));
    proc.on("error", reject);
    proc.on("close", (code) => {
      if (code !== 0) {
        return reject(new Error(`ffmpeg exited ${code}: ${Buffer.concat(err).toString().slice(-500)}`));
      }
      const buf = Buffer.concat(out);
      if (!buf.length) return reject(new Error("ffmpeg produced empty output"));
      resolve(buf);
    });
    proc.stdin.on("error", () => {});
    proc.stdin.end(input);
  });
}

/* أيقونة الحزمة 252×252 (mjpeg) كصورة مصغّرة للرسالة */
async function renderTrayThumbnail(webpBuf) {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "musashi-pack-tray-"));
  try {
    const src = path.join(tmp, "tray.webp");
    const out = path.join(tmp, "tray.jpg");
    fs.writeFileSync(src, webpBuf);
    await execAsync(
      `"${ffmpegPath}" -y -i "${src}" -vf "scale=252:252:force_original_aspect_ratio=decrease,pad=252:252:(ow-iw)/2:(oh-ih)/2:color=white" -frames:v 1 -f mjpeg "${out}" -hide_banner -loglevel error`,
      { timeout: 60000, maxBuffer: 1024 * 1024 }
    );
    return fs.readFileSync(out);
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
}

/* ─── بناء حزمة الـ ZIP (jszip متوفرة أصلاً في المشروع) ─── */
export async function buildStickerPackZip(items, { packId, pack, author } = {}) {
  const { default: JSZip } = await import("jszip");
  const zip = new JSZip();
  const processed = [];
  for (const item of items) {
    try {
      const raw = await loadPackMedia(item);
      let webp;
      let isAnimated;
      if (isWebpBuffer(raw)) {
        webp = raw;
        isAnimated = isAnimatedWebp(raw);
      } else {
        const staticInput = isStaticImageBuffer(raw) && !isGifBuffer(raw);
        webp = await renderPackWebp(raw, { isStatic: staticInput });
        isAnimated = !staticInput;
      }
      const stamped = applyStickerExif(webp, {
        pack,
        author,
        emojis: ["\u{1F600}"],
      });
      processed.push({ buffer: stamped, isAnimated });
    } catch (err) {
      console.error(`[StickerPack] item failed: ${err?.message || err}`);
    }
  }
  if (!processed.length) throw new Error("No stickers could be processed");

  const entries = processed.map((s) => {
    const fileName = `${base64url(sha256(s.buffer))}.webp`;
    zip.file(fileName, s.buffer);
    return { fileName, isAnimated: s.isAnimated, emojis: [""], accessibilityLabel: "", isLottie: false, mimetype: "image/webp" };
  });
  const traySource = processed.find((s) => !s.isAnimated)?.buffer || processed[0].buffer;
  const tray = await renderPackWebp(traySource, { isStatic: true });
  zip.file("tray_icon.webp", tray);
  const zipBuffer = await zip.generateAsync({ type: "nodebuffer", compression: "STORE" });
  return { zipBuffer, stickers: entries, tray };
}

/* ─── الرفع المباشر: IQ «w:m» ثم POST إلى مضيف ميمديا واتساب ─── */
async function defaultPackUpload(conn, data, { hkdf, mediaPath, mediaKey = crypto.randomBytes(32) }) {
  const derived = Buffer.from(crypto.hkdfSync("sha256", mediaKey, Buffer.alloc(32), Buffer.from(hkdf), 112));
  const iv = derived.subarray(0, 16);
  const key = derived.subarray(16, 48);
  const macKey = derived.subarray(48, 80);

  const cipher = crypto.createCipheriv("aes-256-cbc", key, iv);
  const encrypted = Buffer.concat([cipher.update(data), cipher.final()]);
  const mac = crypto.createHmac("sha256", macKey).update(iv).update(encrypted).digest().subarray(0, 10);
  const payload = Buffer.concat([encrypted, mac]);

  const fileSha256 = sha256(data);
  const fileEncSha256 = sha256(payload);

  if (typeof conn?.query !== "function") throw new Error("conn.query unavailable for media_conn IQ");
  const iqRes = await conn.query({
    tag: "iq",
    attrs: {
      id: conn.generateMessageTag?.() ?? Date.now().toString(),
      to: "s.whatsapp.net",
      type: "set",
      xmlns: "w:m",
    },
    content: [{ tag: "media_conn", attrs: {} }],
  });
  const mediaConn = iqRes?.content?.find((c) => c?.tag === "media_conn");
  const auth = mediaConn?.attrs?.auth;
  if (!auth) throw new Error("media_conn auth missing");
  const hosts = (mediaConn?.content || [])
    .filter((c) => c?.tag === "host")
    .map((c) => c?.attrs?.hostname)
    .filter(Boolean);
  if (!hosts.length) throw new Error("No host available");

  const token = base64url(fileEncSha256);
  let lastError = null;
  for (const host of hosts) {
    try {
      const resJson = await new Promise((resolve, reject) => {
        const req = https.request(
          {
            hostname: host,
            port: 443,
            path: `${mediaPath}/${token}?auth=${encodeURIComponent(auth)}&token=${encodeURIComponent(token)}`,
            method: "POST",
            headers: {
              Origin: "https://web.whatsapp.com",
              Referer: "https://web.whatsapp.com/",
              "Content-Type": "application/octet-stream",
              "Content-Length": payload.length,
            },
            timeout: 60000,
          },
          (res) => {
            let body = "";
            res.on("data", (c) => (body += c));
            res.on("end", () => {
              const status = res.statusCode ?? 0;
              if (status < 200 || status >= 300) return reject(new Error(`Upload failed HTTP ${status}`));
              try {
                resolve(JSON.parse(body));
              } catch {
                reject(new Error("Bad JSON from media upload"));
              }
            });
          }
        );
        req.on("error", reject);
        req.on("timeout", () => req.destroy(new Error("Upload timeout")));
        req.write(payload);
        req.end();
      });
      const directPath = resJson.direct_path ?? resJson.directPath ?? resJson.url ?? resJson.path;
      if (!directPath) throw new Error("directPath missing");
      return { mediaKey, fileLength: data.length, fileSha256, fileEncSha256, directPath, ...resJson };
    } catch (err) {
      lastError = err;
    }
  }
  throw lastError ?? new Error("All upload attempts failed");
}

/* ─── بناء وإرسال stickerPackMessage ─── */
export async function relayStickerPack(
  conn,
  jid,
  { pack = "", author = "", contextInfo = null, zipResult, packUpload, thumbUpload, m = null } = {}
) {
  const packId = crypto.randomUUID();
  const content = {
    messageContextInfo: { messageSecret: crypto.randomBytes(32) },
    stickerPackMessage: {
      stickerPackId: packId,
      name: pack,
      publisher: author,
      stickers: zipResult.stickers,
      fileLength: String(packUpload.fileLength),
      fileSha256: packUpload.fileSha256,
      fileEncSha256: packUpload.fileEncSha256,
      mediaKey: packUpload.mediaKey,
      directPath: packUpload.directPath,
      contextInfo: contextInfo ?? {},
      mediaKeyTimestamp: String(Math.floor(Date.now() / 1000)),
      trayIconFileName: `${packId}.png`,
      thumbnailDirectPath: thumbUpload.directPath,
      thumbnailSha256: thumbUpload.fileSha256,
      thumbnailEncSha256: thumbUpload.fileEncSha256,
      thumbnailHeight: 252,
      thumbnailWidth: 252,
      imageDataHash: thumbUpload.fileSha256.toString("base64"),
      stickerPackSize: String(packUpload.fileLength),
      stickerPackOrigin: "USER_CREATED",
    },
  };
  const quoted = m?.key && m?.message ? m : null;
  const msg = generateWAMessageFromContent(jid, content, {
    userJid: conn.user?.id,
    quoted,
  });
  await conn.relayMessage(jid, msg.message, { messageId: msg.key.id });
  return msg;
}

/* ─── التنفيذ الكامل: قائمة مصادر → حزمة ملصقات واحدة ─── */
export async function stickerPack(conn, jid, params = {}, internal = {}) {
  const { pack, author, contextInfo = null, m = null } = params;
  const sources = params.files ?? params.images ?? params.file;
  const list = (Array.isArray(sources) ? sources : sources != null ? [sources] : []).slice(0, MAX_PACK_ITEMS);
  if (!list.length) throw new Error("files must be a non-empty array");

  const packIdentity = {
    pack: pack || IDENTITY?.botName || "MUSASHI",
    author: author || IDENTITY?.developerName || "MUSASHI",
  };

  const zipResult = await buildStickerPackZip(list, {
    packId: null,
    pack: packIdentity.pack,
    author: packIdentity.author,
  });

  const uploadImpl = internal.uploadImpl || defaultPackUpload;
  const packUpload = await uploadImpl(conn, zipResult.zipBuffer, {
    hkdf: PACK_HKDF_INFO,
    mediaPath: PACK_MEDIA_PATH,
  });
  const thumbUpload = await uploadImpl(conn, await renderTrayThumbnail(zipResult.tray), {
    hkdf: THUMB_HKDF_INFO,
    mediaPath: THUMB_MEDIA_PATH,
    mediaKey: packUpload.mediaKey,
  });

  return relayStickerPack(conn, jid, {
    pack: packIdentity.pack,
    author: packIdentity.author,
    contextInfo,
    zipResult,
    packUpload,
    thumbUpload,
    m,
  });
}

/* ─── إرسال مع احتياط آمن: عند فشل الحزمة تُرسل الملصقات فرادى (حتى 20) ─── */
export async function sendStickerPackWithFallback(conn, jid, params = {}) {
  const sources = params.files ?? params.images ?? params.file;
  const list = (Array.isArray(sources) ? sources : sources != null ? [sources] : []).slice(0, MAX_PACK_ITEMS);
  if (!list.length) throw new Error("files must be a non-empty array");
  const sendOpts = params.m?.key ? { quoted: params.m } : {};

  if (typeof conn?.StickerPack === "function" && conn.__musashiStickerPackApi !== true) {
    await conn.StickerPack(jid, params, params.m ?? null);
    return { ok: true, mode: "native_pack" };
  }

  try {
    await stickerPack(conn, jid, params);
    return { ok: true, mode: "sticker_pack" };
  } catch (err) {
    console.error("[StickerPack] pack failed, falling back to individual stickers:", err?.message || err);
    let sent = 0;
    for (const source of list) {
      try {
        const raw = await loadPackMedia(source);
        let webp = raw;
        if (!isWebpBuffer(raw)) {
          webp = await renderPackWebp(raw, { isStatic: isStaticImageBuffer(raw) && !isGifBuffer(raw) });
        }
        await conn.sendMessage(
          jid,
          { sticker: applyStickerExif(webp, { pack: params.pack, author: params.author, emojis: ["\u{1F600}"] }) },
          sendOpts
        );
        sent += 1;
      } catch (itemErr) {
        console.error(`[StickerPack] fallback item failed: ${itemErr?.message || itemErr}`);
      }
    }
    if (!sent) throw err;
    return { ok: true, mode: "fallback", count: sent, fallbackReason: String(err?.message || err) };
  }
}

/* ─── الزرع على السوكِت (لا يتجاوز واجهة أصلية أبداً) ─── */
export function hasNativeStickerPack(conn) {
  return typeof conn?.StickerPack === "function";
}

export function attachStickerPackApi(conn) {
  if (!conn || typeof conn !== "object") return false;
  if (typeof conn.StickerPack === "function") {
    return conn.__musashiStickerPackApi === true;
  }
  Object.defineProperty(conn, "StickerPack", {
    value: (jid, params = {}, m = null) =>
      stickerPack(conn, jid, {
        ...params,
        pack: params?.pack || IDENTITY?.botName,
        author: params?.author || IDENTITY?.developerName,
        m: m ?? params?.m ?? null,
      }),
    enumerable: false,
    writable: false,
    configurable: true,
  });
  conn.__musashiStickerPackApi = true;
  return true;
}

export const DEFAULT_ITEMS = DEFAULT_PACK_ITEMS;
