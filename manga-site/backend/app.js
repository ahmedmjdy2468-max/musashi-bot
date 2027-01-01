'use strict';
/*
 * تطبيق باكند موقع المانجا — المرحلة د: تحديثات داخل التطبيق
 * (تقديم version.json/releases.json بلا كاش لفحص الإصدار وصفحة
 * «ما الجديد؟» وكاش SW ذكي) فوق المرحلة ج: إشعارات لكل عمل (جرس
 * باشتراك خادمي وإلغاء صريح يلغي ضمني المفضلة) وإشعارات داخل
 * الموقع بتبويبين تُنشأ خادميًا وPush للمشتركين فقط، وخصوصية
 * (بريد/مكتبة/تعليقات) مطبقة خادميًا فلا يسرّب API المخفي،
 * وتعليقات بإعجاب/عدم إعجاب متنافيين وسبويلر وترتيب الأحدث/
 * الأكثر تفاعلًا (صافي الإعجاب ثم الأحدث) بترقيم خادمي، فوق
 * المرحلة ب (ملف بشارات وساعات/مستويات خادمية) والمرحلة أ
 * (حساب سحابي) والمرحلة 5 (بحث مطبّع عربيًا).
 * (المرحلة 2: حسابات ومزامنة وتعليقات؛ المرحلة 3: كتالوج صاحب
 * الموقع المرخّص وإدارة المشرف وبلاغات الصفحات؛ المرحلة 4: تقديم
 * manifest/Service Worker/أيقونات وإشعارات Web Push للفصول
 * الجديدة، والتحميل دون إنترنت يتم في متصفح القارئ IndexedDB.)
 * Express + SQLite مدمجة (node:sqlite). انظر README.md و openapi.json.
 *
 * حدود ثابتة: لا تجاوز Cloudflare ولا endpoints مخفية ولا جلب محتوى
 * غير مرخّص من مصادر المانجا التسعة؛ نقاطها فحص صحة فقط، والمحتوى
 * الوحيد كتالوج الموقع الذي يدخله المالك/المشرف بنفسه.
 */
const fs = require('node:fs');
const path = require('node:path');
const express = require('express');
const { openDb, getMeta, setMeta, nextSeq, RESERVED_USERNAMES } = require('./lib/db');
const crypto = require('node:crypto');
const {
  hashPassword, verifyPassword, signJwt, verifyJwt,
  sha256Hex, hmacHex, timingSafeEqualHex, passwordCriteria,
  randomToken, newId,
} = require('./lib/security');
const mailer = require('./lib/mailer');
const { REGISTRY, listSources, registerLicensed } = require('./sources');
const catalogLib = require('./lib/catalog');
const pushLib = require('./lib/push');
const readingLib = require('./lib/reading');
const { createCatalogAdapter, invalidateCatalogCache } =
  require('./sources/catalog');
const { createMangaDexAdapter, fromWorkId: mangadexWorkUuid } =
  require('./sources/mangadex');
const { createOwnerApiAdapter, fromWorkId: ownerWorkInner } =
  require('./sources/owner-api');
const { contentSources, publicSourceStatus } = require('./lib/source-config');
const libraryLib = require('./lib/library');
const sourceCatalog = require('./sources/source-catalog');

/* المرحلة أ — اسم المستخدم: 3-32، أحرف إنجليزية صغيرة وأرقام
 * و(. _ -) فقط. الأسماء القائمة قبلها كانت [a-z0-9]{3,32} وهي
 * مجموعة جزئية من القاعدة الجديدة فلا تنكسر ولا تحتاج ترحيلًا؛
 * التفرّد ما زال غير حساس لحالة الأحرف (تطبيع لصغيرة قبل الحفظ). */
const USERNAME_RE = /^[a-z0-9._-]{3,32}$/;
const USERNAME_DETAIL =
  'اسم المستخدم: 3 إلى 32 حرفًا: أحرف إنجليزية صغيرة وأرقام و(. _ -) فقط.';
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const WORK_ID_RE = /^[a-z0-9][a-z0-9_-]{0,79}$/i;
const SYNC_KINDS = ['favorite', 'progress', 'history', 'list', 'settings',
  'profile', 'completed', 'activity'];
const SESSION_TTL_MS = (Number(process.env.SESSION_TTL_DAYS) || 30) * 24 * 3600 * 1000;
const RESET_TTL_MS = 60 * 60 * 1000;
const MIN_AGE_YEARS = 13;
/* إعدادات المرحلة أ من البيئة (تُقرأ عند كل طلب لتسهيل الاختبار/الضبط) */
const verifyTtlMin = () => Math.max(1, Number(process.env.VERIFY_CODE_TTL_MIN) || 15);
const verifyMaxAttempts = () =>
  Math.max(1, Number(process.env.VERIFY_MAX_ATTEMPTS) || 5);
const verifyResendCooldownSec = () =>
  Math.max(0, Number(process.env.VERIFY_RESEND_COOLDOWN_SEC ?? 60) || 0);
const verifyResendMaxPerHour = () =>
  Math.max(1, Number(process.env.VERIFY_RESEND_MAX_PER_HOUR) || 5);
const loginMaxFailures = () =>
  Math.max(1, Number(process.env.LOGIN_MAX_FAILURES) || 5);
const loginLockBaseSec = () =>
  Math.max(1, Number(process.env.LOGIN_LOCK_BASE_SEC) || 60);
const usernameCheckRatePerMin = () =>
  Math.max(1, Number(process.env.USERNAME_CHECK_RATE_PER_MIN) || 60);
/* المرحلة ب — نبضات القراءة (تُقرأ عند كل طلب لتسهيل الضبط/الاختبار):
   حد أقصى لما يُحتسب عن نبضة واحدة، حد أدنى للفجوة بين نبضتين
   مقبولتين (الأسرع تُهمل)، حد يومي معقول، مهلة خمول تُغلق بعدها
   الجلسة، وأدنى زمن مُحتسب في جلسة لتوثيق إكمال فصلها. حدود اليوم
   UTC افتراضيًا وتُزاح بـ READING_TZ_OFFSET_MIN (دقائق شرق UTC). */
const readingMaxCreditSec = () =>
  Math.max(1, Number(process.env.READING_HEARTBEAT_MAX_CREDIT_SEC) || 45);
const readingMinGapSec = () =>
  Math.max(0, Number(process.env.READING_HEARTBEAT_MIN_GAP_SEC ?? 3) || 0);
const readingDailyCapSec = () =>
  Math.max(60, Number(process.env.READING_DAILY_CAP_SEC) || 12 * 3600);
const readingIdleSec = () =>
  Math.max(60, Number(process.env.READING_SESSION_IDLE_SEC) || 600);
const readingCompleteMinCreditSec = () =>
  Math.max(0, Number(process.env.READING_COMPLETE_MIN_CREDIT_SEC ?? 5) || 0);
const readingTzOffsetMin = () =>
  Math.max(-720, Math.min(840,
    Number(process.env.READING_TZ_OFFSET_MIN) || 0));
/* حساب غير مفعّل البريد لا يحجز بريده/اسمه للأبد: بعد هذه المهلة
 * يُحذف عند أول تسجيل جديد فيتحرر الاسم (حجز بلا تحقق بريد). */
const unverifiedTtlMs = () =>
  Math.max(1, Number(process.env.UNVERIFIED_ACCOUNT_TTL_HOURS) || 72) *
  3600 * 1000;

/*
 * عدد صحيح صارم لمدخلات العميل: يقبل رقم JSON صحيحًا أو نص أرقام
 * (معلمات الاستعلام نصية دائمًا)، ويرفض الأنواع الشاذة التي كانت
 * Number() تحوّلها بصمت: true→1 و[5]→5 و'0x10'→16 و'1e3'→1000
 * و1.9→(floor)1 وInfinity. يعيد null عند الرفض أو خارج [min,max].
 */
/* نسخة جسم JSON: رقم فقط — نص رقمي في جسم JSON نوع شاذ أيضًا */
function strictNumInt(value, min, max) {
  return (typeof value === 'number' && Number.isInteger(value) &&
    Number.isSafeInteger(value) && value >= min && value <= max)
    ? value : null;
}
function strictInt(value, min, max) {
  let n = null;
  if (typeof value === 'number' && Number.isInteger(value)) n = value;
  else if (typeof value === 'string' && /^-?\d{1,15}$/.test(value.trim())) {
    n = Number(value.trim());
  }
  if (n == null || !Number.isSafeInteger(n) || n < min || n > max) return null;
  return n;
}

