'use strict';
/*
 * كتالوج صاحب الموقع المرخّص (المرحلة 3).
 *
 * هذا هو المصدر المرخّص المنفّذ فعليًا: أعمال وفصول وصفحات يملك
 * صاحب الموقع حق نشرها ويدخلها المشرف عبر API الإدارة. الكتالوج
 * يبدأ فارغًا ولا يُزرع فيه أي محتوى تجريبي أو وهمي.
 *
 * الصور: رفع ملف (data URL بصيغة base64 عبر JSON) يُتحقق من نوعه
 * ببصمة الملف (magic bytes) لا بامتداده، ومن حجمه، ثم يُحفظ على قرص
 * الباكند في مجلد uploads/ باسم عشوائي ويُقدَّم من /uploads/<name>.
 * أو رابط http/https يملك المالك حق استخدامه — يُخزَّن كما هو ولا
 * يجلبه السيرفر (لا SSRF ولا نسخ محتوى من مصادر خارجية).
 */
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');

const WORK_STATUSES = ['ongoing', 'completed', 'hiatus', 'cancelled'];
const WORK_ID_RE = /^[a-z0-9][a-z0-9-]{1,63}$/;
const UPLOAD_NAME_RE = /^[a-z0-9-]+\.(png|jpg|webp|gif|avif)$/;

const maxCoverBytes = () =>
  Math.max(1, Number(process.env.MAX_COVER_IMAGE_MB) || 5) * 1024 * 1024;
const maxPageBytes = () =>
  Math.max(1, Number(process.env.MAX_PAGE_IMAGE_MB) || 10) * 1024 * 1024;

/* عدد صحيح صارم (نفس قاعدة app.js): رقم صحيح أو نص أرقام فقط —
 * true/[2024]/'0x7e8'/2024.5 لا تتحول بصمت عبر Number()/floor */
function strictInt(value, min, max) {
  let n = null;
  if (typeof value === 'number' && Number.isInteger(value)) n = value;
  else if (typeof value === 'string' && /^-?\d{1,15}$/.test(value.trim())) {
    n = Number(value.trim());
  }
  if (n == null || !Number.isSafeInteger(n) || n < min || n > max) return null;
  return n;
}

function slugify(title) {
  const base = String(title || '').toLowerCase()
    .normalize('NFKD').replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 48);
  return base.length >= 2 ? base : '';
}
function generatedWorkId() {
  return 'w-' + crypto.randomBytes(6).toString('hex');
}

function parseGenres(value) {
  let list = value;
  if (typeof value === 'string') list = value.split(/[,،]/);
  if (!Array.isArray(list)) return null;
  const clean = [...new Set(list.map((g) => String(g).trim())
    .filter((g) => g && g.length <= 40))];
  return clean.length <= 12 ? clean : null;
}

