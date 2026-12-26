/**
 * 🔱 MUSASHI BOT · core/rpgLife.js — طبقة محاكاة الحياة RPG (Batch 4)
 * مزرعة · طبخ · تعدين · حطب · حدادة أدوات حياة · حيوان أليف · كهف مغامرة
 * PvE · مهنة حرفية بتقدّم · سوق مزارع · مخزون حياة · تأمل.
 *
 * Clean-room: الفكرة العامة (RPG life-sim) من قوائم ملفات بوتات مفتوحة
 * المصدر في ZIP-SOURCES.md — كل الكود والمحتوى والأسماء والأرقام مكتوبة
 * أصلاً لهذا المشروع، لا كود ولا أصول منسوخة.
 *
 * عدم التكرار (مُتحقق منه في الريبو):
 * - .زنزانة موجودة للغاتشا (قطع أثرية) → الكهف هنا .كهف_المغامرة PvE مختلف.
 * - وظائف البنك (.وظائف/.راتب) راتب يومي → .مهنة هنا تقدّم حرفي بلا راتب.
 * - .حقيبتي لمتجر/مواد الغاتشا → .مخزون_الحياة لمواد الحياة فقط.
 * - الأسلحة القتالية في duels/weapons → حدادة هنا أدوات حياة بلا إحصاءات قتال.
 *
 * الاقتصاد (المون، ضد التضخم):
 * - مصارف (sinks): بذور، تبنّي حيوان، توسيع أرض، رسوم صناعة/إصلاح.
 * - البيع في .سوق_المزارع بسقف 250 مون/يوم، والكهف 5 جولات/يوم بتبريد ساعة.
 * - كل منح مون يمر بـ grantReward (سقف يومي عام 1500 + eventId) بلا VIP/Boost.
 * - لا قمار (لا رهان ولا خسارة مون/مواد)، لا سرقة PvP، الفشل يكلّف طاقة فقط.
 * - كل عملية مغيّرة مقفولة لكل مستخدم وتدعم eventId (إعادة تسليم الرسالة
 *   نفسها لا تكرر الخصم/المنح/الاستهلاك).
 */
import { withLock } from "./locks.js";
import { ensureUserRecord, grantReward } from "./samurai.js";
import { getBalance, setBalance } from "../lib/economy/currency.js";
import { recordTransaction } from "./transactions.js";

export const MARKET_DAILY_CAP = 250;
export const DUNGEON_DAILY_RUNS = 5;
export const ENERGY_MAX = 100;
export const ENERGY_REGEN_MS = 3 * 60 * 1000; // +1 كل 3 دقائق
export const PLOT_START = 3;
export const PLOT_MAX = 6;
export const PLOT_EXPAND_COST = 150;
export const PET_ADOPT_COST = 50;
export const ITEM_CAP = 999;

export const CROPS = Object.freeze({
  wheat:   { id: "wheat",   icon: "🌾", name: "قمح",   seedCost: 10, growMs: 30 * 60e3,      yield: 2, sell: 7 },
  herb:    { id: "herb",    icon: "🌿", name: "أعشاب", seedCost: 12, growMs: 60 * 60e3,      yield: 2, sell: 10 },
  tomato:  { id: "tomato",  icon: "🍅", name: "طماطم", seedCost: 18, growMs: 2 * 60 * 60e3,  yield: 2, sell: 13 },
  pumpkin: { id: "pumpkin", icon: "🎃", name: "يقطين", seedCost: 40, growMs: 6 * 60 * 60e3,  yield: 2, sell: 32 },
});

export const ITEMS = Object.freeze({
  wheat:   { icon: "🌾", name: "قمح", sell: 7 },
  herb:    { icon: "🌿", name: "أعشاب", sell: 10 },
  tomato:  { icon: "🍅", name: "طماطم", sell: 13 },
  pumpkin: { icon: "🎃", name: "يقطين", sell: 32 },
  stone:   { icon: "🪨", name: "حجر", sell: 3 },
  wood:    { icon: "🪵", name: "خشب", sell: 4 },
  iron:    { icon: "⛏️", name: "حديد", sell: 12 },
  gold:    { icon: "✨", name: "ذهب خام", sell: 35 },
  bread:   { icon: "🍞", name: "خبز ريفي", sell: 18, energy: 25 },
  herbTea: { icon: "🍵", name: "شاي أعشاب", sell: 22, energy: 20 },
  soup:    { icon: "🍲", name: "حساء طماطم", sell: 34, energy: 40 },
  pie:     { icon: "🥧", name: "فطيرة يقطين", sell: 48, energy: 60 },
});

export const RECIPES = Object.freeze({
  bread:   { id: "bread",   name: "خبز ريفي",    needs: { wheat: 2 },             icon: "🍞" },
  herbTea: { id: "herbTea", name: "شاي أعشاب",   needs: { herb: 2 },              icon: "🍵" },
  soup:    { id: "soup",    name: "حساء طماطم",  needs: { tomato: 2, herb: 1 },   icon: "🍲" },
  pie:     { id: "pie",     name: "فطيرة يقطين", needs: { pumpkin: 1, wheat: 1 }, icon: "🥧", needsTool: "ironPot" },
});

