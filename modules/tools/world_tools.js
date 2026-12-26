/**
 * 🔱 MUSASHI BOT · modules/tools/world_tools.js
 * أدوات عالمية مرئية مستوحاة وظيفياً من بوتات واتساب عربية وأجنبية
 * (Erzambayu/WA-BOT للقبلة والهجري، WhatsAsena للقرعة، dngda للتحويلات)
 * بكود أصلي نظيف، بدون نسخ وبدون مفاتيح وبدون إنترنت:
 *   .قبلة <مدينة>        اتجاه القبلة ودرجته من مدينتك
 *   .هجري [YYYY-MM-DD]   التاريخ الهجري اليوم أو لتاريخ محدد
 *   .وحدات 5 كم ميل     تحويل وحدات (طول/وزن/حرارة/بيانات/وقت)
 *   .قرعة أ | ب | ج      قرعة عادلة بين خيارات
 *   .عد_تنازلي 2027-01-23 [مناسبة]  كم باقي على تاريخ
 *   .تقويم [YYYY-MM]     تقويم شهر نصي
 *   .معلومة              معلومة يومية من مجموعة محلية منتقاة
 */
import crypto from "node:crypto";
import { IDENTITY } from "../../core/theme.js";

const KAABA = { lat: 21.4225, lon: 39.8262 };

// مدن عربية وخليجية شائعة (إحداثيات تقريبية لمركز المدينة)
export const CITY_COORDS = {
  "مسقط": [23.588, 58.3829], "صلالة": [17.0151, 54.0924], "صحار": [24.364, 56.735],
  "نزوى": [22.9333, 57.5333], "صور": [22.5667, 59.5289], "عبري": [23.225, 56.5167],
  "مكة": [21.3891, 39.8579], "المدينة": [24.5247, 39.5692], "الرياض": [24.7136, 46.6753],
  "جدة": [21.4858, 39.1925], "الدمام": [26.4207, 50.0888], "دبي": [25.2048, 55.2708],
  "أبوظبي": [24.4539, 54.3773], "الدوحة": [25.2854, 51.531], "المنامة": [26.2285, 50.586],
  "الكويت": [29.3759, 47.9774], "صنعاء": [15.3694, 44.191], "عدن": [12.7855, 45.0187],
  "تعز": [13.5795, 44.0209], "الحديدة": [14.7979, 42.9545], "المكلا": [14.5425, 49.1243],
  "القاهرة": [30.0444, 31.2357], "بغداد": [33.3152, 44.3661], "دمشق": [33.5138, 36.2765],
  "عمان": [31.9539, 35.9106], "القدس": [31.7683, 35.2137], "بيروت": [33.8938, 35.5016],
  "الخرطوم": [15.5007, 32.5599], "طرابلس": [32.8966, 13.13], "تونس": [36.8065, 10.1815],
  "الجزائر": [36.7538, 3.0588], "الرباط": [33.9716, -6.8498], "الدار_البيضاء": [33.5731, -7.5898],
};

const norm = (s) => String(s || "").trim().replace(/[أإآ]/g, "ا").replace(/ة/g, "ه").replace(/ى/g, "ي").replace(/\s+/g, "_");
const CITY_LOOKUP = new Map(Object.entries(CITY_COORDS).map(([k, v]) => [norm(k), [k, v]]));

export function qiblaBearing(lat, lon) {
  const phi1 = (lat * Math.PI) / 180;
  const phi2 = (KAABA.lat * Math.PI) / 180;
  const dLon = ((KAABA.lon - lon) * Math.PI) / 180;
  const y = Math.sin(dLon);
  const x = Math.cos(phi1) * Math.tan(phi2) - Math.sin(phi1) * Math.cos(dLon);
  return ((Math.atan2(y, x) * 180) / Math.PI + 360) % 360;
}

