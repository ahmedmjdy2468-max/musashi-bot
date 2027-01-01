/**
 * 🔱 MUSASHI BOT · modules/documents/pdf.js
 * تحويل صورة مقتبسة أو نص إلى ملف PDF احترافي (pdf-lib) — مستوحى من Al-Jin.
 *
 * الاستخدام:
 *   .pdf <نص>               ← تحويل النص إلى ملف PDF
 *   .pdf (بالرد على صورة)   ← تحويل الصورة إلى ملف PDF
 */
import { PDFDocument, StandardFonts, rgb } from "pdf-lib";
import { IDENTITY } from "../../core/theme.js";
import { publicArabicFailure } from "../../core/publicCopy.js";

async function imageBufferToPdf(buf, mime = "image/jpeg") {
  const pdfDoc = await PDFDocument.create();
  const img = /png/i.test(mime) ? await pdfDoc.embedPng(buf) : await pdfDoc.embedJpg(buf);
  const { width, height } = img.scale(1);
  const page = pdfDoc.addPage([width, height]);
  page.drawImage(img, { x: 0, y: 0, width, height });
  return Buffer.from(await pdfDoc.save());
}

async function textToPdf(content) {
  const pdfDoc = await PDFDocument.create();
  const font = await pdfDoc.embedFont(StandardFonts.Helvetica);
  const fontSize = 12;
  const lineHeight = 18;
  const margin = 50;
  const pageWidth = 595;
  const pageHeight = 842;
  const maxChars = 78;

  // Wrap lines safely (ASCII/Latin for StandardFonts; non-ASCII fallback)
  const rawLines = String(content || "").split(/\r?\n/);
  const lines = [];
  for (const line of rawLines) {
    const safeLine = line.replace(/[^\x20-\x7E]/g, "?");
    if (safeLine.length <= maxChars) {
      lines.push(safeLine);
    } else {
      for (let i = 0; i < safeLine.length; i += maxChars) {
        lines.push(safeLine.slice(i, i + maxChars));
      }
    }
  }

  let page = pdfDoc.addPage([pageWidth, pageHeight]);
  let y = pageHeight - margin;
  for (const l of lines) {
    if (y < margin) {
      page = pdfDoc.addPage([pageWidth, pageHeight]);
      y = pageHeight - margin;
    }
    page.drawText(l, { x: margin, y, size: fontSize, font, color: rgb(0.1, 0.1, 0.1) });
    y -= lineHeight;
  }
  return Buffer.from(await pdfDoc.save());
}

const handler = async (m, { text = "", conn }) => {
  const target = m.quoted || m;
  const mime = target?.mimetype || target?.msg?.mimetype || "";

  try {
    if (/image\/(jpe?g|png)/i.test(mime) && typeof target.download === "function") {
      const buf = await target.download();
      const pdfBuf = await imageBufferToPdf(buf, mime);
      const name = String(text || "musashi-image").replace(/[^\w\u0600-\u06FF-]/g, "_").slice(0, 40);
      return conn.sendMessage(
        m.chat,
        {
          document: pdfBuf,
          fileName: `${name}.pdf`,
          mimetype: "application/pdf",
          caption: `📄 تم تحويل الصورة إلى PDF\n> *${IDENTITY.signature}*`,
        },
        { quoted: m }
      );
    }

    const content = String(text || m.quoted?.text || "").trim();
    if (!content) {
      return m.reply("📄 الاستخدام:\n• ردّ على صورة بالأمر `.بي_دي_اف` لتحويلها لملف مستند\n• أو اكتب `.بي_دي_اف <النص>`");
    }

    const pdfBuf = await textToPdf(content);
    return conn.sendMessage(
      m.chat,
      {
        document: pdfBuf,
        fileName: `musashi-doc-${Date.now()}.pdf`,
        mimetype: "application/pdf",
        caption: `📄 تم إنشاء ملف المستند\n> *${IDENTITY.signature}*`,
      },
      { quoted: m }
    );
  } catch (err) {
    return m.reply(`❌ تعذّر إنشاء ملف المستند: ${publicArabicFailure(err, "حاول لاحقاً")}`);
  }
};

handler.command = ["بي_دي_اف", "ملف_بي_دي_اف", "لبي_دي_اف", "تحويل_مستند"];
handler.category = "documents";
handler.usage = ["بي_دي_اف <نص أو رد على صورة>"];
handler.desc = "تحويل الصور أو النصوص إلى ملف مستند";

export default handler;
