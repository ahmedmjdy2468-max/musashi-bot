/**
 * 🔱 MUSASHI BOT · core/mangapdf.js
 * كاتب PDF خالص بدون تبعيات خارجية: يجمع صفحات المانجا (JPEG أو PNG) في ملف PDF واحد.
 * - JPEG: يُضمَّن كما هو عبر DCTDecode (بدون إعادة ضغط — جودة أصلية 100%).
 * - PNG: يُفكّ فلاتر الصف عبر node:zlib المدمج ويُضمَّن عبر FlateDecode (خسارة صفرية).
 */

import { inflateSync, deflateSync } from "node:zlib";

export function jpegSize(buf) {
  try {
    let i = 2;
    while (i + 9 < buf.length) {
      if (buf[i] !== 0xff) { i++; continue; }
      const marker = buf[i + 1];
      if (marker >= 0xc0 && marker <= 0xcf && marker !== 0xc4 && marker !== 0xc8 && marker !== 0xcc) {
        return { height: buf.readUInt16BE(i + 5), width: buf.readUInt16BE(i + 7) };
      }
      const len = buf.readUInt16BE(i + 2);
      i += 2 + len;
    }
  } catch {}
  return { width: 800, height: 1200 };
}

export function detectImageFormat(buf) {
  if (!Buffer.isBuffer(buf) || buf.length < 12) return null;
  if (buf[0] === 0xff && buf[1] === 0xd8) return "jpeg";
  if (buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47) return "png";
  if (buf.subarray(0, 4).toString("ascii") === "RIFF" && buf.subarray(8, 12).toString("ascii") === "WEBP") return "webp";
  return null;
}

const PNG_SIG = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];

function paeth(a, b, c) {
  const p = a + b - c;
  const pa = Math.abs(p - a);
  const pb = Math.abs(p - b);
  const pc = Math.abs(p - c);
  if (pa <= pb && pa <= pc) return a;
  if (pb <= pc) return b;
  return c;
}

/**
 * يفكّ PNG إلى عيّنات خام 8 بت (بدون قناة ألفا) جاهزة لتضمين FlateDecode.
 * يدعم colorType 0/2/3/4/6 وbitDepth 1/2/4/8/16 ويرفض PNG المتشابك.
 */
