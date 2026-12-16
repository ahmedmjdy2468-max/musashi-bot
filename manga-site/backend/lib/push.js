'use strict';
/*
 * Web Push (المرحلة 4) بلا أي تبعية خارجية — crypto المدمج فقط:
 * - مفاتيح VAPID (ECDSA P-256) من متغيرات البيئة:
 *     VAPID_PUBLIC_KEY / VAPID_PRIVATE_KEY بصيغة base64url الخام
 *     (عام 65 بايت غير مضغوط، خاص 32 بايت) و VAPID_SUBJECT
 *     (mailto: أو https:). توليد مفاتيح جديدة: node lib/push.js
 * - توقيع VAPID JWT (ES256) وتشفير الحمولة aes128gcm وفق RFC 8291
 *   (ECDH P-256 + HKDF-SHA256) — نفس ما تفعله مكتبة web-push.
 * - الإرسال عبر fetch قابل للحقن للاختبار؛ 404/410 يعني اشتراكًا
 *   منتهيًا يجب حذفه من القاعدة (يتولاه المستدعي في app.js).
 */
const crypto = require('node:crypto');

function b64url(buf) {
  return Buffer.from(buf).toString('base64url');
}
function fromB64url(str) {
  return Buffer.from(String(str || ''), 'base64url');
}

function generateVapidKeys() {
  const { publicKey, privateKey } = crypto.generateKeyPairSync('ec', {
    namedCurve: 'prime256v1',
  });
  const pubJwk = publicKey.export({ format: 'jwk' });
  const privJwk = privateKey.export({ format: 'jwk' });
  const pub = Buffer.concat([
    Buffer.from([0x04]), fromB64url(pubJwk.x), fromB64url(pubJwk.y),
  ]);
  return { publicKey: b64url(pub), privateKey: privJwk.d };
}

/* إعداد Push من البيئة أو من خيارات صريحة (اختبارات). null = غير مهيأ */
function pushConfig(options) {
  const o = options || {};
  const publicKey = o.publicKey || process.env.VAPID_PUBLIC_KEY || '';
  const privateKey = o.privateKey || process.env.VAPID_PRIVATE_KEY || '';
  const subject = o.subject || process.env.VAPID_SUBJECT ||
    'mailto:admin@example.com';
  if (!publicKey || !privateKey) return null;
  const pub = fromB64url(publicKey);
  const priv = fromB64url(privateKey);
  if (pub.length !== 65 || pub[0] !== 0x04 || priv.length !== 32) return null;
  return { publicKey, privateKey, subject };
}

function vapidJwt(config, endpoint, nowMs) {
  const aud = new URL(endpoint).origin;
  const header = b64url(JSON.stringify({ typ: 'JWT', alg: 'ES256' }));
  const payload = b64url(JSON.stringify({
    aud,
    exp: Math.floor((nowMs || Date.now()) / 1000) + 12 * 3600,
    sub: config.subject,
  }));
  const pub = fromB64url(config.publicKey);
  const key = crypto.createPrivateKey({
    key: {
      kty: 'EC', crv: 'P-256',
      x: b64url(pub.subarray(1, 33)), y: b64url(pub.subarray(33, 65)),
      d: config.privateKey,
    },
    format: 'jwk',
  });
  const sig = crypto.sign('sha256', Buffer.from(header + '.' + payload), {
    key, dsaEncoding: 'ieee-p1363',
  });
  return header + '.' + payload + '.' + b64url(sig);
}

/* HKDF يدوي (extract/expand) لأن RFC 8291 يحتاج مرحلتين */
function hkdfExtract(salt, ikm) {
  return crypto.createHmac('sha256', salt).update(ikm).digest();
}
function hkdfExpand(prk, info, length) {
  const out = [];
  let prev = Buffer.alloc(0);
  let counter = 1;
  let total = 0;
  while (total < length) {
    prev = crypto.createHmac('sha256', prk)
      .update(Buffer.concat([prev, info, Buffer.from([counter])])).digest();
    out.push(prev);
    total += prev.length;
    counter++;
  }
  return Buffer.concat(out).subarray(0, length);
}