const COMPASS = ["شمال", "شمال شرق", "شرق", "جنوب شرق", "جنوب", "جنوب غرب", "غرب", "شمال غرب"];
export const compassName = (deg) => COMPASS[Math.round(((deg % 360) / 45)) % 8];

export function hijriDate(date = new Date()) {
  return new Intl.DateTimeFormat("ar-SA-u-ca-islamic-umalqura", {
    day: "numeric", month: "long", year: "numeric", weekday: "long",
  }).format(date);
}

const UNITS = {
  // طول (متر)
  "متر": ["length", 1], "كم": ["length", 1000], "كيلومتر": ["length", 1000], "سم": ["length", 0.01],
  "مم": ["length", 0.001], "ميل": ["length", 1609.344], "قدم": ["length", 0.3048], "بوصة": ["length", 0.0254],
  "ياردة": ["length", 0.9144],
  // وزن (كجم)
  "كجم": ["weight", 1], "كيلو": ["weight", 1], "غرام": ["weight", 0.001], "جرام": ["weight", 0.001],
  "طن": ["weight", 1000], "رطل": ["weight", 0.45359237], "أونصة": ["weight", 0.028349523125],
  // بيانات (بايت)
  "بايت": ["data", 1], "كيلوبايت": ["data", 1024], "ميغابايت": ["data", 1024 ** 2],
  "غيغابايت": ["data", 1024 ** 3], "تيرابايت": ["data", 1024 ** 4],
  // وقت (ثانية)
  "ثانية": ["time", 1], "دقيقة": ["time", 60], "ساعة": ["time", 3600], "يوم": ["time", 86400], "أسبوع": ["time", 604800],
};
const TEMP = new Set(["مئوية", "فهرنهايت", "كلفن"]);

export function convertUnits(value, from, to) {
  const f = norm(from), t = norm(to);
  const fromKey = Object.keys(UNITS).find((k) => norm(k) === f);
  const toKey = Object.keys(UNITS).find((k) => norm(k) === t);
  if (TEMP.has(from) || TEMP.has(to) || ["مئويه", "فهرنهايت", "كلفن"].includes(f)) {
    const toC = (v, u) => (u === "فهرنهايت" ? ((v - 32) * 5) / 9 : u === "كلفن" ? v - 273.15 : v);
    const fromC = (v, u) => (u === "فهرنهايت" ? (v * 9) / 5 + 32 : u === "كلفن" ? v + 273.15 : v);
    const fu = ["مئوية", "فهرنهايت", "كلفن"].find((u) => norm(u) === f);
    const tu = ["مئوية", "فهرنهايت", "كلفن"].find((u) => norm(u) === t);
    if (!fu || !tu) return null;
    return fromC(toC(value, fu), tu);
  }
  if (!fromKey || !toKey) return null;
  const [catF, factorF] = UNITS[fromKey];
  const [catT, factorT] = UNITS[toKey];
  if (catF !== catT) return null;
  return (value * factorF) / factorT;
}

export function parseUnitArgs(text) {
  const m = String(text || "").trim().match(/^([\d٠-٩]+(?:[.,][\d٠-٩]+)?)\s+(\S+)\s+(?:إلى|الى|لـ|ل|to)?\s*(\S+)$/i);
  if (!m) return null;
  const value = parseFloat(m[1].replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x0660)).replace(",", "."));
  if (!Number.isFinite(value)) return null;
  return { value, from: m[2], to: m[3] };
}

export function pickRandom(options, rand = () => crypto.randomInt(options.length)) {
  if (!Array.isArray(options) || options.length < 2) return null;
  return options[rand()];
}

export function daysUntil(target, now = new Date()) {
  const start = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const end = new Date(target.getFullYear(), target.getMonth(), target.getDate());
  return Math.round((end - start) / 86400000);
}