export function decodePngSamples(buf) {
  for (let i = 0; i < 8; i++) {
    if (buf[i] !== PNG_SIG[i]) throw new Error("UNSUPPORTED_PAGE_FORMAT");
  }
  let off = 8;
  let width = 0, height = 0, bitDepth = 0, colorType = 0, interlace = 0;
  const idat = [];
  let palette = null;
  while (off + 8 <= buf.length) {
    const len = buf.readUInt32BE(off);
    const type = buf.toString("ascii", off + 4, off + 8);
    const data = buf.subarray(off + 8, off + 8 + len);
    if (type === "IHDR") {
      width = data.readUInt32BE(0);
      height = data.readUInt32BE(4);
      bitDepth = data[8];
      colorType = data[9];
      interlace = data[12];
      if (data[10] !== 0 || data[11] !== 0) throw new Error("UNSUPPORTED_PAGE_FORMAT");
    } else if (type === "PLTE") {
      palette = Buffer.from(data);
    } else if (type === "IDAT") {
      idat.push(data);
    } else if (type === "IEND") {
      break;
    }
    off += 12 + len;
  }
  if (!width || !height || interlace !== 0) throw new Error("UNSUPPORTED_PAGE_FORMAT");
  const channelsByType = { 0: 1, 2: 3, 3: 1, 4: 2, 6: 4 };
  const channels = channelsByType[colorType];
  if (!channels) throw new Error("UNSUPPORTED_PAGE_FORMAT");
  if (![1, 2, 4, 8, 16].includes(bitDepth)) throw new Error("UNSUPPORTED_PAGE_FORMAT");
  if (colorType === 3 && !palette) throw new Error("UNSUPPORTED_PAGE_FORMAT");

  const raw = inflateSync(Buffer.concat(idat));
  const bitsPerPixel = channels * bitDepth;
  const bytesPerRow = Math.ceil((width * bitsPerPixel) / 8);
  const filterBpp = Math.max(1, Math.ceil(bitsPerPixel / 8));
  const unfiltered = Buffer.alloc(bytesPerRow * height);
  let pos = 0;
  for (let y = 0; y < height; y++) {
    if (pos >= raw.length) throw new Error("UNSUPPORTED_PAGE_FORMAT");
    const filter = raw[pos++];
    const rowStart = y * bytesPerRow;
    for (let x = 0; x < bytesPerRow; x++) {
      const v = raw[pos + x];
      const a = x >= filterBpp ? unfiltered[rowStart + x - filterBpp] : 0;
      const b = y > 0 ? unfiltered[rowStart - bytesPerRow + x] : 0;
      const c = y > 0 && x >= filterBpp ? unfiltered[rowStart - bytesPerRow + x - filterBpp] : 0;
      let out = v;
      if (filter === 1) out = v + a;
      else if (filter === 2) out = v + b;
      else if (filter === 3) out = v + ((a + b) >> 1);
      else if (filter === 4) out = v + paeth(a, b, c);
      unfiltered[rowStart + x] = out & 0xff;
    }
    pos += bytesPerRow;
  }

  const bitScale = bitDepth === 1 ? 255 : bitDepth === 2 ? 85 : bitDepth === 4 ? 17 : 1;
  const outChannels = colorType === 0 || colorType === 4 ? 1 : 3;
  const outBuf = Buffer.alloc(width * height * outChannels);
  let w = 0;
  for (let y = 0; y < height; y++) {
    const rowStart = y * bytesPerRow;
    for (let x = 0; x < width; x++) {
      if (colorType === 3) {
        let idx;
        if (bitDepth === 8) idx = unfiltered[rowStart + x];
        else {
          const perByte = 8 / bitDepth;
          const byte = unfiltered[rowStart + Math.floor(x / perByte)];
          const shift = 8 - bitDepth * (Math.floor(x % perByte) + 1);
          idx = (byte >> shift) & (bitScale === 255 ? 1 : bitScale === 85 ? 3 : 15);
        }
        outBuf[w++] = palette[idx * 3] || 0;
        outBuf[w++] = palette[idx * 3 + 1] || 0;
        outBuf[w++] = palette[idx * 3 + 2] || 0;
      } else if (colorType === 0) {
        let v;
        if (bitDepth === 8) v = unfiltered[rowStart + x];
        else if (bitDepth === 16) v = unfiltered[rowStart + x * 2];
        else {
          const perByte = 8 / bitDepth;
          const byte = unfiltered[rowStart + Math.floor(x / perByte)];
          const shift = 8 - bitDepth * (Math.floor(x % perByte) + 1);
          v = ((byte >> shift) & (bitScale === 255 ? 1 : bitScale === 85 ? 3 : 15)) * bitScale;
        }
        outBuf[w++] = v;
      } else if (colorType === 2) {
        const step = bitDepth === 16 ? 2 : 1;
        const base = rowStart + x * 3 * step;
        outBuf[w++] = unfiltered[base];
        outBuf[w++] = unfiltered[base + step];
        outBuf[w++] = unfiltered[base + step * 2];
      } else if (colorType === 4) {
        const step = bitDepth === 16 ? 2 : 1;
        outBuf[w++] = unfiltered[rowStart + x * 2 * step];
      } else {
        const step = bitDepth === 16 ? 2 : 1;
        const base = rowStart + x * 4 * step;
        outBuf[w++] = unfiltered[base];
        outBuf[w++] = unfiltered[base + step];
        outBuf[w++] = unfiltered[base + step * 2];
      }
    }
  }
  const colorSpace = outChannels === 1 ? "/DeviceGray" : "/DeviceRGB";
  return { width, height, colorSpace, samples: outBuf };
}

