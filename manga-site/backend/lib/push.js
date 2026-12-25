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
 * - حماية SSRF: endpoint الاشتراك يأتي من العميل ويُرسَل إليه POST
 *   من السيرفر، لذا يُشترط HTTPS على المنفذ 443 لنطاق عام فقط:
 *   تُحظر العناوين الخاصة/المحلية/المحجوزة نحويًا (بما فيها صور
 *   IPv4 الملتوية التي يطبّعها URL وIPv4-mapped IPv6)، ويُفحص
 *   حلّ DNS عند الاشتراك وعند كل إرسال (كل العناوين يجب أن تكون
 *   عامة، والفشل يُغلق الباب)، ولا تُتبع التحويلات أبدًا. الإرسال
 *   الفعلي (بلا fetchImpl محقون) يثبّت العناوين المفحوصة عبر
 *   lookup مخصص في https.request فلا يعيد الحلّ وقت الاتصال
 *   (يغلق نافذة DNS-rebinding بين الفحص والاتصال) مع بقاء SNI
 *   وفحص الشهادة على اسم المضيف الأصلي.
 */
const crypto = require('node:crypto');
const net = require('node:net');
const dns = require('node:dns').promises;
const https = require('node:https');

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

/* ---------- حماية SSRF لنقطة Push ---------- */

/* IPv4 خاص/محلي/محجوز؟ (RFC 1918 + loopback + link-local + CGNAT
 * + TEST-NET + benchmarking + multicast/محجوز + 0.0.0.0/8) */
function isPrivateIpv4(ip) {
  const p = ip.split('.').map(Number);
  if (p.length !== 4 || p.some((n) => !Number.isInteger(n) || n < 0 || n > 255)) {
    return true; /* غير معروف = محظور احتياطًا */
  }
  const [a, b, c] = p;
  return a === 0 || a === 10 || a === 127 ||
    (a === 100 && b >= 64 && b <= 127) ||
    (a === 169 && b === 254) ||
    (a === 172 && b >= 16 && b <= 31) ||
    (a === 192 && b === 0 && (c === 0 || c === 2)) ||
    (a === 192 && b === 88 && c === 99) ||
    (a === 192 && b === 168) ||
    (a === 198 && (b === 18 || b === 19)) ||
    (a === 198 && b === 51 && c === 100) ||
    (a === 203 && b === 0 && c === 113) ||
    a >= 224;
}

/* توسيع IPv6 لثماني مجموعات 16-بت، أو null إن تعذّر التحليل */
function expandIpv6(ip) {
  let s = String(ip || '').toLowerCase().replace(/^\[|\]$/g, '');
  const zone = s.indexOf('%');
  if (zone >= 0) s = s.slice(0, zone);
  /* ذيل IPv4 مضمّن (::ffff:127.0.0.1) يتحول لمجموعتين */
  const v4 = /(\d+\.\d+\.\d+\.\d+)$/.exec(s);
  if (v4) {
    if (!net.isIPv4(v4[1])) return null;
    const p = v4[1].split('.').map(Number);
    const hi = ((p[0] << 8) | p[1]).toString(16);
    const lo = ((p[2] << 8) | p[3]).toString(16);
    s = s.slice(0, v4.index) + hi + ':' + lo;
  }
  const halves = s.split('::');
  if (halves.length > 2) return null;
  const parse = (part) => part === '' ? []
    : part.split(':').map((g) => /^[0-9a-f]{1,4}$/.test(g)
      ? parseInt(g, 16) : NaN);
  let groups;
  if (halves.length === 2) {
    const left = parse(halves[0]);
    const right = parse(halves[1]);
    if (left.length + right.length > 7) return null;
    groups = left.concat(
      new Array(8 - left.length - right.length).fill(0), right);
  } else {
    groups = parse(s);
  }
  if (groups.length !== 8 || groups.some((g) => !Number.isInteger(g))) {
    return null;
  }
  return groups;
}