export function monthCalendar(year, month) {
  const first = new Date(year, month - 1, 1);
  const days = new Date(year, month, 0).getDate();
  const startDay = (first.getDay() + 6) % 7; // الاثنين أولاً
  const cells = [...Array(startDay).fill("  "), ...Array.from({ length: days }, (_, i) => String(i + 1).padStart(2, " "))];
  const rows = [];
  for (let i = 0; i < cells.length; i += 7) rows.push(cells.slice(i, i + 7).join(" "));
  return ["إثن ثلا أرب خمي جمع سبت أحد", ...rows].join("\n");
}

export const FACTS = [
  "العسل لا يفسد أبداً؛ وُجدت جرار عسل في مقابر فرعونية عمرها آلاف السنين وما زالت صالحة للأكل.",
  "قلب الروبيان يقع في رأسه.",
  "الأخطبوط له ثلاثة قلوب ودمه أزرق اللون.",
  "أقصر حرب في التاريخ دامت 38 دقيقة فقط (بريطانيا وزنجبار، 1896).",
  "الموز يُصنّف نباتياً من التوت، بينما الفراولة ليست كذلك.",
  "يوم على كوكب الزهرة أطول من سنته كاملة.",
  "بصمات لسان الإنسان فريدة مثل بصمات أصابعه.",
  "أول مبرمج في التاريخ كانت آدا لوفلايس في القرن التاسع عشر.",
  "عدد ترتيبات خلط ورق اللعب أكبر من عدد ذرات الأرض.",
  "الضوء يستغرق نحو 8 دقائق و20 ثانية ليصل من الشمس إلى الأرض.",
  "أطول سلسلة جبال على الأرض تقع تحت المحيطات (حيد وسط المحيط).",
  "الزرافة تنام نحو 30 دقيقة فقط في اليوم على فترات قصيرة.",
];
export const factOfDay = (now = new Date()) =>
  FACTS[Math.floor(Date.UTC(now.getFullYear(), now.getMonth(), now.getDate()) / 86400000) % FACTS.length];

const box = (title, lines) =>
  [`╭─┈─┈─⟞ ${title} ⟝─┈─┈─╮`, ...lines.map((l) => `┃ ${l}`), `╰─┈─┈─⟞ ⚔️ ⟝─┈─┈─╯`, `> *${IDENTITY.signature}*`].join("\n");

const fmt = (n) => (Math.abs(n) >= 1000 || Number.isInteger(n) ? n.toLocaleString("ar-EG") : String(Math.round(n * 10000) / 10000));

