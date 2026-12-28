/**
 * Verified LID -> PN identity merge (clean rebuild of PR #92).
 *
 * Hard rules:
 * - Only an explicit verified proof pair merges. No bare-digit guessing.
 * - Corrupt/negative/non-safe money rejects the merge; never coerced to 0
 *   and never created from arrays/booleans/exponent strings.
 * - Daily limits/cooldown counters take the stricter (summed/max) value.
 * - Unknown conflicting fields are archived, not silently dropped.
 * - A backup is taken first when db.createBackup exists; state is flushed
 *   when db.flushSync exists. Any failure restores the full snapshot.
 * This module has no automatic caller for merging existing balances: callers
 * must pass proof from verifiedAliasPair() (same-event participantAlt /
 * participantPn / remoteJidAlt / group participant phoneNumber).
 */
import { normalizeJid, isPnJid, isLidJid, verifiedAliasPair } from "../../core/identity.js";

const PROOF_SOURCES = new Set([
  "message.key.participantAlt", "message.key.participantPn",
  "message.key.remoteJidAlt", "groupParticipant.phoneNumber",
  "participant.participantPn",
]);
const plain = (v) => v !== null && typeof v === "object" && !Array.isArray(v);
const has = (o, k) => !!o && Object.prototype.hasOwnProperty.call(o, k);
const clone = (v) => v === undefined ? undefined : structuredClone(v);
const fail = (error, extra = {}) => ({ ok: false, error, ...extra });

