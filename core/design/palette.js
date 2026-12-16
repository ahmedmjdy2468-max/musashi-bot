/**
 * 🔱 MUSASHI BOT · core/design/palette.js
 * نظام الألوان والهوية البصرية الموحّدة (Cyber-Samurai Luxury Identity)
 * لوحة الألوان: بنفسجي داكن · ذهبي فاخر · أسود أنيق · لمسة سايبربانك سماوية
 */
import { IDENTITY } from "../theme.js";

export const PALETTE = Object.freeze({
  bgDeep: "#07040F",       // أسود أوبسيديان فاخر
  bgSurface: "#120A24",    // بنفسجي ليلي عميق
  bgCard: "#1B1035",       // سطح البطاقات الزجاجية
  purple: "#7C3AED",       // بنفسجي ملكي
  purpleGlow: "#A855F7",   // بنفسجي نيون متوهج
  purpleSoft: "#C4B5FD",   // بنفسجي ناعم للنصوص الثانوية
  gold: "#F5C542",         // ذهبي إمبراطوري فاخر
  goldLight: "#FDE68A",    // ذهبي شامبانيا
  goldDark: "#B45309",     // ذهبي عتيق
  cyan: "#22D3EE",         // سماوي سايبربانك
  emerald: "#10B981",      // أخضر نجاح
  crimson: "#EF4444",      // أحمر تحذير/خطر
  amber: "#F59E0B",        // كهرماني تنبيه
  textPrimary: "#F8FAFC",  // أبيض ثلجي نقي
  textSecondary: "#CBD5E1",// فضي ناعم
  textMuted: "#94A3B8",    // رمادي شفاف
  borderGold: "rgba(245, 197, 66, 0.55)",
  borderPurple: "rgba(168, 85, 247, 0.45)",
});

export const SECTION_THEME = Object.freeze({
  system:    { icon: "⚡", accent: "🟣", title: "النظام والمعلومات" },
  stealth:   { icon: "👻", accent: "🟣", title: "الشبح والمراقبة" },
  downloads: { icon: "📥", accent: "🔵", title: "التحميلات والوسائط" },
  movies:    { icon: "🎬", accent: "🟡", title: "الأفلام والترجمة" },
  ai:        { icon: "🤖", accent: "🟣", title: "الذكاء الاصطناعي" },
  documents: { icon: "📊", accent: "🟡", title: "المستندات والعروض" },
  tools:     { icon: "🛠️", accent: "🔵", title: "الأدوات والخدمات" },
  sticker:   { icon: "🎨", accent: "🟣", title: "الملصقات والشعارات" },
  voices:    { icon: "🎙️", accent: "🟣", title: "الصوتيات والمؤثرات" },
  islamic:   { icon: "🕌", accent: "🟢", title: "الإسلاميات" },
  admin:     { icon: "🛡️", accent: "🟡", title: "الإدارة والحماية" },
  group:     { icon: "👥", accent: "🟣", title: "المجموعات والألقاب" },
  games:     { icon: "🎮", accent: "🟡", title: "الألعاب والترفيه" },
  bank:      { icon: "💰", accent: "🟡", title: "الاقتصاد والمستويات" },
  search:    { icon: "🌐", accent: "🔵", title: "البحث والأنمي" },
  subs:      { icon: "🟢", accent: "🟢", title: "البوتات الفرعية" },
  owner:     { icon: "👑", accent: "🟡", title: "لوحة المالك" },
});

export function samuraiProgressBar(percent, width = 10) {
  const p = Math.max(0, Math.min(100, Math.round(Number(percent) || 0)));
  const filled = Math.round((p / 100) * width);
  return `${"▰".repeat(filled)}${"▱".repeat(width - filled)} *${p}%*`;
}

export function samuraiCard({
  title,
  subtitle = "",
  icon = "⚔️",
  accent = "🟣",
  lines = [],
  tip = "",
  footer = IDENTITY.signature,
} = {}) {
  const body = (Array.isArray(lines) ? lines : String(lines).split("\n"))
    .map((line) => (String(line ?? "").trim() ? `┃ ${line}` : "┃"))
    .join("\n");

  return [
    `╭─┈─┈─⟞ ${icon} *${title}* ⟝─┈─┈─╮`,
    subtitle ? `┃ _${subtitle}_` : null,
    subtitle ? `┣─┈─┈─┈─┈─┈─┈─┈─┈─┈─┈─┫` : null,
    body,
    `╰─┈─┈─⟞ ${accent} ⚔️ ${accent} ⟝─┈─┈─╯`,
    tip ? `> 💡 ${tip}` : null,
    footer ? `> *${footer}*` : null,
  ]
    .filter(Boolean)
    .join("\n");
}

export function samuraiSuccess(title, detail = "") {
  return samuraiCard({
    title: title || "تم التنفيذ بنجاح",
    icon: "✅",
    accent: "🟢",
    lines: detail ? (Array.isArray(detail) ? detail : [detail]) : ["اكتملت العملية بنجاح."],
  });
}

export function samuraiError(message, hint = "") {
  return samuraiCard({
    title: "تعذّر التنفيذ",
    icon: "❌",
    accent: "🔴",
    lines: [message || "تعذّر إتمام العملية الآن. أعد المحاولة بعد لحظات، وإن تكرر بلّغ المطور."],
    tip: hint,
  });
}

export function samuraiWarning(title, lines = [], tip = "") {
  return samuraiCard({
    title: title || "تنبيه إداري",
    icon: "⚠️",
    accent: "🟡",
    lines,
    tip,
  });
}

export default {
  PALETTE,
  SECTION_THEME,
  samuraiProgressBar,
  samuraiCard,
  samuraiSuccess,
  samuraiError,
  samuraiWarning,
};
