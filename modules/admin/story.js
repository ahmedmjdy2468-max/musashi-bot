/**
 * 🔱 MUSASHI BOT · modules/admin/story.js
 * .استوري — ينشر الوسائط المقتبسة (صورة/فيديو) أو نصاً على حالة الواتساب الخاصة بالبوت.
 * يعمل في المجموعات (للمشرفين) وفي الخاص (لصاحب البوت)، والحالة تظهر لمن نشرها.
 */
import { IDENTITY } from "../../core/theme.js";
import { MENU_BORDER, plainCreditLine } from "../../core/menuStyle.js";
import { isInstanceOwner, isDeveloper, resolveInstanceOwner } from "../../core/config.js";

const STATUS_RECIPIENTS_CAP = 500;

function phoneOf(jid) {
    return String(jid || "").split("@")[0].split(":")[0].replace(/\D/g, "");
}

export function buildStatusRecipients(publisherJid, bot = null) {
    const recipients = new Set();
    if (publisherJid) recipients.add(publisherJid);

    const instance = resolveInstanceOwner({ bot });
    const blocked = instance.isSubBot
        ? (global.db?.subConfigs?.[instance.instanceId]?.blockedJids || []).map((b) => phoneOf(b))
        : [];

    for (const [jid, u] of Object.entries(global.db?.users || {})) {
        if (!jid.endsWith("@s.whatsapp.net") && !jid.endsWith("@lid")) continue;
        if (u?.banned) continue;
        if (blocked.length && blocked.includes(phoneOf(jid))) continue;
        recipients.add(jid);
    }
    return [...recipients].slice(0, STATUS_RECIPIENTS_CAP);
}

const handler = async (m, { conn, bot, text = "" }) => {
    const hasOwnerRight = Boolean(m.isOwner) || isInstanceOwner(m.sender, { bot }) || isDeveloper(m.sender);
    const allowed = m.isGroup ? (m.isAdmin || hasOwnerRight) : hasOwnerRight;
    if (!allowed) {
        return m.reply("⛔ هذا الأمر للمشرفين في المجموعات ولصاحب البوت في الخاص.");
    }
    const q = m.quoted || m;
    const mime = q.mimetype || "";
    let caption = String(text || "").trim() || String(q.caption || "").trim();

    const privateMatch = caption.match(/^\s*(لي|خاص)(?:\s+(.*))?$/s);
    const privateOnly = Boolean(privateMatch);
    if (privateMatch) caption = (privateMatch[2] || "").trim();
    const statusJidList = privateOnly ? [m.sender] : buildStatusRecipients(m.sender, bot);

    const send = async (payload) => {
        await conn.sendMessage("status@broadcast", payload, {
            statusJidList,
        });
    };

    try {
        if (/image\//.test(mime)) {
            const media = await q.download();
            await send({ image: media, caption: caption || undefined });
        } else if (/video\//.test(mime)) {
            const media = await q.download();
            await send({ video: media, caption: caption || undefined });
        } else if (caption) {
            await send({ text: `${caption}\n\n> *${IDENTITY.signature}*` });
        } else if (privateOnly) {
            return m.reply("📝 أرسل نصًا بعد الأمر أو ردّ على صورة/فيديو.\nمثال: *.استوري لي مرحبا*");
        } else {
            return m.reply([
                `❖━═━━━═╊⊰❄️⊱╉═━━━═━❖`,
                `*┃⌯🌙︙ 〘 استوري 〙*`,
                `❖━═━━━═╊⊰❄️⊱╉═━━━═━❖`,
                `> *❶ ➥/استوري <نص>* — نشر نص`,
                `> *❷ ➥/استوري* (رد على صورة/فيديو) — نشرها على الحالة`,
                `❖━═━━━═╊⊰❄️⊱╉═━━━═━❖`,
                `> *${plainCreditLine()}*`,
            ].join("\n"));
        }
        return m.reply(
            `✅ تم نشر الاستوري على حالة البوت 🌙\n> المستلمون: *${statusJidList.length}*${privateOnly ? "\n> 🔒 خاص بك فقط" : ""}`
        );
    } catch (error) {
        console.error("[MUSASHI][modules/admin/story.js]", error?.message || error);
        return m.reply("❌ تعذّر نشر الاستوري. حاول مرة أخرى.");
    }
};

handler.command = ["استوري"];
handler.usage = ["استوري <نص>", "استوري (رد على صورة/فيديو)"];
handler.category = "admin";
handler.desc = "نشر نص أو وسائط مقتبسة على حالة الواتساب — يعمل في المجموعات للمشرفين وفي الخاص لصاحب البوت";
export default handler;
