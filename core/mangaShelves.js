/**
 * 🗂️ MUSASHI BOT · core/mangaShelves.js
 * أرفف شخصية يصنعها العضو بنفسه في ويب المانها (أفضل من تاتشيومي):
 * - حتى 6 أرفف، اسم عربي حتى 24 حرفاً، حتى 50 عملة في الرف.
 * - الأرفف فوق المفضلة/المتابعة ولا تمسّهما — كل شيء إضافي في UltraDB.
 * التخزين: global.db.manga.shelves[jid] = [{id, name, items:[{id,title,coverUrl,at}], createdAt}].
 */

export const SHELF_MAX = 6;
export const SHELF_NAME_MAX = 24;
export const SHELF_ITEMS_MAX = 50;
export const READING_STATUSES = Object.freeze(["reading", "planned", "completed", "dropped"]);

function shelvesRoot() {
  if (!global.db) global.db = {};
  if (!global.db.manga || typeof global.db.manga !== "object") global.db.manga = {};
  if (!global.db.manga.shelves || typeof global.db.manga.shelves !== "object") {
    global.db.manga.shelves = {};
  }
  return global.db.manga.shelves;
}

function shelvesOf(jid) {
  const arr = shelvesRoot()[jid];
  return Array.isArray(arr) ? arr : [];
}

function cleanName(raw) {
  return String(raw || "").replace(/\s+/g, " ").trim().slice(0, SHELF_NAME_MAX);
}

function newId(now, salt = "") {
  return `s${now.toString(36)}${Math.floor(Math.random() * 1e6).toString(36)}${salt}`;
}

export function listShelves(jid) {
  return shelvesOf(jid).map((s) => ({
    ...s,
    items: Array.isArray(s.items) ? s.items.map((i) => ({ ...i })) : [],
  }));
}

export function listReadingStatuses(jid) {
  const root = shelvesRoot();
  const store = global.db.manga.readingStatuses && typeof global.db.manga.readingStatuses === "object" ? global.db.manga.readingStatuses : {};
  const statuses = store[jid] && typeof store[jid] === "object" ? store[jid] : {};
  return Object.fromEntries(READING_STATUSES.map((status) => [status,
    Object.entries(statuses).filter(([, item]) => item?.status === status).map(([id, item]) => ({ id, ...item })),
  ]));
}

export function setReadingStatus(jid, mangaId, status, item = {}, { now = Date.now() } = {}) {
  const id = cleanMeta(mangaId, 120);
  if (!id) return { ok: false, error: "معرّف العمل مفقود." };
  if (status !== "none" && !READING_STATUSES.includes(status)) return { ok: false, error: "حالة القراءة غير صالحة." };
  shelvesRoot();
  global.db.manga.readingStatuses ??= {};
  const statuses = global.db.manga.readingStatuses[jid] ??= {};
  if (status === "none") delete statuses[id];
  else {
    if (!statuses[id] && Object.keys(statuses).length >= 500) return { ok: false, error: "وصلت إلى حد 500 عملاً في قوائم القراءة." };
    statuses[id] = { status, title: cleanMeta(item.title, 80) || id, coverUrl: cleanMeta(item.coverUrl, 300), updatedAt: now };
  }
  global.db.touch?.();
  return { ok: true, readingLists: listReadingStatuses(jid) };
}

export function shelfCreate(jid, rawName, { now = Date.now() } = {}) {
  const name = cleanName(rawName);
  if (!name) return { ok: false, error: "اكتب اسم الرف." };
  const arr = shelvesOf(jid);
  if (arr.length >= SHELF_MAX) return { ok: false, error: `الحد الأقصى ${SHELF_MAX} أرفف شخصية.` };
  if (arr.some((s) => s.name === name)) return { ok: false, error: "لديك رف بهذا الاسم بالفعل." };
  const shelf = { id: newId(now), name, items: [], createdAt: now };
  shelvesRoot()[jid] = [...arr, shelf];
  global.db.touch?.();
  return { ok: true, shelf: { ...shelf, items: [] }, shelves: listShelves(jid) };
}

export function shelfDelete(jid, shelfId) {
  const arr = shelvesOf(jid);
  const idx = arr.findIndex((s) => s.id === String(shelfId || ""));
  if (idx < 0) return { ok: false, error: "لم أجد هذا الرف." };
  const [removed] = arr.splice(idx, 1);
  shelvesRoot()[jid] = arr;
  global.db.touch?.();
  return { ok: true, removedName: removed.name, shelves: listShelves(jid) };
}

function cleanMeta(raw, max) {
  return String(raw || "").trim().slice(0, max);
}

export function shelfAddItem(jid, shelfId, item = {}, { now = Date.now() } = {}) {
  const shelf = shelvesOf(jid).find((s) => s.id === String(shelfId || ""));
  if (!shelf) return { ok: false, error: "لم أجد هذا الرف." };
  const mangaId = cleanMeta(item.mangaId, 80);
  if (!mangaId) return { ok: false, error: "معرّف العمل مفقود." };
  shelf.items = Array.isArray(shelf.items) ? shelf.items : [];
  if (shelf.items.some((i) => i.id === mangaId)) return { ok: false, error: "العمل موجود في هذا الرف بالفعل." };
  if (shelf.items.length >= SHELF_ITEMS_MAX) return { ok: false, error: `الرف ممتلئ (${SHELF_ITEMS_MAX} عملاً).` };
  shelf.items.push({
    id: mangaId,
    title: cleanMeta(item.title, 80) || "بدون عنوان",
    coverUrl: cleanMeta(item.coverUrl, 300) || null,
    at: now,
  });
  global.db.touch?.();
  return { ok: true, shelf: { ...shelf, items: shelf.items.map((i) => ({ ...i })) }, shelves: listShelves(jid) };
}

export function shelfRemoveItem(jid, shelfId, mangaId) {
  const shelf = shelvesOf(jid).find((s) => s.id === String(shelfId || ""));
  if (!shelf) return { ok: false, error: "لم أجد هذا الرف." };
  shelf.items = Array.isArray(shelf.items) ? shelf.items : [];
  const idx = shelf.items.findIndex((i) => i.id === String(mangaId || ""));
  if (idx < 0) return { ok: false, error: "العمل ليس في هذا الرف." };
  shelf.items.splice(idx, 1);
  global.db.touch?.();
  return { ok: true, shelves: listShelves(jid) };
}

export function resetMangaShelvesForTests() {
  if (global.db?.manga) { delete global.db.manga.shelves; delete global.db.manga.readingStatuses; }
}
