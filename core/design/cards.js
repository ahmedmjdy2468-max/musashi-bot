/**
 * 🔱 MUSASHI BOT · core/design/cards.js
 * محرّك تصميم البطاقات والصور الاحترافي (Skia @napi-rs/canvas + Sharp + خطوط عربية Almarai/Tajawal)
 * الهوية: بنفسجي داكن · ذهبي فاخر · أسود أوبسيديان · طابع ساموراي/سايبربانك · دعم عربي RTL كامل.
 *
 * البطاقات المتوفرة (8 أنواع):
 *  1. renderWelcomeCard     — صور الترحيب والوداع
 *  2. renderProfileCard     — بطاقات الأعضاء والمستويات
 *  3. renderStatsCard       — صور إحصائيات البوت والمجموعات
 *  4. renderWarningCard     — صور التحذيرات والعقوبات
 *  5. renderLeaderboardCard — بطاقات نقاط الأعضاء والترتيب
 *  6. renderMenuBannerCard  — صورة قائمة الأوامر الرئيسية
 *  7. renderAdminCard       — بطاقات ترقية/إعفاء المشرفين
 *  8. renderBotIntroCard    — الصورة التعريفية للبوت
 */
import fs from "node:fs";
import path from "node:path";
import { FONTS_DIR } from "../paths.js";
import { IDENTITY, DEVELOPER } from "../theme.js";
import { PALETTE } from "./palette.js";

let _canvasMod = null;
let _fontsLoaded = false;

async function getCanvas() {
  if (_canvasMod) return _canvasMod;
  try {
    const mod = await import("@napi-rs/canvas");
    _canvasMod = mod;
    if (!_fontsLoaded && mod.GlobalFonts) {
      const candidates = [
        ["Almarai-ExtraBold.ttf", "AlmaraiExtra"],
        ["Almarai-Bold.ttf", "AlmaraiBold"],
        ["Almarai-Regular.ttf", "Almarai"],
        ["Tajawal-Bold.ttf", "TajawalBold"],
        ["Tajawal-Regular.ttf", "Tajawal"],
        ["Poppins-Bold.ttf", "PoppinsBold"],
      ];
      for (const [file, alias] of candidates) {
        const full = path.join(FONTS_DIR, file);
        if (fs.existsSync(full)) {
          try {
            mod.GlobalFonts.registerFromPath(full, alias);
          } catch {}
        }
      }
      _fontsLoaded = true;
    }
    return mod;
  } catch {
    return null;
  }
}

async function getSharp() {
  try {
    const mod = await import("sharp");
    return mod.default || mod;
  } catch {
    return null;
  }
}

const FONT_HEAD = '"AlmaraiExtra", "AlmaraiBold", "TajawalBold", "PoppinsBold", sans-serif';
const FONT_BODY = '"AlmaraiBold", "TajawalBold", "Almarai", sans-serif';
const FONT_SUB = '"Almarai", "Tajawal", sans-serif';

function clipText(text, max = 38) {
  const s = String(text ?? "").replace(/\s+/g, " ").trim();
  return s.length > max ? `${s.slice(0, max - 1)}…` : s;
}

function roundRectPath(ctx, x, y, w, h, r = 18) {
  const radius = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.arcTo(x + w, y, x + w, y + h, radius);
  ctx.arcTo(x + w, y + h, x, y + h, radius);
  ctx.arcTo(x, y + h, x, y, radius);
  ctx.arcTo(x, y, x + w, y, radius);
  ctx.closePath();
}

/**
 * خلفية الساموراي السايبربانك الموحدة (بنفسجي داكن + وهج ذهبي + شبكة هندسية + زوايا كاتانا)
 */