function isPrivateIp(ip) {
  const raw = String(ip || '').replace(/^\[|\]$/g, '');
  if (net.isIPv4(raw)) return isPrivateIpv4(raw);
  if (!net.isIPv6(raw)) return true; /* غير معروف = محظور احتياطًا */
  const g = expandIpv6(raw);
  if (!g) return true;
  const [a, b, c, d, e, f, h, i] = g;
  /* :: و::1 وIPv4-mapped/compatible (::ffff:a.b.c.d و::a.b.c.d) */
  if (a === 0 && b === 0 && c === 0 && d === 0 && e === 0) {
    if (f === 0 && h === 0 && (i === 0 || i === 1)) return true;
    if (f === 0 || f === 0xffff) {
      return isPrivateIpv4(
        [h >> 8, h & 255, i >> 8, i & 255].join('.'));
    }
  }
  return (a & 0xffc0) === 0xfe80 || /* link-local fe80::/10 */
    (a & 0xfe00) === 0xfc00 || /* unique-local fc00::/7 */
    (a & 0xff00) === 0xff00 || /* multicast ff00::/8 */
    (a === 0x2001 && b === 0x0db8) || /* توثيق 2001:db8::/32 */
    (a === 0x0100 && b === 0 && c === 0 && d === 0) || /* discard 100::/64 */
    (a === 0x0064 && b === 0xff9b) || /* NAT64 يضمّن IPv4 */
    (a === 0x2001 && b === 0x0000) || /* Teredo يضمّن IPv4 */
    (a === 0x2001 && b === 0x0002) || /* benchmarking */
    (a === 0x2001 && (b & 0xfff0) === 0x0020) || /* ORCHIDv2 */
    (a === 0x3fff && (b & 0xf000) === 0) || /* توثيق 3fff::/20 */
    a === 0x5f00 || /* SRv6 SIDs */
    a === 0x2002; /* 6to4 يضمّن IPv4 */
}

const BLOCKED_HOST_SUFFIXES = ['.local', '.internal', '.home', '.corp',
  '.lan', '.intranet', '.onion', '.localhost'];

/*
 * فحص نحوي لنقطة Push: يعيد URL مطبّعًا أو null. HTTPS فقط، منفذ
 * 443 فقط (خدمات Push الحقيقية كلها عليه؛ منفذ آخر = مسح خدمات
 * داخلية محتمل)، بلا بيانات اعتماد في الرابط، مضيف عام: IP عام
 * حرفي أو اسم نطاق كامل (فيه نقطة) ليس محليًا/داخليًا. لا استثناء
 * localhost: اشتراك Push من متصفح حقيقي لا يشير لمحلي أبدًا.
 */
function parsePublicPushEndpoint(endpoint) {
  if (typeof endpoint !== 'string' || !endpoint ||
      endpoint.length > 2048) return null;
  let url;
  try { url = new URL(endpoint); } catch (e) { return null; }
  if (url.protocol !== 'https:' || url.username || url.password) return null;
  if (url.port && url.port !== '443') return null;
  const host = url.hostname.toLowerCase().replace(/\.$/, '');
  if (!host) return null;
  if (net.isIP(host.replace(/^\[|\]$/g, ''))) {
    if (isPrivateIp(host)) return null;
  } else {
    if (host === 'localhost' || !host.includes('.') ||
        BLOCKED_HOST_SUFFIXES.some((s) => host.endsWith(s))) return null;
  }
  return url;
}

/*
 * فحص DNS لنقطة Push: كل عنوان يحلّ إليه المضيف يجب أن يكون عامًا
 * (عنوان خاص واحد يكفي للحظر — rebinding/round-robin). الفشل أو
 * غياب العناوين يُغلق الباب. يعيد {url, addresses:[{address,family}]}
 * أو null. lookup قابل للحقن للاختبار: (hostname) => [{address,family}].
 */
async function resolvePublicPushEndpoint(endpoint, lookup) {
  const url = parsePublicPushEndpoint(endpoint);
  if (!url) return null;
  const host = url.hostname.toLowerCase().replace(/\.$/, '')
    .replace(/^\[|\]$/g, '');
  if (net.isIP(host)) {
    return { url, addresses: [{ address: host, family: net.isIP(host) }] };
  }
  let records;
  try {
    records = await (lookup ||
      ((h) => dns.lookup(h, { all: true, verbatim: true })))(host);
  } catch (e) { return null; }
  const list = (Array.isArray(records) ? records : [records])
    .map((r) => (typeof r === 'string'
      ? { address: r, family: net.isIP(r) }
      : { address: r && r.address, family: (r && r.family) || net.isIP(r && r.address) }))
    .filter((r) => r.address);
  if (!list.length || list.some((r) => isPrivateIp(r.address))) return null;
  return { url, addresses: list };
}

/* lookup مثبّت لـ https.request: لا يعيد إلا العناوين المفحوصة */
function pinnedLookup(addresses) {
  return (hostname, options, callback) => {
    if (typeof options === 'function') {
      callback = options; options = {};
    }
    if (options && options.all) return callback(null, addresses);
    const first = addresses[0];
    return callback(null, first.address, first.family);
  };
}

