/**
 * Central Identity Resolver for MUSASHI.
 * A LID and PN are same person ONLY when verified source presents both.
 * Equal bare digits across hosts are never evidence.
 */
export const PN_SUFFIX = "@s.whatsapp.net";
export const LID_SUFFIX = "@lid";
export const GROUP_SUFFIX = "@g.us";
const PN_RE = /^\d{6,20}@s\.whatsapp\.net$/;
const LID_RE = /^\d{6,20}@lid$/;
export function normalizeJid(value) {
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  const at = trimmed.lastIndexOf("@");
  if (at <= 0 || at === trimmed.length - 1) return null;
  const user = trimmed.slice(0, at).split(":")[0];
  const host = trimmed.slice(at + 1).toLowerCase();
  if (!user || !/^[a-z0-9.-]+$/.test(host)) return null;
  return `${user}@${host}`;
}
export const isPnJid = (v) => PN_RE.test(normalizeJid(v) || "");
export const isLidJid = (v) => LID_RE.test(normalizeJid(v) || "");
export function bareUser(jid) { const n = normalizeJid(jid); return n ? n.split("@")[0] || null : null; }
export function isJid(value) { const n = normalizeJid(value); return !!n && !n.endsWith("@newsletter") && !n.endsWith("@broadcast"); }
export function collectAliases(participantOrJid, extra = []) {
  const aliases = new Set();
  const add = (v) => { const n = normalizeJid(v); if (n && (PN_RE.test(n) || LID_RE.test(n))) aliases.add(n); };
  if (typeof participantOrJid === "string") add(participantOrJid);
  else if (participantOrJid && typeof participantOrJid === "object") {
    add(participantOrJid.phoneNumber); add(participantOrJid.id); add(participantOrJid.jid);
    add(participantOrJid.lid); add(participantOrJid.participant);
    add(participantOrJid.participantPn); add(participantOrJid.participantAlt);
  }
  for (const v of extra) add(v);
  return [...aliases];
}
export function collectMessageSenderAliases(message) {
  if (!message) return [];
  const key = message.key || {};
  const remote = normalizeJid(key.remoteJid);
  const privateRemote = remote && !remote.endsWith(GROUP_SUFFIX) ? remote : null;
  return collectAliases(null, [message.sender, key.participant, key.participantAlt, key.participantPn,
    privateRemote, privateRemote ? key.remoteJidAlt : null, message.participant, message.participantPn]);
}
export function preferredUserJid(aliases) {
  const list = Array.isArray(aliases) ? collectAliases(null, aliases) : collectAliases(aliases);
  const pns = [...new Set(list.filter((j) => PN_RE.test(j)))];
  const lids = [...new Set(list.filter((j) => LID_RE.test(j)))];
  if (pns.length > 1 || lids.length > 1) return null;
  return pns[0] || lids[0] || null;
}
export function identitiesMatch(a, b) {
  const setA = new Set(Array.isArray(a) ? collectAliases(null, a) : collectAliases(a));
  const setB = new Set(Array.isArray(b) ? collectAliases(null, b) : collectAliases(b));
  for (const x of setA) if (setB.has(x)) return true;
  return false;
}
export function findRecordByAliases(map, senderAliases, groupJid = null) {
  if (!map || typeof map !== "object") return null;
  const senders = new Set(collectAliases(null, Array.isArray(senderAliases) ? senderAliases : collectAliases(senderAliases)));
  if (!senders.size) return null;
  for (const alias of senders) {
    if (!Object.prototype.hasOwnProperty.call(map, alias)) continue;
    const direct = map[alias];
    // Records stored in a group's own map (e.g. linkedReceptionMembers on the
    // primary group) may carry no receptionGroupJid, or only a source group;
    // absence is not a mismatch. A present, different receptionGroupJid is.
    if (direct && (!groupJid || !direct.receptionGroupJid || direct.receptionGroupJid === groupJid)) return direct;
  }
  const seen = new Set();
  for (const record of Object.values(map)) {
    if (!record || typeof record !== "object") continue;
    const key = record.userJid || record.participantJids?.[0];
    if (key && seen.has(key)) continue;
    if (key) seen.add(key);
    if (groupJid && record.receptionGroupJid && record.receptionGroupJid !== groupJid) continue;
    const recordAliases = collectAliases(null, [record.userJid,
      ...(Array.isArray(record.participantJids) ? record.participantJids : [])]);
    if (identitiesMatch([...senders], recordAliases)) return record;
  }
  return null;
}
export function verifiedAliasPair(source) {
  if (!source || typeof source !== "object") return null;
  const key = source.key && typeof source.key === "object" ? source.key : source;
  const candidates = [];
  const push = (a, b, proofSource) => {
    const x = normalizeJid(a), y = normalizeJid(b);
    if (!x || !y) return;
    if (LID_RE.test(x) && PN_RE.test(y)) candidates.push({ aliasJid: x, canonicalJid: y, source: proofSource });
    else if (PN_RE.test(x) && LID_RE.test(y)) candidates.push({ aliasJid: y, canonicalJid: x, source: proofSource });
  };
  push(key.participant, key.participantAlt, "message.key.participantAlt");
  push(key.participant, key.participantPn, "message.key.participantPn");
  const remote = normalizeJid(key.remoteJid);
  if (remote && !remote.endsWith(GROUP_SUFFIX)) push(remote, key.remoteJidAlt, "message.key.remoteJidAlt");
  push(source.lid, source.phoneNumber, "groupParticipant.phoneNumber");
  push(source.id, source.phoneNumber, "groupParticipant.phoneNumber");
  push(source.participant, source.participantPn, "participant.participantPn");
  if (!candidates.length) return null;
  const first = candidates[0];
  if (candidates.some((c) => c.aliasJid !== first.aliasJid || c.canonicalJid !== first.canonicalJid)) return null;
  return first;
}
const locks = new Map();
export async function withIdentityLock(key, fn) {
  const lockKey = String(key || "global");
  const prev = locks.get(lockKey) || Promise.resolve();
  let release;
  const gate = new Promise((resolve) => { release = resolve; });
  const current = prev.then(() => gate);
  locks.set(lockKey, current);
  try { await prev; return await fn(); }
  finally { release(); if (locks.get(lockKey) === current) locks.delete(lockKey); }
}
export const Identity = { normalizeJid, bareUser, isJid, isPnJid, isLidJid, collectAliases,
  collectMessageSenderAliases, preferredUserJid, identitiesMatch, findRecordByAliases,
  verifiedAliasPair, withIdentityLock, PN_SUFFIX, LID_SUFFIX, GROUP_SUFFIX };
export default Identity;
