'use strict';
/*
 * سجل أسماء المستخدمين — ضمان عدم التكرار عبر الأجهزة.
 *
 * التخزين: ملف JSON (افتراضيًا data/usernames.json بجانب السيرفر،
 * يُنشأ تلقائيًا مع بذرة الأسماء المحجوزة، ويمكن تغيير مساره
 * بمتغير البيئة USERNAME_DATA_FILE).
 *
 * الحجز ذري داخل عملية السيرفر الواحدة: الفحص والكتابة متزامنان
 * (لا await بينهما) فلا يستطيع طلبان حجز الاسم نفسه، والكتابة
 * للملف آمنة (ملف مؤقت ثم rename). عند النشر على أكثر من نسخة
 * سيرفر واحدة يلزم نقل السجل لقاعدة بيانات حقيقية.
 *
 * ملاحظة (المرحلة 2): السجل المركزي الآن في SQLite داخل app.js،
 * وهذا الملف بقايا توافق لا يستخدمه السيرفر. البذرة كلمات نظام
 * محجوزة فقط؛ أسماء قرّاء الترتيب الوهمي في المرحلة 1 لم تعد
 * محجوزة. تحذير: claim() هنا لا تتحقق من هوية المستدعي — لا
 * تعرّضها لأي مسار HTTP؛ الحجز الفعلي في app.js بمصادقة موثّقة
 * ولاسم صاحب الحساب فقط.
 */

const fs = require('node:fs');
const path = require('node:path');

const DATA_FILE =
  process.env.USERNAME_DATA_FILE ||
  path.join(__dirname, 'data', 'usernames.json');

/* المرحلة أ: 3-32 من أحرف إنجليزية صغيرة وأرقام و(. _ -) فقط.
 * الأسماء القديمة [a-z0-9] مجموعة جزئية فلا تنكسر. */
const USERNAME_RE = /^[a-z0-9._-]{3,32}$/;

/* كلمات محجوزة للنظام فقط */
const RESERVED_SEED = [
  'admin', 'administrator', 'support', 'regressor','musashi', 'moderator',
  'system', 'root', 'help', 'official', 'owner', 'staff', 'team',
];

function normalize(name) {
  return String(name == null ? '' : name).trim().toLowerCase();
}
function isValid(name) {
  return USERNAME_RE.test(normalize(name));
}

let store = null; /* { usernames: { name: {ownerId, claimedAt} } } */

function seedStore() {
  const usernames = {};
  const at = new Date().toISOString();
  for (const name of RESERVED_SEED) {
    usernames[name] = { ownerId: 'reserved', claimedAt: at };
  }
  return { usernames };
}

function persist() {
  fs.mkdirSync(path.dirname(DATA_FILE), { recursive: true });
  const tmp = DATA_FILE + '.tmp-' + process.pid;
  fs.writeFileSync(tmp, JSON.stringify(store, null, 2) + '\n', 'utf8');
  fs.renameSync(tmp, DATA_FILE); /* استبدال ذري على نفس القرص */
}

function load() {
  if (store) return store;
  try {
    const raw = fs.readFileSync(DATA_FILE, 'utf8');
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed.usernames !== 'object' || !parsed.usernames) {
      throw new Error('bad shape');
    }
    store = parsed;
    /* إكمال أي اسم محجوز ناقص (مثلًا بعد تحديث البذرة) */
    let changed = false;
    const at = new Date().toISOString();
    for (const name of RESERVED_SEED) {
      if (!store.usernames[name]) {
        store.usernames[name] = { ownerId: 'reserved', claimedAt: at };
        changed = true;
      }
    }
    if (changed) persist();
  } catch (e) {
    if (e.code !== 'ENOENT' && !(e instanceof SyntaxError) && e.message !== 'bad shape') {
      throw e;
    }
    store = seedStore();
    persist();
  }
  return store;
}

/* فحص توفر: غير حساس لحالة الأحرف */
function check(name) {
  const username = normalize(name);
  if (!isValid(username)) {
    return { username, valid: false, available: false };
  }
  load();
  return { username, valid: true, available: !store.usernames[username] };
}

/*
 * حجز ذري. يعيد { ok, status, ... }:
 *  201 حُجز الآن · 200 محجوز أصلًا لنفس المالك ·
 *  409 مأخوذ لغيره · 400 صيغة/مدخلات غير صالحة
 */
function claim(name, ownerId) {
  const username = normalize(name);
  const owner = String(ownerId == null ? '' : ownerId).trim();
  if (!isValid(username)) {
    return { ok: false, status: 400, error: 'invalid_username',
      detail: 'اسم المستخدم: 3 إلى 32 حرفًا: أحرف إنجليزية صغيرة وأرقام و(. _ -) فقط.' };
  }
  if (owner.length < 4 || owner.length > 128) {
    return { ok: false, status: 400, error: 'invalid_owner',
      detail: 'ownerId مطلوب (4 إلى 128 حرفًا).' };
  }
  load();
  const existing = store.usernames[username];
  if (existing) {
    if (existing.ownerId === owner) {
      return { ok: true, status: 200, username, claimed: true, alreadyYours: true };
    }
    return { ok: false, status: 409, error: 'username_taken',
      detail: 'اسم المستخدم «' + username + '» مأخوذ من شخص آخر.' };
  }
  store.usernames[username] = { ownerId: owner, claimedAt: new Date().toISOString() };
  try {
    persist();
  } catch (e) {
    delete store.usernames[username]; /* لا حجز بلا حفظ */
    throw e;
  }
  return { ok: true, status: 201, username, claimed: true, alreadyYours: false };
}

module.exports = { check, claim, isValid, normalize, DATA_FILE, RESERVED_SEED };
