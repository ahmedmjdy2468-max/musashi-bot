/**
 * ⚔️ MUSASHI BOT · lib/clanwars/engine.js
 * محرك قتالات العشائر (طبقة حرب فوق عشائر core/samurai.js القائمة — لا يكرّر
 * العضوية: الهوية/الأعضاء من global.db.clans، وحالة الحرب هنا في سجلّ مستقل
 * قابل للحفظ JSON تحت global.db.clanWarsWeb).
 *
 * - خادم-سلطة بالكامل: الضرر/العشوائية/الجوائز تُحسب هنا فقط (RNG حتمي
 *   مبذور بمعرّف الحرب ورقم الجولة — لا مدخل من العميل يؤثر في النتيجة).
 * - كل عملية مُغيِّرة تقبل idempotencyKey (مقيّد بالفاعل+العملية) فلا تتكرر
 *   الجوائز/الخصومات عند إعادة الإرسال.
 * - العملة عبر محوّل محقون {getBalance, spend, earn} (في البوت: core/economy.js).
 * - الإشعارات عبر callback محقون onEvent(event) — المحرك لا يعرف واتساب.
 */
export const SKILLS = {
  slash:  { id: "slash",  name: "ضربة كاتانا", icon: "🗡️", energy: 20, cooldownMs: 30_000,  power: 1.0,  crit: 0.12 },
  arrow:  { id: "arrow",  name: "وابل سهام",   icon: "🏹", energy: 15, cooldownMs: 20_000,  power: 0.75, crit: 0.18 },
  fire:   { id: "fire",   name: "نار التنين",  icon: "🔥", energy: 40, cooldownMs: 90_000,  power: 1.9,  crit: 0.08 },
  shield: { id: "shield", name: "درع الراية",  icon: "🛡️", energy: 25, cooldownMs: 120_000, power: 0,    shield: 0.35 },
  heal:   { id: "heal",   name: "علاج المعبد", icon: "💚", energy: 30, cooldownMs: 120_000, power: 0,    heal: 0.10 },
};
export const WEAPONS = {
  wooden: { id: "wooden", name: "سيف خشبي", atk: 0,  cost: 0 },
  iron:   { id: "iron",   name: "كاتانا حديد", atk: 8,  cost: 800 },
  steel:  { id: "steel",  name: "كاتانا فولاذ", atk: 18, cost: 2500 },
  dragon: { id: "dragon", name: "نصل التنين", atk: 34, cost: 7000 },
};
export const ARMORS = {
  cloth:  { id: "cloth",  name: "ثوب قماش", def: 0,  cost: 0 },
  leather:{ id: "leather",name: "درع جلد", def: 6,  cost: 600 },
  plate:  { id: "plate",  name: "درع صفائح", def: 14, cost: 2200 },
  shogun: { id: "shogun", name: "درع الشوغون", def: 26, cost: 6500 },
};
export const BUILDINGS = {
  banner: { id: "banner", name: "راية الحرب", icon: "🚩", desc: "+4% ضرر لكل مستوى", baseCost: 1500, max: 10 },
  fort:   { id: "fort",   name: "الحصن",      icon: "🏯", desc: "+8% صحة قصوى لكل مستوى", baseCost: 2000, max: 10 },
  vault:  { id: "vault",  name: "الخزنة",     icon: "🏦", desc: "يرفع سقف الخزنة", baseCost: 1200, max: 10 },
  temple: { id: "temple", name: "معبد الطاقة", icon: "⛩️", desc: "+10% تجدد طاقة لكل مستوى", baseCost: 1200, max: 10 },
};
export const WAR_DURATION_MS = 60 * 60 * 1000;          // ساعة حرب
export const CHALLENGE_TTL_MS = 48 * 60 * 60 * 1000;
export const PAIR_COOLDOWN_MS = 6 * 60 * 60 * 1000;     // بين نفس العشيرتين
export const MAX_ENERGY = 100;
export const ENERGY_REGEN_PER_MIN = 4;
export const DONATE_DAILY_CAP = 5000;
export const WIN_TREASURY_LOOT_RATE = 0.10;             // 10% من خزنة الخاسر بسقف
export const WIN_TREASURY_LOOT_CAP = 3000;
export const WIN_COOKIE_POOL = 1200;                    // تُقسّم على المشاركين
export const LOSS_COOKIE_POOL = 300;
/* مكافحة الطباعة (B2): لا رسم دخول (يكسر عشائر بخزنة فارغة وواجهات قائمة) —
   بدلًا منه سقوف يومية صلبة + حرب متزامنة واحدة لكل عشيرة، فيبقى أقصى ما
   يُطبع لعشيرة في اليوم 1500 مون و100 نقطة موسم مهما تعددت الخصوم. */
export const MAX_CONCURRENT_WARS_PER_CLAN = 1;
export const MAX_PENDING_CHALLENGES_PER_CLAN = 3;
export const DAILY_WAR_COOKIE_CAP_PER_CLAN = WIN_COOKIE_POOL + LOSS_COOKIE_POOL; // 1500
export const DAILY_WAR_COOKIE_CAP_PER_PLAYER = WIN_COOKIE_POOL;                  // 1200
export const DAILY_SEASON_POINTS_CAP_PER_CLAN = 100;
export const DAILY_LOOT_CAP_PER_CLAN = WIN_TREASURY_LOOT_CAP;                    // 3000
const MAX_LOG = 200, MAX_IDEM = 500, IDEM_TTL_MS = 24 * 3600 * 1000;

export function emptyState() {
  return { clans: {}, wars: {}, challenges: {}, idem: {}, log: [], season: null, seasonsArchive: [], rewardCaps: {} };
}
/** صيغة JID واتساب حقيقية فقط: رقم (مع جهاز اختياري) على نطاق معروف.
 *  سلسلة آمنة المفتاح ليست هوية — "evil" أو "leader-a@..." لا تُحارَب ولا تُدفع. */
