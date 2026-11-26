import { isInstanceOwner, resolveInstanceOwner } from "../../core/config.js";
import { isFeatureEnabled } from "../../core/features.js";
import { getScopedGroup } from "../../core/botScope.js";

export default async function before(m, { conn, bot }) {
    const g = global.db?.groups?.[m.chat];
    const u = global.db?.users?.[m.sender];
    const settings = global.db?.settings || {};

    const hasOwnerRight = Boolean(m.isOwner || isInstanceOwner(m.sender, { bot, conn }));
    if (hasOwnerRight) {
        m.isOwner = true;
    }

    // Track message activity count per group member (respects independent activity_tracking feature switch)
    if (m.isGroup && m.sender && global.db?.groups && isFeatureEnabled("activity_tracking", { chatId: m.chat, isGroup: true })) {
        const grp = global.db.groups[m.chat] ||= {};
        const stats = grp.memberStats ||= {};
        stats[m.sender] = (stats[m.sender] || 0) + 1;
        grp.memberStats = stats;
    }

    const instance = resolveInstanceOwner({ bot, conn });
    const subCfg = instance.isSubBot ? (global.db?.subConfigs?.[instance.instanceId] || {}) : {};
    const friendPhones = Array.isArray(subCfg.friends) ? subCfg.friends.map((f) => String(f).split("@")[0].split(":")[0].replace(/\D/g, "")) : [];
    const senderPhone = String(m.sender || "").split("@")[0].split(":")[0].replace(/\D/g, "");
    const isFriend = Boolean(senderPhone) && friendPhones.includes(senderPhone);

    if (u?.banned && !hasOwnerRight && !isFriend) return true;

    const isInstanceBlocked = instance.isSubBot
      && Array.isArray(subCfg.blockedJids)
      && Boolean(senderPhone)
      && subCfg.blockedJids.some((b) => String(b).split("@")[0].split(":")[0].replace(/\D/g, "") === senderPhone);
    if (isInstanceBlocked && !hasOwnerRight && !isFriend) return true;

    if (instance.isSubBot) {
        const subMode = subCfg.mode;
        if (subMode === "private" && !hasOwnerRight && !isFriend) return true;
    } else {
        if ((global.db?.ownerOnly || settings.mode === "private") && !hasOwnerRight) return true;
    }

    const scopedGroup = m.isGroup ? getScopedGroup(m.chat, bot, { create: false }) : null;
    if (m.isGroup && (subCfg.subBotOff || scopedGroup?.subBotOff) && !hasOwnerRight && !isFriend) return true;

    if (!m.isGroup && subCfg.blockPrivate && !hasOwnerRight && !isFriend) return true;

    if (m.isGroup && isFeatureEnabled("admin_only", { chatId: m.chat, isGroup: true }) && !hasOwnerRight && !isFriend && !m.isAdmin) return true;

    if (m.isGroup && isFeatureEnabled("silent_mode", { chatId: m.chat, isGroup: true }) && !hasOwnerRight && !isFriend && !m.isAdmin) return true;

    if (global.db?.dev && !hasOwnerRight && !m.isGroup) return true;

    return false;
}
