'use strict';
/*
 * إعداد مصادر المحتوى الرسمية/المملوكة — مفاتيح من البيئة فقط.
 * لا تُعاد قيمة أي مفتاح في أي رد. غياب المفتاح أو التفعيل =
 * المصدر غير متاح بصدق، بلا طلب شبكة وبلا محتوى وهمي.
 */

function envFlag(name, fallback) {
  const raw = process.env[name];
  if (raw == null || String(raw).trim() === '') return fallback;
  const v = String(raw).trim().toLowerCase();
  if (v === '1' || v === 'true' || v === 'yes' || v === 'on') return true;
  if (v === '0' || v === 'false' || v === 'no' || v === 'off') return false;
  return fallback;
}

function envText(name) {
  return String(process.env[name] || '').trim();
}

function mangadexConfig() {
  const enabled = envFlag('MANGADEX_ENABLED', false);
  const apiKey = envText('MANGADEX_API_KEY');
  const apiBase = envText('MANGADEX_API_BASE') || 'https://api.mangadex.org';
  return {
    id: 'mangadex',
    name: 'MangaDex',
    kind: 'official',
    enabled,
    keyConfigured: !!apiKey,
    keyRequired: false,
    apiBase: apiBase.replace(/\/+$/, ''),
    available: enabled,
    unavailableReason: enabled ? null : 'mangadex_disabled',
    unavailableDetail: enabled
      ? null
      : 'المصدر الرسمي MangaDex غير مفعّل. اضبط MANGADEX_ENABLED=1 لاستخدام واجهته الرسمية.',
  };
}

function ownerSourceConfig() {
  const url = envText('OWNER_SOURCE_API_URL').replace(/\/+$/, '');
  const key = envText('OWNER_SOURCE_API_KEY');
  const keyConfigured = !!key;
  const urlConfigured = !!url;
  let available = false;
  let unavailableReason = null;
  let unavailableDetail = null;
  if (!urlConfigured && !keyConfigured) {
    unavailableReason = 'source_key_missing';
    unavailableDetail =
      'مصدر المالك غير متاح: يلزم OWNER_SOURCE_API_URL و OWNER_SOURCE_API_KEY.';
  } else if (!urlConfigured) {
    unavailableReason = 'source_url_missing';
    unavailableDetail = 'مصدر المالك غير متاح: OWNER_SOURCE_API_URL غير مضبوط.';
  } else if (!keyConfigured) {
    unavailableReason = 'source_key_missing';
    unavailableDetail = 'مصدر المالك غير متاح: لا مفتاح OWNER_SOURCE_API_KEY.';
  } else {
    available = true;
  }
  return {
    id: 'owner',
    name: 'مصدر المالك',
    kind: 'owner',
    enabled: available,
    keyConfigured,
    keyRequired: true,
    urlConfigured,
    apiBase: url,
    available,
    unavailableReason,
    unavailableDetail,
  };
}

function catalogConfig() {
  return {
    id: 'catalog',
    name: 'كتالوج الموقع',
    kind: 'owner-catalog',
    enabled: true,
    keyConfigured: true,
    keyRequired: false,
    available: true,
    unavailableReason: null,
    unavailableDetail: null,
  };
}

function contentSources() {
  return [catalogConfig(), mangadexConfig(), ownerSourceConfig()];
}

function sourceAvailability(id) {
  return contentSources().filter((s) => s.id === id)[0] || null;
}

function publicSourceStatus(cfg) {
  if (!cfg) return null;
  return {
    id: cfg.id,
    name: cfg.name,
    kind: cfg.kind,
    enabled: !!cfg.enabled,
    available: !!cfg.available,
    keyRequired: !!cfg.keyRequired,
    keyConfigured: !!cfg.keyConfigured,
    unavailableReason: cfg.unavailableReason || null,
    unavailableDetail: cfg.unavailableDetail || null,
  };
}

function unavailableError(cfg) {
  const e = new Error((cfg && cfg.unavailableDetail) || 'المصدر غير متاح.');
  e.httpStatus = 503;
  e.error = (cfg && cfg.unavailableReason) || 'source_unavailable';
  e.detail = e.message;
  return e;
}

module.exports = {
  mangadexConfig,
  ownerSourceConfig,
  catalogConfig,
  contentSources,
  sourceAvailability,
  publicSourceStatus,
  unavailableError,
};