export const isValidJid = (v) => typeof v === "string" && /^\d{5,20}(:\d{1,3})?@(s\.whatsapp\.net|lid|c\.us)$/.test(v);
function hashSeed(str) { let h = 2166136261; for (const c of String(str)) { h ^= c.codePointAt(0); h = Math.imul(h, 16777619); } return h >>> 0; }
function rng(seedStr) { let a = hashSeed(seedStr); return () => { a |= 0; a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
const clean = (v, n = 40) => String(v ?? "").replace(/[\u0000-\u001f<>]/g, "").trim().slice(0, n);
const clampInt = (v, lo, hi) => Math.max(lo, Math.min(hi, Math.floor(Number(v) || 0)));
/* أمان المفاتيح: __proto__/constructor/prototype لا تصلح معرّفات أبدًا —
   كتابتها في قاموس عادي تلوّث النموذج أو تُرجع دوال موروثة تُفسد الخزنة/الحرب. */
export const DANGEROUS_KEYS = new Set(["__proto__", "constructor", "prototype"]);
export const isSafeKey = (v) => typeof v === "string" && v.length > 0 && v.length <= 120 && !DANGEROUS_KEYS.has(v);
const isPlainObject = (v) => Boolean(v) && typeof v === "object" && !Array.isArray(v);
/** بحث في كتالوج/قاموس بمفتاح خاص فقط — لا قيم موروثة من النموذج. */
const own = (obj, key) => (isPlainObject(obj) && isSafeKey(key) && Object.prototype.hasOwnProperty.call(obj, key) ? obj[key] : undefined);
/** مبلغ/عدد مدخل من العميل: رقم صحيح موجب فقط (لا نص/كسري/بوليان/مصفوفة). */
export const isPositiveInt = (v) => typeof v === "number" && Number.isSafeInteger(v) && v > 0;
/** إصلاح رقم مخزّن: عدد منتهٍ أو نص رقمي صريح فقط، وإلا القيمة الاحتياطية — لا NaN أبدًا. */
function storedInt(v, fallback = 0, lo = 0, hi = Number.MAX_SAFE_INTEGER) {
  let n = null;
  if (typeof v === "number" && Number.isFinite(v)) n = Math.trunc(v);
  else if (typeof v === "string" && /^-?\d+$/.test(v.trim())) n = Number(v.trim());
  if (n === null || !Number.isSafeInteger(n)) return fallback;
  return Math.max(lo, Math.min(hi, n));
}
const safeMembers = (arr) => [...new Set((Array.isArray(arr) ? arr : []).filter((j) => isSafeKey(j)))];
/** اسم عرض آمن: لا رقم هاتف ولا معرّف — الاسم الحقيقي أو «عضو». */
function safeDisplayName(raw) {
  const name = clean(raw, 32);
  if (!name || name.includes("@") || /^\+?[\d\s()-]{6,}$/.test(name)) return "عضو";
  return name;
}
function safeAvatar(raw) {
  const url = typeof raw === "string" ? raw.trim() : "";
  return /^https:\/\/[^\s"'<>]{1,500}$/.test(url) ? url : null;
}
export const seasonIdOf = (now) => { const d = new Date(now); return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}`; };

export class ClanWarsEngine {
  /** @param {{state?:object, currency:object, onEvent?:Function, persist?:Function, profileProvider?:Function,
   *           identityAliases?:object|Map, identityResolver?:Function}} opts
   *  identityAliases/identityResolver: مصدر موثّق فقط لربط صيغ هوية الشخص نفسه
   *  (مثال: {"123@lid":"9665...@s.whatsapp.net"}). بلا مصدر موثّق لا يُخمَّن أي
   *  ربط بين lid ورقم هاتف أبدًا (توحيد الهوية الكامل #92 موقوف). */
  constructor({ state = emptyState(), currency, onEvent = () => {}, persist = () => {}, combatProvider = null, profileProvider = null, identityAliases = null, identityResolver = null } = {}) {
    if (!currency?.spend || !currency?.earn || !currency?.getBalance) throw new Error("currency adapter required");
    this.s = isPlainObject(state) ? state : emptyState();
    this.currency = currency; this.onEvent = onEvent; this.persist = persist;
    this.combatProvider = combatProvider; this.profileProvider = profileProvider;
    this.identityAliases = identityAliases; this.identityResolver = identityResolver;
    for (const k of ["clans", "wars", "challenges", "idem", "rewardCaps"]) if (!isPlainObject(this.s[k])) this.s[k] = {};
    if (!Array.isArray(this.s.log)) this.s.log = [];
    this.sanitizeState();
  }
  /** تنظيف حالة محمّلة: حذف المفاتيح الخطرة/التالفة وإصلاح كل رقم (خزنة/مبانٍ/صحة) قبل أي استعمال. */
  sanitizeState() {
    for (const dict of [this.s.clans, this.s.wars, this.s.challenges, this.s.idem])
      for (const k of Object.keys(dict)) if (!isSafeKey(k) || !isPlainObject(dict[k])) delete dict[k];
    for (const [id, c] of Object.entries(this.s.clans)) this.repairClan(c, id);
    // عضوية واحدة (B3): حالة محمّلة بعضوية مزدوجة — أول عشيرة تحتفظ بالعضو
    // وتُحذف عضويته من الباقي، فلا يجمع شخص من عشيرتين ولا يقاتل لنفسه.
    const seenMembers = new Set();
    for (const c of Object.values(this.s.clans)) {
      c.members = c.members.filter((jid) => { const canon = this.canonicalJid(jid); if (seenMembers.has(canon)) return false; seenMembers.add(canon); return true; });
      c.officers = (c.officers || []).filter((j) => c.members.includes(j));
    }
    // سقوف المكافآت اليومية: أرقام سليمة فقط، وأيام قديمة تُحذف عند أول استعمال
    for (const [day, bucket] of Object.entries(this.s.rewardCaps)) {
      if (!/^\d{4}-\d{2}-\d{2}$/.test(day) || !isPlainObject(bucket)) { delete this.s.rewardCaps[day]; continue; }
      for (const kind of ["players", "clans"]) {
        if (!isPlainObject(bucket[kind])) bucket[kind] = {};
        for (const [k, v] of Object.entries(bucket[kind])) {
          if (!isSafeKey(k) || !isPlainObject(v)) { delete bucket[kind][k]; continue; }
          v.cookies = storedInt(v.cookies, 0); v.seasonPoints = storedInt(v.seasonPoints, 0); v.loot = storedInt(v.loot, 0);
        }
      }
    }
    for (const w of Object.values(this.s.wars)) {
      w.round = storedInt(w.round, 0);
      for (const dictKey of ["hp", "maxHp", "shieldUntil", "fighters"]) {
        if (!isPlainObject(w[dictKey])) w[dictKey] = {};
        for (const k of Object.keys(w[dictKey])) if (!isSafeKey(k)) delete w[dictKey][k];
      }
      for (const cid of [w.aId, w.bId]) if (isSafeKey(cid)) {
        w.maxHp[cid] = Math.max(1, storedInt(w.maxHp[cid], 1));
        w.hp[cid] = storedInt(w.hp[cid], w.maxHp[cid], 0, w.maxHp[cid]);
      }
      if (!Array.isArray(w.events)) w.events = [];
      if (isPlainObject(w.settlement)) {
        if (!["paying", "done", "cancelled"].includes(w.settlement.status)) w.settlement.status = "done";
        if (!Array.isArray(w.settlement.entries)) w.settlement.entries = [];
        w.settlement.entries = w.settlement.entries.filter((e) => isPlainObject(e) && isValidJid(e.jid)
          && isPositiveInt(e.amount) && typeof e.key === "string" && e.key.length <= 200
          && ["pending", "paying", "paid", "failed"].includes(e.status));
        if (!Array.isArray(w.settlement.unpaid)) w.settlement.unpaid = [];
        if (!isPlainObject(w.settlement.eligible)) w.settlement.eligible = {};
      }
      for (const f of Object.values(w.fighters)) if (isPlainObject(f)) {
        f.energy = storedInt(f.energy, MAX_ENERGY, 0, MAX_ENERGY);
        f.damage = storedInt(f.damage, 0); f.attacks = storedInt(f.attacks, 0);
        if (!isPlainObject(f.cooldowns)) f.cooldowns = {};
      }
    }
    this.s.log = this.s.log.filter(isPlainObject).slice(-MAX_LOG);
  }
  repairClan(c, id = c?.id) {
    c.id = id; c.name = clean(c.name, 28) || "عشيرة";
    c.members = safeMembers(c.members);
    c.leader = isSafeKey(c.leader) ? c.leader : (c.members[0] || null);
    c.officers = safeMembers(c.officers).filter((j) => c.members.includes(j) && j !== c.leader);
    c.treasury = storedInt(c.treasury, 0);
    c.rating = storedInt(c.rating, 1000, 100, 100000);
    c.wins = storedInt(c.wins, 0); c.losses = storedInt(c.losses, 0); c.draws = storedInt(c.draws, 0);
    c.seasonPoints = storedInt(c.seasonPoints, 0);
    c.prizeCredit = storedInt(c.prizeCredit, 0); // فائض جائزة موسم فوق سقف الخزنة — يُرحَّل لا يضيع
    if (!isPlainObject(c.buildings)) c.buildings = {};
    for (const [bid, b] of Object.entries(BUILDINGS)) c.buildings[bid] = storedInt(c.buildings[bid], 0, 0, b.max);
    for (const k of Object.keys(c.buildings)) if (!own(BUILDINGS, k)) delete c.buildings[k];
    if (!isPlainObject(c.loadouts)) c.loadouts = {};
    for (const [jid, lo] of Object.entries(c.loadouts)) {
      if (!isSafeKey(jid) || !isPlainObject(lo)) { delete c.loadouts[jid]; continue; }
      lo.weapon = own(WEAPONS, lo.weapon) ? lo.weapon : "wooden";
      lo.armor = own(ARMORS, lo.armor) ? lo.armor : "cloth";
    }
    if (isPlainObject(c.donations)) {
      for (const [k, v] of Object.entries(c.donations)) {
        if (DANGEROUS_KEYS.has(k)) { delete c.donations[k]; continue; }
        c.donations[k] = storedInt(v, 0, 0, DONATE_DAILY_CAP);
      }
    }
    return c;
  }
  /** ملف عرض عضو: اسم/صورة فقط — لا يُرجع الرقم أبدًا مهما أعاد المزوّد. */
  profileOf(jid) {
    let p = null;
    try { p = this.profileProvider?.(jid) || null; } catch { p = null; }
    return { name: safeDisplayName(p?.name), avatar: safeAvatar(p?.avatar) };
  }
  /** يحفظ ويُرجع النجاح: مسارات الدفع يجب أن تتوقف إن فشل الحفظ (B4) —
   *  ابتلاع الخطأ بصمت كان يسمح بـ earn بلا سجل محفوظ ثم دفع مكرر بعد انهيار. */
  save() { try { this.persist(this.s); return true; } catch { return false; } }
  /** الهوية القانونية عبر مصدر موثّق فقط (opts) — بلا أي تخمين lid↔PN. */
  canonicalJid(jid) {
    if (typeof jid !== "string") return jid;
    let cur = jid;
    for (let hop = 0; hop < 5; hop++) {
      let next = null;
      try { next = this.identityResolver?.(cur) || null; } catch { next = null; }
      if (!next && this.identityAliases) {
        next = this.identityAliases instanceof Map ? this.identityAliases.get(cur) : own(this.identityAliases, cur);
      }
      if (!isValidJid(next) || next === cur) break;
      cur = next;
    }
    return cur;
  }
  /** عشيرة شبح: لا عضو بصيغة JID حقيقية، أو القائد ليس عضوًا (تعريف موحّد مع core).
   *  الشبح لا يُتحدى ولا يُسوّى ماليًا ولا يأخذ خانة جائزة موسم. */
  isGhostClan(clan) {
    if (!clan) return true;
    const members = (Array.isArray(clan.members) ? clan.members : []).map((j) => this.canonicalJid(j)).filter(isValidJid);
    return !members.length || !members.includes(this.canonicalJid(clan.leader));
  }
  dayKey(now) { return new Date(now).toISOString().slice(0, 10); }
  capsBucket(now) {
    const day = this.dayKey(now);
    for (const d of Object.keys(this.s.rewardCaps)) if (d < day) delete this.s.rewardCaps[d];
    if (!isPlainObject(this.s.rewardCaps[day])) this.s.rewardCaps[day] = { players: {}, clans: {} };
    return this.s.rewardCaps[day];
  }
  capUsed(bucket, kind, key) {
    if (!isPlainObject(bucket[kind][key])) bucket[kind][key] = { cookies: 0, seasonPoints: 0, loot: 0 };
    return bucket[kind][key];
  }
  emit(type, data) { try { this.onEvent({ type, at: Date.now(), ...data }); } catch {} }
  log(entry) { this.s.log.push({ at: Date.now(), ...entry }); if (this.s.log.length > MAX_LOG) this.s.log = this.s.log.slice(-MAX_LOG); }

  /* ---------- سجل العشائر (مزامنة من عشائر البوت أو إنشاء مستقل للمعاينة) ---------- */
  syncClan({ id, name, leader, members } = {}) {
    if (!isSafeKey(id) || !clean(name, 28)) return null; // معرّف خطر/شاذ: رفض لا تلوث
    // توحيد عبر المصدر الموثّق فقط: عضو lid وقائد PN للشخص نفسه يصبحان هوية
    // واحدة إن وُثّق الربط، وبدونه يبقيان منفصلين (لا تخمين — #92 موقوف).
    const canonMembers = [...new Set(safeMembers(members).map((j) => this.canonicalJid(j)))];
    const canonLeader = isSafeKey(leader) ? this.canonicalJid(leader) : null;
    let c = own(this.s.clans, id);
    if (!c) {
      c = this.s.clans[id] = {
        id, name: clean(name, 28), leader: canonLeader, members: canonMembers,
        officers: [], treasury: 0, rating: 1000, wins: 0, losses: 0, draws: 0,
        seasonPoints: 0, prizeCredit: 0, seasonId: seasonIdOf(Date.now()),
        buildings: { banner: 0, fort: 0, vault: 0, temple: 0 },
        loadouts: {}, createdAt: Date.now(), lastWarAt: 0,
      };
    } else { // الهوية/العضوية سلطة خارجية (samurai) — نحدّثها فقط، ونصلح الأرقام التالفة
      c.name = clean(name, 28); c.leader = canonLeader || c.leader; c.members = canonMembers;
      this.repairClan(c, id);
    }
    // عضوية واحدة (B3): المزامنة الأحدث سلطة — يُحذف هؤلاء الأعضاء من أي
    // عشيرة أخرى (عضوية/ضباط). إن كان أحدهم قائد عشيرة أخرى تصبح تلك شبحًا
    // (قائد ليس عضوًا) حتى تُزامَن من جديد، فلا تُكافأ في الأثناء.
    const memberSet = new Set(canonMembers);
    for (const other of Object.values(this.s.clans)) {
      if (other === c) continue;
      other.members = (other.members || []).filter((j) => !memberSet.has(this.canonicalJid(j)));
      other.officers = (other.officers || []).filter((j) => other.members.includes(j));
    }
    return c;
  }
  createClan(rawJid, name, { now = Date.now() } = {}) { // وضع مستقل (معاينة/اختبار) — في البوت يُستخدم samurai.createClan ثم syncClan
    const jid = this.canonicalJid(rawJid);
    if (!isValidJid(jid)) return { ok: false, error: "معرّف مستخدم غير صالح." };
    const n = clean(name, 28);
    if (n.length < 2) return { ok: false, error: "اسم العشيرة قصير." };
    if (this.clanOf(jid)) return { ok: false, error: "أنت في عشيرة بالفعل." };
    if (Object.values(this.s.clans).some((c) => c.name === n)) return { ok: false, error: "الاسم مستخدم." };
    const id = `cw_${now.toString(36)}_${hashSeed(n + jid).toString(36)}`;
    const clan = this.syncClan({ id, name: n, leader: jid, members: [jid] });
    this.save(); return { ok: true, clan: this.clanView(clan, jid) };
  }
  joinClan(rawJid, query) {
    const jid = this.canonicalJid(rawJid);
    if (!isValidJid(jid)) return { ok: false, error: "معرّف مستخدم غير صالح." };
    if (this.clanOf(jid)) return { ok: false, error: "أنت في عشيرة بالفعل." };
    const clan = this.findClan(query);
    if (!clan) return { ok: false, error: "لا توجد عشيرة بهذا الاسم." };
    if (clan.members.length >= 30) return { ok: false, error: "العشيرة ممتلئة." };
    clan.members.push(jid); this.save();
    return { ok: true, clan: this.clanView(clan, jid) };
  }
  findClan(q) { if (typeof q !== "string") return null; const raw = clean(q, 60); return own(this.s.clans, raw) || Object.values(this.s.clans).find((c) => c.name === raw) || null; }
  clanOf(rawJid) {
    const jid = this.canonicalJid(rawJid);
    if (!isSafeKey(jid)) return null;
    return Object.values(this.s.clans).find((c) => (c.members || []).some((m) => this.canonicalJid(m) === jid)) || null;
  }
  roleOf(clan, rawJid) {
    if (!clan) return null;
    const jid = this.canonicalJid(rawJid);
    const isMember = (clan.members || []).some((m) => this.canonicalJid(m) === jid);
    if (!isMember) return null; // قائد ليس عضوًا = شبح، لا دور ولا قيادة
    return this.canonicalJid(clan.leader) === jid ? "leader"
      : (clan.officers || []).some((m) => this.canonicalJid(m) === jid) ? "officer" : "member";
  }
  canCommand(clan, jid) { const r = this.roleOf(clan, jid); return r === "leader" || r === "officer"; }
  treasuryCap(clan) { return 20000 + storedInt(clan?.buildings?.vault, 0, 0, BUILDINGS.vault.max) * 20000; }
  maxHp(clan) { const roster = Math.min(clan.members.length, 15); return Math.round((800 + roster * 220) * (1 + 0.08 * storedInt(clan.buildings?.fort, 0, 0, BUILDINGS.fort.max))); }
  /** قوة متوازنة: جذر تربيعي يمنع سحق العشائر الصغيرة، وسقف للترقيات. */
  power(clan) { const lvls = Object.keys(BUILDINGS).reduce((a, k) => a + storedInt(clan.buildings?.[k], 0, 0, BUILDINGS[k].max), 0); return Math.round(Math.sqrt(Math.min(clan.members.length, 15)) * 100 + storedInt(clan.rating, 1000, 100) / 10 + lvls * 15); }

  setOfficer(rawLeaderJid, rawTargetJid, promote = true) {
    const leaderJid = this.canonicalJid(rawLeaderJid), targetJid = this.canonicalJid(rawTargetJid);
    const clan = this.clanOf(leaderJid);
    if (!clan || this.canonicalJid(clan.leader) !== leaderJid) return { ok: false, error: "القائد فقط يدير الأدوار." };
    if (!clan.members.some((m) => this.canonicalJid(m) === targetJid) || targetJid === leaderJid) return { ok: false, error: "الهدف ليس عضوًا عاديًا." };
    clan.officers ??= [];
    if (promote && !clan.officers.includes(targetJid)) clan.officers.push(targetJid);
    if (!promote) clan.officers = clan.officers.filter((j) => j !== targetJid);
    this.save(); this.emit("role", { clanId: clan.id, targetJid, promote });
    return { ok: true, role: this.roleOf(clan, targetJid) };
  }

  /* ---------- منع التكرار ---------- */
  idem(actor, op, key, fn, now = Date.now()) {
    if (!key) return fn();
    const k = `${actor}|${op}|${clean(key, 80)}`;
    const prev = own(this.s.idem, k);
    if (prev && isPlainObject(prev.result) && now - storedInt(prev.at, 0) < IDEM_TTL_MS) return { ...structuredClone(prev.result), duplicate: true };
    const result = fn();
    if (result?.ok) { // لا نخزّن الفشل — إعادة المحاولة بعد إصلاح السبب مشروعة
      this.s.idem[k] = { at: now, result: structuredClone(result) };
      const keys = Object.keys(this.s.idem);
      if (keys.length > MAX_IDEM) for (const old of keys.slice(0, keys.length - MAX_IDEM)) delete this.s.idem[old];
      this.save();
    }
    return result;
  }

  /* ---------- الخزنة والتبرعات والترقيات والتجهيز ---------- */
  donate(rawJid, amount, { idempotencyKey, now = Date.now() } = {}) {
    const jid = this.canonicalJid(rawJid);
    return this.idem(jid, "donate", idempotencyKey, () => {
      const clan = this.clanOf(jid); if (!clan) return { ok: false, error: "لست في عشيرة." };
      if (!isPositiveInt(amount)) return { ok: false, error: "مبلغ غير صالح — عدد صحيح موجب فقط." };
      const amt = amount;
      this.repairClan(clan, clan.id);
      if (!isPlainObject(clan.donations)) clan.donations = {};
      const day = new Date(now).toISOString().slice(0, 10);
      const used = storedInt(clan.donations[`${jid}|${day}`], 0, 0, DONATE_DAILY_CAP);
      if (used + amt > DONATE_DAILY_CAP) return { ok: false, error: `سقف التبرع اليومي ${DONATE_DAILY_CAP} مون.` };
      if (clan.treasury + amt > this.treasuryCap(clan)) return { ok: false, error: "الخزنة ممتلئة — رقِّ مبنى الخزنة." };
      const paid = this.currency.spend(jid, amt, { type: "clan_donate", note: clan.name });
      if (!paid.ok) return { ok: false, error: paid.error || "رصيد غير كافٍ." };
      clan.treasury += amt; clan.donations[`${jid}|${day}`] = used + amt;
      this.log({ kind: "donate", clanId: clan.id, clanName: clan.name, actor: jid, amount: amt });
      this.save(); this.emit("donate", { clanId: clan.id, jid, amount: amt });
      return { ok: true, amount: amt, treasury: clan.treasury, balance: paid.balance };
    }, now);
  }
  upgrade(rawJid, buildingId, { idempotencyKey } = {}) {
    const jid = this.canonicalJid(rawJid);
    return this.idem(jid, "upgrade", idempotencyKey, () => {
      const clan = this.clanOf(jid); if (!clan) return { ok: false, error: "لست في عشيرة." };
      if (!this.canCommand(clan, jid)) return { ok: false, error: "القائد أو الضباط فقط يرقّون المباني." };
      const b = own(BUILDINGS, buildingId); if (!b) return { ok: false, error: "مبنى غير معروف." };
      this.repairClan(clan, clan.id);
      const lvl = clan.buildings[buildingId] || 0;
      if (lvl >= b.max) return { ok: false, error: "بلغ المبنى أقصى مستوى." };
      const cost = Math.round(b.baseCost * Math.pow(1.6, lvl));
      if (clan.treasury < cost) return { ok: false, error: `تحتاج الخزنة ${cost} مون.` };
      clan.treasury -= cost; clan.buildings[buildingId] = lvl + 1;
      this.log({ kind: "upgrade", clanId: clan.id, clanName: clan.name, actor: jid, building: buildingId, level: lvl + 1, cost });
      this.save(); this.emit("upgrade", { clanId: clan.id, building: buildingId, level: lvl + 1 });
      return { ok: true, building: buildingId, level: lvl + 1, cost, treasury: clan.treasury };
    });
  }
  buyGear(rawJid, kind, itemId, { idempotencyKey } = {}) {
    const jid = this.canonicalJid(rawJid);
    return this.idem(jid, "gear", idempotencyKey, () => {
      const clan = this.clanOf(jid); if (!clan) return { ok: false, error: "لست في عشيرة." };
      const catalog = kind === "weapon" ? WEAPONS : kind === "armor" ? ARMORS : null;
      const item = catalog ? own(catalog, itemId) : undefined; if (!item || !(item.cost === 0 || isPositiveInt(item.cost))) return { ok: false, error: "قطعة غير معروفة." };
      this.repairClan(clan, clan.id);
      const lo = (clan.loadouts[jid] ??= { weapon: "wooden", armor: "cloth" });
      if (lo[kind] === itemId) return { ok: false, error: "مجهّزة بالفعل." };
      if (item.cost > 0) { const paid = this.currency.spend(jid, item.cost, { type: "clan_gear", note: item.name }); if (!paid.ok) return { ok: false, error: paid.error || "رصيد غير كافٍ." }; }
      lo[kind] = itemId; this.save();
      return { ok: true, kind, item: itemId, cost: item.cost };
    });
  }

  /* ---------- التحديات والجدولة ---------- */
  /** حروب مجدولة/نشطة لعشيرة (حد التزامن B2). */
  concurrentWars(clanId) {
    return Object.values(this.s.wars).filter((w) => ["scheduled", "active"].includes(w.status) && (w.aId === clanId || w.bId === clanId));
  }
  sweep(now = Date.now()) {
    for (const ch of Object.values(this.s.challenges))
      if (ch.status === "pending" && now >= ch.expiresAt) ch.status = "expired";
    for (const w of Object.values(this.s.wars)) {
      // استئناف دفعات معلّقة بعد انهيار/فشل حفظ (B4): سجل الدفعات يمنع التكرار
      if (w.status === "finished" && w.settlement?.status === "paying") { this.finishWar(w, now, w.finishReason || "time"); continue; }
      if (w.status === "scheduled" && now >= w.startsAt) {
        // إعادة فحص الشبح عند البدء (B1): عشيرة أُفرغت أثناء الجدولة لا تبدأ حربًا
        const a = own(this.s.clans, w.aId), b = own(this.s.clans, w.bId);
        if (!a || !b || this.isGhostClan(a) || this.isGhostClan(b)) { this.cancelWar(w, now, "ghost_clan"); continue; }
        w.status = "active"; this.emit("war_start", { warId: w.id });
      }
      if (w.status === "active" && now >= w.endsAt) this.finishWar(w, now, "time");
    }
    this.rollSeason(now);
  }
  /** إلغاء حرب بلا أي تسوية مالية: لا غنيمة ولا نقاط ولا أحواض ولا Elo. */
  cancelWar(war, now = Date.now(), reason = "ghost_clan") {
    if (["finished", "cancelled"].includes(war.status)) return war.result || null;
    war.status = "cancelled"; war.finishedAt = now; war.finishReason = reason;
    war.settlement = { v: 1, status: "cancelled", reason, entries: [] };
    war.result = { winnerId: null, winnerName: null, loot: 0, payouts: [], reason, cancelled: true };
    const a = own(this.s.clans, war.aId), b = own(this.s.clans, war.bId);
    if (a) a.lastWarAt = now;
    if (b) b.lastWarAt = now;
    this.log({ kind: "war_end", warId: war.id, aId: war.aId, bId: war.bId, text: "👻 أُلغيت الحرب — عشيرة بلا أعضاء حقيقيين، بلا مكافآت." });
    this.save();
    this.emit("war_cancelled", { warId: war.id, reason, notify: [a?.leader, b?.leader].filter(Boolean) });
    return war.result;
  }
  challenge(rawJid, targetQuery, { startsInMs = 0, idempotencyKey, now = Date.now() } = {}) {
    const jid = this.canonicalJid(rawJid);
    return this.idem(jid, "challenge", idempotencyKey, () => {
      this.sweep(now);
      const from = this.clanOf(jid); if (!from) return { ok: false, error: "لست في عشيرة." };
      if (!this.canCommand(from, jid)) return { ok: false, error: "القائد أو الضباط فقط يعلنون التحدي." };
      if (!(startsInMs === 0 || isPositiveInt(startsInMs))) return { ok: false, error: "موعد بدء غير صالح." };
      const to = this.findClan(targetQuery);
      if (!to) return { ok: false, error: "لا توجد عشيرة بهذا الاسم." };
      if (to.id === from.id) return { ok: false, error: "لا تتحدى عشيرتك." };
      this.repairClan(from, from.id); this.repairClan(to, to.id);
      if (this.isGhostClan(from) || this.isGhostClan(to)) return { ok: false, error: "عشيرة بلا أعضاء حقيقيين لا تُحارَب ولا تُكافَأ — اختر عشيرة نشطة." };
      if (this.concurrentWars(from.id).length >= MAX_CONCURRENT_WARS_PER_CLAN
        || this.concurrentWars(to.id).length >= MAX_CONCURRENT_WARS_PER_CLAN)
        return { ok: false, error: "إحدى العشيرتين في حرب قائمة بالفعل — حرب واحدة متزامنة لكل عشيرة." };
      const pendingOf = (cid) => Object.values(this.s.challenges).filter((c) => c.status === "pending" && (c.fromId === cid || c.toId === cid)).length;
      if (pendingOf(from.id) >= MAX_PENDING_CHALLENGES_PER_CLAN || pendingOf(to.id) >= MAX_PENDING_CHALLENGES_PER_CLAN)
        return { ok: false, error: "تحديات معلّقة كثيرة لإحدى العشيرتين — انتظر حسم بعضها." };
      if (Math.abs(from.rating - to.rating) > 600) return { ok: false, error: "فارق التصنيف كبير — اختر خصمًا أقرب لمستواك (موازنة عادلة)." };
      const pair = [from.id, to.id].sort().join("|");
      const clash = Object.values(this.s.challenges).some((c) => c.status === "pending" && [c.fromId, c.toId].sort().join("|") === pair)
        || Object.values(this.s.wars).some((w) => ["scheduled", "active"].includes(w.status) && [w.aId, w.bId].sort().join("|") === pair);
      if (clash) return { ok: false, error: "يوجد تحدٍّ/حرب قائمة بين العشيرتين." };
      const recent = Object.values(this.s.wars).filter((w) => ["finished", "cancelled"].includes(w.status) && [w.aId, w.bId].sort().join("|") === pair)
        .sort((a, b) => b.finishedAt - a.finishedAt)[0];
      if (recent && now - recent.finishedAt < PAIR_COOLDOWN_MS) return { ok: false, error: "هدنة بين العشيرتين — انتظر قبل إعادة التحدي." };
      const delay = clampInt(startsInMs, 0, 7 * 24 * 3600 * 1000);
      const id = `ch_${now.toString(36)}_${hashSeed(pair + now).toString(36)}`;
      const ch = { id, fromId: from.id, fromName: from.name, toId: to.id, toName: to.name, by: jid, at: now, expiresAt: now + CHALLENGE_TTL_MS, startsInMs: delay, status: "pending" };
      this.s.challenges[id] = ch; this.save();
      this.emit("challenge", { challengeId: id, fromId: from.id, toId: to.id, notify: [to.leader, ...(to.officers || [])] });
      return { ok: true, challenge: this.challengeView(ch) };
    }, now);
  }
  respondChallenge(rawJid, accept, { idempotencyKey, now = Date.now() } = {}) {
    const jid = this.canonicalJid(rawJid);
    return this.idem(jid, accept ? "accept" : "decline", idempotencyKey, () => {
      this.sweep(now);
      const clan = this.clanOf(jid); if (!clan) return { ok: false, error: "لست في عشيرة." };
      if (!this.canCommand(clan, jid)) return { ok: false, error: "القائد أو الضباط فقط يردّون على التحدي." };
      const ch = Object.values(this.s.challenges).filter((c) => c.status === "pending" && c.toId === clan.id).sort((a, b) => a.at - b.at)[0];
      if (!ch) return { ok: false, error: "لا تحدٍّ معلّق على عشيرتك." };
      if (!accept) { ch.status = "declined"; this.save(); this.emit("challenge_declined", { challengeId: ch.id }); return { ok: true, challenge: this.challengeView(ch) }; }
      const a = own(this.s.clans, ch.fromId), b = clan;
      if (!a) { ch.status = "cancelled"; this.save(); return { ok: false, error: "العشيرة المتحدّية اختفت." }; }
      this.repairClan(a, a.id); this.repairClan(b, b.id);
      // إعادة فحص عند القبول (B1): شبح ظهر بعد الإعلان يُلغي بلا مكافآت
      if (this.isGhostClan(a) || this.isGhostClan(b)) { ch.status = "cancelled"; this.save(); return { ok: false, error: "عشيرة بلا أعضاء حقيقيين — أُلغي التحدي بلا مكافآت." }; }
      if (this.concurrentWars(a.id).length >= MAX_CONCURRENT_WARS_PER_CLAN
        || this.concurrentWars(b.id).length >= MAX_CONCURRENT_WARS_PER_CLAN) {
        ch.status = "cancelled"; this.save();
        return { ok: false, error: "إحدى العشيرتين في حرب قائمة — أُلغي التحدي (حرب متزامنة واحدة)." };
      }
      ch.status = "accepted";
      const startsAt = now + storedInt(ch.startsInMs, 0, 0, 7 * 24 * 3600 * 1000);
      const war = {
        id: `war_${now.toString(36)}_${hashSeed(ch.id).toString(36)}`, challengeId: ch.id,
        aId: a.id, bId: b.id, aName: a.name, bName: b.name,
        status: startsAt <= now ? "active" : "scheduled", startsAt, endsAt: startsAt + WAR_DURATION_MS,
        hp: { [a.id]: this.maxHp(a), [b.id]: this.maxHp(b) },
        maxHp: { [a.id]: this.maxHp(a), [b.id]: this.maxHp(b) },
        shieldUntil: {}, fighters: {}, round: 0, events: [], createdAt: now,
      };
      this.s.wars[war.id] = war;
      this.log({ kind: "war_start", warId: war.id, aId: a.id, bId: b.id, text: `${a.name} ⚔️ ${b.name}` });
      this.save(); this.emit("war_accepted", { warId: war.id, notify: [a.leader, b.leader] });
      return { ok: true, war: this.warView(war, now, jid) };
    }, now);
  }

  /* ---------- القتال ---------- */
  activeWarFor(clanId, now = Date.now()) {
    this.sweep(now);
    return Object.values(this.s.wars).find((w) => ["scheduled", "active"].includes(w.status) && (w.aId === clanId || w.bId === clanId)) || null;
  }
  /** مكافأة الترسانة (سلاح مجهّز + شخصية غاتشا) بسقوف موازنة صارمة. */
  combatBonus(jid) {
    try {
      const b = this.combatProvider?.(jid) || {};
      const num = (v, hi) => (typeof v === "number" && Number.isFinite(v) ? Math.max(0, Math.min(hi, v)) : 0);
      return { atk: num(b.atk, 60), def: num(b.def, 40), crit: num(b.crit, 0.15),
               weaponName: clean(b.weaponName, 48), charName: clean(b.charName, 48) };
    } catch { return { atk: 0, def: 0, crit: 0, weaponName: "", charName: "" }; }
  }
  fighter(war, clan, jid, now) {
    if (!isPlainObject(war.fighters)) war.fighters = {};
    if (!isPlainObject(own(war.fighters, jid))) war.fighters[jid] = { clanId: clan.id, energy: MAX_ENERGY, energyAt: now, cooldowns: {}, damage: 0, attacks: 0 };
    const f = war.fighters[jid];
    // لا قلب لانتماء مقاتل قاتل للطرف الآخر في الحرب نفسها (B3): يبقى clanId
    // الأصلي ويُرفض الهجوم في attack() قبل أي ضرر/أهلية.
    if (!f.clanId) f.clanId = clan.id;
    f.energy = typeof f.energy === "number" && Number.isFinite(f.energy) ? Math.max(0, Math.min(MAX_ENERGY, f.energy)) : MAX_ENERGY;
    f.energyAt = typeof f.energyAt === "number" && Number.isFinite(f.energyAt) ? f.energyAt : now;
    f.damage = storedInt(f.damage, 0); f.attacks = storedInt(f.attacks, 0);
    if (!isPlainObject(f.cooldowns)) f.cooldowns = {};
    const regen = ENERGY_REGEN_PER_MIN * (1 + 0.10 * storedInt(clan.buildings?.temple, 0, 0, BUILDINGS.temple.max));
    f.energy = Math.min(MAX_ENERGY, f.energy + (Math.max(0, now - f.energyAt) / 60000) * regen);
    f.energyAt = now;
    return f;
  }
  attack(rawJid, skillId, { idempotencyKey, now = Date.now() } = {}) {
    const jid = this.canonicalJid(rawJid);
    return this.idem(jid, "attack", idempotencyKey, () => {
      if (!isValidJid(jid)) return { ok: false, error: "معرّف مستخدم غير صالح." };
      const clan = this.clanOf(jid); if (!clan) return { ok: false, error: "لست في عشيرة." };
      const skill = own(SKILLS, skillId); if (!skill) return { ok: false, error: "مهارة غير معروفة." };
      const war = this.activeWarFor(clan.id, now);
      if (!war) return { ok: false, error: "لا حرب قائمة لعشيرتك." };
      if (war.status !== "active") return { ok: false, error: "الحرب مجدولة ولم تبدأ بعد.", startsAt: war.startsAt };
      const enemyId = war.aId === clan.id ? war.bId : war.aId;
      const enemy = own(this.s.clans, enemyId);
      if (!enemy) return { ok: false, error: "العشيرة الخصم غير موجودة." };
      this.repairClan(clan, clan.id); this.repairClan(enemy, enemy.id);
      // شبح ظهر أثناء الحرب (B1): إلغاء فوري بلا تسوية، لا هجوم على وهمي
      if (this.isGhostClan(clan) || this.isGhostClan(enemy)) {
        this.cancelWar(war, now, "ghost_clan");
        return { ok: false, error: "أُلغيت الحرب — عشيرة بلا أعضاء حقيقيين، بلا مكافآت." };
      }
      const priorFighter = isPlainObject(war.fighters) ? own(war.fighters, jid) : null;
      if (priorFighter?.clanId && priorFighter.clanId !== clan.id)
        return { ok: false, error: "قاتلت لعشيرة أخرى في هذه الحرب — لا قتال للطرفين." };
      for (const cid of [clan.id, enemyId]) {
        war.maxHp[cid] = Math.max(1, storedInt(war.maxHp?.[cid], this.maxHp(cid === clan.id ? clan : enemy)));
        war.hp[cid] = storedInt(war.hp?.[cid], war.maxHp[cid], 0, war.maxHp[cid]);
      }
      if (!isPlainObject(war.shieldUntil)) war.shieldUntil = {};
      if (!Array.isArray(war.events)) war.events = [];
      const f = this.fighter(war, clan, jid, now);
      if (now < (f.cooldowns[skillId] || 0)) return { ok: false, error: "المهارة في تبريد.", readyAt: f.cooldowns[skillId] };
      if (f.energy < skill.energy) return { ok: false, error: `طاقة غير كافية (${Math.floor(f.energy)}/${skill.energy}).` };
      f.energy -= skill.energy; f.cooldowns[skillId] = now + skill.cooldownMs; f.attacks++;
      war.round++;
      const rand = rng(`${war.id}:${war.round}:${jid}`)();
      let event;
      if (skill.shield) {
        war.shieldUntil[clan.id] = now + 5 * 60 * 1000;
        event = { round: war.round, at: now, clanId: clan.id, actor: jid, skill: skillId, kind: "shield", amount: 0, text: `${clan.name} رفع درع الراية 🛡️` };
      } else if (skill.heal) {
        const amount = Math.round(war.maxHp[clan.id] * skill.heal * (0.8 + rand * 0.4));
        war.hp[clan.id] = Math.min(war.maxHp[clan.id], war.hp[clan.id] + amount);
        event = { round: war.round, at: now, clanId: clan.id, actor: jid, skill: skillId, kind: "heal", amount, text: `${clan.name} عالج +${amount} 💚` };
      } else {
        const lo = own(clan.loadouts, jid) || { weapon: "wooden", armor: "cloth" };
        const elo = own(enemy.loadouts, this.canonicalJid(enemy.leader)) || own(enemy.loadouts, enemy.leader) || { armor: "cloth" };
        const bonus = this.combatBonus(jid);               // سلاح/شخصية الغاتشا المجهّزة فعليًا
        const enemyBonus = this.combatBonus(this.canonicalJid(enemy.leader));
        const atk = 38 + (own(WEAPONS, lo.weapon)?.atk || 0) * 2 + bonus.atk;
        const def = (own(ARMORS, elo.armor)?.def || 0) + storedInt(enemy.buildings?.fort, 0, 0, BUILDINGS.fort.max) * 2 + enemyBonus.def;
        const bannerMul = 1 + 0.04 * storedInt(clan.buildings?.banner, 0, 0, BUILDINGS.banner.max);
        const shieldMul = now < (war.shieldUntil[enemyId] || 0) ? 1 - SKILLS.shield.shield : 1;
        const crit = rand < skill.crit + bonus.crit;
        // سقف ضرر لكل ضربة = 8% من صحة الخصم القصوى (منع الحسم بضربة/غش)
        const raw = atk * skill.power * bannerMul * shieldMul * (0.85 + rand * 0.3) * (crit ? 1.6 : 1) - def;
        const amount = Math.max(5, Math.min(Math.round(raw), Math.round(war.maxHp[enemyId] * 0.08)));
        war.hp[enemyId] = Math.max(0, war.hp[enemyId] - amount);
        f.damage += amount;
        event = { round: war.round, at: now, clanId: clan.id, actor: jid, skill: skillId, kind: "damage", amount, crit, text: `${clan.name} ${skill.icon} ${skill.name}: -${amount}${crit ? " 💥حرجة!" : ""} على ${enemy.name}` };
      }
      war.events.push(event); if (war.events.length > 120) war.events = war.events.slice(-120);
      let finished = null;
      if (war.hp[enemyId] <= 0) finished = this.finishWar(war, now, "knockout");
      this.save();
      return { ok: true, event: this.eventView(event), energy: Math.floor(f.energy), war: this.warView(war, now, jid), finished: finished ? this.resultView(finished) : null };
    }, now);
  }
  /** توزيع حوض بعدالة مع سقوف: floor(pool/n)+باقي = الحوض تمامًا (حتى مقاتلين
   *  أكثر من الحوض: 1 لأوائل الضرر وصفر للباقي)، ولا يتجاوز سقف لاعب/عشيرة. */
  allocatePool(pool, fighters, clanRemaining, playerRemaining) {
    const caps = fighters.map((f) => Math.max(0, playerRemaining.get(f.jid) || 0));
    let remaining = Math.max(0, Math.min(pool, clanRemaining, caps.reduce((a, b) => a + b, 0)));
    const amounts = fighters.map(() => 0);
    while (remaining > 0) {
      const active = fighters.map((_, i) => i).filter((i) => amounts[i] < caps[i]);
      if (!active.length) break;
      const share = Math.floor(remaining / active.length);
      if (share === 0) {
        for (const i of active.slice(0, remaining)) amounts[i] += 1;
        remaining = 0; break;
      }
      let given = 0;
      for (const i of active) { const g = Math.min(share, caps[i] - amounts[i]); amounts[i] += g; given += g; }
      if (!given) break;
      remaining -= given;
    }
    return fighters.map((f, i) => ({ jid: f.jid, damage: f.damage, amount: amounts[i] })).filter((x) => x.amount > 0);
  }
  finishWar(war, now = Date.now(), reason = "time") {
    if (war.status === "cancelled") return war.result || null;
    if (war.status === "finished") {
      // مرة واحدة فقط — إلا استئناف دفعات سجلّها محفوظ ولم تكتمل (B4)
      if (war.settlement?.status === "paying") return this.paySettlement(war, now);
      return war.result || null;
    }
    const a = own(this.s.clans, war.aId), b = own(this.s.clans, war.bId);
    if (!a || !b) return this.cancelWar(war, now, "clan_missing");
    this.repairClan(a, a.id); this.repairClan(b, b.id);
    // B1: شبح عند التسوية (أُفرغ أثناء الحرب/الجدولة) يلغي كل شيء — لا غنيمة
    // ولا فوز/خسارة ولا Elo ولا نقاط موسم ولا أحواض، ولو أُحيي بعدها.
    if (this.isGhostClan(a) || this.isGhostClan(b)) return this.cancelWar(war, now, "ghost_clan");
    for (const c of [a, b]) {
      war.maxHp[c.id] = Math.max(1, storedInt(war.maxHp?.[c.id], this.maxHp(c)));
      war.hp[c.id] = storedInt(war.hp?.[c.id], war.maxHp[c.id], 0, war.maxHp[c.id]);
    }
    const pctA = war.hp[war.aId] / war.maxHp[war.aId], pctB = war.hp[war.bId] / war.maxHp[war.bId];
    const winner = pctA === pctB ? null : pctA > pctB ? a : b;
    const loser = winner ? (winner === a ? b : a) : null;

    // أهلية الحوض/النقاط: ضرر فعلي >0 (درع/علاج وحده لا يؤهّل)، عضو حالي،
    // صيغة JID حقيقية، هوية قانونية واحدة لا تجمع من الحوضين (B2/B3/B6).
    const eligibleByClan = new Map();
    const claimedJids = new Set();
    const poolPlan = winner ? [[winner, WIN_COOKIE_POOL], [loser, LOSS_COOKIE_POOL]] : [[a, LOSS_COOKIE_POOL], [b, LOSS_COOKIE_POOL]];
    for (const [clan] of poolPlan) {
      const memberSet = new Set(clan.members.map((m) => this.canonicalJid(m)));
      const byJid = new Map();
      for (const [rawJid, f] of Object.entries(isPlainObject(war.fighters) ? war.fighters : {})) {
        const jid = this.canonicalJid(rawJid);
        if (!isValidJid(jid) || !isPlainObject(f) || f.clanId !== clan.id) continue;
        if (!memberSet.has(jid) || claimedJids.has(jid)) continue;
        const damage = storedInt(f.damage, 0);
        if (damage <= 0) continue;
        byJid.set(jid, (byJid.get(jid) || 0) + damage);
      }
      const fighters = [...byJid.entries()].map(([jid, damage]) => ({ jid, damage }))
        .sort((x, y) => y.damage - x.damage || (x.jid < y.jid ? -1 : 1));
      for (const f of fighters) claimedJids.add(f.jid);
      eligibleByClan.set(clan.id, fighters);
    }
    const damageOf = (clan) => (eligibleByClan.get(clan.id) || []).reduce((sum, f) => sum + f.damage, 0);

    // سقوف يومية (B2) تُحجز في نفس لقطة التسوية قبل أي earn
    const bucket = this.capsBucket(now);
    const clanCap = (clan) => this.capUsed(bucket, "clans", clan.id);
    const seasonAward = (clan, wanted) => {
      if (damageOf(clan) <= 0) return 0; // بلا ضرر: لا نقاط فوز/خسارة/تعادل
      return Math.max(0, Math.min(wanted, DAILY_SEASON_POINTS_CAP_PER_CLAN - clanCap(clan).seasonPoints));
    };
    let loot = 0, ratingDelta = 0;
    const seasonPoints = { [a.id]: 0, [b.id]: 0 };
    if (winner && loser) {
      // الغنيمة: 10% بسقف 3000 وبقدر سعة خزنة الفائز والسقف اليومي فقط —
      // تحويل متعادل، لا طباعة فوق السقف ولا إتلاف من الخاسر
      loot = Math.min(WIN_TREASURY_LOOT_CAP, Math.floor(loser.treasury * WIN_TREASURY_LOOT_RATE),
        Math.max(0, this.treasuryCap(winner) - winner.treasury),
        Math.max(0, DAILY_LOOT_CAP_PER_CLAN - clanCap(winner).loot));
      const expW = 1 / (1 + Math.pow(10, (loser.rating - winner.rating) / 400));
      const wantedDelta = Math.max(5, Math.round(32 * (1 - expW)));
      ratingDelta = Math.min(wantedDelta, Math.max(0, loser.rating - 100)); // أرضية 100: الفائز يأخذ الفعلي فقط
      seasonPoints[winner.id] = seasonAward(winner, 100);
      seasonPoints[loser.id] = seasonAward(loser, 25); // خاسر غائب/بلا ضرر: صفر
    } else {
      seasonPoints[a.id] = seasonAward(a, 50); // تعادل بلا هجوم: صفر للطرف الصامت
      seasonPoints[b.id] = seasonAward(b, 50);
    }

    const entries = [];
    for (const [clan, pool] of poolPlan) {
      const fighters = eligibleByClan.get(clan.id) || [];
      if (!fighters.length) continue;
      const playerRemaining = new Map(fighters.map((f) => [f.jid,
        Math.max(0, DAILY_WAR_COOKIE_CAP_PER_PLAYER - this.capUsed(bucket, "players", f.jid).cookies)]));
      const clanRemaining = Math.max(0, DAILY_WAR_COOKIE_CAP_PER_CLAN - clanCap(clan).cookies);
      for (const alloc of this.allocatePool(pool, fighters, clanRemaining, playerRemaining)) {
        entries.push({
          key: `clanwar:${war.id}:${alloc.jid}`, jid: alloc.jid, clanId: clan.id,
          amount: alloc.amount, status: "pending", attempts: 0,
        });
        this.capUsed(bucket, "players", alloc.jid).cookies += alloc.amount;
        clanCap(clan).cookies += alloc.amount;
      }
    }

    // تطبيق آثار العشائر + سجل الدفعات في لقطة واحدة تُحفظ قبل أي earn (B4):
    // انهيار بعدها يستأنف الدفعات المعلّقة فقط، ولا يعيد الغنيمة/النقاط/Elo.
    if (winner && loser) {
      loser.treasury -= loot; winner.treasury += loot;
      winner.wins++; loser.losses++;
      winner.rating += ratingDelta; loser.rating -= ratingDelta;
      clanCap(winner).loot += loot;
    } else { a.draws++; b.draws++; }
    a.seasonPoints += seasonPoints[a.id]; b.seasonPoints += seasonPoints[b.id];
    clanCap(a).seasonPoints += seasonPoints[a.id];
    clanCap(b).seasonPoints += seasonPoints[b.id];
    a.lastWarAt = b.lastWarAt = now;
    war.status = "finished"; war.finishedAt = now; war.finishReason = reason;
    war.ratingDelta = ratingDelta;
    war.settlement = {
      v: 1, status: "paying", day: this.dayKey(now), loot, ratingDelta, seasonPoints,
      eligible: Object.fromEntries([...eligibleByClan.entries()]),
      entries, unpaid: [], announced: false, redistributionSeq: 0,
    };
    war.result = {
      winnerId: winner?.id || null, winnerName: winner?.name || null, loot, payouts: [], reason,
      cancelled: false, seasonPoints, ratingDelta, settlementPending: entries.length > 0,
    };
    this.log({ kind: "war_end", warId: war.id, aId: a.id, bId: b.id, text: winner ? `🏆 ${winner.name} هزم ${loser.name} (غنيمة ${loot})` : `🤝 تعادل ${a.name} و${b.name}` });
    return this.paySettlement(war, now);
  }
  /** دفع سجل تسوية محفوظ: كل دفعة تُحفظ بحالة paying قبل earn وبمفتاح
   *  idempotency ‏clanwar:<warId>:<jid>‏. فشل earn القاطع (ok:false) يعيد
   *  توزيع الحصة على مؤهّلين آخرين؛ الاستثناء/فشل الحفظ يتركها معلّقة
   *  للاستئناف بنفس المفتاح بدل دفع جديد أعمى. */
  paySettlement(war, now = Date.now()) {
    const settlement = war.settlement;
    if (!settlement || settlement.status !== "paying") return war.result || null;
    if (!this.save()) { // لا earn بلا سجل محفوظ
      if (war.result) war.result.settlementPending = true;
      return war.result;
    }
    if (!settlement.announced) {
      settlement.announced = true;
      this.emit("war_end", { warId: war.id, winnerId: war.result?.winnerId || null, loot: settlement.loot, notify: [own(this.s.clans, war.aId)?.leader, own(this.s.clans, war.bId)?.leader].filter(Boolean) });
    }
    const bucket = this.capsBucket(now);
    const sameCapDay = this.dayKey(now) === settlement.day; // تحرير الحجز ليومه فقط
    for (let i = 0; i < settlement.entries.length; i++) {
      const entry = settlement.entries[i];
      if (entry.status === "paid" || entry.status === "failed") continue;
      entry.status = "paying"; entry.attempts = storedInt(entry.attempts, 0) + 1;
      if (!this.save()) { entry.status = "pending"; war.result.settlementPending = true; return war.result; }
      let paid;
      try {
        paid = this.currency.earn(entry.jid, entry.amount, {
          type: "clan_war_reward", note: war.id, eventId: entry.key, idempotencyKey: entry.key,
        });
      } catch (err) {
        entry.lastError = String(err?.message || err).slice(0, 120);
        war.result.settlementPending = true;
        this.save();
        return war.result; // معلّقة: تُستأنف بنفس المفتاح، لا تُعاد من الصفر
      }
      if (paid?.ok) {
        entry.status = "paid"; delete entry.lastError;
        war.result.payouts = settlement.entries.filter((e) => e.status === "paid")
          .map((e) => ({ jid: e.jid, amount: e.amount, clanId: e.clanId }));
        if (!this.save()) { war.result.settlementPending = true; return war.result; }
        continue;
      }
      // فشل قاطع: إعادة توزيع الحصة على مؤهّلي العشيرة نفسها ضمن سقوفهم
      entry.status = "failed"; entry.lastError = String(paid?.error || "earn failed").slice(0, 120);
      const others = (settlement.eligible?.[entry.clanId] || []).filter((f) => f.jid !== entry.jid);
      const playerRemaining = new Map(others.map((f) => [f.jid,
        Math.max(0, DAILY_WAR_COOKIE_CAP_PER_PLAYER - this.capUsed(bucket, "players", f.jid).cookies)]));
      const redistributed = this.allocatePool(entry.amount, others, entry.amount, playerRemaining);
      let placed = 0;
      for (const alloc of redistributed) {
        settlement.redistributionSeq = storedInt(settlement.redistributionSeq, 0) + 1;
        settlement.entries.push({
          key: `clanwar:${war.id}:${alloc.jid}:r${settlement.redistributionSeq}`,
          jid: alloc.jid, clanId: entry.clanId, amount: alloc.amount, status: "pending", attempts: 0,
        });
        this.capUsed(bucket, "players", alloc.jid).cookies += alloc.amount;
        placed += alloc.amount;
      }
      const unpaidAmount = entry.amount - placed;
      if (unpaidAmount > 0) {
        settlement.unpaid.push({ jid: entry.jid, clanId: entry.clanId, amount: unpaidAmount, reason: entry.lastError });
        if (sameCapDay) { // تحرير حجز السقف عن غير المدفوع حتى لا يحرق سقف اليوم بلا دفع
          const playerCap = this.capUsed(bucket, "players", entry.jid);
          playerCap.cookies = Math.max(0, playerCap.cookies - unpaidAmount);
          const clanCap = this.capUsed(bucket, "clans", entry.clanId);
          clanCap.cookies = Math.max(0, clanCap.cookies - unpaidAmount);
        }
      }
      // حجز اللاعب الفاشل عن الجزء المُعاد توزيعه يُحرَّر أيضًا (انتقل لغيره)
      if (placed > 0 && sameCapDay) {
        const playerCap = this.capUsed(bucket, "players", entry.jid);
        playerCap.cookies = Math.max(0, playerCap.cookies - placed);
      }
      this.save();
    }
    settlement.status = "done";
    war.result.settlementPending = false;
    war.result.payouts = settlement.entries.filter((e) => e.status === "paid")
      .map((e) => ({ jid: e.jid, amount: e.amount, clanId: e.clanId }));
    this.save();
    return war.result;
  }
  /* ---------- المواسم والصدارة ---------- */
  rollSeason(now = Date.now()) {
    const id = seasonIdOf(now);
    if (!this.s.season) { this.s.season = { id, startedAt: now }; return; }
    if (this.s.season.id === id) return;
    // B5: الأشباح خارج الصدارة أصلًا، فلا تستهلك خانة جائزة ولا تُحجب عن الرابع.
    // نقاط الشبح لا تتراكم أصلًا (تسوية الشبح ملغاة في finishWar).
    const top = this.leaderboard(3);
    const prizes = [5000, 3000, 1500];
    // تطبيق رصيد جوائز مرحَّل سابقًا بقدر سعة الخزنة الحالية (لغير الأشباح)
    for (const c of Object.values(this.s.clans)) {
      this.repairClan(c, c.id);
      if (c.prizeCredit > 0 && !this.isGhostClan(c)) {
        const applied = Math.min(c.prizeCredit, Math.max(0, this.treasuryCap(c) - c.treasury));
        c.treasury += applied; c.prizeCredit -= applied;
      }
    }
    const archiveTop = top.map((entry, i) => {
      const c = own(this.s.clans, entry.id);
      let prizePaid = 0, prizeOverflow = 0;
      if (c && entry.seasonPoints > 0 && !this.isGhostClan(c)) {
        prizePaid = Math.min(prizes[i], Math.max(0, this.treasuryCap(c) - c.treasury));
        prizeOverflow = prizes[i] - prizePaid;
        c.treasury += prizePaid;
        c.prizeCredit += prizeOverflow; // الفائض يُرحَّل وموثّق في الأرشيف، لا يضيع بصمت
      }
      return { id: entry.id, name: entry.name, seasonPoints: entry.seasonPoints, prize: prizes[i], prizePaid, prizeOverflow };
    });
    this.s.seasonsArchive = [...(this.s.seasonsArchive || []), { id: this.s.season.id, top: archiveTop }].slice(-12);
    for (const c of Object.values(this.s.clans)) { c.seasonPoints = 0; c.seasonId = id; }
    this.s.season = { id, startedAt: now };
    this.save(); // الجوائز والأرشيف وتصفير النقاط ومعرّف الموسم لقطة واحدة
    this.emit("season_end", { season: id });
  }
  leaderboard(limit = 20) {
    const lim = isPositiveInt(limit) ? Math.min(limit, 100) : 20;
    return Object.values(this.s.clans)
      .filter((c) => { this.repairClan(c, c.id); return !this.isGhostClan(c); })
      .map((c) => ({ id: c.id, name: c.name, rating: c.rating, wins: c.wins, losses: c.losses, draws: c.draws, seasonPoints: c.seasonPoints, members: c.members.length, power: this.power(c) }))
      .sort((x, y) => y.seasonPoints - x.seasonPoints || y.rating - x.rating || y.wins - x.wins)
      .slice(0, lim);
  }
  /** تحدٍّ للعرض: بلا معرّف المُعلن (رقمه) — أسماء العشائر والمواعيد فقط. */
  challengeView(ch) {
    if (!isPlainObject(ch)) return null;
    return { id: ch.id, fromId: ch.fromId, fromName: clean(ch.fromName, 28), toId: ch.toId, toName: clean(ch.toName, 28),
             at: storedInt(ch.at, 0), expiresAt: storedInt(ch.expiresAt, 0), startsInMs: storedInt(ch.startsInMs, 0), status: ch.status };
  }
  eventView(e) {
    if (!isPlainObject(e)) return null;
    return { round: storedInt(e.round, 0), at: storedInt(e.at, 0), clanId: e.clanId, skill: e.skill, kind: e.kind,
             amount: storedInt(e.amount, 0), crit: Boolean(e.crit), text: clean(e.text, 160) };
  }
  resultView(r) {
    if (!isPlainObject(r)) return null;
    return { winnerId: r.winnerId || null, winnerName: r.winnerName ? clean(r.winnerName, 28) : null,
             loot: storedInt(r.loot, 0), reason: r.reason, cancelled: Boolean(r.cancelled),
             settlementPending: Boolean(r.settlementPending),
             payouts: (Array.isArray(r.payouts) ? r.payouts : []).map((x) => ({ name: this.profileOf(x?.jid).name, amount: storedInt(x?.amount, 0), clanId: x?.clanId })) };
  }
  /**
   * عرض عشيرة مقيّد بالمشاهد:
   * - عضو فيها: خزنتها ومبانيها وتجهيزه وقائمة أعضائها (اسم/صورة/دور فقط).
   * - غير عضو: بيانات تنافسية عامة فقط — لا خزنة ولا أعضاء ولا قائد.
   */
  clanView(c, rawViewerJid = "") {
    if (!c) return null;
    const viewerJid = this.canonicalJid(rawViewerJid);
    this.repairClan(c, c.id);
    const role = viewerJid ? this.roleOf(c, viewerJid) : null;
    const base = {
      id: c.id, name: c.name, members: c.members.length, role,
      rating: c.rating, wins: c.wins, losses: c.losses, draws: c.draws, seasonPoints: c.seasonPoints,
      power: this.power(c), maxHp: this.maxHp(c),
    };
    if (!role) return base;
    return {
      ...base,
      leaderName: this.profileOf(c.leader).name, leaderAvatar: this.profileOf(c.leader).avatar,
      memberList: c.members.map((jid) => ({ ...this.profileOf(jid), role: this.roleOf(c, jid), isMe: this.canonicalJid(jid) === viewerJid })),
      treasury: c.treasury, treasuryCap: this.treasuryCap(c), prizeCredit: c.prizeCredit || 0, buildings: { ...c.buildings },
      loadout: own(c.loadouts, viewerJid) || { weapon: "wooden", armor: "cloth" },
    };
  }
  warView(w, now = Date.now(), rawViewerJid = "") {
    const viewerJid = this.canonicalJid(rawViewerJid);
    if (!w) return null;
    const side = (cid, name) => {
      const maxHp = Math.max(1, storedInt(w.maxHp?.[cid], 1));
      return { id: cid, name: clean(name, 28), hp: storedInt(w.hp?.[cid], maxHp, 0, maxHp), maxHp,
               shield: now < storedInt(w.shieldUntil?.[cid], 0) };
    };
    return {
      id: w.id, status: w.status, startsAt: storedInt(w.startsAt, 0), endsAt: storedInt(w.endsAt, 0), round: storedInt(w.round, 0),
      a: side(w.aId, w.aName), b: side(w.bId, w.bName),
      events: (Array.isArray(w.events) ? w.events : []).slice(-30).map((e) => this.eventView(e)).filter(Boolean),
      result: this.resultView(w.result),
      fighters: Object.entries(isPlainObject(w.fighters) ? w.fighters : {})
        .filter(([jid, f]) => isSafeKey(jid) && isPlainObject(f))
        .map(([jid, f]) => ({ ...this.profileOf(jid), clanId: f.clanId, damage: storedInt(f.damage, 0), attacks: storedInt(f.attacks, 0), isMe: this.canonicalJid(jid) === viewerJid }))
        .sort((x, y) => y.damage - x.damage).slice(0, 10),
    };
  }
  stateFor(rawJid, { now = Date.now() } = {}) {
    const jid = this.canonicalJid(rawJid);
    this.sweep(now);
    const clan = this.clanOf(jid);
    const war = clan ? this.activeWarFor(clan.id, now) : null;
    let energy = null, cooldowns = {};
    if (war && clan && war.status === "active") { const f = this.fighter(war, clan, jid, now); energy = Math.floor(f.energy); cooldowns = { ...f.cooldowns }; }
    const balanceRaw = this.currency.getBalance(jid);
    return {
      ok: true, now, season: this.s.season?.id || seasonIdOf(now),
      me: { balance: typeof balanceRaw === "number" && Number.isFinite(balanceRaw) ? Math.max(0, Math.trunc(balanceRaw)) : 0,
            energy, cooldowns, combat: this.combatBonus(jid) },
      clan: this.clanView(clan, jid),
      clans: Object.values(this.s.clans).map((c) => this.clanView(c, jid)).sort((x, y) => y.power - x.power),
      war: this.warView(war, now, jid),
      // تحديات عشيرة المشاهد فقط (واردة/صادرة) — تحديات الغير لا تُعرض أصلًا
      challenges: clan ? Object.values(this.s.challenges)
        .filter((c) => c.status === "pending" && (c.toId === clan.id || c.fromId === clan.id))
        .map((c) => this.challengeView(c)) : [],
      leaderboard: this.leaderboard(20),
      // سجل عشيرة المشاهد + إعلانات حرب عامة (أسماء عشائر فقط) بلا فاعل/مبالغ الغير
      log: this.s.log.slice(-30).reverse()
        .filter((l) => (clan && l.clanId === clan.id) || l.kind === "war_start" || (clan && l.kind === "war_end" && (l.aId === clan.id || l.bId === clan.id)))
        .map((l) => ({ at: storedInt(l.at, 0), kind: l.kind, clanId: l.clanId || null, clanName: l.clanName ? clean(l.clanName, 28) : null,
                       text: l.text ? clean(l.text, 160) : null,
                       amount: clan && l.clanId === clan.id ? storedInt(l.amount, 0) : null })),
      catalog: { skills: SKILLS, weapons: WEAPONS, armors: ARMORS, buildings: BUILDINGS },
    };
  }
}
