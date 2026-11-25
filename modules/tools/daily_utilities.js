import fs from "fs";
import path from "path";
import { fetchJsonWithRetry } from "../../lib/apiHelper.js";
import { normalizeArabic } from "../../core/normalizeArabic.js";
import { formatBox, createAdReplyContext } from "../../core/theme.js";
import { generateVoiceNoteTTS } from "../voices/voice1.js";

function styledReply(title, text) {
    return formatBox(title, String(text || "").split("\n"));
}

function msgUrl(jid) {
    return { contextInfo: createAdReplyContext(jid) };
}

const DB_FILE_PATH = path.resolve(process.cwd(), "database.json");
const activeReminderTimers = new Map();

/**
 * تحويل الأرقام العربية/الفارسية إلى إنجليزية
 */
export function normalizeDigits(str = "") {
    return String(str)
        .replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x0660))
        .replace(/[۰-۹]/g, (d) => String(d.charCodeAt(0) - 0x06f0));
}

/**
 * تحليل مدة التذكير مثل: 10ث، 5د، 2س، 1ي أو 10s, 5m, 2h, 1d
 * @returns {{ ms: number, label: string, message: string } | null}
 */
export function parseReminderInput(rawText = "") {
    const cleaned = normalizeDigits(String(rawText || "").trim());
    const match = cleaned.match(/^(\d+(?:\.\d+)?)\s*(ثانية|ثانيه|ثواني|ث|دقيقة|دقيقه|دقائق|د|ساعة|ساعه|ساعات|س|يوم|ايام|أيام|ي|s|sec|m|min|h|hr|d|day)\s+(.+)$/i);
    if (!match) return null;

    const value = parseFloat(match[1]);
    if (!Number.isFinite(value) || value <= 0) return null;

    const unitRaw = normalizeArabic(match[2]);
    const message = match[3].trim();
    if (!message) return null;

    let multiplier = 60 * 1000;
    let unitLabel = "دقيقة";

    if (["ث", "ثانيه", "ثواني", "s", "sec"].includes(unitRaw)) {
        multiplier = 1000;
        unitLabel = "ثانية";
    } else if (["د", "دقيقه", "دقائق", "m", "min"].includes(unitRaw)) {
        multiplier = 60 * 1000;
        unitLabel = "دقيقة";
    } else if (["س", "ساعه", "ساعات", "h", "hr"].includes(unitRaw)) {
        multiplier = 60 * 60 * 1000;
        unitLabel = "ساعة";
    } else if (["ي", "يوم", "ايام", "d", "day"].includes(unitRaw)) {
        multiplier = 24 * 60 * 60 * 1000;
        unitLabel = "يوم";
    }

    const ms = Math.round(value * multiplier);
    if (ms < 1000 || ms > 30 * 24 * 60 * 60 * 1000) return null;

    return {
        ms,
        label: `${value} ${unitLabel}`,
        message
    };
}

function saveRemindersToDisk() {
    try {
        if (!global.db) return;
        global.db?.touch?.();
    } catch {}
}

export function scheduleReminderRecord(record, conn) {
    if (!record || !record.id) return;
    const remaining = Math.max(500, record.dueAt - Date.now());
    if (activeReminderTimers.has(record.id)) {
        clearTimeout(activeReminderTimers.get(record.id));
    }

    const timer = setTimeout(async () => {
        activeReminderTimers.delete(record.id);
        try {
            if (conn && typeof conn.sendMessage === "function") {
                await conn.sendMessage(record.chat, {
                    text: `⏰ *تذكير من موساشي بوت!*\n\n👤 @${String(record.sender || "").split("@")[0]}\n📌 *التذكير:* ${record.message}\n*『 𝑀𝑈𝑆𝐴𝑆𝐻𝐼 𝐵𝑂𝑇 ⚔️ 』*`,
                    mentions: record.sender ? [record.sender] : []
                });
            }
        } catch {}
        if (global.db && Array.isArray(global.db.reminders)) {
            global.db.reminders = global.db.reminders.filter((r) => r.id !== record.id);
            saveRemindersToDisk();
        }
    }, remaining);

    if (typeof timer.unref === "function") timer.unref();
    activeReminderTimers.set(record.id, timer);
}