const handler = async (m, { command, text = "" }) => {
  const cmd = String(command || "");
  const input = String(text || "").trim();

  if (cmd === "قبلة" || cmd === "اتجاه_القبلة") {
    const hit = CITY_LOOKUP.get(norm(input));
    if (!hit) return m.reply(box("🕋 اتجاه القبلة", [
      "اكتب اسم مدينتك: .قبلة صلالة",
      `المدن المتاحة: ${Object.keys(CITY_COORDS).slice(0, 12).join("، ")} وغيرها`,
    ]));
    const [name, [lat, lon]] = hit;
    const deg = qiblaBearing(lat, lon);
    return m.reply(box("🕋 اتجاه القبلة", [
      `📍 من: *${name}*`,
      `🧭 الاتجاه: *${compassName(deg)}*`,
      `📐 الدرجة من الشمال: *${deg.toFixed(1)}°*`,
      "ℹ️ درجة تقريبية لمركز المدينة؛ استخدم بوصلة جوالك للتوجيه الدقيق.",
    ]));
  }

  if (cmd === "هجري") {
    const mDate = input.match(/^(\d{4})-(\d{1,2})-(\d{1,2})$/);
    const date = mDate ? new Date(+mDate[1], +mDate[2] - 1, +mDate[3]) : new Date();
    if (Number.isNaN(date.getTime())) return m.reply("⚠️ تاريخ غير صحيح. مثال: .هجري 2027-01-23");
    return m.reply(box("🌙 التاريخ الهجري", [
      `📅 ${hijriDate(date)}`,
      `🗓️ الميلادي: ${date.toLocaleDateString("ar-EG", { weekday: "long", day: "numeric", month: "long", year: "numeric" })}`,
    ]));
  }

  if (cmd === "وحدات" || cmd === "تحويل_وحدات") {
    const parsed = parseUnitArgs(input);
    const result = parsed && convertUnits(parsed.value, parsed.from, parsed.to);
    if (result === null || result === undefined) return m.reply(box("🔄 تحويل الوحدات", [
      "مثال: .وحدات 5 كم ميل",
      "مثال: .وحدات 100 مئوية فهرنهايت",
      "يدعم: طول، وزن، حرارة، بيانات، وقت.",
    ]));
    return m.reply(box("🔄 تحويل الوحدات", [`*${fmt(parsed.value)} ${parsed.from}* = *${fmt(result)} ${parsed.to}*`]));
  }

  if (cmd === "قرعة" || cmd === "اختر_لي") {
    const options = input.split(/[|،,]/).map((s) => s.trim()).filter(Boolean).slice(0, 20);
    const winner = pickRandom(options);
    if (!winner) return m.reply("🎲 اكتب خيارين على الأقل مفصولة بـ | مثال: .قرعة شاي | قهوة | عصير");
    return m.reply(box("🎲 نتيجة القرعة", [`الخيارات: ${options.join(" · ")}`, `🏆 الفائز: *${winner}*`]));
  }

  if (cmd === "عد_تنازلي") {
    const mDate = input.match(/^(\d{4})-(\d{1,2})-(\d{1,2})\s*(.*)$/);
    if (!mDate) return m.reply("⏳ مثال: .عد_تنازلي 2027-01-23 اختبار الآيلتس");
    const target = new Date(+mDate[1], +mDate[2] - 1, +mDate[3]);
    const days = daysUntil(target);
    const label = mDate[4].trim() || "الموعد";
    const line = days > 0 ? `باقي *${days}* يوم على ${label}` : days === 0 ? `🎉 اليوم هو ${label}!` : `مرّ على ${label} *${-days}* يوم`;
    return m.reply(box("⏳ العد التنازلي", [line, `📅 ${target.toLocaleDateString("ar-EG", { weekday: "long", day: "numeric", month: "long", year: "numeric" })}`, `🌙 ${hijriDate(target)}`]));
  }

  if (cmd === "تقويم") {
    const mDate = input.match(/^(\d{4})-(\d{1,2})$/);
    const now = new Date();
    const year = mDate ? +mDate[1] : now.getFullYear();
    const month = mDate ? +mDate[2] : now.getMonth() + 1;
    if (month < 1 || month > 12) return m.reply("🗓️ مثال: .تقويم 2027-01");
    const title = new Date(year, month - 1, 1).toLocaleDateString("ar-EG", { month: "long", year: "numeric" });
    return m.reply(box(`🗓️ تقويم ${title}`, monthCalendar(year, month).split("\n")));
  }

  if (cmd === "معلومة") {
    return m.reply(box("💡 معلومة اليوم", [factOfDay()]));
  }
};

handler.command = ["قبلة", "اتجاه_القبلة", "هجري", "وحدات", "تحويل_وحدات", "قرعة", "اختر_لي", "عد_تنازلي", "تقويم", "معلومة"];
handler.category = "tools";
handler.usage = ["قبلة <مدينة>", "هجري [تاريخ]", "وحدات <قيمة> <من> <إلى>", "قرعة خيار1 | خيار2", "عد_تنازلي <تاريخ> [مناسبة]", "تقويم [YYYY-MM]", "معلومة"];
handler.desc = "أدوات عالمية: اتجاه القبلة، التاريخ الهجري، تحويل الوحدات، القرعة، العد التنازلي، التقويم، معلومة اليوم";

export default handler;
