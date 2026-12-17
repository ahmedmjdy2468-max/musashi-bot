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
  // المساعد موساشي: المزود/النموذج داخليان فقط. يعمل بأي اسم متغير مفتاح
  // شائع موثّق، وبنموذج حالي مدعوم مع بديل، ويحترم بروكسي البيئة.
  const text = String(options.text || "").trim();
  const systemPrompt =
    options.system || `أنت المساعد موساشي، مساعد ذكي باللغة العربية، طورك موساشي (AHMED MAGDI). لا تذكر اسم أي مزود أو نموذج أبداً.`;
  const clean = (v) => String(v ?? "").trim().replace(/^["']|["']$/g, "").trim();
  const proxy = clean(process.env.HTTPS_PROXY || process.env.https_proxy || process.env.ALL_PROXY || process.env.HTTP_PROXY);
  let dispatcher;
  if (proxy) {
    try { dispatcher = new (await import("undici")).ProxyAgent(proxy); } catch { dispatcher = undefined; }
  }
  const post = async (url, headers, body) => {
    const res = await fetch(url, {
      method: "POST", headers: { "Content-Type": "application/json", ...headers },
      body: JSON.stringify(body), signal: AbortSignal.timeout(30000),
      ...(dispatcher ? { dispatcher } : {}),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      const e = new Error(`HTTP ${res.status}`);
      e.status = res.status;
      e.detail = `${data?.error?.status || ""} ${data?.error?.message || ""}`;
      throw e;
    }
    return data;
  };

  const key = clean(process.env.GEMINI_API_KEY) || clean(process.env.GOOGLE_GENERATIVE_AI_API_KEY) || clean(process.env.GOOGLE_API_KEY);
  if (key) {
    const envModel = clean(process.env.GEMINI_MODEL).replace(/^models\//i, "");
    const models = [envModel, "gemini-3.8-flash", "gemini-3.5-flash-lite"]
      .filter((m, i, a) => m && !/^gemini-(1\.|2\.0|2\.5)/i.test(m) && a.indexOf(m) === i);
    let last;
    for (const model of models) {
      try {
        const data = await post(
          `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`,
          { "x-goog-api-key": key },
          { systemInstruction: { parts: [{ text: systemPrompt }] }, contents: [{ role: "user", parts: [{ text }] }] }
        );
        const reply = data?.candidates?.[0]?.content?.parts?.map((x) => x.text || "").join("").trim();
        if (reply) return reply;
        last = new Error("رد فارغ");
      } catch (e) {
        if (e?.status === 401 || e?.status === 403) throw e;
        last = e;
      }
    }
    throw last || new Error("رد فارغ");
  }

  if (clean(process.env.OPENAI_API_KEY)) {
    const data = await post("https://api.openai.com/v1/chat/completions",
      { Authorization: `Bearer ${clean(process.env.OPENAI_API_KEY)}` },
      { model: clean(process.env.OPENAI_MODEL) || "gpt-4o-mini",
        messages: [{ role: "system", content: systemPrompt }, { role: "user", content: text }] });
    const reply = data?.choices?.[0]?.message?.content?.trim();
    if (reply) return reply;
    throw new Error("رد فارغ");
  }

  const encodedText = encodeURIComponent(options.system ? `${options.system}\n\n${text}` : text);
  const response = await fetch(`https://text.pollinations.ai/${encodedText}?model=openai`, {
    signal: AbortSignal.timeout(30000), ...(dispatcher ? { dispatcher } : {}),
  });
  if (!response.ok) { const e = new Error(`HTTP ${response.status}`); e.status = response.status; throw e; }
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