export const TOOLS = Object.freeze({
  stonePick: { id: "stonePick", icon: "⛏️", name: "معول حجر",  needs: { stone: 3, wood: 2 },            mon: 0,  durability: 30, bonusFor: "mine" },
  ironPick:  { id: "ironPick",  icon: "⛏️", name: "معول حديد", needs: { iron: 4, wood: 2 },             mon: 30, durability: 60, bonusFor: "mine" },
  ironAxe:   { id: "ironAxe",   icon: "🪓", name: "فأس حديد",  needs: { iron: 3, wood: 2 },             mon: 20, durability: 60, bonusFor: "wood" },
  sickle:    { id: "sickle",    icon: "🌙", name: "منجل",      needs: { iron: 2, wood: 1 },             mon: 15, durability: 60, bonusFor: "harvest" },
  ironPot:   { id: "ironPot",   icon: "🍳", name: "قدر حديد",  needs: { iron: 3 },                      mon: 20, durability: 80, bonusFor: "cook" },
});

export const PROFESSIONS = Object.freeze({
  farmer: { id: "farmer", icon: "🧑‍🌾", name: "مزارع",  actions: ["plant", "harvest"] },
  cook:   { id: "cook",   icon: "🧑‍🍳", name: "طباخ",   actions: ["cook"] },
  miner:  { id: "miner",  icon: "⛏️", name: "معدّن",  actions: ["mine", "wood"] },
  smith:  { id: "smith",  icon: "🔨", name: "حداد",   actions: ["smith"] },
  tamer:  { id: "tamer",  icon: "🐾", name: "مروّض",  actions: ["pet", "dungeon"] },
});

export const PET_SPECIES = Object.freeze({
  cat: { id: "cat", icon: "🐱", name: "قط" },
  dog: { id: "dog", icon: "🐶", name: "كلب" },
  owl: { id: "owl", icon: "🦉", name: "بومة" },
  fox: { id: "fox", icon: "🦊", name: "ثعلب" },
});

const COOLDOWNS = { mine: 20 * 60e3, wood: 15 * 60e3, dungeon: 60 * 60e3, petPlay: 30 * 60e3, meditate: 2 * 60 * 60e3, professionSwitch: 24 * 60 * 60e3 };
const ENERGY_COST = { plant: 5, harvest: 5, cook: 8, mine: 12, wood: 10, dungeon: 20, petPlay: 3 };

const ALIASES = new Map();
for (const [id, it] of Object.entries(ITEMS)) { ALIASES.set(it.name, id); ALIASES.set(id, id); }
ALIASES.set("ذهب", "gold"); ALIASES.set("خبز", "bread"); ALIASES.set("شاي", "herbTea");
ALIASES.set("حساء", "soup"); ALIASES.set("فطيرة", "pie"); ALIASES.set("عشب", "herb");
for (const [id, t] of Object.entries(TOOLS)) { ALIASES.set(t.name.replace(/\s+/g, "_"), id); ALIASES.set(id, id); }
ALIASES.set("معول_الحجر", "stonePick"); ALIASES.set("معول_الحديد", "ironPick");
ALIASES.set("فأس_الحديد", "ironAxe"); ALIASES.set("قدر_الحديد", "ironPot");
for (const [id, p] of Object.entries(PROFESSIONS)) { ALIASES.set(p.name, id); ALIASES.set(id, id); }
ALIASES.set("معدن", "miner"); ALIASES.set("مروض", "tamer");
for (const [id, s] of Object.entries(PET_SPECIES)) { ALIASES.set(s.name, id); ALIASES.set(id, id); }
ALIASES.set("قطة", "cat");

export function resolveLifeId(raw) {
  const key = String(raw || "").trim().replace(/\s+/g, "_");
  return ALIASES.get(key) || ALIASES.get(key.replace(/_/g, " ")) || null;
}

export function dayKey(now = Date.now()) {
  return new Date(now + 4 * 60 * 60 * 1000).toISOString().slice(0, 10); // مسقط
}
function touch() { try { global.db?.touch?.(); } catch {} }
const clampInt = (v, lo, hi) => Math.max(lo, Math.min(hi, Math.floor(Number(v) || 0)));

export function professionLevel(xp) {
  return Math.min(10, Math.floor(Math.sqrt(Math.max(0, Number(xp) || 0) / 50)) + 1);
}

export function ensureLife(jid, now = Date.now()) {
  const user = ensureUserRecord(jid);
  if (!user) return null;
  if (!user.rpgLife || typeof user.rpgLife !== "object") user.rpgLife = {};
  const s = user.rpgLife;
  s.inv = s.inv && typeof s.inv === "object" && !Array.isArray(s.inv) ? s.inv : {};
  for (const k of Object.keys(s.inv)) {
    if (!ITEMS[k]) delete s.inv[k];
    else s.inv[k] = clampInt(s.inv[k], 0, ITEM_CAP);
  }
  s.plots = Array.isArray(s.plots) ? s.plots.filter((p) => p && CROPS[p.crop]).slice(0, PLOT_MAX) : [];
  s.plotCount = clampInt(s.plotCount || PLOT_START, PLOT_START, PLOT_MAX);
  s.tools = s.tools && typeof s.tools === "object" ? s.tools : {};
  for (const k of Object.keys(s.tools)) if (!TOOLS[k]) delete s.tools[k];
  s.profession = PROFESSIONS[s.profession] ? s.profession : null;
  s.profXp = s.profXp && typeof s.profXp === "object" ? s.profXp : {};
  s.professionSwitchedAt = Number(s.professionSwitchedAt) || 0;
  s.cooldowns = s.cooldowns && typeof s.cooldowns === "object" ? s.cooldowns : {};
  s.energy = clampInt(s.energy ?? ENERGY_MAX, 0, ENERGY_MAX);
  s.energyAt = Number(s.energyAt) || now;
  // تجديد الطاقة
  const regen = Math.floor((now - s.energyAt) / ENERGY_REGEN_MS);
  if (regen > 0) { s.energy = Math.min(ENERGY_MAX, s.energy + regen); s.energyAt = s.energy >= ENERGY_MAX ? now : s.energyAt + regen * ENERGY_REGEN_MS; }
  const today = dayKey(now);
  if (s.day !== today) { s.day = today; s.soldToday = 0; s.dungeonRuns = 0; }
  s.soldToday = clampInt(s.soldToday, 0, MARKET_DAILY_CAP);
  s.dungeonRuns = clampInt(s.dungeonRuns, 0, DUNGEON_DAILY_RUNS);
  s.processedEvents = Array.isArray(s.processedEvents) ? s.processedEvents.slice(-100) : [];
  s.txnCounter = Math.max(0, Math.floor(Number(s.txnCounter) || 0));
  s.stats = s.stats && typeof s.stats === "object" ? s.stats : {};
  if (s.pet && PET_SPECIES[s.pet.species]) {
    const p = s.pet;
    p.name = String(p.name || PET_SPECIES[p.species].name).slice(0, 20);
    const hours = Math.floor((now - (Number(p.updatedAt) || now)) / 3600e3);
    if (hours > 0) {
      p.hunger = clampInt((p.hunger ?? 70) - hours * 2, 0, 100);
      p.happiness = clampInt((p.happiness ?? 70) - hours, 0, 100);
      p.updatedAt = (Number(p.updatedAt) || now) + hours * 3600e3;
    }
    p.hunger = clampInt(p.hunger ?? 70, 0, 100);
    p.happiness = clampInt(p.happiness ?? 70, 0, 100);
    p.xp = Math.max(0, Math.floor(Number(p.xp) || 0));
    p.level = Math.min(20, Math.floor(p.xp / 100) + 1);
  } else s.pet = null;
  return { user, s };
}