/** Strict stored integer: number safe-integer or plain digit string only. */
export function strictStoredInt(value, { allowNegative = false } = {}) {
  if (value === undefined || value === null) return 0;
  let n;
  if (typeof value === "number") n = value;
  else if (typeof value === "string" && /^-?\d+$/.test(value.trim())) n = Number(value.trim());
  else return null;
  if (!Number.isSafeInteger(n)) return null;
  if (!allowNegative && n < 0) return null;
  return n;
}
function sumStrict(a, b, label, errors) {
  const x = strictStoredInt(a), y = strictStoredInt(b);
  if (x === null || y === null || !Number.isSafeInteger(x + y)) { errors.push(label); return 0; }
  return x + y;
}
function maxStrict(a, b, label, errors) {
  const x = strictStoredInt(a), y = strictStoredInt(b);
  if (x === null || y === null) { errors.push(label); return 0; }
  return Math.max(x, y);
}
const dayNorm = (d) => {
  const m = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(String(d || ""));
  return m ? `${m[1]}-${m[2].padStart(2, "0")}-${m[3].padStart(2, "0")}` : null;
};
const todayKey = (now) => { const d = new Date(now); return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}-${String(d.getUTCDate()).padStart(2, "0")}`; };

export function resolveCanonicalJid(db, jid) {
  const n = normalizeJid(jid);
  if (!n) return jid;
  if (!isLidJid(n)) return n;
  const rec = db?.identityAliases?.[n];
  const target = normalizeJid(typeof rec === "string" ? rec : rec?.canonicalJid || rec?.pn);
  return target && isPnJid(target) ? target : n;
}

/** Record only a same-event verified pair. Conflict never overwrites. */
export function recordVerifiedAlias(db, source, { now = Date.now() } = {}) {
  if (!db || typeof db !== "object") return fail("db غير صالح");
  const pair = verifiedAliasPair(source);
  if (!pair) return fail("لا إثبات LID/PN موثّق في هذا الحدث", { code: "no_proof" });
  db.identityAliases ??= {};
  const existing = db.identityAliases[pair.aliasJid];
  const existingTarget = normalizeJid(typeof existing === "string" ? existing : existing?.canonicalJid || existing?.pn);
  if (existingTarget && existingTarget !== pair.canonicalJid)
    return fail("تعارض ربط LID بأساسي آخر — لم يُكتب شيء", { code: "alias_conflict" });
  if (!existingTarget) {
    db.identityAliases[pair.aliasJid] = { canonicalJid: pair.canonicalJid, source: pair.source, firstSeen: now, lastSeen: now };
    db.touch?.();
  } else if (plain(existing)) existing.lastSeen = now;
  return { ok: true, ...pair, already: !!existingTarget };
}

function totalsOf(db, jid, errors) {
  const user = has(db.users, jid) ? db.users[jid] : {};
  const acc = db.bank?.accounts?.[jid] || {};
  const loans = Array.isArray(db.bank?.loans?.[jid]) ? db.bank.loans[jid] : [];
  let loanRemaining = 0;
  for (const loan of loans) {
    if (!plain(loan)) { errors.push(`loan:${jid}`); continue; }
    if (loan.status === "closed") continue;
    const total = strictStoredInt(loan.total), paid = strictStoredInt(loan.paid);
    if (total === null || paid === null || paid > total + (strictStoredInt(loan.lateFeesPaid) ?? 0)) errors.push(`loan:${loan.id || jid}`);
    else loanRemaining += Math.max(0, total - paid);
  }
  const certs = Array.isArray(db.bank?.certificates?.[jid]) ? db.bank.certificates[jid] : [];
  let certPrincipal = 0;
  for (const c of certs) {
    const p = strictStoredInt(c?.principal ?? c?.amount);
    if (p === null) errors.push(`certificate:${c?.id || jid}`); else certPrincipal += p;
  }
  const t = {
    wallet: sumStrict(user.mon, user.cookies, `wallet:${jid}`, errors),
    balance: strictStoredInt(acc.balance), savings: strictStoredInt(acc.savings),
    vault: strictStoredInt(acc.vault?.amount), xp: strictStoredInt(user.xp),
    loanRemaining, certPrincipal,
  };
  for (const [k, v] of Object.entries(t)) if (v === null) { errors.push(`${k}:${jid}`); t[k] = 0; }
  return t;
}

function mergeUnknown(canonical, alias, archive, path, report) {
  for (const [k, v] of Object.entries(alias || {})) {
    if (!has(canonical, k) || canonical[k] === null || canonical[k] === undefined) { canonical[k] = clone(v); continue; }
    if (JSON.stringify(canonical[k]) === JSON.stringify(v)) continue;
    archive[`${path}.${k}`] = clone(v);
    report.conflicts.push(`${path}.${k}`);
  }
}

export function mergeVerifiedIdentity(db, { canonicalJid, aliasJid, proof, dryRun = false, now = Date.now(), actor = null } = {}) {
  if (!db || typeof db !== "object") return fail("db غير صالح");
  const canonical = normalizeJid(canonicalJid), alias = normalizeJid(aliasJid);
  if (!canonical || !isPnJid(canonical)) return fail("الأساسي يجب أن يكون PN صالحاً", { code: "bad_canonical" });
  if (!alias || !isLidJid(alias)) return fail("البديل يجب أن يكون LID صالحاً", { code: "bad_alias" });
  if (!proof || proof.canonicalJid !== canonical || proof.aliasJid !== alias || !PROOF_SOURCES.has(proof.source))
    return fail("إثبات موثّق مطابق مطلوب — لا تخمين LID/PN", { code: "no_proof" });

  db.identityAliases ??= {}; db.identityMerges ??= {};
  const existing = db.identityAliases[alias];
  const existingTarget = normalizeJid(typeof existing === "string" ? existing : existing?.canonicalJid || existing?.pn);
  if (existingTarget && existingTarget !== canonical)
    return fail("LID مربوط بأساسي آخر", { code: "alias_conflict" });
  if (existingTarget === canonical && !has(db.users, alias) && !db.bank?.accounts?.[alias])
    return { ok: true, alreadyMerged: true, canonicalJid: canonical, aliasJid: alias };

  const errors = [];
  const beforeC = totalsOf(db, canonical, errors), beforeA = totalsOf(db, alias, errors);
  const userC0 = has(db.users, canonical) ? db.users[canonical] : {};
  const userA0 = has(db.users, alias) ? db.users[alias] : {};
  if (userC0.loan && userA0.loan) errors.push("user.loan:both");
  for (const u of [userC0, userA0]) if (u.loan && strictStoredInt(u.loan.debt) === null) errors.push("user.loan.debt");
  if (errors.length) return fail("بيانات مالية فاسدة/سالبة — رُفض الدمج بلا تعديل", { code: "corrupt_money", errors: [...new Set(errors)] });

  const report = { canonicalJid: canonical, aliasJid: alias, source: proof.source, dryRun,
    before: { canonical: beforeC, alias: beforeA }, conflicts: [], moved: [], warnings: [] };
  if (dryRun) {
    report.after = Object.fromEntries(Object.keys(beforeC).map((k) => [k, beforeC[k] + beforeA[k]]));
    return { ok: true, ...report };
  }

  // Backup first (real UltraDB), then full snapshot for rollback.
  let backup = null;
  try { if (typeof db.createBackup === "function") backup = db.createBackup(); }
  catch { return fail("فشلت النسخة الاحتياطية — رُفض الدمج", { code: "backup_failed" }); }
  if (typeof db.createBackup === "function" && !backup)
    return fail("لم تُنشأ نسخة احتياطية — رُفض الدمج", { code: "backup_failed" });
  report.backup = backup ? String(backup) : null;

  const snapshot = {};
  for (const k of ["users", "bank", "transactions", "gameStats", "gameDaily", "bossRaids", "identityAliases", "identityMerges"])
    snapshot[k] = clone(db[k]);
  const restore = () => { for (const [k, v] of Object.entries(snapshot)) { if (v === undefined) delete db[k]; else db[k] = v; } };

  try {
    db.users ??= {}; db.bank ??= {};
    db.bank.accounts ??= {}; db.bank.loans ??= {}; db.bank.byId ??= {};
    db.bank.certificates ??= {}; db.bank.insurance ??= {}; db.bank.scheduled ??= {};
    const userC = clone(userC0), userA = clone(userA0);
    const accC = clone(db.bank.accounts[canonical] || {}), accA = clone(db.bank.accounts[alias] || {});
    const archive = {};
    const errs = [];
    userC.mon = sumStrict(userC.mon, userC.cookies, "walletC", errs) + sumStrict(userA.mon, userA.cookies, "walletA", errs);
    delete userC.cookies;
    userC.xp = sumStrict(userC.xp, userA.xp, "xp", errs);
    userC.level = maxStrict(userC.level, userA.level, "level", errs);
    if (!userC.loan && userA.loan) userC.loan = clone(userA.loan);
    // samurai daily transfer counter: stricter = summed when same day
    if (plain(userA.samurai)) {
      userC.samurai = plain(userC.samurai) ? userC.samurai : {};
      const sC = userC.samurai, sA = userA.samurai;
      if (dayNorm(sC.transferDay) && dayNorm(sC.transferDay) === dayNorm(sA.transferDay))
        sC.transferredToday = sumStrict(sC.transferredToday, sA.transferredToday, "samurai.transferredToday", errs);
      else if ((dayNorm(sA.transferDay) || "") > (dayNorm(sC.transferDay) || "")) {
        sC.transferDay = sA.transferDay; sC.transferredToday = strictStoredInt(sA.transferredToday) ?? 0;
      }
      const sArchive = {};
      mergeUnknown(sC, Object.fromEntries(Object.entries(sA).filter(([k]) => !["transferDay", "transferredToday"].includes(k))), sArchive, "user.samurai", report);
      Object.assign(archive, sArchive);
    }
    const handledUser = new Set(["mon", "cookies", "xp", "level", "loan", "samurai"]);
    mergeUnknown(userC, Object.fromEntries(Object.entries(userA).filter(([k]) => !handledUser.has(k))), archive, "user", report);

    accC.balance = sumStrict(accC.balance, accA.balance, "balance", errs);
    accC.savings = sumStrict(accC.savings, accA.savings, "savings", errs);
    // Savings clock resets to now: combined balance earns no retroactive
    // interest for either side's partial period (stricter, documented).
    if (accC.savings > 0) { accC.savingsSince = now; accC.lastInterestAt = now; }
    const vaultC = plain(accC.vault) ? accC.vault : {}, vaultA = plain(accA.vault) ? accA.vault : {};
    accC.vault = { amount: sumStrict(vaultC.amount, vaultA.amount, "vault", errs),
      lockedUntil: Math.max(strictStoredInt(vaultC.lockedUntil) ?? 0, strictStoredInt(vaultA.lockedUntil) ?? 0),
      lockedAt: Math.min(...[vaultC.lockedAt, vaultA.lockedAt].map((v) => strictStoredInt(v)).filter((v) => v > 0), now),
      days: Math.max(strictStoredInt(vaultC.days) ?? 0, strictStoredInt(vaultA.days) ?? 0) };
    // daily: sum counters for the latest day present (normalized), ops union
    const dC = plain(accC.daily) ? accC.daily : {}, dA = plain(accA.daily) ? accA.daily : {};
    const dayC = dayNorm(dC.day), dayA = dayNorm(dA.day);
    const latestDay = [dayC, dayA].filter(Boolean).sort().at(-1) || todayKey(now);
    const daily = { day: latestDay, ops: [...(Array.isArray(dC.ops) ? dC.ops : []), ...(Array.isArray(dA.ops) ? dA.ops : [])].sort((a, b) => a - b) };
    for (const f of ["deposit", "withdraw", "transferOut"])
      daily[f] = sumStrict(dayC === latestDay ? dC[f] : 0, dayA === latestDay ? dA[f] : 0, `daily.${f}`, errs);
    if (dC.legacyClassicFolded || dA.legacyClassicFolded)
      daily.legacyClassicFolded = [dC.legacyClassicFolded, dA.legacyClassicFolded].filter(Boolean).sort().at(-1);
    accC.daily = daily;
    // certBuyDaily: summed same day, else latest day (stricter cap usage)
    const cbC = plain(accC.certBuyDaily) ? accC.certBuyDaily : {}, cbA = plain(accA.certBuyDaily) ? accA.certBuyDaily : {};
    const cbDay = [dayNorm(cbC.day), dayNorm(cbA.day)].filter(Boolean).sort().at(-1);
    if (cbDay) accC.certBuyDaily = { day: cbDay, total: sumStrict(
      dayNorm(cbC.day) === cbDay ? cbC.total : 0, dayNorm(cbA.day) === cbDay ? cbA.total : 0, "certBuyDaily", errs) };
    // credit: stricter = lower score, summed taken/repaid/late, latest cooldown
    const crC = plain(accC.credit) ? accC.credit : {}, crA = plain(accA.credit) ? accA.credit : {};
    accC.credit = {
      score: Math.min(strictStoredInt(crC.score) ?? 0, strictStoredInt(crA.score) ?? 0),
      taken: sumStrict(crC.taken, crA.taken, "credit.taken", errs),
      repaid: sumStrict(crC.repaid, crA.repaid, "credit.repaid", errs),
      late: sumStrict(crC.late, crA.late, "credit.late", errs),
      lastRepaidAt: Math.max(strictStoredInt(crC.lastRepaidAt) ?? 0, strictStoredInt(crA.lastRepaidAt) ?? 0),
    };
    accC.log = [...(Array.isArray(accA.log) ? accA.log : []), ...(Array.isArray(accC.log) ? accC.log : [])]
      .sort((a, b) => (a?.at || 0) - (b?.at || 0)); // full history, no silent trim
    accC.idem = { ...(plain(accA.idem) ? accA.idem : {}), ...(plain(accC.idem) ? accC.idem : {}) };
    for (const k of Object.keys(accA.idem || {})) if (has(accC.idem, k) && JSON.stringify(accA.idem[k]) !== JSON.stringify(accC.idem[k])) {
      archive[`acc.idem.${k}`] = clone(accA.idem[k]); report.conflicts.push(`acc.idem.${k}`);
    }
    accC.createdAt = Math.min(...[accC.createdAt, accA.createdAt].map((v) => strictStoredInt(v)).filter((v) => v > 0), now);
    const handledAcc = new Set(["balance", "savings", "savingsSince", "lastInterestAt", "vault", "daily",
      "certBuyDaily", "credit", "log", "idem", "createdAt", "bankId", "number", "loanId"]);
    mergeUnknown(accC, Object.fromEntries(Object.entries(accA).filter(([k]) => !handledAcc.has(k))), archive, "acc", report);
    if (errs.length) throw Object.assign(new Error("corrupt"), { code: "corrupt_money", errors: errs });

    // Loans: keep every loan; rename colliding alias ids deterministically.
    const loansC = clone(Array.isArray(db.bank.loans[canonical]) ? db.bank.loans[canonical] : []);
    const loansA = clone(Array.isArray(db.bank.loans[alias]) ? db.bank.loans[alias] : []);
    const ids = new Set(loansC.map((l) => l?.id).filter(Boolean));
    for (const loan of loansA) {
      if (loan?.id && ids.has(loan.id)) { loan.id = `${loan.id}-lid`; report.warnings.push("loan id renamed"); }
      if (loan?.id) ids.add(loan.id);
      loansC.push(loan);
    }
    const active = loansC.filter((l) => l && l.status !== "closed" && (strictStoredInt(l.total) ?? 0) > (strictStoredInt(l.paid) ?? 0));
    if (active.length > 1) report.warnings.push(`${active.length} active loans: activeLoan shows first; all preserved in totals`);
    accC.loanId = active[0]?.id || accC.loanId || null;

    // Certificates / scheduled: concat with id collision rename. Insurance:
    // keep later expiry, summed claims (stricter).
    const concatOwned = (store, label) => {
      const a = clone(Array.isArray(store[canonical]) ? store[canonical] : []);
      const b = clone(Array.isArray(store[alias]) ? store[alias] : []);
      const seen = new Set(a.map((x) => x?.id).filter(Boolean));
      for (const item of b) {
        if (item?.id && seen.has(item.id)) { item.id = `${item.id}-lid`; report.warnings.push(`${label} id renamed`); }
        if (item?.id) seen.add(item.id);
        a.push(item);
      }
      if (a.length) { store[canonical] = a; report.moved.push(label); }
      delete store[alias];
    };
    concatOwned(db.bank.certificates, "certificates");
    concatOwned(db.bank.scheduled, "scheduled");
    const insC = db.bank.insurance[canonical], insA = db.bank.insurance[alias];
    if (insA) {
      db.bank.insurance[canonical] = plain(insC) ? {
        ...clone(insC), until: Math.max(strictStoredInt(insC.until) ?? 0, strictStoredInt(insA.until) ?? 0),
        claims: sumStrict(insC.claims, insA.claims, "insurance.claims", errs),
        startedAt: Math.min(...[insC.startedAt, insA.startedAt].map((v) => strictStoredInt(v)).filter((v) => v > 0), now),
      } : clone(insA);
      delete db.bank.insurance[alias]; report.moved.push("insurance");
    }
    // Transactions + generic jid-keyed slices
    db.transactions ??= {};
    const tx = [...(Array.isArray(db.transactions[alias]) ? db.transactions[alias] : []),
      ...(Array.isArray(db.transactions[canonical]) ? db.transactions[canonical] : [])];
    if (tx.length) { db.transactions[canonical] = tx; report.moved.push("transactions"); }
    delete db.transactions[alias];
    for (const slice of ["gameStats", "gameDaily"]) {
      if (!plain(db[slice]) || !has(db[slice], alias)) continue;
      if (!has(db[slice], canonical)) db[slice][canonical] = clone(db[slice][alias]);
      else if (plain(db[slice][canonical]) && plain(db[slice][alias]))
        mergeUnknown(db[slice][canonical], db[slice][alias], archive, slice, report);
      else { archive[slice] = clone(db[slice][alias]); report.conflicts.push(slice); }
      delete db[slice][alias]; report.moved.push(slice);
    }
    if (plain(db.bossRaids?.cooldowns) && has(db.bossRaids.cooldowns, alias)) {
      const cd = db.bossRaids.cooldowns;
      cd[canonical] = Math.max(strictStoredInt(cd[canonical]) ?? 0, strictStoredInt(cd[alias]) ?? 0); // stricter cooldown
      delete cd[alias]; report.moved.push("bossRaids.cooldowns");
    }
    if (Object.keys(archive).length) userC.identityMergeArchive = { ...(plain(userC.identityMergeArchive) ? userC.identityMergeArchive : {}), ...archive };

    // Bank IDs: canonical keeps its own; alias id retired but still resolves
    // to canonical so old transfers land on the merged account, not a new one.
    const retired = [];
    for (const [id, jid] of Object.entries(db.bank.byId)) if (jid === alias) { db.bank.byId[id] = canonical; retired.push(id); }
    if (accA.bankId && !retired.includes(accA.bankId)) { db.bank.byId[accA.bankId] = canonical; retired.push(accA.bankId); }
    report.retiredBankIds = retired;

    db.users[canonical] = userC;
    if (has(db.users, alias)) delete db.users[alias];
    db.bank.accounts[canonical] = accC;
    delete db.bank.accounts[alias];
    if (loansC.length) db.bank.loans[canonical] = loansC;
    delete db.bank.loans[alias];

    const after = totalsOf(db, canonical, errs);
    for (const k of Object.keys(beforeC))
      if (after[k] !== beforeC[k] + beforeA[k]) errs.push(`totals:${k}`);
    if (errs.length) throw Object.assign(new Error("totals mismatch"), { code: "totals_mismatch", errors: errs });
    report.after = after;

    db.identityAliases[alias] = { canonicalJid: canonical, source: proof.source, firstSeen: existing?.firstSeen || now, lastSeen: now, mergedAt: now };
    db.identityMerges[alias] = { canonicalJid: canonical, at: now, actor, source: proof.source,
      before: report.before, after, conflicts: report.conflicts, retiredBankIds: retired, backup: report.backup };
    if (typeof db.flushSync === "function" && db.flushSync() === false)
      throw Object.assign(new Error("flush failed"), { code: "flush_failed" });
    db.touch?.();
    return { ok: true, ...report };
  } catch (e) {
    restore();
    return fail(`فشل الدمج واستُرجعت الحالة كاملة (${e.code || e.message})`, { code: e.code || "merge_failed", errors: e.errors || [] });
  }
}
export default { resolveCanonicalJid, recordVerifiedAlias, mergeVerifiedIdentity, strictStoredInt };
