import { fetchTextWithRetry } from "../../lib/apiHelper.js";
import { normalizeArabic } from "../../core/normalizeArabic.js";
import { formatBox, createAdReplyContext } from "../../core/theme.js";
import { isIP } from "node:net";
import { isPrivateIp } from "../../lib/downloads/safeDownload.js";

function styledReply(title, text) {
    return formatBox(title, String(text || "").split("\n"));
}

function msgUrl(jid) {
    return { contextInfo: createAdReplyContext(jid) };
}

/**
 * التحقق من أن الرابط آمن ولا يشير إلى شبكة داخلية أو localhost (حماية SSRF)
 * @param {string} rawUrl
 * @returns {string}
 */
export function validateSafeUrl(rawUrl) {
    const trimmed = String(rawUrl || "").trim();
    if (!trimmed) throw new Error("يرجى إدخال رابط صالح.");
    const withProtocol = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
    let parsed;
    try {
        parsed = new URL(withProtocol);
    } catch {
        throw new Error("صيغة الرابط غير صالحة.");
    }
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
        throw new Error("يُسمح فقط بروابط HTTP و HTTPS.");
    }
    const host = parsed.hostname.toLowerCase().replace(/^\[|\]$/g, "").replace(/\.$/, "");
    if (
        parsed.username || parsed.password ||
        host === "localhost" ||
        host.endsWith(".localhost") ||
        host.endsWith(".local") ||
        host.endsWith(".internal") ||
        (isIP(host) && isPrivateIp(host))
    ) {
        throw new Error("لا يُسمح بجلب الروابط المحلية أو الداخلية.");
    }
    return parsed.href;
}

/**
 * استخراج محتوى رسالة العرض لمرة واحدة (ViewOnce) أو الوسائط المقتبسة
 */
export async function extractViewOnceMedia(m, conn) {
    const q = m?.quoted;
    if (!q) {
        throw new Error("يرجى الرد على رسالة العرض لمرة واحدة (ViewOnce) بالأمر `.افتحها`.");
    }

    // محاولة التحميل المباشر عبر m.quoted.download إن وجد
    let mime = q.mimetype || q.msg?.mimetype || "";
    let caption = q.text || q.caption || q.msg?.caption || "";
    const mtype = q.mtype || q.type || "";

    // فك تغليف viewOnceMessage / viewOnceMessageV2 / viewOnceMessageV2Extension إن وجد
    const rawMsg = q.message || q.msg || {};
    const voWrapper =
        rawMsg?.viewOnceMessage?.message ||
        rawMsg?.viewOnceMessageV2?.message ||
        rawMsg?.viewOnceMessageV2Extension?.message ||
        rawMsg;

    let innerType = mtype;
    let innerNode = q.msg || rawMsg;

    for (const key of ["imageMessage", "videoMessage", "audioMessage"]) {
        if (voWrapper && voWrapper[key]) {
            innerType = key;
            innerNode = voWrapper[key];
            mime = innerNode.mimetype || mime;
            caption = innerNode.caption || caption;
            break;
        }
    }

    let buffer = null;
    if (typeof q.download === "function") {
        buffer = await q.download();
    } else if (typeof conn?.downloadMediaMessage === "function") {
        buffer = await conn.downloadMediaMessage(q);
    }

    if (!buffer || buffer.length < 16) {
        throw new Error("تعذر استخراج الوسائط من الرسالة المحددة. تأكد من الرد على صورة أو فيديو أو صوت للعرض مرة واحدة.");
    }

    let mediaKind = "image";
    if (/video/i.test(mime) || /video/i.test(innerType)) {
        mediaKind = "video";
    } else if (/audio/i.test(mime) || /audio/i.test(innerType)) {
        mediaKind = "audio";
    }

    return {
        buffer: Buffer.isBuffer(buffer) ? buffer : Buffer.from(buffer),
        mediaKind,
        mime: mime || (mediaKind === "video" ? "video/mp4" : mediaKind === "audio" ? "audio/mpeg" : "image/jpeg"),
        caption
    };
}

/**
 * تقصير رابط عبر خدمات مجانية مع مهلة 15 ثانية وإعادة محاولة
 */
