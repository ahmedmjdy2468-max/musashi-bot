/**
 * 🔱 MUSASHI BOT · lib/stickerPacks.js
 * كتالوج حزم الملصقات: محتوى مرخّص فقط — حزمة أصلية مولّدة برمجياً،
 * أو حزم يضيفها المالك من صوره (data/sticker-packs)، أو حزم مرخّصة
 * مرفقة ببيان ترخيص (assets/sticker-packs/<slug>/manifest.json).
 * لا بحث/كشط صور من الويب ولا صور أنمي محمية.
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
export const LICENSED_PACKS_DIR = path.join(ROOT, "assets", "sticker-packs");
export const USER_PACKS_DIR = path.join(ROOT, "data", "sticker-packs");
export const MAX_USER_PACK_ITEMS = 30;

export const ORIGINAL_PACK_NAME = "موساشي";
export const ORIGINAL_PHRASES = [
  "موساشي ⚔️", "تمام ✅", "يلا بينا 🔥", "رائع ⭐", "مبروك 🎉",
  "شكراً 🙏", "صباح الخير ☀️", "مساء النور 🌙", "هههه 😂", "واو 😮",
  "أحسنت 👏", "بالتوفيق 🍀", "انتظر ⏳", "تم ✔️", "لا ❌",
  "نعم 👍", "حب ❤️", "قوة 💪", "هدوء 🌊", "نار 🔥",
  "برق ⚡", "نجمة 🌟", "قمر 🌕", "شمس 🌞", "وردة 🌹",
  "قهوة ☕", "لعبة 🎮", "فوز 🏆", "سلام ✌️", "موساشي 🔱",
];

export function normalizePackName(name) {
  return String(name || "")
    .trim()
    .toLowerCase()
    .replace(/[ً-ٰٟ]/g, "")
    .replace(/ة/g, "ه")
    .replace(/ى/g, "ي")
    .replace(/إ|أ|آ/g, "ا")
    .replace(/\s+/g, " ");
}

export function packSlug(name) {
  const slug = normalizePackName(name).replace(/[^a-z0-9\u0600-\u06FF]+/g, "-").replace(/^-+|-+$/g, "");
  return slug.slice(0, 48) || "pack";
}

function readManifest(dir) {
  try {
    const manifest = JSON.parse(fs.readFileSync(path.join(dir, "manifest.json"), "utf8"));
    if (!manifest?.name || !manifest?.license) return null;
    const files = (Array.isArray(manifest.files) ? manifest.files : [])
      .map((f) => path.basename(String(f)))
      .filter((f) => /\.(png|jpe?g|webp|gif)$/i.test(f) && fs.existsSync(path.join(dir, f)));
    return { name: String(manifest.name), license: String(manifest.license), source: manifest.source || "", dir, files };
  } catch {
    return null;
  }
}

export function listStickerPacks({ licensedDir = LICENSED_PACKS_DIR, userDir = USER_PACKS_DIR } = {}) {
  const packs = [{ name: ORIGINAL_PACK_NAME, license: "original-generated", source: "Musashi", files: ORIGINAL_PHRASES, original: true }];
  for (const base of [licensedDir, userDir]) {
    let entries = [];
    try { entries = fs.readdirSync(base, { withFileTypes: true }); } catch { continue; }
    for (const entry of entries) {
      if (!entry.isDirectory()) continue;
      const pack = readManifest(path.join(base, entry.name));
      if (pack && pack.files.length) packs.push(pack);
    }
  }
  return packs;
}

export function findStickerPack(name, dirs) {
  const wanted = normalizePackName(name);
  if (!wanted) return null;
  return listStickerPacks(dirs).find((p) => normalizePackName(p.name) === wanted) || null;
}

/** توليد ملصقات الحزمة الأصلية (PNG 512) برسم برمجي — بلا أي صور خارجية. */
export async function generateOriginalStickers(phrases = ORIGINAL_PHRASES) {
  const { createCanvas } = await import("@napi-rs/canvas");
  const palettes = [["#7f1d1d", "#f59e0b"], ["#111827", "#facc15"], ["#3b0764", "#e879f9"], ["#052e16", "#4ade80"], ["#0c2d48", "#38bdf8"]];
  return phrases.map((phrase, i) => {
    const canvas = createCanvas(512, 512);
    const ctx = canvas.getContext("2d");
    const [bg, fg] = palettes[i % palettes.length];
    ctx.fillStyle = bg;
    ctx.beginPath();
    ctx.roundRect(16, 16, 480, 480, 72);
    ctx.fill();
    ctx.strokeStyle = fg;
    ctx.lineWidth = 10;
    ctx.stroke();
    ctx.fillStyle = fg;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    const words = phrase.split(" ");
    const emoji = words.length > 1 ? words[words.length - 1] : "";
    const label = emoji ? words.slice(0, -1).join(" ") : phrase;
    ctx.font = "110px sans-serif";
    ctx.fillText(emoji || "🔱", 256, 190);
    ctx.font = "bold 64px sans-serif";
    ctx.fillText(label, 256, 340, 440);
    ctx.font = "bold 34px sans-serif";
    ctx.fillText("MUSASHI", 256, 430);
    return canvas.toBuffer("image/png");
  });
}

