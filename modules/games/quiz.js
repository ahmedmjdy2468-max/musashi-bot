import { IDENTITY } from "../../core/theme.js";
import { renderLeaderboardCard } from "../../core/design/cards.js";
import { grantReward, formatRewardBadges } from "../../core/samurai.js";
import { recordGameResult, consumeGamePlay } from "../../core/gamestats.js";
import { recordQuestProgress } from "../../core/quests.js";

/**
 * 🔱 MUSASHI BOT — لعبة الأسئلة العربية (محلية بالكامل، بلا API)
 * ------------------------------------------------------------
 * .سؤال            → سؤال عشوائي بأربعة خيارات
 * .جواب <رقم>      → الإجابة (الأسرع يفوز)
 * .نقاطي           → نقاطك
 * .متصدرين         → أفضل 10 لاعبين
 *
 * النقاط تُحفظ في قاعدة بيانات موساشي (UltraDB) لكل مستخدم.
 */

const QUESTIONS = [
  { q: "ما عاصمة اليابان؟", a: ["طوكيو", "أوساكا", "كيوتو", "ناغويا"], c: 0 },
  { q: "من مؤلف رواية «موساشي» الشهيرة عن مياموتو موساشي؟", a: ["إيجي يوشيكاوا", "هاروكي موراكامي", "يوكيو ميشيما", "ناتسومي سوسيكي"], c: 0 },
  { q: "ما اسم السيف الياباني التقليدي الذي يستخدمه الساموراي؟", a: ["كاتانا", "سيوف", "كوكري", "شامشير"], c: 0 },
  { q: "كم عدد ألوان قوس قزح؟", a: ["7", "5", "6", "9"], c: 0 },
  { q: "ما أكبر محيط في العالم؟", a: ["الهادي", "الأطلسي", "الهندي", "المتجمد الشمالي"], c: 0 },
  { q: "ما هي أطول سورة في القرآن الكريم؟", a: ["البقرة", "آل عمران", "النساء", "المائدة"], c: 0 },
  { q: "من هو مكتشف قانون الجذب العام؟", a: ["إسحاق نيوتن", "أينشتاين", "غاليليو", "كبلر"], c: 0 },
  { q: "ما العنصر الكيميائي الذي رمزه Fe؟", a: ["الحديد", "الفضة", "الذهب", "النحاس"], c: 0 },
  { q: "في أي قارة تقع مصر؟", a: ["أفريقيا", "آسيا", "أوروبا", "أستراليا"], c: 0 },
  { q: "ما عدد لاعبي فريق كرة القدم داخل الملعب؟", a: ["11", "10", "12", "9"], c: 0 },
  { q: "ما اسم أعلى قمة في العالم؟", a: ["إيفرست", "كيه تو", "كليمنجارو", "مونت بلانك"], c: 0 },
  { q: "ما هي أصغر دولة في العالم؟", a: ["الفاتيكان", "موناكو", "مالطا", "سنغافورة"], c: 0 },
  { q: "من رسم لوحة الموناليزا؟", a: ["ليوناردو دافنشي", "بابلو بيكاسو", "فان جوخ", "مايكل أنجلو"], c: 0 },
  { q: "ما الكوكب المعروف بالكوكب الأحمر؟", a: ["المريخ", "الزهرة", "المشتري", "عطارد"], c: 0 },
  { q: "كم عدد الحروف في اللغة العربية؟", a: ["28", "26", "29", "27"], c: 0 },
  { q: "ما هي عملة اليابان؟", a: ["الين", "الوون", "اليوان", "الدولار"], c: 0 },
  { q: "من كتب «مقدمة ابن خلدون»؟", a: ["ابن خلدون", "ابن سينا", "ابن رشد", "الفارابي"], c: 0 },
  { q: "ما أكبر عضو في جسم الإنسان؟", a: ["الجلد", "الكبد", "الرئتان", "القلب"], c: 0 },
  { q: "ما هي لغة البرمجة التي يعمل بها هذا البوت؟", a: ["JavaScript", "Python", "Java", "C++"], c: 0 },
  { q: "كم عدد أيام السنة الهجرية تقريباً؟", a: ["354", "365", "360", "370"], c: 0 },
  { q: "ما هي عاصمة المملكة العربية السعودية؟", a: ["الرياض", "جدة", "مكة", "الدمام"], c: 0 },
  { q: "ما اسم الظاهرة التي تحدث عند كسوف الشمس؟", a: ["كسوف", "خسوف", "زوال", "شروق"], c: 0 },
  { q: "من هو أول رئيس للولايات المتحدة؟", a: ["جورج واشنطن", "لينكولن", "جيفرسون", "آدامز"], c: 0 },
  { q: "ما الوحدة المستخدمة لقياس شدة التيار الكهربائي؟", a: ["أمبير", "فولت", "واط", "أوم"], c: 0 },
  { q: "كم عدد قلوب الأخطبوط؟", a: ["3", "1", "2", "4"], c: 0 },
];

