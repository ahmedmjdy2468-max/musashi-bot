/**
 * Verified LID ↔ phone wallet identity.
 *
 * A pair is recorded only when the same WhatsApp message carries both a
 * @lid and a @s.whatsapp.net alias from Baileys. Bare-number guessing is
 * never used. When both wallet records exist they are summed once, with a
 * before/after checksum; any mismatch rolls the snapshot back.
 */
import { collectMessageSenderAliases, preferredUserJid } from "./identity.js";

const PN = "@s.whatsapp.net";
const LID = "@lid";

function db() {
  if (!global.db || typeof global.db !== "object") global.db = {};
  if (!global.db.identityAliases || typeof global.db.identityAliases !== "object" || Array.isArray(global.db.identityAliases)) {
    global.db.identityAliases = {};
  }
  if (!Array.isArray(global.db.identityMerges)) global.db.identityMerges = [];
  if (!global.db.users || typeof global.db.users !== "object") global.db.users = {};
  return global.db;
}

function isLid(jid) {
  return typeof jid === "string" && jid.endsWith(LID);
}
function isPn(jid) {
  return typeof jid === "string" && jid.endsWith(PN);
}

export function canonicalWalletJid(jid) {
  if (!jid || typeof jid !== "string") return jid;
  const aliases = db().identityAliases;
  const seen = new Set();
  let cur = jid;
  while (aliases[cur] && !seen.has(cur)) {
    seen.add(cur);
    cur = aliases[cur];
  }
  return cur || jid;
}

function num(v) {
  const n = Number(v);
  return Number.isFinite(n) ? n : 0;
}

function walletSnapshot(jid) {
  const store = db();
  const user = store.users[jid] || {};
  const acc = store.bank?.accounts?.[jid] || {};
  const loans = Array.isArray(store.bank?.loans?.[jid]) ? store.bank.loans[jid] : [];
  return {
    mon: num(user.mon ?? user.cookies),
    cookies: num(user.cookies),
    xp: num(user.xp),
    bank: num(acc.balance),
    savings: num(acc.savings),
    vault: num(acc.vault?.amount ?? acc.vault),
    loans: loans.length,
    items: Object.values(user.inventory && typeof user.inventory === "object" ? user.inventory : {})
      .reduce((sum, qty) => sum + Math.max(0, num(qty)), 0),
    certs: Array.isArray(store.bank?.certificates?.[jid]) ? store.bank.certificates[jid].length : 0,
  };
}

function checksum(a, b) {
  return {
    mon: a.mon + b.mon,
    cookies: a.cookies + b.cookies,
    xp: a.xp + b.xp,
    bank: a.bank + b.bank,
    savings: a.savings + b.savings,
    vault: a.vault + b.vault,
    loans: a.loans + b.loans,
    items: a.items + b.items,
    certs: a.certs + b.certs,
  };
}

function sameSum(expected, actual) {
  return ["mon", "cookies", "xp", "bank", "savings", "vault", "loans", "items", "certs"].every((k) => expected[k] === actual[k]);
}

function mergeInventory(canonUser, aliasUser) {
  const aliasBag = aliasUser?.inventory;
  if (!aliasBag || typeof aliasBag !== "object") return;
  const bag = (canonUser.inventory && typeof canonUser.inventory === "object") ? canonUser.inventory : {};
  for (const [id, qty] of Object.entries(aliasBag)) {
    bag[id] = Math.max(0, num(bag[id])) + Math.max(0, num(qty));
  }
  canonUser.inventory = bag;
}

function moveKeyed(store, aliasJid, canonicalJid, mergeFn) {
  if (!store || typeof store !== "object" || store[aliasJid] == null) return;
  if (store[canonicalJid] == null) store[canonicalJid] = store[aliasJid];
  else if (mergeFn) store[canonicalJid] = mergeFn(store[canonicalJid], store[aliasJid]);
  delete store[aliasJid];
}

function clone(value) {
  return value == null ? value : JSON.parse(JSON.stringify(value));
}

function addNum(target, key, extra) {
  target[key] = num(target[key]) + num(extra);
}

/**
 * Merge aliasJid (LID) into canonicalJid (PN). Idempotent.
 * dryRun returns the plan without writing.
 */
