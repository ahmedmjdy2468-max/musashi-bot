/**
 * MUSASHI Visual Design System
 * Unified frames, progress bars, and SVG cards (sharp) — no paid API required.
 */
import { IDENTITY, DEVELOPER } from "./theme.js";
import { PALETTE, samuraiCard, samuraiSuccess, samuraiError, samuraiWarning, samuraiProgressBar } from "./design/palette.js";
import { renderProfileCard } from "./design/cards.js";

async function getSharp() {
  try {
    const mod = await import("sharp");
    return mod.default || mod;
  } catch {
    return null;
  }
}

export const COLORS = Object.freeze({
  purple: PALETTE.purple,
  gold: PALETTE.gold,
  dark: PALETTE.bgDeep,
  panel: PALETTE.bgCard,
  soft: PALETTE.purpleSoft,
  success: PALETTE.emerald,
  danger: PALETTE.crimson,
  muted: PALETTE.textMuted,
  white: PALETTE.textPrimary,
});
export { PALETTE, samuraiCard, samuraiSuccess, samuraiError, samuraiWarning, samuraiProgressBar };

/** Thin decorative divider */
export function divider(char = "─", len = 18) {
  return char.repeat(len);
}

/** Samurai double-frame header */
export function frameHeader(title, icon = "⚔️") {
  return [
    `╭─━─━─━─━─━─━─╮`,
    `│ ${icon}  *${title}*`,
    `╰─━─━─━─━─━─━─╯`,
  ].join("\n");
}

export function frameFooter(extra = "") {
  const lines = [
    `╭─━─━─━─━─━─━─╮`,
    `│ 🔱 *${IDENTITY.botName}*`,
    `╰─━─━─━─━─━─━─╯`,
    `> *${IDENTITY.signature}*`,
  ];
  if (extra) lines.splice(3, 0, extra);
  return lines.join("\n");
}

/** Beautiful multi-line card for WhatsApp text */
export function card({
  title,
  icon = "⚔️",
  lines = [],
  footer,
  accent = "🟣",
} = {}) {
  const body = (Array.isArray(lines) ? lines : String(lines).split("\n"))
    .map((l) => {
      const t = String(l ?? "");
      return t.trim() ? `┃ ${t}` : "┃";
    })
    .join("\n");

  return [
    `╭─┈─┈─⟞ ${icon} ⟝─┈─┈─╮`,
    `┃ *${title}*`,
    `╰─┈─┈─⟞ ${accent} ⟝─┈─┈─╯`,
    body,
    frameFooter(footer ? `> ${footer}` : ""),
  ]
    .filter(Boolean)
    .join("\n");
}

/** Progress bar using block characters */
export function progressBar(percent, size = 10) {
  const p = Math.max(0, Math.min(100, Number(percent) || 0));
  const filled = Math.round((p / 100) * size);
  return `${"▰".repeat(filled)}${"▱".repeat(size - filled)} ${p}%`;
}

/** Rank title by level */
export function rankTitle(level = 0) {
  const ranks = [
    [0, "🌱 متدرب"],
    [3, "🗡️ محارب"],
    [7, "⚔️ ساموراي"],
    [12, "🛡️ رونين"],
    [18, "🏯 دايميو"],
    [25, "👑 شوغون"],
    [35, "🔱 أسطورة موساشي"],
  ];
  let title = ranks[0][1];
  for (const [min, name] of ranks) {
    if (level >= min) title = name;
  }
  return title;
}