function drawSamuraiBackdrop(ctx, w, h, { accentHex = PALETTE.purple, goldHex = PALETTE.gold, mode = "default" } = {}) {
  // 1) تدرج خلفية ليلي عميق
  const bg = ctx.createLinearGradient(0, 0, w, h);
  bg.addColorStop(0, PALETTE.bgDeep);
  bg.addColorStop(0.52, PALETTE.bgSurface);
  bg.addColorStop(1, mode === "danger" ? "#260812" : "#1E0B3B");
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, w, h);

  // 2) وهج دائري بنفسجي وذهبي (Cyberpunk Glow)
  const glow1 = ctx.createRadialGradient(w * 0.84, h * 0.2, 10, w * 0.84, h * 0.2, w * 0.48);
  glow1.addColorStop(0, mode === "danger" ? "rgba(239, 68, 68, 0.32)" : "rgba(124, 58, 237, 0.36)");
  glow1.addColorStop(1, "rgba(0,0,0,0)");
  ctx.fillStyle = glow1;
  ctx.fillRect(0, 0, w, h);

  const glow2 = ctx.createRadialGradient(w * 0.14, h * 0.85, 10, w * 0.14, h * 0.85, w * 0.42);
  glow2.addColorStop(0, "rgba(245, 197, 66, 0.20)");
  glow2.addColorStop(1, "rgba(0,0,0,0)");
  ctx.fillStyle = glow2;
  ctx.fillRect(0, 0, w, h);

  // 3) شبكة سايبربانك خفيفة جداً
  ctx.save();
  ctx.strokeStyle = "rgba(168, 85, 247, 0.07)";
  ctx.lineWidth = 1;
  for (let x = 40; x < w; x += 48) {
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x, h);
    ctx.stroke();
  }
  for (let y = 40; y < h; y += 48) {
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(w, y);
    ctx.stroke();
  }
  ctx.restore();

  // 4) ظل بوابة توري يابانية (Torii Gate) فنية في الخلفية اليسرى
  ctx.save();
  ctx.fillStyle = "rgba(245, 197, 66, 0.045)";
  const tx = 70;
  const ty = h - 220;
  ctx.fillRect(tx, ty + 20, 170, 14);
  ctx.fillRect(tx + 18, ty + 48, 134, 10);
  ctx.fillRect(tx + 34, ty + 34, 16, 170);
  ctx.fillRect(tx + 120, ty + 34, 16, 170);
  ctx.restore();

  // 5) إطار خارجي فاخر مزدوج (ذهبي + بنفسجي نيون)
  ctx.save();
  const borderGrad = ctx.createLinearGradient(0, 0, w, h);
  borderGrad.addColorStop(0, goldHex);
  borderGrad.addColorStop(0.5, accentHex);
  borderGrad.addColorStop(1, goldHex);
  roundRectPath(ctx, 20, 20, w - 40, h - 40, 26);
  ctx.strokeStyle = borderGrad;
  ctx.lineWidth = 2.5;
  ctx.stroke();

  roundRectPath(ctx, 30, 30, w - 60, h - 60, 20);
  ctx.strokeStyle = "rgba(255,255,255,0.08)";
  ctx.lineWidth = 1;
  ctx.stroke();

  // زوايا ساموراي ذهبية حادة (Corner Accents)
  ctx.strokeStyle = goldHex;
  ctx.lineWidth = 4;
  const c = 26;
  const corners = [
    [20, 20, 1, 1],
    [w - 20, 20, -1, 1],
    [20, h - 20, 1, -1],
    [w - 20, h - 20, -1, -1],
  ];
  for (const [cx, cy, dx, dy] of corners) {
    ctx.beginPath();
    ctx.moveTo(cx, cy + dy * c);
    ctx.lineTo(cx, cy);
    ctx.lineTo(cx + dx * c, cy);
    ctx.stroke();
  }
  ctx.restore();

  // 6) العلامة المائية الموحدة أسفل اليسار
  ctx.save();
  ctx.direction = "ltr";
  ctx.fillStyle = "rgba(245, 197, 66, 0.78)";
  ctx.font = `700 17px ${FONT_BODY}`;
  ctx.textAlign = "left";
  ctx.fillText(`MUSASHI BOT  •  CYBER SAMURAI`, 48, h - 42);
  ctx.direction = "rtl";
  ctx.fillStyle = "rgba(196, 181, 253, 0.65)";
  ctx.font = `400 15px ${FONT_SUB}`;
  ctx.textAlign = "right";
  ctx.fillText(clipText(IDENTITY.signature, 46), w - 48, h - 42);
  ctx.restore();
  ctx.direction = "rtl";
}

/**
 * تحميل ورسم صورة شخصية دائرية بإطار ذهبي متوهج
 */
async function drawAvatar(ctx, canvasMod, avatarSource, cx, cy, radius, ringColor = PALETTE.gold) {
  ctx.save();
  // هالة خارجية
  const aura = ctx.createRadialGradient(cx, cy, radius * 0.8, cx, cy, radius + 20);
  aura.addColorStop(0, "rgba(245, 197, 66, 0.45)");
  aura.addColorStop(1, "rgba(124, 58, 237, 0)");
  ctx.fillStyle = aura;
  ctx.beginPath();
  ctx.arc(cx, cy, radius + 20, 0, Math.PI * 2);
  ctx.fill();

  // خلفية افتراضية داخل الدائرة
  ctx.beginPath();
  ctx.arc(cx, cy, radius, 0, Math.PI * 2);
  ctx.fillStyle = PALETTE.bgCard;
  ctx.fill();

  let loaded = null;
  if (avatarSource) {
    try {
      let buf = null;
      if (Buffer.isBuffer(avatarSource)) {
        buf = avatarSource;
      } else if (typeof avatarSource === "string") {
        if (/^https?:\/\//i.test(avatarSource)) {
          const res = await fetch(avatarSource, { signal: AbortSignal.timeout(8000) });
          if (res.ok) buf = Buffer.from(await res.arrayBuffer());
        } else if (fs.existsSync(avatarSource)) {
          buf = fs.readFileSync(avatarSource);
        }
      }
      if (buf && buf.length > 100) {
        const sharp = await getSharp();
        if (sharp) {
          buf = await sharp(buf)
            .resize(radius * 2, radius * 2, { fit: "cover" })
            .png()
            .toBuffer();
        }
        loaded = await canvasMod.loadImage(buf);
      }
    } catch {}
  }

  ctx.save();
  ctx.beginPath();
  ctx.arc(cx, cy, radius - 3, 0, Math.PI * 2);
  ctx.clip();
  if (loaded) {
    ctx.drawImage(loaded, cx - radius, cy - radius, radius * 2, radius * 2);
  } else {
    const g = ctx.createLinearGradient(cx - radius, cy - radius, cx + radius, cy + radius);
    g.addColorStop(0, "#4C1D95");
    g.addColorStop(1, "#1E1B4B");
    ctx.fillStyle = g;
    ctx.fillRect(cx - radius, cy - radius, radius * 2, radius * 2);
    ctx.fillStyle = PALETTE.gold;
    ctx.font = `700 ${Math.round(radius * 0.72)}px ${FONT_HEAD}`;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText("M", cx, cy + 4);
  }
  ctx.restore();

  // حلقة ذهبية مزدوجة
  ctx.beginPath();
  ctx.arc(cx, cy, radius, 0, Math.PI * 2);
  ctx.strokeStyle = ringColor;
  ctx.lineWidth = 4.5;
  ctx.stroke();

  ctx.beginPath();
  ctx.arc(cx, cy, radius + 7, 0, Math.PI * 2);
  ctx.strokeStyle = "rgba(168, 85, 247, 0.55)";
  ctx.lineWidth = 1.8;
  ctx.stroke();
  ctx.restore();
}

