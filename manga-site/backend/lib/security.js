'use strict';
/*
 * الأمان بلا تبعيات native:
 * - كلمات المرور: scrypt من crypto المدمج بمعايير قوية
 *   (N=65536, r=8, p=1, ملح 16 بايت، مفتاح 64 بايت) ومقارنة timingSafeEqual.
 *   argon2/bcrypt حزم native قد تفشل في التثبيت على بعض الاستضافات؛
 *   scrypt بهذه المعايير بديل موثّق وقوي.
 * - الجلسات: JWT موقّع HS256 (HMAC-SHA256) يحمل معرّف جلسة (sid)
 *   محفوظة في قاعدة البيانات، فتسجيل الخروج يلغي الجلسة فعليًا
 *   ولا يكفي حذف الرمز من الجهاز. سر التوقيع من JWT_SECRET أو
 *   يُولَّد ويُحفظ في جدول meta حتى لا تنكسر الجلسات عند إعادة التشغيل.
 * - رموز الاستعادة: سر عشوائي 32 بايت يُخزَّن مهشّمًا SHA-256 فقط.
 * - رموز تحقق البريد (6 أرقام): تُخزَّن HMAC-SHA256 بسر السيرفر
 *   فقط، فلا تُستعاد من القاعدة ولا تُخمَّن بلا السر، مع انتهاء
 *   صلاحية وحد محاولات في app.js.
 * - سياسة كلمة المرور (المرحلة أ) مرجعها هنا خادميًا: 8 أحرف
 *   على الأقل + حرف + رقم + رمز خاص (4/4)، والواجهة تعرضها فقط.
 */
const crypto = require('node:crypto');
const { getMeta, setMeta } = require('./db');

const SCRYPT = { N: 65536, r: 8, p: 1, keylen: 64, maxmem: 256 * 1024 * 1024 };

function hashPassword(password) {
  return new Promise((resolve, reject) => {
    const salt = crypto.randomBytes(16);
    crypto.scrypt(String(password), salt, SCRYPT.keylen,
      { N: SCRYPT.N, r: SCRYPT.r, p: SCRYPT.p, maxmem: SCRYPT.maxmem },
      (err, key) => {
        if (err) return reject(err);
        resolve(['scrypt', SCRYPT.N, SCRYPT.r, SCRYPT.p,
          salt.toString('base64'), key.toString('base64')].join('$'));
      });
  });
}

function verifyPassword(password, stored) {
  return new Promise((resolve) => {
    const parts = String(stored || '').split('$');
    if (parts.length !== 6 || parts[0] !== 'scrypt') return resolve(false);
    const N = Number(parts[1]), r = Number(parts[2]), p = Number(parts[3]);
    const salt = Buffer.from(parts[4], 'base64');
    const expected = Buffer.from(parts[5], 'base64');
    if (!N || !r || !p || !salt.length || !expected.length) return resolve(false);
    crypto.scrypt(String(password), salt, expected.length,
      { N, r, p, maxmem: SCRYPT.maxmem }, (err, key) => {
        if (err) return resolve(false);
        resolve(key.length === expected.length &&
          crypto.timingSafeEqual(key, expected));
      });
  });
}

function jwtSecret(db) {
  if (process.env.JWT_SECRET) return process.env.JWT_SECRET;
  let secret = getMeta(db, 'jwt_secret');
  if (!secret) {
    secret = crypto.randomBytes(48).toString('hex');
    setMeta(db, 'jwt_secret', secret);
  }
  return secret;
}

function b64url(buf) {
  return Buffer.from(buf).toString('base64')
    .replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}
function b64urlDecode(str) {
  return Buffer.from(String(str).replace(/-/g, '+').replace(/_/g, '/'), 'base64');
}

function signJwt(db, payload) {
  const header = b64url(JSON.stringify({ alg: 'HS256', typ: 'JWT' }));
  const body = b64url(JSON.stringify(payload));
  const sig = crypto.createHmac('sha256', jwtSecret(db))
    .update(header + '.' + body).digest();
  return header + '.' + body + '.' + b64url(sig);
}

function verifyJwt(db, token) {
  const parts = String(token || '').split('.');
  if (parts.length !== 3) return null;
  const expected = crypto.createHmac('sha256', jwtSecret(db))
    .update(parts[0] + '.' + parts[1]).digest();
  let given;
  try { given = b64urlDecode(parts[2]); } catch (e) { return null; }
  if (given.length !== expected.length ||
      !crypto.timingSafeEqual(given, expected)) return null;
  let payload;
  try { payload = JSON.parse(b64urlDecode(parts[1]).toString('utf8')); }
  catch (e) { return null; }
  if (!payload || !payload.sub || !payload.sid) return null;
  if (payload.exp && Date.now() >= payload.exp) return null;
  return payload;
}

function sha256Hex(value) {
  return crypto.createHash('sha256').update(String(value)).digest('hex');
}
/* HMAC بسر السيرفر لرموز قصيرة (تحقق البريد) حتى لا تُخمَّن من القاعدة */
function hmacHex(db, value) {
  return crypto.createHmac('sha256', jwtSecret(db))
    .update(String(value)).digest('hex');
}
function timingSafeEqualHex(a, b) {
  const ba = Buffer.from(String(a || ''), 'utf8');
  const bb = Buffer.from(String(b || ''), 'utf8');
  return ba.length === bb.length && ba.length > 0 &&
    crypto.timingSafeEqual(ba, bb);
}
/* سياسة كلمة المرور: 4 معايير، لا يُقبل إلا اكتمالها كلها */
function passwordCriteria(password) {
  const p = String(password || '');
  const criteria = {
    length: p.length >= 8,
    letter: /\p{L}/u.test(p),
    digit: /[0-9]/.test(p),
    special: /[^\p{L}\p{N}\s]/u.test(p),
  };
  criteria.score = ['length', 'letter', 'digit', 'special']
    .filter((k) => criteria[k]).length;
  criteria.ok = criteria.score === 4;
  return criteria;
}
function randomToken(bytes) {
  return crypto.randomBytes(bytes || 32).toString('hex');
}
function newId(prefix) {
  return (prefix || '') + crypto.randomUUID();
}

module.exports = {
  hashPassword, verifyPassword, signJwt, verifyJwt,
  sha256Hex, hmacHex, timingSafeEqualHex, passwordCriteria,
  randomToken, newId, SCRYPT,
};