/**
 * يبني PDF من مصفوفة Buffers لصور صفحات (JPEG أو PNG).
 * @returns {{buffer: Buffer, pageCount: number}}
 */
export function buildPdf(images) {
  const imgs = (images || []).filter((b) => Buffer.isBuffer(b) && b.length > 4);
  if (!imgs.length) throw new Error("PDF_NO_IMAGES");

  const objects = [];
  const addObject = (body) => {
    objects.push(body);
    return objects.length;
  };

  const pageCount = imgs.length;
  const pageObjIds = [];
  const catalogId = addObject(null); // 1 = catalog (placeholder)
  const pagesId = addObject(null); // 2 = pages (placeholder)

  for (const img of imgs) {
    const format = detectImageFormat(img);
    if (!format || format === "webp") throw new Error("UNSUPPORTED_PAGE_FORMAT");

    let width, height, imageDict, streamData;
    if (format === "jpeg") {
      ({ width, height } = jpegSize(img));
      imageDict = `<< /Type /XObject /Subtype /Image /Width ${width} /Height ${height} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${img.length} >>\nstream\n`;
      streamData = Buffer.concat([Buffer.from(imageDict), img, Buffer.from("\nendstream")]);
    } else {
      const decoded = decodePngSamples(img);
      width = decoded.width;
      height = decoded.height;
      const compressed = deflateSync(decoded.samples, { level: 6 });
      imageDict = `<< /Type /XObject /Subtype /Image /Width ${width} /Height ${height} ${decoded.colorSpace} /BitsPerComponent 8 /Filter /FlateDecode /Length ${compressed.length} >>\nstream\n`;
      streamData = Buffer.concat([Buffer.from(imageDict), compressed, Buffer.from("\nendstream")]);
    }

    const content = `q\n${width} 0 0 ${height} 0 0 cm\n/Im0 Do\nQ`;
    const contentObj = addObject(null);
    const imageObj = addObject(null);
    const pageObj = addObject(null);
    pageObjIds.push(pageObj);

    objects[contentObj - 1] = Buffer.from(
      `<< /Length ${content.length} >>\nstream\n${content}\nendstream`
    );
    objects[imageObj - 1] = streamData;
    objects[pageObj - 1] = Buffer.from(
      `<< /Type /Page /Parent ${pagesId} 0 R /MediaBox [0 0 ${width} ${height}] ` +
      `/Resources << /XObject << /Im0 ${imageObj} 0 R >> /ProcSet [/PDF /ImageC] >> /Contents ${contentObj} 0 R >>`
    );
  }

  objects[catalogId - 1] = Buffer.from(`<< /Type /Catalog /Pages ${pagesId} 0 R >>`);
  objects[pagesId - 1] = Buffer.from(
    `<< /Type /Pages /Kids [${pageObjIds.map((id) => `${id} 0 R`).join(" ")}] /Count ${pageCount} >>`
  );

  const chunks = [Buffer.from("%PDF-1.4\n%\xE2\xE3\xCF\xD3\n")];
  const offsets = [];
  let offset = chunks[0].length;
  objects.forEach((body, idx) => {
    const header = Buffer.from(`${idx + 1} 0 obj\n`);
    const tail = Buffer.from("\nendobj\n");
    offsets[idx] = offset;
    chunks.push(header, body, tail);
    offset += header.length + body.length + tail.length;
  });

  const xrefStart = offset;
  let xref = `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
  for (const off of offsets) xref += `${String(off).padStart(10, "0")} 00000 n \n`;
  chunks.push(
    Buffer.from(xref),
    Buffer.from(`trailer\n<< /Size ${objects.length + 1} /Root ${catalogId} 0 R >>\nstartxref\n${xrefStart}\n%%EOF\n`)
  );

  return { buffer: Buffer.concat(chunks), pageCount };
}

export function buildPdfFromJpegs(images) {
  return buildPdf(images);
}