export async function shortenUrlWithFallback(targetUrl) {
    const safeUrl = validateSafeUrl(targetUrl);

    // المصدر الأول: is.gd
    try {
        const res = await fetchTextWithRetry(
            `https://is.gd/create.php?format=simple&url=${encodeURIComponent(safeUrl)}`,
            {},
            { timeoutMs: 15000, retries: 1 }
        );
        const short = String(res || "").trim();
        if (/^https?:\/\/is\.gd\/\w+/i.test(short)) {
            return short;
        }
    } catch {
        // الانتقال للمصدر الاحتياطي
    }

    // المصدر الثاني: tinyurl.com
    try {
        const res = await fetchTextWithRetry(
            `https://tinyurl.com/api-create.php?url=${encodeURIComponent(safeUrl)}`,
            {},
            { timeoutMs: 15000, retries: 1 }
        );
        const short = String(res || "").trim();
        if (/^https?:\/\/tinyurl\.com\/\w+/i.test(short)) {
            return short;
        }
    } catch {
        // الانتقال للمصدر الثالث
    }

    // المصدر الثالث: v.gd
    const res = await fetchTextWithRetry(
        `https://v.gd/create.php?format=simple&url=${encodeURIComponent(safeUrl)}`,
        {},
        { timeoutMs: 15000, retries: 1 }
    );
    const short = String(res || "").trim();
    if (/^https?:\/\/v\.gd\/\w+/i.test(short)) {
        return short;
    }

    throw new Error("تعذر تقصير الرابط حالياً من جميع المصادر المتاحة.");
}

