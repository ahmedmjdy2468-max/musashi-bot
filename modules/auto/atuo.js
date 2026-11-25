import { isInstanceOwner, resolveInstanceOwner } from "../../core/config.js";
import { isFeatureEnabled } from "../../core/features.js";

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

    if (u?.banned && !hasOwnerRight) return true;

    const instance = resolveInstanceOwner({ bot, conn });
    if (instance.isSubBot) {
        const subMode = global.db?.subConfigs?.[instance.instanceId]?.mode;
        if (subMode === "private" && !hasOwnerRight) return true;
    } else {
        if ((global.db?.ownerOnly || settings.mode === "private") && !hasOwnerRight) return true;
    }

    if (m.isGroup && isFeatureEnabled("admin_only", { chatId: m.chat, isGroup: true }) && !hasOwnerRight && !m.isAdmin) return true;

    if (global.db?.dev && !hasOwnerRight && !m.isGroup) return true;

    return false;
}
