import { grantReward, formatRewardBadges } from "../../core/samurai.js";
import { recordGameResult } from "../../core/gamestats.js";
import { recordQuestProgress } from "../../core/quests.js";

export const triviaQuestions = [
    { question: "ما أكبر كوكب في المجموعة الشمسية؟", choices: ["المريخ", "المشتري", "زحل", "الأرض"], answer: 1 },
    { question: "كم عدد أضلاع الشكل السداسي؟", choices: ["5", "6", "7", "8"], answer: 1 },
    { question: "ما عاصمة اليابان؟", choices: ["كيوتو", "أوساكا", "طوكيو", "ناغويا"], answer: 2 },
    { question: "أي حيوان يُعرف بسفينة الصحراء؟", choices: ["الحصان", "الجمل", "الفيل", "الغزال"], answer: 1 },
    { question: "ما الغاز الذي تمتصه النباتات من الهواء؟", choices: ["الأكسجين", "النيتروجين", "ثاني أكسيد الكربون", "الهيدروجين"], answer: 2 },
    { question: "كم دقيقة في ساعتين ونصف؟", choices: ["120", "135", "150", "180"], answer: 2 },
    { question: "ما المحيط الأكبر على الأرض؟", choices: ["الهندي", "الأطلسي", "المتجمد الشمالي", "الهادئ"], answer: 3 },
    { question: "ما العنصر الكيميائي الذي رمزه O؟", choices: ["الذهب", "الأكسجين", "الفضة", "الحديد"], answer: 1 },
    { question: "أي دولة تشتهر ببرج إيفل؟", choices: ["إيطاليا", "فرنسا", "إسبانيا", "بلجيكا"], answer: 1 },
    { question: "كم ضلعًا للمثلث؟", choices: ["2", "3", "4", "5"], answer: 1 },
    { question: "ما أسرع حيوان بري؟", choices: ["الأسد", "الفهد", "الحصان", "النمر"], answer: 1 },
    { question: "ما العملة الرسمية لليابان؟", choices: ["الوون", "اليوان", "الين", "الروبية"], answer: 2 },
    { question: "أي كوكب يُعرف بالكوكب الأحمر؟", choices: ["الزهرة", "المريخ", "عطارد", "نبتون"], answer: 1 },
    { question: "ما العضو الذي يضخ الدم في جسم الإنسان؟", choices: ["الرئة", "الكبد", "القلب", "الكلية"], answer: 2 },
    { question: "ما أكبر قارة في العالم؟", choices: ["أفريقيا", "أوروبا", "آسيا", "أمريكا الجنوبية"], answer: 2 },
    { question: "أي لغة تُكتب من اليمين إلى اليسار؟", choices: ["العربية", "الإسبانية", "الألمانية", "اليابانية"], answer: 0 },
    { question: "كم يومًا في السنة الكبيسة؟", choices: ["364", "365", "366", "367"], answer: 2 },
    { question: "ما المعدن السائل في درجة حرارة الغرفة؟", choices: ["النحاس", "الزئبق", "الألومنيوم", "الفضة"], answer: 1 },
    { question: "في أي قارة تقع البرازيل؟", choices: ["أفريقيا", "آسيا", "أمريكا الجنوبية", "أوروبا"], answer: 2 },
    { question: "ما اسم المجرة التي تضم المجموعة الشمسية؟", choices: ["المرأة المسلسلة", "درب التبانة", "مجرة المثلث", "السديم الحلقي"], answer: 1 },
];

const QUESTION_TIMEOUT_MS = 45_000;
const REWARD = { xp: 150, cookies: 4 };

function formatQuestion(question) {
    return `🧠 *تحدي المعلومات*\n\n${question.question}\n\n${question.choices.map((choice, index) => `${index + 1}. ${choice}`).join("\n")}\n\nرد على هذه الرسالة برقم الإجابة خلال 45 ثانية. الفائز يحصل على +${REWARD.xp} XP و +${REWARD.cookies} كوكيز.`;
}

const handler = async (m, { conn }) => {
    if (!global.triviaGames) global.triviaGames = {};
    if (global.triviaGames[m.chat]) {
        return m.reply("في تحدٍ نشط بالفعل! رد على رسالة السؤال برقم من 1 إلى 4.");
    }

    const question = triviaQuestions[Math.floor(Math.random() * triviaQuestions.length)];
    const sent = await conn.sendMessage(m.chat, { text: formatQuestion(question) }, { quoted: m });
    const game = { messageId: sent.key.id, question, timer: null };
    game.timer = setTimeout(async () => {
        if (global.triviaGames?.[m.chat]?.messageId !== game.messageId) return;
        delete global.triviaGames[m.chat];
        await conn.sendMessage(m.chat, {
            text: `⏰ انتهى الوقت! الإجابة الصحيحة كانت: *${question.choices[question.answer]}*`,
        });
    }, QUESTION_TIMEOUT_MS);

    global.triviaGames[m.chat] = game;
};

handler.before = async (m, { conn }) => {
    const game = global.triviaGames?.[m.chat];
    if (!game || m.quoted?.id !== game.messageId || !m.text?.trim()) return false;

    const choice = m.text.trim();
    if (!/^[1-4]$/.test(choice)) {
        await m.reply("اكتب رقمًا من 1 إلى 4 ردًا على رسالة السؤال.");
        return true;
    }

    if (Number(choice) - 1 !== game.question.answer) {
        await m.reply("إجابة غير صحيحة، حاول مرة أخرى!");
        return true;
    }

    clearTimeout(game.timer);
    delete global.triviaGames[m.chat];
    const grant = grantReward(m.sender, {
        xp: REWARD.xp,
        cookies: REWARD.cookies,
        isGameWin: true,
        source: "game:trivia",
    });
    recordQuestProgress(m.sender, "game", 1);
    recordGameResult(m.chat, m.sender, "trivia");

    await conn.sendMessage(m.chat, {
        text: `🎉 إجابة صحيحة يا @${m.sender.split("@")[0]}!\n⭐ +${grant.xpAdded} XP  |  🍪 +${grant.cookiesAdded} كوكيز${formatRewardBadges(grant)}`,
        mentions: [m.sender],
    }, { quoted: m });

    return true;
};

handler.usage = ["مسابقة_ثقافية"];
handler.category = "games";
handler.command = ["مسابقة_ثقافية"];

export default handler;