function duplicate(s, eventId) {
  return Boolean(eventId && s.processedEvents.includes(String(eventId)));
}
function markDone(s, eventId) {
  if (!eventId) return;
  s.processedEvents.push(String(eventId));
  if (s.processedEvents.length > 100) s.processedEvents.splice(0, s.processedEvents.length - 100);
}
function spendEnergy(s, action) {
  const cost = ENERGY_COST[action] || 0;
  if (s.energy < cost) return { ok: false, error: `🔋 طاقتك ${s.energy}/${ENERGY_MAX} — تحتاج ${cost}. كل طبقاً من *.طبخ* أو تأمل بـ *.تأمل_الحياة* أو انتظر التجديد (+1 كل 3 دقائق).` };
  s.energy -= cost;
  return { ok: true, cost };
}
function cooldownLeft(s, key, now) {
  const last = Number(s.cooldowns[key] || 0);
  const left = COOLDOWNS[key] - (now - last);
  return last && left > 0 ? left : 0;
}
export function formatWait(ms) {
  const m = Math.ceil(ms / 60e3);
  return m >= 60 ? `${Math.floor(m / 60)} ساعة و${m % 60} دقيقة` : `${m} دقيقة`;
}
function addItem(s, id, qty) {
  s.inv[id] = clampInt((s.inv[id] || 0) + qty, 0, ITEM_CAP);
  return s.inv[id];
}
function takeItems(s, needs) {
  for (const [id, q] of Object.entries(needs)) if ((s.inv[id] || 0) < q) return false;
  for (const [id, q] of Object.entries(needs)) s.inv[id] -= q;
  return true;
}
function needsText(needs) {
  return Object.entries(needs).map(([id, q]) => `${ITEMS[id].icon} ${ITEMS[id].name} ×${q}`).join(" + ");
}
function debit(user, jid, amount, type, now) {
  if (amount <= 0) return true;
  if (getBalance(user) < amount) return false;
  setBalance(user, getBalance(user) - amount);
  recordTransaction(jid, { type, direction: "out", amount, at: now });
  return true;
}
function awardProfession(s, action, xp) {
  if (!s.profession || !PROFESSIONS[s.profession].actions.includes(action)) return null;
  const before = professionLevel(s.profXp[s.profession] || 0);
  s.profXp[s.profession] = (Number(s.profXp[s.profession]) || 0) + xp;
  const after = professionLevel(s.profXp[s.profession]);
  return { profession: PROFESSIONS[s.profession], xp, level: after, leveledUp: after > before };
}
function professionBonusChance(s, action) {
  if (!s.profession || !PROFESSIONS[s.profession].actions.includes(action)) return 0;
  return Math.min(0.3, professionLevel(s.profXp[s.profession] || 0) * 0.03);
}
function wearTool(s, toolId) {
  const t = s.tools[toolId];
  if (!t || t.durability <= 0) return false;
  t.durability -= 1;
  return true;
}
function hasTool(s, toolId) { return Boolean(s.tools[toolId] && s.tools[toolId].durability > 0); }

async function locked(jid, fn) {
  const { locked: isLocked, result } = await withLock(`rpgLife:${jid}`, fn);
  return isLocked ? { ok: false, error: "⏳ جاري تنفيذ عملية حياتك السابقة، انتظر لحظة." } : result;
}

/* ---------------- الحالة والمخزون ---------------- */
export function lifeStatus(jid, now = Date.now()) {
  const ctx = ensureLife(jid, now);
  if (!ctx) return null;
  const { user, s } = ctx;
  return {
    balance: getBalance(user), energy: s.energy, energyMax: ENERGY_MAX,
    plots: s.plots.map((p) => ({ ...p, crop: CROPS[p.crop], ready: now >= p.readyAt, waitMs: Math.max(0, p.readyAt - now) })),
    plotCount: s.plotCount,
    inv: Object.entries(s.inv).filter(([, q]) => q > 0).map(([id, qty]) => ({ id, qty, ...ITEMS[id] })),
    tools: Object.entries(s.tools).map(([id, t]) => ({ ...TOOLS[id], id, durability: t.durability, maxDurability: TOOLS[id].durability })),
    profession: s.profession ? { ...PROFESSIONS[s.profession], xp: s.profXp[s.profession] || 0, level: professionLevel(s.profXp[s.profession] || 0) } : null,
    pet: s.pet ? { ...s.pet, speciesInfo: PET_SPECIES[s.pet.species] } : null,
    soldToday: s.soldToday, marketCap: MARKET_DAILY_CAP,
    dungeonRuns: s.dungeonRuns, dungeonCap: DUNGEON_DAILY_RUNS,
    stats: s.stats,
  };
}

