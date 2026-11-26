import { uploadToCatbox } from "../../core/utils.js";
import { askAiWithFallback, ocrImageWithFallback, fetchWithRetry } from "../../lib/apiHelper.js";
import { IDENTITY } from "../../core/theme.js";
import { isInstanceOwner } from "../../core/config.js";
import {
    addToMemory,
    getMemory,
    buildContext,
    clearMemory,
    checkAiRateLimit,
    MAX_MEMORY_PER_USER,
} from "../../lib/aiMemory.js";
import { findClosestCommand } from "../../core/normalizeArabic.js";
import { isFeatureEnabled, setFeatureEnabled } from "../../core/features.js";

const AI_COMMAND_ERRORS = {
    cooldown: "الرجاء الانتظار قليلاً قبل إرسال طلب آخر.",
    notAdmin: "هذا الأمر مخصص للمشرفين فقط.",
    notOwner: "هذا الأمر مخصص لمالك النسخة فقط.",
    notGroup: "هذا الأمر يعمل داخل المجموعات فقط.",
    notPrivate: "هذا الأمر يعمل في المحادثة الخاصة فقط.",
    botAdmin: "يجب أن يكون البوت مشرفاً أولاً للتنفيذ.",
    invalidInput: "المدخلات غير صحيحة. يرجى التحقق من الأمر والمحاولة مرة أخرى.",
    apiError: "خدمة الذكاء الاصطناعي غير متاحة حالياً، يرجى المحاولة لاحقاً.",
};

function getSmartErrorMessage(error, context = "") {
    console.error(`[AI${context ? `:${context}` : ""}] ${error?.stack || error}`);
    return "حدث خطأ، حاول لاحقاً";
}

function suggestSimilarCommand(input, availableCommands) {
    if (!input || !availableCommands || !availableCommands.length) return null;
    const suggestion = findClosestCommand(input, availableCommands);
    return suggestion ? `\n\n💡 هل تقصد الأمر: *.${suggestion}*؟` : "";
}

