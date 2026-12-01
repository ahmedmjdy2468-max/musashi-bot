/**
 * 🔱 MUSASHI BOT · modules/games/toki_quiz.js
 * أسئلة جماعية بنمط Toki — تاريخ، فيزياء، عواصم، كونان، كيرو، لاعب، حيوان، سوبر.
 * .تاريخ → يبدأ سؤال، الجميع يجاوب بكتابة الحرف مباشرة (أ/ب/ج/د)، والأسرع يفوز بالنقاط.
 */
import { IDENTITY } from "../../core/theme.js";
import {
  startSession,
  getSession,
  disposeSession,
  addScore,
  grantGameReward,
  formatRewardBadgesSafe,
  renderStandings,
  sessionMentions,
  normalizeText,
} from "./../../lib/tokiEngine.js";

const QUESTION_POINTS = 10;
const ANSWER_XP = 25;
const CHAMPION_XP = 120;
const LETTERS = ["أ", "ب", "ج", "د"];

const T = (q, ...a) => ({ q, a, c: 0 });

const TOPICS = {
  "تاريخ": {
    emoji: "🏛️",
    title: "التاريخ",
    bank: [
      T("في أي عام كانت غزوة بدر الكبرى؟", "2 هجرية", "3 هجرية", "5 هجرية", "8 هجرية"),
      T("من هو أول الخلفاء الراشدين؟", "أبو بكر الصديق", "عمر بن الخطاب", "عثمان بن عفان", "علي بن أبي طالب"),
      T("ما الحضارة التي بنت الأهرامات؟", "الحضارة المصرية القديمة", "الحضارة الرومانية", "الحضارة اليونانية", "الحضارة الفارسية"),
      T("من قاد معركة حطين ضد الصليبيين؟", "صلاح الدين الأيوبي", "الظاهر بيبرس", "سيف الدولة الحمداني", "المعز لدين الله"),
      T("من هو أول نبيّ وأول رسول؟", "نوح عليه السلام", "إبراهيم عليه السلام", "آدم عليه السلام", "موسى عليه السلام"),
      T("في أي عام وصل كولومبس إلى أمريكا؟", "1492", "1498", "1520", "1453"),
      T("ما أقدم عاصمة مأهولة حتى اليوم؟", "دمشق", "أثينا", "روما", "القاهرة"),
      T("من مؤسس المملكة العربية السعودية؟", "الملك عبدالعزيز آل سعود", "الملك فهد", "الملك فيصل", "الملك سعود"),
      T("في أي عام وقعت معركة القادسية؟", "14 هجرية", "2 هجرية", "40 هجرية", "95 هجرية"),
      T("من قاد أهل الحبشة في الهجرة الثانية؟", "جعفر بن أبي طالب", "عثمان بن عفان", "مصعب بن عمير", "زيد بن حارثة"),
    ],
  },
  "فيزياء": {
    emoji: "⚛️",
    title: "الفيزياء",
    bank: [
      T("ما سرعة الضوء في الفراغ تقريباً؟", "300,000 كم/ث", "150,000 كم/ث", "500,000 كم/ث", "30,000 كم/ث"),
      T("ما وحدة قياس القوة؟", "نيوتن", "جول", "واط", "باسكال"),
      T("من صاغ النظرية النسبية؟", "ألبرت أينشتاين", "إسحاق نيوتن", "غاليليو", "نيلز بور"),
      T("ما وحدة قياس الطاقة؟", "جول", "أمبير", "نيوتن", "هرتز"),
      T("ماذا يقيس البارومتر؟", "الضغط الجوي", "درجة الحرارة", "الرطوبة", "سرعة الرياح"),
      T("ما قيمة تسارع الجاذبية الأرضية تقريباً؟", "9.8 م/ث²", "5.5 م/ث²", "12 م/ث²", "1.6 م/ث²"),
      T("ماذا يقيس الأميتر؟", "شدة التيار الكهربائي", "الجهد الكهربائي", "المقاومة", "القدرة"),
      T("متى يكون الشغل المبذول على جسم صفراً؟", "حين تكون القوة صفراً", "حين يتحرك الجسم", "حين توجد قوة", "حين يتسارع الجسم"),
      T("ما وحدة قياس التردد؟", "هرتز", "واط", "كلفن", "تسلا"),
      T("ما الجهاز المستخدم لقياس درجة الحرارة؟", "ميزان الحرارة", "البارومتر", "الأميتر", "المعلق الهيدرومتر"),
    ],
  },
  "عواصم": {
    emoji: "🌏",
    title: "العواصم",
    bank: [
      T("ما عاصمة اليابان؟", "طوكيو", "أوساكا", "كيوتو", "ناغويا"),
      T("ما عاصمة البرازيل؟", "برازيليا", "ريو دي جانيرو", "ساو باولو", "سلفادور"),
      T("ما عاصمة كندا؟", "أوتاوا", "تورنتو", "مونتريال", "فانكوفر"),
      T("ما عاصمة أستراليا؟", "كانبرا", "سيدني", "ملبورن", "برث"),
      T("ما عاصمة تركيا؟", "أنقرة", "إستنبول", "إزمير", "بورصة"),
      T("ما عاصمة المغرب؟", "الرباط", "الدار البيضاء", "مراكش", "فاس"),
      T("ما عاصمة إندونيسيا؟", "جاكرتا", "سورابايا", "باندونغ", "بالِمبانغ"),
      T("ما عاصمة سويسرا؟", "برن", "زيورخ", "جنيف", "بازل"),
      T("ما العاصمة الإدارية لجنوب أفريقيا؟", "بريتوريا", "جوهانسبرغ", "كيب تاون", "دربان"),
      T("ما عاصمة روسيا؟", "موسكو", "سانت بطرسبرغ", "قازان", "سوتشي"),
    ],
  },
  "كونان": {
    emoji: "🔍",
    title: "كونان",
    bank: [
      T("ما الاسم الحقيقي لكونان؟", "شينيتشي كودو", "رين كودو", "كاييتو كيد", "كوغورو موري"),
      T("من هي حبيبة شينيتشي؟", "ران موري", "سونوكو", "هايبرا", "أيومي"),
      T("من العالم الذي اخترع سمّ التقليص؟", "البروفيسر أغاسا", "كوغورو موري", "يوساكو كودو", "دكتور كازا"),
      T("من هو أعظم محقق شرقي ظهر في المسلسل؟", "هيجي هاتوري", "كوغورو موري", "يوساكو كودو", "كونان"),
      T("من هي الفتاة التي تصغّرت من المنظمة السوداء؟", "هايبرا", "ران", "سونوكو", "أيومي"),
      T("من هو المحقق الشرطي المشهور في قسم توكيو؟", "المفتش ميغوري", "المفتش يامامورا", "المفتش شيراتوري", "المفتش توموي"),
      T("من هو والد هيجي هاتوري؟", "هاتوري هيجي إتشيمون (شرطي)", "كوغورو موري", "أغاسا", "يوساكو كودو"),
      T("ما هي هواية ران موري المفضلة؟", "الكاراتيه", "كرة السلة", "السباحة", "الطهي"),
    ],
  },
  "كيرو": {
    emoji: "🌀",
    title: "الأنمي (كيرو)",
    bank: [
      T("من بطل أنمي ناروتو؟", "ناروتو أوزوماكي", "ساسكي أوتشيها", "كاكاشي", "إيتاتشي"),
      T("من بطل أنمي ون بيس؟", "مونكي دي لوفي", "زورو", "نامي", "أيس"),
      T("ما أسلوب القتال الشهير لزورو؟", "أسلوب الثلاثة سيوف", "أسلوب الظلال", "أسلوب الرياح", "أسلوب النار"),
      T("من بطل دراغون بول؟", "غوكو", "فيجيتا", "غوهان", "بيكولو"),
      T("من بطل بليتش؟", "إيتشيغو كوروساكي", "ريوكيا", "أوكيه", "أيزن"),
      T("من بطل هجوم العمالقة؟", "إرين ييغر", "ميكاسا", "أرمين", "ليفاي"),
      T("من هو رفيق آش في بوكيمون؟", "بيكاتشو", "تشاريزارد", "سايرندر", "تشيكوريتا"),
      T("من بطل سورد آرت أونلاين؟", "كيريتو", "أسونا", "كلاين", "يوجي"),
    ],
  },
  "لاعب": {
    emoji: "⚽",
    title: "اللاعبون",
    bank: [
      T("من فاز بكأس العالم 2022؟", "الأرجنتين", "فرنسا", "البرازيل", "كرواتيا"),
      T("من هدّاف كأس العالم 2022؟", "كيليان مبابي", "ليونيل ميسي", "جيريمي فريمبونغ", "أوليفييه جيرو"),
      T("من هو البرتغالي صاحب الرقم 7 سابقاً في ريال مدريد؟", "كريستيانو رونالدو", "فافا", "لويس فيغو", "ناني"),
      T("من لاعب كرة القدم الملقب بـ«الظاهرة»؟", "رونالدو البرازيلي", "رونالدينيو", "روبرتو كارلوس", "كافو"),
      T("أي نادٍ انتقل إليه ميسي بعد باريس؟", "إنتر ميامي", "الهلال", "مانشستر سيتي", "ميلان"),
      T("من فاز بالكرة الذهبية 2023؟", "ليونيل ميسي", "إيرلينغ هالاند", "كيفين دي بروين", "فينيسيوس"),
      T("من هو حارس المنتخب المصري الشهير؟", "محمد الشناوي", "أسامة حسني", "عمرو السولية", "محمد صلاح"),
      T("من صاحب هدف القرن في كأس العالم 1986؟", "مارادونا", "بيليه", "زيدان", "روماريو"),
    ],
  },
  "حيوان": {
    emoji: "🦁",
    title: "الحيوانات",
    bank: [
      T("ما أسرع حيوان بري؟", "الفهد", "الأسد", "الحصان", "الغزال"),
      T("ما أكبر حيوان ثديي في العالم؟", "الحوت الأزرق", "الفيل الأفريقي", "الحوت القاتل", "القرش الأبيض"),
      T("أي حيوان ينام واقفاً غالباً؟", "الزرافة", "القط", "الكلب", "الفيل"),
      T("ما الطائر الذي لا يطير ويعيش في القطب؟", "البطريق", "الدجاج", "البومة", "الغراب"),
      T("كم عدد أرجل العنكبوت؟", "8", "6", "10", "4"),
      T("ما أكبر أنواع القطط في العالم؟", "النمر (التايغر)", "الأسد", "الفهد", "الجاكوار"),
      T("ما الحيوان الرمز لأستراليا؟", "الكنغر", "الكوالا", "الكوبرا", "الحصان"),
      T("أي حيوان يُعرف بأنه أذكى الثدييات البحرية؟", "الدلفين", "الفقمة", "الحوت", "القرش"),
    ],
  },
  "سوبر": {
    emoji: "🧠",
    title: "ثقافة عامة (سوبر)",
    bank: [
      T("كم عدد ألوان قوس قزح؟", "7", "5", "6", "9"),
      T("ما أصغر دولة في العالم؟", "الفاتيكان", "موناكو", "مالطا", "سنغافورة"),
      T("ما أعلى قمة في العالم؟", "إيفرست", "كيه تو", "كليمنجارو", "مونت بلانك"),
      T("كم عدد قارات العالم؟", "7", "5", "6", "8"),
      T("ما أطول نهر في العالم؟", "النيل", "الأمازون", "الميسيسيبي", "اليانغتسي"),
      T("من رسم لوحة الموناليزا؟", "ليوناردو دافنشي", "بابلو بيكاسو", "فان جوخ", "مايكل أنجلو"),
      T("ما الكوكب المعروف بالكوكب الأحمر؟", "المريخ", "الزهرة", "المشتري", "عطارد"),
      T("ما عملة اليابان؟", "الين", "الوون", "اليوان", "الدولار"),
      T("كم عدد لاعبي فريق كرة القدم داخل الملعب؟", "11", "10", "12", "9"),
      T("ما أكبر صحراء حارة في العالم؟", "الصحراء الكبرى", "صحراء غوبي", "صحراء كالاهاري", "الربع الخالي"),
    ],
  },
};