/* ---------------- المزرعة ---------------- */
export async function farmPlant(jid, cropRaw, { now = Date.now(), eventId = null } = {}) {
  return locked(jid, () => {
    const ctx = ensureLife(jid, now); if (!ctx) return { ok: false, error: "مستخدم غير معروف" };
    const { user, s } = ctx;
    if (duplicate(s, eventId)) return { ok: true, duplicate: true };
    const cropId = resolveLifeId(cropRaw);
    const crop = CROPS[cropId];
    if (!crop) return { ok: false, error: "🌱 اختر محصولاً: قمح · أعشاب · طماطم · يقطين — مثال: *.مزرعة ازرع قمح*" };
    if (s.plots.length >= s.plotCount) return { ok: false, error: `🌱 أرضك ممتلئة (${s.plots.length}/${s.plotCount}). احصد الجاهز بـ *.مزرعة احصد* أو وسّع بـ *.مزرعة وسّع* (${PLOT_EXPAND_COST} مون، حد ${PLOT_MAX}).` };
    const en = spendEnergy(s, "plant"); if (!en.ok) return en;
    if (!debit(user, jid, crop.seedCost, "rpg:seed", now)) { s.energy += en.cost; return { ok: false, error: `🪙 بذور ${crop.name} بـ ${crop.seedCost} مون ورصيدك ${getBalance(user)}. اكسب من *.سوق_المزارع* أو *.كهف_المغامرة*.` }; }
    s.plots.push({ crop: cropId, plantedAt: now, readyAt: now + crop.growMs });
    const prof = awardProfession(s, "plant", 5);
    s.stats.planted = (s.stats.planted || 0) + 1;
    markDone(s, eventId); touch();
    return { ok: true, crop, readyInMs: crop.growMs, plotsUsed: s.plots.length, plotCount: s.plotCount, balance: getBalance(user), energy: s.energy, prof };
  });
}

export async function farmHarvest(jid, { now = Date.now(), rng = Math.random, eventId = null } = {}) {
  return locked(jid, () => {
    const ctx = ensureLife(jid, now); if (!ctx) return { ok: false, error: "مستخدم غير معروف" };
    const { s } = ctx;
    if (duplicate(s, eventId)) return { ok: true, duplicate: true };
    const ready = s.plots.filter((p) => now >= p.readyAt);
    if (!ready.length) {
      const next = s.plots.length ? Math.min(...s.plots.map((p) => p.readyAt - now)) : 0;
      return { ok: false, error: s.plots.length ? `🌱 لا محصول جاهز بعد — الأقرب بعد ${formatWait(next)}.` : "🌱 لا شيء مزروع. ازرع: *.مزرعة ازرع قمح*" };
    }
    const en = spendEnergy(s, "harvest"); if (!en.ok) return en;
    const gained = {};
    for (const p of ready) {
      let qty = CROPS[p.crop].yield;
      if (hasTool(s, "sickle")) qty += 1;
      if (rng() < professionBonusChance(s, "harvest")) qty += 1;
      gained[p.crop] = (gained[p.crop] || 0) + qty;
      addItem(s, p.crop, qty);
    }
    if (ready.length && hasTool(s, "sickle")) wearTool(s, "sickle");
    s.plots = s.plots.filter((p) => now < p.readyAt);
    const prof = awardProfession(s, "harvest", 8 * ready.length);
    s.stats.harvested = (s.stats.harvested || 0) + ready.length;
    markDone(s, eventId); touch();
    return { ok: true, gained: Object.entries(gained).map(([id, qty]) => ({ id, qty, ...ITEMS[id] })), energy: s.energy, prof };
  });
}

export async function farmExpand(jid, { now = Date.now(), eventId = null } = {}) {
  return locked(jid, () => {
    const ctx = ensureLife(jid, now); if (!ctx) return { ok: false, error: "مستخدم غير معروف" };
    const { user, s } = ctx;
    if (duplicate(s, eventId)) return { ok: true, duplicate: true };
    if (s.plotCount >= PLOT_MAX) return { ok: false, error: `🌱 أرضك بأقصى حجم (${PLOT_MAX} قطع).` };
    if (!debit(user, jid, PLOT_EXPAND_COST, "rpg:plot-expand", now))
      return { ok: false, error: `🪙 التوسيع بـ ${PLOT_EXPAND_COST} مون ورصيدك ${getBalance(user)}.` };
    s.plotCount += 1;
    markDone(s, eventId); touch();
    return { ok: true, plotCount: s.plotCount, balance: getBalance(user) };
  });
}

