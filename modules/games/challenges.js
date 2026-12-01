import { IDENTITY } from "../../core/theme.js";
import { grantReward, formatRewardBadges } from "../../core/samurai.js";
import { recordGameResult } from "../../core/gamestats.js";
import { recordQuestProgress } from "../../core/quests.js";

export const RIDDLES = [
    { q: "شيء يمشي بلا رجلين ويبكي بلا عينين، فما هو؟", a: "السحاب" },
    { q: "ما هو الشيء الذي كلما أخذت منه كبر؟", a: "الحفرة" },
    { q: "له أسنان كثيرة ولكنه لا يعض، ما هو؟", a: "المشط" },
    { q: "ما هو الشيء الذي يكتب ولا يقرأ؟", a: "القلم" },
    { q: "شيء موجود في السماء إذا أضفت إليه حرفاً أصبح في الأرض؟", a: "نجم" },
    { q: "أخت خالك وليست خالتك، فمن تكون؟", a: "أمك" },
    { q: "يتحدث جميع اللغات وليس له لسان، فما هو؟", a: "الصدى" },
    { q: "ما هو الشيء الذي يخترق الزجاج ولا يكسره؟", a: "الضوء" }
];

export const CHARACTERS_HINTS = [
    { hints: ["سياف أسطوري", "يستخدم ثلاث سيوف", "يضيع في الطرق دائماً"], a: "زورو" },
    { hints: ["بطل قبعة القش", "أكل فاكهة المطاط", "يحلم أن يصبح ملك القراصنة"], a: "لوفي" },
    { hints: ["نينجا من عشيرة الأوتشيها", "يمتلك المانجيكيو شارينغان", "ضحى بنفسه لحماية أخيه وقرية كونوها"], a: "ايتاتشي" },
    { hints: ["أقوى جندي في البشرية", "مهووس بالنظافة", "قائد في فيلق الاستطلاع"], a: "ليفاي" },
    { hints: ["يمتلك الأعين الستة واللانهاية", "معلم إيتادوري وميغومي", "أقوى شامان في العصر الحديث"], a: "غوجو" },
    { hints: ["قاتل شياطين يحمل أخته في صندوق", "يستخدم تنفس الماء والشمس", "حاسة شمه قوية جداً"], a: "تانجيرو" }
];

export const WORD_PUZZLES = [
    { word: "ساموراي", scrambled: "ي ا ر و م ا س" },
    { word: "موساشي", scrambled: "ي ش ا س و م" },
    { word: "كاتانا", scrambled: "ا ن ا ت ا ك" },
    { word: "طوكيو", scrambled: "و ي ك و ط" },
    { word: "برمجة", scrambled: "ة ج م ر ب" },
    { word: "تكنولوجيا", scrambled: "ا ي ج و ل و ن ك ت" }
];

const MEMORY_EMOJIS = ["⚔️", "🔱", "⛩️", "🐉", "🌸", "🔥", "⚡", "👑", "🎭"];

