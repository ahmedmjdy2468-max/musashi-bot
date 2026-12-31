'use strict';
/*
 * مكتبة الحساب عبر سجلات المزامنة نفسها (favorite/progress/history/list)
 * حتى تبقى /api/library و /api/sync مصدر حقيقة واحد.
 */

function readKind(db, userId, kind) {
  return db.prepare(
    `SELECT * FROM sync_records
     WHERE user_id = ? AND kind = ? AND deleted = 0
     ORDER BY updated_at DESC`)
    .all(userId, kind)
    .map((r) => ({
      id: r.record_id,
      data: JSON.parse(r.data_json || '{}'),
      updatedAt: r.updated_at,
    }));
}

function librarySnapshot(db, userId) {
  const favorites = readKind(db, userId, 'favorite').map((r) => r.id);
  const progress = {};
  for (const row of readKind(db, userId, 'progress')) {
    progress[row.id] = Object.assign({ workId: row.id }, row.data || {});
  }
  const history = readKind(db, userId, 'history').map((r) => ({
    id: r.id,
    workId: (r.data && r.data.workId) || r.id,
    chapter: r.data && r.data.chapter,
    at: (r.data && r.data.at) || r.updatedAt,
  }));
  const lists = readKind(db, userId, 'list').map((r) => ({
    id: r.id,
    name: (r.data && r.data.name) || '',
    items: Array.isArray(r.data && r.data.items) ? r.data.items : [],
    updatedAt: r.updatedAt,
  }));
  return { favorites, progress, history, lists };
}

function writeRecord(db, nextSeq, userId, kind, id, data, deleted, updatedAt) {
  const seq = nextSeq(db);
  db.prepare(`INSERT OR REPLACE INTO sync_records
    (user_id, kind, record_id, data_json, updated_at, deleted, seq)
    VALUES (?, ?, ?, ?, ?, ?, ?)`)
    .run(userId, kind, id, JSON.stringify(data == null ? {} : data),
      updatedAt, deleted ? 1 : 0, seq);
  return seq;
}

module.exports = { librarySnapshot, writeRecord, readKind };
