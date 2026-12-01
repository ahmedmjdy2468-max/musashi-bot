import { execFile } from "child_process";
import fs from "fs";
import path from "path";
import { promisify } from "util";
import { IDENTITY } from "./theme.js";

const execFileAsync = promisify(execFile);
const tmp = path.join(process.cwd(), "tmp");

if (!fs.existsSync(tmp)) fs.mkdirSync(tmp, { recursive: true });

function detectBufferMime(buffer) {
  if (!Buffer.isBuffer(buffer) || buffer.length < 4) {
    return { ext: "bin", mime: "application/octet-stream" };
  }
  if (buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) {
    return { ext: "jpg", mime: "image/jpeg" };
  }
  if (buffer[0] === 0x89 && buffer[1] === 0x50 && buffer[2] === 0x4e && buffer[3] === 0x47) {
    return { ext: "png", mime: "image/png" };
  }
  if (buffer[0] === 0x47 && buffer[1] === 0x49 && buffer[2] === 0x46) {
    return { ext: "gif", mime: "image/gif" };
  }
  if (
    buffer.length >= 12 &&
    buffer.subarray(0, 4).toString("ascii") === "RIFF" &&
    buffer.subarray(8, 12).toString("ascii") === "WEBP"
  ) {
    return { ext: "webp", mime: "image/webp" };
  }
  return { ext: "jpg", mime: "image/jpeg" };
}

/* ========== Create Sticker ======== */

const createSticker = async (buffer, options = {}) => {
  const { Sticker } = await import("wa-sticker-formatter");
  const sticker = new Sticker(buffer, {
    pack: options.pack || IDENTITY.botName,
    author: options.author || IDENTITY.developerName,
    type: "full",
    quality: options.mime === "image/jpg" ? 100 : 10,
  });
  return sticker.build();
};

/* ========== GIF TO MP4 ========= */

async function gifToMp4(url) {
  const id = Date.now() + "_" + Math.floor(Math.random() * 10000);
  const gifPath = path.join(tmp, `${id}.gif`);
  const mp4Path = path.join(tmp, `${id}.mp4`);

  const res = await fetch(url, { signal: AbortSignal.timeout(15000) });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  fs.writeFileSync(gifPath, Buffer.from(await res.arrayBuffer()));

  await execFileAsync(
    "ffmpeg",
    ["-i", gifPath, "-vf", "scale=trunc(iw/2)*2:trunc(ih/2)*2", "-c:v", "libx264", "-pix_fmt", "yuv420p", mp4Path, "-y"]
  );

  const buffer = fs.readFileSync(mp4Path);
  try {
    fs.unlinkSync(gifPath);
  } catch {}
  try {
    fs.unlinkSync(mp4Path);
  } catch {}

  return buffer;
}

/* =========== CatBox =========== */

async function uploadToCatbox(buffer) {
  const { ext, mime } = detectBufferMime(buffer);
  const form = new FormData();
  form.append("reqtype", "fileupload");
  form.append("fileToUpload", new Blob([buffer], { type: mime }), `${Date.now()}.${ext}`);

  const res = await fetch("https://catbox.moe/user/api.php", {
    method: "POST",
    body: form,
    signal: AbortSignal.timeout(15000),
  });
  if (!res.ok) throw new Error(`Catbox HTTP ${res.status}`);
  const data = (await res.text()).trim();
  if (!data.includes("catbox")) throw new Error("Catbox upload failed");
  return data;
}

/* =========== AI =========== */

async function AiChat(options = {}) {
  const provider =
    options.provider || global.db?.settings?.aiProvider || process.env.AI_PROVIDER || "pollinations";
  const text = String(options.text || "").trim();
  const systemPrompt =
    options.system || `أنت MUSASHI BOT، مساعد ذكي باللغة العربية، طورك موساشي (AHMED MAGDI).`;

  if (provider === "openai" && process.env.OPENAI_API_KEY) {
    const res = await fetch("https://api.openai.com/v1/chat/completions", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${process.env.OPENAI_API_KEY.trim()}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        model: process.env.OPENAI_MODEL || "gpt-4o-mini",
        messages: [
          { role: "system", content: systemPrompt },
          { role: "user", content: text },
        ],
      }),
      signal: AbortSignal.timeout(15000),
    });
    const data = await res.json();
    return data?.choices?.[0]?.message?.content?.trim() || "لم يتم الحصول على رد.";
  }

  if (provider === "gemini" && process.env.GEMINI_API_KEY) {
    const model = process.env.GEMINI_MODEL || "gemini-1.5-flash";
    const url = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${encodeURIComponent(process.env.GEMINI_API_KEY.trim())}`;
    const res = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        contents: [{ parts: [{ text: `${systemPrompt}\n\n${text}` }] }],
      }),
      signal: AbortSignal.timeout(15000),
    });
    const data = await res.json();
    return data?.candidates?.[0]?.content?.parts?.[0]?.text?.trim() || "لم يتم الحصول على رد.";
  }

  const encodedText = encodeURIComponent(options.system ? `${options.system}\n\n${text}` : text);
  const url = `https://text.pollinations.ai/${encodedText}?model=${encodeURIComponent(options.model || "openai")}`;
  const response = await fetch(url, { signal: AbortSignal.timeout(15000) });
  return (await response.text()).trim();
}

/* =========== Qu.ax Upload =========== */

const uploadToQuax = async (buffer) => {
  const { ext, mime } = detectBufferMime(buffer);
  const form = new FormData();
  form.append("files[]", new Blob([buffer], { type: mime }), `tmp.${ext}`);

  const res = await fetch("https://qu.ax/upload.php", {
    method: "POST",
    body: form,
    signal: AbortSignal.timeout(15000),
  });
  if (!res.ok) throw new Error(`Qu.ax HTTP ${res.status}`);
  const data = await res.json();
  const mediaUrl = data?.files?.[0]?.url;
  if (!mediaUrl) throw new Error("Qu.ax upload failed");
  return mediaUrl;
};

/* =========== Termai.cc Upload =========== */

async function uploadTmpfiles(buffer) {
  const apiKey = process.env.TERMAI_API_KEY?.trim();
  if (!apiKey) {
    throw new Error("مفتاح TERMAI_API_KEY غير مضبوط في ملف .env. أضف مفتاحك لاستخدام هذه الميزة.");
  }

  const { ext, mime } = detectBufferMime(buffer);
  const form = new FormData();
  form.append("file", new Blob([buffer], { type: mime }), `file.${ext}`);

  const res = await fetch(`https://c.termai.cc/api/upload?key=${encodeURIComponent(apiKey)}`, {
    method: "POST",
    body: form,
    signal: AbortSignal.timeout(15000),
  });
  const data = await res.json();
  if (!data?.status || !data?.path) throw new Error("Upload failed");
  return data.path;
}

export { uploadToCatbox, uploadToQuax, uploadTmpfiles, createSticker, AiChat, gifToMp4 };