function drawGlassPill(ctx, x, y, w, h, { label, value, valueColor = PALETTE.gold, borderColor = "rgba(168,85,247,0.45)" }) {
  ctx.save();
  roundRectPath(ctx, x, y, w, h, 16);
  ctx.fillStyle = "rgba(27, 16, 53, 0.82)";
  ctx.fill();
  ctx.strokeStyle = borderColor;
  ctx.lineWidth = 1.5;
  ctx.stroke();

  ctx.textAlign = "center";
  ctx.direction = "rtl";
  ctx.fillStyle = PALETTE.textMuted;
  ctx.font = `400 18px ${FONT_SUB}`;
  ctx.fillText(clipText(label, 22), x + w / 2, y + 32);

  const valStr = clipText(String(value), 22);
  ctx.direction = /[\u0600-\u06FF]/.test(valStr) ? "rtl" : "ltr";
  ctx.fillStyle = valueColor;
  let fontSize = 28;
  ctx.font = `700 ${fontSize}px ${FONT_HEAD}`;
  while (fontSize > 17 && ctx.measureText(valStr).width > w - 28) {
    fontSize -= 2;
    ctx.font = `700 ${fontSize}px ${FONT_HEAD}`;
  }
  ctx.fillText(valStr, x + w / 2, y + 68);
  ctx.restore();
}

function drawProgressBarCanvas(ctx, x, y, w, h, percent, fillHex = PALETTE.gold) {
  const pct = Math.max(0, Math.min(100, Number(percent) || 0));
  ctx.save();
  roundRectPath(ctx, x, y, w, h, h / 2);
  ctx.fillStyle = "rgba(255,255,255,0.10)";
  ctx.fill();

  const fillW = Math.max(h, Math.round((w * pct) / 100));
  if (pct > 0) {
    const grad = ctx.createLinearGradient(x, y, x + w, y);
    grad.addColorStop(0, PALETTE.purpleGlow);
    grad.addColorStop(1, fillHex);
    roundRectPath(ctx, x, y, fillW, h, h / 2);
    ctx.fillStyle = grad;
    ctx.fill();
  }
  ctx.restore();
}

function drawRtlBadge(ctx, rightX, y, text, bg = "rgba(245, 197, 66, 0.16)", fg = PALETTE.gold) {
  ctx.save();
  ctx.font = `700 20px ${FONT_BODY}`;
  const tw = ctx.measureText(text).width;
  const bw = tw + 38;
  const bh = 38;
  roundRectPath(ctx, rightX - bw, y, bw, bh, 19);
  ctx.fillStyle = bg;
  ctx.fill();
  ctx.strokeStyle = fg;
  ctx.lineWidth = 1.3;
  ctx.stroke();

  ctx.fillStyle = fg;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(text, rightX - bw / 2, y + bh / 2 + 1);
  ctx.restore();
}

