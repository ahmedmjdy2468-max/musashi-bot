/**
 * MUSASHI Unified Message Design System
 * Consistent professional designs for all bot messages using the Samurai theme.
 * Colors: Dark Purple (#7B2CBF), Gold (#FFD700), Black (#0F0B1A)
 */

import { IDENTITY, formatBox, formatUnifiedReply, formatStatusBadge, createAdReplyContext, getThemeImage } from "./theme.js";
import { card, progressBar, frameHeader, frameFooter, divider, COLORS } from "./style.js";

/**
 * Message type constants
 */
export const MSG_TYPE = {
    WELCOME: "welcome",
    GOODBYE: "goodbye",
    SUCCESS: "success",
    ERROR: "error",
    INFO: "info",
    WARNING: "warning",
    ADMIN: "admin",
    STATS: "stats",
    RECEPTION: "reception",
    DOWNLOAD: "download",
    AI: "ai",
};

/**
 * Icon map for message types
 */
const ICONS = {
    [MSG_TYPE.WELCOME]: "🌸",
    [MSG_TYPE.GOODBYE]: "🕊️",
    [MSG_TYPE.SUCCESS]: "✅",
    [MSG_TYPE.ERROR]: "❌",
    [MSG_TYPE.INFO]: "ℹ️",
    [MSG_TYPE.WARNING]: "⚠️",
    [MSG_TYPE.ADMIN]: "🛡️",
    [MSG_TYPE.STATS]: "📊",
    [MSG_TYPE.RECEPTION]: "🎭",
    [MSG_TYPE.DOWNLOAD]: "📥",
    [MSG_TYPE.AI]: "🤖",
};

/**
 * Color accents for message types
 */
const ACCENTS = {
    [MSG_TYPE.WELCOME]: "🟢",
    [MSG_TYPE.GOODBYE]: "🔴",
    [MSG_TYPE.SUCCESS]: "🟢",
    [MSG_TYPE.ERROR]: "🔴",
    [MSG_TYPE.INFO]: "🔵",
    [MSG_TYPE.WARNING]: "🟡",
    [MSG_TYPE.ADMIN]: "🟣",
    [MSG_TYPE.STATS]: "🟡",
    [MSG_TYPE.RECEPTION]: "🟣",
    [MSG_TYPE.DOWNLOAD]: "🔵",
    [MSG_TYPE.AI]: "🟣",
};

/**
 * Format a unified message box with MUSASHI styling
 * @param {string} type - Message type from MSG_TYPE
 * @param {string} title - Message title
 * @param {string|string[]} lines - Message content lines
 * @param {Object} options - Additional options
 * @returns {string} Formatted message string
 */
export function formatMusashiMessage(type, title, lines = [], options = {}) {
    const {
        icon = ICONS[type] || "⚔️",
        accent = ACCENTS[type] || "🟣",
        footer = IDENTITY.signature,
        compact = false,
        mentionFooter = false,
    } = options;

    const bodyLines = Array.isArray(lines) ? lines : String(lines).split("\n");
    const formattedBody = bodyLines
        .map(line => (line.trim() ? `┃ ${line}` : "┃"))
        .join("\n");

    const header = compact
        ? `╭─┈─┈─⟞ ${icon} ${title} ⟝─┈─┈─╮`
        : [
              `╭─┈─┈─⟞ ${icon} *${title}* ⟝─┈─┈─╮`,
              `╰─┈─┈─⟞ ${accent} ⟝─┈─┈─╯`,
          ].join("\n");

    const result = [
        header,
        formattedBody,
        `╭─┈─┈─⟞ 🔱 ⟝─┈─┈─╮`,
        `┃ *${IDENTITY.botName}*`,
        `╰─┈─┈─⟞ 🟡 ⟝─┈─┈─╯`,
        footer ? `> *${footer}*` : "",
    ]
        .filter(Boolean)
        .join("\n");

    return result;
}

/**
 * Format a welcome message for new members
 */
export function formatWelcomeMessage(msgOptions = {}) {
    const {
        name = "عضو جديد",
        groupName = "المجموعة",
        rules = "",
        nickname = "",
        inviter = "",
        customTemplate = null,
    } = msgOptions;

    const lines = [];
    if (nickname) {
        lines.push(`🎭 اللقب: *${nickname}*`);
    }
    if (inviter) {
        lines.push(`⚔️ بواسطة: ${inviter}`);
    }
    if (rules) {
        lines.push("");
        lines.push(`📜 *قوانين المجموعة:*`);
        lines.push(rules);
    }

    return formatMusashiMessage(MSG_TYPE.WELCOME, "أهلاً بك في قلعة الساموراي", lines, {
        footer: `مرحباً ${name} في ${groupName}`,
    });
}

/**
 * Format a goodbye message for leaving members
 */