/* ---------------- الطبخ والأكل ---------------- */
export async function cookDish(jid, dishRaw, { now = Date.now(), rng = Math.random, eventId = null } = {}) {
  return locked(jid, () => {
    const ctx = ensureLife(jid, now); if (!ctx) return { ok: false, error: "مستخدم غير معروف" };
    const { s } = ctx;
    if (duplicate(s, eventId)) return { ok: true, duplicate: true };
    const recipe = RECIPES[resolveLifeId(dishRaw)];
    if (!recipe) return { ok: false, error: "🍳 الوصفات: خبز ريفي (قمح×2) · شاي أعشاب (أعشاب×2) · حساء طماطم (طماطم×2+أعشاب) · فطيرة يقطين (يقطين+قمح، تحتاج قدر حديد). مثال: *.طبخ خبز*" };
    if (recipe.needsTool && !hasTool(s, recipe.needsTool))
      return { ok: false, error: `🍳 ${recipe.name} تحتاج ${TOOLS[recipe.needsTool].icon} ${TOOLS[recipe.needsTool].name} صالحاً — اصنعه/أصلحه بـ *.حدادة*.` };
    const en = spendEnergy(s, "cook"); if (!en.ok) return en;
    if (!takeItems(s, recipe.needs)) { s.energy += en.cost; return { ok: false, error: `🍳 مكوّنات ناقصة — تحتاج: ${needsText(recipe.needs)}. مخزونك: *.مخزون_الحياة*` }; }
    let qty = 1;
    if (hasTool(s, "ironPot") && rng() < 0.2) qty += 1;
    if (rng() < professionBonusChance(s, "cook")) qty += 1;
    if (hasTool(s, "ironPot")) wearTool(s, "ironPot");
    addItem(s, recipe.id, qty);
    const prof = awardProfession(s, "cook", 10);
    s.stats.cooked = (s.stats.cooked || 0) + qty;
    markDone(s, eventId); touch();
    return { ok: true, recipe, qty, energy: s.energy, prof };
  });
}

export async function eatDish(jid, dishRaw, { now = Date.now(), eventId = null } = {}) {
  return locked(jid, () => {
    const ctx = ensureLife(jid, now); if (!ctx) return { ok: false, error: "مستخدم غير معروف" };
    const { s } = ctx;
    if (duplicate(s, eventId)) return { ok: true, duplicate: true };
    const id = resolveLifeId(dishRaw);
    const item = ITEMS[id];
    if (!item?.energy) return { ok: false, error: "🍽️ كل طبقاً مطبوخاً: خبز · شاي · حساء · فطيرة — مثال: *.طبخ كل خبز*" };
    if ((s.inv[id] || 0) < 1) return { ok: false, error: `🍽️ لا تملك ${item.name}. اطبخه بـ *.طبخ* أولاً.` };
    if (s.energy >= ENERGY_MAX) return { ok: false, error: "🔋 طاقتك ممتلئة — وفّر الطبق لوقت الحاجة أو بِعه في *.سوق_المزارع*." };
    s.inv[id] -= 1;
    s.energy = Math.min(ENERGY_MAX, s.energy + item.energy);
    markDone(s, eventId); touch();
    return { ok: true, item, energy: s.energy };
  });
}

/* ---------------- التعدين والحطب ---------------- */
export async function mineOre(jid, { now = Date.now(), rng = Math.random, eventId = null } = {}) {
  return locked(jid, () => {
    const ctx = ensureLife(jid, now); if (!ctx) return { ok: false, error: "مستخدم غير معروف" };
    const { s } = ctx;
    if (duplicate(s, eventId)) return { ok: true, duplicate: true };
    const left = cooldownLeft(s, "mine", now);
    if (left) return { ok: false, error: `⛏️ المنجم يحتاج راحة — عد بعد ${formatWait(left)}.` };
    const en = spendEnergy(s, "mine"); if (!en.ok) return en;
    const ironPick = hasTool(s, "ironPick"), stonePick = hasTool(s, "stonePick");
    const gained = { stone: 2 + Math.floor(rng() * 2) + (ironPick ? 1 : 0) };
    if (rng() < (ironPick ? 0.65 : stonePick ? 0.45 : 0.3)) gained.iron = 1 + (ironPick && rng() < 0.4 ? 1 : 0);
    if (rng() < (ironPick ? 0.12 : 0.05)) gained.gold = 1;
    if (rng() < professionBonusChance(s, "mine")) gained.stone += 1;
    for (const [id, q] of Object.entries(gained)) addItem(s, id, q);
    if (ironPick) wearTool(s, "ironPick"); else if (stonePick) wearTool(s, "stonePick");
    s.cooldowns.mine = now;
    const prof = awardProfession(s, "mine", 10);
    s.stats.mined = (s.stats.mined || 0) + 1;
    markDone(s, eventId); touch();
    return { ok: true, gained: Object.entries(gained).map(([id, qty]) => ({ id, qty, ...ITEMS[id] })), energy: s.energy, prof, toolUsed: ironPick ? "ironPick" : stonePick ? "stonePick" : null };
  });
}

export async function chopWood(jid, { now = Date.now(), rng = Math.random, eventId = null } = {}) {
  return locked(jid, () => {
    const ctx = ensureLife(jid, now); if (!ctx) return { ok: false, error: "مستخدم غير معروف" };
    const { s } = ctx;
    if (duplicate(s, eventId)) return { ok: true, duplicate: true };
    const left = cooldownLeft(s, "wood", now);
    if (left) return { ok: false, error: `🪓 الغابة تحتاج راحة — عد بعد ${formatWait(left)}.` };
    const en = spendEnergy(s, "wood"); if (!en.ok) return en;
    let qty = 2 + Math.floor(rng() * 2) + (hasTool(s, "ironAxe") ? 2 : 0);
    if (rng() < professionBonusChance(s, "wood")) qty += 1;
    addItem(s, "wood", qty);
    if (hasTool(s, "ironAxe")) wearTool(s, "ironAxe");
    s.cooldowns.wood = now;
    const prof = awardProfession(s, "wood", 8);
    s.stats.chopped = (s.stats.chopped || 0) + 1;
    markDone(s, eventId); touch();
    return { ok: true, qty, energy: s.energy, prof };
  });
}