// ═══════════════════════════════════════════════════════════════
// 1) بطاقة الترحيب والوداع (Welcome / Goodbye Card)
// ═══════════════════════════════════════════════════════════════
export async function renderWelcomeCard({
  name = "عضو جديد",
  groupName = "قلعة الساموراي",
  memberCount = 0,
  avatar = null,
  mode = "welcome",
  subtitle = "",
} = {}) {
  const canvasMod = await getCanvas();
  if (!canvasMod) return null;
  const W = 1080, H = 520;
  const canvas = canvasMod.createCanvas(W, H);
  const ctx = canvas.getContext("2d");

  const isBye = mode === "goodbye";
  drawSamuraiBackdrop(ctx, W, H, {
    mode: isBye ? "danger" : "default",
    goldHex: isBye ? "#F87171" : PALETTE.gold,
  });

  await drawAvatar(ctx, canvasMod, avatar, 210, H / 2 - 10, 118, isBye ? "#F87171" : PALETTE.gold);

  const rightX = W - 64;
  drawRtlBadge(
    ctx,
    rightX,
    72,
    isBye ? "وداع أحد أفراد العائلة" : "أهلاً بك في قلعة الساموراي",
    isBye ? "rgba(239, 68, 68, 0.18)" : "rgba(245, 197, 66, 0.16)",
    isBye ? "#FCA5A5" : PALETTE.gold
  );

  ctx.textAlign = "right";
  ctx.fillStyle = PALETTE.textPrimary;
  ctx.font = `800 50px ${FONT_HEAD}`;
  ctx.fillText(clipText(name, 22), rightX, 185);

  ctx.fillStyle = PALETTE.purpleSoft;
  ctx.font = `700 28px ${FONT_BODY}`;
  ctx.fillText(clipText(groupName, 32), rightX, 242);

  // خط فاصل ذهبي
  const lineGrad = ctx.createLinearGradient(390, 0, rightX, 0);
  lineGrad.addColorStop(0, "rgba(245,197,66,0)");
  lineGrad.addColorStop(1, isBye ? "#EF4444" : PALETTE.gold);
  ctx.strokeStyle = lineGrad;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(390, 275);
  ctx.lineTo(rightX, 275);
  ctx.stroke();

  ctx.fillStyle = PALETTE.textSecondary;
  ctx.font = `400 23px ${FONT_SUB}`;
  const msg =
    subtitle ||
    (isBye
      ? "كان لك مكان بيننا، نتمنى لك طريقاً جميلاً أينما ذهبت."
      : "نتمنى لك وقتاً ممتعاً ومفيداً بين إخوانك في المجموعة.");
  ctx.fillText(clipText(msg, 64), rightX, 325);

  if (memberCount > 0) {
    drawGlassPill(ctx, rightX - 240, 358, 240, 86, {
      label: "عدد الأعضاء الحالي",
      value: `${memberCount}`,
      valueColor: isBye ? "#FCA5A5" : PALETTE.gold,
    });
  }

  return canvas.encode("png");
}

// ═══════════════════════════════════════════════════════════════
// 2) بطاقة العضو الاحترافية الشاملة (Enhanced 11-Field Profile Card)
// ═══════════════════════════════════════════════════════════════
export async function renderProfileCard({
  name = "محارب",
  rank = "⛩️ متدرب دوجو",
  level = 0,
  xp = 0,
  nextXp = 100,
  cookies = 0,
  warnings = 0,
  nickname = "",
  status = "محارب نشط",
  avatar = null,
  clanName = "بلا عشيرة",
  favoriteCharacter = "لا توجد بعد",
  wins = 0,
  achievementsCount = 0,
  registeredDate = "",
} = {}) {
  const canvasMod = await getCanvas();
  if (!canvasMod) return null;
  const W = 1140, H = 690;
  const canvas = canvasMod.createCanvas(W, H);
  const ctx = canvas.getContext("2d");

  drawSamuraiBackdrop(ctx, W, H);
  await drawAvatar(ctx, canvasMod, avatar, 195, 200, 108, PALETTE.gold);

  const rightX = W - 64;
  drawRtlBadge(ctx, rightX, 56, clipText(status, 22), "rgba(16, 185, 129, 0.16)", "#6EE7B7");

  // تاريخ التسجيل بجانب الشارة
  if (registeredDate) {
    ctx.save();
    ctx.direction = "rtl";
    ctx.textAlign = "right";
    ctx.fillStyle = PALETTE.textMuted;
    ctx.font = `400 18px ${FONT_SUB}`;
    ctx.fillText(`تاريخ التسجيل: ${clipText(registeredDate, 20)}`, rightX - 245, 82);
    ctx.restore();
  }

  ctx.direction = "rtl";
  ctx.textAlign = "right";
  ctx.fillStyle = PALETTE.textPrimary;
  ctx.font = `800 46px ${FONT_HEAD}`;
  ctx.fillText(clipText(name, 22), rightX, 152);

  ctx.fillStyle = PALETTE.gold;
  ctx.font = `700 25px ${FONT_BODY}`;
  const subLine = nickname
    ? `${clipText(rank, 22)}  •  اللقب: ${clipText(nickname, 18)}`
    : clipText(rank, 32);
  ctx.fillText(subLine, rightX, 198);

  // شريط التقدم XP
  const pct = nextXp > 0 ? Math.min(100, Math.round((Number(xp) / Number(nextXp)) * 100)) : 100;
  ctx.fillStyle = PALETTE.textSecondary;
  ctx.font = `400 20px ${FONT_SUB}`;
  ctx.fillText(`الخبرة والمستوى التالي: ${xp} / ${nextXp} (${pct}%)`, rightX, 246);
  drawProgressBarCanvas(ctx, 350, 264, rightX - 350, 22, pct, PALETTE.gold);

  // الصف الأول: 4 بطاقات أساسية (المستوى · الخبرة · الكوكيز · الانتصارات)
  const gap = 20;
  const cardW = Math.floor((W - 128 - gap * 3) / 4);
  const row1Y = 330;
  const row1 = [
    { label: "المستوى", value: `Lv.${level}`, valueColor: PALETTE.gold },
    { label: "نقاط الخبرة", value: `${xp}`, valueColor: PALETTE.purpleSoft },
    { label: "رصيد الكوكيز", value: `${cookies}`, valueColor: PALETTE.cyan },
    { label: "انتصارات المبارزات", value: `${wins}`, valueColor: PALETTE.emerald },
  ];
  row1.forEach((t, i) => {
    drawGlassPill(ctx, 64 + i * (cardW + gap), row1Y, cardW, 104, t);
  });

  // الصف الثاني: 4 بطاقات الهوية (العشيرة · الشخصية المفضلة · الإنجازات · التحذيرات)
  const row2Y = 456;
  const row2 = [
    { label: "العشيرة", value: clipText(clanName || "بلا عشيرة", 15), valueColor: PALETTE.goldLight },
    { label: "الشخصية المفضلة", value: clipText(favoriteCharacter || "لا توجد", 15), valueColor: PALETTE.purpleSoft },
    { label: "الإنجازات", value: `${achievementsCount}`, valueColor: PALETTE.gold },
    { label: "التحذيرات", value: `${warnings}`, valueColor: warnings > 0 ? PALETTE.crimson : PALETTE.emerald },
  ];
  row2.forEach((t, i) => {
    drawGlassPill(ctx, 64 + i * (cardW + gap), row2Y, cardW, 104, t);
  });

  // شريط معلوماتي سفلي لتأكيد تاريخ التسجيل واللقب بوضوح
  ctx.save();
  roundRectPath(ctx, 64, 580, W - 128, 46, 12);
  ctx.fillStyle = "rgba(27, 16, 53, 0.65)";
  ctx.fill();
  ctx.strokeStyle = "rgba(245, 197, 66, 0.28)";
  ctx.lineWidth = 1;
  ctx.stroke();

  ctx.direction = "rtl";
  ctx.textAlign = "center";
  ctx.fillStyle = PALETTE.textSecondary;
  ctx.font = `400 18px ${FONT_SUB}`;
  const footerMeta = `اللقب المسجّل: ${clipText(nickname || "غير محدد", 18)}   •   العشيرة: ${clipText(clanName || "بلا عشيرة", 18)}   •   تاريخ التسجيل: ${clipText(registeredDate || "اليوم", 18)}`;
  ctx.fillText(footerMeta, W / 2, 609);
  ctx.restore();

  return canvas.encode("png");
}

