/**
 * 🔱 MUSASHI BOT · lib/polish/gifts.js
 * هدايا بين الأعضاء بعملة البوت (مون) — تنفيذ أصلي معرّب.
 * الفكرة العامة (متجر هدايا اجتماعي) شائعة في بوتات واتساب؛ الكتالوج
 * والنصوص والمنطق هنا أصلية بالكامل. الهدية تذكار اجتماعي لا يُباع ولا
 * يُحوَّل، حتى لا تتحول إلى قناة غسيل مون تتجاوز ضريبة التحويل.
 *
 * المحفظة تُحقن: wallet = { spend(jid,amount,opts), earn(jid,amount,opts) }
 * في البوت: core/economy.js (spendCookies/earnCookies) داخل withLock.
 */
import { polishStore, touch, dayKey, isJid } from "./store.js";

export const GIFT_CATALOG = Object.freeze([
  { id: "tea",    icon: "🍵", name: "كوب شاي الدوجو",      price: 80,   desc: "تحية دافئة لرفيق الطريق." },
  { id: "flower", icon: "🌸", name: "زهرة ساكورا",          price: 150,  desc: "رمز صداقة لا تذبل." },
  { id: "scroll", icon: "📜", name: "لفافة حكمة",           price: 300,  desc: "كلمات معلّم قديم تُهدى لمن يستحق." },
  { id: "lantern",icon: "🏮", name: "فانوس المهرجان",       price: 450,  desc: "ينير درب المُهدى إليه." },
  { id: "fan",    icon: "🪭", name: "مروحة الساموراي",      price: 700,  desc: "أناقة المحارب في زمن السلم." },
  { id: "katana", icon: "🗡️", name: "كاتانا تذكارية",       price: 1500, desc: "نصل رمزي لا يُشهر إلا للشرف." },
  { id: "armor",  icon: "🛡️", name: "درع الشوغون المصغّر",  price: 3000, desc: "قطعة عرض فاخرة لخزانة الأبطال." },
  { id: "crown",  icon: "👑", name: "تاج الأسطورة",         price: 8000, desc: "أندر الهدايا؛ لا تُهدى إلا لعظيم." },
]);

export const GIFT_LIMITS = Object.freeze({
  cooldownMs: 60_000,      // بين كل هديتين من نفس المرسل
  dailyCount: 10,          // أقصى عدد هدايا يومياً للمرسل
  dailySpend: 20_000,      // أقصى إنفاق هدايا يومياً
  inboxKeep: 50,           // آخر هدايا محفوظة في صندوق المستلم
  noteMax: 120,
});

const byId = new Map(GIFT_CATALOG.map((g) => [g.id, g]));
export const getGift = (id) => byId.get(String(id || "").toLowerCase()) || null;

/** بحث هدية برقمها في القائمة (١..٨) أو بمعرّفها أو باسمها الجزئي. */
export function findGift(query) {
  const q = String(query ?? "").trim();
  if (!q) return null;
  const idx = Number(q.replace(/[٠-٩]/g, (d) => "٠١٢٣٤٥٦٧٨٩".indexOf(d)));
  if (Number.isInteger(idx) && idx >= 1 && idx <= GIFT_CATALOG.length) return GIFT_CATALOG[idx - 1];
  return getGift(q) || GIFT_CATALOG.find((g) => g.name.includes(q)) || null;
}

function giftsRoot(db) {
  const root = polishStore(db);
  if (!root.gifts || typeof root.gifts !== "object") root.gifts = { inbox: {}, sent: {}, collection: {} };
  for (const k of ["inbox", "sent", "collection"]) {
    if (!root.gifts[k] || typeof root.gifts[k] !== "object") root.gifts[k] = {};
  }
  return root.gifts;
}

/**
 * إرسال هدية. يُخصم السعر أولاً؛ إن فشل التسجيل يُعاد المبلغ فوراً.
 * @returns {{ok:true, gift, balance?} | {ok:false, code:string, remainingMs?:number}}
 */
export function sendGift({ from, to, giftId, note = "", wallet, db, now = Date.now() } = {}) {
  if (!isJid(from) || !isJid(to)) return { ok: false, code: "invalid_input" };
  if (from === to) return { ok: false, code: "self_target" };
  const gift = getGift(giftId);
  if (!gift) return { ok: false, code: "not_found" };
  if (!wallet?.spend) return { ok: false, code: "generic" };

  const store = giftsRoot(db);
  const today = dayKey(now);
  const sent = store.sent[from] || (store.sent[from] = { day: today, count: 0, spend: 0, lastAt: 0, total: 0 });
  if (sent.day !== today) { sent.day = today; sent.count = 0; sent.spend = 0; }
  if (now - (sent.lastAt || 0) < GIFT_LIMITS.cooldownMs) {
    return { ok: false, code: "cooldown", remainingMs: GIFT_LIMITS.cooldownMs - (now - sent.lastAt) };
  }
  if (sent.count >= GIFT_LIMITS.dailyCount || sent.spend + gift.price > GIFT_LIMITS.dailySpend) {
    return { ok: false, code: "daily_limit" };
  }

  const paid = wallet.spend(from, gift.price, { type: "gift_send", counterparty: to, note: `هدية: ${gift.name}`, at: now });
  if (!paid?.ok) return { ok: false, code: "not_enough_cookies", balance: paid?.balance };

  try {
    const inbox = store.inbox[to] || (store.inbox[to] = []);
    inbox.push({ giftId: gift.id, from, note: String(note || "").slice(0, GIFT_LIMITS.noteMax), at: now });
    if (inbox.length > GIFT_LIMITS.inboxKeep) inbox.splice(0, inbox.length - GIFT_LIMITS.inboxKeep);
    const col = store.collection[to] || (store.collection[to] = {});
    col[gift.id] = (Number(col[gift.id]) || 0) + 1;
    sent.count += 1; sent.spend += gift.price; sent.lastAt = now; sent.total = (sent.total || 0) + 1;
  } catch {
    wallet.earn?.(from, gift.price, { type: "gift_refund", note: "استرجاع هدية فاشلة", at: now });
    return { ok: false, code: "generic" };
  }
  touch(db);
  return { ok: true, gift, balance: paid.balance };
}

export function getInbox(jid, { db, limit = 10 } = {}) {
  const store = giftsRoot(db);
  return [...(store.inbox[jid] || [])].slice(-limit).reverse()
    .map((e) => ({ ...e, gift: getGift(e.giftId) })).filter((e) => e.gift);
}

export function getCollection(jid, { db } = {}) {
  const store = giftsRoot(db);
  const col = store.collection[jid] || {};
  return GIFT_CATALOG.filter((g) => col[g.id] > 0).map((g) => ({ gift: g, count: col[g.id] }));
}

export function giftStats(jid, { db } = {}) {
  const store = giftsRoot(db);
  const received = Object.values(store.collection[jid] || {}).reduce((a, b) => a + (Number(b) || 0), 0);
  return { sentTotal: Number(store.sent[jid]?.total) || 0, receivedTotal: received };
}
