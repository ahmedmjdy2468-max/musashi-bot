import { normalizeArabic } from "../../core/normalizeArabic.js";
import { formatBox, createAdReplyContext, IDENTITY } from "../../core/theme.js";
import { isIP } from "node:net";
import { isPrivateIp, assertPublicUrl } from "../../lib/downloads/safeDownload.js";
import { ctaUrlButton, sendInteractiveCard, webCtaFallback } from "../../lib/interactive.js";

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

/** التقصير عبر خدمات طرف ثالث أُوقف. الرابط الأصلي يُفتح بزر أخضر. */
export async function shortenUrlWithFallback() {
    throw new Error("تقصير الروابط عبر خدمة غير رسمية غير متاح");
}

async function sendGreenUrl(conn, m, command, page, title, body) {
    const fallback = webCtaFallback(body, `.${command}`);
    const sent = await sendInteractiveCard(
        conn,
        m.chat,
        {
            title,
            body,
            fallbackBody: fallback,
            buttons: [ctaUrlButton("افتح الرابط", page)],
        },
        m,
    );
    if (!sent) await m.reply(fallback);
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
                        "🔗 *طريقة الاستخدام:*\n`.تقصير <الرابط>`\n\nأرسل رابط الصفحة بعد الأمر. الفتح يكون من الزر الأخضر."
                    )
                );
            }
            const safeUrl = validateSafeUrl(rawUrl);
            await sendGreenUrl(
                conn,
                m,
                command || "تقصير",
                safeUrl,
                "فتح الرابط",
                `🔗 *فتح الرابط*\n\nالبوت لا يقصّر الروابط عبر خدمة غير رسمية، ولا يعرض رابطاً خاماً.\n> *${IDENTITY.signature}*`,
            );
            return;
        }

        // 3) جلب محتوى رابط (.جلب)
        if (["جلب", "فحص_رابط", "fetch", "get"].includes(normCmd)) {
            const rawUrl = argText || (m.quoted?.text || "").trim();
            if (!rawUrl) {
                return await m.reply(
                    styledReply(
                        "جلب الرابط",
                        "🌐 *طريقة الاستخدام:*\n`.جلب <الرابط>`\n\nأرسل رابط ملف مباشر بعد الأمر. صفحات الويب لا تُكشط."
                    )
                );
            }

            const safeUrl = validateSafeUrl(rawUrl);
            await assertPublicUrl(safeUrl);
            const controller = new AbortController();
            const timer = setTimeout(() => controller.abort(), 15000);
            let res;
            try {
                res = await fetch(safeUrl, {
                    signal: controller.signal,
                    headers: { "User-Agent": "MusashiBot/2.0" },
                    redirect: "manual",
                });
            } finally {
                clearTimeout(timer);
            }

            if ([301, 302, 303, 307, 308].includes(res.status)) {
                return await m.reply(
                    styledReply("جلب الرابط", "❌ إعادة التوجيه غير مدعومة في الجلب المباشر.")
                );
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

            if (contentType.includes("text/html")) {
                return await m.reply(
                    styledReply(
                        "جلب الرابط",
                        "صفحات الويب لا تُكشط. أرسل رابط ملف مباشر، أو افتح الصفحة بنفسك."
                    )
                );
            }

            if (contentType.includes("image/")) {
                return await conn.sendMessage(
                    m.chat,
                    { image: buf, caption: `🌐 *تم جلب الملف*\n> *${IDENTITY.signature}*`, ...msgUrl() },
                    { quoted: m }
                );
            }

            if (contentType.includes("video/")) {
                return await conn.sendMessage(
                    m.chat,
                    { video: buf, caption: `🌐 *تم جلب الملف*\n> *${IDENTITY.signature}*`, ...msgUrl() },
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
                    `📦 *النوع:* ${contentType || "text/plain"}\n\n${textBody.slice(0, 3000)}`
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
handler.desc = "فتح رسائل العرض لمرة واحدة، فتح الرابط بزر أخضر بلا تقصير غير رسمي، وجلب ملف مباشر بلا كشط صفحات";
handler.command = ["افتحها", "فتح_مرة", "عرض_مرة", "تقصير", "اختصار", "جلب", "فحص_رابط"];

export default handler;