const TOPIC_KEYS = Object.keys(TOPICS);
const QUESTION_TIME_MS = 45_000;

function pickQuestions(topic, count = 8) {
  const bank = [...TOPICS[topic].bank];
  const chosen = [];
  while (chosen.length < count && bank.length) {
    chosen.push(bank.splice(Math.floor(Math.random() * bank.length), 1)[0]);
  }
  return chosen;
}

function shuffleQuestion(question) {
  const order = question.a.map((_, i) => i).sort(() => Math.random() - 0.5);
  return {
    q: question.q,
    options: order.map((i) => question.a[i]),
    correct: order.indexOf(question.c),
  };
}

function questionText(session) {
  const topic = TOPICS[session.topic];
  const cur = session.current;
  const lines = [
    `${topic.emoji} *سؤال ${topic.title}* (${session.qi + 1}/${session.questions.length})`,
    ``,
    `❓ ${cur.q}`,
    ``,
    ...cur.options.map((opt, i) => `${LETTERS[i]}. ${opt}`),
    ``,
    `⚡ أسرع إجابة صحيحة = *${QUESTION_POINTS}* نقاط — اكتب الحرف مباشرة`,
    `👥 يقدر أي أحد يشارك في أي وقت`,
  ];
  if (session.scores.size) {
    lines.push(``, `🏆 *النقاط:*`, renderStandings(session.scores));
  }
  lines.push(``, `> *${IDENTITY.signature}*`);
  return lines.join("\n");
}

