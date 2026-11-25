import { collectAliases, findRecordByAliases } from "./identity.js";
import { getScopedGroup, getScopedSettings, resolveBotScope } from "./botScope.js";

export function getReceptionPrimaryGroupJid(receptionGroupJid, scope = null) {
  const mapped = getScopedGroup(receptionGroupJid, scope, { create: false })?.receptionPrimaryGroupJid;
  if (mapped) return mapped;
  if (resolveBotScope(scope).isSubBot) {
    return getScopedSettings(scope)?.configuredGroups?.primary || null;
  }
  return global.db?.settings?.receptionMainGroupJid || null;
}

export function getLinkedReceptionMembers(primaryGroupJid, scope = null) {
  return getScopedGroup(primaryGroupJid, scope, { create: false })?.linkedReceptionMembers || {};
}

export function getGroupNickname(groupJid, userJid, scope = null) {
  const group = getScopedGroup(groupJid, scope, { create: false }) || {};
  const aliases = collectAliases(userJid);
  const local = findRecordByAliases(group.nicknames, aliases, groupJid)
    || findRecordByAliases(group.receptionRegistrations, aliases, groupJid)
    || findRecordByAliases(group.receptionMembers, aliases, groupJid)
    || findRecordByAliases(group.linkedReceptionMembers, aliases, groupJid);
  const value = typeof local === "string" ? local : local?.nickname;
  return value ? { nickname: value, source: local } : null;
}
