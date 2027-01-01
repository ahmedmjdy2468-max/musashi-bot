'use strict';
/*
 * جلب JSON رسمي بمهلة. يُحقن fetch في الاختبارات. لا كشط HTML.
 */

async function fetchJson(fetchImpl, url, opts) {
  opts = opts || {};
  const timeoutMs = opts.timeoutMs || 10000;
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const res = await fetchImpl(url, {
      method: opts.method || 'GET',
      headers: Object.assign({
        accept: 'application/json',
        'user-agent': 'MusashiMangaSite/8.3.0 (official API client)',
      }, opts.headers || {}),
      signal: ctrl.signal,
      redirect: 'error',
    });
    const status = res.status;
    let json = null;
    const text = await res.text();
    if (text) {
      try { json = JSON.parse(text); }
      catch (e) {
        const err = new Error('رد المصدر ليس JSON.');
        err.httpStatus = status >= 400 ? status : 502;
        err.error = 'source_bad_response';
        throw err;
      }
    }
    if (!res.ok) {
      const err = new Error('المصدر رد ' + status + '.');
      err.httpStatus = status;
      err.error = status === 404 ? 'not_found' : 'source_http_error';
      throw err;
    }
    return json || {};
  } catch (e) {
    if (e && e.httpStatus) throw e;
    const err = new Error(e && e.name === 'AbortError'
      ? 'انتهت مهلة المصدر.'
      : 'تعذّر الاتصال بالمصدر.');
    err.httpStatus = 503;
    err.error = 'source_unreachable';
    throw err;
  } finally {
    clearTimeout(timer);
  }
}

module.exports = { fetchJson };
