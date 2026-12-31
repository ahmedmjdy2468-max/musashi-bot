'use strict';
/*
 * تحقق روابط مصادر المالك: HTTPS فقط، بلا عناوين خاصة أو محلية.
 * يمنع SSRF عند جلب API يملكه صاحب الموقع.
 */

const PRIVATE_HOST = /^(localhost|.*\.localhost|.*\.local|.*\.internal)$/i;
const PRIVATE_IP = /^(127\.|10\.|192\.168\.|169\.254\.|0\.|::1$|fc|fd|fe80)/i;

function isPrivateHostname(host) {
  const h = String(host || '').replace(/^\[|\]$/g, '').toLowerCase();
  if (!h) return true;
  if (PRIVATE_HOST.test(h)) return true;
  if (PRIVATE_IP.test(h)) return true;
  if (/^172\.(1[6-9]|2\d|3[0-1])\./.test(h)) return true;
  return false;
}

function assertOwnerApiUrl(raw) {
  let url;
  try { url = new URL(String(raw || '')); }
  catch (e) {
    const err = new Error('رابط مصدر المالك غير صالح.');
    err.httpStatus = 503;
    err.error = 'source_url_invalid';
    throw err;
  }
  if (url.protocol !== 'https:') {
    const err = new Error('مصدر المالك يقبل HTTPS فقط.');
    err.httpStatus = 503;
    err.error = 'source_url_invalid';
    throw err;
  }
  if (url.username || url.password) {
    const err = new Error('رابط مصدر المالك لا يقبل بيانات دخول في الرابط.');
    err.httpStatus = 503;
    err.error = 'source_url_invalid';
    throw err;
  }
  if (isPrivateHostname(url.hostname)) {
    const err = new Error('رابط مصدر المالك يشير إلى عنوان غير عام.');
    err.httpStatus = 503;
    err.error = 'source_url_invalid';
    throw err;
  }
  return url;
}

function isPublicHttpsUrl(raw) {
  try {
    const url = new URL(String(raw || ''));
    return url.protocol === 'https:' && !isPrivateHostname(url.hostname);
  } catch (e) {
    return false;
  }
}

module.exports = { assertOwnerApiUrl, isPublicHttpsUrl, isPrivateHostname };
