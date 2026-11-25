import { IDENTITY, getThemeImage, createAdReplyContext } from "../../core/theme.js";

const FANCY_MAPS = [
    { name: "Bold",      map: "𝐀𝐁𝐂𝐃𝐄𝐅𝐆𝐇𝐈𝐉𝐊𝐋𝐌𝐍𝐎𝐏𝐐𝐑𝐒𝐓𝐔𝐕𝐖𝐗𝐘𝐙𝐚𝐛𝐜𝐝𝐞𝐟𝐠𝐡𝐢𝐣𝐤𝐥𝐦𝐧𝐨𝐩𝐪𝐫𝐬𝐭𝐮𝐯𝐰𝐱𝐲𝐳" },
    { name: "Italic",    map: "𝐴𝐵𝐶𝐷𝐸𝐹𝐺𝐻𝐼𝐽𝐾𝐿𝑀𝑁𝑂𝑃𝑄𝑅𝑆𝑇𝑈𝑉𝑊𝑋𝑌𝑍𝑎𝑏𝑐𝑑𝑒𝑓𝑔ℎ𝑖𝑗𝑘𝑙𝑚𝑛𝑜𝑝𝑞𝑟𝑠𝑡𝑢𝑣𝑤𝑥𝑦𝑧" },
    { name: "Script",    map: "𝒜ℬ𝒞𝒟ℰℱ𝒢ℋℐ𝒥𝒦ℒℳ𝒩𝒪𝒫𝒬ℛ𝒮𝒯𝒰𝒱𝒲𝒳𝒴𝒵𝒶𝒷𝒸𝒹ℯ𝒻ℊ𝒽𝒾𝒿𝓀𝓁𝓂𝓃ℴ𝓅𝓆𝓇𝓈𝓉𝓊𝓋𝓌𝓍𝓎𝓏" },
    { name: "Fraktur",   map: "𝔄𝔅ℭ𝔇𝔈𝔉𝔊ℌℑ𝔍𝔎𝔏𝔐𝔑𝔒𝔓𝔔ℜ𝔖𝔗𝔘𝔙𝔚𝔛𝔜ℨ𝔞𝔟𝔠𝔡𝔢𝔣𝔤𝔥𝔦𝔧𝔨𝔩𝔪𝔫𝔬𝔭𝔮𝔯𝔰𝔱𝔲𝔳𝔴𝔵𝔶𝔷" },
    { name: "Double",    map: "𝔸𝔹ℂ𝔻𝔼𝔽𝔾ℍ𝕀𝕁𝕂𝕃𝕄ℕ𝕆ℙℚℝ𝕊𝕋𝕌𝕍𝕎𝕏𝕐ℤ𝕒𝕓𝕔𝕕𝕖𝕗𝕘𝕙𝕚𝕛𝕜𝕝𝕞𝕟𝕠𝕡𝕢𝕣𝕤𝕥𝕦𝕧𝕨𝕩𝕪𝕫" },
    { name: "Monospace", map: "𝙰𝙱𝙲𝙳𝙴𝙵𝙶𝙷𝙸𝙹𝙺𝙻𝙼𝙽𝙾𝙿𝚀𝚁𝚂𝚃𝚄𝚅𝚆𝚇𝚈𝚉𝚊𝚋𝚌𝚍𝚎𝚏𝚐𝚑𝚒𝚓𝚔𝚕𝚖𝚗𝚘𝚙𝚚𝚛𝚜𝚝𝚞𝚟𝚠𝚡𝚢𝚣" }
];

const ARABIC_DECORATIONS = [
    t => `༺ ${t} ༻`,
    t => `🔱 ⟦ ${t} ⟧ 🔱`,
    t => `⛩️ ⟞ ${t} ⟝ ⛩️`,
    t => `⚔️  stained: 『 ${t} 』 ⚔️`.replace("stained: ", ""),
    t => `👑 ✧ ${t.split("").join("ـ")} ✧ 👑`,
    t => `🟣 ╭ ${t} ╯ 🟡`,
    t => `✦•┈๑⋅⋯ ${t} ⋯⋅๑┈•✦`,
    t => `『 𝐌𝐔𝐒𝐀𝐒𝐇𝐈 』~ ${t}`
];

export function decorateText(input) {
    const clean = String(input || "").trim();
    if (!clean) return [];

    const results = [];
    // Arabic & Universal frames
    for (const fn of ARABIC_DECORATIONS) {
        results.push(fn(clean));
    }

    // Latin font transformations if text has English letters
    if (/[A-Za-z]/.test(clean)) {
        const alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz";
        for (const style of FANCY_MAPS) {
            const chars = Array.from(style.map);
            const transformed = Array.from(clean)
                .map(ch => {
                    const idx = alphabet.indexOf(ch);
                    return idx !== -1 && chars[idx] ? chars[idx] : ch;
                })
                .join("");
            results.push(`✨ ${transformed}`);
        }
    }

    return results;
}