function isValidImageUrl(url) {
  const u = String(url || '').trim();
  if (!u || u.length > 2048 || /\s/.test(u)) return false;
  if (UPLOAD_NAME_RE.test(u.replace(/^\/uploads\//, '')) &&
      u.startsWith('/uploads/')) return true;
  try {
    const parsed = new URL(u);
    return parsed.protocol === 'http:' || parsed.protocol === 'https:';
  } catch (e) { return false; }
}

/* التحقق من مدخلات عمل. يعيد {value} أو {error, detail}. */
function validateWorkInput(body, partial) {
  body = body || {};
  const out = {};
  const fail = (detail) => ({ error: 'invalid_work', detail });
  if (!partial || body.title != null) {
    const title = String(body.title || '').trim();
    if (!title || title.length > 200) return fail('عنوان العمل مطلوب (حتى 200 حرف).');
    out.title = title;
  }
  if (body.id != null && !partial) {
    const id = String(body.id).trim().toLowerCase();
    if (!WORK_ID_RE.test(id)) {
      return fail('معرّف العمل: أحرف إنجليزية صغيرة وأرقام وشرطات (2 إلى 64).');
    }
    out.id = id;
  }
  if (body.author != null) out.author = String(body.author).trim().slice(0, 120);
  if (body.description != null) {
    const desc = String(body.description).trim();
    if (desc.length > 5000) return fail('الوصف حتى 5000 حرف.');
    out.description = desc;
  }
  if (body.genres != null) {
    const genres = parseGenres(body.genres);
    if (!genres) return fail('التصنيفات: حتى 12 تصنيفًا، كل واحد حتى 40 حرفًا.');
    out.genres = genres;
  }
  if (body.status != null) {
    if (WORK_STATUSES.indexOf(body.status) < 0) {
      return fail('الحالة: ongoing أو completed أو hiatus أو cancelled.');
    }
    out.status = body.status;
  }
  if (body.year != null && body.year !== '') {
    const year = strictInt(body.year, 1900, 2100);
    if (year == null) {
      return fail('السنة بين 1900 و2100.');
    }
    out.year = year;
  } else if (body.year === '') out.year = null;
  if (body.coverUrl != null) {
    const coverUrl = String(body.coverUrl).trim();
    if (coverUrl && !isValidImageUrl(coverUrl)) {
      return fail('رابط الغلاف يجب أن يكون http/https صالحًا تملك حق استخدامه.');
    }
    out.coverUrl = coverUrl;
  }
  if (body.published != null) out.published = body.published ? 1 : 0;
  return { value: out };
}

function validateChapterInput(body, partial) {
  body = body || {};
  const out = {};
  const fail = (detail) => ({ error: 'invalid_chapter', detail });
  if (!partial || body.number != null) {
    const number = strictInt(body.number, 1, 100000);
    if (number == null) {
      return fail('رقم الفصل عدد صحيح من 1 إلى 100000.');
    }
    out.number = number;
  }
  if (body.title != null) out.title = String(body.title).trim().slice(0, 200);
  if (body.published != null) out.published = body.published ? 1 : 0;
  return { value: out };
}

/* ---------- الصور: كشف النوع بالبصمة + فك data URL + حفظ ---------- */
function detectImage(buf) {
  if (!buf || buf.length < 12) return null;
  if (buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47) {
    return { ext: 'png', mime: 'image/png' };
  }
  if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) {
    return { ext: 'jpg', mime: 'image/jpeg' };
  }
  if (buf.toString('ascii', 0, 4) === 'GIF8') {
    return { ext: 'gif', mime: 'image/gif' };
  }
  if (buf.toString('ascii', 0, 4) === 'RIFF' &&
      buf.toString('ascii', 8, 12) === 'WEBP') {
    return { ext: 'webp', mime: 'image/webp' };
  }
  if (buf.toString('ascii', 4, 8) === 'ftyp' &&
      /^(avif|avis|mif1|msf1)/.test(buf.toString('ascii', 8, 12))) {
    return { ext: 'avif', mime: 'image/avif' };
  }
  return null;
}

/*
 * فك صورة مرفوعة: {dataUrl: 'data:image/png;base64,...'}.
 * يتحقق: صيغة data URL، الحجم بعد الفك، وبصمة النوع الفعلية
 * (لا يُوثق بالمايم المعلن وحده). يعيد {buffer, ext, mime, sizeBytes}
 * أو {error, detail}.
 */
function decodeImageUpload(dataUrl, maxBytes) {
  const m = /^data:image\/(png|jpeg|jpg|webp|gif|avif);base64,([A-Za-z0-9+/=\s]+)$/
    .exec(String(dataUrl || '').trim());
  if (!m) {
    return { error: 'invalid_image',
      detail: 'الصورة يجب أن تكون data URL بصيغة PNG/JPEG/WebP/GIF/AVIF.' };
  }
  let buffer;
  try { buffer = Buffer.from(m[2].replace(/\s/g, ''), 'base64'); }
  catch (e) { return { error: 'invalid_image', detail: 'تعذّر فك بيانات الصورة.' }; }
  if (!buffer.length) {
    return { error: 'invalid_image', detail: 'الصورة فارغة.' };
  }
  if (buffer.length > maxBytes) {
    return { error: 'image_too_large',
      detail: 'حجم الصورة يتجاوز الحد المسموح (' +
        Math.round(maxBytes / 1048576) + 'MB).' };
  }
  const detected = detectImage(buffer);
  if (!detected) {
    return { error: 'invalid_image',
      detail: 'محتوى الملف ليس صورة PNG/JPEG/WebP/GIF/AVIF صالحة.' };
  }
  return { buffer, ext: detected.ext, mime: detected.mime,
    sizeBytes: buffer.length };
}

function saveUpload(uploadsDir, decoded) {
  fs.mkdirSync(uploadsDir, { recursive: true });
  const name = Date.now().toString(36) + '-' +
    crypto.randomBytes(10).toString('hex') + '.' + decoded.ext;
  fs.writeFileSync(path.join(uploadsDir, name), decoded.buffer);
  return name;
}
function deleteUpload(uploadsDir, name) {
  if (!name || !UPLOAD_NAME_RE.test(name)) return;
  try { fs.unlinkSync(path.join(uploadsDir, name)); } catch (e) { /* غير موجود */ }
}

/* ---------- استعلامات وتسلسل ---------- */
function workStats(db, workId, includeDraftChapters) {
  const row = db.prepare(`
    SELECT COUNT(*) AS chapters, MAX(number) AS latest,
           MAX(updated_at) AS last_chapter_at
    FROM catalog_chapters WHERE work_id = ? ${includeDraftChapters ? '' : 'AND published = 1'}`)
    .get(workId);
  return {
    chapterCount: row ? row.chapters : 0,
    latestChapter: row && row.latest != null ? row.latest : null,
    lastChapterAt: row ? row.last_chapter_at : null,
  };
}

function serializeWork(db, row, opts) {
  opts = opts || {};
  const stats = workStats(db, row.id, opts.admin);
  let genres = [];
  try { genres = JSON.parse(row.genres_json || '[]'); } catch (e) { genres = []; }
  const out = {
    id: row.id,
    title: row.title,
    author: row.author || '',
    description: row.description || '',
    genres,
    status: row.status,
    year: row.year,
    coverUrl: row.cover_url || '',
    source: 'catalog',
    sourceName: 'كتالوج الموقع',
    chapterCount: stats.chapterCount,
    latestChapter: stats.latestChapter,
    createdAt: row.created_at,
    updatedAt: Math.max(row.updated_at, stats.lastChapterAt || 0),
  };
  if (opts.admin) out.published = !!row.published;
  return out;
}

function serializeChapter(db, row, opts) {
  opts = opts || {};
  const pages = db.prepare(
    'SELECT COUNT(*) AS c FROM catalog_pages WHERE chapter_id = ?')
    .get(row.id).c;
  const out = {
    id: row.id,
    workId: row.work_id,
    number: row.number,
    title: row.title || '',
    pageCount: pages,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
  if (opts.admin) out.published = !!row.published;
  return out;
}

function serializePage(row) {
  return {
    id: row.id,
    chapterId: row.chapter_id,
    pageNumber: row.page_number,
    url: row.image_url,
    mime: row.mime || '',
    sizeBytes: row.size_bytes,
  };
}

function parsePagination(query) {
  query = query || {};
  const page = strictInt(query.page, 1, 100000) || 1;
  const limit = strictInt(query.limit, 1, 60) || 24;
  return { page, limit, offset: (page - 1) * limit };
}

/*
 * تطبيع عربي للبحث (المرحلة 5): توحيد الألفات (أ/إ/آ/ٱ ← ا)،
 * التاء المربوطة (ة ← ه)، الياء والألف المقصورة (ى ← ي)،
 * إزالة التشكيل والتطويل (ـ)، وتحويل الأرقام العربية المشرقية
 * والمغربية لأرقام غربية، وتصغير الحروف اللاتينية وطيّ المسافات.
 * يُستخدم خادميًا في بحث الكتالوج وتصنيفاته، ونفس المنطق في
 * الواجهة للبحث المحلي (normalizeArabicSearch).
 */
function normalizeArabic(value) {
  return String(value == null ? '' : value)
    .replace(/[\u064B-\u065F\u0670\u0640]/g, '')
    .replace(/[\u0622\u0623\u0625\u0671]/g, '\u0627')
    .replace(/\u0629/g, '\u0647')
    .replace(/\u0649/g, '\u064A')
    .replace(/[\u0660-\u0669]/g, (d) => String(d.charCodeAt(0) - 0x0660))
    .replace(/[\u06F0-\u06F9]/g, (d) => String(d.charCodeAt(0) - 0x06F0))
    .toLowerCase().replace(/\s+/g, ' ').trim();
}

const WORK_SORTS = ['updated', 'newest', 'oldest', 'title', 'chapters'];

/*
 * قائمة أعمال بترقيم صفحات وبحث مطبّع عربيًا وتصفية
 * (تصنيف/حالة/سنة) وترتيب (الأحدث تحديثًا/الأحدث إضافة/الأقدم/
 * العنوان/الأكثر فصولًا).
 * opts: {q, genre, status, year, sort, page, limit, ids, includeDrafts}
 *
 * ملاحظة تنفيذ: التصفية النصية المطبّعة والترتيب يحدثان في JS فوق
 * الصفوف المطابقة للفلاتر الهيكلية (منشور/حالة/سنة/معرّفات) لأن
 * SQLite لا يعرف التطبيع العربي؛ كتالوج موقع مرخّص واحد حجمه
 * عادة مئات الأعمال، والتسلسل (serialize) يحدث لصفحة النتائج فقط.
 */
function listWorks(db, opts) {
  opts = opts || {};
  const where = [];
  const params = [];
  if (!opts.includeDrafts) where.push('w.published = 1');
  if (Array.isArray(opts.ids) && opts.ids.length) {
    where.push('w.id IN (' + opts.ids.map(() => '?').join(',') + ')');
    params.push(...opts.ids);
  }
  if (opts.status && WORK_STATUSES.indexOf(opts.status) >= 0) {
    where.push('w.status = ?');
    params.push(opts.status);
  }
  const year = strictInt(opts.year, 1900, 2100);
  if (year != null) {
    where.push('w.year = ?');
    params.push(year);
  }
  const whereSql = where.length ? 'WHERE ' + where.join(' AND ') : '';
  const chapterJoin = opts.includeDrafts
    ? 'LEFT JOIN catalog_chapters c ON c.work_id = w.id'
    : 'LEFT JOIN catalog_chapters c ON c.work_id = w.id AND c.published = 1';
  let rows = db.prepare(
    'SELECT w.*, COUNT(c.id) AS _chapter_count, ' +
    'MAX(c.updated_at) AS _last_chapter_at FROM catalog_works w ' +
    chapterJoin + ' ' + whereSql + ' GROUP BY w.id').all(...params);

  const q = normalizeArabic(opts.q);
  if (q) {
    rows = rows.filter((r) => {
      let genres = [];
      try { genres = JSON.parse(r.genres_json || '[]'); } catch (e) { genres = []; }
      const hay = normalizeArabic([r.title, r.author, r.description]
        .concat(genres).join(' '));
      return q.split(' ').every((word) => hay.indexOf(word) >= 0);
    });
  }
  if (opts.genre) {
    const wanted = normalizeArabic(opts.genre);
    rows = rows.filter((r) => {
      let genres = [];
      try { genres = JSON.parse(r.genres_json || '[]'); } catch (e) { genres = []; }
      return genres.some((g) => normalizeArabic(g) === wanted);
    });
  }

  const sort = WORK_SORTS.indexOf(opts.sort) >= 0 ? opts.sort : 'updated';
  const byId = (a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);
  const updatedOf = (r) => Math.max(r.updated_at, r._last_chapter_at || 0);
  rows.sort((a, b) => {
    if (sort === 'title') {
      return normalizeArabic(a.title).localeCompare(normalizeArabic(b.title),
        'ar') || byId(a, b);
    }
    if (sort === 'newest') return b.created_at - a.created_at || byId(a, b);
    if (sort === 'oldest') return a.created_at - b.created_at || byId(a, b);
    if (sort === 'chapters') {
      return b._chapter_count - a._chapter_count ||
        updatedOf(b) - updatedOf(a) || byId(a, b);
    }
    return updatedOf(b) - updatedOf(a) || byId(a, b);
  });

  const total = rows.length;
  const { page, limit, offset } = parsePagination(opts);
  const pageRows = rows.slice(offset, offset + limit);
  return {
    works: pageRows.map((r) =>
      serializeWork(db, r, { admin: opts.includeDrafts })),
    page, limit, total,
    totalPages: Math.max(1, Math.ceil(total / limit)),
    hasMore: offset + pageRows.length < total,
  };
}

function getWorkRow(db, id, includeDrafts) {
  const row = db.prepare('SELECT * FROM catalog_works WHERE id = ?').get(id);
  if (!row || (!includeDrafts && !row.published)) return null;
  return row;
}
function getChapterRow(db, workId, number, includeDrafts) {
  const row = db.prepare(
    'SELECT * FROM catalog_chapters WHERE work_id = ? AND number = ?')
    .get(workId, number);
  if (!row || (!includeDrafts && !row.published)) return null;
  return row;
}
function listChapters(db, workId, includeDrafts) {
  const rows = db.prepare(
    'SELECT * FROM catalog_chapters WHERE work_id = ? ' +
    (includeDrafts ? '' : 'AND published = 1 ') + 'ORDER BY number ASC')
    .all(workId);
  return rows.map((r) => serializeChapter(db, r, { admin: includeDrafts }));
}
function listPages(db, chapterId) {
  return db.prepare(
    'SELECT * FROM catalog_pages WHERE chapter_id = ? ORDER BY page_number ASC')
    .all(chapterId).map(serializePage);
}
function listGenres(db) {
  const rows = db.prepare(
    'SELECT genres_json FROM catalog_works WHERE published = 1').all();
  const counts = {};
  for (const r of rows) {
    let genres = [];
    try { genres = JSON.parse(r.genres_json || '[]'); } catch (e) { genres = []; }
    for (const g of genres) counts[g] = (counts[g] || 0) + 1;
  }
  return Object.keys(counts).sort()
    .map((genre) => ({ genre, count: counts[genre] }));
}

module.exports = {
  WORK_STATUSES, WORK_ID_RE, UPLOAD_NAME_RE,
  maxCoverBytes, maxPageBytes,
  slugify, generatedWorkId, parseGenres, isValidImageUrl,
  validateWorkInput, validateChapterInput,
  detectImage, decodeImageUpload, saveUpload, deleteUpload,
  serializeWork, serializeChapter, serializePage,
  parsePagination, listWorks, getWorkRow, getChapterRow,
  normalizeArabic, WORK_SORTS,
  listChapters, listPages, listGenres, workStats,
};