const handler = async (m, { conn, command }) => {
    global.challengeGames ??= {};

    if (global.challengeGames[m.chat]?.timer) {
        clearTimeout(global.challengeGames[m.chat].timer);
        delete global.challengeGames[m.chat];
    }

    // 1. ".لغز" — Riddles
    if (["لغز", "الغاز", "حزورة", "riddle"].includes(command)) {
        const item = RIDDLES[Math.floor(Math.random() * RIDDLES.length)];
        const msg = [
            `╭─┈─┈─⟞ 🧩 لعبة الألغاز ⟝─┈─┈─╮`,
            `┃ ❓ *اللغز:* ${item.q}`,
            `╰─┈─┈─⟞ 🟣 ⟝─┈─┈─╯`,
            `> ⏱️ لديك 30 ثانية للإجابة! الجائزة: +150 XP و +3 كوكيز`
        ].join("\n");

        await m.reply(msg);
        global.challengeGames[m.chat] = {
            type: "exact",
            answer: item.a,
            timer: setTimeout(() => {
                if (global.challengeGames[m.chat]) {
                    delete global.challengeGames[m.chat];
                    m.reply(`⏰ انتهى الوقت! الإجابة الصحيحة هي: *${item.a}*`);
                }
            }, 30000)
        };
        return;
    }

    // 2. ".رتب" / ".حروف" — Word Unscrambling & Letters
    if (["رتب", "حروف", "فك_الكلمات"].includes(command)) {
        const item = WORD_PUZZLES[Math.floor(Math.random() * WORD_PUZZLES.length)];
        const msg = [
            `╭─┈─┈─⟞ 🔤 لعبة الحروف وترتيب الكلمات ⟝─┈─┈─╮`,
            `┃ 🔀 *رتب الحروف التالية لتكوين كلمة صحيحة:*`,
            `┃ ⇦ *[ ${item.scrambled} ]*`,
            `╰─┈─┈─⟞ 🟣 ⟝─┈─┈─╯`,
            `> ⏱️ لديك 30 ثانية! الجائزة: +150 XP و +3 كوكيز`
        ].join("\n");

        await m.reply(msg);
        global.challengeGames[m.chat] = {
            type: "exact",
            answer: item.word,
            timer: setTimeout(() => {
                if (global.challengeGames[m.chat]) {
                    delete global.challengeGames[m.chat];
                    m.reply(`⏰ انتهى الوقت! الكلمة الصحيحة هي: *${item.word}*`);
                }
            }, 30000)
        };
        return;
    }

    // 3. ".شخصية" / ".خمن_الشخصية" — Guess Character from Hints
    if (["شخصية", "خمن_الشخصية", "من_انا"].includes(command)) {
        const item = CHARACTERS_HINTS[Math.floor(Math.random() * CHARACTERS_HINTS.length)];
        const msg = [
            `╭─┈─┈─⟞ 🎭 لعبة تخمين الشخصية ⟝─┈─┈─╮`,
            `┃ 💡 *التلميحات:*`,
            ...item.hints.map((h, i) => `┃ ${i + 1}. ${h}`),
            `╰─┈─┈─⟞ 🟣 ⟝─┈─┈─╯`,
            `> ⏱️ من هي الشخصية؟ لديك 30 ثانية!`
        ].join("\n");

        await m.reply(msg);
        global.challengeGames[m.chat] = {
            type: "exact",
            answer: item.a,
            timer: setTimeout(() => {
                if (global.challengeGames[m.chat]) {
                    delete global.challengeGames[m.chat];
                    m.reply(`⏰ انتهى الوقت! الشخصية هي: *${item.a}*`);
                }
            }, 30000)
        };
        return;
    }

    // 4. ".ذاكرة" — Memory Sequence Game
    if (["ذاكرة", "لعبة_الذاكرة", "memory"].includes(command)) {
        const seq = Array.from({ length: 4 }, () => MEMORY_EMOJIS[Math.floor(Math.random() * MEMORY_EMOJIS.length)]);
        const seqText = seq.join(" ");
        const sent = await conn.sendMessage(m.chat, {
            text: `🧠 *لعبة الذاكرة السريعة!*\n\nاحفظ هذا الترتيب جيداً خلال 4 ثوانٍ:\n\n*[ ${seqText} ]*`
        }, { quoted: m });

        setTimeout(async () => {
            try {
                await conn.sendMessage(m.chat, {
                    text: `🧠 *اختبار الذاكرة!*\n\nاكتب الرموز الأربعة بنفس الترتيب مفصولة بمسافة الآن!`,
                    edit: sent.key
                });
            } catch {
                await m.reply(`🧠 *اختبار الذاكرة!*\nاكتب الرموز الأربعة بنفس الترتيب الآن!`);
            }
        }, 4000);

        global.challengeGames[m.chat] = {
            type: "memory",
            answer: seq.join(""),
            rawAnswer: seqText,
            timer: setTimeout(() => {
                if (global.challengeGames[m.chat]) {
                    delete global.challengeGames[m.chat];
                    m.reply(`⏰ انتهى الوقت! الترتيب كان: *${seqText}*`);
                }
            }, 30000)
        };
        return;
    }

    // 5. ".ارقام" / ".خمن_الرقم" — Number Guessing Game (1 to 100 with Higher/Lower hints)
    if (["ارقام", "خمن_الرقم", "تخمين"].includes(command)) {
        const secret = Math.floor(Math.random() * 100) + 1;
        await m.reply([
            `╭─┈─┈─⟞ 🔢 لعبة تخمين الرقم ⟝─┈─┈─╮`,
            `┃ 🎯 اخترت رقماً سرياً بين *1 و 100*`,
            `┃ 💡 أرسل تخمينك وسأخبرك إن كان الرقم السري أكبر أم أصغر!`,
            `╰─┈─┈─⟞ 🟣 ⟝─┈─┈─╯`,
            `> ⏱️ لديك 45 ثانية (أو 7 محاولات)!`
        ].join("\n"));

        global.challengeGames[m.chat] = {
            type: "number",
            answer: secret,
            attempts: 0,
            maxAttempts: 7,
            timer: setTimeout(() => {
                if (global.challengeGames[m.chat]) {
                    delete global.challengeGames[m.chat];
                    m.reply(`⏰ انتهى الوقت! الرقم السري كان: *${secret}*`);
                }
            }, 45000)
        };
    }
};