function postQuestion(session, { conn, chatId }) {
  const cur = session.current;
  conn.sendMessage(chatId, { text: questionText(session) }).catch(() => {});
  const localAnswer = cur.correct;
  const localOptions = [...cur.options];
  const localQi = session.qi;
  const localTopic = session.topic;
  if (session.timer) clearTimeout(session.timer);
  session.timer = setTimeout(async () => {
    const live = getSession(chatId);
    if (!live || live.topic !== localTopic || live.qi !== localQi) return;
    await conn
      .sendMessage(chatId, {
        text: `⏰ *انتهى وقت السؤال!*\n✅ الإجابة: *${LETTERS[localAnswer]}. ${localOptions[localAnswer]}*`,
      })
      .catch(() => {});
    advanceQuestion(chatId, { conn });
  }, QUESTION_TIME_MS);
}

function advanceQuestion(chatId, { conn }) {
  const session = getSession(chatId);
  if (!session) return;
  if (session.qi + 1 >= session.questions.length) {
    return endQuiz(chatId, { conn });
  }
  session.qi += 1;
  session.current = shuffleQuestion(session.questions[session.qi]);
  postQuestion(session, { conn, chatId });
}

function endQuiz(chatId, { conn }) {
  const session = getSession(chatId);
  if (!session) return;
  const topic = TOPICS[session.topic];
  const standings = renderStandings(session.scores);
  const mentions = sessionMentions(session);
  const winner = [...session.scores.entries()].sort((a, b) => b[1] - a[1])[0];
  let rewardText = "";
  if (winner && winner[1] > 0) {
    const grant = grantGameReward(winner[0], {
      xp: CHAMPION_XP,
      cookies: 10,
      isGameWin: true,
      source: `game:quiz:${session.topic}`,
    });
    rewardText = `\n\n🏆 بطل الجولة: @${winner[0].split("@")[0]}\n🎁 +${grant.xpAdded || CHAMPION_XP} XP | 🍪 +${grant.cookiesAdded || 10} كوكيز${formatRewardBadgesSafe(grant)}`;
  }
  disposeSession(chatId);
  conn
    .sendMessage(chatId, {
      text: [
        `${topic.emoji} *انتهت لعبة ${topic.title}!*`,
        ``,
        `🏅 *الترتيب النهائي:*`,
        standings,
        rewardText,
        ``,
        `🔄 للعب من جديد: *.${session.topic}*`,
        `> *${IDENTITY.signature}*`,
      ].join("\n"),
      mentions,
    })
    .catch(() => {});
}