const LETTERS = ["أ", "ب", "ج", "د"];

/** جلسات نشطة لكل مجموعة/محادثة */
const sessions = new Map();
const ROUND_MS = 45_000;

function shuffleQuestion(question) {
  const order = question.a.map((_, i) => i).sort(() => Math.random() - 0.5);
  const options = order.map((i) => question.a[i]);
  const correct = order.indexOf(question.c);
  return { q: question.q, options, correct };
}

function getUser(m) {
  try {
    global.db.users[m.sender] ||= {};
    return global.db.users[m.sender];
  } catch {
    return null;
  }
}

function leaderboard() {
  try {
    const users = global.db.users || {};
    return Object.entries(users)
      .map(([jid, data]) => ({ jid, points: Number(data?.quizPoints || 0) || 0 }))
      .filter((u) => u.points > 0)
      .sort((a, b) => b.points - a.points)
      .slice(0, 10);
  } catch {
    return [];
  }
}

const handler = async (m, { conn, command, text }) => {
  const cmd = String(command || "").toLowerCase();
  const chat = m.chat;

  /* ───────── نقاطي ───────── */
  if (cmd === "نقاطي" || cmd === "myscore") {
    const user = getUser(m);
    return m.reply(`🏅 *نقاطك:* ${user?.quizPoints || 0}\n> *${IDENTITY.signature}*`);
  }

  /* ───────── المتصدرون ───────── */
  if (cmd === "متصدرين" || cmd === "leaderboard") {
    const top = leaderboard();
    if (!top.length) return m.reply("📊 لا يوجد لاعبون بعد — ابدأ بـ *.سؤال*.");

    const lines = top
      .map((u, i) => `${i + 1}. @${u.jid.split("@")[0]} — ${u.points} نقطة`)
      .join("\n");

    const caption = `🏆 *أفضل اللاعبين*\n\n${lines}\n\n> *${IDENTITY.signature}*`;
    const boardPng = await renderLeaderboardCard({
      title: "لوحة شرف المسابقات",
      subtitle: "أعلى اللاعبين نقاطاً وإجابات صحيحة",
      entries: top.map((u, i) => ({
        rank: i + 1,
        name: u.name || u.jid.split("@")[0],
        score: `${u.points} نقطة`,
      })),
    }).catch(() => null);

    if (boardPng) {
      return conn.sendMessage(
        m.chat,
        { image: boardPng, caption, mentions: top.map((u) => u.jid) },
        { quoted: m }
      );
    }

    return conn.sendMessage(
      m.chat,
      { text: caption, mentions: top.map((u) => u.jid) },
      { quoted: m }
    );
  }

  /* ───────── إجابة ───────── */
  if (cmd === "جواب" || cmd === "answer") {
    const session = sessions.get(chat);
    if (!session) return m.reply("🤔 لا يوجد سؤال نشط. اكتب *.سؤال* للبدء.");

    const pick = Number(String(text || "").trim());
    if (!Number.isInteger(pick) || pick < 1 || pick > session.options.length) {
      return m.reply([
      `╭─┈─┈─⟞ ❌ خطأ ⟝─┈─┈─╮`,
      `┃ أرسل رقم الخيار من 1 إلى ${session.options.length}.\nمثال: *.جواب 2*`,
      `╰─┈─┈─⟞ ⚔️ ⟝─┈─┈─╯`,
    ].join("\n"));
    }

    if (session.answered) {
      return m.reply("⌛ تمت الإجابة على هذا السؤال بالفعل. اكتب *.سؤال* لسؤال جديد.");
    }

    if (pick - 1 === session.correct) {
      session.answered = true;
      clearTimeout(session.timer);

      const quota = consumeGamePlay(m.sender, "quiz");
      if (!quota.allowed) {
        return m.reply(
          `🎲 وصلت حدّ اليوم في سؤال وجواب (${quota.maxPerDay} مكافأة/يوم).\nعد غدًا لمواصلة كسب الكوكيز، ويمكنك اللعب في الألعاب الأخرى الآن.`
        );
      }

      const user = getUser(m);
      if (user) user.quizPoints = (Number(user.quizPoints) || 0) + 1;
      const bonus = grantReward(m.sender, { xp: 25, cookies: 30, isGameWin: true, source: "game:quiz" });
      recordQuestProgress(m.sender, "game", 1);
      recordGameResult(chat, m.sender, "quiz");

      sessions.delete(chat);

      return conn.sendMessage(
        m.chat,
        {
          text:
            `✅ *إجابة صحيحة!* @${m.sender.split("@")[0]}\n\n` +
            `🏅 *نقاطك:* ${user?.quizPoints || 1}\n` +
            `⚔️ *مكافأة الساموراي:* +${bonus.xpAdded} XP · +${bonus.cookiesAdded} كوكيز${formatRewardBadges(bonus)}\n` +
            `> *${IDENTITY.signature}*`,
          mentions: [m.sender],
        },
        { quoted: m }
      );
    }

    return m.reply([
      `╭─┈─┈─⟞ ❌ خطأ ⟝─┈─┈─╮`,
      `┃ إجابة خاطئة، جرّب مرة أخرى قبل انتهاء الوقت.`,
      `╰─┈─┈─⟞ ⚔️ ⟝─┈─┈─╯`,
    ].join("\n"));
  }

  /* ───────── سؤال جديد ───────── */
  const pickQuestion = QUESTIONS[Math.floor(Math.random() * QUESTIONS.length)];
  const question = shuffleQuestion(pickQuestion);

  const optionsText = question.options
    .map((opt, i) => `*${i + 1}.* ${opt}`)
    .join("\n");

  await conn.sendMessage(
    m.chat,
    {
      text:
        `🎯 *سؤال*\n\n` +
        `❓ ${question.q}\n\n` +
        `${optionsText}\n\n` +
        `⏱️ *لديك ${ROUND_MS / 1000} ثانية* — أجب بـ *.جواب <رقم>*\n` +
        `> *${IDENTITY.signature}*`,
    },
    { quoted: m }
  );

  const previous = sessions.get(chat);
  if (previous?.timer) clearTimeout(previous.timer);

  const timer = setTimeout(async () => {
    const session = sessions.get(chat);
    if (!session || session.answered) return;
    sessions.delete(chat);
    try {
      await conn.sendMessage(chat, {
        text:
          `⌛ *انتهى الوقت!*\n\n` +
          `❓ ${question.q}\n` +
          `✅ *الإجابة الصحيحة:* ${question.options[question.correct]}\n\n` +
          `> *${IDENTITY.signature}*`,
      });
    } catch {}
  }, ROUND_MS);
  timer.unref?.();

  sessions.set(chat, {
    question: question.q,
    options: question.options,
    correct: question.correct,
    answered: false,
    timer,
    createdAt: Date.now(),
  });
};

handler.usage = ["سؤال", "جواب", "نقاطي", "متصدرين"];
handler.category = "game";
handler.command = ["سؤال", "جواب", "نقاطي", "متصدرين"];

export default handler;
