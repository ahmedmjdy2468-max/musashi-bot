/**
 * 🔱 MUSASHI BOT · modules/admin/story.js
 * .استوري — ينشر الوسائط المقتبسة (صورة/فيديو) أو نصاً على حالة الواتساب الخاصة بالبوت.
 */
import { IDENTITY } from "../../core/theme.js";
import { MENU_BORDER, plainCreditLine } from "../../core/menuStyle.js";

const handler = async (m, { conn, text = "" }) => {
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
handler.admin = true;
handler.desc = "نشر نص أو وسائط مقتبسة على حالة الواتساب الخاصة بالبوت";
export default handler;
