/**
 * 🎴 MUSASHI BOT · lib/webLinkCards.js
 * بطاقات روابط الويب الغنية (نمط DOOM MAZE 3D) لكل صفحات البوت الداخلية:
 * - كل رابط ويب يُرسَل برسالة تحمل externalAdReply بعنوان عربي + وصف + صورة مصغّرة
 *   مُولَّدة برمجياً (PNG خالص بدون أي مكتبة خارجية) — تظهر كالبطاقة الخضراء الكبيرة في واتساب.
 * - الإرسال عبر conn.msgUrl (نفس آلية .دوم) مع fallback آمن إلى sendMessage النصي.
 * - إضافي بالكامل: لا يُغيّر أي أمر قديم، وفشل البطاقة لا يُفشل الأبداً (try/catch).
 */
import zlib from "node:zlib";
import { getMusashiImages } from "../core/theme.js";

/** بيانات بطاقة كل صفحة ويب داخلية — title/body عربية قصيرة تناسب بطاقة واتساب. */
export const WEB_LINK_CARDS = {
  doom: { title: "🔥 DOOM MAZE 3D", body: "متاهة ثلاثية الأبعاد — اقضِ على الوحوش واضغط للعب فوراً", colors: ["#7f1d1d", "#dc2626"] },
  xo: { title: "❌⭕ اكس او", body: "اكس او ضد البوت أو أصدقائك — اضغط للعب فوراً", colors: ["#0f172a", "#3b82f6"] },
  sonic: { title: "💨 سونيك العدّاء", body: "اجرِ واقفز فوق العقبات واجمع الحلقات — اضغط للعب فوراً", colors: ["#0c4a6e", "#38bdf8"] },
  snake: { title: "🐍 الثعبان", body: "كلاسيك الثعبان بالجواب داخل واتساب — اضغط للعب فوراً", colors: ["#14532d", "#22c55e"] },
  memory: { title: "🧠 الذاكرة", body: "اختبر ذاكرتك واطابق البطاقات — اضغط للعب فوراً", colors: ["#4c1d95", "#a78bfa"] },
  gacha: { title: "🎴 بوابة الغاتشا", body: "اسحب شخصيات الأنمي بسحب حقيقية وطوّر مركزك — اضغط للدخول", colors: ["#831843", "#ec4899"] },
  connect4: { title: "🔴 كونكت فور", body: "أربع على التوالى ضد البوت أو صديق — اضغط للعب فوراً", colors: ["#7f1d1d", "#facc15"] },
  rps: { title: "✊ حجر ورقة مقص", body: "ضد البوت أو الأصدقاء في جولات سريعة — اضغط للعب فوراً", colors: ["#134e4a", "#2dd4bf"] },
  trivia: { title: "🧠 ترافيا جماعي", body: "غرفة أسئلة حتى 8 لاعبين — اضغط للعب فوراً", colors: ["#1e1b4b", "#818cf8"] },
  chess: { title: "♟️ شطرنج", body: "محرك قوانين كامل ضد البوت أو أصدقائك — اضغط للعب فوراً", colors: ["#111827", "#d4af37"] },
  arcade2: { title: "🕹️ أركيد موساشي", body: "سودوكو و2048 وتتريس وأكثر في صفحة واحدة — اضغط للعب فوراً", colors: ["#1e1b4b", "#f59e0b"] },
  flappy: { title: "🐦 الطائر", body: "رفرف واعبر بين الأنابيب دون أن تصطدم — اضغط للعب فوراً", colors: ["#082f49", "#38bdf8"] },
  breakout: { title: "🧱 كسر الطوب", body: "مضرب وكرة ضد جدار الطوب — اضغط للعب فوراً", colors: ["#431407", "#fb923c"] },
  fruit: { title: "🍉 قاطع الفواكه", body: "قطّع الفواكه وتجنّب القنابل — اضغط للعب فوراً", colors: ["#052e16", "#4ade80"] },
  racer: { title: "🏎️ سباق الطريق", body: "تفادَ السيارات على الطريق واجمع النقاط — اضغط للعب فوراً", colors: ["#111827", "#f43f5e"] },
  stack: { title: "🗼 برج المكعبات", body: "ابنِ أعلى برج مكعبات دون أن يسقط — اضغط للعب فوراً", colors: ["#1e1b4b", "#818cf8"] },
  invaders: { title: "👾 دفاع النجوم", body: "صدّ موجات الغزاة من الفضاء — اضغط للعب فوراً", colors: ["#020617", "#a78bfa"] },
  slide: { title: "🧩 لغز الانزلاقي", body: "رتّب البلاطات المنزلقة بأقل الحركات — اضغط للعب فوراً", colors: ["#422006", "#fbbf24"] },
  stars: { title: "⭐ صيد النجوم", body: "انقر النجوم قبل أن تختفي وتجنّب القنبلة — اضغط للعب فوراً", colors: ["#1e1b4b", "#f5c542"] },
  gems: { title: "💎 جواهر موساشي", body: "بدّل الجواهر وطابِق ثلاثاً أو أكثر — اضغط للعب فوراً", colors: ["#082f49", "#22d3ee"] },
  simon: { title: "🎨 ذاكرة الألوان", body: "كرّر تسلسل الألوان بنفس الترتيب — اضغط للعب فوراً", colors: ["#3b0764", "#a855f7"] },
  basket: { title: "🏀 رميات السلة", body: "اسحب من الكرة وارمِ في السلة — اضغط للعب فوراً", colors: ["#431407", "#fb923c"] },
  maze: { title: "🗺️ متاهة الكنز", body: "اجمع الجواهر الخمس واخرج من المتاهة — اضغط للعب فوراً", colors: ["#052e16", "#22c55e"] },
  stroop: { title: "🌈 ألوان مخادعة", body: "انقر لون الحبر لا معنى الكلمة — اضغط للعب فوراً", colors: ["#500724", "#f472b6"] },
  numbers: { title: "🔢 ترتيب الأرقام", body: "انقر الأرقام من ١ إلى ٢٥ بالترتيب بسرعة — اضغط للعب فوراً", colors: ["#111827", "#4ade80"] },
  penalty: { title: "⚽ ركلات الجزاء", body: "اختر زاوية التسديد وخادع الحارس في خمس ركلات — اضغط للعب فوراً", colors: ["#052e16", "#22c55e"] },
  archery: { title: "🏹 رماية القوس", body: "أطلق السهم حين يمر التصويب فوق مركز الهدف — اضغط للعب فوراً", colors: ["#450a0a", "#f5c542"] },
  bubbles: { title: "🫧 فقاعات موساشي", body: "فجّر مجموعات الفقاعات المتصلة من نفس اللون — اضغط للعب فوراً", colors: ["#082f49", "#38bdf8"] },
  whack: { title: "🦫 صيد الخلد", body: "اضرب الخلد حين يطل من الحفرة وتجنّب القنبلة — اضغط للعب فوراً", colors: ["#292524", "#a3e635"] },
  reaction: { title: "⚡ سرعة البرق", body: "انقر عند اللون الأخضر بأسرع رد فعل دون انطلاق مبكر — اضغط للعب فوراً", colors: ["#1e1b4b", "#facc15"] },
  fishing: { title: "🎣 صيد السمك", body: "أوقف المؤشر داخل المنطقة الخضراء لاصطياد السمكة — اضغط للعب فوراً", colors: ["#082f49", "#2dd4bf"] },
  hub: { title: "🕹️ هاب الألعاب المُوحَّد", body: "كل ألعاب ومتاجر وبنك موساشي في مكان واحد — اضغط للدخول", colors: ["#0f172a", "#6366f1"] },
  roulette: { title: "🎰 روليت موساشي", body: "أدر العجلة واربح المون — اضغط للعب فوراً", colors: ["#450a0a", "#ef4444"] },
  mines: { title: "💣 الألغام", body: "كشف المربعات وانسحب قبل الانفجار — اضغط للعب فوراً", colors: ["#1c1917", "#f97316"] },
  weapons: { title: "🗡️ متجر الأسلحة", body: "اشترِ وطور عتادك وسطّح الأسلحة — اضغط للدخول", colors: ["#292524", "#eab308"] },
  bank: { title: "🏦 بنك موساشي", body: "حسابك وشهاداتك وحوالاتك في لوحة واحدة — اضغط للدخول", colors: ["#422006", "#f59e0b"] },
  manga: { title: "📚 مكتبة المانجا والمانهوا", body: "مستودعات وتوصيات وملفك الشخصي — اضغط للدخول", colors: ["#3b0764", "#c084fc"] },
  bankdev: { title: "🛡️ لوحة بنك المُطور", body: "إحصاءات البنك الكاملة وضوابط المطوّر — اضغط للدخول", colors: ["#0f172a", "#22d3ee"] },
  dev: { title: "🧰 لوحة المُطور", body: "تحكم كامل بالبوت من الويب — اضغط للدخول", colors: ["#0f172a", "#a3e635"] },
  arena: { title: "⚔️ ساحة القتال", body: "مبارزات البوت والأبطال من الويب — اضغط للدخول", colors: ["#450a0a", "#f87171"] },
  domino: { title: "🁢 دومينو", body: "دومينو ضد الكمبيوتر داخل واتساب — اضغط للعب فوراً", colors: ["#450a0a", "#d4af37"] },
  rg_domino: { title: "🁢 دومينو", body: "دومينو ضد الكمبيوتر — اضغط للعب فوراً", colors: ["#450a0a", "#d4af37"] },
  rg_tictactoe: { title: "❌ إكس-أو", body: "إكس-أو ضد الكمبيوتر — اضغط للعب فوراً", colors: ["#450a0a", "#d4af37"] },
  rg_connect4: { title: "🔴 أربعة في صف", body: "صف أربعة قبل خصمك — اضغط للعب فوراً", colors: ["#450a0a", "#d4af37"] },
  rg_memory: { title: "🧠 الذاكرة", body: "طابق البطاقات — اضغط للعب فوراً", colors: ["#450a0a", "#d4af37"] },
  rg_snake: { title: "🐍 الثعبان", body: "الثعبان الكلاسيكي — اضغط للعب فوراً", colors: ["#450a0a", "#d4af37"] },
  rg_2048: { title: "🔢 2048", body: "ادمج الأرقام حتى 2048 — اضغط للعب فوراً", colors: ["#450a0a", "#d4af37"] },
  rg_password: { title: "🔑 كلمة السر", body: "خمن كلمة السر — اضغط للعب فوراً", colors: ["#450a0a", "#d4af37"] },
  rg_quiz: { title: "❔ مسابقة ثقافية", body: "أسئلة ثقافية سريعة — اضغط للعب فوراً", colors: ["#450a0a", "#d4af37"] },
  rg_hangman: { title: "🎈 الرجل المشنوق", body: "خمن الكلمة قبل انفجار البالونات — اضغط للعب فوراً", colors: ["#450a0a", "#d4af37"] },
  rg_mines: { title: "💣 كاسحة الألغام", body: "اكشف الخانات وتجنب الألغام — اضغط للعب فوراً", colors: ["#450a0a", "#d4af37"] },
  rg_sudoku: { title: "🧩 سودوكو", body: "سودوكو بحلول وحيدة — اضغط للعب فوراً", colors: ["#450a0a", "#d4af37"] },
  rg_chess: { title: "♟️ الشطرنج", body: "شطرنج ضد الكمبيوتر — اضغط للعب فوراً", colors: ["#450a0a", "#d4af37"] },
  rg_checkers: { title: "⚫ الداما", body: "داما بأكل إجباري — اضغط للعب فوراً", colors: ["#450a0a", "#d4af37"] },
  rg_rps: { title: "✊ حجر ورقة مقص", body: "ضد الكمبيوتر — اضغط للعب فوراً", colors: ["#450a0a", "#d4af37"] },
  rg_breakout: { title: "🧱 تكسير الطوب", body: "مضرب وكرة ضد الطوب — اضغط للعب فوراً", colors: ["#450a0a", "#d4af37"] },
  rg_pong: { title: "🏓 بينغ بونغ", body: "بينغ بونغ ضد الكمبيوتر — اضغط للعب فوراً", colors: ["#450a0a", "#d4af37"] },
  rg_numbers: { title: "🔢 ترتيب الأرقام", body: "رتب الأرقام بسرعة — اضغط للعب فوراً", colors: ["#450a0a", "#d4af37"] },
  rg_math: { title: "⚡ سرعة الحساب", body: "احسب بأسرع وقت — اضغط للعب فوراً", colors: ["#450a0a", "#d4af37"] },
  rg_simon: { title: "🎨 سيمون", body: "كرر تسلسل الألوان — اضغط للعب فوراً", colors: ["#450a0a", "#d4af37"] },
  rg_target: { title: "🎯 اضرب الهدف", body: "اضرب الأهداف بسرعة — اضغط للعب فوراً", colors: ["#450a0a", "#d4af37"] },
};