/* POST فعلي عبر https.request بالعناوين المثبّتة؛ لا تحويلات تُتبع */
function pinnedHttpsPost(resolved, headers, body) {
  return new Promise((resolve, reject) => {
    const url = resolved.url;
    const host = url.hostname.replace(/^\[|\]$/g, '');
    const req = https.request({
      hostname: host,
      port: 443,
      path: url.pathname + url.search,
      method: 'POST',
      headers,
      servername: net.isIP(host) ? undefined : host,
      lookup: pinnedLookup(resolved.addresses),
      timeout: 10000,
    }, (res) => {
      res.resume();
      res.on('end', () => resolve({ status: res.statusCode || 0 }));
      res.on('error', reject);
    });
    req.on('timeout', () => req.destroy(new Error('push_timeout')));
    req.on('error', reject);
    req.end(body);
  });
}

/*
 * إرسال إشعار واحد. يعيد {status, gone} — gone=true عند 404/410
 * (اشتراك منتهٍ يُحذف)، وblocked=true عند حظر SSRF (اشتراك قديم/
 * خبيث يُحذف أيضًا عند المستدعي). لا يرمي أبدًا.
 * options.lookup: محلّل DNS محقون (اختبار). بلا fetchImpl محقون
 * يُفحص DNS دائمًا ويُثبَّت الاتصال على العناوين المفحوصة؛ مع
 * fetchImpl (درز اختبار خادمي فقط، لا يصله مدخل مستخدم) يُفحص
 * DNS إن مُرّر lookup، ويبقى الفحص النحوي ومنع التحويل دائمًا.
 */
async function sendPush(config, subscription, payload, fetchImpl, options) {
  const opts = options || {};
  try {
    if (!subscription || !parsePublicPushEndpoint(subscription.endpoint)) {
      return { status: 0, gone: false, blocked: true,
        error: 'push_endpoint_blocked' };
    }
    let resolved = null;
    if (!fetchImpl || opts.lookup) {
      resolved = await resolvePublicPushEndpoint(
        subscription.endpoint, opts.lookup);
      if (!resolved) {
        return { status: 0, gone: false, blocked: true,
          error: 'push_endpoint_blocked' };
      }
    }
    const body = encryptPayload(
      subscription, Buffer.from(JSON.stringify(payload), 'utf8'));
    const headers = {
      authorization: 'vapid t=' +
        vapidJwt(config, subscription.endpoint) +
        ', k=' + config.publicKey,
      ttl: '86400',
      urgency: 'normal',
      'content-encoding': 'aes128gcm',
      'content-type': 'application/octet-stream',
      'content-length': String(body.length),
    };
    let status;
    if (fetchImpl) {
      const res = await fetchImpl(subscription.endpoint, {
        method: 'POST', headers, body, redirect: 'error',
      });
      status = res && res.status ? res.status : 0;
    } else {
      status = (await pinnedHttpsPost(resolved, headers, body)).status;
    }
    return { status, gone: status === 404 || status === 410 };
  } catch (e) {
    return { status: 0, gone: false, error: String(e && e.message || e) };
  }
}

/* تحقق اشتراك وارد من المتصفح نحويًا: endpoint HTTPS عام (انظر
 * parsePublicPushEndpoint) ومفاتيح نصية بالأطوال الصحيحة.
 * فحص DNS يتم في app.js عند الاشتراك. يعيد {endpoint,p256dh,auth}
 * أو null. الأنواع الشاذة (مصفوفة/رقم مكان نص) تُرفض لا تُحوَّل. */
function validateSubscription(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  if (!parsePublicPushEndpoint(raw.endpoint)) return null;
  const keys = (raw.keys && typeof raw.keys === 'object' &&
    !Array.isArray(raw.keys)) ? raw.keys : {};
  const p256dh = keys.p256dh != null ? keys.p256dh : raw.p256dh;
  const auth = keys.auth != null ? keys.auth : raw.auth;
  if (typeof p256dh !== 'string' || typeof auth !== 'string' ||
      p256dh.length > 200 || auth.length > 200 ||
      fromB64url(p256dh).length !== 65 || fromB64url(auth).length < 16) {
    return null;
  }
  return { endpoint: raw.endpoint, p256dh, auth };
}

module.exports = {
  generateVapidKeys, pushConfig, vapidJwt, encryptPayload, sendPush,
  validateSubscription, parsePublicPushEndpoint,
  resolvePublicPushEndpoint, isPrivateIp, b64url, fromB64url,
  _internals: { hkdfExtract, hkdfExpand, pinnedLookup, expandIpv6 },
};

if (require.main === module) {
  const keys = generateVapidKeys();
  console.log('# مفاتيح VAPID جديدة — ضعها في بيئة الاستضافة (لا في الكود):');
  console.log('VAPID_PUBLIC_KEY=' + keys.publicKey);
  console.log('VAPID_PRIVATE_KEY=' + keys.privateKey);
  console.log('VAPID_SUBJECT=mailto:you@example.com');
}
