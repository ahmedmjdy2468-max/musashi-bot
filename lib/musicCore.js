/**
 * منطق موسيقى نقي بلا تبعيات — يشاركه خادم التنصيب (web/server/app.js)
 * وخادم الألعاب (lib/gamesWeb.js) حتى لا تتباعد قواعد MIME/Range/الترتيب.
 */
import fs from "node:fs";

/** MIME المعلن (بكل صيغه البديلة التي ترسلها المتصفحات) ← عائلة الصوت. */
const DECLARED_FAMILY = {
  "audio/mpeg": "mp3", "audio/mp3": "mp3", "audio/x-mpeg": "mp3", "audio/mpeg3": "mp3",
  "audio/ogg": "ogg", "audio/opus": "ogg", "audio/x-ogg": "ogg",
  "audio/wav": "wav", "audio/x-wav": "wav", "audio/wave": "wav", "audio/vnd.wave": "wav",
  "audio/mp4": "m4a", "audio/m4a": "m4a", "audio/x-m4a": "m4a",
  "audio/aac": "aac", "audio/x-aac": "aac", "audio/aacp": "aac",
};

/** العائلة ← MIME القياسي الوحيد الذي يُحفظ ويُبث + امتداد الملف. */
export const AUDIO_FAMILY = {
  mp3: { mime: "audio/mpeg", ext: ".mp3" },
  ogg: { mime: "audio/ogg", ext: ".ogg" },
  wav: { mime: "audio/wav", ext: ".wav" },
  m4a: { mime: "audio/mp4", ext: ".m4a" },
  aac: { mime: "audio/aac", ext: ".m4a" },
};

const EXT_FAMILY = { ".mp3": "mp3", ".ogg": "ogg", ".wav": "wav", ".m4a": "m4a" };

/** توحيد MIME محفوظ قديم (audio/mp3, audio/x-m4a…) إلى القياسي. */
export function canonicalAudioMime(mime, file = "") {
  const declared = String(mime || "").toLowerCase().split(";")[0].trim();
  const family = DECLARED_FAMILY[declared]
    || EXT_FAMILY[String(file).toLowerCase().match(/\.[a-z0-9]+$/)?.[0] || ""];
  return family ? AUDIO_FAMILY[family].mime : "application/octet-stream";
}

/** بصمة المحتوى الفعلية — لا نثق بـ MIME المعلن وحده. */
export function sniffAudioFamily(data) {
  if (!data || data.length < 12) return null;
  const head = (from, to) => data.subarray(from, to).toString("ascii");
  if (head(0, 4) === "OggS") return "ogg";
  if (head(0, 4) === "RIFF" && head(8, 12) === "WAVE") return "wav";
  if (head(4, 8) === "ftyp") {
    // علامة فيديو صريحة ليست مقطعًا صوتيًا حتى لو أُعلنت audio/*
    if (/^(avc1|mp4v|iso[0-9]|dash)/.test(head(8, 12))) return null;
    return "m4a";
  }
  if (data[0] === 0xff && (data[1] & 0xf6) === 0xf0) return "aac"; // ADTS قبل MP3: بتّات الطبقة صفر
  if (head(0, 3) === "ID3" || (data[0] === 0xff && (data[1] & 0xe0) === 0xe0)) return "mp3";
  return null;
}

/**
 * التحقق من رفع: MIME معلن معروف + بصمة مطابقة لعائلته.
 * m4a/aac عائلة واحدة عمليًا (ملفات .aac بحاوية MP4 والعكس شائع) —
 * تُقبل وتُوحَّد حسب البصمة. غير ذلك (ogg معلن ومحتوى mp3) يُرفض.
 * @returns {{mime:string, ext:string, family:string}|null}
 */
export function validateAudioUpload(declaredMime, data) {
  const declared = String(declaredMime || "").toLowerCase().split(";")[0].trim();
  const want = DECLARED_FAMILY[declared];
  if (!want) return null;
  const got = sniffAudioFamily(data);
  if (!got) return null;
  const mpeg4 = (f) => f === "m4a" || f === "aac";
  if (got !== want && !(mpeg4(got) && mpeg4(want))) return null;
  return { family: got, ...AUDIO_FAMILY[got] };
}

