/**
 * 🔱 MUSASHI BOT · modules/admin/story.js
 * .استوري — ينشر الوسائط المقتبسة (صورة/فيديو) أو نصاً على حالة الواتساب الخاصة بالبوت.
 * يعمل في المجموعات (للمشرفين) وفي الخاص (لصاحب البوت)، والحالة تظهر لمن نشرها.
 */
import { IDENTITY } from "../../core/theme.js";
import { MENU_BORDER, plainCreditLine } from "../../core/menuStyle.js";
import { isInstanceOwner, isDeveloper } from "../../core/config.js";

const handler = async (m, { conn, bot, text = "" }) => {
    const hasOwnerRight = Boolean(m.isOwner) || isInstanceOwner(m.sender, { bot }) || isDeveloper(m.sender);
    const allowed = m.isGroup ? (m.isAdmin || hasOwnerRight) : hasOwnerRight;
    if (!allowed) {
        return m.reply("⛔ هذا الأمر للمشرفين في المجموعات ولصاحب البوت في الخاص.");
    }
    const q = m.quoted || m;
    const mime = q.mimetype || "";
    const caption = String(text || "").trim() || String(q.caption || "").trim();

    const send = async (payload) => {
        await conn.sendMessage("status@broadcast", payload, {
            statusJidList: [m.sender],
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
        } else {
            return m.reply([
                `❖━═━━━═╊⊰🎐⊱╉═━━━═━❖`,
                `*┃⌯🌙︙ 〘 استوري 〙*`,
                `❖━═━━━═╊⊰🎐⊱╉═━━━═━❖`,
                `> *❶ ➥/استوري <نص>* — نشر نص`,
                `> *❷ ➥/استوري* (رد على صورة/فيديو) — نشرها على الحالة`,
                `❖━═━━━═╊⊰🎐⊱╉═━━━═━❖`,
                `> *${plainCreditLine()}*`,
            ].join("\n"));
        }
        return m.reply("✅ تم نشر الاستوري على حالة البوت 🌙");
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