function escapeXml(s = "") {
  return String(s)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

/**
 * Generate a dark purple/gold MUSASHI quote card as PNG buffer (local, free).
 */
export async function renderQuoteCard({
  quote,
  author = "MUSASHI",
  subtitle = IDENTITY.botName,
  width = 900,
  height = 500,
} = {}) {
  const q = escapeXml(String(quote || "").slice(0, 220));
  const a = escapeXml(String(author || "").slice(0, 40));
  const sub = escapeXml(String(subtitle || "").slice(0, 40));

  const svg = `<?xml version="1.0" encoding="UTF-8"?>
<svg width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" xmlns="http://www.w3.org/2000/svg">
  <defs>
    <linearGradient id="bg" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0%" stop-color="#0F0B1A"/>
      <stop offset="55%" stop-color="#1A1229"/>
      <stop offset="100%" stop-color="#2E1065"/>
    </linearGradient>
    <linearGradient id="gold" x1="0" y1="0" x2="1" y2="0">
      <stop offset="0%" stop-color="#F5C542"/>
      <stop offset="100%" stop-color="#C4B5FD"/>
    </linearGradient>
  </defs>
  <rect width="100%" height="100%" fill="url(#bg)"/>
  <rect x="28" y="28" width="${width - 56}" height="${height - 56}" rx="28" fill="none" stroke="url(#gold)" stroke-width="3"/>
  <circle cx="120" cy="120" r="48" fill="#7C3AED" opacity="0.35"/>
  <circle cx="${width - 100}" cy="${height - 100}" r="70" fill="#F5C542" opacity="0.12"/>
  <text x="70" y="100" font-size="42" fill="#F5C542" font-family="DejaVu Sans, Arial, sans-serif">⚔</text>
  <foreignObject x="70" y="140" width="${width - 140}" height="220">
    <div xmlns="http://www.w3.org/1999/xhtml" style="color:#F8FAFC;font-size:34px;line-height:1.45;font-family:Tahoma,Arial,sans-serif;direction:rtl;text-align:right;padding:8px;">
      “${q}”
    </div>
  </foreignObject>
  <text x="${width - 70}" y="${height - 90}" font-size="26" fill="#C4B5FD" font-family="DejaVu Sans, Arial, sans-serif" text-anchor="end">— ${a}</text>
  <text x="70" y="${height - 55}" font-size="22" fill="#9CA3AF" font-family="DejaVu Sans, Arial, sans-serif">${sub}</text>
</svg>`;

  const sharp = await getSharp();
  if (!sharp) throw new Error("sharp unavailable");
  return sharp(Buffer.from(svg)).png().toBuffer();
}

/**
 * Compact rank / status card image
 */
export async function renderRankCard({
  name = "محارب",
  level = 0,
  xp = 0,
  rank,
  width = 900,
  height = 360,
} = {}) {
  const title = escapeXml(rank || rankTitle(level));
  const nm = escapeXml(String(name).slice(0, 28));
  const pct = Math.min(100, Math.floor((Number(xp) % 1000) / 10));
  const barW = Math.floor((width - 140) * (pct / 100));

  const svg = `<?xml version="1.0" encoding="UTF-8"?>
<svg width="${width}" height="${height}" xmlns="http://www.w3.org/2000/svg">
  <defs>
    <linearGradient id="bg" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0%" stop-color="#0F0B1A"/>
      <stop offset="100%" stop-color="#4C1D95"/>
    </linearGradient>
  </defs>
  <rect width="100%" height="100%" rx="24" fill="url(#bg)"/>
  <rect x="24" y="24" width="${width - 48}" height="${height - 48}" rx="20" fill="none" stroke="#F5C542" stroke-width="2"/>
  <text x="60" y="100" font-size="36" fill="#F8FAFC" font-family="Tahoma,Arial,sans-serif">${nm}</text>
  <text x="60" y="150" font-size="28" fill="#C4B5FD" font-family="Tahoma,Arial,sans-serif">${title}</text>
  <text x="60" y="200" font-size="24" fill="#F5C542" font-family="DejaVu Sans,Arial,sans-serif">Lv.${Number(level) || 0}  •  XP ${Number(xp) || 0}</text>
  <rect x="60" y="240" width="${width - 140}" height="22" rx="11" fill="#312E81"/>
  <rect x="60" y="240" width="${barW}" height="22" rx="11" fill="#F5C542"/>
  <text x="60" y="${height - 50}" font-size="20" fill="#9CA3AF" font-family="DejaVu Sans,Arial,sans-serif">${escapeXml(IDENTITY.botName)} — ${escapeXml(DEVELOPER.displayName)}</text>
</svg>`;

  const sharp = await getSharp();
  if (!sharp) throw new Error("sharp unavailable");
  return sharp(Buffer.from(svg)).png().toBuffer();
}

export default {
  COLORS,
  divider,
  frameHeader,
  frameFooter,
  card,
  progressBar,
  rankTitle,
  renderQuoteCard,
  renderRankCard,
};