const CRC_TABLE = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c >>> 0;
  }
  return t;
})();

function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

function pngChunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  const t = Buffer.from(type, "ascii");
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(Buffer.concat([t, data])), 0);
  return Buffer.concat([len, t, data, crc]);
}

function hexToRgb(hex) {
  const m = /^#?([0-9a-f]{6})$/i.exec(String(hex || "").trim());
  if (!m) return { r: 15, g: 23, b: 42 };
  const v = parseInt(m[1], 16);
  return { r: (v >> 16) & 255, g: (v >> 8) & 255, b: v & 255 };
}

const THUMB_SIZE = 200;
const thumbCache = new Map();

/**
 * توليد صورة مصغّرة 200×200 PNG لبطاقة صفحة معينة (تدرّج لوني + حلقة مضيئة — بدون مكتبات).
 * تعيد Buffer ثابت لكل مفتاح (ذاكرة مؤقتة) بحجم صغير جداً يناسب externalAdReply.
 */
export function webCardThumb(key) {
  const cached = thumbCache.get(key);
  if (cached) return cached;
  const meta = WEB_LINK_CARDS[key];
  if (!meta) return null;
  const from = hexToRgb(meta.colors[0]);
  const to = hexToRgb(meta.colors[1]);
  const size = THUMB_SIZE;
  const cx = size / 2, cy = size / 2, ring = size * 0.3, ringW = size * 0.06;
  const raw = Buffer.alloc(size * (size * 3 + 1));
  let p = 0;
  for (let y = 0; y < size; y++) {
    raw[p++] = 0;
    const tRow = y / (size - 1);
    for (let x = 0; x < size; x++) {
      let r = Math.round(from.r + (to.r - from.r) * tRow);
      let g = Math.round(from.g + (to.g - from.g) * tRow);
      let b = Math.round(from.b + (to.b - from.b) * tRow);
      const dx = x - cx, dy = y - cy;
      const d = Math.sqrt(dx * dx + dy * dy);
      const halo = Math.max(0, 1 - Math.abs(d - ring) / ringW);
      const mix = halo * halo * 0.85;
      r = Math.round(r + (255 - r) * mix);
      g = Math.round(g + (255 - g) * mix);
      b = Math.round(b + (255 - b) * mix);
      const shade = Math.max(0, 1 - d / (size * 0.75)) * 0.22;
      r = Math.round(r * (1 - shade) + 255 * shade * 0.35);
      g = Math.round(g * (1 - shade) + 255 * shade * 0.35);
      b = Math.round(b * (1 - shade) + 255 * shade * 0.35);
      raw[p++] = Math.max(0, Math.min(255, r));
      raw[p++] = Math.max(0, Math.min(255, g));
      raw[p++] = Math.max(0, Math.min(255, b));
    }
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0);
  ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8;
  ihdr[9] = 2;
  const png = Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    pngChunk("IHDR", ihdr),
    pngChunk("IDAT", zlib.deflateSync(raw, { level: 9 })),
    pngChunk("IEND", Buffer.alloc(0)),
  ]);
  thumbCache.set(key, png);
  return png;
}

