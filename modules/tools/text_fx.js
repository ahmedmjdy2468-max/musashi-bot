/**
 * 🔱 MUSASHI BOT · modules/tools/text_fx.js
 * أدوات النصوص والصور النصية:
 *   .بوكس <نص>            — تزيين النص داخل صندوق أنيق
 *   .ميمز1 <نص>           — كتابة نص أعلى الصورة (نمط ميمز)
 *   .ميمز2 <نص>           — كتابة نص أسفل الصورة (نمط ميمز)
 *   .كود_صوره <نص/كود>    — تحويل الكود أو النص إلى صورة بخط برمجي
 */
import { IDENTITY, normalizeArabic } from "../../core/theme.js";

const MAX_TEXT = 900;

async function getCanvas() {
  try {
    const mod = await import("@napi-rs/canvas");
    return mod.default || mod;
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

function wrapLines(ctx, text, maxWidth) {
  const words = String(text).split(/\s+/).filter(Boolean);
  const lines = [];
  let line = "";
  for (const w of words) {
    const candidate = line ? `${line} ${w}` : w;
    if (ctx.measureText(candidate).width > maxWidth && line) {
      lines.push(line);
      line = w;
    } else {
      line = candidate;
    }
  }
  if (line) lines.push(line);
  return lines;
}

const ERROR_BOX =
  "╭─┈─┈─❰ ❌ خطأ ❱─┈─┈─╮\n│ تعذّر تنفيذ الأمر. حاول مرة أخرى.\n╰─┈─┈─❰ ⚔️ ❱─┈─┈─╯";

const BOX_CHARS = {
  top: "╭───「 ✦ 」───╮",
  bottom: "╰───「 ✦ 」───╯",
  side: "┃",
};

const handler = async (m, { conn, command, args = [], text = "" }) => {
  const normCmd = normalizeArabic(command || "");

  // .بوكس <نص> — تزيين النص داخل صندوق
  if (normCmd === normalizeArabic("بوكس") || normCmd === "box") {
    const content = String(text || m.quoted?.text || "").trim();
    if (!content) {
      return m.reply("📦 *يرجى إرسال النص بعد الأمر:*\n• `.بوكس مرحبا بكم في بوت موساشي`");
    }
    const lines = content.split(/\n+/).slice(0, 15);
    const decorated = [BOX_CHARS.top, ...lines.map((l) => `${BOX_CHARS.side} ${l} ${BOX_CHARS.side}`), BOX_CHARS.bottom].join("\n");
    return await conn.sendMessage(
      m.chat,
      { text: `${decorated}\n> *${IDENTITY.signature}*` },
      { quoted: m }
    );
  }

  // .ميمز1 / .ميمز2 — نص أعلى/أسفل الصورة
  if (normCmd === normalizeArabic("ميمز1") || normCmd === normalizeArabic("ميمز2") || normCmd === "meme1" || normCmd === "meme2") {
    const isTop = normCmd.endsWith("1");
    const content = String(text || m.quoted?.text || "").trim();
    if (!content) {
      return m.reply(
        isTop
          ? "💬 *يرجى إرسال النص بعد الأمر مع الرد على صورة:*\n• `.ميمز1 لما يفتح الاخر الجروب`"
          : "💬 *يرجى إرسال النص بعد الأمر مع الرد على صورة:*\n• `.ميمز2 ويطلع صاحب الجروب`"
      );
    }
    const quoted = m.quoted;
    const mime = (quoted?.msg || quoted || {}).mimetype || "";
    if (!/image/.test(mime)) {
      return m.reply("🖼️ *يرجى الرد على صورة مع كتابة النص لصناعة الميمز.*");
    }
    const canvas = await getCanvas();
    const sharp = await getSharp();
    if (!canvas || !sharp) return m.reply(ERROR_BOX);
    try {
      await m.react?.("⏳");
      const imgBuf = await quoted.download();
      if (!imgBuf || !Buffer.isBuffer(imgBuf)) return m.reply("❌ تعذّر تنزيل الصورة المقتبسة.");
      const base = await sharp(imgBuf).resize({ width: 1080, withoutEnlargement: true }).png().toBuffer();
      const img = await canvas.loadImage(base);
      const canvasW = img.width;
      const canvasHh = img.height;
      const cnv = canvas.createCanvas(canvasW, canvasHh);
      const ctx = cnv.getContext("2d");
      ctx.drawImage(img, 0, 0, canvasW, canvasHh);

      const fontSize = Math.max(28, Math.round(canvasW / 18));
      ctx.font = `bold ${fontSize}px sans-serif`;
      ctx.textAlign = "center";
      ctx.lineWidth = Math.max(3, Math.round(fontSize / 10));
      ctx.strokeStyle = "#000000";
      ctx.fillStyle = "#ffffff";
      ctx.lineJoin = "round";

      const clamped = content.slice(0, MAX_TEXT);
      const lines = wrapLines(ctx, clamped, canvasW * 0.92);
      const lineH = Math.round(fontSize * 1.2);
      lines.forEach((lineText, i) => {
        const y = isTop
          ? fontSize + i * lineH + 12
          : canvasHh - (lines.length - i - 1) * lineH - 16;
        ctx.strokeText(lineText, canvasW / 2, y);
        ctx.fillText(lineText, canvasW / 2, y);
      });

      const out = await sharp(Buffer.from(cnv.toBuffer("image/png"))).jpeg({ quality: 92 }).toBuffer();
      await m.react?.("✅");
      return await conn.sendMessage(
        m.chat,
        {
          image: out,
          caption: `😂 *تم صناعة الميمز بنجاح!*\n> *${IDENTITY.signature}*`,
        },
        { quoted: m }
      );
    } catch (err) {
      console.error("[MUSASHI][plugins/tools/text_fx.js] ميمز exception", err?.stack || err);
      return m.reply(ERROR_BOX);
    }
  }

  // .كود_صوره <نص/كود> — تحويل الكود إلى صورة
  if (normCmd === normalizeArabic("كود_صوره") || normCmd === normalizeArabic("كود_صورة")) {
    const content = String(text || m.quoted?.text || "").trim();
    if (!content) {
      return m.reply("💻 *يرجى إرسال الكود أو النص بعد الأمر:*\n• `.كود_صوره console.log(\"مرحبا\")`\n• أو ردّ على رسالة نصية بـ `.كود_صوره`");
    }
    const canvas = await getCanvas();
    const sharp = await getSharp();
    if (!canvas || !sharp) return m.reply(ERROR_BOX);
    try {
      await m.react?.("⏳");
      const W = 900;
      const clamped = content.slice(0, 3000);
      const fontSize = 22;
      const probe = canvas.createCanvas(W, 400);
      const pctx = probe.getContext("2d");
      pctx.font = `${fontSize}px monospace`;
      const rawLines = clamped.split(/\n/).slice(0, 60);
      const wrapped = [];
      for (const rl of rawLines) {
        const segs = wrapLines(pctx, rl || " ", W - 80);
        wrapped.push(...segs);
      }
      const H = 90 + wrapped.length * (fontSize + 8);
      const cnv = canvas.createCanvas(W, H);
      const ctx = cnv.getContext("2d");
      ctx.fillStyle = "#1e1e2e";
      ctx.fillRect(0, 0, W, H);
      ctx.fillStyle = "#f5f5f5";
      ctx.fillRect(0, 0, W, 46);
      ctx.fillStyle = "#ff5f56";
      ctx.beginPath();
      ctx.arc(28, 23, 7, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = "#ffbd2e";
      ctx.beginPath();
      ctx.arc(52, 23, 7, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = "#27c93f";
      ctx.beginPath();
      ctx.arc(76, 23, 7, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = "#9ca0b0";
      ctx.font = "bold 16px sans-serif";
      ctx.textAlign = "center";
      ctx.fillText("MUSASHI BOT", W / 2, 29);
      ctx.font = `${fontSize}px monospace`;
      ctx.textAlign = "left";
      ctx.fillStyle = "#e6e6e6";
      wrapped.forEach((lineText, i) => {
        ctx.fillText(lineText, 40, 78 + i * (fontSize + 8));
      });
      const out = await sharp(Buffer.from(cnv.toBuffer("image/png"))).png().toBuffer();
      await m.react?.("✅");
      return await conn.sendMessage(
        m.chat,
        {
          image: out,
          caption: `💻 *تم تحويل الكود إلى صورة بنجاح!*\n> *${IDENTITY.signature}*`,
        },
        { quoted: m }
      );
    } catch (err) {
      console.error("[MUSASHI][plugins/tools/text_fx.js] كود_صوره exception", err?.stack || err);
      return m.reply(ERROR_BOX);
    }
  }

  return m.reply("❓ أمر غير معروف.");
};

handler.command = ["بوكس", "ميمز1", "ميمز2", "كود_صوره"];
handler.category = "tools";
handler.usage = ["بوكس <نص>", "ميمز1 <نص>", "ميمز2 <نص>", "كود_صوره <نص/كود>"];
handler.desc = "أدوات نصية: تزيين النص بصندوق، صناعة ميمز (نص أعلى/أسفل الصورة)، وتحويل الكود إلى صورة";

export default handler;