/* ---------------- الحدادة (أدوات حياة) ---------------- */
export async function smithCraft(jid, toolRaw, { now = Date.now(), eventId = null } = {}) {
  return locked(jid, () => {
    const ctx = ensureLife(jid, now); if (!ctx) return { ok: false, error: "مستخدم غير معروف" };
    const { user, s } = ctx;
    if (duplicate(s, eventId)) return { ok: true, duplicate: true };
    const tool = TOOLS[resolveLifeId(toolRaw)];
    if (!tool) return { ok: false, error: "🔨 اصنع: معول_حجر · معول_حديد · فأس_حديد · منجل · قدر_حديد — مثال: *.حدادة اصنع معول_حجر* · إصلاح: *.حدادة أصلح منجل*" };
    if (hasTool(s, tool.id)) return { ok: false, error: `🔨 تملك ${tool.name} صالحاً (متانة ${s.tools[tool.id].durability}).` };
    if (!takeItems(s, tool.needs)) return { ok: false, error: `🔨 مواد ناقصة لـ ${tool.name} — تحتاج: ${needsText(tool.needs)}${tool.mon ? ` + ${tool.mon} مون` : ""}.` };
    if (!debit(user, jid, tool.mon, "rpg:smith", now)) {
      for (const [id, q] of Object.entries(tool.needs)) addItem(s, id, q); // ردّ المواد
      return { ok: false, error: `🪙 رسوم الصناعة ${tool.mon} مون ورصيدك ${getBalance(user)} — رُدّت موادك.` };
    }
    s.tools[tool.id] = { durability: tool.durability };
    const prof = awardProfession(s, "smith", 15);
    s.stats.crafted = (s.stats.crafted || 0) + 1;
    markDone(s, eventId); touch();
    return { ok: true, tool, balance: getBalance(user), prof };
  });
}

export async function smithRepair(jid, toolRaw, { now = Date.now(), eventId = null } = {}) {
  return locked(jid, () => {
    const ctx = ensureLife(jid, now); if (!ctx) return { ok: false, error: "مستخدم غير معروف" };
    const { user, s } = ctx;
    if (duplicate(s, eventId)) return { ok: true, duplicate: true };
    const tool = TOOLS[resolveLifeId(toolRaw)];
    if (!tool || !s.tools[tool.id]) return { ok: false, error: "🔨 لا تملك هذه الأداة — اصنعها أولاً بـ *.حدادة اصنع <أداة>*." };
    if (s.tools[tool.id].durability >= tool.durability) return { ok: false, error: `🔨 ${tool.name} بمتانة كاملة.` };
    const material = tool.id === "stonePick" ? "stone" : "iron";
    if ((s.inv[material] || 0) < 1) return { ok: false, error: `🔨 الإصلاح يحتاج ${ITEMS[material].name} ×1 + 10 مون.` };
    if (!debit(user, jid, 10, "rpg:repair", now)) return { ok: false, error: `🪙 الإصلاح بـ 10 مون ورصيدك ${getBalance(user)}.` };
    s.inv[material] -= 1;
    s.tools[tool.id].durability = tool.durability;
    const prof = awardProfession(s, "smith", 6);
    markDone(s, eventId); touch();
    return { ok: true, tool, balance: getBalance(user), prof };
  });
}

/* ---------------- الحيوان الأليف ---------------- */
export async function petAdopt(jid, speciesRaw, nameRaw, { now = Date.now(), eventId = null } = {}) {
  return locked(jid, () => {
    const ctx = ensureLife(jid, now); if (!ctx) return { ok: false, error: "مستخدم غير معروف" };
    const { user, s } = ctx;
    if (duplicate(s, eventId)) return { ok: true, duplicate: true };
    if (s.pet) return { ok: false, error: `🐾 لديك ${PET_SPECIES[s.pet.species].icon} ${s.pet.name} بالفعل — اعتنِ به بـ *.حيواني*.` };
    const species = PET_SPECIES[resolveLifeId(speciesRaw)];
    if (!species) return { ok: false, error: `🐾 اختر رفيقاً: قط · كلب · بومة · ثعلب — التبنّي ${PET_ADOPT_COST} مون. مثال: *.حيواني تبنى قط سحابة*` };
    const name = String(nameRaw || "").replace(/[<>\u0000-\u001f]/g, " ").trim().slice(0, 20) || species.name;
    if (!debit(user, jid, PET_ADOPT_COST, "rpg:pet-adopt", now))
      return { ok: false, error: `🪙 التبنّي بـ ${PET_ADOPT_COST} مون ورصيدك ${getBalance(user)}.` };
    s.pet = { species: species.id, name, hunger: 70, happiness: 70, xp: 0, level: 1, updatedAt: now };
    markDone(s, eventId); touch();
    return { ok: true, pet: { ...s.pet, speciesInfo: species }, balance: getBalance(user) };
  });
}