export function mergeVerifiedWallets(canonicalJid, aliasJid, { dryRun = false } = {}) {
  if (!isPn(canonicalJid) || !isLid(aliasJid)) {
    return { ok: false, reason: "bad_direction" };
  }
  const store = db();
  if (store.identityAliases[aliasJid] === canonicalJid && !store.users[aliasJid] && !store.bank?.accounts?.[aliasJid]) {
    return { ok: true, alreadyMerged: true, canonicalJid, aliasJid };
  }
  if (store.identityAliases[aliasJid] && store.identityAliases[aliasJid] !== canonicalJid) {
    return { ok: false, reason: "alias_bound_elsewhere" };
  }

  const beforeCanon = walletSnapshot(canonicalJid);
  const beforeAlias = walletSnapshot(aliasJid);
  const expected = checksum(beforeCanon, beforeAlias);

  if (dryRun) {
    return { ok: true, dryRun: true, canonicalJid, aliasJid, expected };
  }

  const snap = {
    usersCanon: clone(store.users[canonicalJid]),
    usersAlias: clone(store.users[aliasJid]),
    bankCanon: clone(store.bank?.accounts?.[canonicalJid]),
    bankAlias: clone(store.bank?.accounts?.[aliasJid]),
    loansCanon: clone(store.bank?.loans?.[canonicalJid]),
    loansAlias: clone(store.bank?.loans?.[aliasJid]),
    certsCanon: clone(store.bank?.certificates?.[canonicalJid]),
    certsAlias: clone(store.bank?.certificates?.[aliasJid]),
    insCanon: clone(store.bank?.insurance?.[canonicalJid]),
    insAlias: clone(store.bank?.insurance?.[aliasJid]),
    schedCanon: clone(store.bank?.scheduled?.[canonicalJid]),
    schedAlias: clone(store.bank?.scheduled?.[aliasJid]),
  };

  try {
    const aliasUser = store.users[aliasJid];
    if (aliasUser) {
      const canonUser = (store.users[canonicalJid] ||= {});
      addNum(canonUser, "mon", aliasUser.mon ?? aliasUser.cookies);
      addNum(canonUser, "xp", aliasUser.xp);
      if (aliasUser.cookies != null || canonUser.cookies != null) {
        addNum(canonUser, "cookies", aliasUser.cookies);
      }
      mergeInventory(canonUser, aliasUser);
      for (const [key, value] of Object.entries(aliasUser)) {
        if (["mon", "cookies", "xp", "inventory"].includes(key)) continue;
        if (canonUser[key] == null) canonUser[key] = clone(value);
      }
      delete store.users[aliasJid];
    }

    if (store.bank && typeof store.bank === "object") {
      store.bank.accounts ||= {};
      const aliasAcc = store.bank.accounts[aliasJid];
      if (aliasAcc) {
        const canonAcc = (store.bank.accounts[canonicalJid] ||= { balance: 0, savings: 0 });
        addNum(canonAcc, "balance", aliasAcc.balance);
        addNum(canonAcc, "savings", aliasAcc.savings);
        if (aliasAcc.vault && typeof aliasAcc.vault === "object") {
          canonAcc.vault = canonAcc.vault && typeof canonAcc.vault === "object" ? canonAcc.vault : { amount: 0, lockedUntil: 0, lockedAt: 0 };
          canonAcc.vault.amount = num(canonAcc.vault.amount) + num(aliasAcc.vault.amount);
          canonAcc.vault.lockedUntil = Math.max(num(canonAcc.vault.lockedUntil), num(aliasAcc.vault.lockedUntil));
        } else {
          addNum(canonAcc, "vault", aliasAcc.vault);
        }
        if (Array.isArray(aliasAcc.log)) {
          canonAcc.log = [...(Array.isArray(canonAcc.log) ? canonAcc.log : []), ...aliasAcc.log].slice(-80);
        }
        if (!canonAcc.bankId && aliasAcc.bankId) canonAcc.bankId = aliasAcc.bankId;
        delete store.bank.accounts[aliasJid];
        if (store.bank.byId && typeof store.bank.byId === "object") {
          for (const [id, owner] of Object.entries(store.bank.byId)) {
            if (owner === aliasJid) store.bank.byId[id] = canonicalJid;
          }
        }
      }
      if (store.bank.loans && Array.isArray(store.bank.loans[aliasJid])) {
        store.bank.loans[canonicalJid] = [
          ...(Array.isArray(store.bank.loans[canonicalJid]) ? store.bank.loans[canonicalJid] : []),
          ...store.bank.loans[aliasJid],
        ];
        delete store.bank.loans[aliasJid];
      }
      store.bank.certificates ||= {};
      moveKeyed(store.bank.certificates, aliasJid, canonicalJid, (canon, alias) => [
        ...(Array.isArray(canon) ? canon : []),
        ...(Array.isArray(alias) ? alias : []),
      ]);
      store.bank.insurance ||= {};
      moveKeyed(store.bank.insurance, aliasJid, canonicalJid, (canon, alias) => ({
        ...alias,
        ...canon,
        until: Math.max(num(canon?.until), num(alias?.until)),
        claims: num(canon?.claims) + num(alias?.claims),
      }));
      store.bank.scheduled ||= {};
      moveKeyed(store.bank.scheduled, aliasJid, canonicalJid, (canon, alias) => [
        ...(Array.isArray(canon) ? canon : []),
        ...(Array.isArray(alias) ? alias : []),
      ]);
    }

    store.identityAliases[aliasJid] = canonicalJid;
    const after = walletSnapshot(canonicalJid);
    const leftover = walletSnapshot(aliasJid);
    if (!sameSum(expected, checksum(after, leftover))) {
      throw new Error("checksum_mismatch");
    }
    store.identityMerges.push({
      at: Date.now(),
      canonicalJid,
      aliasJid,
      expected,
    });
    if (store.identityMerges.length > 200) store.identityMerges.splice(0, store.identityMerges.length - 200);
    store.touch?.();
    return { ok: true, merged: true, canonicalJid, aliasJid, expected };
  } catch (err) {
    if (snap.usersCanon === undefined) delete store.users[canonicalJid];
    else store.users[canonicalJid] = snap.usersCanon;
    if (snap.usersAlias === undefined) delete store.users[aliasJid];
    else store.users[aliasJid] = snap.usersAlias;
    if (store.bank) {
      store.bank.accounts ||= {};
      if (snap.bankCanon === undefined) delete store.bank.accounts[canonicalJid];
      else store.bank.accounts[canonicalJid] = snap.bankCanon;
      if (snap.bankAlias === undefined) delete store.bank.accounts[aliasJid];
      else store.bank.accounts[aliasJid] = snap.bankAlias;
      if (store.bank.loans) {
        if (snap.loansCanon === undefined) delete store.bank.loans[canonicalJid];
        else store.bank.loans[canonicalJid] = snap.loansCanon;
        if (snap.loansAlias === undefined) delete store.bank.loans[aliasJid];
        else store.bank.loans[aliasJid] = snap.loansAlias;
      }
      store.bank.certificates ||= {};
      if (snap.certsCanon === undefined) delete store.bank.certificates[canonicalJid];
      else store.bank.certificates[canonicalJid] = snap.certsCanon;
      if (snap.certsAlias === undefined) delete store.bank.certificates[aliasJid];
      else store.bank.certificates[aliasJid] = snap.certsAlias;
      store.bank.insurance ||= {};
      if (snap.insCanon === undefined) delete store.bank.insurance[canonicalJid];
      else store.bank.insurance[canonicalJid] = snap.insCanon;
      if (snap.insAlias === undefined) delete store.bank.insurance[aliasJid];
      else store.bank.insurance[aliasJid] = snap.insAlias;
      store.bank.scheduled ||= {};
      if (snap.schedCanon === undefined) delete store.bank.scheduled[canonicalJid];
      else store.bank.scheduled[canonicalJid] = snap.schedCanon;
      if (snap.schedAlias === undefined) delete store.bank.scheduled[aliasJid];
      else store.bank.scheduled[aliasJid] = snap.schedAlias;
    }
    return { ok: false, reason: err?.message || "merge_failed" };
  }
}

/**
 * Read verified aliases from a live message and, when both sides exist,
 * bind the LID wallet to the phone wallet.
 */
export function adoptVerifiedIdentity(message) {
  const aliases = collectMessageSenderAliases(message).filter((j) => isLid(j) || isPn(j));
  const pn = aliases.find(isPn) || (isPn(message?.sender) ? message.sender : null);
  const lid = aliases.find(isLid) || (isLid(message?.sender) ? message.sender : null);
  if (!pn || !lid) {
    if (message?.sender) message.sender = canonicalWalletJid(message.sender);
    return { ok: true, adopted: false };
  }
  const preferred = preferredUserJid([pn, lid]);
  if (preferred !== pn) return { ok: false, reason: "prefer_pn_failed" };
  const result = mergeVerifiedWallets(pn, lid);
  if (message) message.sender = pn;
  return result;
}