/** نص الرسالة المصاحب للبطاقة — يحوي الرابط نصاً صريحاً ليفتح بضغطة داخل واتساب. */
export function webCardText(key, link) {
  const meta = WEB_LINK_CARDS[key];
  if (!meta || !link) return null;
  return [
    `${meta.title} ${meta.title.includes("موساشي") ? "" : "— موساشي"}`.trim(),
    meta.body,
    "",
    "🎮 *اضغط على الرابط للعب الآن داخل واتساب:*",
    String(link),
  ].join("\n");
}

/**
 * صورة البطاقة: صورة موساشي حقيقية من assets/musashi/ (اختيار ثابت لكل صفحة —
 * نفس الصفحة تحمل نفس الهوية البصرية دائماً) مع تدرّج مولّد كاحتياطي إن كان المجلد فارغاً.
 */
export function webCardImage(key) {
  if (!Object.hasOwn(WEB_LINK_CARDS, key)) return null;
  const pool = getMusashiImages();
  if (!pool.length) return webCardThumb(key);
  let h = 0;
  for (const ch of String(key)) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  return pool[h % pool.length];
}

/**
 * إرسال بطاقة الرابط الغنية (نمط DOOM) لأي صفحة ويب داخلية.
 * - عبر conn.msgUrl ({title, body, img, big:true}) — نفس مسار بطاقة «متاهة دوم» الخضراء الكبيرة.
 * - تحسين صِرف: لا fallback نصي — إن لم يدعم conn البطاقات (بيئات اختبار) يُتخطى بصمت
 *   ليبقى سلوك الإرسال القديم كما هو تماماً. لا تُلقي خطأ أبداً.
 */
export async function sendWebLinkCard(conn, jid, key, link, { quoted = null } = {}) {
  if (!conn || !jid || !link) return false;
  if (typeof conn.msgUrl !== "function") return false;
  if (!Object.hasOwn(WEB_LINK_CARDS, key)) return false;
  const text = webCardText(key, link);
  if (!text) return false;
  const opts = { title: WEB_LINK_CARDS[key].title, body: WEB_LINK_CARDS[key].body, img: webCardImage(key), big: true };
  try {
    await conn.msgUrl(jid, text, opts, quoted);
    return true;
  } catch {
    return false;
  }
}

/** مفاتيح البطاقات المتاحة — للاختبارات والواجهات. */
export function webLinkCardKeys() {
  return Object.keys(WEB_LINK_CARDS);
}
