'use strict';
/*
 * قاعدة البيانات: SQLite المدمجة في Node (node:sqlite، Node >= 22.5).
 * لا تبعيات native خارجية. المسار الافتراضي data/app.db بجانب الباكند،
 * ويُغيَّر بمتغير البيئة DB_PATH (استخدم :memory: للاختبارات المؤقتة).
 */
const fs = require('node:fs');
const path = require('node:path');
const { DatabaseSync } = require('node:sqlite');

/* كلمات نظام محجوزة فقط. أسماء قرّاء الترتيب الوهمي في المرحلة 1
 * لم تعد محجوزة: الترتيب الآن من حسابات حقيقية. */
const RESERVED_USERNAMES = [
  'admin', 'administrator', 'support', 'regressor','musashi', 'moderator',
  'system', 'root', 'help', 'official', 'owner', 'staff', 'team',
];

function openDb(dbPath) {
  const file = dbPath || process.env.DB_PATH ||
    path.join(__dirname, '..', 'data', 'app.db');
  if (file !== ':memory:') fs.mkdirSync(path.dirname(file), { recursive: true });
  const db = new DatabaseSync(file);
  db.exec('PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON;');
  db.exec(`
    CREATE TABLE IF NOT EXISTS users (
      id TEXT PRIMARY KEY,
      email TEXT NOT NULL UNIQUE,
      username TEXT NOT NULL UNIQUE,
      display_name TEXT NOT NULL,
      password_hash TEXT NOT NULL,
      role TEXT NOT NULL DEFAULT 'user',
      bio TEXT NOT NULL DEFAULT '',
      gender TEXT NOT NULL DEFAULT '',
      birth TEXT NOT NULL DEFAULT '',
      avatar_grad INTEGER NOT NULL DEFAULT 0,
      cover_grad INTEGER NOT NULL DEFAULT 0,
      /* المرحلة ب: شارتا مطوّر/عضوية مميزة — تُمنحان من السيرفر
         فقط (مشرف عبر API)؛ الواجهة والمزامنة لا تستطيعان منحهما */
      badge_developer INTEGER NOT NULL DEFAULT 0,
      badge_premium INTEGER NOT NULL DEFAULT 0,
      /* المرحلة ج: إعدادات إشعارات عامة خادمية (فصول/تفاعلات) —
         تُحترم عند إنشاء الإشعار الداخلي وإرسال Push معًا */
      notification_settings_json TEXT NOT NULL
        DEFAULT '{"chapters":true,"interactions":true}',
      privacy_json TEXT NOT NULL DEFAULT '{"showEmail":false,"showLibrary":true,"showComments":true}',
      email_verified_at INTEGER,
      created_at INTEGER NOT NULL,
      updated_at INTEGER NOT NULL
    );
    /* المرحلة أ: رموز تحقق البريد — يُخزَّن مهشّمًا فقط (HMAC)،
       مع انتهاء صلاحية وعدّاد محاولات؛ إعادة الإرسال تُبطل القديم. */
    CREATE TABLE IF NOT EXISTS email_verifications (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      code_hash TEXT NOT NULL,
      attempts INTEGER NOT NULL DEFAULT 0,
      created_at INTEGER NOT NULL,
      expires_at INTEGER NOT NULL,
      used_at INTEGER
    );
    CREATE INDEX IF NOT EXISTS idx_email_verif_user
      ON email_verifications(user_id, created_at DESC);
    /* المرحلة أ: قفل تسجيل الدخول التصاعدي لكل حساب ولكل IP
       (يبقى بعد إعادة تشغيل السيرفر لأنه في القاعدة). */
    CREATE TABLE IF NOT EXISTS login_failures (
      key TEXT PRIMARY KEY,
      failures INTEGER NOT NULL DEFAULT 0,
      locked_until INTEGER NOT NULL DEFAULT 0,
      last_at INTEGER NOT NULL DEFAULT 0
    );
    CREATE TABLE IF NOT EXISTS sessions (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      created_at INTEGER NOT NULL,
      expires_at INTEGER NOT NULL,
      revoked_at INTEGER
    );
    CREATE TABLE IF NOT EXISTS password_resets (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      token_hash TEXT NOT NULL,
      created_at INTEGER NOT NULL,
      expires_at INTEGER NOT NULL,
      used_at INTEGER
    );
    CREATE TABLE IF NOT EXISTS username_claims (
      username TEXT PRIMARY KEY,
      owner_id TEXT NOT NULL,
      claimed_at INTEGER NOT NULL
    );
    CREATE TABLE IF NOT EXISTS sync_records (
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      kind TEXT NOT NULL,
      record_id TEXT NOT NULL,
      data_json TEXT NOT NULL,
      updated_at INTEGER NOT NULL,
      deleted INTEGER NOT NULL DEFAULT 0,
      seq INTEGER NOT NULL,
      PRIMARY KEY (user_id, kind, record_id)
    );
    CREATE INDEX IF NOT EXISTS idx_sync_user_seq ON sync_records(user_id, seq);
    CREATE TABLE IF NOT EXISTS comments (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      work_id TEXT NOT NULL,
      chapter INTEGER,
      parent_id TEXT REFERENCES comments(id) ON DELETE CASCADE,
      text TEXT NOT NULL,
      spoiler INTEGER NOT NULL DEFAULT 0,
      deleted INTEGER NOT NULL DEFAULT 0,
      created_at INTEGER NOT NULL,
      updated_at INTEGER NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_comments_work ON comments(work_id, created_at);
    CREATE INDEX IF NOT EXISTS idx_comments_user_time ON comments(user_id, created_at);
    CREATE TABLE IF NOT EXISTS comment_likes (
      comment_id TEXT NOT NULL REFERENCES comments(id) ON DELETE CASCADE,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      created_at INTEGER NOT NULL,
      PRIMARY KEY (comment_id, user_id)
    );
    CREATE TABLE IF NOT EXISTS comment_reports (
      id TEXT PRIMARY KEY,
      comment_id TEXT NOT NULL REFERENCES comments(id) ON DELETE CASCADE,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      reason TEXT NOT NULL DEFAULT '',
      status TEXT NOT NULL DEFAULT 'open',
      created_at INTEGER NOT NULL,
      UNIQUE (comment_id, user_id)
    );
    CREATE TABLE IF NOT EXISTS recommendations (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      from_work TEXT NOT NULL,
      to_work TEXT NOT NULL,
      text TEXT NOT NULL,
      deleted INTEGER NOT NULL DEFAULT 0,
      created_at INTEGER NOT NULL
    );
    CREATE TABLE IF NOT EXISTS recommendation_votes (
      rec_id TEXT NOT NULL REFERENCES recommendations(id) ON DELETE CASCADE,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      value INTEGER NOT NULL,
      PRIMARY KEY (rec_id, user_id)
    );
    /* ===== المرحلة 3: كتالوج صاحب الموقع المرخّص =====
       يبدأ فارغًا تمامًا؛ لا يُزرع أي محتوى. المالك/المشرف يدخل
       أعماله وفصوله وصفحاته عبر API الإدارة (انظر README). */
    CREATE TABLE IF NOT EXISTS catalog_works (
      id TEXT PRIMARY KEY,
      title TEXT NOT NULL,
      author TEXT NOT NULL DEFAULT '',
      description TEXT NOT NULL DEFAULT '',
      genres_json TEXT NOT NULL DEFAULT '[]',
      status TEXT NOT NULL DEFAULT 'ongoing',
      year INTEGER,
      cover_url TEXT NOT NULL DEFAULT '',
      cover_file TEXT,
      published INTEGER NOT NULL DEFAULT 1,
      created_by TEXT,
      created_at INTEGER NOT NULL,
      updated_at INTEGER NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_catalog_works_pub_upd
      ON catalog_works(published, updated_at DESC);
    CREATE TABLE IF NOT EXISTS catalog_chapters (
      id TEXT PRIMARY KEY,
      work_id TEXT NOT NULL REFERENCES catalog_works(id) ON DELETE CASCADE,
      number INTEGER NOT NULL,
      title TEXT NOT NULL DEFAULT '',
      published INTEGER NOT NULL DEFAULT 1,
      created_at INTEGER NOT NULL,
      updated_at INTEGER NOT NULL,
      UNIQUE (work_id, number)
    );
    CREATE INDEX IF NOT EXISTS idx_catalog_chapters_work
      ON catalog_chapters(work_id, number);
    CREATE TABLE IF NOT EXISTS catalog_pages (
      id TEXT PRIMARY KEY,
      chapter_id TEXT NOT NULL REFERENCES catalog_chapters(id) ON DELETE CASCADE,
      page_number INTEGER NOT NULL,
      image_url TEXT NOT NULL,
      file_name TEXT,
      mime TEXT NOT NULL DEFAULT '',
      size_bytes INTEGER,
      created_at INTEGER NOT NULL,
      UNIQUE (chapter_id, page_number)
    );
    CREATE INDEX IF NOT EXISTS idx_catalog_pages_chapter
      ON catalog_pages(chapter_id, page_number);
    /* بلاغات الصفحات المعطوبة من القارئ (ضيف أو مسجّل، بحد معدل) */
    CREATE TABLE IF NOT EXISTS page_reports (
      id TEXT PRIMARY KEY,
      work_id TEXT NOT NULL,
      chapter_number INTEGER NOT NULL,
      page_number INTEGER NOT NULL,
      page_id TEXT,
      reporter_user_id TEXT REFERENCES users(id) ON DELETE SET NULL,
      reporter_key TEXT NOT NULL,
      reason TEXT NOT NULL DEFAULT '',
      status TEXT NOT NULL DEFAULT 'open',
      created_at INTEGER NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_page_reports_status
      ON page_reports(status, created_at DESC);
    CREATE INDEX IF NOT EXISTS idx_page_reports_key
      ON page_reports(reporter_key, created_at DESC);
    /* ===== المرحلة 4: اشتراكات Web Push =====
       اشتراك لكل متصفح/جهاز (endpoint فريد)، مرتبط بحساب إن سجّل
       الدخول، ومعه قائمة مفضلة الضيف كما أرسلها المتصفح ليصل إشعار
       الفصل الجديد حتى بلا حساب. يُحذف عند إلغاء الاشتراك أو رد
       خدمة Push بـ 404/410 (انتهى الاشتراك). */
    CREATE TABLE IF NOT EXISTS push_subscriptions (
      endpoint TEXT PRIMARY KEY,
      user_id TEXT REFERENCES users(id) ON DELETE CASCADE,
      p256dh TEXT NOT NULL,
      auth TEXT NOT NULL,
      favorites_json TEXT NOT NULL DEFAULT '[]',
      created_at INTEGER NOT NULL,
      updated_at INTEGER NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_push_user ON push_subscriptions(user_id);
    /* ===== المرحلة ب: جلسات قراءة خادمية ونبضات =====
       وقت القراءة يحسبه السيرفر بطوابعه من نبضات أثناء فتح القارئ
       فقط؛ لا يُقبل أي مجموع ساعات مرسَل من الواجهة. جلسة مفتوحة
       واحدة لكل حساب (فتح جلسة جديدة يغلق السابقة) حتى لا تتضاعف
       الساعات بجلسات متوازية. credited_ms ما احتسبه السيرفر فعلًا. */
    CREATE TABLE IF NOT EXISTS reading_sessions (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      work_id TEXT NOT NULL,
      chapter INTEGER NOT NULL,
      status TEXT NOT NULL DEFAULT 'open',
      started_at INTEGER NOT NULL,
      last_heartbeat_at INTEGER NOT NULL,
      last_seq INTEGER NOT NULL DEFAULT 0,
      heartbeat_count INTEGER NOT NULL DEFAULT 0,
      credited_ms INTEGER NOT NULL DEFAULT 0,
      closed_at INTEGER,
      close_reason TEXT
    );
    CREATE INDEX IF NOT EXISTS idx_reading_sessions_user
      ON reading_sessions(user_id, status, started_at DESC);
    /* زمن مُحتسب لكل يوم (حدود اليوم UTC أو READING_TZ_OFFSET_MIN):
       أساس الستريك والحد اليومي وإحصائيات اليوم/الأسبوع */
    CREATE TABLE IF NOT EXISTS reading_days (
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      day TEXT NOT NULL,
      credited_ms INTEGER NOT NULL DEFAULT 0,
      PRIMARY KEY (user_id, day)
    );
    /* فصول مكتملة بأحداث موثقة خادميًا (جلسة قراءة مطابقة بزمن
       مُحتسب كافٍ) — لا من رقم أو سجل مزامنة مرسَل */
    CREATE TABLE IF NOT EXISTS completed_chapters (
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      work_id TEXT NOT NULL,
      chapter INTEGER NOT NULL,
      session_id TEXT,
      completed_at INTEGER NOT NULL,
      PRIMARY KEY (user_id, work_id, chapter)
    );
    CREATE TABLE IF NOT EXISTS meta (
      key TEXT PRIMARY KEY,
      value TEXT NOT NULL
    );
    /* ===== المرحلة ج: تصويت تعليقات إعجاب/عدم إعجاب =====
       صوت واحد لكل مستخدم لكل تعليق (value ‏+1/‏-1): التبديل
       والإلغاء متنافيان بطبيعة المفتاح الأساسي، فلا تصويت مكرر.
       جدول comment_likes القديم يبقى للتوافق ويُزامَن مع الإعجاب. */
    CREATE TABLE IF NOT EXISTS comment_votes (
      comment_id TEXT NOT NULL REFERENCES comments(id) ON DELETE CASCADE,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      value INTEGER NOT NULL CHECK (value IN (1, -1)),
      created_at INTEGER NOT NULL,
      updated_at INTEGER NOT NULL,
      PRIMARY KEY (comment_id, user_id)
    );
    CREATE INDEX IF NOT EXISTS idx_comment_votes_comment
      ON comment_votes(comment_id, value);
    /* ===== المرحلة ج: اشتراك جرس لكل عمل =====
       enabled=1 اشتراك صريح، enabled=0 إلغاء صريح (يُلغي حتى
       الاشتراك الضمني بالمفضلة القديم)، وغياب الصف = لا قرار
       صريح بعد (المفضلة وحدها تشترك ضمنيًا كما في المرحلة 4). */
    CREATE TABLE IF NOT EXISTS work_notification_subscriptions (
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      work_id TEXT NOT NULL,
      enabled INTEGER NOT NULL DEFAULT 1,
      created_at INTEGER NOT NULL,
      updated_at INTEGER NOT NULL,
      PRIMARY KEY (user_id, work_id)
    );
    CREATE INDEX IF NOT EXISTS idx_work_notif_subs_work
      ON work_notification_subscriptions(work_id, enabled);
    /* ===== المرحلة ج: إشعارات داخل الموقع خادمية =====
       تُنشأ عند نشر فصل للمشتركين وعند تفاعل (رد/إعجاب) على
       تعليق المستخدم، حتى بلا Push. dedupe_key يمنع تكرار نفس
       الحدث لنفس المستخدم (نشر/إعادة نشر/إعجاب متكرر). */
    CREATE TABLE IF NOT EXISTS notifications (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      kind TEXT NOT NULL CHECK (kind IN ('chapters', 'interactions')),
      type TEXT NOT NULL,
      work_id TEXT,
      chapter INTEGER,
      comment_id TEXT,
      actor_id TEXT,
      data_json TEXT NOT NULL DEFAULT '{}',
      dedupe_key TEXT,
      read_at INTEGER,
      created_at INTEGER NOT NULL,
      UNIQUE (user_id, dedupe_key)
    );
    CREATE INDEX IF NOT EXISTS idx_notifications_user
      ON notifications(user_id, kind, created_at DESC);
    CREATE INDEX IF NOT EXISTS idx_notifications_unread
      ON notifications(user_id, read_at);
    /* ===== 8.2.0: رسائل مهمة (إعلانات المشرف) =====
       تُنشأ من المشرف فقط عبر API الإدارة؛ بلا أي بذرة وهمية.
       قراءة/إخفاء كل مستخدم محليان على جهازه في الواجهة. */
    CREATE TABLE IF NOT EXISTS announcements (
      id TEXT PRIMARY KEY,
      title TEXT NOT NULL,
      body TEXT NOT NULL,
      image_url TEXT,
      image_file TEXT,
      created_by TEXT REFERENCES users(id) ON DELETE SET NULL,
      created_at INTEGER NOT NULL,
      updated_at INTEGER NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_announcements_created
      ON announcements(created_at DESC);
  `);

  /* بذرة الكلمات المحجوزة للنظام فقط */
  const claimStmt = db.prepare(
    'INSERT OR IGNORE INTO username_claims (username, owner_id, claimed_at) VALUES (?, ?, ?)');
  for (const name of RESERVED_USERNAMES) claimStmt.run(name, 'reserved', Date.now());

  migrateEmailVerified(db);
  migrateBadges(db);
  migratePhaseC(db);
  migrateLegacyUsernames(db);
  return db;
}

