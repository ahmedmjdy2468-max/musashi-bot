/**
 * Central Identity Resolver for MUSASHI
 * Handles PN (@s.whatsapp.net) vs LID (@lid) matching reliably.
 * Never rely on plain phone-number string equality alone.
 */

const PN_SUFFIX = "@s.whatsapp.net";
const LID_SUFFIX = "@lid";
const GROUP_SUFFIX = "@g.us";

/**
 * Normalize a JID string (trim, lowercase host part for comparison safety).
 */
export function normalizeJid(value) {
  if (typeof value !== "string" || !value.includes("@")) return null;
  const trimmed = value.trim();
  if (!trimmed) return null;
  // Keep device/session suffixes if present (e.g. 123:45@s.whatsapp.net)
  return trimmed;
}

/**
 * Extract the bare user part before @ (without device suffix).
 */
export function bareUser(jid) {
  const n = normalizeJid(jid);
  if (!n) return null;
  const user = n.split("@")[0] || "";
  return user.split(":")[0] || null;
}

/**
 * True if the value looks like a WhatsApp user or group JID.
 */
export function isJid(value) {
  return typeof value === "string" && value.includes("@") && !value.includes("@newsletter");
}

/**
 * Collect every known alias for a participant object or raw JID string.
 * Accepts Baileys participant shapes from group-participants.update and messages.
 */
export function collectAliases(participantOrJid, extra = []) {
  const aliases = new Set();
  const add = (v) => {
    const n = normalizeJid(v);
    if (n) aliases.add(n);
  };

  if (typeof participantOrJid === "string") {
    add(participantOrJid);
  } else if (participantOrJid && typeof participantOrJid === "object") {
    add(participantOrJid.phoneNumber);
    add(participantOrJid.id);
    add(participantOrJid.jid);
    add(participantOrJid.lid);
    add(participantOrJid.participant);
    add(participantOrJid.participantPn);
    add(participantOrJid.participantAlt);
  }

  for (const v of extra) add(v);
  return [...aliases];
}

/**
 * Collect sender aliases from a processed message object (meowsab / Baileys).
 */
export function collectMessageSenderAliases(message) {
  if (!message) return [];
  return collectAliases(null, [
    message.sender,
    message.key?.participant,
    message.key?.participantAlt,
    message.key?.participantPn,
    message.key?.remoteJidAlt,
    message.participant,
    message.participantPn,
  ]);
}

/**
 * Prefer phone-number JID when available; fall back to any valid alias.
 */
export function preferredUserJid(aliases) {
  const list = Array.isArray(aliases) ? aliases : collectAliases(aliases);
  const pn = list.find((j) => j.endsWith(PN_SUFFIX));
  if (pn) return pn;
  const any = list.find((j) => isJid(j) && !j.endsWith(GROUP_SUFFIX));
  return any || list[0] || null;
}

/**
 * Check whether two alias sets refer to the same WhatsApp identity.
 */
export function identitiesMatch(a, b) {
  const setA = new Set(Array.isArray(a) ? a.map(normalizeJid).filter(Boolean) : collectAliases(a));
  const setB = new Set(Array.isArray(b) ? b.map(normalizeJid).filter(Boolean) : collectAliases(b));
  for (const x of setA) {
    if (setB.has(x)) return true;
  }
  // Same bare number across different hosts (pn vs lid) is treated as a weak match
  // only when both sides have a numeric bare user.
  const bareA = new Set([...setA].map(bareUser).filter(Boolean));
  const bareB = new Set([...setB].map(bareUser).filter(Boolean));
  for (const x of bareA) {
    if (/^\d{6,}$/.test(x) && bareB.has(x)) return true;
  }
  return false;
}

/**
 * Find a pending/registration record whose stored aliases intersect the sender aliases.
 */
export function findRecordByAliases(map, senderAliases, groupJid = null) {
  if (!map || typeof map !== "object") return null;
  const senders = new Set(
    (Array.isArray(senderAliases) ? senderAliases : collectAliases(senderAliases))
      .map(normalizeJid)
      .filter(Boolean)
  );
  if (!senders.size) return null;

  // Direct key hit
  for (const alias of senders) {
    const direct = map[alias];
    if (direct && (!groupJid || direct.receptionGroupJid === groupJid || !direct.receptionGroupJid)) {
      return direct;
    }
  }

  // Scan values for participantJids intersection
  const seen = new Set();
  for (const record of Object.values(map)) {
    if (!record || typeof record !== "object") continue;
    const key = record.userJid || record.participantJids?.[0];
    if (key && seen.has(key)) continue;
    if (key) seen.add(key);
    if (groupJid && record.receptionGroupJid && record.receptionGroupJid !== groupJid) continue;
    const recordAliases = new Set(
      [
        record.userJid,
        ...(Array.isArray(record.participantJids) ? record.participantJids : []),
      ]
        .map(normalizeJid)
        .filter(Boolean)
    );
    for (const a of senders) {
      if (recordAliases.has(a)) return record;
    }
    if (identitiesMatch([...senders], [...recordAliases])) return record;
  }
  return null;
}

/**
 * In-memory per-key async lock to serialize registration steps for the same user.
 */
const locks = new Map();

export async function withIdentityLock(key, fn) {
  const lockKey = String(key || "global");
  const prev = locks.get(lockKey) || Promise.resolve();
  let release;
  const gate = new Promise((resolve) => {
    release = resolve;
  });
  const current = prev.then(() => gate);
  locks.set(lockKey, current);
  try {
    await prev;
    return await fn();
  } finally {
    release();
    if (locks.get(lockKey) === current) locks.delete(lockKey);
  }
}

export const Identity = {
  normalizeJid,
  bareUser,
  isJid,
  collectAliases,
  collectMessageSenderAliases,
  preferredUserJid,
  identitiesMatch,
  findRecordByAliases,
  withIdentityLock,
  PN_SUFFIX,
  LID_SUFFIX,
  GROUP_SUFFIX,
};

export default Identity;