export function cancelReminderById(id) {
    if (activeReminderTimers.has(id)) {
        clearTimeout(activeReminderTimers.get(id));
        activeReminderTimers.delete(id);
    }
    if (global.db && Array.isArray(global.db.reminders)) {
        global.db.reminders = global.db.reminders.filter((r) => r.id !== id);
        saveRemindersToDisk();
    }
}

export function restorePendingReminders(conn) {
    if (!global.db || !Array.isArray(global.db.reminders)) return;
    const now = Date.now();
    global.db.reminders = global.db.reminders.filter((r) => r && r.dueAt > now - 60000);
    for (const r of global.db.reminders) {
        scheduleReminderRecord(r, conn);
    }
}

/**
 * حاسبة رياضية آمنة بدون استخدام eval
 */
export function evaluateSafeMath(rawExpr = "") {
    let expr = normalizeDigits(String(rawExpr || "").trim())
        .replace(/×/g, "*")
        .replace(/÷/g, "/")
        .replace(/،/g, ",")
        .replace(/\^/g, "**")
        .replace(/\bpi\b/gi, String(Math.PI))
        .replace(/\be\b/g, String(Math.E));

    if (!expr) throw new Error("يرجى كتابة معادلة حسابية.");

    // مقيّم تعابير رياضية بالنزول التكراري — بدون eval ولا new Function.
    const FUNCS = {
        sqrt: Math.sqrt, abs: Math.abs, round: Math.round, floor: Math.floor, ceil: Math.ceil,
        sin: Math.sin, cos: Math.cos, tan: Math.tan, log: Math.log10, ln: Math.log,
        pow: Math.pow, max: Math.max, min: Math.min
    };
    const src = expr.replace(/\s+/g, "").toLowerCase();
    let pos = 0;
    const peek = () => src[pos];
    const parseExpr = () => {
        let v = parseTerm();
        while (peek() === "+" || peek() === "-") { const op = src[pos++]; const r = parseTerm(); v = op === "+" ? v + r : v - r; }
        return v;
    };
    const parseTerm = () => {
        let v = parseUnary();
        while ((peek() === "*" && src[pos + 1] !== "*") || peek() === "/" || peek() === "%") {
            const op = src[pos++]; const r = parseUnary();
            if ((op === "/" || op === "%") && r === 0) throw new Error("لا يمكن القسمة على صفر.");
            v = op === "*" ? v * r : op === "/" ? v / r : v % r;
        }
        return v;
    };
    const parseUnary = () => {
        if (peek() === "-") { pos++; return -parseUnary(); }
        if (peek() === "+") { pos++; return parseUnary(); }
        return parsePower();
    };
    const parsePower = () => {
        const base = parsePrimary();
        if (src[pos] === "*" && src[pos + 1] === "*") { pos += 2; return Math.pow(base, parseUnary()); }
        return base;
    };
    const parsePrimary = () => {
        if (peek() === "(") {
            pos++; const v = parseExpr();
            if (peek() !== ")") throw new Error("الأقواس غير متوازنة.");
            pos++; return v;
        }
        const num = /^(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?/.exec(src.slice(pos));
        if (num) { pos += num[0].length; return parseFloat(num[0]); }
        const id = /^[a-z_]+/.exec(src.slice(pos));
        if (id) {
            const name = id[0];
            if (!Object.prototype.hasOwnProperty.call(FUNCS, name)) throw new Error(`الرمز غير مدعوم في المعادلة: ${name}`);
            pos += name.length;
            if (peek() !== "(") throw new Error(`الدالة ${name} تحتاج أقواساً.`);
            pos++;
            const args = [parseExpr()];
            while (peek() === ",") { pos++; args.push(parseExpr()); }
            if (peek() !== ")") throw new Error("الأقواس غير متوازنة.");
            pos++;
            return FUNCS[name](...args);
        }
        throw new Error("المعادلة تحتوي على رموز غير مسموحة.");
    };
    const result = parseExpr();
    if (pos < src.length) throw new Error("المعادلة تحتوي على رموز غير مسموحة.");
    if (typeof result !== "number" || !Number.isFinite(result)) {
        throw new Error("النتيجة غير معرفة رياضياً (تأكد من عدم القسمة على صفر).");
    }
    return Number(result.toFixed(8));
}

/**
 * خريطة العملات العربية والعالمية إلى رموز ISO
 */
const CURRENCY_ALIASES = {
    دولار: "USD",
    امريكي: "USD",
    يورو: "EUR",
    ريال: "SAR",
    سعودي: "SAR",
    عماني: "OMR",
    درهم: "AED",
    اماراتي: "AED",
    دينار: "KWD",
    كويتي: "KWD",
    قطري: "QAR",
    بحريني: "BHD",
    اردني: "JOD",
    جنيه: "EGP",
    مصري: "EGP",
    عراقي: "IQD",
    مغربي: "MAD",
    جزائري: "DZD",
    تونسي: "TND",
    ليبي: "LYD",
    سوداني: "SDG",
    يمني: "YER",
    سوري: "SYP",
    لبناني: "LBP",
    ليره: "TRY",
    تركي: "TRY",
    استرليني: "GBP",
    ين: "JPY",
    يوان: "CNY"
};

export function resolveCurrencyCode(input = "") {
    const raw = String(input || "").trim();
    if (!raw) return null;
    const upper = raw.toUpperCase();
    if (/^[A-Z]{3}$/.test(upper)) return upper;
    const norm = normalizeArabic(raw);
    return CURRENCY_ALIASES[norm] || null;
}

export function parseCurrencyArgs(rawText = "") {
    const cleaned = normalizeDigits(String(rawText || "").trim());
    const tokens = cleaned
        .split(/\s+/)
        .map((t) => t.trim())
        .filter((t) => t && !["من", "الى", "إلى", "to", "in"].includes(normalizeArabic(t)));

    if (tokens.length < 3) return null;

    let amount = parseFloat(tokens[0]);
    let fromToken = tokens[1];
    let toToken = tokens[2];

    if (!Number.isFinite(amount)) {
        amount = 1;
        fromToken = tokens[0];
        toToken = tokens[1];
    }

    const from = resolveCurrencyCode(fromToken);
    const to = resolveCurrencyCode(toToken);
    if (!from || !to || amount <= 0) return null;

    return { amount, from, to };
}

const handler = async (m, { conn, text, command }) => {
    const normCmd = normalizeArabic(command || "");
    const argText = (text || "").trim();

    try {
        // 1) ذكرني
        if (["ذكرني", "تذكير", "remind"].includes(normCmd)) {
            const parsed = parseReminderInput(argText);
            if (!parsed) {
                return await m.reply(
                    styledReply(
                        "نظام التذكير الذكي",
                        "⏰ *طريقة الاستخدام:*\n`.ذكرني <المدة> <نص التذكير>`\n\n*الوحدات المدعومة:*\n`ث` (ثانية) | `د` (دقيقة) | `س` (ساعة) | `ي` (يوم)\n\n*أمثلة:*\n`.ذكرني 10د صلاة العصر`\n`.ذكرني 2س مراجعة الدرس`"
                    )
                );
            }

            if (!global.db) global.db = { users: {}, settings: {} };
            if (!Array.isArray(global.db.reminders)) global.db.reminders = [];

            const record = {
                id: `rem_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
                chat: m.chat,
                sender: m.sender,
                message: parsed.message,
                dueAt: Date.now() + parsed.ms,
                createdAt: Date.now()
            };

            global.db.reminders.push(record);
            saveRemindersToDisk();
            scheduleReminderRecord(record, conn);

            return await m.reply(
                styledReply(
                    "تم ضبط التذكير",
                    `✅ *سأذكرك بعد ${parsed.label} إن شاء الله!*\n📌 *الموضوع:* ${parsed.message}`
                )
            );
        }

        // 2) حاسبة
        if (["حاسبه", "احسب", "calc", "calculator"].includes(normCmd)) {
            if (!argText) {
                return await m.reply(
                    styledReply(
                        "الحاسبة العلمية",
                        "🧮 *طريقة الاستخدام:*\n`.حاسبة <المعادلة>`\n\n*أمثلة:*\n`.حاسبة (25 * 4) + sqrt(144)`\n`.حاسبة 2^10 / 4`"
                    )
                );
            }
            const result = evaluateSafeMath(argText);
            return await m.reply(
                styledReply(
                    "الحاسبة العلمية",
                    `🧮 *المعادلة:* \`${argText}\`\n✅ *النتيجة:* *${result}*`
                )
            );
        }

        // 3) تحويل عملات
        if (["تحويل_عملات", "تحويل_عمله", "عمله", "عملات", "صرف", "currency"].includes(normCmd)) {
            const parsed = parseCurrencyArgs(argText);
            if (!parsed) {
                return await m.reply(
                    styledReply(
                        "تحويل العملات",
                        "💱 *طريقة الاستخدام:*\n`.تحويل_عملات <المبلغ> <من> <إلى>`\n\n*أمثلة:*\n`.تحويل_عملات 100 دولار ريال`\n`.تحويل_عملات 50 EUR USD`\n`.تحويل_عملات 10 عماني جنيه`"
                    )
                );
            }

            const { amount, from, to } = parsed;
            let rate = null;

            try {
                const data = await fetchJsonWithRetry(
                    `https://open.er-api.com/v6/latest/${from}`,
                    {},
                    { timeoutMs: 15000, retries: 1 }
                );
                rate = data?.rates?.[to];
            } catch {
                // المصدر الاحتياطي
            }

            if (!rate) {
                const lowerFrom = from.toLowerCase();
                const lowerTo = to.toLowerCase();
                const fallbackData = await fetchJsonWithRetry(
                    `https://cdn.jsdelivr.net/npm/@fawazahmed0/currency-api@latest/v1/currencies/${lowerFrom}.json`,
                    {},
                    { timeoutMs: 15000, retries: 1 }
                );
                rate = fallbackData?.[lowerFrom]?.[lowerTo];
            }

            if (!rate || !Number.isFinite(rate)) {
                throw new Error("تعذر جلب سعر الصرف الحالي لهذه العملة.");
            }

            const converted = (amount * rate).toFixed(2);
            return await m.reply(
                styledReply(
                    "محول العملات الفوري",
                    `💵 *المبلغ:* ${amount} ${from}\n💱 *النتيجة:* *${converted} ${to}*\n📊 *سعر الصرف:* 1 ${from} = ${Number(rate).toFixed(4)} ${to}`
                )
            );
        }

        // 4) طقس
        if (["طقس", "الجو", "حاله_الطقس", "weather"].includes(normCmd)) {
            if (!argText) {
                return await m.reply(
                    styledReply(
                        "حالة الطقس",
                        "🌤️ *طريقة الاستخدام:*\n`.طقس <اسم المدينة>`\n\n*مثال:*\n`.طقس مسقط`\n`.طقس مكة`"
                    )
                );
            }

            const geo = await fetchJsonWithRetry(
                `https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(argText)}&count=1&language=ar&format=json`,
                {},
                { timeoutMs: 15000, retries: 1 }
            );
            const place = geo?.results?.[0];
            if (!place) {
                throw new Error(`لم يتم العثور على مدينة باسم "${argText}".`);
            }

            const weather = await fetchJsonWithRetry(
                `https://api.open-meteo.com/v1/forecast?latitude=${place.latitude}&longitude=${place.longitude}&current=temperature_2m,relative_humidity_2m,apparent_temperature,wind_speed_10m`,
                {},
                { timeoutMs: 15000, retries: 1 }
            );
            const cur = weather?.current || {};

            return await m.reply(
                styledReply(
                    `حالة الطقس - ${place.name}`,
                    `📍 *الموقع:* ${place.name}${place.country ? `، ${place.country}` : ""}\n🌡️ *الحرارة الحالية:* ${cur.temperature_2m ?? "—"}°C\n🤔 *المحسوسة:* ${cur.apparent_temperature ?? "—"}°C\n💧 *الرطوبة:* ${cur.relative_humidity_2m ?? "—"}%\n💨 *سرعة الرياح:* ${cur.wind_speed_10m ?? "—"} كم/س`
                )
            );
        }

        // 5) أوقات الصلاة
        if (["صلاه", "اوقات_الصلاه", "مواقيت_الصلاه", "مواقيت", "prayer"].includes(normCmd)) {
            if (!argText) {
                return await m.reply(
                    styledReply(
                        "مواقيت الصلاة",
                        "🕌 *طريقة الاستخدام:*\n`.اوقات_الصلاة <المدينة>`\n\n*مثال:*\n`.اوقات_الصلاة مكة`\n`.صلاة مسقط`"
                    )
                );
            }

            const data = await fetchJsonWithRetry(
                `https://api.aladhan.com/v1/timingsByAddress?address=${encodeURIComponent(argText)}&method=4`,
                {},
                { timeoutMs: 15000, retries: 1 }
            );
            const timings = data?.data?.timings;
            const hijri = data?.data?.date?.hijri;
            if (!timings) {
                throw new Error(`تعذر جلب مواقيت الصلاة لمدينة "${argText}".`);
            }

            return await m.reply(
                styledReply(
                    `مواقيت الصلاة - ${argText}`,
                    `📅 *التاريخ الهجري:* ${hijri ? `${hijri.day} ${hijri.month?.ar || ""} ${hijri.year}` : "—"}\n\n🌅 *الفجر:* ${timings.Fajr}\n☀️ *الشروق:* ${timings.Sunrise}\n🕛 *الظهر:* ${timings.Dhuhr}\n🌤️ *العصر:* ${timings.Asr}\n🌇 *المغرب:* ${timings.Maghrib}\n🌙 *العشاء:* ${timings.Isha}`
                )
            );
        }

        // 6) نص لصوت
        if (["نص_لصوت", "حول_لصوت", "text2voice"].includes(normCmd)) {
            const ttsText = argText || (m.quoted?.text || "").trim();
            if (!ttsText) {
                return await m.reply(
                    styledReply(
                        "تحويل النص إلى صوت",
                        "🎙️ *طريقة الاستخدام:*\n`.نص_لصوت <النص>`\nأو بالرد على رسالة نصية بالأمر `.نص_لصوت`"
                    )
                );
            }

            const oggBuffer = await generateVoiceNoteTTS(ttsText, "ar", "ذكر");
            return await conn.sendMessage(
                m.chat,
                {
                    audio: oggBuffer,
                    mimetype: "audio/ogg; codecs=opus",
                    ptt: true,
                    ...msgUrl()
                },
                { quoted: m }
            );
        }
    } catch (err) {
        console.error("[MUSASHI][plugins/tools/daily_utilities.js] exception", err?.stack || err);
        return await m.reply(`╭─┈─┈─⟞ ❌ خطأ ⟝─┈─┈─╮
┃ تعذّر تنفيذ الأمر. حاول مرة أخرى.
╰─┈─┈─⟞ ⚔️ ⟝─┈─┈─╯`);
    }
};

handler.help = ["ذكرني", "حاسبة", "تحويل_عملات", "طقس", "نص_لصوت"];
handler.tags = ["tools"];
handler.category = "tools";
handler.usage = ["ذكرني <المدة> <النص>", "حاسبة <معادلة>", "تحويل_عملات <مبلغ> <من> <إلى>", "طقس <المدينة>", "نص_لصوت <النص>"];
handler.desc = "أدوات يومية ذكية: تذكير محفوظ، حاسبة علمية، تحويل عملات، حالة الطقس، مواقيت الصلاة، وتحويل النص لصوت";
handler.command = ["ذكرني", "تذكير", "حاسبة", "احسب", "تحويل_عملات", "تحويل_عملة", "عملة", "عملات", "صرف", "طقس", "الجو", "حالة_الطقس", "نص_لصوت", "حول_لصوت"];

export default handler;