/**
 * تحليل Range واحد (ما ترسله المتصفحات للصوت).
 * @returns {null|{start:number,end:number}|"unsatisfiable"}
 *   null = تجاهل الترويسة وابثّ الكل (200) — صيغة غير مفهومة/متعددة.
 */
export function parseAudioRange(header, size) {
  const value = String(header || "").trim();
  if (!value) return null;
  const match = value.match(/^bytes=(\d*)-(\d*)$/);
  if (!match || (!match[1] && !match[2])) return null;
  if (!Number.isSafeInteger(size) || size <= 0) return "unsatisfiable";
  let start; let end = size - 1;
  if (!match[1]) {
    const suffix = Number(match[2]);
    if (!suffix) return "unsatisfiable";
    start = Math.max(0, size - suffix);
  } else {
    start = Number(match[1]);
    if (match[2]) end = Math.min(size - 1, Number(match[2]));
  }
  if (start >= size || end < start) return "unsatisfiable";
  return { start, end };
}

/**
 * ترتيب فريد 0..n-1 لكل المقاطع (الأساسي + المرفوعة) مع الحفاظ على
 * الترتيب الحالي عند التعارض — ترتيب مكرر كان يجعل «التالي» يقفز عشوائيًا
 * حسب ثبات الفرز. يُعيد خريطة id→order ولا يغيّر المدخلات.
 */
export function uniqueTrackOrders(items) {
  const sorted = items
    .map((item, i) => ({ id: item.id, order: Number.isInteger(item.order) ? item.order : i, i }))
    .sort((a, b) => a.order - b.order || a.i - b.i);
  const orders = new Map();
  sorted.forEach((item, order) => orders.set(item.id, order));
  return orders;
}

/** ترتيب مقطع جديد: بعد الأخير دائمًا، لا طول القائمة (يتعارض بعد حذف/إعادة ترتيب). */
export function nextTrackOrder(items) {
  const orders = uniqueTrackOrders(items);
  return orders.size; // بعد التطبيع الفريد: 0..n-1، فالتالي n
}

/**
 * بث ملف صوتي بـ Range/HEAD/ETag دون تجميد: قراءة متدفقة (لا readFileSync
 * لكامل الملف)، وتدمير التيار فور إغلاق العميل الاتصال حتى لا تتسرب
 * مقابض ولا يبقى البروكسي معلّقًا. يعمل مع res خام (node:http) وExpress.
 * @returns {boolean} false إن لم يوجد الملف (المستدعي يرد بخطئه العربي).
 */
export function streamAudioFile(req, res, file, { mime, cacheControl = "public, max-age=86400" } = {}) {
  let stat;
  try { stat = fs.statSync(file); } catch { return false; }
  if (!stat.isFile()) return false;
  const size = stat.size;
  const etag = `"${size.toString(16)}-${Math.floor(stat.mtimeMs).toString(16)}"`;
  const headers = {
    "Content-Type": canonicalAudioMime(mime, file),
    "Accept-Ranges": "bytes",
    "Cache-Control": cacheControl,
    ETag: etag,
    "X-Content-Type-Options": "nosniff",
  };
  if (req.headers?.["if-none-match"] === etag && !req.headers?.range) {
    res.writeHead(304, headers);
    res.end();
    return true;
  }
  const range = parseAudioRange(req.headers?.range, size);
  if (range === "unsatisfiable") {
    res.writeHead(416, { ...headers, "Content-Range": `bytes */${size}`, "Content-Length": 0 });
    res.end();
    return true;
  }
  const start = range ? range.start : 0;
  const end = range ? range.end : size - 1;
  headers["Content-Length"] = Math.max(0, end - start + 1);
  if (range) headers["Content-Range"] = `bytes ${start}-${end}/${size}`;
  res.writeHead(range ? 206 : 200, headers);
  if (req.method === "HEAD" || size === 0) { res.end(); return true; }
  const stream = fs.createReadStream(file, { start, end });
  const abort = () => stream.destroy();
  res.once("close", abort);
  stream.once("error", () => { res.removeListener("close", abort); res.destroy(); });
  stream.once("end", () => res.removeListener("close", abort));
  stream.pipe(res);
  return true;
}