/*
 * ترحيل المرحلة ج لقواعد قائمة:
 * - عمود إعدادات الإشعارات العامة (افتراضي مفعّل للفصول والتفاعلات).
 * - إعجابات comment_likes القديمة تُنسخ أصواتًا +1 في comment_votes
 *   (INSERT OR IGNORE: إعادة التشغيل لا تكرر ولا تطغى على صوت أحدث
 *   غيّره المستخدم لعدم إعجاب — الصف موجود أصلًا فيُتجاهل النسخ).
 */
function migratePhaseC(db) {
  const cols = db.prepare('PRAGMA table_info(users)').all()
    .map((c) => c.name);
  if (!cols.includes('notification_settings_json')) {
    db.exec('ALTER TABLE users ADD COLUMN notification_settings_json ' +
      'TEXT NOT NULL DEFAULT \'{"chapters":true,"interactions":true}\'');
  }
  db.exec(`INSERT OR IGNORE INTO comment_votes
    (comment_id, user_id, value, created_at, updated_at)
    SELECT comment_id, user_id, 1, created_at, created_at
    FROM comment_likes`);
}

/*
 * ترحيل المرحلة أ لقواعد قائمة: عمود email_verified_at جديد.
 * الحسابات الموجودة قبل الترحيل تُعتبر مفعّلة (بوقت إنشائها)
 * حتى لا تُقفل خارج حساباتها؛ الحسابات الجديدة بعد الترحيل
 * تبدأ غير مفعّلة حتى تؤكد بريدها برمز التحقق. الترحيل يعمل
 * مرة واحدة فقط: عند غياب العمود أصلًا، فلا تُفعَّل حسابات
 * جديدة غير مفعّلة عند إعادة التشغيل.
 */