handler.before = async (m, { conn }) => {
    const game = global.challengeGames?.[m.chat];
    if (!game || !m.text) return false;

    const input = m.text.trim();

    if (game.type === "number") {
        if (!/^\d+$/.test(input)) return false;
        const guess = parseInt(input, 10);
        if (guess < 1 || guess > 100) return false;

        game.attempts++;
        if (guess === game.answer) {
            clearTimeout(game.timer);
            delete global.challengeGames[m.chat];
            const grant = grantReward(m.sender, { xp: 250, cookies: 5, isGameWin: true, source: "game:number" });
            recordQuestProgress(m.sender, "game", 1);
            recordGameResult(m.chat, m.sender, "number");
            await conn.sendMessage(m.chat, {
                text: `🎉 *إجابة عبقرية يا @${m.sender.split("@")[0]}!*\nالرقم الصحيح هو *${game.answer}* (من المحاولة ${game.attempts})\n🏆 +${grant.xpAdded} XP | 🍪 +${grant.cookiesAdded} كوكيز${formatRewardBadges(grant)}`,
                mentions: [m.sender]
            }, { quoted: m });
            return true;
        }

        if (game.attempts >= game.maxAttempts) {
            const ans = game.answer;
            clearTimeout(game.timer);
            delete global.challengeGames[m.chat];
            await m.reply(`💥 انتهت المحاولات الـ ${game.maxAttempts}! الرقم السري كان: *${ans}*`);
            return true;
        }

        const hint = guess < game.answer ? "⬆️ الرقم السري *أكبر* من " + guess : "⬇️ الرقم السري *أصغر* من " + guess;
        await m.reply(`${hint} (المحاولة ${game.attempts}/${game.maxAttempts})`);
        return true;
    }

    if (game.type === "memory") {
        const normalized = input.replace(/\s+/g, "");
        if (normalized === game.answer) {
            clearTimeout(game.timer);
            delete global.challengeGames[m.chat];
            const grant = grantReward(m.sender, { xp: 200, cookies: 4, isGameWin: true, source: "game:memory" });
            recordQuestProgress(m.sender, "game", 1);
            recordGameResult(m.chat, m.sender, "memory");
            await conn.sendMessage(m.chat, {
                text: `🧠 *ذاكرة حديدية يا @${m.sender.split("@")[0]}!*\nالترتيب الصحيح: ${game.rawAnswer}\n🏆 +${grant.xpAdded} XP | 🍪 +${grant.cookiesAdded} كوكيز${formatRewardBadges(grant)}`,
                mentions: [m.sender]
            }, { quoted: m });
            return true;
        }
        return false;
    }

    // Exact match (riddles, character, word unscramble)
    const cleanInput = input.replace(/^ال/, "").trim();
    const cleanAns = game.answer.replace(/^ال/, "").trim();
    if (input === game.answer || cleanInput === cleanAns) {
        clearTimeout(game.timer);
        delete global.challengeGames[m.chat];
        const grant = grantReward(m.sender, { xp: 150, cookies: 3, isGameWin: true, source: "game:challenge" });
        recordQuestProgress(m.sender, "game", 1);
        recordGameResult(m.chat, m.sender, "challenge");
        await conn.sendMessage(m.chat, {
            text: `🎉 *إجابة صحيحة يا @${m.sender.split("@")[0]}!*\n✅ الجواب: *${game.answer}*\n🏆 +${grant.xpAdded} XP | 🍪 +${grant.cookiesAdded} كوكيز${formatRewardBadges(grant)}`,
            mentions: [m.sender]
        }, { quoted: m });
        return true;
    }

    return false;
};

handler.usage = ["لغز", "رتب", "حروف", "شخصية", "لعبة_الذاكرة", "ارقام", "تخمين"];
handler.category = "games";
handler.command = ["لغز", "الغاز", "حزورة", "رتب", "حروف", "فك_الكلمات", "شخصية", "خمن_الشخصية", "من_انا", "لعبة_الذاكرة", "ارقام", "خمن_الرقم", "تخمين"];

export default handler;