const handler = async (m, { conn, text, command }) => {
    const normCmd = normalizeArabic(command || "");
    const argText = (text || "").trim();

    try {
        // 1) افتحها (استخراج رسائل العرض لمرة واحدة)
        if (["افتحها", "فتح_مره", "عرض_مره", "readviewonce", "vv"].includes(normCmd)) {
            if (!m?.quoted) {
                return await m.reply(
                    styledReply(
                        "فتح العرض لمرة واحدة",
                        "🔓 *طريقة الاستخدام:*\nردّ على رسالة العرض لمرة واحدة (صورة/فيديو/صوت) واكتب:\n`.افتحها`"
                    )
                );
            }
            const { buffer, mediaKind, mime, caption } = await extractViewOnceMedia(m, conn);
            const finalCaption = `🔓 *تم فتح رسالة العرض لمرة واحدة بنجاح*${caption ? `\n\n📝 *الوصف:* ${caption}` : ""}\n*『 𝑀𝑈𝑆𝐴𝑆𝐻𝐼 𝐵𝑂𝑇 ⚔️ 』*`;

            if (mediaKind === "video") {
                return await conn.sendMessage(
                    m.chat,
                    { video: buffer, mimetype: mime, caption: finalCaption, ...msgUrl() },
                    { quoted: m }
                );
            }
            if (mediaKind === "audio") {
                return await conn.sendMessage(
                    m.chat,
                    { audio: buffer, mimetype: mime, ptt: false, ...msgUrl() },
                    { quoted: m }
                );
            }
            return await conn.sendMessage(
                m.chat,
                { image: buffer, caption: finalCaption, ...msgUrl() },
                { quoted: m }
            );
        }

        // 2) تقصير الروابط (.تقصير)
        if (["تقصير", "اختصار", "shorturl", "shorten"].includes(normCmd)) {
            const rawUrl = argText || (m.quoted?.text || "").trim();
            if (!rawUrl) {
                return await m.reply(
                    styledReply(
                        "تقصير الروابط",
                        "🔗 *طريقة الاستخدام:*\n`.تقصير <الرابط>`\n\n*مثال:*\n`.تقصير https://github.com`"
                    )
                );
            }
            const shortUrl = await shortenUrlWithFallback(rawUrl);
            return await m.reply(
                styledReply(
                    "تقصير الروابط",
                    `✅ *تم اختصار الرابط بنجاح:*\n\n🔗 *الأصلي:* ${rawUrl}\n⚡ *المختصر:* ${shortUrl}`
                )
            );
        }

        // 3) جلب محتوى رابط (.جلب)
        if (["جلب", "فحص_رابط", "fetch", "get"].includes(normCmd)) {
            const rawUrl = argText || (m.quoted?.text || "").trim();
            if (!rawUrl) {
                return await m.reply(
                    styledReply(
                        "جلب الرابط",
                        "🌐 *طريقة الاستخدام:*\n`.جلب <الرابط>`\n\n*مثال:*\n`.جلب https://api.github.com/zen`"
                    )
                );
            }

            const safeUrl = validateSafeUrl(rawUrl);
            const controller = new AbortController();
            const timer = setTimeout(() => controller.abort(), 15000);
            let res;
            try {
                res = await fetch(safeUrl, {
                    signal: controller.signal,
                    headers: { "User-Agent": "MusashiBot/2.0" }
                });
            } finally {
                clearTimeout(timer);
            }

            if (!res.ok) {
                return await m.reply(
                    styledReply("جلب الرابط", `❌ فشل الطلب برمز حالة HTTP ${res.status}.`)
                );
            }

            const contentType = (res.headers.get("content-type") || "").toLowerCase();
            const arrayBuf = await res.arrayBuffer();
            const buf = Buffer.from(arrayBuf);

            if (buf.length > 20 * 1024 * 1024) {
                return await m.reply(
                    styledReply("جلب الرابط", "⚠️ حجم الملف يتجاوز الحد المسموح (20 ميجابايت).")
                );
            }

            if (contentType.includes("image/")) {
                return await conn.sendMessage(
                    m.chat,
                    { image: buf, caption: `🌐 *تم الجلب من:* ${safeUrl}\n*『 𝑀𝑈𝑆𝐴𝑆𝐻𝐼 𝐵𝑂𝑇 ⚔️ 』*`, ...msgUrl() },
                    { quoted: m }
                );
            }

            if (contentType.includes("video/")) {
                return await conn.sendMessage(
                    m.chat,
                    { video: buf, caption: `🌐 *تم الجلب من:* ${safeUrl}\n*『 𝑀𝑈𝑆𝐴𝑆𝐻𝐼 𝐵𝑂𝑇 ⚔️ 』*`, ...msgUrl() },
                    { quoted: m }
                );
            }

            if (contentType.includes("audio/")) {
                return await conn.sendMessage(
                    m.chat,
                    { audio: buf, mimetype: contentType.split(";")[0], ptt: false, ...msgUrl() },
                    { quoted: m }
                );
            }

            const textBody = buf.toString("utf8");
            if (contentType.includes("application/json")) {
                let pretty = textBody;
                try {
                    pretty = JSON.stringify(JSON.parse(textBody), null, 2);
                } catch {}
                return await m.reply(
                    styledReply("جلب JSON", `\`\`\`json\n${pretty.slice(0, 3200)}\n\`\`\``)
                );
            }

            return await m.reply(
                styledReply(
                    "جلب محتوى الرابط",
                    `🌐 *الرابط:* ${safeUrl}\n📦 *النوع:* ${contentType || "text/plain"}\n\n${textBody.slice(0, 3000)}`
                )
            );
        }
    } catch (err) {
        console.error("[MUSASHI][plugins/tools/viewonce_and_fetch.js] exception", err?.stack || err);
        return await m.reply(`╭─┈─┈─⟞ ❌ خطأ ⟝─┈─┈─╮
┃ تعذّر تنفيذ الأمر. حاول مرة أخرى.
╰─┈─┈─⟞ ⚔️ ⟝─┈─┈─╯`);
    }
};

handler.help = ["افتحها", "تقصير", "جلب"];
handler.tags = ["tools"];
handler.category = "tools";
handler.usage = ["افتحها", "تقصير <رابط>", "جلب <رابط>"];
handler.desc = "فتح رسائل العرض لمرة واحدة، تقصير الروابط، وجلب محتوى الروابط بأمان";
handler.command = ["افتحها", "فتح_مرة", "عرض_مرة", "تقصير", "اختصار", "جلب", "فحص_رابط"];

export default handler;
