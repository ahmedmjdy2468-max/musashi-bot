/**
 * MUSASHI Statistics Dashboard
 * Provides group statistics, member activity, and system health info.
 */

import { formatStatsMessage, formatMusashiMessage, MSG_TYPE } from "../../core/messages.js";
import { renderStatsCard } from "../../core/design/cards.js";
import { PALETTE } from "../../core/design/palette.js";
import { getCacheStats } from "../../lib/downloadManager.js";
import { getAuditStats } from "../../core/auditLog.js";
import { getMemoryStats } from "../../lib/aiMemory.js";
import { isInstanceOwner } from "../../core/config.js";
import { isFeatureEnabled } from "../../core/features.js";

const handler = async (m, { command, conn, bot, args }) => {
    const subCmd = String(args[0] || "").trim().toLowerCase();
    const isAdmin = m.isAdmin || m.isOwner;
    const hasOwner = Boolean(m.isOwner || isInstanceOwner(m.sender, { bot, conn }));

    // ".الإحصائيات" / ".stats" — Group & System Statistics
    if (["الإحصائيات", "stats", "الإحصاء"].includes(command)) {
        if (!m.isGroup && subCmd !== "النظام" && subCmd !== "system") {
            return m.reply("هذه الأمر يعمل داخل المجموعات فقط.");
        }

        if (subCmd === "النظام" || subCmd === "system" || subCmd === "بوت") {
            // System-wide stats (owner only)
            if (!hasOwner) return m.reply("👑 إحصائيات النظام خاصة بمالك النسخة فقط.");

            const mem = process.memoryUsage();
            const cache = getCacheStats();
            const audit = getAuditStats();
            const aiMem = getMemoryStats();
            const uptime = process.uptime();

            const stats = [
                ["وقت التشغيل", Math.floor(uptime / 3600) + "ساعة", "⏱️"],
                ["ذاكرة RAM", `${Math.round(mem.heapUsed / 1024 / 1024)} ميغابايت`, "🧠"],
                ["التخزين المؤقت للتحميل", `${cache.entries} ملف، ${Math.round(cache.totalSize / 1024 / 1024)} ميغابايت`, "💾"],
                ["سجلات الإدارة", `${audit.total} عملية`, "📋"],
                ["ذاكرة الذكاء الاصطناعي", `${aiMem.users} مستخدم، ${aiMem.totalMessages} رسالة`, "🤖"],
                ["إصدار Node.js", process.version, "🟢"],
            ];

            const caption = formatStatsMessage("إحصائيات نظام موساشي", stats);
            const png = await renderStatsCard({
                title: "إحصائيات نظام MUSASHI",
                subtitle: `Node ${process.version} • Wispbyte Production`,
                metrics: [
                    { label: "وقت التشغيل", value: `${Math.floor(uptime / 3600)} ساعة`, color: PALETTE.gold },
                    { label: "استهلاك الرام", value: `${Math.round(mem.heapUsed / 1024 / 1024)} MB`, color: PALETTE.cyan },
                    { label: "ذاكرة الذكاء", value: `${aiMem.users} مستخدم`, color: PALETTE.purpleSoft },
                    { label: "سجلات الإدارة", value: `${audit.total}`, color: PALETTE.emerald },
                ],
            }).catch(() => null);
            if (png && conn?.sendMessage) {
                return conn.sendMessage(m.chat, { image: png, caption }, { quoted: m });
            }
            return m.reply(caption);
        }

        // Group stats
        if (!isAdmin) return m.reply("عرض إحصائيات المجموعة متاح للمشرفين والمالك فقط.");

        const chatId = m.chat;
        const settings = global.db?.groups?.[chatId] || {};
        const registrations = settings.receptionRegistrations || {};
        const pending = settings.receptionPending || {};
        const points = settings.receptionPoints || {};

        const registeredCount = Object.keys(registrations).length;
        const pendingCount = Object.keys(pending).length;
        const totalPoints = Object.values(points).reduce((sum, p) => sum + Number(p || 0), 0);

        // Top inviters
        const topInviters = Object.entries(points)
            .filter(([, score]) => Number(score) > 0)
            .sort((a, b) => Number(b[1]) - Number(a[1]))
            .slice(0, 5);

        const memberStats = settings.memberStats || {};
        const totalGroupMessages = Object.values(memberStats).reduce((s, n) => s + Number(n || 0), 0);
        const topActive = Object.entries(memberStats)
            .filter(([, count]) => Number(count) > 0)
            .sort((a, b) => Number(b[1]) - Number(a[1]))
            .slice(0, 5);
        const receptionOn = isFeatureEnabled("reception", { chatId, isGroup: true });

        const stats = [
            ["رسائل المجموعة المسجلة", totalGroupMessages.toString(), "💬"],
            ["أعضاء مسجلين", registeredCount.toString(), "🎭"],
            ["طلبات معلقة", pendingCount.toString(), "⏳"],
            ["إجمالي نقاط الدعوات", totalPoints.toString(), "🏆"],
            ["نظام الاستقبال", receptionOn ? "مفعل" : "متوقف", "🔄"],
        ];

        let message = formatStatsMessage(`إحصائيات مجموعة ${m.subject || "المجموعة"}`, stats);

        if (topActive.length > 0) {
            const lines = topActive.map(([jid, count], i) =>
                `${i + 1}. @${jid.split("@")[0]} — ${count} رسالة`
            );
            message += `\n\n🔥 *الأكثر نشاطاً:*\n${lines.join("\n")}`;
        }

        if (topInviters.length > 0) {
            const lines = topInviters.map(([jid, score], i) =>
                `${i + 1}. @${jid.split("@")[0]} — ${score} نقطة`
            );
            message += `\n\n🏅 *أكثر الأعضاء دعوة:*\n${lines.join("\n")}`;
        }

        const mentionsAll = [...new Set([...topActive.map(([j]) => j), ...topInviters.map(([j]) => j)])];

        const png = await renderStatsCard({
            title: `إحصائيات ${m.subject || "المجموعة"}`,
            subtitle: "لوحة متابعة الأعضاء والنشاط والاستقبال",
            metrics: [
                { label: "الرسائل المسجلة", value: `${totalGroupMessages}`, color: PALETTE.gold },
                { label: "الأعضاء المسجلون", value: `${registeredCount}`, color: PALETTE.cyan },
                { label: "الطلبات المعلقة", value: `${pendingCount}`, color: PALETTE.amber },
                { label: "الاستقبال", value: receptionOn ? "مفعّل" : "متوقف", color: receptionOn ? PALETTE.emerald : PALETTE.crimson },
            ],
        }).catch(() => null);
        if (png && conn?.sendMessage) {
            return conn.sendMessage(m.chat, { image: png, caption: message, mentions: mentionsAll }, { quoted: m });
        }
        return m.reply(message);
    }

    // ".الصحة" / ".health" — Bot Health Check
    if (["الصحة", "health", "تشخيص_سريع"].includes(command)) {
        const mem = process.memoryUsage();
        const cache = getCacheStats();
        const uptime = process.uptime();
        const hours = Math.floor(uptime / 3600);
        const minutes = Math.floor((uptime % 3600) / 60);

        const health = {
            status: "طبيعي ✅",
            uptime: `${hours} ساعة و ${minutes} دقيقة`,
            memory: `${Math.round(mem.heapUsed / 1024 / 1024)} MB`,
            cache: `${cache.entries} ملف`,
            node: process.version,
        };

        const lines = [
            `🟡 الحالة: ${health.status}`,
            `⏱️ وقت التشغيل: ${health.uptime}`,
            `🧠 الذاكرة المستخدمة: ${health.memory}`,
            `💾 الملفات المخزنة مؤقتاً: ${health.cache}`,
            `🟢 إصدار Node.js: ${health.node}`,
        ];

        return m.reply(formatMusashiMessage(MSG_TYPE.INFO, "فحص صحة البوت", lines));
    }
};

handler.usage = ["الإحصائيات", "الصحة"];
handler.category = "admin";
handler.command = ["الإحصائيات", "الإحصاء", "الصحة", "تشخيص_سريع"];


handler.desc = "عرض إحصاءات البوت وصحة النظام";
export default handler;