/* تشفير حمولة Push لمشترك {p256dh, auth} بصيغة aes128gcm */
function encryptPayload(subscription, payloadBuffer) {
  const receiverPub = fromB64url(subscription.p256dh);
  const authSecret = fromB64url(subscription.auth);
  if (receiverPub.length !== 65 || authSecret.length < 16) {
    throw new Error('invalid_push_keys');
  }
  const ecdh = crypto.createECDH('prime256v1');
  ecdh.generateKeys();
  const senderPub = ecdh.getPublicKey(); /* 65 بايت غير مضغوط */
  const shared = ecdh.computeSecret(receiverPub);

  const keyInfo = Buffer.concat([
    Buffer.from('WebPush: info\0', 'utf8'), receiverPub, senderPub,
  ]);
  const ikm = hkdfExpand(hkdfExtract(authSecret, shared), keyInfo, 32);
  const salt = crypto.randomBytes(16);
  const prk = hkdfExtract(salt, ikm);
  const cek = hkdfExpand(
    prk, Buffer.from('Content-Encoding: aes128gcm\0', 'utf8'), 16);
  const nonce = hkdfExpand(
    prk, Buffer.from('Content-Encoding: nonce\0', 'utf8'), 12);

  const plaintext = Buffer.concat([payloadBuffer, Buffer.from([0x02])]);
  const cipher = crypto.createCipheriv('aes-128-gcm', cek, nonce);
  const ciphertext = Buffer.concat([
    cipher.update(plaintext), cipher.final(), cipher.getAuthTag(),
  ]);

  const header = Buffer.alloc(16 + 4 + 1);
  salt.copy(header, 0);
  header.writeUInt32BE(4096, 16); /* record size */
  header[20] = senderPub.length;
  return Buffer.concat([header, senderPub, ciphertext]);
}

/*
 * إرسال إشعار واحد. يعيد {status, gone} — gone=true عند 404/410
 * (اشتراك منتهٍ يُحذف). لا يرمي أبدًا: أخطاء الشبكة {status:0}.
 */
async function sendPush(config, subscription, payload, fetchImpl) {
  const doFetch = fetchImpl || globalThis.fetch;
  try {
    const body = encryptPayload(
      subscription, Buffer.from(JSON.stringify(payload), 'utf8'));
    const res = await doFetch(subscription.endpoint, {
      method: 'POST',
      headers: {
        authorization: 'vapid t=' +
          vapidJwt(config, subscription.endpoint) +
          ', k=' + config.publicKey,
        ttl: '86400',
        urgency: 'normal',
        'content-encoding': 'aes128gcm',
        'content-type': 'application/octet-stream',
        'content-length': String(body.length),
      },
      body,
    });
    const status = res && res.status ? res.status : 0;
    return { status, gone: status === 404 || status === 410 };
  } catch (e) {
    return { status: 0, gone: false, error: String(e && e.message || e) };
  }
}

/* تحقق اشتراك وارد من المتصفح: endpoint https (أو localhost للتطوير)
 * ومفاتيح بالأطوال الصحيحة. يعيد {endpoint,p256dh,auth} أو null. */
function validateSubscription(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const endpoint = String(raw.endpoint || '');
  let url;
  try { url = new URL(endpoint); } catch (e) { return null; }
  const isLocal = /^(localhost|127\.0\.0\.1)$/.test(url.hostname);
  if (url.protocol !== 'https:' && !(isLocal && url.protocol === 'http:')) {
    return null;
  }
  const keys = raw.keys || {};
  const p256dh = String(keys.p256dh || raw.p256dh || '');
  const auth = String(keys.auth || raw.auth || '');
  if (fromB64url(p256dh).length !== 65 || fromB64url(auth).length < 16) {
    return null;
  }
  return { endpoint, p256dh, auth };
}

module.exports = {
  generateVapidKeys, pushConfig, vapidJwt, encryptPayload, sendPush,
  validateSubscription, b64url, fromB64url,
  _internals: { hkdfExtract, hkdfExpand },
};

if (require.main === module) {
  const keys = generateVapidKeys();
  console.log('# مفاتيح VAPID جديدة — ضعها في بيئة الاستضافة (لا في الكود):');
  console.log('VAPID_PUBLIC_KEY=' + keys.publicKey);
  console.log('VAPID_PRIVATE_KEY=' + keys.privateKey);
  console.log('VAPID_SUBJECT=mailto:you@example.com');
}