const handler = async (m, { conn, bot, command, text, args = [] }) => {
    const inputText = text?.trim() || m.quoted?.text?.trim() || "";
    const senderId = m.sender || "";
    const isGroup = Boolean(m.isGroup);
    const isAdmin = Boolean(m.isAdmin || m.isOwner);
    const hasOwner = Boolean(m.isOwner || isInstanceOwner(m.sender, { bot, conn }));

    // 1. ".مزود_الذكاء" — Configure AI Provider (Owner Only)
    if (["مزود_الذكاء", "ai_provider"].includes(command)) {
        if (!hasOwner) return m.reply("👑 هذا الإعداد خاص بمالك النسخة فقط.");

        const chosen = args[0]?.toLowerCase();
        const valid = ["pollinations", "openai", "gemini"];
        if (!chosen || !valid.includes(chosen)) {
            const current = global.db?.settings?.aiProvider || process.env.AI_PROVIDER || "pollinations";
            return m.reply(
                `🤖 *إعداد مزود الذكاء الاصطناعي*\n\n` +
                `📌 المزود الحالي: *${current}*\n` +
                `🔄 للتغيير اكتب:\n` +
                `• *.مزود_الذكاء pollinations* (مجاني ومباشر)\n` +
                `• *.مزود_الذكاء openai* (يتطلب OPENAI_API_KEY في .env)\n` +
                `• *.مزود_الذكاء gemini* (يتطلب GEMINI_API_KEY في .env)`
            );
        }

        if (!global.db) global.db = { settings: {} };
        if (!global.db.settings) global.db.settings = {};
        global.db.settings.aiProvider = chosen;
        return m.reply(`✅ تم تغيير مزود الذكاء الاصطناعي إلى: *${chosen}*`);
    }

    // 2. ".مسح_الذاكرة" — Clear AI conversation memory
    if (["مسح_الذاكرة", "clear_memory", "نسيان"].includes(command)) {
        clearMemory(senderId);
        return m.reply("🧠 تم مسح ذاكرة المحادثة الخاصة بك. يمكنك بدء محادثة جديدة الآن.");
    }

    // 3. ".ذاكرة" — View memory status
    if (["ذاكرة", "memory_status", "الذاكرة"].includes(command)) {
        const mem = getMemory(senderId);
        return m.reply(`🧠 *ذاكرة محادثاتك:*\nعدد الرسائل المخزنة: ${mem.length}\nالحد الأقصى: ${MAX_MEMORY_PER_USER * 2} رسالة`);
    }

    // 3b. ".ذكاء_تلقائي" — Toggle optional AI auto-reply per group (Admin/Owner only)
    if (["ذكاء_تلقائي", "رد_ذكي"].includes(command)) {
        if (!isGroup) return m.reply("🤖 هذا الإعداد خاص بالمجموعات فقط.");
        if (!isAdmin && !hasOwner) return m.reply("🛡️ تفعيل أو إيقاف الرد التلقائي الذكي متاح للمشرفين فقط.");
        const sub = String(args[0] || "").trim();
        if (!sub) {
            const on = isFeatureEnabled("ai_autoreply", { chatId: m.chat, isGroup: true });
            return m.reply(
                `🤖 *الرد التلقائي الذكي في المجموعة:* ${on ? "🟢 مفعّل" : "🔴 متوقف"}\n` +
                `• للتشغيل: *.ذكاء_تلقائي تشغيل*\n• للإيقاف: *.ذكاء_تلقائي ايقاف*\n` +
                `> عند التفعيل يرد البوت تلقائياً عند ذكر "موساشي" أو الرد على رسالته مع حدود استخدام عادلة.`
            );
        }
        if (["تشغيل", "تفعيل", "on"].includes(sub.toLowerCase())) {
            setFeatureEnabled("ai_autoreply", true, { chatId: m.chat, isGroup: true });
            return m.reply("🟢 تم *تفعيل* الرد التلقائي الذكي في هذه المجموعة (يستجيب عند الرد على البوت أو مناداته).");
        }
        if (["ايقاف", "إيقاف", "تعطيل", "off"].includes(sub.toLowerCase())) {
            setFeatureEnabled("ai_autoreply", false, { chatId: m.chat, isGroup: true });
            return m.reply("🔴 تم *إيقاف* الرد التلقائي الذكي في هذه المجموعة.");
        }
        return m.reply("💡 استخدم: *.ذكاء_تلقائي تشغيل* أو *.ذكاء_تلقائي ايقاف*.");
    }

    // فحص حد الاستخدام ومنع الرد المتكرر على الرسالة نفسها قبل استدعاء خدمات الذكاء الخارجية
    if (inputText || ["حلل_صورة", "وصف_صورة", "تحليل_صورة", "vision"].includes(command)) {
        const rate = checkAiRateLimit({
            userId: senderId,
            chatId: m.chat,
            isGroup,
            isOwner: hasOwner,
            msgId: m?.key?.id || m?.id || "",
        });
        if (!rate.allowed) {
            if (rate.duplicate) return;
            return m.reply(rate.reason);
        }
    }

    // 4. ".تلخيص" — Summarize Long Text
    if (["تلخيص", "لخص", "summarize"].includes(command)) {
        if (!inputText) {
            return m.reply("📝 *اكتب النص أو رد على رسالة طويلة لتلخيصها في نقاط واضحة.*");
        }
        try {
            await m.react?.("⏳");
            // Add user message to memory
            addToMemory(senderId, "user", inputText);
            const res = await askAiWithFallback(
                `لخص النص التالي بشكل منظم وواضح:\n\n${inputText}`,
                "أنت مساعد ذكي متخصص في تلخيص النصوص العربية والأجنبية في نقاط واضحة ومختصرة باللغة العربية."
            );
            addToMemory(senderId, "assistant", res);
            await m.react?.("✅");
            return m.reply(`📋 *ملخص النص:*\n\n${res}\n\n> *${IDENTITY.signature}*`);
        } catch (err) {
        console.error("[MUSASHI][plugins/ai/assistant.js] exception", err?.stack || err);
            await m.react?.("❌");
            return m.reply(`╭─┈─┈─⟞ ❌ خطأ ⟝─┈─┈─╮
┃ تعذّر تنفيذ الأمر. حاول مرة أخرى.
╰─┈─┈─⟞ ⚔️ ⟝─┈─┈─╯`);
        }
    }

    // 5. ".ترجم" / ".ترجمة" — Multi-language Translation
    if (["ترجم", "ترجمة", "translate", "tr"].includes(command)) {
        if (!inputText) {
            return m.reply(
                "🌐 *اكتب النص أو رد على رسالة لترجمتها*\nمثال:\n*.ترجم Hello world*\nأو لتحديد اللغة:\n*.ترجم en|مرحبا بك في عالم الساموراي*"
            );
        }

        let targetLang = "العربية";
        let contentToTranslate = inputText;
        if (inputText.includes("|")) {
            const [langPart, ...rest] = inputText.split("|");
            if (langPart.trim()) {
                targetLang = langPart.trim();
                contentToTranslate = rest.join("|").trim();
            }
        }

        try {
            await m.react?.("⏳");
            addToMemory(senderId, "user", inputText);
            const res = await askAiWithFallback(
                `ترجم إلى ${targetLang}:\n${contentToTranslate}`,
                `أنت مترجم احترافي دقيق. ترجم النص المطلوب إلى (${targetLang}) بدقة مع الحفاظ على المعنى والسياق، وأعطِ النص المترجم مباشرة.`
            );
            addToMemory(senderId, "assistant", res);
            await m.react?.("✅");
            return m.reply(`🌐 *الترجمة (${targetLang}):*\n\n${res}\n\n> *${IDENTITY.signature}*`);
        } catch (err) {
        console.error("[MUSASHI][plugins/ai/assistant.js] exception", err?.stack || err);
            await m.react?.("❌");
            return m.reply(`╭─┈─┈─⟞ ❌ خطأ ⟝─┈─┈─╮
┃ تعذّر تنفيذ الأمر. حاول مرة أخرى.
╰─┈─┈─⟞ ⚔️ ⟝─┈─┈─╯`);
        }
    }

    // 6. ".برمجة" / ".كود_ذكي" — Coding & Debugging Assistant
    if (["برمجة", "كود_ذكي", "مستر_كود", "codeai"].includes(command)) {
        if (!inputText) {
            return m.reply(
                "💻 *اكتب سؤالك البرمجي أو الكود الذي تريد إصلاحه أو شرحه بعد الأمر*\nمثال: *.برمجة دالة جافاسكربت لفرز مصفوفة*"
            );
        }
        try {
            await m.react?.("⏳");
            addToMemory(senderId, "user", inputText);
            const res = await askAiWithFallback(
                inputText,
                "أنت مهندس برمجيات خبير في JavaScript وPython وجميع لغات البرمجة. اشرح الحل بوضوح باللغة العربية مع كتابة الكود النظيف."
            );
            addToMemory(senderId, "assistant", res);
            await m.react?.("✅");
            return m.reply(`💻 *المساعد البرمجي الذكي:*\n\n${res}\n\n> *${IDENTITY.signature}*`);
        } catch (err) {
        console.error("[MUSASHI][plugins/ai/assistant.js] exception", err?.stack || err);
            await m.react?.("❌");
            return m.reply(`╭─┈─┈─⟞ ❌ خطأ ⟝─┈─┈─╮
┃ تعذّر تنفيذ الأمر. حاول مرة أخرى.
╰─┈─┈─⟞ ⚔️ ⟝─┈─┈─╯`);
        }
    }

    // 7. ".تأليف" / ".انشاء_نص" — Creative Writing / Content Generation
    if (["تأليف", "انشاء_نص", "مقال", "قصة"].includes(command)) {
        if (!inputText) {
            return m.reply(
                "✍️ *اكتب موضوع القصة أو المقال أو النص الذي تريد إنشاءه بعد الأمر*\nمثال: *.تأليف قصة قصيرة عن ساموراي في طوكيو*"
            );
        }
        try {
            await m.react?.("⏳");
            addToMemory(senderId, "user", inputText);
            const res = await askAiWithFallback(
                `اكتب نصاً إبداعياً متكاملاً حول: ${inputText}`,
                "أنت كاتب وأديب مبدع باللغة العربية. اكتب نصوصاً ومقالات وقصصاً احترافية وجذابة."
            );
            addToMemory(senderId, "assistant", res);
            await m.react?.("✅");
            return m.reply(`✍️ *النص الإبداعي:*\n\n${res}\n\n> *${IDENTITY.signature}*`);
        } catch (err) {
        console.error("[MUSASHI][plugins/ai/assistant.js] exception", err?.stack || err);
            await m.react?.("❌");
            return m.reply(`╭─┈─┈─⟞ ❌ خطأ ⟝─┈─┈─╮
┃ تعذّر تنفيذ الأمر. حاول مرة أخرى.
╰─┈─┈─⟞ ⚔️ ⟝─┈─┈─╯`);
        }
    }

    // 8. ".حلل_صورة" / ".وصف_صورة" — AI Vision Image Analysis
    if (["حلل_صورة", "وصف_صورة", "تحليل_صورة", "vision"].includes(command)) {
        const q = m.quoted || m;
        const mime = (q.msg || q).mimetype || "";
        if (!/image/.test(mime)) {
            return m.reply(
                "🖼️ *رد على صورة مع كتابة سؤالك (أو بدون سؤال) ليقوم الذكاء الاصطناعي بتحليلها ووصفها.*"
            );
        }

        const promptQuestion =
            text?.trim() || "صف هذه الصورة بالتفصيل باللغة العربية، واستخرج أي معلومات مهمة فيها.";

        try {
            await m.react?.("⏳");
            const buffer = await q.download();

            const answer = await fetchWithRetry(
                async () => {
                    if (process.env.GEMINI_API_KEY?.trim()) {
                        const key = process.env.GEMINI_API_KEY.trim();
                        const model = process.env.GEMINI_MODEL || "gemini-1.5-flash";
                        const url = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${encodeURIComponent(key)}`;
                        const res = await fetch(url, {
                            method: "POST",
                            headers: { "Content-Type": "application/json" },
                            body: JSON.stringify({
                                contents: [
                                    {
                                        parts: [
                                            { text: promptQuestion },
                                            {
                                                inline_data: {
                                                    mime_type: mime || "image/jpeg",
                                                    data: buffer.toString("base64"),
                                                },
                                            },
                                        ],
                                    },
                                ],
                            }),
                            signal: AbortSignal.timeout(15000),
                        });
                        const data = await res.json();
                        const reply = data?.candidates?.[0]?.content?.parts?.[0]?.text;
                        if (reply) return reply;
                    }

                    const imageUrl = await uploadToCatbox(buffer);
                    const res = await fetch("https://text.pollinations.ai/openai", {
                        method: "POST",
                        headers: { "Content-Type": "application/json" },
                        body: JSON.stringify({
                            model: "openai",
                            messages: [
                                {
                                    role: "user",
                                    content: [
                                        { type: "text", text: promptQuestion },
                                        { type: "image_url", image_url: { url: imageUrl } },
                                    ],
                                },
                            ],
                        }),
                        signal: AbortSignal.timeout(15000),
                    });
                    const data = await res.json();
                    const content = data?.choices?.[0]?.message?.content;
                    if (!content) throw new Error("Empty vision response");
                    return content;
                },
                {
                    fallbackFn: async () => {
                        const ocrText = await ocrImageWithFallback(buffer).catch(() => "");
                        const sharpMod = await import("sharp");
                        const sharp = sharpMod.default || sharpMod;
                        const meta = await sharp(buffer).metadata().catch(() => ({}));
                        return await askAiWithFallback(
                            `${promptQuestion}\nمعلومات الصورة: الأبعاد ${meta.width || 0}x${meta.height || 0}، الصيغة ${meta.format || mime}.${ocrText ? `\nالنص المستخرج من الصورة: ${ocrText}` : ""}`,
                            "أنت محلل صور ذكي باللغة العربية."
                        );
                    },
                    errorMessage: "❌ تعذر تحليل الصورة حالياً، يرجى المحاولة لاحقاً.",
                }
            );

            await m.react?.("✅");
            return m.reply(`👁️ *تحليل الصورة الذكي:*\n\n${answer}\n\n> *${IDENTITY.signature}*`);
        } catch (err) {
        console.error("[MUSASHI][plugins/ai/assistant.js] exception", err?.stack || err);
            await m.react?.("❌");
            return m.reply(`╭─┈─┈─⟞ ❌ خطأ ⟝─┈─┈─╮
┃ تعذّر تنفيذ الأمر. حاول مرة أخرى.
╰─┈─┈─⟞ ⚔️ ⟝─┈─┈─╯`);
        }
    }

    // 9. ".بوت" / ".مساعد" — Smart Context-Aware AI Chat
    if (["اسأل", "مساعد", "ai", "ask"].includes(command)) {
        if (!inputText) {
            const mem = getMemory(senderId);
            const memInfo = mem.length > 0 ? `\n\n🧠 لديك ${mem.length} رسالة في ذاكرة المحادثة. استخدم .مسح_الذاكرة لمسحها.` : "";
            return m.reply(`💬 *اكتب سؤالك أو رسالتك للمساعد الذكي*\nمثال: *.بوت ما هي عاصمة اليابان؟*${memInfo}`);
        }

        // Protect admin commands from being executed via AI
        const adminKeywords = ["حظر", "طرد", "مسح", "حذف", "تعديل_اللقب", "إلغاء_تسجيل", "تعيين_الجروب"];
        const lowerInput = inputText.toLowerCase();
        if (adminKeywords.some(kw => lowerInput.includes(kw)) && !hasOwner) {
            return m.reply("🔒 لا يمكن تنفيذ أوامر الإدارة عبر المساعد الذكي. يرجى استخدام الأمر مباشرةً.");
        }

        try {
            await m.react?.("⏳");
            addToMemory(senderId, "user", inputText);

            const context = buildContext(senderId, 6);
            const fullPrompt = context
                ? `سياق المحادثة السابقة:\n${context}\n\nسؤال المستخدم الحالي: ${inputText}`
                : inputText;

            const res = await askAiWithFallback(
                fullPrompt,
                "أنت MUSASHI BOT، مساعد ذكي باللغة العربية، طورك موساشي (AHMED MAGDI). تتحدث بلغة محترمة ومهذبة، وتقدم إجابات دقيقة ومفيدة. إذا لم تعرف الإجابة، قل ذلك بوضوح."
            );
            addToMemory(senderId, "assistant", res);
            await m.react?.("✅");
            return m.reply(`🤖 *مساعد موساشي الذكي:*\n\n${res}\n\n> *${IDENTITY.signature}*`);
        } catch (err) {
        console.error("[MUSASHI][plugins/ai/assistant.js] exception", err?.stack || err);
            await m.react?.("❌");
            const suggestion = suggestSimilarCommand(inputText, [
                "تلخيص", "ترجم", "برمجة", "تأليف", "حلل_صورة", "بوت", "مساعد", "موساشي", "إيرن", "إيتاتشي", "لوفي", "مارين", "ميكاسا", "بومني"
            ]);
            return m.reply(`╭─┈─┈─⟞ ❌ خطأ ⟝─┈─┈─╮
┃ تعذّر تنفيذ الأمر. حاول مرة أخرى.
╰─┈─┈─⟞ ⚔️ ⟝─┈─┈─╯`);
        }
    }
};

handler.usage = ["تلخيص", "ترجم", "برمجة", "تأليف", "حلل_صورة", "مزود_الذكاء", "مسح_الذاكرة", "ذاكرة", "ذكاء_تلقائي", "اسأل"];
handler.category = "ai";
handler.command = ["تلخيص", "لخص", "ترجم", "ترجمة", "برمجة", "كود_ذكي", "مستر_كود", "تأليف", "انشاء_نص", "مقال", "قصة", "حلل_صورة", "وصف_صورة", "تحليل_صورة", "مزود_الذكاء", "مسح_الذاكرة", "نسيان", "ذاكرة", "الذاكرة", "ذكاء_تلقائي", "رد_ذكي", "اسأل", "مساعد"];

export { getSmartErrorMessage };

handler.desc = "تلخيص نص طويل";
export default handler;