const handler = async (m, { conn, bot, command, text }) => {
    // 1. ".زخرفة" / ".زخرفه" — Text Decoration
    if (["زخرفة", "زخرفه", "fancy"].includes(command)) {
        const target = text?.trim() || m.quoted?.text?.trim();
        if (!target) {
            return m.reply("✨ *اكتب النص بعد الأمر لزخرفته*\nمثال: *.زخرفة MUSASHI* أو *.زخرفة موساشي*");
        }

        const styles = decorateText(target);
        const msg = [
            `╭─┈─┈─⟞ ✨ زخرفة النصوص ⟝─┈─┈─╮`,
            `┃ 📝 *النص الأصلي:* ${target}`,
            `╰─┈─┈─⟞ 🟣 ⟝─┈─┈─╯`,
            ``,
            styles.map((s, i) => `${i + 1}. ${s}`).join("\n\n"),
            ``,
            `> *${IDENTITY.signature}*`
        ].join("\n");

        return await conn.sendMessage(
            m.chat,
            {
                text: msg,
                contextInfo: createAdReplyContext(m.sender, { bot, img: getThemeImage(bot) })
            },
            { quoted: m }
        );
    }

    // 2. ".عزل" / ".ازالة_خلفية" — Background Removal
    if (["عزل", "ازالة_خلفية", "تفريغ_صورة", "removebg"].includes(command)) {
        const q = m.quoted || m;
        const mime = (q.msg || q).mimetype || "";
        if (!/image/.test(mime)) {
            return m.reply("🖼️ *رد على صورة لإزالة خلفيتها.*");
        }

        const removeBgKey = String(process.env.REMOVEBG_API_KEY || "").trim();
        if (!removeBgKey) {
            return m.reply("هذه الميزة تحتاج مفتاح API ولم تُفعّل بعد");
        }
        try {
            await m.react?.("⏳");
            const buffer = await q.download();

            const form = new FormData();
            form.append("image_file", new Blob([buffer], { type: "image/png" }), "image.png");
            form.append("size", "auto");

            const res = await fetch("https://api.remove.bg/v1.0/removebg", {
                method: "POST",
                headers: { "X-Api-Key": removeBgKey },
                body: form,
                signal: AbortSignal.timeout(15000)
            });
            if (!res.ok) throw new Error(`RemoveBG HTTP ${res.status}`);
            const resBuf = Buffer.from(await res.arrayBuffer());

            await m.react?.("✅");
            return await conn.sendMessage(
                m.chat,
                {
                    document: resBuf,
                    mimetype: "image/png",
                    fileName: "musashi-nobg.png",
                    caption: `✅ *تمت إزالة الخلفية بنجاح*\n> *${IDENTITY.signature}*`
                },
                { quoted: m }
            );
        } catch (err) {
        console.error("[MUSASHI][plugins/tools/extra_tools.js] exception", err?.stack || err);
            await m.react?.("❌");
            return m.reply(`╭─┈─┈─⟞ ❌ خطأ ⟝─┈─┈─╮
┃ تعذّر تنفيذ الأمر. حاول مرة أخرى.
╰─┈─┈─⟞ ⚔️ ⟝─┈─┈─╯`);
        }
    }

    // 3. ".فحص_ملف" / ".حجم" — File Inspector & Checksum Utility
    if (["فحص_ملف", "معلومات_ملف", "fileinfo"].includes(command)) {
        const q = m.quoted || m;
        const mime = (q.msg || q).mimetype || "";
        if (!mime) {
            return m.reply("📁 *رد على أي ملف أو صورة أو فيديو أو صوت لفحص معلوماته التقنية.*");
        }

        try {
            const buffer = await q.download();
            const crypto = await import("crypto");
            const fileTypeMod = await import("file-type").catch(() => null);
            const detected = fileTypeMod?.fileTypeFromBuffer ? await fileTypeMod.fileTypeFromBuffer(buffer) : null;
            const sizeKB = (buffer.length / 1024).toFixed(2);
            const sizeMB = (buffer.length / (1024 * 1024)).toFixed(2);
            const sha256 = crypto.createHash("sha256").update(buffer).digest("hex").slice(0, 16);

            const info = [
                `╭─┈─┈─⟞ 📁 فحص الملف التقني ⟝─┈─┈─╮`,
                `┃ 📄 *النوع المعلن:* ${mime}`,
                `┃ 🔍 *الامتداد الفعلي:* ${detected?.ext || "غير محدد"} (${detected?.mime || mime})`,
                `┃ 📦 *الحجم:* ${sizeMB >= 1 ? `${sizeMB} MB` : `${sizeKB} KB`}`,
                `┃ 🔐 *بصمة SHA-256:* \`${sha256}...\``,
                `╰─┈─┈─⟞ 🟣 ⟝─┈─┈─╯`,
                `> *${IDENTITY.signature}*`
            ].join("\n");

            return m.reply(info);
        } catch (err) {
        console.error("[MUSASHI][plugins/tools/extra_tools.js] exception", err?.stack || err);
            return m.reply(`╭─┈─┈─⟞ ❌ خطأ ⟝─┈─┈─╮
┃ تعذّر تنفيذ الأمر. حاول مرة أخرى.
╰─┈─┈─⟞ ⚔️ ⟝─┈─┈─╯`);
        }
    }
};

handler.usage = ["زخرفة", "ازالة_خلفية", "فحص_ملف"];
handler.category = "tools";
handler.command = ["زخرفة", "زخرفه", "عزل", "ازالة_خلفية", "تفريغ_صورة", "فحص_ملف", "معلومات_ملف"];


handler.desc = "زخرفة النص بأساليب متعددة";
export default handler;
