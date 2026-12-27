/**
 * 🔱 MUSASHI BOT · lib/pingCard.js
 * بطاقة بينق أصلية بهوية موساشي (تصميم وكود جديدان، مستوحاة من فكرة
 * بطاقات قياس السرعة العامة فقط): داكنة نيون، عربية RTL، قيم حقيقية.
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
let _mod = null;
let _fonts = false;

async function getCanvas() {
  if (_mod) return _mod;
  try {
    const mod = await import("@napi-rs/canvas");
    if (!_fonts && mod.GlobalFonts) {
      for (const [file, alias] of [
        ["Almarai-ExtraBold.ttf", "AlmaraiExtra"],
        ["Almarai-Bold.ttf", "AlmaraiBold"],
        ["Poppins-Bold.ttf", "PoppinsBold"],
      ]) {
        const full = path.join(ROOT, "fonts", file);
        if (fs.existsSync(full)) {
          try { mod.GlobalFonts.registerFromPath(full, alias); } catch {}
        }
      }
      _fonts = true;
    }
    _mod = mod;
    return mod;
  } catch {
    return null;
  }
}

export function formatUptimeHMS(seconds) {
  const total = Math.max(0, Math.floor(Number(seconds) || 0));
  const d = Math.floor(total / 86400);
  const h = Math.floor((total % 86400) / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  return d > 0 ? `${d}d ${h}h ${m}m ${s}s` : `${h}h ${m}m ${s}s`;
}

export function pingQuality(ms) {
  if (ms <= 350) return { label: "ممتاز", color: "#2ee66b" };
  if (ms <= 800) return { label: "متوسط", color: "#ffd166" };
  return { label: "بطيء", color: "#ff5c7a" };
}

function rr(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

/** يرسم بطاقة البينق ويرجع Buffer PNG، أو null إذا غابت مكتبة الرسم. */
export async function renderPingCard({ pingMs, uptimeSeconds }) {
  const mod = await getCanvas();
  if (!mod) return null;
  const W = 900, H = 1125;
  const canvas = mod.createCanvas(W, H);
  const ctx = canvas.getContext("2d");
  const ms = Math.max(0, Math.round(Number(pingMs) || 0));
  const q = pingQuality(ms);

  const bg = ctx.createLinearGradient(0, 0, W, H);
  bg.addColorStop(0, "#070b1e");
  bg.addColorStop(0.55, "#0b1230");
  bg.addColorStop(1, "#160b2e");
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, W, H);

  // إطار نيون
  const frame = ctx.createLinearGradient(0, 0, W, 0);
  frame.addColorStop(0, "#22d3ee");
  frame.addColorStop(0.5, "#a855f7");
  frame.addColorStop(1, "#ec4899");
  ctx.strokeStyle = frame;
  ctx.lineWidth = 6;
  rr(ctx, 28, 28, W - 56, H - 56, 44);
  ctx.stroke();

  ctx.textAlign = "center";
  ctx.fillStyle = "#67e8f9";
  ctx.font = '92px "PoppinsBold", sans-serif';
  ctx.fillText("MUSASHI", W / 2, 190);
  ctx.fillStyle = "#ffffff";
  ctx.fillText("PING", W / 2, 292);
  ctx.fillStyle = "#cbd5e1";
  ctx.font = '34px "AlmaraiBold", sans-serif';
  ctx.fillText("نظام فحص سرعة موساشي", W / 2, 352);

  // صندوقا الحالة والاستجابة
  const boxY = 410, boxH = 300, boxW = 368, gap = 36;
  const rightX = W / 2 + gap / 2, leftX = W / 2 - gap / 2 - boxW;
  for (const x of [leftX, rightX]) {
    ctx.fillStyle = "rgba(15,23,42,0.85)";
    rr(ctx, x, boxY, boxW, boxH, 32);
    ctx.fill();
    ctx.strokeStyle = "rgba(103,232,249,0.45)";
    ctx.lineWidth = 3;
    ctx.stroke();
  }
  ctx.font = '40px "AlmaraiBold", sans-serif';
  ctx.fillStyle = "#e2e8f0";
  ctx.fillText("الاستجابة", leftX + boxW / 2, boxY + 78);
  ctx.fillText("الحالة", rightX + boxW / 2, boxY + 78);

  ctx.fillStyle = q.color;
  ctx.font = '96px "PoppinsBold", sans-serif';
  ctx.fillText(String(ms), leftX + boxW / 2, boxY + 195);
  ctx.font = '54px "PoppinsBold", sans-serif';
  ctx.fillText("ms", leftX + boxW / 2, boxY + 262);

  ctx.beginPath();
  ctx.arc(rightX + boxW / 2 + 92, boxY + 64, 13, 0, Math.PI * 2);
  ctx.fillStyle = "#2ee66b";
  ctx.fill();
  ctx.fillStyle = "#c084fc";
  ctx.font = '88px "AlmaraiExtra", "AlmaraiBold", sans-serif';
  ctx.fillText("نشط", rightX + boxW / 2, boxY + 200);
  ctx.fillStyle = q.color;
  ctx.font = '40px "AlmaraiBold", sans-serif';
  ctx.fillText(q.label, rightX + boxW / 2, boxY + 262);

  // مدة التشغيل
  const upY = 760;
  ctx.fillStyle = "rgba(15,23,42,0.85)";
  rr(ctx, 76, upY, W - 152, 190, 32);
  ctx.fill();
  ctx.strokeStyle = "rgba(168,85,247,0.5)";
  ctx.lineWidth = 3;
  ctx.stroke();
  ctx.fillStyle = "#e2e8f0";
  ctx.font = '38px "AlmaraiBold", sans-serif';
  ctx.fillText("مدة التشغيل (Uptime)", W / 2, upY + 66);
  ctx.fillStyle = "#ffffff";
  ctx.font = '62px "PoppinsBold", sans-serif';
  ctx.fillText(formatUptimeHMS(uptimeSeconds), W / 2, upY + 148);

  ctx.fillStyle = "#94a3b8";
  ctx.font = '32px "AlmaraiBold", sans-serif';
  ctx.fillText("لإعادة الفحص اكتب: .بينق", W / 2, H - 78);

  return canvas.toBuffer("image/png");
}