// ═══════════════════════════════════════════════════════════════
// 9) بطاقة شخصية الأنمي Gacha (Anime Character Gacha Card)
// ═══════════════════════════════════════════════════════════════
export async function renderGachaCard({
  name = "مياموتو موساشي",
  anime = "موساشي",
  rarity = "عادية",
  rarityColor = PALETTE.gold,
  stars = "★",
  element = "نور",
  level = 1,
  power = 100,
  hp = 100,
  atk = 25,
  def = 15,
  skill = "ضربة الساموراي",
  bio = "",
  ownerName = "ساموراي",
  isNew = false,
} = {}) {
  const canvasMod = await getCanvas();
  if (!canvasMod) return null;
  const W = 1080, H = 600;
  const canvas = canvasMod.createCanvas(W, H);
  const ctx = canvas.getContext("2d");

  drawSamuraiBackdrop(ctx, W, H, { accentHex: rarityColor, goldHex: rarityColor });

  // شعار دائري فني للشخصية على اليسار مع توهج الندرة
  const cx = 195, cy = 235, r = 110;
  ctx.save();
  const aura = ctx.createRadialGradient(cx, cy, r * 0.6, cx, cy, r + 35);
  aura.addColorStop(0, rarityColor);
  aura.addColorStop(1, "rgba(0,0,0,0)");
  ctx.globalAlpha = 0.35;
  ctx.fillStyle = aura;
  ctx.beginPath();
  ctx.arc(cx, cy, r + 35, 0, Math.PI * 2);
  ctx.fill();
  ctx.globalAlpha = 1;

  const badgeGrad = ctx.createLinearGradient(cx - r, cy - r, cx + r, cy + r);
  badgeGrad.addColorStop(0, "#1D1038");
  badgeGrad.addColorStop(1, "#0B0616");
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.fillStyle = badgeGrad;
  ctx.fill();
  ctx.strokeStyle = rarityColor;
  ctx.lineWidth = 5;
  ctx.stroke();

  ctx.direction = "rtl";
  ctx.textAlign = "center";
  ctx.fillStyle = rarityColor;
  ctx.font = `800 42px ${FONT_HEAD}`;
  ctx.fillText(clipText(stars, 6), cx, cy - 12);
  ctx.fillStyle = PALETTE.textPrimary;
  ctx.font = `700 24px ${FONT_BODY}`;
  ctx.fillText(`ندرة: ${rarity}`, cx, cy + 32);
  ctx.fillStyle = PALETTE.textMuted;
  ctx.font = `400 18px ${FONT_SUB}`;
  ctx.fillText(`العنصر: ${element}`, cx, cy + 62);
  ctx.restore();

  const rightX = W - 64;
  drawRtlBadge(
    ctx,
    rightX,
    56,
    isNew ? `شخصية جديدة! • ${rarity}` : `بطاقة أنمي • ${rarity}`,
    "rgba(245, 197, 66, 0.16)",
    rarityColor
  );

  ctx.direction = "rtl";
  ctx.textAlign = "right";
  ctx.fillStyle = PALETTE.textPrimary;
  ctx.font = `800 44px ${FONT_HEAD}`;
  ctx.fillText(clipText(name, 26), rightX, 152);

  ctx.fillStyle = rarityColor;
  ctx.font = `700 24px ${FONT_BODY}`;
  ctx.fillText(`${clipText(anime, 26)}  •  المستوى Lv.${level}`, rightX, 196);

  ctx.fillStyle = PALETTE.textSecondary;
  ctx.font = `400 21px ${FONT_SUB}`;
  ctx.fillText(`المهارة الخاصة: ${clipText(skill, 38)}`, rightX, 240);

  if (bio) {
    ctx.fillStyle = PALETTE.textMuted;
    ctx.font = `400 19px ${FONT_SUB}`;
    ctx.fillText(clipText(bio, 58), rightX, 278);
  }

  // 4 بطاقات إحصائيات القتال
  const gap = 20;
  const cardW = Math.floor((W - 128 - gap * 3) / 4);
  const tiles = [
    { label: "القوة القتالية", value: `${power}`, valueColor: rarityColor },
    { label: "الصحة HP", value: `${hp}`, valueColor: PALETTE.emerald },
    { label: "الهجوم ATK", value: `${atk}`, valueColor: PALETTE.amber },
    { label: "الدفاع DEF", value: `${def}`, valueColor: PALETTE.cyan },
  ];
  tiles.forEach((t, i) => {
    drawGlassPill(ctx, 64 + i * (cardW + gap), 355, cardW, 108, t);
  });

  ctx.direction = "rtl";
  ctx.textAlign = "right";
  ctx.fillStyle = PALETTE.purpleSoft;
  ctx.font = `700 20px ${FONT_BODY}`;
  ctx.fillText(`المالك: ${clipText(ownerName, 26)}`, rightX, 514);

  return canvas.encode("png");
}