export async function loadPackStickers(pack) {
  if (pack.original) return generateOriginalStickers(pack.files);
  return pack.files.slice(0, MAX_USER_PACK_ITEMS).map((f) => fs.readFileSync(path.join(pack.dir, f)));
}

const IMAGE_MAGIC = [
  { ext: "png", test: (b) => b.slice(0, 8).toString("hex") === "89504e470d0a1a0a" },
  { ext: "jpg", test: (b) => b.slice(0, 3).toString("hex") === "ffd8ff" },
  { ext: "webp", test: (b) => b.slice(0, 4).toString("ascii") === "RIFF" && b.slice(8, 12).toString("ascii") === "WEBP" },
  { ext: "gif", test: (b) => b.slice(0, 6).toString("ascii").startsWith("GIF8") },
];

/** إضافة صورة يرفعها المالك إلى حزمة (إنشاء عند الحاجة) — ترخيص: محتوى المالك. */
export function addUserPackSticker(name, buffer, { userDir = USER_PACKS_DIR } = {}) {
  const cleanName = String(name || "").trim().slice(0, 32);
  if (!cleanName) throw new Error("اسم الحزمة مطلوب");
  if (!Buffer.isBuffer(buffer) || buffer.length < 12 || buffer.length > 8 * 1024 * 1024) {
    throw new Error("الصورة غير صالحة أو أكبر من 8MB");
  }
  const kind = IMAGE_MAGIC.find((k) => k.test(buffer));
  if (!kind) throw new Error("الصيغة غير مدعومة — أرسل PNG/JPG/WebP/GIF");
  const dir = path.join(userDir, packSlug(cleanName));
  fs.mkdirSync(dir, { recursive: true });
  const existing = readManifest(dir);
  const files = existing?.files || [];
  if (files.length >= MAX_USER_PACK_ITEMS) throw new Error(`الحزمة ممتلئة (${MAX_USER_PACK_ITEMS} ملصقاً)`);
  const file = `sticker-${String(files.length + 1).padStart(2, "0")}.${kind.ext}`;
  fs.writeFileSync(path.join(dir, file), buffer);
  const manifest = { name: cleanName, license: "user-provided", source: "owner-upload", files: [...files, file] };
  fs.writeFileSync(path.join(dir, "manifest.json"), JSON.stringify(manifest, null, 2));
  return { name: cleanName, count: manifest.files.length };
}

export function packProgressCard(name, count) {
  return (
    `*╭─❖ تجهيز حزمة الملصقات ❖*\n` +
    `① تم تجهيز 【 ${count} ملصق 】\n` +
    `② جاري إنشاء حزمة واتساب الرسمية ورفعها 📦...\n` +
    `> الحزمة: ${name}`
  );
}

export function packReadyCard(name, count, mode) {
  const how = mode === "fallback"
    ? `تعذّرت الحزمة الموحّدة فأُرسلت ${count} ملصقات فرادى — اضغط أي ملصق لحفظه.`
    : `اضغط الحزمة أعلاه لعرض الملصقات ثم «إضافة إلى ملصقاتك».`;
  return `*╭─❖ حزمة ${name} جاهزة ❖*\n> ${count} ملصقاً\n> ${how}`;
}

export function packUnavailableCard(name, available) {
  return (
    `*╭─❖ حزمة «${name}» غير مهيأة ❖*\n` +
    `> لا نملك صوراً مرخّصة لهذه الحزمة، ولا نجلب صوراً محمية من الويب.\n` +
    `> المتاح الآن: ${available.join("، ") || "لا شيء"}\n` +
    `> للمالك: ردّ على صورة واكتب .حزمة_ملصقات إضافة ${name} لبناء الحزمة من صورك.`
  );
}