export async function petCare(jid, action, { now = Date.now(), eventId = null } = {}) {
  return locked(jid, () => {
    const ctx = ensureLife(jid, now); if (!ctx) return { ok: false, error: "مستخدم غير معروف" };
    const { s } = ctx;
    if (duplicate(s, eventId)) return { ok: true, duplicate: true };
    if (!s.pet) return { ok: false, error: `🐾 لا رفيق لديك بعد — تبنَّ واحداً (${PET_ADOPT_COST} مون): *.حيواني تبنى قط سحابة*` };
    const p = s.pet;
    let note = "";
    if (action === "feed") {
      const food = ["bread", "soup", "pie", "herbTea", "tomato", "wheat", "herb"].find((id) => (s.inv[id] || 0) > 0);
      if (!food) return { ok: false, error: "🍽️ لا طعام في مخزونك (محصول أو طبق). ازرع بـ *.مزرعة* أو اطبخ بـ *.طبخ*." };
      if (p.hunger >= 100) return { ok: false, error: `🐾 ${p.name} شبعان تماماً — وفّر الطعام.` };
      s.inv[food] -= 1;
      p.hunger = Math.min(100, p.hunger + (ITEMS[food].energy ? 45 : 30));
      p.happiness = Math.min(100, p.happiness + 10);
      note = `أكل ${ITEMS[food].icon} ${ITEMS[food].name}`;
    } else if (action === "play") {
      const left = cooldownLeft(s, "petPlay", now);
      if (left) return { ok: false, error: `🐾 ${p.name} يحتاج راحة بعد اللعب — عد بعد ${formatWait(left)}.` };
      const en = spendEnergy(s, "petPlay"); if (!en.ok) return en;
      p.happiness = Math.min(100, p.happiness + 25);
      p.hunger = Math.max(0, p.hunger - 5);
      s.cooldowns.petPlay = now;
      note = "لعب معك بسعادة";
    } else if (action === "clean") {
      p.happiness = Math.min(100, p.happiness + 12);
      note = "صار نظيفاً ولامعاً";
    } else return { ok: false, error: "🐾 اعتنِ: *.حيواني أطعم* · *.حيواني العب* · *.حيواني نظف*" };
    p.xp += 15;
    p.level = Math.min(20, Math.floor(p.xp / 100) + 1);
    p.updatedAt = now;
    const prof = awardProfession(s, "pet", 8);
    markDone(s, eventId); touch();
    return { ok: true, pet: { ...p, speciesInfo: PET_SPECIES[p.species] }, note, prof };
  });
}

/* ---------------- كهف المغامرة PvE ---------------- */
const CAVE_FOES = [
  { name: "خفافيش الكهف", icon: "🦇" }, { name: "عنكبوت الظلال", icon: "🕷️" },
  { name: "حارس الحجر", icon: "🗿" }, { name: "ذئب الأعماق", icon: "🐺" },
];
export async function caveRun(jid, depthRaw, { now = Date.now(), rng = Math.random, eventId = null } = {}) {
  return locked(jid, () => {
    const ctx = ensureLife(jid, now); if (!ctx) return { ok: false, error: "مستخدم غير معروف" };
    const { s } = ctx;
    if (duplicate(s, eventId)) return { ok: true, duplicate: true };
    const depth = clampInt(depthRaw || 1, 1, 3);
    if (s.dungeonRuns >= DUNGEON_DAILY_RUNS)
      return { ok: false, error: `🕳️ أكملت جولات اليوم (${DUNGEON_DAILY_RUNS}/${DUNGEON_DAILY_RUNS}) — عد غداً.` };
    const left = cooldownLeft(s, "dungeon", now);
    if (left) return { ok: false, error: `🕳️ بوابة الكهف تُشحن — عد بعد ${formatWait(left)}.` };
    const en = spendEnergy(s, "dungeon"); if (!en.ok) return en;
    const foe = CAVE_FOES[Math.floor(rng() * CAVE_FOES.length) % CAVE_FOES.length];
    // قوة لطيفة: مهنة مروّض + سعادة الرفيق + معول — لا رهان ولا خسارة مواد/مون
    let power = 0.55 + (s.pet ? s.pet.happiness / 500 : 0) + (hasTool(s, "ironPick") ? 0.08 : 0);
    if (s.profession === "tamer") power += professionLevel(s.profXp.tamer || 0) * 0.02;
    const successChance = Math.min(0.92, power - (depth - 1) * 0.12);
    const success = rng() < successChance;
    s.cooldowns.dungeon = now;
    s.dungeonRuns += 1;
    s.stats.caveRuns = (s.stats.caveRuns || 0) + 1;
    const prof = awardProfession(s, "dungeon", success ? 12 : 5);
    let mon = 0, xp = 8, gained = [];
    if (success) {
      mon = [15, 25, 40][depth - 1];
      xp = [20, 35, 55][depth - 1];
      const loot = depth === 1 ? { stone: 2 } : depth === 2 ? { iron: 1, stone: 1 } : { iron: 2 };
      if (depth === 3 && rng() < 0.35) loot.gold = 1;
      for (const [id, q] of Object.entries(loot)) { addItem(s, id, q); gained.push({ id, qty: q, ...ITEMS[id] }); }
      s.stats.caveWins = (s.stats.caveWins || 0) + 1;
    }
    s.txnCounter += 1;
    const grant = grantReward(jid, {
      xp, cookies: mon, source: `rpg:cave:${depth}`,
      applyXpBoost: false, applyVipBonus: false,
      eventId: `rpg:cave:${jid}:${s.txnCounter}`, now,
    });
    markDone(s, eventId); touch();
    return { ok: true, success, foe, depth, mon: grant.cookiesAdded, xp: grant.xpAdded, gained, energy: s.energy, runsLeft: DUNGEON_DAILY_RUNS - s.dungeonRuns, prof };
  });
}

