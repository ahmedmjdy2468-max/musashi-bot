/**
 * 🔱 MUSASHI BOT · modules/tools/offline_tools.js
 * أدوات فورية بدون إنترنت (منقولة من Al-Jin x-tools):
 *   .base64 / .تشفير64
 *   .hash / .هاش
 *   .morse / .مورس
 *   .password / .باسورد / .كلمة_سر
 *   .uuid
 *   .age / .عمر
 *   .bmi / .كتلة
 *   .color / .لون
 *   .time / .الوقت
 */
import crypto from "node:crypto";
import { IDENTITY } from "../../core/theme.js";

const MORSE = {
  A: ".-", B: "-...", C: "-.-.", D: "-..", E: ".", F: "..-.", G: "--.", H: "....",
  I: "..", J: ".---", K: "-.-", L: ".-..", M: "--", N: "-.", O: "---", P: ".--.",
  Q: "--.-", R: ".-.", S: "...", T: "-", U: "..-", V: "...-", W: ".--", X: "-..-",
  Y: "-.--", Z: "--..",
  0: "-----", 1: ".----", 2: "..---", 3: "...--", 4: "....-",
  5: ".....", 6: "-....", 7: "--...", 8: "---..", 9: "----.",
};
const UNMORSE = Object.fromEntries(Object.entries(MORSE).map(([k, v]) => [v, k]));

const NAMED_COLORS = {
  red: "#ff0000", green: "#008000", blue: "#0000ff", black: "#000000", white: "#ffffff",
  yellow: "#ffff00", orange: "#ffa500", purple: "#800080", pink: "#ffc0cb", cyan: "#00ffff",
  gray: "#808080", brown: "#a52a2a", gold: "#ffd700", teal: "#008080", navy: "#000080",
};

const WORLD_ZONES = [
  ["🇸🇦 الرياض", "Asia/Riyadh"],
  ["🇴🇲 مسقط", "Asia/Muscat"],
  ["🇦🇪 دبي", "Asia/Dubai"],
  ["🇪🇬 القاهرة", "Africa/Cairo"],
  ["🇮🇶 بغداد", "Asia/Baghdad"],
  ["🇲🇦 الرباط", "Africa/Casablanca"],
  ["🇬🇧 لندن", "Europe/London"],
  ["🇺🇸 نيويورك", "America/New_York"],
  ["🇯🇵 طوكيو", "Asia/Tokyo"],
];

function parseColor(input) {
  const t = String(input || "").trim().toLowerCase();
  if (NAMED_COLORS[t]) return parseColor(NAMED_COLORS[t]);
  let m = /^#?([0-9a-f]{3}|[0-9a-f]{6})$/.exec(t);
  if (m) {
    let h = m[1];
    if (h.length === 3) h = [...h].map((c) => c + c).join("");
    return [0, 2, 4].map((k) => parseInt(h.slice(k, k + 2), 16));
  }
  m = /^(?:rgb\()?\s*(\d{1,3})[\s,]+(\d{1,3})[\s,]+(\d{1,3})\s*\)?$/.exec(t);
  if (m) {
    const v = m.slice(1, 4).map(Number);
    if (v.every((x) => x <= 255)) return v;
  }
  return null;
}

function toHsl([r, g, b]) {
  r /= 255; g /= 255; b /= 255;
  const mx = Math.max(r, g, b), mn = Math.min(r, g, b), l = (mx + mn) / 2, d = mx - mn;
  let h = 0, s = 0;
  if (d) {
    s = l > 0.5 ? d / (2 - mx - mn) : d / (mx + mn);
    h = mx === r ? (g - b) / d + (g < b ? 6 : 0) : mx === g ? (b - r) / d + 2 : (r - g) / d + 4;
    h *= 60;
  }
  return [Math.round(h), Math.round(s * 100), Math.round(l * 100)];
}

export function encodeMorse(text) {
  return String(text || "")
    .toUpperCase()
    .split(/\s+/)
    .map((w) => [...w].map((c) => MORSE[c] || "?").join(" "))
    .join(" / ");
}

