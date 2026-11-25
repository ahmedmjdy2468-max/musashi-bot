/**
 * MUSASHI AI Memory & Rate-Limit System
 * Provides bounded conversation context per user + anti-abuse usage quotas per user & group
 * + duplicate AI message guard.
 */

const conversationMemory = new Map();
export const MAX_MEMORY_PER_USER = 10; // Max pairs (20 messages total) per user
const MEMORY_TTL = 30 * 60 * 1000; // 30 minutes TTL

export const AI_USER_HOURLY_LIMIT = 15;
export const AI_GROUP_HOURLY_LIMIT = 60;
const RATE_WINDOW_MS = 60 * 60 * 1000;

const userUsage = new Map();  // userId -> timestamps[]
const groupUsage = new Map(); // chatId -> timestamps[]
const handledAiMsgIds = new Map(); // msgId -> timestamp

let cleanupTimer = null;

function startMemoryCleanup() {
    if (cleanupTimer) clearInterval(cleanupTimer);
    cleanupTimer = setInterval(() => {
        const now = Date.now();
        for (const [userId, messages] of conversationMemory.entries()) {
            const filtered = messages.filter(m => now - m.timestamp < MEMORY_TTL);
            if (filtered.length === 0) conversationMemory.delete(userId);
            else conversationMemory.set(userId, filtered);
        }
        for (const [k, ts] of handledAiMsgIds.entries()) {
            if (now - ts > 10 * 60 * 1000) handledAiMsgIds.delete(k);
        }
    }, 10 * 60 * 1000).unref?.();
}

startMemoryCleanup();

export function checkAiRateLimit({ userId, chatId = "", isGroup = false, isOwner = false, msgId = "", now = Date.now() } = {}) {
    if (msgId) {
        if (handledAiMsgIds.has(msgId)) {
            return { allowed: false, duplicate: true, reason: "duplicate_message" };
        }
        handledAiMsgIds.set(msgId, now);
        if (handledAiMsgIds.size > 1000) {
            handledAiMsgIds.delete(handledAiMsgIds.keys().next().value);
        }
    }
    if (isOwner) return { allowed: true };

    if (userId) {
        const recent = (userUsage.get(userId) || []).filter((t) => now - t < RATE_WINDOW_MS);
        if (recent.length >= AI_USER_HOURLY_LIMIT) {
            const waitMin = Math.max(1, Math.ceil((recent[0] + RATE_WINDOW_MS - now) / 60000));
            return {
                allowed: false,
                reason: `⏳ وصلت للحد الساعي لاستخدام الذكاء الاصطناعي (${AI_USER_HOURLY_LIMIT} طلبات/ساعة). حاول بعد *${waitMin} دقيقة*.`,
            };
        }
        recent.push(now);
        userUsage.set(userId, recent);
    }

    if (isGroup && chatId) {
        const gRecent = (groupUsage.get(chatId) || []).filter((t) => now - t < RATE_WINDOW_MS);
        if (gRecent.length >= AI_GROUP_HOURLY_LIMIT) {
            const waitMin = Math.max(1, Math.ceil((gRecent[0] + RATE_WINDOW_MS - now) / 60000));
            return {
                allowed: false,
                reason: `⏳ بلغت المجموعة الحد الساعي لاستخدام الذكاء الاصطناعي (${AI_GROUP_HOURLY_LIMIT} طلب/ساعة). حاول بعد *${waitMin} دقيقة*.`,
            };
        }
        gRecent.push(now);
        groupUsage.set(chatId, gRecent);
    }

    return { allowed: true };
}

export function clearAiRateLimits() {
    userUsage.clear();
    groupUsage.clear();
    handledAiMsgIds.clear();
}

export function addToMemory(userId, role, content) {
    if (!userId || !content) return;
    if (!conversationMemory.has(userId)) {
        conversationMemory.set(userId, []);
    }
    const messages = conversationMemory.get(userId);
    messages.push({ role, content: String(content).slice(0, 1200), timestamp: Date.now() });
    if (messages.length > MAX_MEMORY_PER_USER * 2) {
        messages.splice(0, messages.length - MAX_MEMORY_PER_USER * 2);
    }
}

export function getMemory(userId) {
    if (!userId) return [];
    return conversationMemory.get(userId) || [];
}

export function clearMemory(userId) {
    if (userId) conversationMemory.delete(userId);
}

export function buildContext(userId, maxMessages = 6) {
    const messages = getMemory(userId);
    if (!messages.length) return "";
    const recent = messages.slice(-maxMessages);
    return recent.map(m => `${m.role === "user" ? "المستخدم" : "المساعد"}: ${m.content}`).join("\n");
}

export function getMemoryStats() {
    let totalMessages = 0;
    for (const messages of conversationMemory.values()) {
        totalMessages += messages.length;
    }
    return {
        users: conversationMemory.size,
        totalMessages,
    };
}

export default {
    MAX_MEMORY_PER_USER,
    AI_USER_HOURLY_LIMIT,
    AI_GROUP_HOURLY_LIMIT,
    checkAiRateLimit,
    clearAiRateLimits,
    addToMemory,
    getMemory,
    clearMemory,
    buildContext,
    getMemoryStats,
};