const handler = async (m, { conn, command, text = "" }) => {
  const topic = String(command || "").trim();
  if (!TOPICS[topic]) return;
  const sub = normalizeText(text).split(" ")[0];
  const session = getSession(m.chat);

  if (sub === "الغاء" || sub === "حذف") {
    if (!session || session.type !== "quiz") return m.reply("🈚 لا توجد جلسة أسئلة جارية.");
    const topicName = session.topic;
    disposeSession(m.chat);
    return m.reply(`🗑️ تم إلغاء جلسة *${topicName}*.`);
  }

  if (session && session.type === "quiz" && session.topic === topic && session.current) {
    return conn.sendMessage(m.chat, { text: questionText(session) }).catch(() => {});
  }

  if (session) {
    return m.reply(`⚠️ توجد لعبة جارية في هذه المحادثة (*${session.type}*). أنهِها أولاً أو انتظر انتهاءها.`);
  }

  const fresh = startSession(m.chat, {
    type: "quiz",
    topic,
    questions: pickQuestions(topic),
    qi: 0,
    current: null,
  });
  if (!fresh) return m.reply("⚠️ توجد لعبة جارية بالفعل.");

  fresh.current = shuffleQuestion(fresh.questions[0]);
  await conn
    .sendMessage(m.chat, {
      text: [
        `🎮 *بدأت لعبة ${TOPICS[topic].title}!*`,
        `👥 الجميع يقدر يشارك — أجب بكتابة الحرف مباشرة (أ / ب / ج / د)`,
        `⏰ 45 ثانية لكل سؤال — *${fresh.questions.length} أسئلة*`,
      ].join("\n"),
    })
    .catch(() => {});
  postQuestion(fresh, { conn, chatId: m.chat });
};

