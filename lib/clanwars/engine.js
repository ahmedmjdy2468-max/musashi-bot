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
const MAX_LOG = 200, MAX_IDEM = 500, IDEM_TTL_MS = 24 * 3600 * 1000;

export function emptyState() {
  return { clans: {}, wars: {}, challenges: {}, idem: {}, log: [], season: null, seasonsArchive: [] };
}
function hashSeed(str) { let h = 2166136261; for (const c of String(str)) { h ^= c.codePointAt(0); h = Math.imul(h, 16777619); } return h >>> 0; }
function rng(seedStr) { let a = hashSeed(seedStr); return () => { a |= 0; a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
const clean = (v, n = 40) => String(v ?? "").replace(/[\u0000-\u001f<>]/g, "").trim().slice(0, n);
const clampInt = (v, lo, hi) => Math.max(lo, Math.min(hi, Math.floor(Number(v) || 0)));
export const seasonIdOf = (now) => { const d = new Date(now); return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}`; };

export class ClanWarsEngine {
  /** @param {{state?:object, currency:object, onEvent?:Function, persist?:Function}} opts */
  constructor({ state = emptyState(), currency, onEvent = () => {}, persist = () => {}, combatProvider = null } = {}) {
    if (!currency?.spend || !currency?.earn || !currency?.getBalance) throw new Error("currency adapter required");
    this.s = state; this.currency = currency; this.onEvent = onEvent; this.persist = persist; this.combatProvider = combatProvider;
    this.s.clans ??= {}; this.s.wars ??= {}; this.s.challenges ??= {}; this.s.idem ??= {}; this.s.log ??= [];
  }
  save() { try { this.persist(this.s); } catch {} }
  emit(type, data) { try { this.onEvent({ type, at: Date.now(), ...data }); } catch {} }
  log(entry) { this.s.log.push({ at: Date.now(), ...entry }); if (this.s.log.length > MAX_LOG) this.s.log = this.s.log.slice(-MAX_LOG); }

  /* ---------- سجل العشائر (مزامنة من عشائر البوت أو إنشاء مستقل للمعاينة) ---------- */
  syncClan({ id, name, leader, members }) {
    if (!id || !name) return null;
    let c = this.s.clans[id];
    if (!c) {
      c = this.s.clans[id] = {
        id, name: clean(name, 28), leader, members: [...new Set(members || [])],
        officers: [], treasury: 0, rating: 1000, wins: 0, losses: 0, draws: 0,
        seasonPoints: 0, seasonId: seasonIdOf(Date.now()),
        buildings: { banner: 0, fort: 0, vault: 0, temple: 0 },
        loadouts: {}, createdAt: Date.now(), lastWarAt: 0,
      };
    } else { // الهوية/العضوية سلطة خارجية (samurai) — نحدّثها فقط
      c.name = clean(name, 28); c.leader = leader; c.members = [...new Set(members || [])];
      c.officers = (c.officers || []).filter((j) => c.members.includes(j) && j !== leader);
    }
    return c;
  }
  createClan(jid, name, { now = Date.now() } = {}) { // وضع مستقل (معاينة/اختبار) — في البوت يُستخدم samurai.createClan ثم syncClan
    const n = clean(name, 28);
    if (n.length < 2) return { ok: false, error: "اسم العشيرة قصير." };
    if (this.clanOf(jid)) return { ok: false, error: "أنت في عشيرة بالفعل." };
    if (Object.values(this.s.clans).some((c) => c.name === n)) return { ok: false, error: "الاسم مستخدم." };
    const id = `cw_${now.toString(36)}_${hashSeed(n + jid).toString(36)}`;
    const clan = this.syncClan({ id, name: n, leader: jid, members: [jid] });
    this.save(); return { ok: true, clan: this.clanView(clan) };
  }
  joinClan(jid, query) {
    if (this.clanOf(jid)) return { ok: false, error: "أنت في عشيرة بالفعل." };
    const clan = this.findClan(query);
    if (!clan) return { ok: false, error: "لا توجد عشيرة بهذا الاسم." };
    if (clan.members.length >= 30) return { ok: false, error: "العشيرة ممتلئة." };
    clan.members.push(jid); this.save();
    return { ok: true, clan: this.clanView(clan) };
  }
  findClan(q) { const raw = clean(q, 60); return this.s.clans[raw] || Object.values(this.s.clans).find((c) => c.name === raw) || null; }
  clanOf(jid) { return Object.values(this.s.clans).find((c) => c.members.includes(jid)) || null; }
  roleOf(clan, jid) { return !clan ? null : clan.leader === jid ? "leader" : (clan.officers || []).includes(jid) ? "officer" : clan.members.includes(jid) ? "member" : null; }
  canCommand(clan, jid) { const r = this.roleOf(clan, jid); return r === "leader" || r === "officer"; }
  treasuryCap(clan) { return 20000 + (clan.buildings.vault || 0) * 20000; }
  maxHp(clan) { const roster = Math.min(clan.members.length, 15); return Math.round((800 + roster * 220) * (1 + 0.08 * (clan.buildings.fort || 0))); }
  /** قوة متوازنة: جذر تربيعي يمنع سحق العشائر الصغيرة، وسقف للترقيات. */
  power(clan) { return Math.round(Math.sqrt(Math.min(clan.members.length, 15)) * 100 + clan.rating / 10 + Object.values(clan.buildings).reduce((a, b) => a + b, 0) * 15); }

  setOfficer(leaderJid, targetJid, promote = true) {
    const clan = this.clanOf(leaderJid);
    if (!clan || clan.leader !== leaderJid) return { ok: false, error: "القائد فقط يدير الأدوار." };
    if (!clan.members.includes(targetJid) || targetJid === leaderJid) return { ok: false, error: "الهدف ليس عضوًا عاديًا." };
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
    const prev = this.s.idem[k];
    if (prev && now - prev.at < IDEM_TTL_MS) return { ...structuredClone(prev.result), duplicate: true };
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
  donate(jid, amount, { idempotencyKey, now = Date.now() } = {}) {
    return this.idem(jid, "donate", idempotencyKey, () => {
      const clan = this.clanOf(jid); if (!clan) return { ok: false, error: "لست في عشيرة." };
      const amt = clampInt(amount, 0, DONATE_DAILY_CAP);
      if (amt <= 0) return { ok: false, error: "مبلغ غير صالح." };
      clan.donations ??= {};
      const day = new Date(now).toISOString().slice(0, 10);
      const used = clan.donations[`${jid}|${day}`] || 0;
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
  upgrade(jid, buildingId, { idempotencyKey } = {}) {
    return this.idem(jid, "upgrade", idempotencyKey, () => {
      const clan = this.clanOf(jid); if (!clan) return { ok: false, error: "لست في عشيرة." };
      if (!this.canCommand(clan, jid)) return { ok: false, error: "القائد أو الضباط فقط يرقّون المباني." };
      const b = BUILDINGS[buildingId]; if (!b) return { ok: false, error: "مبنى غير معروف." };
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
  buyGear(jid, kind, itemId, { idempotencyKey } = {}) {
    return this.idem(jid, "gear", idempotencyKey, () => {
      const clan = this.clanOf(jid); if (!clan) return { ok: false, error: "لست في عشيرة." };
      const catalog = kind === "weapon" ? WEAPONS : kind === "armor" ? ARMORS : null;
      const item = catalog?.[itemId]; if (!item) return { ok: false, error: "قطعة غير معروفة." };
      const lo = (clan.loadouts[jid] ??= { weapon: "wooden", armor: "cloth" });
      if (lo[kind] === itemId) return { ok: false, error: "مجهّزة بالفعل." };
      if (item.cost > 0) { const paid = this.currency.spend(jid, item.cost, { type: "clan_gear", note: item.name }); if (!paid.ok) return { ok: false, error: paid.error || "رصيد غير كافٍ." }; }
      lo[kind] = itemId; this.save();
      return { ok: true, kind, item: itemId, cost: item.cost };
    });
  }

  /* ---------- التحديات والجدولة ---------- */
  sweep(now = Date.now()) {
    for (const ch of Object.values(this.s.challenges))
      if (ch.status === "pending" && now >= ch.expiresAt) ch.status = "expired";
    for (const w of Object.values(this.s.wars)) {
      if (w.status === "scheduled" && now >= w.startsAt) { w.status = "active"; this.emit("war_start", { warId: w.id }); }
      if (w.status === "active" && now >= w.endsAt) this.finishWar(w, now, "time");
    }
    this.rollSeason(now);
  }
  challenge(jid, targetQuery, { startsInMs = 0, idempotencyKey, now = Date.now() } = {}) {
    return this.idem(jid, "challenge", idempotencyKey, () => {
      this.sweep(now);
      const from = this.clanOf(jid); if (!from) return { ok: false, error: "لست في عشيرة." };
      if (!this.canCommand(from, jid)) return { ok: false, error: "القائد أو الضباط فقط يعلنون التحدي." };
      const to = this.findClan(targetQuery);
      if (!to) return { ok: false, error: "لا توجد عشيرة بهذا الاسم." };
      if (to.id === from.id) return { ok: false, error: "لا تتحدى عشيرتك." };
      if (Math.abs(from.rating - to.rating) > 600) return { ok: false, error: "فارق التصنيف كبير — اختر خصمًا أقرب لمستواك (موازنة عادلة)." };
      const pair = [from.id, to.id].sort().join("|");
      const clash = Object.values(this.s.challenges).some((c) => c.status === "pending" && [c.fromId, c.toId].sort().join("|") === pair)
        || Object.values(this.s.wars).some((w) => ["scheduled", "active"].includes(w.status) && [w.aId, w.bId].sort().join("|") === pair);
      if (clash) return { ok: false, error: "يوجد تحدٍّ/حرب قائمة بين العشيرتين." };
      const recent = Object.values(this.s.wars).filter((w) => w.status === "finished" && [w.aId, w.bId].sort().join("|") === pair)
        .sort((a, b) => b.finishedAt - a.finishedAt)[0];
      if (recent && now - recent.finishedAt < PAIR_COOLDOWN_MS) return { ok: false, error: "هدنة بين العشيرتين — انتظر قبل إعادة التحدي." };
      const delay = clampInt(startsInMs, 0, 7 * 24 * 3600 * 1000);
      const id = `ch_${now.toString(36)}_${hashSeed(pair + now).toString(36)}`;
      const ch = { id, fromId: from.id, fromName: from.name, toId: to.id, toName: to.name, by: jid, at: now, expiresAt: now + CHALLENGE_TTL_MS, startsInMs: delay, status: "pending" };
      this.s.challenges[id] = ch; this.save();
      this.emit("challenge", { challengeId: id, fromId: from.id, toId: to.id, notify: [to.leader, ...(to.officers || [])] });
      return { ok: true, challenge: { ...ch } };
    }, now);
  }
  respondChallenge(jid, accept, { idempotencyKey, now = Date.now() } = {}) {
    return this.idem(jid, accept ? "accept" : "decline", idempotencyKey, () => {
      this.sweep(now);
      const clan = this.clanOf(jid); if (!clan) return { ok: false, error: "لست في عشيرة." };
      if (!this.canCommand(clan, jid)) return { ok: false, error: "القائد أو الضباط فقط يردّون على التحدي." };
      const ch = Object.values(this.s.challenges).filter((c) => c.status === "pending" && c.toId === clan.id).sort((a, b) => a.at - b.at)[0];
      if (!ch) return { ok: false, error: "لا تحدٍّ معلّق على عشيرتك." };
      if (!accept) { ch.status = "declined"; this.save(); this.emit("challenge_declined", { challengeId: ch.id }); return { ok: true, challenge: { ...ch } }; }
      const a = this.s.clans[ch.fromId], b = clan;
      if (!a) { ch.status = "cancelled"; this.save(); return { ok: false, error: "العشيرة المتحدّية اختفت." }; }
      ch.status = "accepted";
      const startsAt = now + (ch.startsInMs || 0);
      const war = {
        id: `war_${now.toString(36)}_${hashSeed(ch.id).toString(36)}`, challengeId: ch.id,
        aId: a.id, bId: b.id, aName: a.name, bName: b.name,
        status: startsAt <= now ? "active" : "scheduled", startsAt, endsAt: startsAt + WAR_DURATION_MS,
        hp: { [a.id]: this.maxHp(a), [b.id]: this.maxHp(b) },
        maxHp: { [a.id]: this.maxHp(a), [b.id]: this.maxHp(b) },
        shieldUntil: {}, fighters: {}, round: 0, events: [], createdAt: now,
      };
      this.s.wars[war.id] = war;
      this.log({ kind: "war_start", warId: war.id, text: `${a.name} ⚔️ ${b.name}` });
      this.save(); this.emit("war_accepted", { warId: war.id, notify: [a.leader, b.leader] });
      return { ok: true, war: this.warView(war, now) };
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
      return { atk: Math.max(0, Math.min(60, Number(b.atk) || 0)), def: Math.max(0, Math.min(40, Number(b.def) || 0)),
               crit: Math.max(0, Math.min(0.15, Number(b.crit) || 0)), weaponName: b.weaponName || "", charName: b.charName || "" };
    } catch { return { atk: 0, def: 0, crit: 0, weaponName: "", charName: "" }; }
  }
  fighter(war, clan, jid, now) {
    const f = (war.fighters[jid] ??= { clanId: clan.id, energy: MAX_ENERGY, energyAt: now, cooldowns: {}, damage: 0, attacks: 0 });
    const regen = ENERGY_REGEN_PER_MIN * (1 + 0.10 * (clan.buildings.temple || 0));
    f.energy = Math.min(MAX_ENERGY, f.energy + ((now - f.energyAt) / 60000) * regen);
    f.energyAt = now;
    return f;
  }
  attack(jid, skillId, { idempotencyKey, now = Date.now() } = {}) {
    return this.idem(jid, "attack", idempotencyKey, () => {
      const clan = this.clanOf(jid); if (!clan) return { ok: false, error: "لست في عشيرة." };
      const skill = SKILLS[skillId]; if (!skill) return { ok: false, error: "مهارة غير معروفة." };
      const war = this.activeWarFor(clan.id, now);
      if (!war) return { ok: false, error: "لا حرب قائمة لعشيرتك." };
      if (war.status !== "active") return { ok: false, error: "الحرب مجدولة ولم تبدأ بعد.", startsAt: war.startsAt };
      const enemyId = war.aId === clan.id ? war.bId : war.aId;
      const enemy = this.s.clans[enemyId];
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
        const lo = clan.loadouts[jid] || { weapon: "wooden", armor: "cloth" };
        const elo = enemy.loadouts?.[enemy.leader] || { armor: "cloth" };
        const bonus = this.combatBonus(jid);               // سلاح/شخصية الغاتشا المجهّزة فعليًا
        const enemyBonus = this.combatBonus(enemy.leader);
        const atk = 38 + (WEAPONS[lo.weapon]?.atk || 0) * 2 + bonus.atk;
        const def = (ARMORS[elo.armor]?.def || 0) + (enemy.buildings.fort || 0) * 2 + enemyBonus.def;
        const bannerMul = 1 + 0.04 * (clan.buildings.banner || 0);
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
      return { ok: true, event, energy: Math.floor(f.energy), war: this.warView(war, now), finished };
    }, now);
  }
  finishWar(war, now = Date.now(), reason = "time") {
    if (war.status === "finished") return war.result || null; // مرة واحدة فقط
    war.status = "finished"; war.finishedAt = now; war.finishReason = reason;
    const a = this.s.clans[war.aId], b = this.s.clans[war.bId];
    const pctA = war.hp[war.aId] / war.maxHp[war.aId], pctB = war.hp[war.bId] / war.maxHp[war.bId];
    const winner = pctA === pctB ? null : pctA > pctB ? a : b;
    const loser = winner ? (winner === a ? b : a) : null;
    let loot = 0; const payouts = [];
    if (winner && loser) {
      loot = Math.min(WIN_TREASURY_LOOT_CAP, Math.floor(loser.treasury * WIN_TREASURY_LOOT_RATE));
      loser.treasury -= loot; winner.treasury = Math.min(this.treasuryCap(winner), winner.treasury + loot);
      winner.wins++; loser.losses++;
      // Elo
      const expW = 1 / (1 + Math.pow(10, (loser.rating - winner.rating) / 400));
      const delta = Math.max(5, Math.round(32 * (1 - expW)));
      winner.rating += delta; loser.rating = Math.max(100, loser.rating - delta);
      winner.seasonPoints = (winner.seasonPoints || 0) + 100; loser.seasonPoints = (loser.seasonPoints || 0) + 25;
      war.ratingDelta = delta;
    } else { a.draws++; b.draws++; a.seasonPoints += 50; b.seasonPoints += 50; }
    // جوائز مون للمشاركين الفعليين فقط، مقسمة بعدالة، مرة واحدة (حالة الحرب تمنع التكرار)
    for (const [clan, pool] of winner ? [[winner, WIN_COOKIE_POOL], [loser, LOSS_COOKIE_POOL]] : [[a, LOSS_COOKIE_POOL], [b, LOSS_COOKIE_POOL]]) {
      const fighters = Object.entries(war.fighters).filter(([, f]) => f.clanId === clan.id && f.attacks > 0).map(([jid]) => jid);
      if (!fighters.length) continue;
      const each = Math.max(1, Math.floor(pool / fighters.length));
      for (const jid of fighters) {
        const paid = this.currency.earn(jid, each, { type: "clan_war_reward", note: war.id });
        if (paid.ok) payouts.push({ jid, amount: each, clanId: clan.id });
      }
    }
    a.lastWarAt = b.lastWarAt = now;
    war.result = { winnerId: winner?.id || null, winnerName: winner?.name || null, loot, payouts, reason };
    this.log({ kind: "war_end", warId: war.id, text: winner ? `🏆 ${winner.name} هزم ${loser.name} (غنيمة ${loot})` : `🤝 تعادل ${a.name} و${b.name}` });
    this.save();
    this.emit("war_end", { warId: war.id, winnerId: winner?.id || null, loot, notify: [a.leader, b.leader] });
    return war.result;
  }

  /* ---------- المواسم والصدارة ---------- */
  rollSeason(now = Date.now()) {
    const id = seasonIdOf(now);
    if (!this.s.season) { this.s.season = { id, startedAt: now }; return; }
    if (this.s.season.id === id) return;
    const top = this.leaderboard(3);
    const prizes = [5000, 3000, 1500];
    top.forEach((entry, i) => { const c = this.s.clans[entry.id]; if (c && entry.seasonPoints > 0) c.treasury = Math.min(this.treasuryCap(c), c.treasury + prizes[i]); });
    this.s.seasonsArchive = [...(this.s.seasonsArchive || []), { id: this.s.season.id, top: top.map((t) => ({ id: t.id, name: t.name, seasonPoints: t.seasonPoints })) }].slice(-12);
    for (const c of Object.values(this.s.clans)) { c.seasonPoints = 0; c.seasonId = id; }
    this.s.season = { id, startedAt: now };
    this.emit("season_end", { season: id });
  }
  leaderboard(limit = 20) {
    return Object.values(this.s.clans)
      .map((c) => ({ id: c.id, name: c.name, rating: c.rating, wins: c.wins, losses: c.losses, draws: c.draws, seasonPoints: c.seasonPoints || 0, members: c.members.length, power: this.power(c), treasury: c.treasury }))
      .sort((x, y) => y.seasonPoints - x.seasonPoints || y.rating - x.rating || y.wins - x.wins)
      .slice(0, limit);
  }
  clanView(c, viewerJid = "") {
    if (!c) return null;
    return {
      id: c.id, name: c.name, leader: c.leader, members: c.members.length,
      memberList: c.members.map((jid) => ({ jid, role: this.roleOf(c, jid) })),
      role: viewerJid ? this.roleOf(c, viewerJid) : null,
      treasury: c.treasury, treasuryCap: this.treasuryCap(c), rating: c.rating,
      wins: c.wins, losses: c.losses, draws: c.draws, seasonPoints: c.seasonPoints || 0,
      power: this.power(c), maxHp: this.maxHp(c), buildings: { ...c.buildings },
      loadout: viewerJid ? (c.loadouts[viewerJid] || { weapon: "wooden", armor: "cloth" }) : null,
    };
  }
  warView(w, now = Date.now()) {
    if (!w) return null;
    return {
      id: w.id, status: w.status, startsAt: w.startsAt, endsAt: w.endsAt, round: w.round,
      a: { id: w.aId, name: w.aName, hp: w.hp[w.aId], maxHp: w.maxHp[w.aId], shield: now < (w.shieldUntil[w.aId] || 0) },
      b: { id: w.bId, name: w.bName, hp: w.hp[w.bId], maxHp: w.maxHp[w.bId], shield: now < (w.shieldUntil[w.bId] || 0) },
      events: w.events.slice(-30), result: w.result || null,
      fighters: Object.entries(w.fighters).map(([jid, f]) => ({ jid, clanId: f.clanId, damage: f.damage, attacks: f.attacks })).sort((x, y) => y.damage - x.damage).slice(0, 10),
    };
  }
  stateFor(jid, { now = Date.now() } = {}) {
    this.sweep(now);
    const clan = this.clanOf(jid);
    const war = clan ? this.activeWarFor(clan.id, now) : null;
    let energy = null, cooldowns = {};
    if (war && clan && war.status === "active") { const f = this.fighter(war, clan, jid, now); energy = Math.floor(f.energy); cooldowns = f.cooldowns; }
    return {
      ok: true, now, season: this.s.season?.id || seasonIdOf(now),
      me: { jid, balance: this.currency.getBalance(jid), energy, cooldowns, combat: this.combatBonus(jid) },
      clan: this.clanView(clan, jid),
      clans: Object.values(this.s.clans).map((c) => this.clanView(c)).sort((x, y) => y.power - x.power),
      war: this.warView(war, now),
      challenges: Object.values(this.s.challenges).filter((c) => c.status === "pending").map((c) => ({ ...c })),
      leaderboard: this.leaderboard(20),
      log: this.s.log.slice(-30).reverse(),
      catalog: { skills: SKILLS, weapons: WEAPONS, armors: ARMORS, buildings: BUILDINGS },
    };
  }
}
