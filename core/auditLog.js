/**
 * MUSASHI Audit Log System
 * Logs administrative actions for security and accountability.
 * Stores logs in memory with optional persistence to database.
 */

const auditLogs = [];
const MAX_AUDIT_LOGS = 1000;

let cleanupTimer = null;

function startAuditCleanup() {
    if (cleanupTimer) clearInterval(cleanupTimer);
    // Clean up old logs every hour (keep last 24 hours)
    cleanupTimer = setInterval(() => {
        const cutoff = Date.now() - 24 * 60 * 60 * 1000;
        while (auditLogs.length > 0 && auditLogs[0].timestamp < cutoff) {
            auditLogs.shift();
        }
        if (auditLogs.length > MAX_AUDIT_LOGS) {
            auditLogs.splice(0, auditLogs.length - MAX_AUDIT_LOGS);
        }
    }, 60 * 60 * 1000).unref?.();
}

startAuditCleanup();

/**
 * Log an administrative action.
 * @param {string} actor - The JID of the user who performed the action
 * @param {string} action - The action performed (e.g., "edit_nickname", "cancel_registration")
 * @param {string} target - The target of the action (e.g., user JID, nickname)
 * @param {Object} details - Additional details about the action
 * @param {string} groupJid - The group where the action occurred
 */
export function logAdminAction(actor, action, target, details = {}, groupJid = null) {
    const entry = {
        id: `${Date.now()}-${Math.random().toString(36).slice(2, 10)}`,
        timestamp: Date.now(),
        actor,
        action,
        target,
        details,
        groupJid,
    };

    auditLogs.push(entry);

    // Also persist to database if available
    try {
        if (global.db) {
            global.db.settings ||= {};
            global.db.settings.auditLogs ||= [];
            global.db.settings.auditLogs.push(entry);
            // Keep only last 100 in DB
            if (global.db.settings.auditLogs.length > 100) {
                global.db.settings.auditLogs = global.db.settings.auditLogs.slice(-100);
            }
            if (typeof global.db.flushSync === "function") {
                // Don't flush sync here - let UltraDB handle it
            }
        }
    } catch {}

    console.log(`[AUDIT] ${actor} → ${action} on ${target} ${groupJid ? `in ${groupJid}` : ""}`);
}

/**
 * Get recent audit logs.
 * @param {number} limit - Maximum number of logs to return
 * @param {string} groupJid - Filter by group JID
 * @param {string} action - Filter by action type
 * @returns {Array} Array of audit log entries
 */
export function getAuditLogs(limit = 50, groupJid = null, action = null) {
    let filtered = auditLogs;
    if (groupJid) {
        filtered = filtered.filter(log => log.groupJid === groupJid);
    }
    if (action) {
        filtered = filtered.filter(log => log.action === action);
    }
    // Sort by timestamp descending
    filtered = [...filtered].sort((a, b) => b.timestamp - a.timestamp);
    return filtered.slice(0, limit);
}

/**
 * Clear audit logs (admin only).
 */
export function clearAuditLogs() {
    auditLogs.length = 0;
    try {
        if (global.db && global.db.settings) {
            delete global.db.settings.auditLogs;
        }
    } catch {}
}

/**
 * Get audit log statistics.
 */
export function getAuditStats() {
    const actions = {};
    for (const log of auditLogs) {
        actions[log.action] = (actions[log.action] || 0) + 1;
    }
    return {
        total: auditLogs.length,
        actions,
    };
}

export default {
    logAdminAction,
    getAuditLogs,
    clearAuditLogs,
    getAuditStats,
};