export function formatGoodbyeMessage(msgOptions = {}) {
    const {
        name = "عضو",
        groupName = "المجموعة",
        reason = "",
        inviter = "",
    } = msgOptions;

    const lines = [];
    lines.push(`كان لك مكان بيننا، وستبقى ذكراك حاضرة.`);
    lines.push(``);
    lines.push(`رحلت بصمت... نتمنى لك طريقاً جميلاً أينما ذهبت.`);
    if (reason) {
        lines.push(``);
        lines.push(`📋 السبب: ${reason}`);
    }

    return formatMusashiMessage(MSG_TYPE.GOODBYE, "وداعاً أحد أفراد عائلة MUSASHI", lines, {
        footer: `مع تحيات إدارة مūsاشي | ${groupName}`,
    });
}

/**
 * Format an error message
 */
export function formatErrorMessage(error, context = "") {
    const lines = [error];
    if (context) lines.push(``);
    if (context) lines.push(`📋 السياق: ${context}`);

    return formatMusashiMessage(MSG_TYPE.ERROR, "حدث خطأ", lines, {
        accent: "🔴",
    });
}

/**
 * Format a success message
 */
export function formatSuccessMessage(message, details = "") {
    const lines = [message];
    if (details) {
        lines.push(``);
        lines.push(`ℹ️ ${details}`);
    }

    return formatMusashiMessage(MSG_TYPE.SUCCESS, "تم بنجاح", lines, {
        accent: "🟢",
    });
}

/**
 * Format an info message
 */
export function formatInfoMessage(title, lines = []) {
    return formatMusashiMessage(MSG_TYPE.INFO, title, lines, {
        accent: "🔵",
    });
}

/**
 * Format a warning message
 */
export function formatWarningMessage(message, details = "") {
    const lines = [message];
    if (details) {
        lines.push(``);
        lines.push(`⚠️ ${details}`);
    }

    return formatMusashiMessage(MSG_TYPE.WARNING, "تنبيه", lines, {
        accent: "🟡",
    });
}

/**
 * Format an admin panel message
 */
export function formatAdminPanel(title, settings = [], actions = []) {
    const lines = [];
    for (const [key, value, label] of settings) {
        lines.push(`┃ ${key}: ${value} ${label || ""}`);
    }
    if (actions.length) {
        lines.push(``);
        lines.push(`🔧 *الإجراءات المتاحة:*`);
        for (const action of actions) {
            lines.push(`• ${action}`);
        }
    }

    return formatMusashiMessage(MSG_TYPE.ADMIN, title, lines, {
        accent: "🟣",
    });
}

/**
 * Format statistics message
 */
export function formatStatsMessage(title, stats = []) {
    const lines = [];
    for (const [label, value, icon] of stats) {
        lines.push(`${icon || "┃"} *${label}:* ${value}`);
    }

    return formatMusashiMessage(MSG_TYPE.STATS, title, lines, {
        accent: "🟡",
    });
}

/**
 * Format a reception message
 */
export function formatReceptionMessage(title, lines = [], options = {}) {
    return formatMusashiMessage(MSG_TYPE.RECEPTION, title, lines, {
        ...options,
        accent: "🟣",
    });
}

/**
 * Format a download status message
 */
export function formatDownloadMessage(status, info = {}) {
    const {
        title = "مقطع",
        progress = 0,
        total = 0,
        speed = "",
        eta = "",
    } = info;

    const lines = [];
    if (progress > 0 && total > 0) {
        const pct = Math.round((progress / total) * 100);
        lines.push(`📊 التقدم: ${progressBar(pct, 10)}`);
        if (speed) lines.push(`⚡ السرعة: ${speed}`);
        if (eta) lines.push(`⏰ الوقت المتبقي: ${eta}`);
    }

    const statusMessages = {
        starting: "جاري بدء التحميل...",
        downloading: "جاري التحميل...",
        completed: "تم التحميل بنجاح",
        failed: "فشل التحميل",
        cancelled: "تم الإلغاء",
    };

    return formatMusashiMessage(MSG_TYPE.DOWNLOAD, statusMessages[status] || "تحميل", [
        `📽️ *${title}*`,
        ...lines,
    ], {
        accent: "🔵",
    });
}

/**
 * Format an AI response message
 */
export function formatAIMessage(response, provider = "pollinations") {
    return formatMusashiMessage(MSG_TYPE.AI, "مساعد موساشي الذكي", [
        response,
        "",
        `🔌 المزود: ${provider}`,
    ], {
        accent: "🟣",
    });
}

/**
 * Download progress bar helper
 */
export function downloadProgressBar(percent, size = 10) {
    return progressBar(percent, size);
}

export default {
    MSG_TYPE,
    formatMusashiMessage,
    formatWelcomeMessage,
    formatGoodbyeMessage,
    formatErrorMessage,
    formatSuccessMessage,
    formatInfoMessage,
    formatWarningMessage,
    formatAdminPanel,
    formatStatsMessage,
    formatReceptionMessage,
    formatDownloadMessage,
    formatAIMessage,
    downloadProgressBar,
};