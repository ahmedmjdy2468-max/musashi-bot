/** Small, bounded social features for the Manga reader; stored in UltraDB. */
const COMMENTS_PER_WORK = 80;
const COMMENT_MAX = 400;
const SUGGESTIONS_PER_USER = 30;
const COMMENT_COOLDOWN_MS = 30_000;
const BAD_WORDS = ["كس امك", "قحبة", "شرموطة", "fuck", "bitch"];

function mangaRoot() {
  if (!global.db) return null;
  global.db.manga ??= {};
  return global.db.manga;
}

function cleanText(v, limit) {
  return String(v || "").replace(/[\u0000-\u001f<>]/g, " ").replace(/\s+/g, " ").trim().slice(0, limit);
}

function safeComment(v) {
  const text = cleanText(v, COMMENT_MAX);
  if (!text) return { ok: false, error: "اكتب تعليقاً قبل الإرسال." };
  if (/https?:\/\/|www\.|[\w.+-]+@[\w.-]+\.[a-z]{2,}/iu.test(text)) return { ok: false, error: "الروابط غير مسموحة في التعليقات." };
  const normalized = text.toLowerCase().replace(/[ً-ٟ]/g, "").replace(/[أإآ]/g, "ا");
  if (BAD_WORDS.some((word) => normalized.includes(word))) return { ok: false, error: "يرجى إزالة الألفاظ المسيئة." };
  return { ok: true, text };
}

export function listMangaComments(mangaId) {
  const comments = mangaRoot()?.comments?.[String(mangaId || "")];
  return Array.isArray(comments) ? comments.slice(-30).reverse().map(({ author, ...c }) => ({ ...c })) : [];
}

export function addMangaComment(jid, mangaId, { text, title = "" } = {}, { now = Date.now() } = {}) {
  const root = mangaRoot();
  const id = cleanText(mangaId, 120);
  const checked = safeComment(text);
  if (!root) return { ok: false, error: "التخزين غير متاح." };
  if (!id) return { ok: false, error: "اختر عملاً أولاً." };
  if (!checked.ok) return checked;
  root.comments ??= {};
  const comments = Array.isArray(root.comments[id]) ? root.comments[id] : [];
  const last = [...comments].reverse().find((c) => c.author === jid);
  if (last && now - last.at < COMMENT_COOLDOWN_MS) return { ok: false, error: "انتظر قليلاً قبل إضافة تعليق آخر." };
  const profile = root.profiles?.[jid];
  const comment = {
    id: `mc${now.toString(36)}${Math.random().toString(36).slice(2, 8)}`,
    author: jid,
    name: cleanText(profile?.displayName, 32) || "قارئ موساشي",
    text: checked.text,
    title: cleanText(title, 80),
    at: now,
  };
  comments.push(comment);
  if (comments.length > COMMENTS_PER_WORK) comments.splice(0, comments.length - COMMENTS_PER_WORK);
  root.comments[id] = comments;
  global.db?.touch?.();
  return { ok: true, comment: { ...comment, author: undefined }, comments: listMangaComments(id) };
}

export function deleteMangaComment(mangaId, commentId) {
  const root = mangaRoot();
  const comments = root?.comments?.[String(mangaId || "")];
  if (!Array.isArray(comments)) return { ok: false, error: "لم أجد التعليق." };
  const at = comments.findIndex((c) => c.id === String(commentId || ""));
  if (at < 0) return { ok: false, error: "لم أجد التعليق." };
  comments.splice(at, 1);
  global.db?.touch?.();
  return { ok: true, comments: listMangaComments(mangaId) };
}

export function suggestMangaToUser(sender, recipient, { mangaId, title = "" } = {}, { now = Date.now() } = {}) {
  const root = mangaRoot();
  const to = String(recipient || "").replace(/\D/g, "");
  if (!root) return { ok: false, error: "التخزين غير متاح." };
  if (to.length < 6 || to.length > 20) return { ok: false, error: "أدخل رقم واتساب صحيحاً مع رمز الدولة." };
  const target = `${to}@s.whatsapp.net`;
  if (target === sender) return { ok: false, error: "اختر رقم شخص آخر." };
  const id = cleanText(mangaId, 120);
  if (!id) return { ok: false, error: "اختر عملاً أولاً." };
  root.suggestions ??= {};
  const list = Array.isArray(root.suggestions[target]) ? root.suggestions[target] : [];
  if (list.some((s) => s.from === sender && s.mangaId === id)) return { ok: false, error: "سبق أن اقترحت هذا العمل لهذا الرقم." };
  const fromProfile = root.profiles?.[sender];
  const suggestion = {
    id: `ms${now.toString(36)}${Math.random().toString(36).slice(2, 8)}`,
    from: sender,
    fromName: cleanText(fromProfile?.displayName, 32) || "قارئ موساشي",
    mangaId: id,
    title: cleanText(title, 80) || id,
    at: now,
  };
  list.unshift(suggestion);
  root.suggestions[target] = list.slice(0, SUGGESTIONS_PER_USER);
  global.db?.touch?.();
  return { ok: true };
}

export function listMangaSuggestions(jid) {
  const list = mangaRoot()?.suggestions?.[jid];
  return Array.isArray(list) ? list.slice(0, SUGGESTIONS_PER_USER).map(({ from, ...s }) => ({ ...s })) : [];
}

export function resetMangaSocialForTests() {
  const root = mangaRoot();
  if (root) { delete root.comments; delete root.suggestions; }
}