export function decodeMorse(code) {
  return String(code || "")
    .trim()
    .split(/\s*\/\s*|\s{3,}/)
    .map((w) => w.trim().split(/\s+/).map((c) => UNMORSE[c] || "?").join(""))
    .join(" ");
}

export function computeBmi(weightKg, heightCmOrM) {
  const w = Number(weightKg);
  let h = Number(heightCmOrM);
  if (!Number.isFinite(w) || !Number.isFinite(h) || w <= 0 || h <= 0) return null;
  if (h > 3) h = h / 100;
  const bmi = w / (h * h);
  const status =
    bmi < 18.5 ? "نحافة" : bmi < 25 ? "وزن طبيعي ✅" : bmi < 30 ? "زيادة وزن" : "سمنة";
  return { bmi: Number(bmi.toFixed(1)), status };
}

const handler = async (m, { command, args = [], text = "" }) => {
  const cmd = String(command || "").toLowerCase();
  const input = String(text || m.quoted?.text || "").trim();

  // 1) تشفير64
  if (cmd === "base64" || cmd === "تشفير64" || cmd === "تشفير") {
    const mode = String(args[0] || "").toLowerCase();
    const rest = args.slice(1).join(" ").trim() || m.quoted?.text || "";
    if (!input) {
      return m.reply("🔐 الاستخدام:\n• `.تشفير64 تشفير مرحبا`\n• `.تشفير64 فك 2YXYsdit2KjYpw==`");
    }
    if (mode === "dec" || mode === "decode" || mode === "فك") {
      if (!rest) return m.reply("❌ أرسل النص المشفّر لفكّه.");
      return m.reply(`🔓 *نتيجة الفك:*\n\`\`\`${Buffer.from(rest, "base64").toString("utf8")}\`\`\``);
    }
    const payload = mode === "enc" || mode === "encode" || mode === "تشفير" ? rest : input;
    return m.reply(`🔐 *نتيجة التشفير:*\n\`\`\`${Buffer.from(payload, "utf8").toString("base64")}\`\`\``);
  }

  // 2) هاش
  if (cmd === "hash" || cmd === "هاش") {
    const algos = new Set(["md5", "sha1", "sha256", "sha512"]);
    let algo = "sha256";
    let payload = input;
    if (args[0] && algos.has(args[0].toLowerCase())) {
      algo = args[0].toLowerCase();
      payload = args.slice(1).join(" ").trim() || m.quoted?.text || "";
    }
    if (!payload) {
      return m.reply("🔑 الاستخدام: `.هاش <النص>` أو `.هاش sha256 <النص>`");
    }
    const digest = crypto.createHash(algo).update(payload).digest("hex");
    return m.reply(`🔑 *${algo.toUpperCase()}*\n\`${digest}\``);
  }

  // 3) مورس
  if (cmd === "morse" || cmd === "مورس") {
    if (!input) return m.reply("📡 الاستخدام: `.مورس SOS` أو `.مورس ... --- ...`");
    const isCode = /^[\.\-\/\s]+$/.test(input);
    const out = isCode ? decodeMorse(input) : encodeMorse(input);
    return m.reply(`📡 *${isCode ? "فك شفرة مورس" : "شفرة مورس"}:*\n\`${out}\``);
  }

  // 4) كلمة مرور
  if (cmd === "password" || cmd === "باسورد" || cmd === "كلمة_سر") {
    const len = Math.min(64, Math.max(8, Number(args[0]) || 16));
    const charset = "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789!@#$%&*_-";
    const bytes = crypto.randomBytes(len);
    let pw = "";
    for (let i = 0; i < len; i++) pw += charset[bytes[i] % charset.length];
    return m.reply(`🔐 *كلمة مرور قوية (${len} حرف):*\n\`${pw}\``);
  }

  // 5) معرّف فريد
  if (cmd === "uuid" || cmd === "معرف" || cmd === "معرف_فريد") {
    return m.reply(`🆔 *معرّف فريد:*\n\`${crypto.randomUUID()}\``);
  }

  // 6) العمر
  if (cmd === "age" || cmd === "عمر") {
    const match = input.match(/^(\d{4})-(\d{1,2})-(\d{1,2})$/);
    if (!match) return m.reply("🎂 الاستخدام: `.عمر 2002-05-14` (سنة-شهر-يوم)");
    const dob = new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]));
    const now = new Date();
    if (isNaN(dob.getTime()) || dob > now) return m.reply("❌ تاريخ غير صالح.");
    let years = now.getFullYear() - dob.getFullYear();
    let months = now.getMonth() - dob.getMonth();
    let days = now.getDate() - dob.getDate();
    if (days < 0) {
      months -= 1;
      days += new Date(now.getFullYear(), now.getMonth(), 0).getDate();
    }
    if (months < 0) {
      years -= 1;
      months += 12;
    }
    const nextBday = new Date(now.getFullYear(), dob.getMonth(), dob.getDate());
    if (nextBday < now) nextBday.setFullYear(now.getFullYear() + 1);
    const daysLeft = Math.ceil((nextBday - now) / 86400000);
    return m.reply(
      `🎂 *حساب العمر:*\n• العمر: *${years}* سنة و *${months}* شهر و *${days}* يوم\n• المتبقي لعيد ميلادك القادم: *${daysLeft}* يوم`
    );
  }

  // 7) مؤشر كتلة الجسم
  if (cmd === "bmi" || cmd === "كتلة") {
    const res = computeBmi(args[0], args[1]);
    if (!res) return m.reply("⚖️ الاستخدام: `.كتلة <الوزن بالكجم> <الطول بالسم>`\nمثال: `.كتلة 70 175`");
    return m.reply(`⚖️ *مؤشر كتلة الجسم:*\n• النتيجة: *${res.bmi}*\n• التصنيف: *${res.status}*`);
  }

  // 8) لون
  if (cmd === "color" || cmd === "لون") {
    const rgb = parseColor(input);
    if (!rgb) return m.reply("🎨 الاستخدام: `.لون #ff8800` أو `.لون 255 136 0` أو `.لون red`");
    const hex = "#" + rgb.map((x) => x.toString(16).padStart(2, "0")).join("").toUpperCase();
    const [h, s, l] = toHsl(rgb);
    return m.reply(`🎨 *معلومات اللون*\n• HEX: \`${hex}\`\n• RGB: \`rgb(${rgb.join(", ")})\`\n• HSL: \`hsl(${h}°, ${s}%, ${l}%)\``);
  }

  // 9) التوقيت العالمي
  if (cmd === "time" || cmd === "الوقت") {
    const now = new Date();
    const lines = WORLD_ZONES.map(([label, tz]) => {
      const t = new Intl.DateTimeFormat("ar-EG", {
        timeZone: tz,
        hour: "2-digit",
        minute: "2-digit",
        hour12: true,
      }).format(now);
      return `┃ ${label}: *${t}*`;
    });
    return m.reply(
      [
        `╭─┈─┈─⟞ 🕒 التوقيت العالمي ⟝─┈─┈─╮`,
        ...lines,
        `╰─┈─┈─⟞ ⚔️ ⟝─┈─┈─╯`,
        `> *${IDENTITY.signature}*`,
      ].join("\n")
    );
  }
};

handler.command = ["تشفير", "تشفير64", "هاش", "مورس", "باسورد", "كلمة_سر", "معرف", "معرف_فريد", "عمر", "كتلة", "لون", "الوقت"];
handler.category = "tools";
handler.usage = ["تشفير <نص>", "هاش", "مورس", "كلمة_سر", "معرف", "عمر", "كتلة", "لون", "الوقت"];
handler.desc = "أدوات فورية بدون إنترنت (تشفير، هاش، مورس، كلمة مرور، معرّف، عمر، كتلة، ألوان، التوقيت)";

export default handler;