/* ---------------- المهنة الحرفية ---------------- */
export async function chooseProfession(jid, raw, { now = Date.now(), eventId = null } = {}) {
  return locked(jid, () => {
    const ctx = ensureLife(jid, now); if (!ctx) return { ok: false, error: "مستخدم غير معروف" };
    const { s } = ctx;
    if (duplicate(s, eventId)) return { ok: true, duplicate: true };
    const prof = PROFESSIONS[resolveLifeId(raw)];
    if (!prof) return { ok: false, error: "🧰 المهن الحرفية: مزارع · طباخ · معدّن · حداد · مروّض — مثال: *.مهنة اختر مزارع* (تقدّم ومكافآت إنتاج، بلا راتب — الراتب من *.وظائف* البنك)" };
    if (s.profession === prof.id) return { ok: false, error: `🧰 مهنتك الحالية ${prof.icon} ${prof.name} أصلاً (مستوى ${professionLevel(s.profXp[prof.id] || 0)}).` };
    if (s.profession) {
      const left = COOLDOWNS.professionSwitch - (now - s.professionSwitchedAt);
      if (left > 0) return { ok: false, error: `🧰 تغيير المهنة مرة كل 24 ساعة — عد بعد ${formatWait(left)}. خبرة كل مهنة محفوظة.` };
    }
    s.profession = prof.id;
    s.professionSwitchedAt = now;
    markDone(s, eventId); touch();
    return { ok: true, profession: { ...prof, xp: s.profXp[prof.id] || 0, level: professionLevel(s.profXp[prof.id] || 0) } };
  });
}

/* ---------------- سوق المزارع ---------------- */
export function marketPrices() {
  return Object.entries(ITEMS).map(([id, it]) => ({ id, ...it }));
}
export async function marketSell(jid, itemRaw, qtyRaw, { now = Date.now(), eventId = null } = {}) {
  return locked(jid, () => {
    const ctx = ensureLife(jid, now); if (!ctx) return { ok: false, error: "مستخدم غير معروف" };
    const { user, s } = ctx;
    if (duplicate(s, eventId)) return { ok: true, duplicate: true };
    const id = resolveLifeId(itemRaw);
    const item = ITEMS[id];
    if (!item) return { ok: false, error: "🏪 بِع محصولاً/طبقاً/خاماً من مخزونك: *.سوق_المزارع بع قمح 2* · الأسعار: *.سوق_المزارع أسعار*" };
    const owned = s.inv[id] || 0;
    let qty = qtyRaw === "الكل" || qtyRaw === "all" ? owned : clampInt(qtyRaw || 1, 0, ITEM_CAP);
    if (qty < 1) return { ok: false, error: "🏪 اكتب كمية صحيحة: *.سوق_المزارع بع قمح 2*" };
    if (owned < 1) return { ok: false, error: `🏪 لا تملك ${item.name} — مخزونك: *.مخزون_الحياة*` };
    qty = Math.min(qty, owned);
    // سقف السوق اليومي + سقف المنح العام: لا نستهلك بضاعة لن تُدفع
    const marketLeft = MARKET_DAILY_CAP - s.soldToday;
    if (marketLeft <= 0) return { ok: false, error: `🏪 بلغت سقف بيع اليوم (${MARKET_DAILY_CAP} مون) — عد غداً، بضاعتك محفوظة.` };
    qty = Math.min(qty, Math.floor(marketLeft / item.sell));
    if (qty < 1) return { ok: false, error: `🏪 تبقّى من سقف اليوم ${marketLeft} مون فقط، وسعر ${item.name} ${item.sell} — بِع شيئاً أرخص أو عد غداً.` };
    const total = qty * item.sell;
    const sam = user.samurai || {};
    const utcDay = new Date(now).toISOString().slice(0, 10); // يطابق todayKey في samurai.js
    const grantLeft = sam.dailyBonusDay === utcDay ? Math.max(0, 1500 - (Number(sam.dailyBonusCookies) || 0)) : 1500;
    if (grantLeft < total) return { ok: false, error: "🏪 بلغت سقف مكافآت المون العام اليوم — بضاعتك محفوظة، بِع غداً." };
    s.inv[id] -= qty;
    s.soldToday += total;
    s.txnCounter += 1;
    const grant = grantReward(jid, {
      xp: 2, cookies: total, source: "rpg:market-sell",
      applyXpBoost: false, applyVipBonus: false,
      eventId: `rpg:sell:${jid}:${s.txnCounter}`, now,
    });
    if (grant.cookiesAdded < total) { // احتياط: ردّ الفرق بضاعةً إن قُصّ المنح
      const refundQty = Math.floor((total - grant.cookiesAdded) / item.sell);
      if (refundQty > 0) { addItem(s, id, refundQty); s.soldToday -= refundQty * item.sell; qty -= refundQty; }
    }
    s.stats.soldMon = (s.stats.soldMon || 0) + grant.cookiesAdded;
    markDone(s, eventId); touch();
    return { ok: true, item, qty, total: grant.cookiesAdded, soldToday: s.soldToday, cap: MARKET_DAILY_CAP, balance: getBalance(user) };
  });
}

/* ---------------- التأمل ---------------- */
export async function meditate(jid, { now = Date.now(), eventId = null } = {}) {
  return locked(jid, () => {
    const ctx = ensureLife(jid, now); if (!ctx) return { ok: false, error: "مستخدم غير معروف" };
    const { s } = ctx;
    if (duplicate(s, eventId)) return { ok: true, duplicate: true };
    const left = cooldownLeft(s, "meditate", now);
    if (left) return { ok: false, error: `🧘 تأملت مؤخراً — الجلسة القادمة بعد ${formatWait(left)}.` };
    if (s.energy >= ENERGY_MAX) return { ok: false, error: "🧘 طاقتك ممتلئة — التأمل يفيد عند التعب." };
    s.energy = Math.min(ENERGY_MAX, s.energy + 25);
    if (s.pet) s.pet.happiness = Math.min(100, s.pet.happiness + 5);
    s.cooldowns.meditate = now;
    markDone(s, eventId); touch();
    return { ok: true, energy: s.energy };
  });
}