function createApp(options) {
  options = options || {};
  const db = options.db || openDb(options.dbPath);
  const app = express();
  app.disable('x-powered-by');
  /* جسم JSON صغير افتراضيًا؛ نقاط إدارة الكتالوج وحدها تقبل أجسامًا
   * كبيرة لأن الصور تُرفع data URL (base64) مع تحقق نوع/حجم لكل صورة. */
  const smallJson = express.json({ limit: '512kb' });
  const largeJson = express.json({
    limit: process.env.UPLOAD_BODY_LIMIT || '64mb',
  });
  app.use((req, res, next) => {
    if (req.path.startsWith('/api/admin/catalog/') ||
        req.path.startsWith('/api/admin/announcements')) {
      return largeJson(req, res, next);
    }
    return smallJson(req, res, next);
  });

  /* CORS: Bearer token (لا كوكيز) فيكفي أصل قابل للضبط */
  app.use((req, res, next) => {
    res.setHeader('access-control-allow-origin', process.env.CORS_ORIGIN || '*');
    res.setHeader('access-control-allow-methods', 'GET, POST, PUT, PATCH, DELETE, OPTIONS');
    res.setHeader('access-control-allow-headers', 'content-type, authorization');
    res.setHeader('cache-control', 'no-store');
    res.setHeader('x-content-type-options', 'nosniff');
    if (req.method === 'OPTIONS') return res.status(204).end();
    next();
  });

  const err = (res, status, error, detail) =>
    res.status(status).json({ error, detail });

  /* ---------- أدوات ---------- */
  /* ساعة السيرفر مرجع كل طابع؛ options.now حقن للاختبارات فقط */
  const now = typeof options.now === 'function'
    ? options.now : () => Date.now();
  const normalizeUsername = (v) => String(v == null ? '' : v).trim().toLowerCase();
  const normalizeEmail = (v) => String(v == null ? '' : v).trim().toLowerCase();
  /* ترقيم صفحات صارم: page/limit أرقام صحيحة محدودة، والشاذ
   * (مصفوفة/كائن/كسري/ضخم) يعود للافتراضي لا يتحول بصمت */
  const pageLimit = (query, defaultLimit, maxLimit) => ({
    page: strictInt(query && query.page, 1, 100000) || 1,
    limit: strictInt(query && query.limit, 1, maxLimit) || defaultLimit,
  });
  /*
   * تحرير حجوزات بلا تحقق: حسابات غير مفعّلة تجاوزت المهلة تُحذف
   * (مع حجوزات أسمائها) فلا يستطيع أحد حجز اسم/بريد غيره للأبد
   * بتسجيل لا يفعّله. وحجوزات أسماء يتيمة (مالكها ليس حسابًا، من
   * سجل المرحلة 1) أقدم من 90 يومًا تُحرَّر بالمثل. تُستدعى عند
   * كل تسجيل جديد فقط — لا مهمة خلفية ولا حذف لحساب مفعّل أبدًا.
   */
  function purgeStaleUnverified() {
    const cutoff = now() - unverifiedTtlMs();
    const stale = db.prepare(
      'SELECT id FROM users WHERE email_verified_at IS NULL AND created_at < ?')
      .all(cutoff);
    if (stale.length) {
      db.exec('BEGIN');
      try {
        for (const u of stale) {
          db.prepare('DELETE FROM username_claims WHERE owner_id = ?').run(u.id);
          db.prepare('DELETE FROM users WHERE id = ?').run(u.id);
        }
        db.exec('COMMIT');
      } catch (e) {
        try { db.exec('ROLLBACK'); } catch (_) { /* لا معاملة */ }
        throw e;
      }
    }
    db.prepare(`DELETE FROM username_claims
      WHERE owner_id != 'reserved' AND claimed_at < ?
        AND owner_id NOT IN (SELECT id FROM users)`)
      .run(now() - 90 * 24 * 3600 * 1000);
  }
  /*
   * دور المشرف لا يُمنح لأول مسجّل أبدًا (قاعدة فارغة تُفتح قبل
   * المالك = أول غريب يصبح مشرفًا). يُمنح فقط صراحةً من البيئة:
   *  - بريد التسجيل يطابق ADMIN_EMAIL (ولا جلسة قبل تحقق البريد،
   *    فلا يستطيع غريب تفعيل بريد المالك)، أو
   *  - رمز إعداد ADMIN_SETUP_TOKEN (16 حرفًا على الأقل في البيئة)
   *    يُقدَّم في جسم التسجيل adminSetupToken ويُقارن بزمن ثابت،
   *    وبشرط ألا يوجد مشرف بعد — فلا يعمل الرمز بعد إنشاء أول
   *    مشرف ولو تسرّب لاحقًا. غير ذلك: مستخدم عادي دائمًا.
   */
  function registrationRole(email, body) {
    const adminEmail = normalizeEmail(process.env.ADMIN_EMAIL || '');
    if (adminEmail && email === adminEmail) return 'admin';
    const setupToken = String(process.env.ADMIN_SETUP_TOKEN || '');
    const given = body && typeof body.adminSetupToken === 'string'
      ? body.adminSetupToken : '';
    if (setupToken.length >= 16 && given &&
        timingSafeEqualHex(sha256Hex(given), sha256Hex(setupToken))) {
      const admins = db.prepare(
        "SELECT COUNT(*) AS c FROM users WHERE role = 'admin'").get().c;
      if (admins === 0) return 'admin';
    }
    return 'user';
  }

  /* خصوصية المستخدم بصيغة موحدة — مصدر واحد لكل نقاط الملفات:
     البريد مخفي افتراضيًا، والمكتبة والتعليقات ظاهرتان افتراضيًا */
  function privacyOf(u) {
    let p = {};
    try { p = JSON.parse((u && u.privacy_json) || '{}'); } catch (e) { p = {}; }
    return {
      showEmail: !!p.showEmail,
      showLibrary: p.showLibrary !== false,
      showComments: p.showComments !== false,
    };
  }
  /* إعدادات إشعارات عامة خادمية (المرحلة ج): فصول/تفاعلات،
     مفعّلة افتراضيًا، وتُحترم في الإشعار الداخلي وPush معًا */
  function notificationSettingsOf(u) {
    let s = {};
    try {
      s = JSON.parse((u && u.notification_settings_json) || '{}');
    } catch (e) { s = {}; }
    return {
      chapters: s.chapters !== false,
      interactions: s.interactions !== false,
    };
  }
  function publicUser(u) {
    if (!u) return null;
    return {
      id: u.id, email: u.email, username: u.username,
      displayName: u.display_name, role: u.role, bio: u.bio,
      gender: u.gender, birth: u.birth,
      avatarGrad: u.avatar_grad, coverGrad: u.cover_grad,
      /* المرحلة ب: شارات ومستوى من السيرفر فقط (عرض في الواجهة) */
      badges: badgesOf(u),
      level: readingLevelFor(u.id),
      privacy: privacyOf(u),
      notificationSettings: notificationSettingsOf(u),
      createdAt: u.created_at,
      emailVerified: !!u.email_verified_at,
    };
  }
  /* الجنس وتاريخ الميلاد والعمر: السيرفر مرجع التحقق (المرحلة أ) */
  const validGender = (v) => v === 'male' || v === 'female';
  function parseBirth(v) {
    const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(v || '').trim());
    if (!m) return null;
    const y = Number(m[1]), mo = Number(m[2]), d = Number(m[3]);
    const dt = new Date(Date.UTC(y, mo - 1, d));
    if (dt.getUTCFullYear() !== y || dt.getUTCMonth() !== mo - 1 ||
        dt.getUTCDate() !== d || y < 1900) return null;
    return { y, mo, d, text: m[0] };
  }
  function ageYears(birth, at) {
    const b = parseBirth(birth);
    if (!b) return null;
    const t = at ? new Date(at) : new Date();
    let age = t.getUTCFullYear() - b.y;
    const beforeBirthday = (t.getUTCMonth() + 1 < b.mo) ||
      (t.getUTCMonth() + 1 === b.mo && t.getUTCDate() < b.d);
    if (beforeBirthday) age--;
    return age;
  }
  /* يعيد {error, detail} أو null إن كان تاريخ الميلاد صالحًا والعمر >= 13 */
  function birthError(birth) {
    if (!parseBirth(birth)) {
      return { error: 'invalid_birth',
        detail: 'تاريخ ميلاد غير صالح (YYYY-MM-DD).' };
    }
    if (ageYears(birth) < MIN_AGE_YEARS) {
      return { error: 'underage',
        detail: 'يجب أن يكون عمرك 13 سنة على الأقل لإنشاء حساب.' };
    }
    return null;
  }
  function weakPassword(res, password) {
    const criteria = passwordCriteria(password);
    if (criteria.ok) return false;
    res.status(400).json({
      error: 'weak_password',
      detail: 'كلمة المرور يجب أن تحقق 4/4: 8 أحرف على الأقل، ' +
        'وحرف واحد على الأقل، ورقم واحد على الأقل، ورمز خاص واحد على الأقل.',
      criteria,
    });
    return true;
  }
  const userById = (id) => db.prepare('SELECT * FROM users WHERE id = ?').get(id);
  /* شارتا المرحلة ب من أعمدة القاعدة فقط — لا مصدر آخر لهما */
  function badgesOf(u) {
    return {
      developer: !!(u && u.badge_developer),
      premium: !!(u && u.badge_premium),
    };
  }
  const userByEmail = (email) => db.prepare('SELECT * FROM users WHERE email = ?').get(email);
  const userByUsername = (name) => db.prepare('SELECT * FROM users WHERE username = ?').get(name);

  function usernameState(name, forUserId) {
    const username = normalizeUsername(name);
    if (!USERNAME_RE.test(username)) return { username, valid: false, available: false };
    const owner = userByUsername(username);
    if (owner) {
      return { username, valid: true, available: !!forUserId && owner.id === forUserId, takenBy: 'user' };
    }
    const claim = db.prepare('SELECT * FROM username_claims WHERE username = ?').get(username);
    if (claim) {
      const mine = forUserId && claim.owner_id === forUserId;
      return { username, valid: true, available: !!mine, takenBy: claim.owner_id === 'reserved' ? 'reserved' : 'claim' };
    }
    return { username, valid: true, available: true };
  }

  function bannedWords() {
    const stored = getMeta(db, 'banned_words');
    if (stored != null) {
      try { return JSON.parse(stored); } catch (e) { return []; }
    }
    return String(process.env.BANNED_WORDS || '')
      .split(',').map((w) => w.trim().toLowerCase()).filter(Boolean);
  }
  function containsBanned(text) {
    const t = String(text || '').toLowerCase();
    return bannedWords().some((w) => w && t.includes(w));
  }
  const commentRatePerMin = () =>
    Math.max(1, Number(process.env.COMMENT_RATE_PER_MIN) || 5);

  /* حد محاولات الدخول/التسجيل لكل IP+بريد */
  const authAttempts = new Map();
  function authRateLimited(key) {
    const t = now();
    const list = (authAttempts.get(key) || []).filter((x) => t - x < 15 * 60 * 1000);
    authAttempts.set(key, list);
    return list.length >= 20;
  }
  function noteAuthAttempt(key) {
    const list = authAttempts.get(key) || [];
    list.push(now());
    authAttempts.set(key, list);
  }

  /* حد معدل فحص توفر اسم المستخدم لكل IP (الكتابة الحية في الواجهة) */
  const usernameCheckAttempts = new Map();
  function usernameCheckRateLimited(ip) {
    const t = now();
    const list = (usernameCheckAttempts.get(ip) || [])
      .filter((x) => t - x < 60 * 1000);
    list.push(t);
    usernameCheckAttempts.set(ip, list);
    return list.length > usernameCheckRatePerMin();
  }

  /* قفل تسجيل الدخول التصاعدي (المرحلة أ): بعد LOGIN_MAX_FAILURES
   * محاولات فاشلة يُقفل المفتاح (حساب وIP كلٌّ على حدة) مدة تتضاعف
   * مع كل فشل إضافي: الأساس × 2^(فشل-الحد)، بسقف 30 دقيقة.
   * النجاح يصفّر عدّاد الحساب. الحالة في القاعدة فتبقى بعد إعادة التشغيل. */
  function loginLockState(keys) {
    let retryAfterSec = 0;
    for (const key of keys) {
      const row = db.prepare('SELECT * FROM login_failures WHERE key = ?')
        .get(key);
      if (row && row.locked_until > now()) {
        retryAfterSec = Math.max(retryAfterSec,
          Math.ceil((row.locked_until - now()) / 1000));
      }
    }
    return retryAfterSec;
  }
  function noteLoginFailure(keys) {
    const t = now();
    for (const key of keys) {
      const row = db.prepare('SELECT * FROM login_failures WHERE key = ?')
        .get(key);
      /* نافذة عدّ ساعة: فشل قديم لا يراكم قفلًا أبديًا */
      const fresh = row && t - row.last_at < 60 * 60 * 1000;
      const failures = (fresh ? row.failures : 0) + 1;
      let lockedUntil = fresh ? row.locked_until : 0;
      /* عتبة IP أعلى (×4) حتى لا يُقفل كل من خلف NAT واحد بخطأ حساب واحد */
      const threshold = key.startsWith('ip:')
        ? loginMaxFailures() * 4 : loginMaxFailures();
      if (failures >= threshold) {
        const lockSec = Math.min(30 * 60,
          loginLockBaseSec() * Math.pow(2, failures - threshold));
        lockedUntil = t + lockSec * 1000;
      }
      db.prepare(`INSERT OR REPLACE INTO login_failures
        (key, failures, locked_until, last_at) VALUES (?, ?, ?, ?)`)
        .run(key, failures, lockedUntil, t);
    }
  }
  function clearLoginFailures(keys) {
    for (const key of keys) {
      db.prepare('DELETE FROM login_failures WHERE key = ?').run(key);
    }
  }

  /* ---------- المصادقة ---------- */
  function issueSession(user) {
    const sid = newId('s-');
    const expiresAt = now() + SESSION_TTL_MS;
    db.prepare('INSERT INTO sessions (id, user_id, created_at, expires_at) VALUES (?, ?, ?, ?)')
      .run(sid, user.id, now(), expiresAt);
    const token = signJwt(db, { sub: user.id, sid, iat: now(), exp: expiresAt });
    return { token, expiresAt };
  }
  function authUser(req) {
    const header = String(req.headers.authorization || '');
    if (!header.startsWith('Bearer ')) return null;
    const payload = verifyJwt(db, header.slice(7));
    if (!payload) return null;
    const session = db.prepare('SELECT * FROM sessions WHERE id = ?').get(payload.sid);
    if (!session || session.user_id !== payload.sub || session.revoked_at ||
        session.expires_at <= now()) return null;
    const user = userById(payload.sub) || null;
    /* حساب غير مفعّل البريد لا جلسة له أصلًا؛ هذا دفاع إضافي */
    if (user && !user.email_verified_at) return null;
    return user;
  }

  /* ----- تحقق البريد (المرحلة أ) ----- */
  function issueVerificationCode(user) {
    const code = String(crypto.randomInt(0, 1000000)).padStart(6, '0');
    const id = newId('v-');
    /* أي رمز سابق يُبطَل حتى لا يعمل إلا الأحدث */
    db.prepare('UPDATE email_verifications SET used_at = ? ' +
      'WHERE user_id = ? AND used_at IS NULL').run(now(), user.id);
    db.prepare(`INSERT INTO email_verifications
      (id, user_id, code_hash, attempts, created_at, expires_at)
      VALUES (?, ?, ?, 0, ?, ?)`)
      .run(id, user.id, hmacHex(db, user.id + ':' + code),
        now(), now() + verifyTtlMin() * 60 * 1000);
    return code;
  }
  /* يرسل الرمز SMTP إن اكتمل ضبطه؛ بديل التطوير يعيد devCode فقط
   * عند NODE_ENV=development/test صراحةً — في الإنتاج أو غياب
   * NODE_ENV لا يُسرَّب الرمز في الرد أبدًا. */
  async function deliverVerificationCode(user, code, out) {
    try {
      const sent = await mailer.sendVerificationEmail(
        user.email, code, verifyTtlMin());
      out.mailSent = !!sent.sent;
      if (!sent.sent) {
        if (mailer.isDevFallback()) {
          console.log('[auth][dev] رمز تحقق ' + user.email + ': ' + code);
          out.devCode = code;
        } else {
          console.warn('[auth] SMTP غير مضبوط/ناقص (HOST+USER+PASS): ' +
            'لم يُرسل رمز تحقق (لا يُسرَّب في الرد). اضبط SMTP في بيئة البوت.');
        }
      }
    } catch (e) {
      console.warn('[auth] فشل إرسال بريد التحقق:', e.message);
      out.mailSent = false;
      if (mailer.isDevFallback()) out.devCode = code;
    }
    return out;
  }
  function requireAuth(req, res, next) {
    const user = authUser(req);
    if (!user) return err(res, 401, 'unauthorized', 'سجّل الدخول أولًا.');
    req.user = user;
    next();
  }
  function optionalAuth(req, res, next) {
    req.user = authUser(req);
    next();
  }
  function requireAdmin(req, res, next) {
    if (!req.user || req.user.role !== 'admin') {
      return err(res, 403, 'forbidden', 'هذه العملية للمشرف فقط.');
    }
    next();
  }

  /* ---------- الحالة والمصادر (توافق المرحلة 1) ---------- */
  app.get('/', (req, res) => {
    const accept = String(req.headers.accept || '');
    if (accept.includes('text/html')) {
      const file = path.join(__dirname, '..', 'index.html');
      if (fs.existsSync(file)) { frontendHeaders(res); return res.sendFile(file); }
    }
    res.json({
      ok: true, service: 'manga-site-backend', version: '8.3.0',
      endpoints: [
        'GET /api/sources', 'GET /api/sources/:id/health',
        'GET /api/sources/catalog?url=&force=1 (تعريفات JSON من raw.githubusercontent.com فقط)',
        'POST /api/sources/catalog/health (فحص صحة تعريف فقط)',
        'GET /api/sources/:id/popular|latest|details/:id|chapters/:id|page-image/:id (مرخّص فقط)',
        'GET /api/usernames/:name/check', 'POST /api/usernames/claim',
        'POST /api/auth/register', 'POST /api/auth/login',
        'POST /api/auth/logout', 'GET /api/auth/me',
        'POST /api/auth/delete-account (حذف نهائي بكلمة المرور)',
        'POST /api/auth/forgot', 'POST /api/auth/reset',
        'POST /api/auth/verify-email', 'POST /api/auth/resend-verification',
        'PATCH /api/me/profile',
        'POST /api/reading/sessions', 'POST /api/reading/sessions/:id/heartbeat',
        'POST /api/reading/sessions/:id/close', 'POST /api/reading/complete',
        'PATCH /api/admin/users/:username/badges (مشرف)',
        'POST /api/sync/push', 'GET /api/sync/pull?since=',
        'GET /api/works/:workId/comments?sort=newest|top&scope=&chapter=&page=&limit=',
        'POST /api/works/:workId/comments',
        'POST /api/comments/:id/like|dislike|vote', 'POST /api/comments/:id/report',
        'DELETE /api/comments/:id',
        'GET/PUT/DELETE /api/works/:workId/notification-subscription',
        'GET /api/me/notification-subscriptions',
        'GET/PATCH /api/me/notification-settings',
        'GET /api/notifications?kind=chapters|interactions',
        'POST /api/notifications/:id/read', 'POST /api/notifications/read-all',
        'DELETE /api/notifications/:id',
        'GET /api/users/:username/comments (خصوصية خادمية)',
        'GET /api/recommendations', 'POST /api/recommendations',
        'POST /api/recommendations/:id/vote', 'DELETE /api/recommendations/:id',
        'GET /api/leaderboard', 'GET /api/stats/me', 'GET /api/users/:username',
        'GET /api/admin/reports', 'GET/PUT /api/admin/moderation',
        'GET /api/interface (خريطة الواجهة وحالة المصادر)',
        'GET /api/search?q=&source=all|catalog|mangadex|owner',
        'GET /api/reader/works?ids=',
        'GET /api/reader/works/:id',
        'GET /api/reader/works/:id/chapters',
        'GET /api/reader/works/:id/chapters/:number/pages',
        'GET /api/library · PUT/DELETE /api/library/favorites/:workId',
        'PUT /api/library/progress/:workId · POST /api/library/history',
        'GET/POST/PATCH/DELETE /api/library/lists',
        'GET /api/catalog/works?page=&limit=&q=&genre=&status=&year=&sort=updated|newest|oldest|title|chapters',
        'GET /api/catalog/works/:id',
        'GET /api/catalog/works/:id/chapters/:number/pages',
        'GET /api/catalog/genres', 'POST /api/catalog/page-reports',
        'GET /api/sources/:id/search|manga/:id|chapters/:id/pages (مرخّص فقط)',
        'POST/PATCH/DELETE /api/admin/catalog/works (مشرف)',
        'POST /api/admin/catalog/works/:id/chapters (مشرف)',
        'POST/PUT/PATCH/DELETE /api/admin/catalog/chapters|pages (مشرف)',
        'GET/PATCH /api/admin/page-reports (مشرف)',
        'GET /uploads/:name (صور مرفوعة)',
        'GET /api/developer-card',
        'GET /api/announcements (رسائل مهمة)',
        'POST/DELETE /api/admin/announcements (مشرف)',
        'GET /api/push/config', 'POST /api/push/subscribe',
        'POST /api/push/unsubscribe',
        'GET /api/openapi.json', 'GET /app (الواجهة)',
        'GET /version.json · /releases.json (فحص تحديث، بلا كاش)',
        'GET /manifest.webmanifest · /sw.js · /icons/:name · /assets/:name (PWA)',
      ],
    });
  });

  /* الواجهة نفسها من الباكند: http://localhost:8787/app
   * (عندها يُكتشف رابط الباكند تلقائيًا لأنه localhost) */
  /*
   * CSP الواجهة بلا 'unsafe-inline' للسكربتات: الملف الواحد فيه
   * سكربت وستايل داخليان واحد لكل منهما، فيُسمح لهما ببصمة
   * sha256 لمحتواهما بالضبط (تُحسب من index.html المقدَّم نفسه
   * وتُخزَّن مؤقتًا بحجمه ووقت تعديله؛ وبنفس البصمات في meta
   * داخل الملف من أداة البناء). أي سكربت/معالج حدث محقون لاحقًا
   * لا يطابق البصمة فيُحظر — وهذا ما يحمي توكن الجلسة في
   * localStorage من السرقة عبر XSS محقون (انظر تعليق AUTH في
   * src/js/30-state-sync.js لما يتبقى موثقًا بصدق).
   * المتبقي اضطرارًا: style-src-attr 'unsafe-inline' لأن الواجهة
   * تولّد مئات سمات style= في قوالبها (لا تنفيذ كود منها)، و
   * connect-src https: عام لأن فحص صحة المصادر وباكندًا خارجيًا
   * مضبوطًا من المستخدم يحتاجانه — لكن http: العام أُزيل، وبقي
   * http محلي فقط لتطوير localhost. إن تعذّرت قراءة الملف/بصمته
   * نعود لسياسة بلا سكربت داخلي أصلًا (تكسر الواجهة بصوت عالٍ
   * ولا تفتح unsafe-inline بصمت).
   */
  let cspCache = { key: '', value: '' };
  function frontendCsp() {
    const file = path.join(__dirname, '..', 'index.html');
    let html = '';
    let key = 'missing';
    try {
      const st = fs.statSync(file);
      key = st.size + ':' + st.mtimeMs;
      if (cspCache.key === key) return cspCache.value;
      html = fs.readFileSync(file, 'utf8');
    } catch (e) { /* ملف مفقود: سياسة مغلقة أدناه */ }
    const hashOf = (tag) => {
      const m = new RegExp('<' + tag + '>([\\s\\S]*?)</' + tag + '>')
        .exec(html);
      return m ? "'sha256-" + crypto.createHash('sha256')
        .update(m[1], 'utf8').digest('base64') + "'" : "'none'";
    };
    const value = "default-src 'self'; " +
      "script-src 'self' " + hashOf('script') + '; ' +
      "style-src 'self' " + hashOf('style') + '; ' +
      "style-src-attr 'unsafe-inline'; " +
      "img-src 'self' data: blob: https:; media-src 'self' data: blob:; " +
      "font-src 'self' data:; " +
      "connect-src 'self' https: http://localhost:* http://127.0.0.1:*; " +
      "worker-src 'self'; manifest-src 'self'; object-src 'none'; " +
      "frame-src 'none'; base-uri 'self'; form-action 'self'; " +
      "frame-ancestors 'self'";
    cspCache = { key, value };
    return value;
  }
  function frontendHeaders(res) {
    /* الهيكل بلا كاش HTTP خادع: المتصفح يعيد التحقق دائمًا فيصل
       التحديث، وSW وحده يدير نسخته دون إنترنت. */
    res.setHeader('cache-control', 'no-store, no-cache, must-revalidate');
    res.setHeader('cdn-cache-control', 'no-store');
    res.setHeader('cloudflare-cdn-cache-control', 'no-store');
    res.setHeader('content-security-policy', frontendCsp());
    res.setHeader('referrer-policy', 'strict-origin-when-cross-origin');
    res.setHeader('permissions-policy',
      'camera=(), microphone=(), geolocation=()');
  }
  function sendApp(req, res) {
    const file = path.join(__dirname, '..', 'index.html');
    if (fs.existsSync(file)) { frontendHeaders(res); return res.sendFile(file); }
    err(res, 404, 'frontend_missing', 'index.html غير موجود بجانب مجلد backend.');
  }
  app.get('/app', sendApp);
  /* /app/ يجعل الروابط النسبية icons/ وassets/ تُطلب تحت /app/ */
  app.get('/app/', sendApp);

  /* ---------- المرحلة 4: أصول PWA بجانب الواجهة ----------
   * manifest وService Worker والأيقونات من مجلد الواجهة نفسه،
   * بروابط نسبية في الواجهة فتعمل من /app ومن أي استضافة ثابتة.
   * sw.js بلا كاش HTTP حتى يصل تحديث الهيكل فورًا، ونطاقه الجذر. */
  const frontendDir = path.join(__dirname, '..');
  function sendFrontendFile(res, name, contentType, cacheControl) {
    const file = path.join(frontendDir, name);
    if (!fs.existsSync(file)) {
      return err(res, 404, 'frontend_missing', name + ' غير موجود بجانب مجلد backend.');
    }
    res.setHeader('content-type', contentType);
    res.setHeader('cache-control', cacheControl);
    return res.sendFile(file);
  }
  app.get('/index.html', (req, res) => {
    const file = path.join(frontendDir, 'index.html');
    if (fs.existsSync(file)) { frontendHeaders(res); return res.sendFile(file); }
    err(res, 404, 'frontend_missing', 'index.html غير موجود بجانب مجلد backend.');
  });
  app.get('/manifest.webmanifest', (req, res) =>
    sendFrontendFile(res, 'manifest.webmanifest',
      'application/manifest+json; charset=utf-8',
      'no-cache, must-revalidate'));
  /* المرحلة د: فحص الإصدار داخل التطبيق. version.json مولّد من
   * releases.json وpackage.json عند البناء ويُقدَّم بلا أي كاش حتى
   * لا يرى الفحص رقمًا قديمًا؛ releases.json سجل الإصدارات نفسه. */
  app.get('/version.json', (req, res) =>
    sendFrontendFile(res, 'version.json',
      'application/json; charset=utf-8',
      'no-cache, no-store, must-revalidate'));
  app.get('/releases.json', (req, res) =>
    sendFrontendFile(res, 'releases.json',
      'application/json; charset=utf-8',
      'no-cache, no-store, must-revalidate'));
  app.get('/sw.js', (req, res) => {
    // النطاق القانوني داخل البوت /manga/ (يُطلب /manga/sw.js فيُجرَّد هنا)؛
    // Service-Worker-Allowed يبقي التشغيل المستقل من الجذر ممكنًا.
    // no-store صريح: قواعد كاش وسيطة كانت تفرض max-age=14400 على sw.js.
    res.setHeader('service-worker-allowed', '/');
    res.setHeader('cdn-cache-control', 'no-store');
    res.setHeader('cloudflare-cdn-cache-control', 'no-store');
    sendFrontendFile(res, 'sw.js',
      'text/javascript; charset=utf-8',
      'no-store, no-cache, must-revalidate');
  });
  app.get('/favicon.ico', (req, res) =>
    sendFrontendFile(res, path.join('icons', 'favicon-32.png'),
      'image/png', 'public, max-age=86400'));
  const ICON_NAME_RE = /^[a-z0-9][a-z0-9-]*\.png$/i;
  function sendIcon(req, res) {
    if (!ICON_NAME_RE.test(req.params.name)) {
      return err(res, 404, 'not_found', 'الأيقونة غير موجودة.');
    }
    sendFrontendFile(res, path.join('icons', req.params.name),
      'image/png', 'public, max-age=86400');
  }
  app.get('/icons/:name', sendIcon);
  app.get('/app/icons/:name', sendIcon);
  app.get('/favicon.png', (req, res) =>
    sendFrontendFile(res, path.join('icons', 'favicon-32.png'),
      'image/png', 'public, max-age=86400'));
  /* هوية Musashi: أصول الصورة (شعار/OG/عرض) بجانب الواجهة */
  const ASSET_NAME_RE = /^[a-z0-9][a-z0-9-]*\.(?:jpg|png|webp)$/i;
  function sendAsset(req, res) {
    if (!ASSET_NAME_RE.test(req.params.name)) {
      return err(res, 404, 'not_found', 'الأصل غير موجود.');
    }
    const type = /\.png$/i.test(req.params.name) ? 'image/png'
      : /\.webp$/i.test(req.params.name) ? 'image/webp' : 'image/jpeg';
    sendFrontendFile(res, path.join('assets', req.params.name),
      type, 'public, max-age=86400');
  }
  app.get('/assets/:name', sendAsset);
  app.get('/app/assets/:name', sendAsset);

  /* بطاقة المطوّر (8.1.0): مفتاح البحث وروابط التواصل من بيئة
   * السيرفر فقط — لا قيم مخترعة في الكود. غير المضبوط يعود
   * null/فارغًا فتخفيه الواجهة بصدق. */
  app.get('/api/developer-card', (req, res) => {
    const link = (name) => {
      const v = String(process.env[name] || '').trim();
      return /^https:\/\//i.test(v) ? v : '';
    };
    res.json({
      name: 'Musashi',
      searchKey: String(process.env.DEVELOPER_SEARCH_KEY || '').trim() || null,
      links: {
        discord: link('DEVELOPER_LINK_DISCORD'),
        whatsapp: link('DEVELOPER_LINK_WHATSAPP'),
        telegram: link('DEVELOPER_LINK_TELEGRAM'),
        github: link('DEVELOPER_LINK_GITHUB'),
        instagram: link('DEVELOPER_LINK_INSTAGRAM'),
      },
    });
  });

  /* ---------- 8.2.0: رسائل مهمة (إعلانات المشرف) ----------
   * قائمة عامة للقراءة، والإنشاء/الحذف للمشرف فقط. الصورة اختيارية:
   * رابط http/https يملك المشرف حق استخدامه أو رفع data URL يُتحقق
   * منه بنفس أدوات صور الكتالوج ويُحفظ في uploads/. لا بذرة وهمية:
   * جدول فارغ = قائمة فارغة صادقة في الواجهة. */
  const serializeAnnouncement = (row) => ({
    id: row.id, title: row.title, body: row.body,
    imageUrl: row.image_url || null,
    createdAt: row.created_at, updatedAt: row.updated_at,
  });
  app.get('/api/announcements', (req, res) => {
    const rows = db.prepare(
      'SELECT * FROM announcements ORDER BY created_at DESC LIMIT 50').all();
    res.json({ announcements: rows.map(serializeAnnouncement) });
  });
  app.post('/api/admin/announcements', requireAuth, requireAdmin, (req, res) => {
    const body = req.body || {};
    const title = String(body.title || '').trim().slice(0, 160);
    const text = String(body.body || '').trim().slice(0, 4000);
    if (!title || !text) {
      return err(res, 400, 'invalid_announcement',
        'العنوان والنص مطلوبان للرسالة المهمة.');
    }
    let imageUrl = null;
    let imageFile = null;
    if (body.imageDataUrl != null) {
      const decoded = catalogLib.decodeImageUpload(
        body.imageDataUrl, catalogLib.maxCoverBytes());
      if (decoded.error) return err(res, 400, decoded.error, decoded.detail);
      imageFile = catalogLib.saveUpload(uploadsDir, decoded);
      imageUrl = '/uploads/' + imageFile;
    } else if (body.imageUrl != null && String(body.imageUrl).trim()) {
      imageUrl = String(body.imageUrl).trim();
      if (!catalogLib.isValidImageUrl(imageUrl)) {
        return err(res, 400, 'invalid_image_url',
          'رابط صورة الرسالة يجب أن يكون http/https صالحًا تملك حق استخدامه.');
      }
    }
    const id = newId('ann-');
    const ts = now();
    db.prepare(`INSERT INTO announcements
      (id, title, body, image_url, image_file, created_by,
       created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`)
      .run(id, title, text, imageUrl, imageFile, req.user.id, ts, ts);
    const row = db.prepare('SELECT * FROM announcements WHERE id = ?').get(id);
    res.status(201).json({ announcement: serializeAnnouncement(row) });
  });
  app.delete('/api/admin/announcements/:id',
    requireAuth, requireAdmin, (req, res) => {
      const row = db.prepare('SELECT * FROM announcements WHERE id = ?')
        .get(req.params.id);
      if (!row) return err(res, 404, 'not_found', 'الرسالة غير موجودة.');
      db.prepare('DELETE FROM announcements WHERE id = ?').run(row.id);
      if (row.image_file) catalogLib.deleteUpload(uploadsDir, row.image_file);
      res.json({ ok: true });
    });

  app.get('/api/openapi.json', (req, res) => {
    try {
      const spec = JSON.parse(fs.readFileSync(path.join(__dirname, 'openapi.json'), 'utf8'));
      res.json(spec);
    } catch (e) {
      err(res, 500, 'openapi_missing', 'ملف openapi.json غير موجود بجانب السيرفر.');
    }
  });

  app.get('/api/sources', (req, res) => res.json({ sources: listSources() }));

  /* ----- كتالوج مصادر بعيد (تعريفات JSON فقط) -----
   * الجلب الخادمي مسموح فقط من raw.githubusercontent.com (HTTPS)،
   * مع كاش TTL وإعادة محاولة واحتياط آخر كاش وحد معدل لكل IP.
   * لا توجد نقطة بروكسي عامة: أي رابط/ترويسات من العميل لا تُمرَّر
   * لأي موقع مانجا، وفحص الصحة لجذر baseUrl المعرّف في الكتالوج
   * فقط مع حظر العناوين الخاصة والتحويلات إليها. */
  const remoteCatalog = sourceCatalog.createRemoteCatalog(
    (options && options.sourceCatalog) || {});
  const catalogRate = new Map();
  function catalogRateLimited(ip) {
    const limit = Math.max(1,
      Number(process.env.SOURCE_CATALOG_RATE_PER_MIN) || 30);
    const nowMs = Date.now();
    const hits = (catalogRate.get(ip) || [])
      .filter((t) => nowMs - t < 60000);
    hits.push(nowMs);
    catalogRate.set(ip, hits);
    return hits.length > limit;
  }
  app.get('/api/sources/catalog', async (req, res) => {
    if (catalogRateLimited(req.ip)) {
      return err(res, 429, 'rate_limited', 'طلبات كتالوج كثيرة، انتظر قليلًا.');
    }
    const url = req.query.url || process.env.SOURCE_CATALOG_URL || '';
    try {
      const out = await remoteCatalog.refresh(url, req.query.force === '1');
      res.json({ sources: out.sources, diagnostics: out.diagnostics,
        fetchedAt: out.fetchedAt, cached: !!out.cached,
        stale: !!out.stale, error: out.error || null,
        isDefault: !!out.isDefault,
        ttlMs: sourceCatalog.DEFAULT_TTL_MS });
    } catch (e) {
      err(res, e.httpStatus || 503, e.code || 'catalog_fetch_failed',
        e.message || 'تعذّر جلب كتالوج المصادر.');
    }
  });
  app.get('/api/sources/catalog/state', (req, res) => {
    res.json(remoteCatalog.state());
  });
  app.post('/api/sources/catalog/health', async (req, res) => {
    if (catalogRateLimited(req.ip)) {
      return err(res, 429, 'rate_limited', 'طلبات فحص كثيرة، انتظر قليلًا.');
    }
    const body = req.body || {};
    const url = body.url || process.env.SOURCE_CATALOG_URL || '';
    try {
      const out = await remoteCatalog.refresh(url, !!body.force);
      const def = out.sources.find((x) => x.id === body.id);
      if (!def) {
        return err(res, 404, 'unknown_source',
          'لا يوجد تعريف بهذا المعرّف في كتالوج المصادر.');
      }
      /* فحص صحة فقط لجذر baseUrl المعرّف — بلا ترويسات من التعريف
         أو العميل، وبلا قراءة/تحليل أي محتوى. */
      const health = await sourceCatalog.probeHealth(def,
        (options && options.sourceCatalog) || {});
      res.json({ ...health,
        statusAr: sourceCatalog.STATUS_AR[health.status] || health.status });
    } catch (e) {
      if (e && e.retryable) {
        return res.json({ id: body.id || null, ok: false, status: 'down',
          statusAr: sourceCatalog.STATUS_AR.down, httpStatus: e.httpStatus || null,
          detail: 'تعذّر الاتصال بالمصدر: ' + e.message,
          reason: sourceCatalog.UNLICENSED_MSG });
      }
      err(res, e.httpStatus || 503, e.code || 'catalog_health_failed',
        e.message || 'تعذّر فحص صحة المصدر.');
    }
  });
  /* لا بروكسي عام أبدًا — رفض صريح لأي محاولة تمرير رابط/ترويسات */
  app.all(['/api/proxy', '/api/proxy/*', '/api/sources/proxy',
    '/api/sources/proxy/*'], (req, res) => {
    err(res, 403, 'proxy_forbidden',
      'لا توجد نقطة بروكسي: لا يُجلب محتوى من مواقع مانجا خارجية.');
  });

  app.get('/api/sources/:id/health', async (req, res) => {
    const adapter = REGISTRY[req.params.id];
    if (!adapter) {
      return err(res, 404, 'unknown_source',
        'لا يوجد مصدر بالمعرّف «' + req.params.id + '». راجع GET /api/sources.');
    }
    const result = await adapter.healthCheck(req.query.force === '1');
    res.json(result);
  });

  /* ---------- أسماء المستخدمين (توافق المرحلة 1 + حسابات) ---------- */
  app.get('/api/usernames/:name/check', optionalAuth, (req, res) => {
    if (usernameCheckRateLimited(req.ip)) {
      return err(res, 429, 'rate_limited',
        'فحوص اسم كثيرة، انتظر قليلًا ثم تابع الكتابة.');
    }
    const result = usernameState(req.params.name, req.user && req.user.id);
    if (!result.valid) {
      return res.status(400).json({ ...result, error: 'invalid_username',
        detail: USERNAME_DETAIL });
    }
    res.json({ username: result.username, valid: true, available: result.available });
  });

  /*
   * حجز اسم مستخدم: مصادقة موثّقة البريد شرط (requireAuth لا
   * يقبل إلا جلسة حساب مفعّل)، والحجز لاسم صاحب الحساب نفسه
   * فقط — تأكيد idempotent لملكيته. كان بلا مصادقة وبـ ownerId
   * حر من العميل فاستطاع أي غريب حجز أي اسم للأبد ومنع صاحبه
   * من التسجيل؛ وحتى بمصادقة، حجز أسماء الغير احتكار أسماء.
   * تغيير الاسم الفعلي عبر PATCH /api/me/profile. الواجهة لا
   * تستخدم هذه النقطة أصلًا (فحص التوفر فقط).
   */
  app.post('/api/usernames/claim', requireAuth, (req, res) => {
    const username = normalizeUsername(req.body && req.body.username);
    const owner = req.user.id;
    if (!USERNAME_RE.test(username)) {
      return err(res, 400, 'invalid_username',
        USERNAME_DETAIL);
    }
    if (username !== req.user.username) {
      return err(res, 403, 'claim_own_username_only',
        'لا يمكن حجز اسم غير اسم حسابك؛ لتغيير اسمك استخدم تعديل الملف.');
    }
    const existingUser = userByUsername(username);
    if (existingUser) {
      if (existingUser.id === owner) {
        return res.json({ ok: true, username, claimed: true, alreadyYours: true });
      }
      return err(res, 409, 'username_taken',
        'اسم المستخدم «' + username + '» مأخوذ من شخص آخر.');
    }
    const claim = db.prepare('SELECT * FROM username_claims WHERE username = ?').get(username);
    if (claim) {
      if (claim.owner_id === owner) {
        return res.json({ ok: true, username, claimed: true, alreadyYours: true });
      }
      return err(res, 409, 'username_taken',
        'اسم المستخدم «' + username + '» مأخوذ من شخص آخر.');
    }
    db.prepare('INSERT INTO username_claims (username, owner_id, claimed_at) VALUES (?, ?, ?)')
      .run(username, owner, now());
    res.status(201).json({ ok: true, username, claimed: true, alreadyYours: false });
  });

  /* ---------- الحسابات (المرحلة أ: حساب سحابي) ----------
   * التسجيل ينشئ حسابًا غير مفعّل ويرسل رمز تحقق للبريد؛ لا جلسة
   * ولا دخول قبل التحقق. التحقق الناجح يفعّل ويصدر جلسة فورًا. */
  app.post('/api/auth/register', async (req, res) => {
    const email = normalizeEmail(req.body && req.body.email);
    const username = normalizeUsername(req.body && req.body.username);
    const password = String((req.body && req.body.password) || '');
    const displayName = String((req.body && req.body.displayName) || '').trim().slice(0, 40);
    const gender = String((req.body && req.body.gender) || '').trim();
    const birth = String((req.body && req.body.birth) || '').trim();
    const key = req.ip + ':' + email;
    if (authRateLimited(key)) return err(res, 429, 'rate_limited', 'محاولات كثيرة، انتظر قليلًا.');
    noteAuthAttempt(key);
    if (!EMAIL_RE.test(email)) return err(res, 400, 'invalid_email', 'بريد إلكتروني غير صالح.');
    if (!USERNAME_RE.test(username)) {
      return err(res, 400, 'invalid_username', USERNAME_DETAIL);
    }
    if (weakPassword(res, password)) return;
    if (!validGender(gender)) {
      return err(res, 400, 'invalid_gender', 'اختر الجنس (ذكر أو أنثى).');
    }
    const bErr = birthError(birth);
    if (bErr) return err(res, 400, bErr.error, bErr.detail);
    purgeStaleUnverified();
    const existingEmail = userByEmail(email);
    if (existingEmail) {
      return res.status(409).json({
        error: 'email_taken', detail: 'هذا البريد مسجّل أصلًا.',
        verificationRequired: !existingEmail.email_verified_at,
        email,
      });
    }
    const state = usernameState(username, null);
    if (!state.available) {
      return err(res, 409, 'username_taken', 'اسم المستخدم «' + username + '» مأخوذ من شخص آخر.');
    }
    /* لا مشرف لأول مسجّل: ADMIN_EMAIL أو رمز إعداد صريح فقط */
    const role = registrationRole(email, req.body);
    const user = {
      id: newId('u-'), email, username,
      display_name: displayName || username,
      password_hash: await hashPassword(password), role,
      gender, birth,
      avatar_grad: [...username].reduce((a, c) => a + c.charCodeAt(0), 0) % 8,
      created_at: now(), updated_at: now(),
    };
    try {
      db.exec('BEGIN');
      db.prepare(`INSERT INTO users (id, email, username, display_name, password_hash,
        role, gender, birth, avatar_grad, email_verified_at, created_at, updated_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, NULL, ?, ?)`)
        .run(user.id, user.email, user.username, user.display_name,
          user.password_hash, user.role, user.gender, user.birth,
          user.avatar_grad, user.created_at, user.updated_at);
      db.prepare('INSERT OR REPLACE INTO username_claims (username, owner_id, claimed_at) VALUES (?, ?, ?)')
        .run(username, user.id, now());
      db.exec('COMMIT');
    } catch (e) {
      try { db.exec('ROLLBACK'); } catch (_) { /* لا معاملة */ }
      return err(res, 409, 'conflict', 'البريد أو اسم المستخدم مأخوذ.');
    }
    const created = userById(user.id);
    const code = issueVerificationCode(created);
    const out = {
      ok: true, verificationRequired: true, email,
      user: publicUser(created),
      codeTtlMinutes: verifyTtlMin(),
      resendAfterSec: verifyResendCooldownSec(),
      detail: 'أُنشئ الحساب. أدخل رمز التحقق المرسل إلى بريدك لتفعيله.',
    };
    await deliverVerificationCode(created, code, out);
    res.status(201).json(out);
  });

  app.post('/api/auth/verify-email', async (req, res) => {
    const email = normalizeEmail(req.body && req.body.email);
    const code = String((req.body && req.body.code) || '').trim();
    const key = req.ip + ':verify:' + email;
    if (authRateLimited(key)) return err(res, 429, 'rate_limited', 'محاولات كثيرة، انتظر قليلًا.');
    noteAuthAttempt(key);
    const user = EMAIL_RE.test(email) ? userByEmail(email) : null;
    if (!user) {
      return err(res, 400, 'invalid_code', 'رمز التحقق غير صحيح.');
    }
    if (user.email_verified_at) {
      return err(res, 409, 'email_already_verified',
        'هذا البريد مفعّل أصلًا. سجّل الدخول.');
    }
    const row = db.prepare(`SELECT * FROM email_verifications
      WHERE user_id = ? AND used_at IS NULL
      ORDER BY created_at DESC LIMIT 1`).get(user.id);
    if (!row) {
      return err(res, 400, 'code_expired',
        'لا يوجد رمز تحقق نشط. اطلب إعادة إرسال رمز جديد.');
    }
    if (row.expires_at <= now()) {
      db.prepare('UPDATE email_verifications SET used_at = ? WHERE id = ?')
        .run(now(), row.id);
      return err(res, 400, 'code_expired',
        'انتهت صلاحية رمز التحقق. اطلب إعادة إرسال رمز جديد.');
    }
    if (row.attempts >= verifyMaxAttempts()) {
      return err(res, 429, 'too_many_attempts',
        'محاولات إدخال كثيرة لهذا الرمز. اطلب رمزًا جديدًا.');
    }
    const given = hmacHex(db, user.id + ':' + code);
    if (!/^\d{6}$/.test(code) || !timingSafeEqualHex(given, row.code_hash)) {
      const attempts = row.attempts + 1;
      db.prepare('UPDATE email_verifications SET attempts = ? WHERE id = ?')
        .run(attempts, row.id);
      const attemptsLeft = Math.max(0, verifyMaxAttempts() - attempts);
      if (attemptsLeft === 0) {
        db.prepare('UPDATE email_verifications SET used_at = ? WHERE id = ?')
          .run(now(), row.id);
        return res.status(429).json({
          error: 'too_many_attempts', attemptsLeft: 0,
          detail: 'محاولات إدخال كثيرة لهذا الرمز. اطلب رمزًا جديدًا.',
        });
      }
      return res.status(400).json({
        error: 'invalid_code', attemptsLeft,
        detail: 'رمز التحقق غير صحيح. تبقّى ' + attemptsLeft + ' محاولة.',
      });
    }
    db.exec('BEGIN');
    try {
      db.prepare('UPDATE users SET email_verified_at = ?, updated_at = ? WHERE id = ?')
        .run(now(), now(), user.id);
      db.prepare('UPDATE email_verifications SET used_at = ? WHERE id = ?')
        .run(now(), row.id);
      db.exec('COMMIT');
    } catch (e) {
      try { db.exec('ROLLBACK'); } catch (_) { /* لا معاملة */ }
      throw e;
    }
    const verified = userById(user.id);
    const session = issueSession(verified);
    res.json({ ok: true, user: publicUser(verified), ...session });
  });

  app.post('/api/auth/resend-verification', async (req, res) => {
    const email = normalizeEmail(req.body && req.body.email);
    const key = req.ip + ':resend:' + email;
    if (authRateLimited(key)) return err(res, 429, 'rate_limited', 'محاولات كثيرة، انتظر قليلًا.');
    noteAuthAttempt(key);
    /* رد عام لا يكشف وجود الحساب؛ الاستثناء الوحيد مهلة إعادة
     * الإرسال/حدها لحساب غير مفعّل فعليًا حتى تعمل الواجهة بصدق. */
    const out = {
      ok: true, resendAfterSec: verifyResendCooldownSec(),
      detail: 'إن كان البريد مسجّلًا وغير مفعّل فسيصلك رمز تحقق جديد.',
    };
    const user = EMAIL_RE.test(email) ? userByEmail(email) : null;
    if (user && !user.email_verified_at) {
      const last = db.prepare(`SELECT * FROM email_verifications
        WHERE user_id = ? ORDER BY created_at DESC LIMIT 1`).get(user.id);
      const cooldownMs = verifyResendCooldownSec() * 1000;
      if (last && cooldownMs > 0 && now() - last.created_at < cooldownMs) {
        return res.status(429).json({
          error: 'resend_too_soon',
          retryAfterSec: Math.ceil((cooldownMs - (now() - last.created_at)) / 1000),
          detail: 'انتظر قليلًا قبل طلب رمز تحقق جديد.',
        });
      }
      const sentLastHour = db.prepare(`SELECT COUNT(*) AS c
        FROM email_verifications WHERE user_id = ? AND created_at > ?`)
        .get(user.id, now() - 60 * 60 * 1000).c;
      if (sentLastHour >= verifyResendMaxPerHour()) {
        return err(res, 429, 'resend_limit',
          'طلبت رموز تحقق كثيرة. حاول بعد ساعة.');
      }
      const code = issueVerificationCode(user);
      await deliverVerificationCode(user, code, out);
    }
    res.json(out);
  });

  app.post('/api/auth/login', async (req, res) => {
    const identifier = String((req.body && (req.body.email || req.body.identifier)) || '')
      .trim().toLowerCase();
    const password = String((req.body && req.body.password) || '');
    const key = req.ip + ':' + identifier;
    if (authRateLimited(key)) return err(res, 429, 'rate_limited', 'محاولات كثيرة، انتظر قليلًا.');
    noteAuthAttempt(key);
    const user = identifier.includes('@')
      ? userByEmail(identifier) : userByUsername(identifier);
    /* قفل تصاعدي لكل حساب (أو معرّف مُدخل) ولكل IP */
    const lockKeys = ['ip:' + req.ip,
      'acct:' + (user ? user.id : identifier)];
    const retryAfterSec = loginLockState(lockKeys);
    if (retryAfterSec > 0) {
      return res.status(429).json({
        error: 'login_locked', retryAfterSec,
        detail: 'محاولات دخول فاشلة كثيرة. حاول بعد ' +
          retryAfterSec + ' ثانية.',
      });
    }
    /* تحقق دائمًا (حتى بلا مستخدم) حتى لا يتسرّب وجود الحساب من التوقيت */
    const ok = await verifyPassword(password,
      user ? user.password_hash : 'scrypt$65536$8$1$AAAAAAAAAAAAAAAAAAAAAA==$' +
        'AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA==');
    if (!user || !ok) {
      noteLoginFailure(lockKeys);
      return err(res, 401, 'invalid_credentials', 'البريد/اسم المستخدم أو كلمة المرور غير صحيحة.');
    }
    clearLoginFailures(lockKeys);
    if (!user.email_verified_at) {
      return res.status(403).json({
        error: 'email_not_verified', verificationRequired: true,
        email: user.email,
        detail: 'حسابك غير مفعّل بعد. أدخل رمز التحقق المرسل إلى ' +
          'بريدك، أو اطلب إعادة إرساله.',
      });
    }
    const session = issueSession(user);
    res.json({ user: publicUser(user), ...session });
  });

  app.post('/api/auth/logout', requireAuth, (req, res) => {
    const payload = verifyJwt(db, String(req.headers.authorization || '').slice(7));
    if (payload) {
      db.prepare('UPDATE sessions SET revoked_at = ? WHERE id = ?').run(now(), payload.sid);
    }
    res.json({ ok: true });
  });

  app.get('/api/auth/me', requireAuth, (req, res) => {
    res.json({ user: publicUser(req.user) });
  });

  /* حذف الحساب نهائيًا (الصفحات القانونية): مصادقة + تأكيد كلمة
   * المرور. أغلب الجداول المرتبطة ON DELETE CASCADE (جلسات، رموز
   * تحقق/استرداد، مزامنة/قوائم، تعليقات وإعجاباتها وبلاغاتها،
   * توصيات وأصواتها، Push، قراءة/إكمال، اشتراكات أعمال، إشعاراته).
   * ما لا cascade له يُنظَّف صراحة داخل نفس المعاملة قبل حذف
   * المستخدم: حجز اسم المستخدم (يتحرر)، عدّاد قفل الدخول، إشعارات
   * الآخرين عن تفاعله (فيها اسمه)، مرجع بلاغات الصفحات، ونسبة
   * أعمال الكتالوج (المحتوى المرخّص نفسه يبقى بلا منشئ). ردود
   * الآخرين على تعليقاته تُحذف معها بطبيعة FK التعليقات. */
  app.post('/api/auth/delete-account', requireAuth, async (req, res) => {
    const user = req.user;
    const password = String((req.body && req.body.password) || '');
    if (!password) {
      return err(res, 400, 'password_required',
        'أدخل كلمة مرور حسابك لتأكيد الحذف.');
    }
    const lockKeys = ['acct:' + user.id];
    const retryAfterSec = loginLockState(lockKeys);
    if (retryAfterSec > 0) {
      return res.status(429).json({
        error: 'login_locked', retryAfterSec,
        detail: 'محاولات فاشلة كثيرة. حاول بعد ' + retryAfterSec + ' ثانية.',
      });
    }
    const ok = await verifyPassword(password, user.password_hash);
    if (!ok) {
      noteLoginFailure(lockKeys);
      return err(res, 401, 'invalid_password',
        'كلمة المرور غير صحيحة. لم يُحذف حسابك.');
    }
    db.exec('BEGIN');
    try {
      db.prepare('DELETE FROM username_claims WHERE owner_id = ?')
        .run(user.id);
      db.prepare('DELETE FROM login_failures WHERE key = ?')
        .run('acct:' + user.id);
      db.prepare('DELETE FROM notifications WHERE actor_id = ?')
        .run(user.id);
      db.prepare("UPDATE page_reports SET reporter_key = 'deleted-user' " +
        'WHERE reporter_user_id = ?').run(user.id);
      db.prepare('UPDATE catalog_works SET created_by = NULL ' +
        'WHERE created_by = ?').run(user.id);
      db.prepare('DELETE FROM users WHERE id = ?').run(user.id);
      db.exec('COMMIT');
    } catch (e) {
      try { db.exec('ROLLBACK'); } catch (_) { /* لا معاملة */ }
      throw e;
    }
    res.json({ ok: true, detail: 'حُذف حسابك وبياناتك المرتبطة به نهائيًا.' });
  });

  app.post('/api/auth/forgot', async (req, res) => {
    const email = normalizeEmail(req.body && req.body.email);
    const key = req.ip + ':forgot:' + email;
    if (authRateLimited(key)) return err(res, 429, 'rate_limited', 'محاولات كثيرة، انتظر قليلًا.');
    noteAuthAttempt(key);
    /* الرد واحد دائمًا حتى لا يتسرّب وجود الحساب */
    const out = { ok: true, detail: 'إن كان البريد مسجّلًا فسيصلك رمز استعادة صالح لساعة.' };
    const user = EMAIL_RE.test(email) ? userByEmail(email) : null;
    if (user) {
      const id = newId('r-');
      const secret = randomToken(32);
      db.prepare(`INSERT INTO password_resets (id, user_id, token_hash, created_at, expires_at)
        VALUES (?, ?, ?, ?, ?)`).run(id, user.id, sha256Hex(secret), now(), now() + RESET_TTL_MS);
      const token = id + '.' + secret;
      try {
        const sent = await mailer.sendResetEmail(email, token);
        if (!sent.sent) {
          if (mailer.isDevFallback()) {
            console.log('[auth][dev] رمز استعادة ' + email + ': ' + token);
            out.devToken = token;
            out.detail = 'وضع تطوير: لا SMTP مضبوط، الرمز في devToken (يظهر فقط عند NODE_ENV=development/test).';
          } else {
            console.warn('[auth] SMTP غير مضبوط/ناقص (HOST+USER+PASS): لم يُرسل رمز استعادة (لا يُسرَّب في الرد).');
          }
        }
      } catch (e) {
        console.warn('[auth] فشل إرسال بريد الاستعادة:', e.message);
        if (mailer.isDevFallback()) out.devToken = token;
      }
    }
    res.json(out);
  });

  app.post('/api/auth/reset', async (req, res) => {
    const token = String((req.body && req.body.token) || '');
    const password = String((req.body && req.body.newPassword) || '');
    if (weakPassword(res, password)) return;
    const dot = token.indexOf('.');
    if (dot < 1) return err(res, 400, 'invalid_token', 'رمز الاستعادة غير صالح.');
    const id = token.slice(0, dot);
    const secret = token.slice(dot + 1);
    const row = db.prepare('SELECT * FROM password_resets WHERE id = ?').get(id);
    if (!row || row.used_at || row.expires_at <= now() ||
        !timingSafeEqualHex(row.token_hash, sha256Hex(secret))) {
      return err(res, 400, 'invalid_token', 'رمز الاستعادة غير صالح أو منتهي الصلاحية.');
    }
    const hash = await hashPassword(password);
    db.exec('BEGIN');
    try {
      db.prepare('UPDATE users SET password_hash = ?, updated_at = ? WHERE id = ?')
        .run(hash, now(), row.user_id);
      db.prepare('UPDATE password_resets SET used_at = ? WHERE id = ?').run(now(), id);
      /* إلغاء كل الجلسات بعد تغيير كلمة المرور */
      db.prepare('UPDATE sessions SET revoked_at = ? WHERE user_id = ? AND revoked_at IS NULL')
        .run(now(), row.user_id);
      db.exec('COMMIT');
    } catch (e) {
      try { db.exec('ROLLBACK'); } catch (_) { /* لا معاملة */ }
      throw e;
    }
    res.json({ ok: true, detail: 'تم تغيير كلمة المرور. سجّل الدخول من جديد.' });
  });

  app.patch('/api/me/profile', requireAuth, (req, res) => {
    const body = req.body || {};
    const user = req.user;
    const fields = {};
    if (body.displayName != null) {
      const name = String(body.displayName).trim().slice(0, 40);
      if (!name) return err(res, 400, 'invalid_name', 'الاسم المعروض مطلوب.');
      fields.display_name = name;
    }
    if (body.username != null) {
      const username = normalizeUsername(body.username);
      if (!USERNAME_RE.test(username)) {
        return err(res, 400, 'invalid_username',
          USERNAME_DETAIL);
      }
      if (username !== user.username) {
        const state = usernameState(username, user.id);
        if (!state.available) {
          return err(res, 409, 'username_taken', 'اسم المستخدم «' + username + '» مأخوذ من شخص آخر.');
        }
        fields.username = username;
      }
    }
    if (body.bio != null) fields.bio = String(body.bio).slice(0, 300);
    if (body.gender != null) {
      const gender = String(body.gender).trim();
      if (gender !== '' && !validGender(gender)) {
        return err(res, 400, 'invalid_gender', 'اختر الجنس (ذكر أو أنثى).');
      }
      fields.gender = gender;
    }
    if (body.birth != null) {
      const birth = String(body.birth).trim();
      if (birth !== '') {
        const bErr = birthError(birth);
        if (bErr) return err(res, 400, bErr.error, bErr.detail);
      }
      fields.birth = birth;
    }
    if (body.avatarGrad != null) {
      const g = strictNumInt(body.avatarGrad, 0, 7);
      if (g == null) return err(res, 400, 'invalid_grad', 'avatarGrad عدد صحيح من 0 إلى 7.');
      fields.avatar_grad = g;
    }
    if (body.coverGrad != null) {
      const g = strictNumInt(body.coverGrad, 0, 7);
      if (g == null) return err(res, 400, 'invalid_grad', 'coverGrad عدد صحيح من 0 إلى 7.');
      fields.cover_grad = g;
    }
    if (body.privacy != null && typeof body.privacy === 'object') {
      /* دمج جزئي: حقل غائب يبقى كما هو، لا يُصفَّر ضمنيًا */
      const cur = privacyOf(user);
      fields.privacy_json = JSON.stringify({
        showEmail: body.privacy.showEmail != null
          ? !!body.privacy.showEmail : cur.showEmail,
        showLibrary: body.privacy.showLibrary != null
          ? !!body.privacy.showLibrary : cur.showLibrary,
        showComments: body.privacy.showComments != null
          ? !!body.privacy.showComments : cur.showComments,
      });
    }
    if (body.notificationSettings != null &&
        typeof body.notificationSettings === 'object') {
      const cur = notificationSettingsOf(user);
      fields.notification_settings_json = JSON.stringify({
        chapters: body.notificationSettings.chapters != null
          ? !!body.notificationSettings.chapters : cur.chapters,
        interactions: body.notificationSettings.interactions != null
          ? !!body.notificationSettings.interactions : cur.interactions,
      });
    }
    db.exec('BEGIN');
    try {
      if (fields.username) {
        db.prepare('DELETE FROM username_claims WHERE username = ? AND owner_id = ?')
          .run(user.username, user.id);
        db.prepare('INSERT OR REPLACE INTO username_claims (username, owner_id, claimed_at) VALUES (?, ?, ?)')
          .run(fields.username, user.id, now());
      }
      const keys = Object.keys(fields);
      if (keys.length) {
        db.prepare('UPDATE users SET ' + keys.map((k) => k + ' = ?').join(', ') +
          ', updated_at = ? WHERE id = ?')
          .run(...keys.map((k) => fields[k]), now(), user.id);
      }
      db.exec('COMMIT');
    } catch (e) {
      try { db.exec('ROLLBACK'); } catch (_) { /* لا معاملة */ }
      return err(res, 409, 'conflict', 'تعذّر حفظ الملف (ربما الاسم مأخوذ).');
    }
    res.json({ user: publicUser(userById(user.id)) });
  });

  /* ---------- المزامنة: آخر تحديث يفوز لكل سجل ---------- */
  function applyProfileRecord(user, data) {
    if (!data || typeof data !== 'object') return;
    const fields = {};
    if (typeof data.name === 'string' && data.name.trim()) {
      fields.display_name = data.name.trim().slice(0, 40);
    }
    if (typeof data.bio === 'string') fields.bio = data.bio.slice(0, 300);
    if (typeof data.gender === 'string' &&
        (data.gender === '' || validGender(data.gender))) {
      fields.gender = data.gender;
    }
    if (typeof data.birth === 'string' &&
        (data.birth === '' || !birthError(data.birth))) {
      fields.birth = data.birth;
    }
    const grad = (v) => strictNumInt(v, 0, 7);
    if (data.avatarGrad != null && grad(data.avatarGrad) != null) {
      fields.avatar_grad = grad(data.avatarGrad);
    }
    if (data.coverGrad != null && grad(data.coverGrad) != null) {
      fields.cover_grad = grad(data.coverGrad);
    }
    if (data.privacy && typeof data.privacy === 'object') {
      const cur = privacyOf(user);
      fields.privacy_json = JSON.stringify({
        showEmail: data.privacy.showEmail != null
          ? !!data.privacy.showEmail : cur.showEmail,
        showLibrary: data.privacy.showLibrary != null
          ? !!data.privacy.showLibrary : cur.showLibrary,
        showComments: data.privacy.showComments != null
          ? !!data.privacy.showComments : cur.showComments,
      });
    }
    const keys = Object.keys(fields);
    if (keys.length) {
      db.prepare('UPDATE users SET ' + keys.map((k) => k + ' = ?').join(', ') +
        ', updated_at = ? WHERE id = ?')
        .run(...keys.map((k) => fields[k]), now(), user.id);
    }
  }

  app.post('/api/sync/push', requireAuth, (req, res) => {
    const records = req.body && req.body.records;
    if (!Array.isArray(records) || records.length > 1000) {
      return err(res, 400, 'invalid_records', 'records مصفوفة (حتى 1000 سجل) مطلوبة.');
    }
    const applied = [];
    const conflicts = [];
    db.exec('BEGIN');
    try {
      for (const rec of records) {
        /* updatedAt طابع جهاز: عدد صحيح غير سالب ولا يتجاوز وقت
           السيرفر بأكثر من 24 ساعة (انحراف ساعة معقول) — طابع
           مستقبلي ضخم كان يسمّم السجل فيفوز للأبد على كل جهاز
           آخر؛ ما بعد الحد يُهمل كسجل فاسد وبقية السجلات تمر.
           سالب/كسري/نصي شاذ يُهمل بالمثل. */
        if (!rec || SYNC_KINDS.indexOf(rec.kind) < 0 ||
            typeof rec.id !== 'string' || !rec.id || rec.id.length > 128 ||
            strictNumInt(rec.updatedAt, 0,
              now() + 24 * 3600 * 1000) == null) {
          continue;
        }
        const recUpdatedAt = rec.updatedAt;
        /* المرحلة ب: سجل المزامنة لا يمنح شارة ولا دورًا ولا رقمًا
           رسميًا أبدًا — تُحذف حقول السلطة من سجل الملف قبل الحفظ
           حتى لا تصل حتى كبيانات لجهاز آخر. سجلا activity/completed
           يُحفظان كحالة جهاز (علامات إكمال محلية) لكنهما لا يدخلان
           في أي إحصائية خادمية: الساعات/الستريك/الإكمال الرسمي من
           نبضات وأحداث موثقة فقط (انظر /api/reading/*). */
        let recData = rec.data == null ? {} : rec.data;
        if (rec.kind === 'profile' && recData &&
            typeof recData === 'object' && !Array.isArray(recData)) {
          recData = Object.assign({}, recData);
          for (const k of ['badges', 'badgeDeveloper', 'badgePremium',
            'developer', 'premium', 'role', 'isAdmin', 'level', 'rank',
            'readSeconds', 'readMinutes', 'hours', 'streak']) {
            delete recData[k];
          }
        }
        const dataJson = JSON.stringify(recData);
        if (dataJson.length > 65536) continue;
        const existing = db.prepare(
          'SELECT * FROM sync_records WHERE user_id = ? AND kind = ? AND record_id = ?')
          .get(req.user.id, rec.kind, rec.id);
        if (existing && existing.updated_at > recUpdatedAt) {
          conflicts.push({
            kind: rec.kind, id: rec.id,
            data: JSON.parse(existing.data_json),
            updatedAt: existing.updated_at, deleted: !!existing.deleted,
          });
          continue;
        }
        if (existing && existing.updated_at === recUpdatedAt &&
            existing.data_json === dataJson && !!existing.deleted === !!rec.deleted) {
          applied.push(rec.kind + ':' + rec.id);
          continue;
        }
        const seq = nextSeq(db);
        db.prepare(`INSERT OR REPLACE INTO sync_records
          (user_id, kind, record_id, data_json, updated_at, deleted, seq)
          VALUES (?, ?, ?, ?, ?, ?, ?)`)
          .run(req.user.id, rec.kind, rec.id, dataJson,
            recUpdatedAt, rec.deleted ? 1 : 0, seq);
        if (rec.kind === 'profile' && !rec.deleted) applyProfileRecord(req.user, recData);
        /* المرحلة ج: مفتاحا الإشعارات العامة في إعدادات الجهاز
           ينعكسان على إعدادات الحساب الخادمية حتى يحترمهما
           إنشاء الإشعارات وPush (مصدر واحد للحقيقة) */
        if (rec.kind === 'settings' && !rec.deleted && recData &&
            recData.settings && typeof recData.settings === 'object') {
          const cur = notificationSettingsOf(userById(req.user.id));
          const next = {
            chapters: recData.settings.notifChapters != null
              ? !!recData.settings.notifChapters : cur.chapters,
            interactions: recData.settings.notifInteractions != null
              ? !!recData.settings.notifInteractions : cur.interactions,
          };
          if (next.chapters !== cur.chapters ||
              next.interactions !== cur.interactions) {
            db.prepare(`UPDATE users SET notification_settings_json = ?,
              updated_at = ? WHERE id = ?`)
              .run(JSON.stringify(next), now(), req.user.id);
          }
        }
        applied.push(rec.kind + ':' + rec.id);
      }
      db.exec('COMMIT');
    } catch (e) {
      try { db.exec('ROLLBACK'); } catch (_) { /* لا معاملة */ }
      throw e;
    }
    const maxSeq = db.prepare(
      'SELECT COALESCE(MAX(seq), 0) AS s FROM sync_records WHERE user_id = ?')
      .get(req.user.id).s;
    res.json({ ok: true, applied, conflicts, serverTime: now(), seq: maxSeq });
  });

  /* ---------- مكتبة الحساب عبر API مخصص (نفس سجلات المزامنة) ---------- */
  const LIBRARY_ID_RE = /^[a-z0-9][a-z0-9_.:-]{0,127}$/i;
  function requireLibraryId(res, id) {
    if (!LIBRARY_ID_RE.test(String(id || ''))) {
      err(res, 400, 'invalid_work', 'معرّف غير صالح.');
      return false;
    }
    return true;
  }

  app.get('/api/library', requireAuth, (req, res) => {
    res.json(Object.assign({ ok: true }, libraryLib.librarySnapshot(db, req.user.id)));
  });

  app.put('/api/library/favorites/:workId', requireAuth, (req, res) => {
    if (!requireLibraryId(res, req.params.workId)) return;
    const ts = now();
    libraryLib.writeRecord(db, nextSeq, req.user.id, 'favorite',
      req.params.workId, { workId: req.params.workId }, false, ts);
    res.json({ ok: true, favorite: req.params.workId, updatedAt: ts });
  });

  app.delete('/api/library/favorites/:workId', requireAuth, (req, res) => {
    if (!requireLibraryId(res, req.params.workId)) return;
    const ts = now();
    libraryLib.writeRecord(db, nextSeq, req.user.id, 'favorite',
      req.params.workId, { workId: req.params.workId }, true, ts);
    res.json({ ok: true, removed: req.params.workId, updatedAt: ts });
  });

  app.put('/api/library/progress/:workId', requireAuth, (req, res) => {
    if (!requireLibraryId(res, req.params.workId)) return;
    const body = req.body || {};
    const chapter = strictInt(body.chapter, 1, 100000);
    const page = strictInt(body.page, 1, 100000);
    if (chapter == null || page == null) {
      return err(res, 400, 'invalid_progress', 'الفصل والصفحة مطلوبان.');
    }
    const data = {
      workId: req.params.workId, chapter, page,
      pages: strictInt(body.pages, 1, 100000) || page,
      scrollRatio: typeof body.scrollRatio === 'number' ? body.scrollRatio : 0,
      at: now(),
    };
    libraryLib.writeRecord(db, nextSeq, req.user.id, 'progress',
      req.params.workId, data, false, data.at);
    res.json({ ok: true, progress: data });
  });

  app.post('/api/library/history', requireAuth, (req, res) => {
    const body = req.body || {};
    const workId = String(body.workId || '');
    const chapter = strictInt(body.chapter, 1, 100000);
    if (!requireLibraryId(res, workId)) return;
    if (chapter == null) {
      return err(res, 400, 'invalid_history', 'الفصل مطلوب.');
    }
    const id = String(body.id || (workId + ':' + chapter)).slice(0, 128);
    if (!LIBRARY_ID_RE.test(id)) {
      return err(res, 400, 'invalid_history', 'معرّف السجل غير صالح.');
    }
    const at = now();
    const data = { id, workId, chapter, at };
    libraryLib.writeRecord(db, nextSeq, req.user.id, 'history', id, data, false, at);
    res.status(201).json({ ok: true, entry: data });
  });

  app.get('/api/library/lists', requireAuth, (req, res) => {
    res.json({ lists: libraryLib.librarySnapshot(db, req.user.id).lists });
  });

  app.post('/api/library/lists', requireAuth, (req, res) => {
    const name = String((req.body && req.body.name) || '').trim().slice(0, 80);
    if (!name) return err(res, 400, 'invalid_list', 'اسم القائمة مطلوب.');
    const id = newId('list-');
    const ts = now();
    const data = { id, name, items: [] };
    libraryLib.writeRecord(db, nextSeq, req.user.id, 'list', id, data, false, ts);
    res.status(201).json({ ok: true, list: data });
  });

  app.patch('/api/library/lists/:listId', requireAuth, (req, res) => {
    if (!requireLibraryId(res, req.params.listId)) return;
    const snap = libraryLib.librarySnapshot(db, req.user.id);
    const current = snap.lists.filter((l) => l.id === req.params.listId)[0];
    if (!current) return err(res, 404, 'not_found', 'القائمة غير موجودة.');
    const body = req.body || {};
    const name = body.name != null
      ? String(body.name).trim().slice(0, 80) : current.name;
    if (!name) return err(res, 400, 'invalid_list', 'اسم القائمة مطلوب.');
    let items = current.items;
    if (Array.isArray(body.items)) {
      items = body.items.map(String).filter((x) => LIBRARY_ID_RE.test(x)).slice(0, 500);
    }
    const data = { id: current.id, name, items };
    const ts = now();
    libraryLib.writeRecord(db, nextSeq, req.user.id, 'list', current.id, data, false, ts);
    res.json({ ok: true, list: data });
  });

  app.delete('/api/library/lists/:listId', requireAuth, (req, res) => {
    if (!requireLibraryId(res, req.params.listId)) return;
    const ts = now();
    libraryLib.writeRecord(db, nextSeq, req.user.id, 'list',
      req.params.listId, { id: req.params.listId }, true, ts);
    res.json({ ok: true, removed: req.params.listId });
  });

  app.get('/api/sync/pull', requireAuth, (req, res) => {
    const since = strictInt(req.query.since, 0, Number.MAX_SAFE_INTEGER) || 0;
    const rows = db.prepare(
      'SELECT * FROM sync_records WHERE user_id = ? AND seq > ? ORDER BY seq ASC LIMIT 2000')
      .all(req.user.id, since);
    const records = rows.map((r) => ({
      kind: r.kind, id: r.record_id, data: JSON.parse(r.data_json),
      updatedAt: r.updated_at, deleted: !!r.deleted, seq: r.seq,
    }));
    const seq = records.length ? records[records.length - 1].seq : since;
    res.json({ records, seq, serverTime: now() });
  });

  /* ---------- المرحلة ج: إشعارات داخل الموقع واشتراكات الجرس ----------
   * اشتراك العمل الفعلي للمستخدم المسجّل:
   * - صف جرس enabled=1: مشترك صريح.
   * - صف جرس enabled=0: إلغاء صريح — لا إشعار ولا Push أبدًا،
   *   حتى لو العمل في المفضلة.
   * - لا صف: المفضلة المزامَنة اشتراك ضمني كما كانت في المرحلة 4
   *   (لا حذف ميزة)، والجرس يعرض هذه الحالة الفعلية ويمكنه إلغاؤها.
   * وفوق ذلك إعداد الإشعارات العام للفصول يجب أن يكون مفعّلًا. */
  function bellRow(userId, workId) {
    return db.prepare(`SELECT * FROM work_notification_subscriptions
      WHERE user_id = ? AND work_id = ?`).get(userId, workId) || null;
  }
  function isFavoriteWork(userId, workId) {
    return !!db.prepare(`SELECT 1 AS x FROM sync_records
      WHERE user_id = ? AND kind = 'favorite' AND record_id = ?
        AND deleted = 0`).get(userId, workId);
  }
  function workSubscriptionState(user, workId) {
    if (!user) {
      return { workId, subscribed: false, explicit: false,
        source: 'guest', guest: true };
    }
    const row = bellRow(user.id, workId);
    if (row) {
      return { workId, subscribed: !!row.enabled, explicit: true,
        source: row.enabled ? 'bell' : 'bell-off', guest: false };
    }
    const fav = isFavoriteWork(user.id, workId);
    return { workId, subscribed: fav, explicit: false,
      source: fav ? 'favorite' : 'none', guest: false };
  }
  /* مستخدمون يستحقون إشعار فصل جديد لهذا العمل (قبل فحص إعداد
     الفصول العام): جرس صريح أو مفضلة بلا إلغاء صريح */
  function chapterNotificationUserIds(workId) {
    const ids = new Set();
    for (const r of db.prepare(`SELECT user_id FROM
        work_notification_subscriptions
        WHERE work_id = ? AND enabled = 1`).all(workId)) {
      ids.add(r.user_id);
    }
    const optedOut = new Set(db.prepare(`SELECT user_id FROM
        work_notification_subscriptions
        WHERE work_id = ? AND enabled = 0`).all(workId)
      .map((r) => r.user_id));
    for (const r of db.prepare(`SELECT user_id FROM sync_records
        WHERE kind = 'favorite' AND record_id = ? AND deleted = 0`)
        .all(workId)) {
      if (!optedOut.has(r.user_id)) ids.add(r.user_id);
    }
    return ids;
  }
  /* إنشاء إشعار داخلي واحد مع منع التكرار بمفتاح الحدث.
     يعيد true إن أُنشئ فعلًا. لا يرمي: الإشعار لا يكسر العملية. */
  function createNotification(n) {
    try {
      const info = db.prepare(`INSERT OR IGNORE INTO notifications
        (id, user_id, kind, type, work_id, chapter, comment_id,
         actor_id, data_json, dedupe_key, created_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`)
        .run(newId('nt-'), n.userId, n.kind, n.type,
          n.workId || null, n.chapter != null ? n.chapter : null,
          n.commentId || null, n.actorId || null,
          JSON.stringify(n.data || {}), n.dedupeKey || null, now());
      return info.changes > 0;
    } catch (e) { return false; }
  }
  /* إشعار تفاعل (رد/إعجاب على تعليقي) مع احترام إعداد التفاعلات
     العام، ولا إشعار عن فعل المستخدم نفسه على تعليقه */
  function notifyInteraction(recipientId, type, comment, actor) {
    if (!recipientId || !actor || recipientId === actor.id) return false;
    const recipient = userById(recipientId);
    if (!recipient || !recipient.email_verified_at) return false;
    if (!notificationSettingsOf(recipient).interactions) return false;
    return createNotification({
      userId: recipientId, kind: 'interactions', type,
      workId: comment.work_id, chapter: comment.chapter,
      commentId: comment.id, actorId: actor.id,
      data: {
        actorName: actor.display_name, actorUsername: actor.username,
        /* نص التعليق الأصلي لا يُنسخ هنا: قد يكون سبويلر أو
           يُحذف لاحقًا؛ الواجهة تعرض نوع التفاعل وفاعله فقط */
        spoiler: !!comment.spoiler,
      },
      dedupeKey: type === 'comment_like'
        ? 'like:' + comment.id + ':' + actor.id
        : 'reply:' + comment.id,
    });
  }
  function notificationJson(row) {
    let data = {};
    try { data = JSON.parse(row.data_json || '{}'); } catch (e) { data = {}; }
    const work = row.work_id
      ? db.prepare('SELECT title FROM catalog_works WHERE id = ?')
          .get(row.work_id)
      : null;
    return {
      id: row.id, kind: row.kind, type: row.type,
      workId: row.work_id, workTitle: work ? work.title : (data.workTitle || null),
      chapter: row.chapter, commentId: row.comment_id,
      actorId: row.actor_id,
      actorName: data.actorName || null,
      actorUsername: data.actorUsername || null,
      spoiler: !!data.spoiler,
      read: !!row.read_at, readAt: row.read_at,
      createdAt: row.created_at,
    };
  }
  function notificationCounts(userId) {
    const rows = db.prepare(`SELECT kind, COUNT(*) AS total,
        SUM(CASE WHEN read_at IS NULL THEN 1 ELSE 0 END) AS unread
      FROM notifications WHERE user_id = ? GROUP BY kind`).all(userId);
    const counts = {
      chapters: { total: 0, unread: 0 },
      interactions: { total: 0, unread: 0 },
      unread: 0, total: 0,
    };
    for (const r of rows) {
      counts[r.kind] = { total: r.total, unread: r.unread || 0 };
      counts.total += r.total;
      counts.unread += r.unread || 0;
    }
    return counts;
  }

  /* ---------- التعليقات الحقيقية ---------- */
  function commentJson(row, viewer) {
    const author = userById(row.user_id);
    /* عدّادات خادمية من جدول الأصوات وحده: إعجاب/عدم إعجاب/صافٍ */
    const tally = db.prepare(`SELECT
        COALESCE(SUM(CASE WHEN value = 1 THEN 1 ELSE 0 END), 0) AS likes,
        COALESCE(SUM(CASE WHEN value = -1 THEN 1 ELSE 0 END), 0) AS dislikes
      FROM comment_votes WHERE comment_id = ?`).get(row.id);
    const mine = viewer ? db.prepare(
      'SELECT value FROM comment_votes WHERE comment_id = ? AND user_id = ?')
      .get(row.id, viewer.id) : null;
    const myVote = mine ? mine.value : 0;
    return {
      id: row.id, workId: row.work_id, chapter: row.chapter,
      parentId: row.parent_id,
      text: row.deleted ? '' : row.text,
      spoiler: !!row.spoiler, deleted: !!row.deleted,
      likes: tally.likes, dislikes: tally.dislikes,
      score: tally.likes - tally.dislikes,
      myVote, liked: myVote === 1, disliked: myVote === -1,
      mine: !!viewer && viewer.id === row.user_id,
      author: author ? {
        id: author.id, username: author.username,
        displayName: author.display_name, avatarGrad: author.avatar_grad,
        role: author.role,
        badges: badgesOf(author),
        level: readingLevelFor(author.id),
      } : null,
      createdAt: row.created_at,
    };
  }

  /*
   * قائمة تعليقات عمل — ترتيب وترقيم خادميان (المرحلة ج):
   * - sort=newest (افتراضي): الأحدث أولًا.
   * - sort=top: الأكثر تفاعلًا = صافي الإعجاب (إعجاب − عدم إعجاب)
   *   تنازليًا، ثم الأحدث عند التعادل (ثم المعرّف لثبات الترتيب).
   * - الترتيب والترقيم على التعليقات الجذرية فقط؛ الردود تتبع
   *   أصلها بترتيب زمني تصاعدي داخل نفس الصفحة.
   * - scope=work|chapters|all و chapter=N يصفّيان الجذور خادميًا.
   * - تعليق محذوف له ردود يبقى هيكلًا بلا نص حتى لا تنكسر الشجرة،
   *   والمحذوف بلا ردود لا يظهر أصلًا.
   */
  app.get('/api/works/:workId/comments', optionalAuth, (req, res) => {
    if (!WORK_ID_RE.test(req.params.workId)) {
      return err(res, 400, 'invalid_work', 'معرّف عمل غير صالح.');
    }
    const sort = req.query.sort === 'top' ? 'top' : 'newest';
    const scope = ['work', 'chapters'].includes(req.query.scope)
      ? req.query.scope : 'all';
    let chapterFilter = null;
    if (req.query.chapter != null && req.query.chapter !== '') {
      chapterFilter = strictInt(req.query.chapter, 1, 100000);
      if (chapterFilter == null) {
        return err(res, 400, 'invalid_chapter', 'رقم فصل غير صالح.');
      }
    }
    const { page, limit } = pageLimit(req.query, 50, 100);
    const workId = req.params.workId;
    const all = db.prepare(
      'SELECT *, rowid AS _rowid FROM comments WHERE work_id = ?')
      .all(workId);
    const hasReplies = new Set(
      all.filter((r) => r.parent_id).map((r) => r.parent_id));
    const visible = all.filter((r) => !r.deleted || hasReplies.has(r.id));
    const counts = {
      work: visible.filter((r) => !r.chapter && !r.parent_id).length,
      chapters: visible.filter((r) => r.chapter && !r.parent_id).length,
      all: visible.filter((r) => !r.deleted).length,
    };
    let roots = visible.filter((r) => !r.parent_id);
    if (scope === 'work') roots = roots.filter((r) => !r.chapter);
    if (scope === 'chapters') roots = roots.filter((r) => !!r.chapter);
    if (chapterFilter != null) {
      roots = roots.filter((r) => r.chapter === chapterFilter);
    }
    const scoreOf = new Map(db.prepare(`SELECT comment_id,
        COALESCE(SUM(value), 0) AS score FROM comment_votes
        WHERE comment_id IN (SELECT id FROM comments WHERE work_id = ?)
        GROUP BY comment_id`).all(workId)
      .map((r) => [r.comment_id, r.score]));
    roots.sort((a, b) => {
      if (sort === 'top') {
        const diff = (scoreOf.get(b.id) || 0) - (scoreOf.get(a.id) || 0);
        if (diff) return diff;
      }
      if (b.created_at !== a.created_at) return b.created_at - a.created_at;
      return (b._rowid || 0) - (a._rowid || 0);
    });
    const totalRoots = roots.length;
    const totalPages = Math.max(1, Math.ceil(totalRoots / limit));
    const pageRoots = roots.slice((page - 1) * limit, page * limit);
    const pageRootIds = new Set(pageRoots.map((r) => r.id));
    const byId = new Map(visible.map((r) => [r.id, r]));
    const rootOf = (row) => {
      let cur = row;
      let guard = 0;
      while (cur && cur.parent_id && guard++ < 50) cur = byId.get(cur.parent_id);
      return cur;
    };
    const replies = visible.filter((r) => {
      if (!r.parent_id) return false;
      const root = rootOf(r);
      return root && pageRootIds.has(root.id);
    }).sort((a, b) => a.created_at - b.created_at ||
      (a.id < b.id ? -1 : 1));
    const comments = [...pageRoots, ...replies]
      .map((r) => commentJson(r, req.user));
    res.json({
      comments, counts,
      pagination: { page, limit, totalRoots, totalPages, sort, scope,
        chapter: chapterFilter },
    });
  });

  app.post('/api/works/:workId/comments', requireAuth, (req, res) => {
    if (!WORK_ID_RE.test(req.params.workId)) {
      return err(res, 400, 'invalid_work', 'معرّف عمل غير صالح.');
    }
    const text = String((req.body && req.body.text) || '').trim();
    if (!text || text.length > 1000) {
      return err(res, 400, 'invalid_text', 'نص التعليق مطلوب (حتى 1000 حرف).');
    }
    if (containsBanned(text)) {
      return err(res, 400, 'banned_word', 'يحتوي التعليق على كلمة محظورة.');
    }
    const since = now() - 60 * 1000;
    const recent = db.prepare(
      'SELECT COUNT(*) AS c FROM comments WHERE user_id = ? AND created_at > ?')
      .get(req.user.id, since).c;
    if (recent >= commentRatePerMin()) {
      return res.status(429).json({
        error: 'comment_rate_limited',
        detail: 'حد التعليقات ' + commentRatePerMin() + ' في الدقيقة. انتظر قليلًا.',
        retryAfterSec: 60,
      });
    }
    let chapter = null;
    if (req.body && req.body.chapter != null) {
      chapter = strictNumInt(req.body.chapter, 1, 100000);
      if (chapter == null) {
        return err(res, 400, 'invalid_chapter', 'رقم فصل غير صالح.');
      }
    }
    let parentId = null;
    let parentRow = null;
    if (req.body && req.body.parentId) {
      const parent = db.prepare('SELECT * FROM comments WHERE id = ?')
        .get(String(req.body.parentId));
      if (!parent || parent.work_id !== req.params.workId || parent.deleted) {
        return err(res, 400, 'invalid_parent', 'التعليق الأصلي غير موجود.');
      }
      parentRow = parent;
      parentId = parent.id;
      if (chapter == null) chapter = parent.chapter;
    }
    const row = {
      id: newId('c-'), user_id: req.user.id, work_id: req.params.workId,
      chapter, parent_id: parentId, text,
      spoiler: req.body && req.body.spoiler ? 1 : 0,
      created_at: now(), updated_at: now(),
    };
    db.prepare(`INSERT INTO comments (id, user_id, work_id, chapter, parent_id,
      text, spoiler, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`)
      .run(row.id, row.user_id, row.work_id, row.chapter, row.parent_id,
        row.text, row.spoiler, row.created_at, row.updated_at);
    const saved = db.prepare('SELECT * FROM comments WHERE id = ?').get(row.id);
    /* إشعار تفاعل لصاحب التعليق الأصلي عند الرد (تبويب التفاعلات) */
    if (parentRow) {
      notifyInteraction(parentRow.user_id, 'comment_reply', saved, req.user);
    }
    res.status(201).json({ comment: commentJson(saved, req.user) });
  });

  /*
   * تصويت تعليق (المرحلة ج): صوت واحد متنافٍ لكل مستخدم.
   * - POST /like: تبديل الإعجاب (إعجاب→إلغاء، عدم إعجاب→إعجاب).
   * - POST /dislike: تبديل عدم الإعجاب بالمثل.
   * - POST /vote {value:1|-1|0}: تعيين صريح (0 = إلغاء).
   * لا تصويت على تعليق محذوف/غير موجود (404)، والعدّادات في الرد
   * خادمية دائمًا. جدول comment_likes القديم يُزامَن للتوافق.
   */
  function setCommentVote(row, user, value) {
    const existing = db.prepare(`SELECT value FROM comment_votes
      WHERE comment_id = ? AND user_id = ?`).get(row.id, user.id);
    const prev = existing ? existing.value : 0;
    if (value === 0) {
      db.prepare('DELETE FROM comment_votes WHERE comment_id = ? AND user_id = ?')
        .run(row.id, user.id);
    } else {
      db.prepare(`INSERT INTO comment_votes
          (comment_id, user_id, value, created_at, updated_at)
          VALUES (?, ?, ?, ?, ?)
          ON CONFLICT(comment_id, user_id) DO UPDATE
          SET value = excluded.value, updated_at = excluded.updated_at`)
        .run(row.id, user.id, value, now(), now());
    }
    if (value === 1) {
      db.prepare(`INSERT OR IGNORE INTO comment_likes
        (comment_id, user_id, created_at) VALUES (?, ?, ?)`)
        .run(row.id, user.id, now());
    } else {
      db.prepare('DELETE FROM comment_likes WHERE comment_id = ? AND user_id = ?')
        .run(row.id, user.id);
    }
    /* إعجاب جديد (لم يكن إعجابًا) يُشعر صاحب التعليق مرة واحدة
       لكل مُعجِب بفضل مفتاح منع التكرار؛ عدم الإعجاب لا يُشعر */
    if (value === 1 && prev !== 1) {
      notifyInteraction(row.user_id, 'comment_like', row, user);
    }
    return commentJson(row, user);
  }
  function commentVoteHandler(mode) {
    return (req, res) => {
      const row = db.prepare('SELECT * FROM comments WHERE id = ?')
        .get(req.params.id);
      if (!row || row.deleted) {
        return err(res, 404, 'not_found', 'التعليق غير موجود.');
      }
      let value;
      if (mode === 'vote') {
        value = strictNumInt(req.body && req.body.value, -1, 1);
        if (value == null) {
          return err(res, 400, 'invalid_value',
            'القيمة 1 (إعجاب) أو -1 (عدم إعجاب) أو 0 (إلغاء).');
        }
      } else {
        const target = mode === 'like' ? 1 : -1;
        const existing = db.prepare(`SELECT value FROM comment_votes
          WHERE comment_id = ? AND user_id = ?`).get(row.id, req.user.id);
        value = existing && existing.value === target ? 0 : target;
      }
      res.json({ comment: setCommentVote(row, req.user, value) });
    };
  }
  app.post('/api/comments/:id/like', requireAuth, commentVoteHandler('like'));
  app.post('/api/comments/:id/dislike', requireAuth,
    commentVoteHandler('dislike'));
  app.post('/api/comments/:id/vote', requireAuth, commentVoteHandler('vote'));

  app.post('/api/comments/:id/report', requireAuth, (req, res) => {
    const row = db.prepare('SELECT * FROM comments WHERE id = ?').get(req.params.id);
    if (!row || row.deleted) return err(res, 404, 'not_found', 'التعليق غير موجود.');
    if (row.user_id === req.user.id) {
      return err(res, 400, 'own_comment', 'لا يمكنك الإبلاغ عن تعليقك.');
    }
    const reason = String((req.body && req.body.reason) || '').trim().slice(0, 300);
    try {
      db.prepare(`INSERT INTO comment_reports (id, comment_id, user_id, reason, created_at)
        VALUES (?, ?, ?, ?, ?)`)
        .run(newId('rep-'), row.id, req.user.id, reason, now());
    } catch (e) {
      return res.json({ ok: true, alreadyReported: true });
    }
    res.status(201).json({ ok: true, alreadyReported: false });
  });

  app.delete('/api/comments/:id', requireAuth, (req, res) => {
    const row = db.prepare('SELECT * FROM comments WHERE id = ?').get(req.params.id);
    if (!row || row.deleted) return err(res, 404, 'not_found', 'التعليق غير موجود.');
    if (row.user_id !== req.user.id && req.user.role !== 'admin') {
      return err(res, 403, 'forbidden', 'الحذف لصاحب التعليق أو المشرف فقط.');
    }
    db.prepare("UPDATE comments SET deleted = 1, text = '', updated_at = ? WHERE id = ?")
      .run(now(), row.id);
    res.json({ ok: true });
  });

  /* ---------- المرحلة ج: جرس لكل عمل + صفحة إشعارات ---------- */
  app.get('/api/works/:workId/notification-subscription', optionalAuth,
    (req, res) => {
      if (!WORK_ID_RE.test(req.params.workId)) {
        return err(res, 400, 'invalid_work', 'معرّف عمل غير صالح.');
      }
      res.json({
        subscription: workSubscriptionState(req.user, req.params.workId),
        notificationSettings: req.user
          ? notificationSettingsOf(req.user) : null,
      });
    });
  function setWorkSubscription(req, res, subscribed) {
    if (!WORK_ID_RE.test(req.params.workId)) {
      return err(res, 400, 'invalid_work', 'معرّف عمل غير صالح.');
    }
    /* الصف يبقى حتى عند الإلغاء (enabled=0): إلغاء صريح يلغي
       اشتراك المفضلة الضمني ولا يُنسى بحذف الصف */
    db.prepare(`INSERT INTO work_notification_subscriptions
        (user_id, work_id, enabled, created_at, updated_at)
        VALUES (?, ?, ?, ?, ?)
        ON CONFLICT(user_id, work_id) DO UPDATE
        SET enabled = excluded.enabled, updated_at = excluded.updated_at`)
      .run(req.user.id, req.params.workId, subscribed ? 1 : 0, now(), now());
    res.json({
      subscription: workSubscriptionState(req.user, req.params.workId),
    });
  }
  app.put('/api/works/:workId/notification-subscription', requireAuth,
    (req, res) => {
      if (!req.body || typeof req.body.subscribed !== 'boolean') {
        return err(res, 400, 'invalid_subscription',
          'أرسل subscribed بقيمة منطقية.');
      }
      setWorkSubscription(req, res, req.body.subscribed);
    });
  app.post('/api/works/:workId/notification-subscription/toggle',
    requireAuth, (req, res) => {
      const state = workSubscriptionState(req.user, req.params.workId);
      setWorkSubscription(req, res, !state.subscribed);
    });
  app.delete('/api/works/:workId/notification-subscription', requireAuth,
    (req, res) => setWorkSubscription(req, res, false));
  app.get('/api/me/notification-subscriptions', requireAuth, (req, res) => {
    const explicit = db.prepare(`SELECT work_id, enabled, updated_at
      FROM work_notification_subscriptions WHERE user_id = ?
      ORDER BY updated_at DESC`).all(req.user.id)
      .map((r) => ({ workId: r.work_id, subscribed: !!r.enabled,
        explicit: true,
        source: r.enabled ? 'bell' : 'bell-off', updatedAt: r.updated_at }));
    const explicitIds = new Set(explicit.map((s) => s.workId));
    const implicit = db.prepare(`SELECT record_id FROM sync_records
      WHERE user_id = ? AND kind = 'favorite' AND deleted = 0`)
      .all(req.user.id).map((r) => r.record_id)
      .filter((id) => !explicitIds.has(id))
      .map((workId) => ({ workId, subscribed: true, explicit: false,
        source: 'favorite' }));
    res.json({ subscriptions: [...explicit, ...implicit] });
  });
  app.get('/api/me/notification-settings', requireAuth, (req, res) => {
    res.json({ notificationSettings: notificationSettingsOf(req.user) });
  });
  app.patch('/api/me/notification-settings', requireAuth, (req, res) => {
    const body = req.body || {};
    if (body.chapters == null && body.interactions == null) {
      return err(res, 400, 'invalid_settings',
        'أرسل chapters و/أو interactions بقيمة منطقية.');
    }
    const cur = notificationSettingsOf(req.user);
    const next = {
      chapters: body.chapters != null ? !!body.chapters : cur.chapters,
      interactions: body.interactions != null
        ? !!body.interactions : cur.interactions,
    };
    db.prepare(`UPDATE users SET notification_settings_json = ?,
      updated_at = ? WHERE id = ?`)
      .run(JSON.stringify(next), now(), req.user.id);
    res.json({ notificationSettings: next });
  });

  /* صفحة الإشعارات: تبويبا فصول جديدة/تفاعلات، قراءة/غير مقروءة
     وعدّادات خادمية، ترقيم بالأحدث أولًا */
  app.get('/api/notifications', requireAuth, (req, res) => {
    const kind = ['chapters', 'interactions'].includes(req.query.kind)
      ? req.query.kind : null;
    const { page, limit } = pageLimit(req.query, 50, 100);
    const where = kind ? 'user_id = ? AND kind = ?' : 'user_id = ?';
    const args = kind ? [req.user.id, kind] : [req.user.id];
    const total = db.prepare(
      'SELECT COUNT(*) AS c FROM notifications WHERE ' + where)
      .get(...args).c;
    const rows = db.prepare(`SELECT * FROM notifications WHERE ${where}
      ORDER BY created_at DESC, rowid DESC LIMIT ? OFFSET ?`)
      .all(...args, limit, (page - 1) * limit);
    res.json({
      notifications: rows.map(notificationJson),
      counts: notificationCounts(req.user.id),
      pagination: { page, limit, total,
        totalPages: Math.max(1, Math.ceil(total / limit)), kind },
    });
  });
  app.post('/api/notifications/read-all', requireAuth, (req, res) => {
    const kind = req.body && ['chapters', 'interactions']
      .includes(req.body.kind) ? req.body.kind : null;
    const info = kind
      ? db.prepare(`UPDATE notifications SET read_at = ?
          WHERE user_id = ? AND kind = ? AND read_at IS NULL`)
          .run(now(), req.user.id, kind)
      : db.prepare(`UPDATE notifications SET read_at = ?
          WHERE user_id = ? AND read_at IS NULL`).run(now(), req.user.id);
    res.json({ ok: true, marked: info.changes,
      counts: notificationCounts(req.user.id) });
  });
  app.post('/api/notifications/:id/read', requireAuth, (req, res) => {
    const info = db.prepare(`UPDATE notifications SET read_at = ?
      WHERE id = ? AND user_id = ? AND read_at IS NULL`)
      .run(now(), req.params.id, req.user.id);
    const row = db.prepare(
      'SELECT * FROM notifications WHERE id = ? AND user_id = ?')
      .get(req.params.id, req.user.id);
    if (!row) return err(res, 404, 'not_found', 'الإشعار غير موجود.');
    res.json({ ok: true, marked: info.changes,
      notification: notificationJson(row),
      counts: notificationCounts(req.user.id) });
  });
  app.delete('/api/notifications/:id', requireAuth, (req, res) => {
    const info = db.prepare(
      'DELETE FROM notifications WHERE id = ? AND user_id = ?')
      .run(req.params.id, req.user.id);
    if (!info.changes) {
      return err(res, 404, 'not_found', 'الإشعار غير موجود.');
    }
    res.json({ ok: true, counts: notificationCounts(req.user.id) });
  });

  /* ---------- الإشراف ---------- */
  app.get('/api/admin/reports', requireAuth, requireAdmin, (req, res) => {
    const rows = db.prepare(`
      SELECT r.*, c.text AS comment_text, c.work_id, c.deleted AS comment_deleted,
             cu.username AS comment_author, ru.username AS reporter
      FROM comment_reports r
      JOIN comments c ON c.id = r.comment_id
      JOIN users cu ON cu.id = c.user_id
      JOIN users ru ON ru.id = r.user_id
      ORDER BY r.created_at DESC LIMIT 200`).all();
    res.json({
      reports: rows.map((r) => ({
        id: r.id, commentId: r.comment_id, workId: r.work_id,
        commentText: r.comment_deleted ? '' : r.comment_text,
        commentAuthor: r.comment_author, reporter: r.reporter,
        reason: r.reason, status: r.status, createdAt: r.created_at,
      })),
    });
  });

  app.patch('/api/admin/reports/:id', requireAuth, requireAdmin, (req, res) => {
    const status = String((req.body && req.body.status) || '');
    if (['open', 'resolved', 'dismissed'].indexOf(status) < 0) {
      return err(res, 400, 'invalid_status', 'الحالة: open أو resolved أو dismissed.');
    }
    const info = db.prepare('UPDATE comment_reports SET status = ? WHERE id = ?')
      .run(status, req.params.id);
    if (!info.changes) return err(res, 404, 'not_found', 'البلاغ غير موجود.');
    res.json({ ok: true });
  });

  app.get('/api/admin/moderation', requireAuth, requireAdmin, (req, res) => {
    res.json({ bannedWords: bannedWords(), commentRatePerMin: commentRatePerMin() });
  });
  app.put('/api/admin/moderation', requireAuth, requireAdmin, (req, res) => {
    const words = req.body && req.body.bannedWords;
    if (!Array.isArray(words) || words.length > 500) {
      return err(res, 400, 'invalid_words', 'bannedWords مصفوفة كلمات مطلوبة.');
    }
    const clean = [...new Set(words.map((w) => String(w).trim().toLowerCase())
      .filter((w) => w && w.length <= 60))];
    setMeta(db, 'banned_words', JSON.stringify(clean));
    res.json({ ok: true, bannedWords: clean });
  });


  /* ---------- المرحلة 3: كتالوج الموقع المرخّص + إدارة + بلاغات ----------
   * المحتوى الوحيد هنا ما أدخله المالك/المشرف بنفسه (يملك حق نشره).
   * الكتالوج يبدأ فارغًا. الرفع: data URL يُتحقق من بصمته وحجمه
   * ويُحفظ في uploads/؛ أو رابط http/https يملك المالك حقه. */
  const uploadsDir = options.uploadsDir || process.env.UPLOADS_DIR ||
    path.join(__dirname, 'uploads');
  try { fs.mkdirSync(uploadsDir, { recursive: true }); } catch (e) { /* عند الرفع */ }
  const catalogAdapter = createCatalogAdapter(db);
  catalogAdapter.availability = () => publicSourceStatus(
    contentSources().filter((s) => s.id === 'catalog')[0]);
  registerLicensed(catalogAdapter.id, catalogAdapter);
  const sourceFetch = options.sourceFetch || fetch;
  const mangadexAdapter = createMangaDexAdapter({ fetchImpl: sourceFetch });
  const ownerAdapter = createOwnerApiAdapter({ fetchImpl: sourceFetch });
  registerLicensed(mangadexAdapter.id, mangadexAdapter);
  registerLicensed(ownerAdapter.id, ownerAdapter);

  function contentAdapterFor(workId) {
    const id = String(workId || '');
    if (id.startsWith('mdx-') && mangadexWorkUuid(id)) return mangadexAdapter;
    if (id.startsWith('own-') && ownerWorkInner(id)) return ownerAdapter;
    return catalogAdapter;
  }

  function sendSourceError(res, e, next) {
    if (e && e.httpStatus === 404) {
      return err(res, 404, e.error || 'not_found', e.message);
    }
    if (e && e.httpStatus === 503) {
      return err(res, 503, e.error || 'source_unavailable',
        e.detail || e.message);
    }
    if (e && /غير مربوط/.test(e.message || '')) {
      return err(res, 501, 'licensed_required', e.message);
    }
    next(e);
  }

  async function loadReaderWork(workId) {
    const adapter = contentAdapterFor(workId);
    const work = await adapter.getManga(workId);
    const chapters = await adapter.getChapters(workId);
    if (work && !work.source) {
      work.source = adapter.id;
      work.sourceName = adapter.name;
    }
    return { work, chapters, adapter };
  }

  function touchWork(workId) {
    db.prepare('UPDATE catalog_works SET updated_at = ? WHERE id = ?')
      .run(now(), workId);
    invalidateCatalogCache();
  }

  /* تقديم الصور المرفوعة: أسماء عشوائية مولّدة منا فقط */
  app.get('/uploads/:name', (req, res) => {
    const name = req.params.name;
    if (!catalogLib.UPLOAD_NAME_RE.test(name)) {
      return err(res, 404, 'not_found', 'الملف غير موجود.');
    }
    const file = path.join(uploadsDir, name);
    if (!fs.existsSync(file)) {
      return err(res, 404, 'not_found', 'الملف غير موجود.');
    }
    res.setHeader('cache-control', 'public, max-age=31536000, immutable');
    res.setHeader('content-disposition', 'inline');
    res.sendFile(file);
  });

  /* ----- نقاط عامة: قراءة الكتالوج عبر المحوّل المرخّص ----- */
  app.get('/api/catalog/works', async (req, res, next) => {
    try {
      if (req.query.ids) {
        const ids = String(req.query.ids).split(',')
          .map((x) => x.trim()).filter(Boolean).slice(0, 100);
        const out = catalogLib.listWorks(db,
          { ids, page: 1, limit: Math.max(1, ids.length) });
        return res.json(out);
      }
      const out = await catalogAdapter.search(req.query.q || '', {
        page: req.query.page, limit: req.query.limit,
        genre: req.query.genre || '', status: req.query.status || '',
        year: req.query.year || '',
        sort: req.query.sort || 'updated',
      });
      res.json(out);
    } catch (e) { next(e); }
  });

  app.get('/api/catalog/search', async (req, res, next) => {
    try {
      const out = await catalogAdapter.search(req.query.q || '', {
        page: req.query.page, limit: req.query.limit,
        genre: req.query.genre || '', status: req.query.status || '',
        year: req.query.year || '',
        sort: req.query.sort || 'updated',
      });
      res.json(out);
    } catch (e) { next(e); }
  });

  app.get('/api/catalog/genres', (req, res) => {
    res.json({ genres: catalogLib.listGenres(db) });
  });

  app.get('/api/catalog/works/:id', async (req, res, next) => {
    try {
      const work = await catalogAdapter.getManga(req.params.id);
      const chapters = await catalogAdapter.getChapters(req.params.id);
      res.json({ work, chapters });
    } catch (e) {
      if (e && e.httpStatus === 404) {
        return err(res, 404, 'not_found', 'العمل غير موجود في الكتالوج.');
      }
      next(e);
    }
  });

  app.get('/api/catalog/works/:id/chapters', async (req, res, next) => {
    try {
      const chapters = await catalogAdapter.getChapters(req.params.id);
      res.json({ chapters });
    } catch (e) {
      if (e && e.httpStatus === 404) {
        return err(res, 404, 'not_found', 'العمل غير موجود في الكتالوج.');
      }
      next(e);
    }
  });

  app.get('/api/catalog/works/:id/chapters/:number/pages',
    async (req, res, next) => {
      try {
        const number = strictInt(req.params.number, 1, 100000);
        if (number == null) {
          return err(res, 400, 'invalid_chapter', 'رقم فصل غير صالح.');
        }
        const work = await catalogAdapter.getManga(req.params.id);
        const chapters = await catalogAdapter.getChapters(req.params.id);
        const chapter = chapters.filter((c) => c.number === number)[0];
        if (!chapter) {
          return err(res, 404, 'not_found', 'الفصل غير موجود في الكتالوج.');
        }
        const pages = await catalogAdapter.getPages(
          req.params.id + ':' + number);
        res.json({
          work: { id: work.id, title: work.title },
          chapter, pages,
        });
      } catch (e) {
        if (e && e.httpStatus === 404) {
          return err(res, 404, 'not_found', 'العمل أو الفصل غير موجود.');
        }
        next(e);
      }
    });

  /* ----- واجهة API الموحدة: بحث/قارئ/حالة المصادر ----- */
  app.get('/api/interface', (req, res) => {
    res.json({
      ok: true,
      version: '8.3.0',
      sources: contentSources().map(publicSourceStatus),
      endpoints: {
        catalog: ['GET /api/catalog/works', 'GET /api/catalog/works/:id',
          'GET /api/catalog/works/:id/chapters',
          'GET /api/catalog/works/:id/chapters/:number/pages'],
        search: ['GET /api/search'],
        reader: ['GET /api/reader/works/:id',
          'GET /api/reader/works/:id/chapters',
          'GET /api/reader/works/:id/chapters/:number/pages'],
        library: ['GET /api/library', 'PUT /api/library/favorites/:workId',
          'DELETE /api/library/favorites/:workId',
          'PUT /api/library/progress/:workId', 'POST /api/library/history',
          'GET /api/library/lists'],
        auth: ['POST /api/auth/register', 'POST /api/auth/verify-email',
          'POST /api/auth/login', 'GET /api/auth/me', 'POST /api/auth/logout'],
        admin: ['POST /api/admin/catalog/works',
          'POST /api/admin/catalog/works/:id/chapters',
          'POST /api/admin/catalog/chapters/:id/pages'],
      },
    });
  });

  app.get('/api/search', async (req, res, next) => {
    try {
      const source = String(req.query.source || 'all');
      const allowed = ['all', 'catalog', 'mangadex', 'owner'];
      if (allowed.indexOf(source) < 0) {
        return err(res, 400, 'invalid_source',
          'المصدر يجب أن يكون all أو catalog أو mangadex أو owner.');
      }
      const opts = {
        page: req.query.page, limit: req.query.limit,
        genre: req.query.genre || '', status: req.query.status || '',
        year: req.query.year || '',
        sort: req.query.sort || 'updated',
      };
      const q = req.query.q || '';
      const statuses = contentSources().map(publicSourceStatus);
      const unavailable = statuses.filter((s) => !s.available);

      if (source === 'catalog' || source === 'all') {
        const catalogOut = await catalogAdapter.search(q, opts);
        let works = (catalogOut.works || []).map((w) => Object.assign({
          source: 'catalog', sourceName: 'كتالوج الموقع',
        }, w));
        const official = [];
        if (source === 'all' && (!opts.page || Number(opts.page) === 1)) {
          for (const adapter of [mangadexAdapter, ownerAdapter]) {
            const st = adapter.availability();
            if (!st.available) continue;
            try {
              const extra = await adapter.search(q, {
                page: 1, limit: Math.min(12, Number(opts.limit) || 24),
                sort: opts.sort,
              });
              official.push.apply(official, extra.works || []);
            } catch (e) {
              unavailable.push({
                id: adapter.id, name: adapter.name, available: false,
                unavailableReason: (e && e.error) || 'source_unreachable',
                unavailableDetail: (e && (e.detail || e.message)) ||
                  'تعذّر جلب هذا المصدر الآن.',
              });
            }
          }
        }
        if (source === 'all') works = works.concat(official);
        return res.json({
          works,
          page: catalogOut.page || 1,
          limit: catalogOut.limit || works.length,
          total: (catalogOut.total || 0) + official.length,
          hasMore: !!catalogOut.hasMore,
          source,
          sources: statuses,
          unavailable,
        });
      }

      const adapter = source === 'mangadex' ? mangadexAdapter : ownerAdapter;
      const st = adapter.availability();
      if (!st.available) {
        return res.status(503).json({
          error: st.unavailableReason || 'source_unavailable',
          detail: st.unavailableDetail,
          works: [],
          source,
          sources: statuses,
          unavailable,
        });
      }
      const out = await adapter.search(q, opts);
      res.json(Object.assign({}, out, {
        source, sources: statuses, unavailable,
      }));
    } catch (e) { sendSourceError(res, e, next); }
  });

  app.get('/api/reader/works', async (req, res, next) => {
    try {
      const ids = String(req.query.ids || '').split(',')
        .map((x) => x.trim()).filter(Boolean).slice(0, 40);
      const works = [];
      for (const id of ids) {
        try {
          const loaded = await loadReaderWork(id);
          works.push(loaded.work);
        } catch (e) {
          if (!(e && (e.httpStatus === 404 || e.httpStatus === 503))) throw e;
        }
      }
      res.json({ works });
    } catch (e) { sendSourceError(res, e, next); }
  });

  app.get('/api/reader/works/:id', async (req, res, next) => {
    try {
      const loaded = await loadReaderWork(req.params.id);
      res.json({ work: loaded.work, chapters: loaded.chapters });
    } catch (e) { sendSourceError(res, e, next); }
  });

  app.get('/api/reader/works/:id/chapters', async (req, res, next) => {
    try {
      const adapter = contentAdapterFor(req.params.id);
      const chapters = await adapter.getChapters(req.params.id);
      res.json({ chapters });
    } catch (e) { sendSourceError(res, e, next); }
  });

  app.get('/api/reader/works/:id/chapters/:number/pages',
    async (req, res, next) => {
      try {
        const number = strictInt(req.params.number, 1, 100000);
        if (number == null) {
          return err(res, 400, 'invalid_chapter', 'رقم فصل غير صالح.');
        }
        const loaded = await loadReaderWork(req.params.id);
        const chapter = (loaded.chapters || [])
          .filter((c) => c.number === number)[0];
        if (!chapter) {
          return err(res, 404, 'not_found', 'الفصل غير موجود.');
        }
        const pages = await loaded.adapter.getPages(
          req.params.id + ':' + number);
        res.json({
          work: { id: loaded.work.id, title: loaded.work.title,
            source: loaded.work.source || loaded.adapter.id },
          chapter, pages,
        });
      } catch (e) { sendSourceError(res, e, next); }
    });

  /* ----- واجهة المحوّلات العامة لأي مصدر مرخّص مسجّل -----
   * المصادر التسعة بلا محوّل مرخّص ترد 501 برسالة واضحة؛
   * كتالوج الموقع (catalog) يعمل فعليًا. */
  function adapterError(res, e, next) {
    sendSourceError(res, e, next);
  }
  app.get('/api/sources/:id/search', async (req, res, next) => {
    const adapter = REGISTRY[req.params.id];
    if (!adapter) return err(res, 404, 'unknown_source', 'مصدر غير معروف.');
    try {
      const out = await adapter.search(req.query.q || '', {
        page: req.query.page, limit: req.query.limit,
        genre: req.query.genre || '', status: req.query.status || '',
        year: req.query.year || '',
        sort: req.query.sort || 'updated',
      });
      res.json(Array.isArray(out) ? { works: out } : out);
    } catch (e) { adapterError(res, e, next); }
  });
  app.get('/api/sources/:id/manga/:mangaId', async (req, res, next) => {
    const adapter = REGISTRY[req.params.id];
    if (!adapter) return err(res, 404, 'unknown_source', 'مصدر غير معروف.');
    try { res.json({ work: await adapter.getManga(req.params.mangaId) }); }
    catch (e) { adapterError(res, e, next); }
  });
  app.get('/api/sources/:id/manga/:mangaId/chapters',
    async (req, res, next) => {
      const adapter = REGISTRY[req.params.id];
      if (!adapter) return err(res, 404, 'unknown_source', 'مصدر غير معروف.');
      try {
        res.json({ chapters: await adapter.getChapters(req.params.mangaId) });
      } catch (e) { adapterError(res, e, next); }
    });
  app.get('/api/sources/:id/chapters/:chapterId/pages',
    async (req, res, next) => {
      const adapter = REGISTRY[req.params.id];
      if (!adapter) return err(res, 404, 'unknown_source', 'مصدر غير معروف.');
      try {
        res.json({ pages: await adapter.getPages(req.params.chapterId) });
      } catch (e) { adapterError(res, e, next); }
    });

  /* واجهة المحلّل الموحدة: popular/latest/details/chapters/pageImage
   * — المرخّص (catalog) يعمل، وMAD/Them/غيره يرد 501 بسبب عربي. */
  app.get('/api/sources/:id/popular', async (req, res, next) => {
    const adapter = REGISTRY[req.params.id];
    if (!adapter) return err(res, 404, 'unknown_source', 'مصدر غير معروف.');
    try { res.json(await adapter.popular(req.query.page)); }
    catch (e) { adapterError(res, e, next); }
  });
  app.get('/api/sources/:id/latest', async (req, res, next) => {
    const adapter = REGISTRY[req.params.id];
    if (!adapter) return err(res, 404, 'unknown_source', 'مصدر غير معروف.');
    try { res.json(await adapter.latest(req.query.page)); }
    catch (e) { adapterError(res, e, next); }
  });
  app.get('/api/sources/:id/details/:mangaId', async (req, res, next) => {
    const adapter = REGISTRY[req.params.id];
    if (!adapter) return err(res, 404, 'unknown_source', 'مصدر غير معروف.');
    try { res.json({ work: await adapter.details(req.params.mangaId) }); }
    catch (e) { adapterError(res, e, next); }
  });
  app.get('/api/sources/:id/chapters/:mangaId', async (req, res, next) => {
    const adapter = REGISTRY[req.params.id];
    if (!adapter) return err(res, 404, 'unknown_source', 'مصدر غير معروف.');
    try {
      res.json({ chapters: await adapter.chapters(req.params.mangaId) });
    } catch (e) { adapterError(res, e, next); }
  });
  app.get('/api/sources/:id/page-image/:chapterId', async (req, res, next) => {
    const adapter = REGISTRY[req.params.id];
    if (!adapter) return err(res, 404, 'unknown_source', 'مصدر غير معروف.');
    try {
      res.json({ pages: await adapter.pageImage(req.params.chapterId) });
    } catch (e) { adapterError(res, e, next); }
  });

  /* ----- بلاغ صفحة معطوبة: ضيف أو مسجّل، بحد معدل -----
   * اختيار موثّق: نقبل الضيف (الصفحة المعطوبة يراها الجميع) بحد
   * 5 بلاغات/ساعة لكل IP، والمسجّل 20/ساعة، مع منع تكرار نفس
   * البلاغ عن نفس الصفحة من نفس المُبلِّغ خلال 24 ساعة. */
  const pageReportAttempts = new Map();
  app.post('/api/catalog/page-reports', optionalAuth, (req, res) => {
    const body = req.body || {};
    const workId = String(body.workId || '');
    const chapterNumber = strictNumInt(body.chapterNumber, 1, 100000);
    const pageNumber = strictNumInt(body.pageNumber, 1, 100000);
    const reason = String(body.reason || '').trim().slice(0, 300);
    if (!catalogLib.WORK_ID_RE.test(workId) ||
        chapterNumber == null || pageNumber == null) {
      return err(res, 400, 'invalid_report',
        'البلاغ يحتاج workId وchapterNumber وpageNumber صالحة.');
    }
    const work = catalogLib.getWorkRow(db, workId, false);
    const chapter = work &&
      catalogLib.getChapterRow(db, workId, chapterNumber, false);
    if (!work || !chapter) {
      return err(res, 404, 'not_found', 'العمل أو الفصل غير موجود.');
    }
    const page = db.prepare(
      'SELECT * FROM catalog_pages WHERE chapter_id = ? AND page_number = ?')
      .get(chapter.id, pageNumber);
    if (!page) {
      return err(res, 404, 'not_found', 'الصفحة غير موجودة في هذا الفصل.');
    }
    const reporterKey = req.user ? 'user:' + req.user.id
      : 'ip:' + sha256Hex(String(req.ip || 'unknown'));
    const limit = req.user ? 20
      : Math.max(1, Number(process.env.PAGE_REPORT_RATE_PER_HOUR) || 5);
    const t = now();
    const recent = (pageReportAttempts.get(reporterKey) || [])
      .filter((x) => t - x < 3600 * 1000);
    if (recent.length >= limit) {
      return res.status(429).json({
        error: 'rate_limited',
        detail: 'بلاغات كثيرة، انتظر قليلًا ثم أعد المحاولة.',
        retryAfterSec: 3600,
      });
    }
    const dupe = db.prepare(`
      SELECT id FROM page_reports
      WHERE reporter_key = ? AND page_id = ? AND created_at > ?`)
      .get(reporterKey, page.id, t - 24 * 3600 * 1000);
    if (dupe) return res.json({ ok: true, alreadyReported: true });
    recent.push(t);
    pageReportAttempts.set(reporterKey, recent);
    const id = newId('pr-');
    db.prepare(`INSERT INTO page_reports
      (id, work_id, chapter_number, page_number, page_id,
       reporter_user_id, reporter_key, reason, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`)
      .run(id, workId, chapterNumber, pageNumber, page.id,
        req.user ? req.user.id : null, reporterKey, reason, t);
    res.status(201).json({ ok: true, alreadyReported: false, id });
  });

  app.get('/api/admin/page-reports', requireAuth, requireAdmin, (req, res) => {
    const status = ['open', 'resolved', 'dismissed'].indexOf(req.query.status) >= 0
      ? req.query.status : null;
    const rows = db.prepare(`
      SELECT r.*, w.title AS work_title, u.username AS reporter
      FROM page_reports r
      LEFT JOIN catalog_works w ON w.id = r.work_id
      LEFT JOIN users u ON u.id = r.reporter_user_id
      ${status ? 'WHERE r.status = ?' : ''}
      ORDER BY r.created_at DESC LIMIT 200`)
      .all(...(status ? [status] : []));
    res.json({
      reports: rows.map((r) => ({
        id: r.id, workId: r.work_id, workTitle: r.work_title || '',
        chapterNumber: r.chapter_number, pageNumber: r.page_number,
        pageId: r.page_id, reporter: r.reporter || null,
        guest: !r.reporter_user_id, reason: r.reason,
        status: r.status, createdAt: r.created_at,
      })),
    });
  });

  app.patch('/api/admin/page-reports/:id', requireAuth, requireAdmin,
    (req, res) => {
      const status = String((req.body && req.body.status) || '');
      if (['open', 'resolved', 'dismissed'].indexOf(status) < 0) {
        return err(res, 400, 'invalid_status',
          'الحالة: open أو resolved أو dismissed.');
      }
      const info = db.prepare(
        'UPDATE page_reports SET status = ? WHERE id = ?')
        .run(status, req.params.id);
      if (!info.changes) return err(res, 404, 'not_found', 'البلاغ غير موجود.');
      res.json({ ok: true });
    });

  /* ----- إدارة الكتالوج (مشرف فقط) ----- */
  const adminOnly = [requireAuth, requireAdmin];

  function decodeCoverInput(body) {
    if (!body || body.coverDataUrl == null) return null;
    return catalogLib.decodeImageUpload(
      body.coverDataUrl, catalogLib.maxCoverBytes());
  }

  /* إدخال صفحات دفعة واحدة: [{url} | {dataUrl} | 'https://...']
   * تُفكّ وتُتحقق كلها قبل كتابة أي ملف أو صف. */
  function preparePagesInput(pagesInput) {
    if (pagesInput == null) return { prepared: [] };
    if (!Array.isArray(pagesInput) || pagesInput.length > 100) {
      return { error: 'invalid_pages',
        detail: 'pages مصفوفة حتى 100 صفحة في الطلب الواحد.' };
    }
    const prepared = [];
    for (const item of pagesInput) {
      const entry = typeof item === 'string' ? { url: item } : (item || {});
      if (entry.dataUrl != null) {
        const decoded = catalogLib.decodeImageUpload(
          entry.dataUrl, catalogLib.maxPageBytes());
        if (decoded.error) return decoded;
        prepared.push({ decoded });
      } else if (entry.url != null) {
        const url = String(entry.url).trim();
        if (!catalogLib.isValidImageUrl(url)) {
          return { error: 'invalid_page_url',
            detail: 'رابط صفحة غير صالح: يجب http/https تملك حق استخدامه.' };
        }
        prepared.push({ url });
      } else {
        return { error: 'invalid_pages',
          detail: 'كل صفحة تحتاج url أو dataUrl.' };
      }
    }
    return { prepared };
  }

  function insertPreparedPages(chapterId, prepared) {
    const start = db.prepare(
      'SELECT COALESCE(MAX(page_number), 0) AS m FROM catalog_pages ' +
      'WHERE chapter_id = ?').get(chapterId).m;
    const written = [];
    try {
      prepared.forEach((p, i) => {
        let imageUrl = p.url;
        let fileName = null;
        let mime = '';
        let sizeBytes = null;
        if (p.decoded) {
          fileName = catalogLib.saveUpload(uploadsDir, p.decoded);
          written.push(fileName);
          imageUrl = '/uploads/' + fileName;
          mime = p.decoded.mime;
          sizeBytes = p.decoded.sizeBytes;
        }
        db.prepare(`INSERT INTO catalog_pages
          (id, chapter_id, page_number, image_url, file_name, mime,
           size_bytes, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`)
          .run(newId('pg-'), chapterId, start + i + 1, imageUrl,
            fileName, mime, sizeBytes, now());
      });
    } catch (e) {
      written.forEach((name) => catalogLib.deleteUpload(uploadsDir, name));
      throw e;
    }
    return catalogLib.listPages(db, chapterId);
  }

  function chapterFiles(chapterId) {
    return db.prepare(
      'SELECT file_name FROM catalog_pages WHERE chapter_id = ? ' +
      'AND file_name IS NOT NULL').all(chapterId)
      .map((r) => r.file_name);
  }

  app.get('/api/admin/catalog/works', ...adminOnly, (req, res) => {
    const out = catalogLib.listWorks(db, {
      q: req.query.q || '', genre: req.query.genre || '',
      status: req.query.status || '', sort: req.query.sort || 'updated',
      page: req.query.page, limit: req.query.limit, includeDrafts: true,
    });
    res.json(out);
  });

  app.post('/api/admin/catalog/works', ...adminOnly, (req, res) => {
    const checked = catalogLib.validateWorkInput(req.body, false);
    if (checked.error) return err(res, 400, checked.error, checked.detail);
    const v = checked.value;
    const cover = decodeCoverInput(req.body);
    if (cover && cover.error) return err(res, 400, cover.error, cover.detail);
    let id = v.id || catalogLib.slugify(v.title) ||
      catalogLib.generatedWorkId();
    if (catalogLib.getWorkRow(db, id, true)) {
      if (v.id) {
        return err(res, 409, 'work_exists',
          'يوجد عمل بالمعرّف «' + id + '» أصلًا.');
      }
      id = id + '-' + catalogLib.generatedWorkId().slice(2, 8);
    }
    let coverFile = null;
    let coverUrl = v.coverUrl || '';
    if (cover) {
      coverFile = catalogLib.saveUpload(uploadsDir, cover);
      coverUrl = '/uploads/' + coverFile;
    }
    try {
      db.prepare(`INSERT INTO catalog_works
        (id, title, author, description, genres_json, status, year,
         cover_url, cover_file, published, created_by, created_at, updated_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`)
        .run(id, v.title, v.author || '', v.description || '',
          JSON.stringify(v.genres || []), v.status || 'ongoing',
          v.year != null ? v.year : null, coverUrl, coverFile,
          v.published != null ? v.published : 1, req.user.id, now(), now());
    } catch (e) {
      if (coverFile) catalogLib.deleteUpload(uploadsDir, coverFile);
      throw e;
    }
    invalidateCatalogCache();
    const row = catalogLib.getWorkRow(db, id, true);
    res.status(201).json({
      work: catalogLib.serializeWork(db, row, { admin: true }),
    });
  });

  app.get('/api/admin/catalog/works/:id', ...adminOnly, (req, res) => {
    const row = catalogLib.getWorkRow(db, req.params.id, true);
    if (!row) return err(res, 404, 'not_found', 'العمل غير موجود.');
    res.json({
      work: catalogLib.serializeWork(db, row, { admin: true }),
      chapters: catalogLib.listChapters(db, row.id, true),
    });
  });

  app.patch('/api/admin/catalog/works/:id', ...adminOnly, (req, res) => {
    const row = catalogLib.getWorkRow(db, req.params.id, true);
    if (!row) return err(res, 404, 'not_found', 'العمل غير موجود.');
    const checked = catalogLib.validateWorkInput(req.body, true);
    if (checked.error) return err(res, 400, checked.error, checked.detail);
    const v = checked.value;
    const cover = decodeCoverInput(req.body);
    if (cover && cover.error) return err(res, 400, cover.error, cover.detail);
    const fields = {};
    if (v.title != null) fields.title = v.title;
    if (v.author != null) fields.author = v.author;
    if (v.description != null) fields.description = v.description;
    if (v.genres != null) fields.genres_json = JSON.stringify(v.genres);
    if (v.status != null) fields.status = v.status;
    if (v.year !== undefined) fields.year = v.year;
    if (v.published != null) fields.published = v.published;
    let newCoverFile = null;
    if (cover) {
      newCoverFile = catalogLib.saveUpload(uploadsDir, cover);
      fields.cover_url = '/uploads/' + newCoverFile;
      fields.cover_file = newCoverFile;
    } else if (v.coverUrl != null) {
      fields.cover_url = v.coverUrl;
      fields.cover_file = null;
    }
    const keys = Object.keys(fields);
    if (keys.length) {
      db.prepare('UPDATE catalog_works SET ' +
        keys.map((k) => k + ' = ?').join(', ') +
        ', updated_at = ? WHERE id = ?')
        .run(...keys.map((k) => fields[k]), now(), row.id);
      if (row.cover_file && fields.cover_file !== undefined &&
          row.cover_file !== fields.cover_file) {
        catalogLib.deleteUpload(uploadsDir, row.cover_file);
      }
    }
    invalidateCatalogCache();
    res.json({
      work: catalogLib.serializeWork(
        db, catalogLib.getWorkRow(db, row.id, true), { admin: true }),
    });
  });

  app.delete('/api/admin/catalog/works/:id', ...adminOnly, (req, res) => {
    const row = catalogLib.getWorkRow(db, req.params.id, true);
    if (!row) return err(res, 404, 'not_found', 'العمل غير موجود.');
    const files = db.prepare(`
      SELECT p.file_name FROM catalog_pages p
      JOIN catalog_chapters c ON c.id = p.chapter_id
      WHERE c.work_id = ? AND p.file_name IS NOT NULL`)
      .all(row.id).map((r) => r.file_name);
    if (row.cover_file) files.push(row.cover_file);
    db.prepare('DELETE FROM catalog_works WHERE id = ?').run(row.id);
    /* اشتراكات جرس عمل محذوف لا معنى لها؛ الإشعارات القديمة تبقى
       بعنوان العمل المحفوظ فيها كسجل تاريخي */
    db.prepare('DELETE FROM work_notification_subscriptions WHERE work_id = ?')
      .run(row.id);
    files.forEach((name) => catalogLib.deleteUpload(uploadsDir, name));
    invalidateCatalogCache();
    res.json({ ok: true });
  });

  app.post('/api/admin/catalog/works/:id/chapters', ...adminOnly,
    (req, res) => {
      const work = catalogLib.getWorkRow(db, req.params.id, true);
      if (!work) return err(res, 404, 'not_found', 'العمل غير موجود.');
      const checked = catalogLib.validateChapterInput(req.body, false);
      if (checked.error) return err(res, 400, checked.error, checked.detail);
      const v = checked.value;
      if (catalogLib.getChapterRow(db, work.id, v.number, true)) {
        return err(res, 409, 'chapter_exists',
          'الفصل ' + v.number + ' موجود أصلًا في هذا العمل.');
      }
      const pagesChecked = preparePagesInput(req.body && req.body.pages);
      if (pagesChecked.error) {
        return err(res, 400, pagesChecked.error, pagesChecked.detail);
      }
      const chapterId = newId('ch-');
      let pages;
      db.exec('BEGIN');
      try {
        db.prepare(`INSERT INTO catalog_chapters
          (id, work_id, number, title, published, created_at, updated_at)
          VALUES (?, ?, ?, ?, ?, ?, ?)`)
          .run(chapterId, work.id, v.number, v.title || '',
            v.published != null ? v.published : 1, now(), now());
        pages = insertPreparedPages(chapterId, pagesChecked.prepared);
        db.exec('COMMIT');
      } catch (e) {
        try { db.exec('ROLLBACK'); } catch (_) { /* لا معاملة */ }
        throw e;
      }
      touchWork(work.id);
      if ((v.published == null || v.published) && work.published) {
        queueChapterPush(work, v.number);
      }
      const row = db.prepare('SELECT * FROM catalog_chapters WHERE id = ?')
        .get(chapterId);
      res.status(201).json({
        chapter: catalogLib.serializeChapter(db, row, { admin: true }),
        pages,
      });
    });

  app.get('/api/admin/catalog/chapters/:chapterId', ...adminOnly,
    (req, res) => {
      const row = db.prepare('SELECT * FROM catalog_chapters WHERE id = ?')
        .get(req.params.chapterId);
      if (!row) return err(res, 404, 'not_found', 'الفصل غير موجود.');
      res.json({
        chapter: catalogLib.serializeChapter(db, row, { admin: true }),
        pages: catalogLib.listPages(db, row.id),
      });
    });

  app.patch('/api/admin/catalog/chapters/:chapterId', ...adminOnly,
    (req, res) => {
      const row = db.prepare('SELECT * FROM catalog_chapters WHERE id = ?')
        .get(req.params.chapterId);
      if (!row) return err(res, 404, 'not_found', 'الفصل غير موجود.');
      const checked = catalogLib.validateChapterInput(req.body, true);
      if (checked.error) return err(res, 400, checked.error, checked.detail);
      const v = checked.value;
      if (v.number != null && v.number !== row.number) {
        const clash = catalogLib.getChapterRow(db, row.work_id, v.number, true);
        if (clash) {
          return err(res, 409, 'chapter_exists',
            'الفصل ' + v.number + ' موجود أصلًا في هذا العمل.');
        }
      }
      const fields = {};
      if (v.number != null) fields.number = v.number;
      if (v.title != null) fields.title = v.title;
      if (v.published != null) fields.published = v.published;
      const keys = Object.keys(fields);
      if (keys.length) {
        db.prepare('UPDATE catalog_chapters SET ' +
          keys.map((k) => k + ' = ?').join(', ') +
          ', updated_at = ? WHERE id = ?')
          .run(...keys.map((k) => fields[k]), now(), row.id);
      }
      touchWork(row.work_id);
      if (!row.published && fields.published) {
        const work = catalogLib.getWorkRow(db, row.work_id, true);
        if (work && work.published) {
          queueChapterPush(work,
            fields.number != null ? fields.number : row.number);
        }
      }
      res.json({
        chapter: catalogLib.serializeChapter(db,
          db.prepare('SELECT * FROM catalog_chapters WHERE id = ?')
            .get(row.id), { admin: true }),
      });
    });

  app.delete('/api/admin/catalog/chapters/:chapterId', ...adminOnly,
    (req, res) => {
      const row = db.prepare('SELECT * FROM catalog_chapters WHERE id = ?')
        .get(req.params.chapterId);
      if (!row) return err(res, 404, 'not_found', 'الفصل غير موجود.');
      const files = chapterFiles(row.id);
      db.prepare('DELETE FROM catalog_chapters WHERE id = ?').run(row.id);
      files.forEach((name) => catalogLib.deleteUpload(uploadsDir, name));
      touchWork(row.work_id);
      res.json({ ok: true });
    });

  app.post('/api/admin/catalog/chapters/:chapterId/pages', ...adminOnly,
    (req, res) => {
      const row = db.prepare('SELECT * FROM catalog_chapters WHERE id = ?')
        .get(req.params.chapterId);
      if (!row) return err(res, 404, 'not_found', 'الفصل غير موجود.');
      const input = req.body && (req.body.pages != null
        ? req.body.pages : [req.body]);
      const pagesChecked = preparePagesInput(input);
      if (pagesChecked.error) {
        return err(res, 400, pagesChecked.error, pagesChecked.detail);
      }
      if (!pagesChecked.prepared.length) {
        return err(res, 400, 'invalid_pages', 'أضف صفحة واحدة على الأقل.');
      }
      const pages = insertPreparedPages(row.id, pagesChecked.prepared);
      db.prepare('UPDATE catalog_chapters SET updated_at = ? WHERE id = ?')
        .run(now(), row.id);
      touchWork(row.work_id);
      res.status(201).json({ pages });
    });

  app.put('/api/admin/catalog/chapters/:chapterId/pages/order',
    ...adminOnly, (req, res) => {
      const row = db.prepare('SELECT * FROM catalog_chapters WHERE id = ?')
        .get(req.params.chapterId);
      if (!row) return err(res, 404, 'not_found', 'الفصل غير موجود.');
      const order = req.body && req.body.order;
      const current = catalogLib.listPages(db, row.id);
      if (!Array.isArray(order) || order.length !== current.length ||
          new Set(order).size !== order.length ||
          order.some((id) => !current.some((p) => p.id === id))) {
        return err(res, 400, 'invalid_order',
          'order يجب أن يحتوي معرّفات صفحات الفصل كلها مرة واحدة.');
      }
      db.exec('BEGIN');
      try {
        order.forEach((id, i) => {
          db.prepare('UPDATE catalog_pages SET page_number = ? WHERE id = ?')
            .run(-(i + 1), id);
        });
        order.forEach((id, i) => {
          db.prepare('UPDATE catalog_pages SET page_number = ? WHERE id = ?')
            .run(i + 1, id);
        });
        db.exec('COMMIT');
      } catch (e) {
        try { db.exec('ROLLBACK'); } catch (_) { /* لا معاملة */ }
        throw e;
      }
      touchWork(row.work_id);
      res.json({ pages: catalogLib.listPages(db, row.id) });
    });

  app.patch('/api/admin/catalog/pages/:pageId', ...adminOnly, (req, res) => {
    const row = db.prepare('SELECT * FROM catalog_pages WHERE id = ?')
      .get(req.params.pageId);
    if (!row) return err(res, 404, 'not_found', 'الصفحة غير موجودة.');
    const body = req.body || {};
    const fields = {};
    let newFile = null;
    if (body.dataUrl != null) {
      const decoded = catalogLib.decodeImageUpload(
        body.dataUrl, catalogLib.maxPageBytes());
      if (decoded.error) return err(res, 400, decoded.error, decoded.detail);
      newFile = catalogLib.saveUpload(uploadsDir, decoded);
      fields.image_url = '/uploads/' + newFile;
      fields.file_name = newFile;
      fields.mime = decoded.mime;
      fields.size_bytes = decoded.sizeBytes;
    } else if (body.url != null) {
      const url = String(body.url).trim();
      if (!catalogLib.isValidImageUrl(url)) {
        return err(res, 400, 'invalid_page_url',
          'رابط صفحة غير صالح: يجب http/https تملك حق استخدامه.');
      }
      fields.image_url = url;
      fields.file_name = null;
      fields.mime = '';
      fields.size_bytes = null;
    }
    if (body.pageNumber != null) {
      const n = strictNumInt(body.pageNumber, 1, 100000);
      if (n == null) {
        if (newFile) catalogLib.deleteUpload(uploadsDir, newFile);
        return err(res, 400, 'invalid_page', 'رقم صفحة غير صالح.');
      }
      const clash = db.prepare(
        'SELECT id FROM catalog_pages WHERE chapter_id = ? AND page_number = ?')
        .get(row.chapter_id, n);
      if (clash && clash.id !== row.id) {
        if (newFile) catalogLib.deleteUpload(uploadsDir, newFile);
        return err(res, 409, 'page_exists',
          'الصفحة ' + n + ' موجودة أصلًا؛ استخدم إعادة الترتيب.');
      }
      fields.page_number = n;
    }
    const keys = Object.keys(fields);
    if (keys.length) {
      db.prepare('UPDATE catalog_pages SET ' +
        keys.map((k) => k + ' = ?').join(', ') + ' WHERE id = ?')
        .run(...keys.map((k) => fields[k]), row.id);
      if (row.file_name && fields.file_name !== undefined &&
          row.file_name !== fields.file_name) {
        catalogLib.deleteUpload(uploadsDir, row.file_name);
      }
    }
    const chapter = db.prepare('SELECT * FROM catalog_chapters WHERE id = ?')
      .get(row.chapter_id);
    if (chapter) touchWork(chapter.work_id);
    res.json({
      page: catalogLib.serializePage(
        db.prepare('SELECT * FROM catalog_pages WHERE id = ?').get(row.id)),
    });
  });

  app.delete('/api/admin/catalog/pages/:pageId', ...adminOnly, (req, res) => {
    const row = db.prepare('SELECT * FROM catalog_pages WHERE id = ?')
      .get(req.params.pageId);
    if (!row) return err(res, 404, 'not_found', 'الصفحة غير موجودة.');
    const chapter = db.prepare('SELECT * FROM catalog_chapters WHERE id = ?')
      .get(row.chapter_id);
    db.prepare('DELETE FROM catalog_pages WHERE id = ?').run(row.id);
    if (row.file_name) catalogLib.deleteUpload(uploadsDir, row.file_name);
    if (chapter) touchWork(chapter.work_id);
    res.json({ ok: true });
  });


  /* ---------- المرحلة 4: إشعارات Web Push للفصول الجديدة ----------
   * مفاتيح VAPID من البيئة (lib/push.js؛ توليد: node lib/push.js).
   * بلا مفاتيح: Push معطّل بصراحة والواجهة تعتمد الفحص الدوري
   * الداخلي. الاشتراك لضيف أو مسجّل؛ الاستهداف بمفضلة المتصفح
   * المرسلة مع الاشتراك وبمفضلة الحساب المزامَنة معًا. */
  const pushCfg = pushLib.pushConfig(options.push || {});
  const pushFetch = (options.push && options.push.fetchImpl) || null;
  const pushLookup = (options.push && options.push.lookup) || null;

  app.get('/api/push/config', (req, res) => {
    res.json({
      configured: !!pushCfg,
      publicKey: pushCfg ? pushCfg.publicKey : null,
    });
  });

  app.post('/api/push/subscribe', optionalAuth, async (req, res) => {
    if (!pushCfg) {
      return err(res, 503, 'push_not_configured',
        'إشعارات Push غير مهيأة على هذا السيرفر (مفاتيح VAPID).');
    }
    const sub = pushLib.validateSubscription(
      req.body && (req.body.subscription || req.body));
    if (!sub) {
      return err(res, 400, 'invalid_subscription',
        'اشتراك Push غير صالح: endpoint https عام ومفاتيح p256dh/auth مطلوبة.');
    }
    /* SSRF: فحص DNS عند الاشتراك — مضيف يحلّ لعنوان خاص/محلي
       يُرفض الآن لا عند الإرسال فقط. (درز الاختبار fetchImpl بلا
       lookup يتجاوز DNS وحده؛ الإنتاج بلا fetchImpl يفحص دائمًا،
       والفحص النحوي في validateSubscription لا يُتجاوز أبدًا.) */
    if (!pushFetch || pushLookup) {
      const resolved = await pushLib.resolvePublicPushEndpoint(
        sub.endpoint, pushLookup || undefined);
      if (!resolved) {
        return err(res, 400, 'invalid_subscription',
          'اشتراك Push غير صالح: endpoint يجب أن يكون نطاقًا عامًا.');
      }
    }
    const favorites = Array.isArray(req.body && req.body.favorites)
      ? [...new Set(req.body.favorites.map((x) => String(x))
          .filter((x) => WORK_ID_RE.test(x)))].slice(0, 500)
      : [];
    db.prepare(`INSERT INTO push_subscriptions
        (endpoint, user_id, p256dh, auth, favorites_json, created_at, updated_at)
        VALUES (?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT(endpoint) DO UPDATE SET
          user_id = excluded.user_id, p256dh = excluded.p256dh,
          auth = excluded.auth, favorites_json = excluded.favorites_json,
          updated_at = excluded.updated_at`)
      .run(sub.endpoint, req.user ? req.user.id : null, sub.p256dh,
        sub.auth, JSON.stringify(favorites), now(), now());
    res.status(201).json({ ok: true, favorites: favorites.length });
  });

  function deletePushSubscription(endpoint) {
    if (!endpoint) return 0;
    return db.prepare('DELETE FROM push_subscriptions WHERE endpoint = ?')
      .run(String(endpoint)).changes;
  }

  app.post('/api/push/unsubscribe', optionalAuth, (req, res) => {
    const endpoint = req.body && req.body.endpoint;
    if (!endpoint) {
      return err(res, 400, 'invalid_subscription', 'endpoint مطلوب.');
    }
    res.json({ ok: true, removed: deletePushSubscription(endpoint) });
  });
  app.delete('/api/push/subscribe', optionalAuth, (req, res) => {
    const endpoint = (req.body && req.body.endpoint) || req.query.endpoint;
    if (!endpoint) {
      return err(res, 400, 'invalid_subscription', 'endpoint مطلوب.');
    }
    res.json({ ok: true, removed: deletePushSubscription(endpoint) });
  });

  /*
   * إشعار فصل جديد (المرحلة ج) — لا يرمي أبدًا ولا يعطّل النشر:
   * 1) إشعارات داخل الموقع تُنشأ خادميًا لمشتركي العمل (جرس صريح
   *    أو مفضلة بلا إلغاء صريح) مع احترام إعداد الفصول العام،
   *    حتى لو Push غير مهيأ أصلًا، وبمفتاح منع تكرار لكل فصل.
   * 2) Web Push لأجهزة المشتركين فقط: جهاز مرتبط بحساب مشترك
   *    ومفعّل الإعداد، أو جهاز ضيف قائمة أعماله المرسلة مع اشتراك
   *    الجهاز تتضمن العمل (اشتراك الضيف لكل عمل). من ألغى الجرس
   *    صراحة أو عطّل الإعداد العام لا يصله شيء ولو بقيت قائمة
   *    جهازه قديمة. الاشتراكات المنتهية (404/410) تُحذف فورًا.
   */
  async function notifyNewChapter(work, chapterNumber) {
    const result = { created: 0, sent: 0, removed: 0, failed: 0,
      skipped: !pushCfg, recipients: 0 };
    if (!work) return result;
    try {
      const eligible = new Set();
      for (const userId of chapterNotificationUserIds(work.id)) {
        const user = userById(userId);
        if (!user || !user.email_verified_at) continue;
        if (!notificationSettingsOf(user).chapters) continue;
        eligible.add(userId);
        if (createNotification({
          userId, kind: 'chapters', type: 'new_chapter',
          workId: work.id, chapter: chapterNumber,
          data: { workTitle: work.title },
          dedupeKey: 'chapter:' + work.id + ':' + chapterNumber,
        })) result.created++;
      }
      result.recipients = eligible.size;
      if (!pushCfg) return result;
      const subs = db.prepare('SELECT * FROM push_subscriptions').all()
        .filter((sub) => {
          if (sub.user_id) return eligible.has(sub.user_id);
          try {
            return JSON.parse(sub.favorites_json || '[]').includes(work.id);
          } catch (e) { return false; }
        });
      const payload = {
        title: 'فصل جديد',
        body: work.title + ' — الفصل ' + chapterNumber,
        url: './index.html#/work/' + encodeURIComponent(work.id),
        tag: 'chapter-' + work.id + '-' + chapterNumber,
      };
      for (const sub of subs) {
        /* إعادة فحص SSRF عند كل إرسال داخل sendPush (اشتراكات
           قديمة مخزنة قبل الحظر أو DNS تغيّر لخاص تُحظر وتُحذف) */
        const out = await pushLib.sendPush(pushCfg, {
          endpoint: sub.endpoint, p256dh: sub.p256dh, auth: sub.auth,
        }, payload, pushFetch || undefined,
        pushLookup ? { lookup: pushLookup } : undefined);
        if (out.gone || out.blocked) {
          result.removed += deletePushSubscription(sub.endpoint);
        } else if (out.status >= 200 && out.status < 300) {
          result.sent++;
        } else {
          result.failed++;
        }
      }
    } catch (e) { /* الإشعار لا يكسر النشر أبدًا */ }
    return result;
  }
  /* للاختبارات والتشخيص: آخر وعد إشعار ونتائجه */
  app.locals.push = { configured: !!pushCfg, notifyNewChapter };
  function queueChapterPush(work, chapterNumber) {
    app.locals.lastPushPromise = notifyNewChapter(work, chapterNumber)
      .catch(() => null);
    return app.locals.lastPushPromise;
  }

  /* ---------- التوصيات الحقيقية ---------- */
  function recJson(row, viewer) {
    const author = userById(row.user_id);
    const score = db.prepare(
      'SELECT COALESCE(SUM(value), 0) AS s FROM recommendation_votes WHERE rec_id = ?')
      .get(row.id).s;
    const mine = viewer ? db.prepare(
      'SELECT value FROM recommendation_votes WHERE rec_id = ? AND user_id = ?')
      .get(row.id, viewer.id) : null;
    return {
      id: row.id, from: row.from_work, to: row.to_work, text: row.text,
      votes: score, myVote: mine ? mine.value : 0,
      mine: !!viewer && viewer.id === row.user_id,
      author: author ? author.display_name : '',
      authorUsername: author ? author.username : '',
      authorBadges: author ? badgesOf(author)
        : { developer: false, premium: false },
      authorLevel: author ? readingLevelFor(author.id) : null,
      createdAt: row.created_at,
    };
  }

  app.get('/api/recommendations', optionalAuth, (req, res) => {
    const rows = db.prepare(
      'SELECT * FROM recommendations WHERE deleted = 0 ORDER BY created_at DESC LIMIT 200')
      .all();
    res.json({ recommendations: rows.map((r) => recJson(r, req.user)) });
  });

  app.post('/api/recommendations', requireAuth, (req, res) => {
    const from = String((req.body && req.body.from) || '');
    const to = String((req.body && req.body.to) || '');
    const text = String((req.body && req.body.text) || '').trim();
    if (!WORK_ID_RE.test(from) || !WORK_ID_RE.test(to) || from === to) {
      return err(res, 400, 'invalid_works', 'اختر عملين مختلفين.');
    }
    if (!text || text.length > 1000) {
      return err(res, 400, 'invalid_text', 'نص التوصية مطلوب (حتى 1000 حرف).');
    }
    if (containsBanned(text)) {
      return err(res, 400, 'banned_word', 'يحتوي النص على كلمة محظورة.');
    }
    const id = newId('rec-');
    db.prepare(`INSERT INTO recommendations (id, user_id, from_work, to_work, text, created_at)
      VALUES (?, ?, ?, ?, ?, ?)`).run(id, req.user.id, from, to, text, now());
    const row = db.prepare('SELECT * FROM recommendations WHERE id = ?').get(id);
    res.status(201).json({ recommendation: recJson(row, req.user) });
  });

  app.post('/api/recommendations/:id/vote', requireAuth, (req, res) => {
    const row = db.prepare('SELECT * FROM recommendations WHERE id = ? AND deleted = 0')
      .get(req.params.id);
    if (!row) return err(res, 404, 'not_found', 'التوصية غير موجودة.');
    const value = strictNumInt(req.body && req.body.value, -1, 1);
    if (value == null) {
      return err(res, 400, 'invalid_value', 'القيمة -1 أو 0 أو 1.');
    }
    if (value === 0) {
      db.prepare('DELETE FROM recommendation_votes WHERE rec_id = ? AND user_id = ?')
        .run(row.id, req.user.id);
    } else {
      db.prepare(`INSERT OR REPLACE INTO recommendation_votes (rec_id, user_id, value)
        VALUES (?, ?, ?)`).run(row.id, req.user.id, value);
    }
    res.json({ recommendation: recJson(row, req.user) });
  });

  app.delete('/api/recommendations/:id', requireAuth, (req, res) => {
    const row = db.prepare('SELECT * FROM recommendations WHERE id = ?').get(req.params.id);
    if (!row || row.deleted) return err(res, 404, 'not_found', 'التوصية غير موجودة.');
    if (row.user_id !== req.user.id && req.user.role !== 'admin') {
      return err(res, 403, 'forbidden', 'الحذف لصاحب التوصية أو المشرف فقط.');
    }
    db.prepare('UPDATE recommendations SET deleted = 1 WHERE id = ?').run(row.id);
    res.json({ ok: true });
  });

  /* ===== المرحلة ب: جلسات قراءة خادمية وشارات ومستويات =====
   * وقت القراءة يحسبه السيرفر بنفسه من نبضات أثناء فتح القارئ:
   * جلسة تُفتح عند دخول القارئ (عمل/فصل منشورين في الكتالوج)،
   * نبضات دورية، والسيرفر يراكم الزمن بطوابعه هو: حد أقصى لكل
   * نبضة (الفجوة الطويلة لا تُحتسب إلا بحدها) وحد يومي معقول،
   * ونبضات بلا جلسة/منتهية/مكررة بسرعة غير منطقية تُرفض أو
   * تُهمل، وجلسة واحدة مفتوحة لكل حساب (لا تضاعف بجلسات
   * متوازية/أجهزة متزامنة). لا يقبل السيرفر أي مجموع ساعات أو
   * ستريك أو مستوى مرسَل من الواجهة — تُتجاهل تلك الحقول كليًا.
   * الستريك من أيام قراءة فعلية (زمن مُحتسب > 0) بحدود يوم UTC
   * افتراضيًا (READING_TZ_OFFSET_MIN للإزاحة). الفصول المكتملة
   * من أحداث إكمال موثقة بجلسة مطابقة بزمن مُحتسب كافٍ. */
  function readingDayKey(ts) {
    return readingLib.dayKeyAt(ts, readingTzOffsetMin());
  }
  /* إضافة زمن مُحتسب لأيام القراءة مع تقسيم عند حد اليوم وحد يومي.
     يعيد ما احتُسب فعليًا (ms) بعد الحد اليومي. */
  function creditReadingDays(userId, endTs, creditMs) {
    if (creditMs <= 0) return 0;
    const offset = readingTzOffsetMin();
    const capMs = readingDailyCapSec() * 1000;
    let cursor = endTs - creditMs;
    let allowed = 0;
    while (cursor < endTs) {
      const dayStart = readingLib.dayStartAt(cursor, offset);
      const segEnd = Math.min(endTs, dayStart + 86400000);
      const day = readingLib.dayKeyAt(cursor, offset);
      const row = db.prepare(
        'SELECT credited_ms FROM reading_days WHERE user_id = ? AND day = ?')
        .get(userId, day);
      const already = row ? row.credited_ms : 0;
      const segAllowed = Math.max(0,
        Math.min(segEnd - cursor, capMs - already));
      if (segAllowed > 0) {
        db.prepare(`INSERT INTO reading_days (user_id, day, credited_ms)
          VALUES (?, ?, ?)
          ON CONFLICT(user_id, day) DO UPDATE
          SET credited_ms = credited_ms + excluded.credited_ms`)
          .run(userId, day, segAllowed);
        allowed += segAllowed;
      }
      cursor = segEnd;
    }
    return allowed;
  }
  /* احتساب فجوة نبضة/إغلاق لجلسة: بحد النبضة والحد اليومي.
     يعيد {creditedMs, gapMs, tooFast, idleExpired}. */
  function creditSessionGap(session, atTs) {
    const gapMs = atTs - session.last_heartbeat_at;
    if (gapMs < readingMinGapSec() * 1000) {
      return { creditedMs: 0, gapMs, tooFast: true, idleExpired: false };
    }
    const idleExpired = gapMs > readingIdleSec() * 1000;
    const wantedMs = Math.min(gapMs, readingMaxCreditSec() * 1000);
    const creditedMs = creditReadingDays(session.user_id, atTs, wantedMs);
    return { creditedMs, gapMs, tooFast: false, idleExpired };
  }
  function closeReadingSession(session, reason, atTs) {
    db.prepare(`UPDATE reading_sessions
      SET status = 'closed', closed_at = ?, close_reason = ?
      WHERE id = ?`).run(atTs, reason, session.id);
  }
  function publishedChapter(workId, chapter) {
    const work = catalogLib.getWorkRow(db, workId, false);
    if (!work) return null;
    const row = catalogLib.getChapterRow(db, workId, chapter, false);
    return row ? { work, chapter: row } : null;
  }
  function sessionJson(session, extra) {
    return Object.assign({
      sessionId: session.id, workId: session.work_id,
      chapter: session.chapter, status: session.status,
      creditedSeconds: Math.floor(session.credited_ms / 1000),
      heartbeatIntervalSec: 15,
      maxCreditPerHeartbeatSec: readingMaxCreditSec(),
      serverTime: now(),
    }, extra || {});
  }

  app.post('/api/reading/sessions', requireAuth, (req, res) => {
    const workId = String((req.body && req.body.workId) || '');
    const chapter = strictNumInt(req.body && req.body.chapter, 1, 100000);
    if (!WORK_ID_RE.test(workId) || chapter == null) {
      return err(res, 400, 'invalid_chapter',
        'عمل وفصل صالحان مطلوبان لفتح جلسة قراءة.');
    }
    if (!publishedChapter(workId, chapter)) {
      return err(res, 404, 'chapter_not_found',
        'هذا الفصل غير منشور في كتالوج الموقع.');
    }
    const t = now();
    /* جلسة مفتوحة واحدة لكل حساب: الجديدة تغلق السابقة (بلا
       احتساب إضافي بعد آخر نبضة لها) فلا تتضاعف الساعات */
    db.prepare(`UPDATE reading_sessions
      SET status = 'closed', closed_at = ?, close_reason = 'replaced'
      WHERE user_id = ? AND status = 'open'`).run(t, req.user.id);
    const session = {
      id: newId('rs-'), user_id: req.user.id, work_id: workId,
      chapter, status: 'open', started_at: t, last_heartbeat_at: t,
      last_seq: 0, heartbeat_count: 0, credited_ms: 0,
    };
    db.prepare(`INSERT INTO reading_sessions
      (id, user_id, work_id, chapter, status, started_at,
       last_heartbeat_at, last_seq, heartbeat_count, credited_ms)
      VALUES (?, ?, ?, ?, 'open', ?, ?, 0, 0, 0)`)
      .run(session.id, session.user_id, workId, chapter, t, t);
    res.status(201).json({ session: sessionJson(session) });
  });

  function ownReadingSession(req, res) {
    const session = db.prepare(
      'SELECT * FROM reading_sessions WHERE id = ? AND user_id = ?')
      .get(String(req.params.id || ''), req.user.id);
    if (!session) {
      err(res, 404, 'session_not_found', 'جلسة القراءة غير موجودة.');
      return null;
    }
    return session;
  }

  app.post('/api/reading/sessions/:id/heartbeat', requireAuth, (req, res) => {
    const session = ownReadingSession(req, res);
    if (!session) return;
    if (session.status !== 'open') {
      return res.status(410).json({
        error: 'session_closed',
        detail: 'جلسة القراءة مغلقة — افتح جلسة جديدة.',
        session: sessionJson(session),
      });
    }
    const seq = req.body && req.body.seq != null
      ? strictNumInt(req.body.seq, 0, Number.MAX_SAFE_INTEGER) : null;
    if (req.body && req.body.seq != null &&
        (seq == null || seq <= session.last_seq)) {
      /* نبضة مكررة/قديمة: تُهمل بلا احتساب ولا تحديث طابع */
      return res.json({ ok: true, ignored: 'duplicate_seq',
        creditedSeconds: 0, session: sessionJson(session) });
    }
    /* أي مجموع ساعات/ثوانٍ مرسَل في الجسم يُتجاهل كليًا: الاحتساب
       من فجوة طوابع السيرفر فقط وبحدّي النبضة واليوم */
    const t = now();
    const result = creditSessionGap(session, t);
    if (result.tooFast) {
      return res.json({ ok: true, ignored: 'too_fast',
        creditedSeconds: 0, session: sessionJson(session) });
    }
    session.credited_ms += result.creditedMs;
    session.heartbeat_count += 1;
    session.last_heartbeat_at = t;
    if (seq != null) session.last_seq = seq;
    db.prepare(`UPDATE reading_sessions SET credited_ms = ?,
      heartbeat_count = ?, last_heartbeat_at = ?, last_seq = ?
      WHERE id = ?`).run(session.credited_ms, session.heartbeat_count,
      t, session.last_seq, session.id);
    if (result.idleExpired) {
      /* خمول طويل: احتُسب حد النبضة فقط وأُغلقت الجلسة */
      closeReadingSession(session, 'idle', t);
      session.status = 'closed';
      return res.status(410).json({
        error: 'session_idle_expired',
        detail: 'انتهت جلسة القراءة للخمول — افتح جلسة جديدة.',
        creditedSeconds: Math.floor(result.creditedMs / 1000),
        session: sessionJson(session),
      });
    }
    res.json({ ok: true,
      creditedSeconds: Math.floor(result.creditedMs / 1000),
      session: sessionJson(session) });
  });

  app.post('/api/reading/sessions/:id/close', requireAuth, (req, res) => {
    const session = ownReadingSession(req, res);
    if (!session) return;
    if (session.status !== 'open') {
      return res.json({ ok: true, alreadyClosed: true,
        creditedSeconds: 0, session: sessionJson(session) });
    }
    const t = now();
    const result = creditSessionGap(session, t);
    session.credited_ms += result.creditedMs;
    session.last_heartbeat_at = t;
    db.prepare(`UPDATE reading_sessions SET credited_ms = ?,
      last_heartbeat_at = ? WHERE id = ?`)
      .run(session.credited_ms, t, session.id);
    closeReadingSession(session, 'exit', t);
    session.status = 'closed';
    res.json({ ok: true,
      creditedSeconds: Math.floor(result.creditedMs / 1000),
      session: sessionJson(session) });
  });

  /* إكمال فصل موثّق: جلسة قراءة لنفس المستخدم/العمل/الفصل بزمن
     مُحتسب خادميًا لا يقل عن الحد، وفصل منشور فعليًا. يصلح
     لطابور دون إنترنت: الجلسة قد تكون مغلقة عند عودة الاتصال،
     ويُسجَّل الإكمال بوقت السيرفر عند المزامنة (لا وقت العميل).
     بلا جلسة موثقة لا إكمال رسمي — علامة الإكمال المحلية على
     الجهاز تبقى حالة جهاز ولا تدخل العدد الخادمي. */
  app.post('/api/reading/complete', requireAuth, (req, res) => {
    const workId = String((req.body && req.body.workId) || '');
    const chapter = strictNumInt(req.body && req.body.chapter, 1, 100000);
    const sessionId = String((req.body && req.body.sessionId) || '');
    if (!WORK_ID_RE.test(workId) || chapter == null) {
      return err(res, 400, 'invalid_chapter', 'عمل وفصل صالحان مطلوبان.');
    }
    if (!publishedChapter(workId, chapter)) {
      return err(res, 404, 'chapter_not_found',
        'هذا الفصل غير منشور في كتالوج الموقع.');
    }
    const existing = db.prepare(`SELECT * FROM completed_chapters
      WHERE user_id = ? AND work_id = ? AND chapter = ?`)
      .get(req.user.id, workId, chapter);
    if (existing) {
      return res.json({ ok: true, alreadyCompleted: true,
        completedChapters: completedCount(req.user.id) });
    }
    const session = sessionId ? db.prepare(
      'SELECT * FROM reading_sessions WHERE id = ? AND user_id = ?')
      .get(sessionId, req.user.id) : null;
    if (!session || session.work_id !== workId ||
        session.chapter !== chapter) {
      return err(res, 422, 'session_required',
        'إكمال الفصل الرسمي يحتاج جلسة قراءة موثقة لنفس الفصل.');
    }
    if (session.credited_ms < readingCompleteMinCreditSec() * 1000) {
      return err(res, 422, 'session_too_short',
        'زمن القراءة الموثق في هذه الجلسة غير كافٍ لتوثيق الإكمال بعد.');
    }
    db.prepare(`INSERT OR IGNORE INTO completed_chapters
      (user_id, work_id, chapter, session_id, completed_at)
      VALUES (?, ?, ?, ?, ?)`)
      .run(req.user.id, workId, chapter, session.id, now());
    res.status(201).json({ ok: true, alreadyCompleted: false,
      completedChapters: completedCount(req.user.id) });
  });

  function completedCount(userId) {
    return db.prepare(
      'SELECT COUNT(*) AS c FROM completed_chapters WHERE user_id = ?')
      .get(userId).c;
  }

  /* منح/سحب الشارات: مشرف فقط عبر API موثّق. الواجهة والمزامنة
     وتعديل الملف لا تستطيع منحها (حقولها تُتجاهل/تُحذف هناك). */
  app.patch('/api/admin/users/:username/badges',
    requireAuth, requireAdmin, (req, res) => {
      const username = normalizeUsername(req.params.username);
      const target = USERNAME_RE.test(username)
        ? userByUsername(username) : null;
      if (!target) return err(res, 404, 'not_found', 'المستخدم غير موجود.');
      const body = req.body || {};
      const fields = {};
      if (body.developer != null) {
        fields.badge_developer = body.developer ? 1 : 0;
      }
      if (body.premium != null) {
        fields.badge_premium = body.premium ? 1 : 0;
      }
      if (!Object.keys(fields).length) {
        return err(res, 400, 'invalid_badges',
          'أرسل developer و/أو premium بقيمة منطقية.');
      }
      const keys = Object.keys(fields);
      db.prepare('UPDATE users SET ' +
        keys.map((k) => k + ' = ?').join(', ') +
        ', updated_at = ? WHERE id = ?')
        .run(...keys.map((k) => fields[k]), now(), target.id);
      res.json({ user: publicUser(userById(target.id)) });
    });

  /* ---------- الإحصائيات والترتيب من بيانات خادمية فقط ---------- */
  function userActivity(userId) {
    const dayRows = db.prepare(
      'SELECT day, credited_ms FROM reading_days WHERE user_id = ?')
      .all(userId);
    let totalMs = 0;
    const days = new Set();
    const byDayMs = {};
    for (const r of dayRows) {
      totalMs += r.credited_ms;
      byDayMs[r.day] = r.credited_ms;
      if (r.credited_ms > 0) days.add(r.day);
    }
    const seconds = Math.floor(totalMs / 1000);
    const completed = completedCount(userId);
    const streak = readingLib.streakFromDays(days, now(),
      readingTzOffsetMin());
    const byWork = {};
    let longestSec = 0;
    const sessionRows = db.prepare(`SELECT work_id,
      SUM(credited_ms) AS ms, MAX(credited_ms) AS longest
      FROM reading_sessions WHERE user_id = ? GROUP BY work_id`)
      .all(userId);
    for (const r of sessionRows) {
      if (r.ms > 0) byWork[r.work_id] = Math.floor(r.ms / 1000);
      longestSec = Math.max(longestSec, Math.floor((r.longest || 0) / 1000));
    }
    return {
      seconds, minutes: Math.floor(seconds / 60), completed, streak,
      days: [...days], byDayMs, byWork, longestSec,
      level: readingLib.levelInfo(seconds),
    };
  }
  function readingLevelFor(userId) {
    const row = db.prepare(`SELECT COALESCE(SUM(credited_ms), 0) AS ms
      FROM reading_days WHERE user_id = ?`).get(userId);
    return readingLib.levelInfo(Math.floor((row.ms || 0) / 1000));
  }

  function commentStats(userId) {
    const comments = db.prepare(
      'SELECT COUNT(*) AS c FROM comments WHERE user_id = ? AND deleted = 0 AND parent_id IS NULL')
      .get(userId).c;
    const replies = db.prepare(
      'SELECT COUNT(*) AS c FROM comments WHERE user_id = ? AND deleted = 0 AND parent_id IS NOT NULL')
      .get(userId).c;
    const likes = db.prepare(`
      SELECT COUNT(*) AS c FROM comment_votes v
      JOIN comments c ON c.id = v.comment_id
      WHERE c.user_id = ? AND c.deleted = 0 AND v.value = 1`).get(userId).c;
    const dislikes = db.prepare(`
      SELECT COUNT(*) AS c FROM comment_votes v
      JOIN comments c ON c.id = v.comment_id
      WHERE c.user_id = ? AND c.deleted = 0 AND v.value = -1`).get(userId).c;
    return { comments, replies, likes, dislikes };
  }

  app.get('/api/leaderboard', optionalAuth, (req, res) => {
    const users = db.prepare(
      'SELECT * FROM users WHERE email_verified_at IS NOT NULL').all();
    const entries = [];
    for (const u of users) {
      const act = userActivity(u.id);
      if (act.seconds <= 0 && act.completed <= 0) continue; /* بلا نشاط موثق لا ترتيب */
      const cs = commentStats(u.id);
      const privacy = privacyOf(u);
      const isMe = !!req.user && req.user.id === u.id;
      /* خصوصية خادمية (المرحلة ج): المخفي لا يغادر السيرفر أصلًا
         لغير صاحبه — null صريحة بدل القيمة، لا إخفاء واجهة فقط.
         صاحب الحساب يرى كل شيء في مدخله هو. */
      const favorites = (isMe || privacy.showLibrary)
        ? db.prepare(
            "SELECT record_id FROM sync_records WHERE user_id = ? AND kind = 'favorite' AND deleted = 0 ORDER BY updated_at DESC LIMIT 8")
            .all(u.id).map((r) => r.record_id)
        : null;
      const showComments = isMe || privacy.showComments;
      entries.push({
        userId: u.id, username: u.username, displayName: u.display_name,
        avatarGrad: u.avatar_grad, coverGrad: u.cover_grad, role: u.role,
        badges: badgesOf(u), level: act.level,
        bio: u.bio, readSeconds: act.seconds, readMinutes: act.minutes,
        hours: act.seconds / 3600, completedChapters: act.completed,
        streak: act.streak,
        comments: showComments ? cs.comments : null,
        replies: showComments ? cs.replies : null,
        likes: showComments ? cs.likes : null,
        dislikes: showComments ? cs.dislikes : null,
        favorites, privacy,
        email: (isMe || privacy.showEmail) ? u.email : null,
        me: isMe,
      });
    }
    /* الترتيب بساعات القراءة الخادمية أولًا */
    entries.sort((a, b) => b.readSeconds - a.readSeconds ||
      b.completedChapters - a.completedChapters);
    entries.forEach((e, i) => { e.rank = i + 1; });
    res.json({ leaderboard: entries });
  });

  app.get('/api/stats/me', requireAuth, (req, res) => {
    const act = userActivity(req.user.id);
    const cs = commentStats(req.user.id);
    const today = readingDayKey(now());
    const todaySec = Math.floor((act.byDayMs[today] || 0) / 1000);
    const week = {};
    for (const [day, ms] of Object.entries(act.byDayMs)) {
      week[day] = Math.floor(ms / 1000);
    }
    res.json({
      readSeconds: act.seconds, readMinutes: act.minutes,
      todaySeconds: todaySec,
      todayMinutes: Math.floor(todaySec / 60),
      completedChapters: act.completed, streak: act.streak,
      longestSessionMinutes: Math.floor(act.longestSec / 60),
      byWorkMinutes: Object.fromEntries(
        Object.entries(act.byWork).map(([k, v]) => [k, Math.floor(v / 60)])),
      weekSeconds: week,
      badges: badgesOf(req.user),
      level: act.level,
      timezoneOffsetMin: readingTzOffsetMin(),
      comments: cs.comments, replies: cs.replies, likes: cs.likes,
      dislikes: cs.dislikes,
    });
  });

  app.get('/api/users/:username', optionalAuth, (req, res) => {
    const username = normalizeUsername(req.params.username);
    const found = USERNAME_RE.test(username) ? userByUsername(username) : null;
    const u = found && found.email_verified_at ? found : null;
    if (!u) return err(res, 404, 'not_found', 'المستخدم غير موجود.');
    const act = userActivity(u.id);
    const cs = commentStats(u.id);
    const privacy = privacyOf(u);
    const isMe = !!req.user && req.user.id === u.id;
    /* خصوصية خادمية: بريد/مكتبة/تعليقات (عددًا وإعجابًا) لا
       تُرسَل أصلًا لغير الصاحب إن كانت مخفية — null بدل القيمة */
    const favorites = (isMe || privacy.showLibrary)
      ? db.prepare(
          "SELECT record_id FROM sync_records WHERE user_id = ? AND kind = 'favorite' AND deleted = 0 ORDER BY updated_at DESC LIMIT 24")
          .all(u.id).map((r) => r.record_id)
      : null;
    const showComments = isMe || privacy.showComments;
    res.json({
      user: {
        username: u.username, displayName: u.display_name, bio: u.bio,
        avatarGrad: u.avatar_grad, coverGrad: u.cover_grad, role: u.role,
        badges: badgesOf(u), level: act.level,
        readSeconds: act.seconds,
        readMinutes: act.minutes, completedChapters: act.completed,
        streak: act.streak,
        comments: showComments ? cs.comments : null,
        replies: showComments ? cs.replies : null,
        likes: showComments ? cs.likes : null,
        dislikes: showComments ? cs.dislikes : null,
        favorites,
        email: (isMe || privacy.showEmail) ? u.email : null,
        privacy,
        me: isMe, createdAt: u.created_at,
      },
    });
  });

  /*
   * تعليقات مستخدم في ملفه — محكومة بخصوصية التعليقات خادميًا:
   * إن أخفاها صاحبها فالرد لغيره قائمة فارغة مع private=true بلا
   * أي نص/عدد يسرّب، وصاحبها يراها كاملة. السبويلر يبقى علمًا
   * على التعليق فتخفيه الواجهة حتى الضغط كما في صفحة العمل.
   * ملحوظة نطاق: التعليقات على صفحات الأعمال نقاش عام يبقى ظاهرًا
   * هناك؛ الإخفاء هنا لعرضها مجمعة في الملف الشخصي.
   */
  app.get('/api/users/:username/comments', optionalAuth, (req, res) => {
    const username = normalizeUsername(req.params.username);
    const found = USERNAME_RE.test(username) ? userByUsername(username) : null;
    const u = found && found.email_verified_at ? found : null;
    if (!u) return err(res, 404, 'not_found', 'المستخدم غير موجود.');
    const privacy = privacyOf(u);
    const isMe = !!req.user && req.user.id === u.id;
    if (!isMe && !privacy.showComments) {
      return res.json({ comments: [], private: true,
        pagination: { page: 1, limit: 0, total: 0, totalPages: 1 } });
    }
    const { page, limit } = pageLimit(req.query, 50, 100);
    const total = db.prepare(`SELECT COUNT(*) AS c FROM comments
      WHERE user_id = ? AND deleted = 0`).get(u.id).c;
    const rows = db.prepare(`SELECT * FROM comments
      WHERE user_id = ? AND deleted = 0
      ORDER BY created_at DESC, rowid DESC LIMIT ? OFFSET ?`)
      .all(u.id, limit, (page - 1) * limit);
    res.json({
      comments: rows.map((r) => commentJson(r, req.user)),
      private: false,
      pagination: { page, limit, total,
        totalPages: Math.max(1, Math.ceil(total / limit)) },
    });
  });

  app.use('/api', (req, res) => err(res, 404, 'not_found', 'نقطة غير معروفة: ' + req.path));

  /* أخطاء JSON وغيرها بصيغة موحدة */
  app.use((e, req, res, next) => {
    if (e && e.type === 'entity.parse.failed') {
      return err(res, 400, 'invalid_json', 'أرسل JSON صالحًا.');
    }
    if (e && e.type === 'entity.too.large') {
      return err(res, 413, 'body_too_large', 'الجسم أكبر من الحد المسموح.');
    }
    console.error('[backend]', e);
    err(res, 500, 'internal_error', 'عطل داخلي في خادم المانجا وسُجّل عنده — حاول بعد لحظات؛ إن تكرر أعد تشغيل باكند manga-site.');
  });

  app.locals.db = db;
  return app;
}

module.exports = { createApp, RESERVED_USERNAMES };
