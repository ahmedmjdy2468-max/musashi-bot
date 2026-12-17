/**
 * 🔱 MUSASHI BOT · core/shop.js
 * المتجر العام + الحقيبة + تفعيل العناصر + التحويل الآمن للمون بضريبة 5% وحد يومي.
 */
import { withLock } from "./locks.js";
import { recordTransaction } from "./transactions.js";
import { ensureUserRecord, syncUserRank, getUserClan, unlockAchievement } from "./samurai.js";
import { pullCharacter, grantMaterials } from "./gacha.js";
import { normalizeArabic } from "./normalizeArabic.js";
import { getBalance, setBalance } from "../lib/economy/currency.js";

export const TRANSFER_TAX_RATE = 0.05;
export const TRANSFER_MIN_AMOUNT = 50;
export const TRANSFER_DAILY_LIMIT = 5000;

export const PRICE_VARIATION = 0.2;
export const PRICE_FLOOR = 50;

export const SHOP_ITEMS = Object.freeze([
  {
    index: 1,
    id: "theft_shield",
    name: "🛡️ درع الحماية من السرقة",
    price: 950,
    minLevel: 0,
    desc: "يمنحك 3 شحنات درع تمنع سرقة نقاطك وتغرم السارق تلقائياً.",
  },
  {
    index: 2,
    id: "xp_boost",
    name: "🧪 جرعة الخبرة المضاعفة (×2 XP)",
    price: 1200,
    minLevel: 0,
    desc: "تضاعف كل نقاط الخبرة (XP) التي تكسبها لمدة ساعة كاملة.",
  },
  {
    index: 3,
    id: "silver_ticket",
    name: "🎟️ تذكرة استدعاء فضية",
    price: 1400,
    minLevel: 2,
    desc: "تسمح بسحب شخصية مباشرة من البوابة الفضية عند استخدامها.",
  },
  {
    index: 4,
    id: "gold_ticket",
    name: "🎫 تذكرة استدعاء ذهبية",
    price: 3300,
    minLevel: 4,
    desc: "تسمح بسحب شخصية مباشرة من بوابة النخبة الذهبية عند استخدامها.",
  },
  {
    index: 5,
    id: "clan_boost_scroll",
    name: "📜 لفافة مجد العشيرة (+120 نقطة)",
    price: 4500,
    minLevel: 3,
    desc: "ترفع نقاط منافسة عشيرتك فوراً بمقدار +120 نقطة!",
  },
  {
    index: 6,
    id: "elite_vip",
    name: "👑 وسام النخبة الذهبي (VIP دائم)",
    price: 12000,
    minLevel: 6,
    desc: "لقب نخبة الساموراي على بطاقتك + زيادة دائمة +15% لكل المون المكتسبة + إنجاز خاص.",
  },
  {
    index: 7,
    id: "essence_pack",
    name: "🔮 حزمة جوهر التطوير (×5)",
    price: 600,
    minLevel: 0,
    desc: "تمنحك 5 جوهر تطوير لتقليل تكلفة تطوير الشخصيات بنسبة 25%.",
  },
  {
    index: 8,
    id: "spirit_stone_pack",
    name: "💎 حزمة حجر الروح (×3)",
    price: 1400,
    minLevel: 2,
    desc: "تمنحك 3 أحجار روح نادرة لتطوير الشخصيات المتقدمة.",
  },
  {
    index: 9,
    id: "dragon_core_pack",
    name: "🐉 نواة التنين النادرة (×1)",
    price: 3200,
    minLevel: 5,
    desc: "مادة تطوير أسطورية نادرة لرفع قوة شخصياتك للذروة.",
  },
]);

const itemById = new Map(SHOP_ITEMS.map((it) => [it.id, it]));