// ═══════════════════════════════════════════════════════════════
// 3) بطاقة الإحصائيات (Bot / Group Stats Card)
// ═══════════════════════════════════════════════════════════════
export async function renderStatsCard({
  title = "إحصائيات النظام",
  subtitle = IDENTITY.botName,
  metrics = [],
} = {}) {
  const canvasMod = await getCanvas();
  if (!canvasMod) return null;
  const W = 1080, H = 560;
  const canvas = canvasMod.createCanvas(W, H);
  const ctx = canvas.getContext("2d");

  drawSamuraiBackdrop(ctx, W, H);
  const rightX = W - 64;

  drawRtlBadge(ctx, rightX, 62, "لوحة الإحصائيات المباشرة", "rgba(34, 211, 238, 0.14)", PALETTE.cyan);
  ctx.textAlign = "right";
  ctx.fillStyle = PALETTE.textPrimary;
  ctx.font = `800 44px ${FONT_HEAD}`;
  ctx.fillText(clipText(title, 30), rightX, 158);

  ctx.fillStyle = PALETTE.purpleSoft;
  ctx.font = `400 22px ${FONT_SUB}`;
  ctx.fillText(clipText(subtitle, 46), rightX, 198);

  const items = metrics.slice(0, 6);
  const cols = items.length <= 4 ? 2 : 3;
  const gap = 24;
  const cardW = Math.floor((W - 128 - gap * (cols - 1)) / cols);
  const cardH = 110;
  const startY = 236;

  items.forEach((m, i) => {
    const col = i % cols;
    const row = Math.floor(i / cols);
    const x = 64 + col * (cardW + gap);
    const y = startY + row * (cardH + 22);
    drawGlassPill(ctx, x, y, cardW, cardH, {
      label: m.label,
      value: m.value,
      valueColor: m.color || PALETTE.gold,
    });
  });

  return canvas.encode("png");
}

// ═══════════════════════════════════════════════════════════════
// 4) بطاقة التحذيرات والعقوبات (Warning / Penalty Card)
// ═══════════════════════════════════════════════════════════════
export async function renderWarningCard({
  name = "عضو",
  warnCount = 1,
  maxWarns = 3,
  reason = "مخالفة قوانين المجموعة",
  by = "الإدارة",
  avatar = null,
  kicked = false,
} = {}) {
  const canvasMod = await getCanvas();
  if (!canvasMod) return null;
  const W = 1080, H = 500;
  const canvas = canvasMod.createCanvas(W, H);
  const ctx = canvas.getContext("2d");

  drawSamuraiBackdrop(ctx, W, H, { mode: "danger", accentHex: PALETTE.crimson, goldHex: PALETTE.amber });
  await drawAvatar(ctx, canvasMod, avatar, 200, H / 2 - 12, 108, PALETTE.crimson);

  const rightX = W - 64;
  drawRtlBadge(
    ctx,
    rightX,
    64,
    kicked ? "قرار طرد تلقائي" : "إنذار إداري رسمي",
    "rgba(239, 68, 68, 0.22)",
    "#FCA5A5"
  );

  ctx.textAlign = "right";
  ctx.fillStyle = PALETTE.textPrimary;
  ctx.font = `800 44px ${FONT_HEAD}`;
  ctx.fillText(clipText(name, 24), rightX, 164);

  ctx.fillStyle = PALETTE.amber;
  ctx.font = `700 26px ${FONT_BODY}`;
  ctx.fillText(`الإنذارات المسجّلة: ${warnCount} من ${maxWarns}`, rightX, 214);

  const pct = Math.min(100, Math.round((warnCount / Math.max(1, maxWarns)) * 100));
  drawProgressBarCanvas(ctx, 370, 238, rightX - 370, 24, pct, PALETTE.crimson);

  ctx.fillStyle = PALETTE.textSecondary;
  ctx.font = `400 23px ${FONT_SUB}`;
  ctx.fillText(`السبب: ${clipText(reason, 42)}`, rightX, 310);
  ctx.fillStyle = PALETTE.textMuted;
  ctx.fillText(`بواسطة: ${clipText(by, 32)}`, rightX, 355);

  return canvas.encode("png");
}