function migrateEmailVerified(db) {
  const cols = db.prepare('PRAGMA table_info(users)').all();
  if (cols.some((c) => c.name === 'email_verified_at')) return;
  db.exec('ALTER TABLE users ADD COLUMN email_verified_at INTEGER');
  db.prepare('UPDATE users SET email_verified_at = created_at ' +
    'WHERE email_verified_at IS NULL').run();
}

/*
 * ترحيل المرحلة ب لقواعد قائمة: عمودا الشارات. الحسابات القائمة
 * تبدأ بلا شارات (0)؛ المنح للمشرف فقط عبر API الإدارة.
 */
function migrateBadges(db) {
  const cols = db.prepare('PRAGMA table_info(users)').all()
    .map((c) => c.name);
  if (!cols.includes('badge_developer')) {
    db.exec('ALTER TABLE users ADD COLUMN badge_developer ' +
      'INTEGER NOT NULL DEFAULT 0');
  }
  if (!cols.includes('badge_premium')) {
    db.exec('ALTER TABLE users ADD COLUMN badge_premium ' +
      'INTEGER NOT NULL DEFAULT 0');
  }
}

/*
 * ترحيل سجل أسماء المرحلة 1 (data/usernames.json) مرة واحدة:
 * تُستورد الحجوزات الحقيقية (ownerId غير reserved) فقط، وتُترك
 * أسماء القرّاء الوهميين المحجوزة سابقًا لتصبح متاحة لحسابات حقيقية.
 */