handler.before = async (m, { conn }) => {
  const raw = String(m.text || "").trim();
  if (!raw || raw.startsWith(".")) return false;
  const session = getSession(m.chat);
  if (!session || session.type !== "quiz" || !session.current) return false;

  const body = normalizeText(raw);
  if (/^(انضم|انضمام)$/.test(body)) {
    if (!session.scores.has(m.sender)) {
      session.scores.set(m.sender, 0);
      await conn
        .sendMessage(m.chat, {
          text: `👥 @${m.sender.split("@")[0]} انضم إلى اللعبة! 🎉`,
          mentions: [m.sender],
        })
        .catch(() => {});
    }
    return true;
  }

  const answerMatch = raw.match(/^\s*([أإآابجد1-4])\s*$/u);
  if (!answerMatch) return false;
  const token = answerMatch[1];
  const index = ["1", "2", "3", "4"].includes(token)
    ? Number(token) - 1
    : normalizeText(token) === normalizeText("ب")
      ? 1
      : normalizeText(token) === normalizeText("ج")
        ? 2
        : normalizeText(token) === normalizeText("د")
          ? 3
          : 0;

  if (session.current.correct === index) {
    if (session.timer) clearTimeout(session.timer);
    const total = addScore(session, m.sender, QUESTION_POINTS);
    const grant = grantGameReward(m.sender, { xp: ANSWER_XP, cookies: 1, source: `game:quiz:${session.topic}` });
    await conn
      .sendMessage(m.chat, {
        text: `🎉 @${m.sender.split("@")[0]} إجابة صحيحة! (+${QUESTION_POINTS} نقاط → *${total}*)\n🎁 +${grant.xpAdded || ANSWER_XP} XP${formatRewardBadgesSafe(grant)}`,
        mentions: [m.sender],
      })
      .catch(() => {});
    advanceQuestion(m.chat, { conn });
    return true;
  }

  try {
    await m.react?.("❌");
  } catch {}
  return true;
};

handler.usage = TOPIC_KEYS;
handler.category = "games";
handler.command = TOPIC_KEYS;
handler.desc = "أسئلة جماعية بنمط Toki — الجميع يجاوب بكتابة الحرف مباشرة والأسرع يفوز بالنقاط";
export default handler;