function todayKey(now = Date.now()) {
  const d = new Date(now);
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}-${String(d.getUTCDate()).padStart(2, "0")}`;
}

function hashSeed(str) {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

/**
 * الأسعار الديناميكية: مضاعف يومي ثابت لكل عنصر (±20%) مشتق حتمياً من التاريخ + id العنصر،
 * فتتغير أسعار المتجر كل يوم للجميع بالتساوي دون عشوائية قابلة للتلاعب.
 */
export function dailyPriceMultiplier(itemId, now = Date.now()) {
  const seed = hashSeed(`${todayKey(now)}::${String(itemId)}`);
  const spread = (seed % 1000) / 1000;
  return 1 - PRICE_VARIATION + spread * 2 * PRICE_VARIATION;
}

export function getItemPrice(item, now = Date.now()) {
  if (!item) return 0;
  return Math.max(PRICE_FLOOR, Math.round(Number(item.price || 0) * dailyPriceMultiplier(item.id, now)));
}

export function getShopCatalog(now = Date.now()) {
  return SHOP_ITEMS.map((item) => {
    const price = getItemPrice(item, now);
    return {
      ...item,
      basePrice: Number(item.price || 0),
      price,
      trend: price > item.price ? "up" : price < item.price ? "down" : "stable",
      changePercent: Math.round((dailyPriceMultiplier(item.id, now) - 1) * 100),
    };
  });
}

function parseSlot(raw) {
  const ascii = String(raw || "")
    .replace(/[٠-٩]/g, (d) => String("٠١٢٣٤٥٦٧٨٩".indexOf(d)))
    .trim();
  const n = Number(ascii);
  return Number.isInteger(n) ? n : null;
}

function ensureBag(jid) {
  const user = ensureUserRecord(jid);
  if (!user) return null;
  if (!user.inventory || typeof user.inventory !== "object") user.inventory = {};
  if (!user.buffs || typeof user.buffs !== "object") user.buffs = {};
  return { user, inventory: user.inventory, buffs: user.buffs };
}

export function getUserBag(jid) {
  const bag = ensureBag(jid);
  if (!bag) return { items: [], buffs: {} };
  const items = Object.entries(bag.inventory)
    .filter(([, qty]) => Number(qty) > 0)
    .map(([id, qty], idx) => {
      const tpl = itemById.get(id);
      if (!tpl) return null;
      return { slot: idx + 1, ...tpl, quantity: Number(qty) };
    })
    .filter(Boolean);
  return { items, buffs: { ...bag.buffs }, premium: Boolean(bag.user.premium) };
}

export function consumeShieldIfAvailable(jid) {
  const user = global.db?.users?.[jid];
  const charges = Number(user?.buffs?.shieldCharges || 0);
  if (charges <= 0) return { shielded: false, remaining: 0 };
  user.buffs.shieldCharges = charges - 1;
  global.db?.touch?.();
  return { shielded: true, remaining: user.buffs.shieldCharges };
}

export async function buyShopItem(jid, selector, { now = Date.now() } = {}) {
  const raw = String(selector || "").trim();
  if (!raw) return { ok: false, error: "اكتب رقم العنصر من *.المتجر*. مثال: *.شراء 1*" };

  const num = parseSlot(raw);
  const norm = normalizeArabic(raw);
  const tpl =
    (num !== null ? SHOP_ITEMS.find((i) => i.index === num) : null) ||
    SHOP_ITEMS.find((i) => i.id === raw || normalizeArabic(i.name).includes(norm));
  if (!tpl) return { ok: false, error: "❌ العنصر غير موجود في المتجر. اعرض العناصر عبر *.المتجر*." };

  const { locked, result } = await withLock(`shop:buy:${jid}`, () => {
    const bag = ensureBag(jid);
    if (!bag) return { ok: false, error: "تعذّر العثور على حسابك." };
    const { user, inventory } = bag;

    if (tpl.id === "elite_vip" && user.premium) {
      return { ok: false, error: "👑 أنت تمتلك وسام النخبة الذهبي (VIP) بالفعل!" };
    }

    const rank = syncUserRank(user);
    if (rank.level < tpl.minLevel) {
      return {
        ok: false,
        levelLocked: true,
        error: `🔒 *${tpl.name}* يتطلب مستوى الساموراي *Lv.${tpl.minLevel}* فأعلى (مستواك: Lv.${rank.level}).`,
      };
    }

    const price = getItemPrice(tpl, now);
    const balance = getBalance(user);
    if (balance < price) {
      return {
        ok: false,
        error: `🪙 رصيدك غير كافٍ لشراء *${tpl.name}*!\nالسعر اليوم: *${price}* مون · رصيدك: *${balance}* مون.`,
      };
    }

    setBalance(user, balance - price);
    inventory[tpl.id] = (Number(inventory[tpl.id]) || 0) + 1;
    recordTransaction(jid, {
      type: "shop_buy",
      direction: "out",
      amount: price,
      note: tpl.name,
    });
    global.db?.touch?.();
    return {
      ok: true,
      item: tpl,
      price,
      quantity: inventory[tpl.id],
      remainingCookies: getBalance(user), remainingMon: getBalance(user),
    };
  });

  if (locked) return { ok: false, error: "⏳ جاري تنفيذ عملية الشراء، انتظر لحظة." };
  return result;
}

export async function useShopItem(jid, selector, { now = Date.now() } = {}) {
  const raw = String(selector || "").trim();
  if (!raw) return { ok: false, error: "اكتب رقم العنصر من *.حقيبتي*. مثال: *.استخدام 1*" };

  const { locked, result } = await withLock(`shop:use:${jid}`, async () => {
    const bag = ensureBag(jid);
    if (!bag) return { ok: false, error: "تعذّر العثور على حسابك." };
    const { user, inventory, buffs } = bag;

    const listed = getUserBag(jid).items;
    const num = parseSlot(raw);
    const norm = normalizeArabic(raw);
    const chosen =
      (num !== null ? listed.find((i) => i.slot === num) : null) ||
      listed.find((i) => i.id === raw || normalizeArabic(i.name).includes(norm));

    if (!chosen || Number(inventory[chosen.id] || 0) <= 0) {
      return { ok: false, error: "❌ هذا العنصر غير موجود في حقيبتك. اعرض حقيبتك عبر *.حقيبتي*." };
    }

    if (chosen.id === "theft_shield") {
      inventory[chosen.id] -= 1;
      buffs.shieldCharges = (Number(buffs.shieldCharges) || 0) + 3;
      global.db?.touch?.();
      return { ok: true, item: chosen, message: `🛡️ تم تفعيل درع الحماية! لديك الآن *${buffs.shieldCharges}* شحنات حماية ضد السرقة.` };
    }

    if (chosen.id === "xp_boost") {
      inventory[chosen.id] -= 1;
      const base = Math.max(now, Number(buffs.xpBoostUntil || 0));
      buffs.xpBoostUntil = base + 60 * 60 * 1000;
      global.db?.touch?.();
      return { ok: true, item: chosen, message: "🧪 تم تفعيل *جرعة الخبرة المضاعفة (×2 XP)* لمدة ساعة كاملة!" };
    }

    if (chosen.id === "clan_boost_scroll") {
      const clan = getUserClan(jid);
      if (!clan) return { ok: false, error: "🏯 يجب أن تنتمي لعشيرة أولاً لاستخدام لفافة مجد العشيرة!" };
      inventory[chosen.id] -= 1;
      clan.points = (Number(clan.points) || 0) + 120;
      global.db?.touch?.();
      return { ok: true, item: chosen, message: `📜 أُضيفت *+120 نقطة* لعشيرة *${clan.name}*! إجمالي نقاطها الآن: *${clan.points}*.` };
    }

    if (chosen.id === "elite_vip") {
      if (user.premium) return { ok: false, error: "👑 وسام النخبة مفعّل على حسابك بالفعل!" };
      inventory[chosen.id] -= 1;
      user.premium = true;
      unlockAchievement(jid, "elite_vip");
      global.db?.touch?.();
      return { ok: true, item: chosen, message: "👑 تهانينا! أصبحت من *نخبة الساموراي (VIP)* بشكل دائم (+15% مون على كل المكافآت)!" };
    }

    if (chosen.id === "silver_ticket" || chosen.id === "gold_ticket") {
      const targetTier = chosen.id === "gold_ticket" ? "ذهبي" : "فضي";
      const pull = await pullCharacter(jid, { tier: targetTier, free: true, now });
      if (!pull.ok) return pull;
      inventory[chosen.id] -= 1;
      global.db?.touch?.();
      return {
        ok: true,
        item: chosen,
        pullResult: pull,
        message: `🎟️ تم استخدام *${chosen.name}*! حصلت على: ${pull.stats.rarityMeta.badge} *${pull.stats.name}* (⚡ ${pull.stats.power})!`,
      };
    }

    if (chosen.id === "essence_pack") {
      inventory[chosen.id] -= 1;
      const mats = grantMaterials(jid, { essence: 5 });
      return { ok: true, item: chosen, message: `🔮 تم إضافة *+5 جوهر تطوير* إلى مخزون موادك! (الإجمالي: *${mats.essence}*)` };
    }

    if (chosen.id === "spirit_stone_pack") {
      inventory[chosen.id] -= 1;
      const mats = grantMaterials(jid, { spiritStone: 3 });
      return { ok: true, item: chosen, message: `💎 تم إضافة *+3 حجر روح* إلى مخزون موادك! (الإجمالي: *${mats.spiritStone}*)` };
    }

    if (chosen.id === "dragon_core_pack") {
      inventory[chosen.id] -= 1;
      const mats = grantMaterials(jid, { dragonCore: 1 });
      return { ok: true, item: chosen, message: `🐉 تم إضافة *+1 نواة تنين* إلى مخزون موادك! (الإجمالي: *${mats.dragonCore}*)` };
    }

    return { ok: false, error: "❌ عنصر غير مدعوم." };
  });

  if (locked) return { ok: false, error: "⏳ جاري استخدام العنصر، انتظر لحظة." };
  return result;
}

export async function transferCookies(fromJid, toJid, rawAmount, { now = Date.now() } = {}) {
  if (!fromJid || !toJid) return { ok: false, error: "منشن العضو الذي تريد التحويل له." };
  if (fromJid === toJid) return { ok: false, error: "لا يمكنك تحويل المون لنفسك!" };

  const amount = Math.floor(Number(String(rawAmount || "").replace(/[٠-٩]/g, (d) => String("٠١٢٣٤٥٦٧٨٩".indexOf(d)))));
  if (!Number.isFinite(amount) || amount < TRANSFER_MIN_AMOUNT) {
    return { ok: false, error: `الحد الأدنى للتحويل هو *${TRANSFER_MIN_AMOUNT}* مون.` };
  }

  const pairKey = [fromJid, toJid].sort().join("::");
  const { locked, result } = await withLock(`bank:xfer:${pairKey}`, () => {
    const sender = ensureUserRecord(fromJid);
    const receiver = ensureUserRecord(toJid);
    if (!sender || !receiver) return { ok: false, error: "تعذّر تحديد الحسابات." };

    const day = todayKey(now);
    if (sender.samurai.transferDay !== day) {
      sender.samurai.transferDay = day;
      sender.samurai.transferredToday = 0;
    }

    const usedToday = Number(sender.samurai.transferredToday || 0);
    if (usedToday + amount > TRANSFER_DAILY_LIMIT) {
      const left = Math.max(0, TRANSFER_DAILY_LIMIT - usedToday);
      return {
        ok: false,
        error: `⚠️ تجاوزت الحد اليومي للتحويل (${TRANSFER_DAILY_LIMIT} مون). المتبقي لك اليوم: *${left}* مون.`,
      };
    }

    const balance = getBalance(sender);
    if (balance < amount) {
      return { ok: false, error: `🪙 رصيدك غير كافٍ للتحويل (رصيدك: *${balance}* مون).` };
    }

    const tax = Math.max(1, Math.round(amount * TRANSFER_TAX_RATE));
    const net = amount - tax;

    setBalance(sender, balance - amount);
    setBalance(receiver, getBalance(receiver) + net);
    sender.samurai.transferredToday = usedToday + amount;
    recordTransaction(fromJid, {
      type: "transfer_out",
      direction: "out",
      amount,
      counterparty: toJid,
      note: `ضريبة ${tax}`,
    });
    recordTransaction(toJid, {
      type: "transfer_in",
      direction: "in",
      amount: net,
      counterparty: fromJid,
    });
    try {
      global.db.bank ??= { accounts: {}, stats: { transfers: 0, transferred: 0 } };
      global.db.bank.stats ??= { transfers: 0, transferred: 0 };
      global.db.bank.stats.transfers = Number(global.db.bank.stats.transfers || 0) + 1;
      global.db.bank.stats.transferred = Number(global.db.bank.stats.transferred || 0) + amount;
    } catch {}
    global.db?.touch?.();

    return {
      ok: true,
      amount,
      tax,
      net,
      senderBalance: getBalance(sender),
      receiverBalance: getBalance(receiver),
    };
  });

  if (locked) return { ok: false, error: "⏳ هناك عملية تحويل جارية، انتظر لحظة." };
  return result;
}

// اسم العملة الجديد (المون) — modules/bank/shop.js يستورده؛ غيابه كان
// يُسقط تحميل الوحدة كلها (اكتُشف بتشغيل A1 في تدقيق الأخطاء الشامل).
export const transferMon = transferCookies;
