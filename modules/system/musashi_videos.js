/**
 * 🔱 MUSASHI BOT · modules/system/musashi_videos.js
 * عرض وإرسال فيديوهات موساشي الرسمية المحفوظة داخل assets/musashi/ (عشوائياً أو بالرقم).
 */
import fs from "node:fs";
import path from "node:path";
import {
  IDENTITY,
  getMusashiVideos,
  getRandomMusashiVideo,
  getMusashiVideoByIndex,
  ensureOptimizedVideo,
  normalizeArabic,
} from "../../core/theme.js";

const VIDEO_LABELS = Object.freeze({
  "musashi_intro.mp4": "مقدمة كتابة اسم MUSASHI BOT",
  "musashi_porch.mp4": "مشهد الساموراي على الشرفة الخشبية (1080p)",
  "musashi_typography.mp4": "عرض تايبوغرافي متحرك لموساشي",
  "musashi_banner.mp4": "بانر نصي متحرك لموساشي",
  "musashi.mp4": "فيديو موساشي الكلاسيكي",
  "mika.mp4": "فيديو ميكا الخاص بموساشي",
});

function formatMB(bytes) {
  return `${(Number(bytes || 0) / (1024 * 1024)).toFixed(2)} MB`;
}

function parseArabicInt(raw) {
  const ascii = String(raw || "")
    .replace(/[٠-٩]/g, (d) => String("٠١٢٣٤٥٦٧٨٩".indexOf(d)))
    .trim();
  return /^\d+$/.test(ascii) ? Number(ascii) : NaN;
}

const handler = async (m, { conn, command, text = "" }) => {
  const cmd = normalizeArabic(command || "");
  const arg = String(text || "").trim();
  const videos = getMusashiVideos();

  if (!videos.length) {
    return m.reply("📭 لا توجد فيديوهات محفوظة حالياً في مجلد `assets/musashi/`.");
  }

  if (cmd === normalizeArabic("فيديوهات_موساشي") || ["قائمه", "الكل", "عرض"].includes(normalizeArabic(arg))) {
    const lines = videos.map((vPath, idx) => {
      const name = path.basename(vPath);
      const label = VIDEO_LABELS[name] || name;
      const size = fs.existsSync(vPath) ? formatMB(fs.statSync(vPath).size) : "—";
      return `┃ *${idx + 1}.* 🎬 *${label}*\n┃    📄 \`${name}\` (${size})`;
    });
    return m.reply([
      `╭─━─┈─┈─⟞ 🎬 مكتبة فيديوهات موساشي (${videos.length}) ⟝─┈─┈─━─╮`,
      ...lines,
      `╰─━─┈─┈─⟞ ⚔️ ⟝─┈─┈─━─╯`,
      `📌 لإرسال فيديو عشوائي: *.فيديو_موساشي* أو *.انترو*`,
      `📌 لإرسال فيديو برقم محدد: *.فيديو_موساشي <رقم>* (مثال: *.فيديو_موساشي 1*)`,
      `> *${IDENTITY.signature}*`,
    ].join("\n"));
  }

  let selectedPath = null;
  let selectedIdx = null;
  if (arg) {
    const num = parseArabicInt(arg);
    if (Number.isNaN(num) || num < 1 || num > videos.length) {
      return m.reply(`⚠️ اختر رقم فيديو بين *1* و *${videos.length}*، أو اكتب *.فيديوهات_موساشي* لعرض القائمة.`);
    }
    selectedPath = getMusashiVideoByIndex(num);
    selectedIdx = num;
  } else {
    selectedPath = getRandomMusashiVideo();
    selectedIdx = videos.indexOf(selectedPath) + 1;
  }

  if (!selectedPath || !fs.existsSync(selectedPath)) {
    return m.reply("❌ تعذّر العثور على ملف الفيديو المطلوب.");
  }

  const baseName = path.basename(selectedPath);
  const label = VIDEO_LABELS[baseName] || baseName;
  const caption = [
    `╭─━─┈─┈─⟞ 🎬 ${IDENTITY.botName} ⟝─┈─┈─━─╮`,
    `┃ ⚔️ *${label}* (#${selectedIdx}/${videos.length})`,
    `╰─━─┈─┈─⟞ 🟣 ⟝─┈─┈─━─╯`,
    `> لمشاهدة كل الفيديوهات: *.فيديوهات_موساشي*`,
    `> *${IDENTITY.signature}*`,
  ].join("\n");

  const optimizedPath = await ensureOptimizedVideo(selectedPath);
  return conn.sendMessage(
    m.chat,
    {
      video: fs.readFileSync(optimizedPath),
      mimetype: "video/mp4",
      caption,
    },
    { quoted: m }
  );
};

handler.command = ["فيديو_موساشي", "فيديوهات_موساشي", "انترو"];
handler.usage = ["فيديو_موساشي [رقم]", "فيديوهات_موساشي", "انترو"];
handler.category = "info";
handler.desc = "عرض وإرسال فيديوهات موساشي الرسمية المحفوظة داخل البوت (عشوائياً أو بالرقم)";

export default handler;