// ═══════════════════════════════════════════════════════════════
// 5) بطاقة النقاط والترتيب (Leaderboard Card)
// ═══════════════════════════════════════════════════════════════
export async function renderLeaderboardCard({
  title = "لوحة شرف الساموراي",
  subtitle = "أعلى الأعضاء نقاطاً وتفاعلاً",
  entries = [],
} = {}) {
  const canvasMod = await getCanvas();
  if (!canvasMod) return null;
  const W = 1080, H = 640;
  const canvas = canvasMod.createCanvas(W, H);
  const ctx = canvas.getContext("2d");

  drawSamuraiBackdrop(ctx, W, H);
  const rightX = W - 64;
  drawRtlBadge(ctx, rightX, 54, "ترتيب النقاط والمستويات", "rgba(245, 197, 66, 0.16)", PALETTE.gold);

  ctx.textAlign = "right";
  ctx.fillStyle = PALETTE.textPrimary;
  ctx.font = `800 42px ${FONT_HEAD}`;
  ctx.fillText(clipText(title, 30), rightX, 142);

  ctx.fillStyle = PALETTE.purpleSoft;
  ctx.font = `400 21px ${FONT_SUB}`;
  ctx.fillText(clipText(subtitle, 45), rightX, 178);

  const medals = [PALETTE.gold, "#E2E8F0", "#D97706"];
  const top = entries.slice(0, 5);
  top.forEach((row, i) => {
    const y = 208 + i * 74;
    const accent = medals[i] || PALETTE.purpleGlow;
    roundRectPath(ctx, 64, y, W - 128, 60, 14);
    ctx.fillStyle = i === 0 ? "rgba(245, 197, 66, 0.13)" : "rgba(27, 16, 53, 0.78)";
    ctx.fill();
    ctx.strokeStyle = i < 3 ? accent : "rgba(168,85,247,0.3)";
    ctx.lineWidth = 1.4;
    ctx.stroke();

    // رقم الترتيب يميناً
    ctx.textAlign = "center";
    ctx.fillStyle = accent;
    ctx.font = `800 28px ${FONT_HEAD}`;
    ctx.fillText(`#${row.rank ?? i + 1}`, rightX - 38, y + 40);

    // الاسم
    ctx.textAlign = "right";
    ctx.fillStyle = PALETTE.textPrimary;
    ctx.font = `700 24px ${FONT_BODY}`;
    ctx.fillText(clipText(row.name, 28), rightX - 88, y + 39);

    // النقاط يساراً
    ctx.textAlign = "left";
    ctx.fillStyle = PALETTE.gold;
    ctx.font = `700 24px ${FONT_HEAD}`;
    ctx.fillText(clipText(String(row.score), 20), 94, y + 39);
  });

  return canvas.encode("png");
}

// ═══════════════════════════════════════════════════════════════
// 6) بانر القائمة الرئيسية (Menu Hero Banner Card)
// ═══════════════════════════════════════════════════════════════
export async function renderMenuBannerCard({
  botName = IDENTITY.botName,
  ownerName = "Musashi",
  totalCommands = 358,
  categoriesCount = 17,
  prefix = ".",
} = {}) {
  const canvasMod = await getCanvas();
  if (!canvasMod) return null;
  const W = 1120, H = 520;
  const canvas = canvasMod.createCanvas(W, H);
  const ctx = canvas.getContext("2d");

  drawSamuraiBackdrop(ctx, W, H);
  const rightX = W - 68;

  drawRtlBadge(ctx, rightX, 64, "دليل الأوامر التفاعلي", "rgba(245, 197, 66, 0.18)", PALETTE.gold);

  ctx.textAlign = "right";
  const titleGrad = ctx.createLinearGradient(400, 120, rightX, 180);
  titleGrad.addColorStop(0, PALETTE.goldLight);
  titleGrad.addColorStop(1, PALETTE.gold);
  ctx.fillStyle = titleGrad;
  ctx.font = `800 58px ${FONT_HEAD}`;
  ctx.fillText(clipText(botName, 24), rightX, 182);

  ctx.fillStyle = PALETTE.purpleSoft;
  ctx.font = `700 25px ${FONT_BODY}`;
  ctx.fillText(`أهلاً بك في ${clipText(botName, 22)}  •  بإشراف ${clipText(ownerName, 18)}`, rightX, 232);

  // 4 اختصارات تساعد العضو على اكتشاف الأوامر
  const gap = 22;
  const cardW = Math.floor((W - 136 - gap * 3) / 4);
  const stats = [
    { label: "أوامر عربية", value: `${totalCommands}`, valueColor: PALETTE.gold },
    { label: "أقسام مرتبة", value: `${categoriesCount}`, valueColor: PALETTE.purpleSoft },
    { label: "بحث سريع", value: `${prefix}بحث_امر`, valueColor: PALETTE.cyan },
    { label: "شرح الاستخدام", value: `${prefix}مساعدة`, valueColor: PALETTE.emerald },
  ];
  stats.forEach((s, i) => {
    drawGlassPill(ctx, 68 + i * (cardW + gap), 296, cardW, 112, s);
  });

  return canvas.encode("png");
}