function migrateLegacyUsernames(db) {
  const done = db.prepare("SELECT value FROM meta WHERE key = 'usernames_migrated'").get();
  if (done) return;
  const file = process.env.USERNAME_DATA_FILE ||
    path.join(__dirname, '..', 'data', 'usernames.json');
  try {
    const parsed = JSON.parse(fs.readFileSync(file, 'utf8'));
    const stmt = db.prepare(
      'INSERT OR IGNORE INTO username_claims (username, owner_id, claimed_at) VALUES (?, ?, ?)');
    for (const [name, rec] of Object.entries(parsed.usernames || {})) {
      if (!rec || rec.ownerId === 'reserved') continue;
      const at = Date.parse(rec.claimedAt) || Date.now();
      stmt.run(String(name).toLowerCase(), String(rec.ownerId), at);
    }
  } catch (e) { /* لا ملف قديم: لا شيء للترحيل */ }
  db.prepare("INSERT OR REPLACE INTO meta (key, value) VALUES ('usernames_migrated', '1')").run();
}

function getMeta(db, key) {
  const row = db.prepare('SELECT value FROM meta WHERE key = ?').get(key);
  return row ? row.value : null;
}
function setMeta(db, key, value) {
  db.prepare('INSERT OR REPLACE INTO meta (key, value) VALUES (?, ?)').run(key, String(value));
}
/* عدّاد تسلسلي عالمي لسجلات المزامنة (pull?since=) */
function nextSeq(db) {
  const cur = Number(getMeta(db, 'sync_seq') || 0) + 1;
  setMeta(db, 'sync_seq', cur);
  return cur;
}

module.exports = { openDb, getMeta, setMeta, nextSeq, RESERVED_USERNAMES };