// ═══════════════════════════════════════════════════════════════
// 7) بطاقة المشرفين (Admin Promote / Demote Card)
// ═══════════════════════════════════════════════════════════════
export async function renderAdminCard({
  name = "مشرف",
  groupName = "المجموعة",
  action = "promote",
  by = "الإدارة",
  avatar = null,
} = {}) {
  const canvasMod = await getCanvas();
  if (!canvasMod) return null;
  const W = 1080, H = 480;
  const canvas = canvasMod.createCanvas(W, H);
  const ctx = canvas.getContext("2d");

  const isPromote = action === "promote";
  drawSamuraiBackdrop(ctx, W, H, {
    goldHex: isPromote ? PALETTE.gold : PALETTE.purpleSoft,
  });
  await drawAvatar(ctx, canvasMod, avatar, 200, H / 2 - 12, 108, isPromote ? PALETTE.gold : PALETTE.purpleSoft);

  const rightX = W - 64;
  drawRtlBadge(
    ctx,
    rightX,
    68,
    isPromote ? "ترقية إلى رتبة مشرف" : "إعفاء من رتبة الإشراف",
    isPromote ? "rgba(245, 197, 66, 0.20)" : "rgba(196, 181, 253, 0.16)",
    isPromote ? PALETTE.gold : PALETTE.purpleSoft
  );

  ctx.textAlign = "right";
  ctx.fillStyle = PALETTE.textPrimary;
  ctx.font = `800 46px ${FONT_HEAD}`;
  ctx.fillText(clipText(name, 22), rightX, 174);

  ctx.fillStyle = PALETTE.purpleSoft;
  ctx.font = `700 26px ${FONT_BODY}`;
  ctx.fillText(`المجموعة: ${clipText(groupName, 30)}`, rightX, 230);

  ctx.fillStyle = PALETTE.textSecondary;
  ctx.font = `400 23px ${FONT_SUB}`;
  ctx.fillText(`بواسطة: ${clipText(by, 32)}`, rightX, 286);

  return canvas.encode("png");
}

// ═══════════════════════════════════════════════════════════════
// 8) البطاقة التعريفية للبوت (Bot Intro / Developer Card)
// ═══════════════════════════════════════════════════════════════
export async function renderBotIntroCard({
  botName = IDENTITY.officialBotName,
  version = "v5.0 Cyber-Samurai",
  ownerName = "Musashi",
  developerName = DEVELOPER.displayName,
  totalCommands = 358,
  modulesCount = 163,
} = {}) {
  const canvasMod = await getCanvas();
  if (!canvasMod) return null;
  const W = 1120, H = 560;
  const canvas = canvasMod.createCanvas(W, H);
  const ctx = canvas.getContext("2d");

  drawSamuraiBackdrop(ctx, W, H);
  const rightX = W - 68;

  drawRtlBadge(ctx, rightX, 60, `الإصدار الرسمي ${version}`, "rgba(168, 85, 247, 0.22)", PALETTE.purpleSoft);

  ctx.textAlign = "right";
  ctx.fillStyle = PALETTE.gold;
  ctx.font = `800 56px ${FONT_HEAD}`;
  ctx.fillText(clipText(botName, 24), rightX, 176);

  ctx.fillStyle = PALETTE.textPrimary;
  ctx.font = `700 26px ${FONT_BODY}`;
  ctx.fillText("بوت واتساب عربي متكامل — ذكاء اصطناعي · حماية · تحميل · أفلام · أدوات", rightX, 228);

  const gap = 22;
  const cardW = Math.floor((W - 136 - gap * 2) / 3);
  const tiles = [
    { label: "المالك", value: clipText(ownerName, 16), valueColor: PALETTE.gold },
    { label: "المطور", value: clipText(developerName, 16), valueColor: PALETTE.purpleSoft },
    { label: "الأوامر / الوحدات", value: `${totalCommands} / ${modulesCount}`, valueColor: PALETTE.cyan },
  ];
  tiles.forEach((t, i) => {
    drawGlassPill(ctx, 68 + i * (cardW + gap), 308, cardW, 118, t);
  });

  return canvas.encode("png");
}

export default {
  renderWelcomeCard,
  renderProfileCard,
  renderGachaCard,
  renderStatsCard,
  renderWarningCard,
  renderLeaderboardCard,
  renderMenuBannerCard,
  renderAdminCard,
  renderBotIntroCard,
};
