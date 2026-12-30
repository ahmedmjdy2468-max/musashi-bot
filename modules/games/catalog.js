import { normalizeArabic } from "../../core/normalizeArabic.js";
import { htmlGamesListText, HTML_GAMES } from "./htmlGames.js";
import { buildSectionHtml, sendHtmlAppMessage } from "../../lib/htmlApp.js";
import { loadGameCatalog, GAME_CATEGORIES } from "../../core/gameCatalog.js";
import { gameLink } from "../../lib/gamesWeb.js";
import { IDENTITY } from "../../core/theme.js";
import { openWebviewButton, ctaUrlButton, quickReplyButton, sendInteractiveCard, webCtaFallback } from "../../lib/interactive.js";
import {
  createLeague, leagueCurrent, leagueAnswer, createWordBomb, wordBombSubmit,
  createEmojiStory, emojiStorySubmit, createDrawing, drawingGuess,
} from "../../core/groupPartyGames.js";

const PAGE_SIZE = 8;
const SESSION_TTL = 10 * 60_000;
const MAX_SESSIONS = 1500;
const MIN_COMMAND_GAP = 1200;
global.gameCatalogSessions ??= new Map();
global.gameCatalogLastCommand ??= new Map();

const normalize = (s) => normalizeArabic(String(s ?? "")).replace(/\s+/g, " ").trim();
const sessionKey = (m) => String(m.sender || "unknown");
const AR_DIGITS = { "٠":"0", "١":"1", "٢":"2", "٣":"3", "٤":"4", "٥":"5", "٦":"6", "٧":"7", "٨":"8", "٩":"9", "۰":"0", "۱":"1", "۲":"2", "۳":"3", "۴":"4", "۵":"5", "۶":"6", "۷":"7", "۸":"8", "۹":"9" };
const digits = (s) => String(s ?? "").replace(/[٠-٩۰-۹]/g, (d) => AR_DIGITS[d]);

function pick(list) { return list[Math.floor(Math.random() * list.length)]; }
function cleanSessions(now = Date.now()) {
  for (const [key, state] of global.gameCatalogSessions) if (now - state.updatedAt > SESSION_TTL) global.gameCatalogSessions.delete(key);
  while (global.gameCatalogSessions.size > MAX_SESSIONS) global.gameCatalogSessions.delete(global.gameCatalogSessions.keys().next().value);
  for (const [key, time] of global.gameCatalogLastCommand) if (now - time > 60_000) global.gameCatalogLastCommand.delete(key);
}
function isThrottled(m) {
  const key = sessionKey(m), now = Date.now(), last = global.gameCatalogLastCommand.get(key) || 0;
  if (now - last < MIN_COMMAND_GAP) return true;
  global.gameCatalogLastCommand.set(key, now);
  return false;
}
function categoryFor(raw) {
  const key = normalize(raw);
  return GAME_CATEGORIES.find((category) => normalize(category) === key) || null;
}
function listCategories(games) {
  return GAME_CATEGORIES.map((category) => `• ${category}: ${games.filter((g) => g.category === category).length}`).join("\n");
}
function listPage(games, page) {
  const pages = Math.max(1, Math.ceil(games.length / PAGE_SIZE));
  if (page < 1 || page > pages) return { error: `رقم الصفحة غير صالح. المتاح: 1–${pages}.` };
  const rows = games.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE).map((g, i) => {
    const icon = g.type === "link" ? "🌐" : "💬";
    return `${(page - 1) * PAGE_SIZE + i + 1}. ${icon} *${g.name}* — ${g.description}`;
  });
  const entries = games.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);
  return { pages, entries, text: [`🎮 *دليل الألعاب${games.length < loadGameCatalog().length ? ` · ${games[0]?.category || "تصفية"}` : ""}*`, ...rows, "", `👇 أو افتح أي لعبة من أزرارها بالأسفل مباشرة.`, `صفحة ${page}/${pages} · للتنقل: *.games ${page < pages ? page + 1 : 1}*`, `🎮 مركز الألعاب بالويب: *.مركز_الألعاب* · الأركيد الجديد: *.أركيد_جديد*`, `التصنيفات: *.games تصنيفات* · اللعب العشوائي: *.game [تصنيف]*`].join("\n") };
}

const RIDDLES = [
  { q: "شيء له أسنان ولا يعض، ما هو؟", a: ["المشط", "مشط"] },
  { q: "كلما أخذت منه كبر، ما هو؟", a: ["الحفرة", "حفره"] },
  { q: "له عين ولا يرى، ما هو؟", a: ["الابرة", "إبرة", "ابره"] },
];
const QUIZZES = [
  { q: "ما أكبر كوكب في المجموعة الشمسية؟", a: ["المشتري"] },
  { q: "كم ضلعاً للمثلث؟", a: ["3", "ثلاثة", "ثلاث"] },
  { q: "ما عاصمة اليابان؟", a: ["طوكيو"] },
];

function launchTextGame(game, key) {
  let state, prompt;
  if (game.id === "guess-number") {
    const target = 1 + Math.floor(Math.random() * 20);
    state = { id: game.id, target, tries: 0 };
    prompt = "اخترت رقماً من 1 إلى 20. لديك 5 محاولات؛ أرسل: *.game 12*";
  } else if (game.id === "text-rps") {
    state = { id: game.id };
    prompt = "اختر: حجر أو ورقة أو مقص. أرسل اختيارك بعد الأمر، مثلاً: *.game حجر*";
  } else if (game.id === "riddle" || game.id === "quiz") {
    const item = pick(game.id === "riddle" ? RIDDLES : QUIZZES);
    state = { id: game.id, answers: item.a.map(normalize) };
    prompt = `${game.id === "riddle" ? "🧩 لغز" : "❔ سؤال"}: ${item.q}\nأرسل إجابتك: *.game إجابتك*`;
  } else if (game.id === "trivia-league") {
    const league = createLeague();
    state = { id: game.id, league };
    const cur = leagueCurrent(league);
    prompt = `🏆 الجولة ${cur.round} من ${cur.total}: ${cur.question}\n${cur.options.map((o, i) => `${i + 1}️⃣ ${o}`).join("\n")}\nأجب برقم الخيار: *.game 2* (جماعيًا: *.دوري_الأسئلة*)`;
  } else if (game.id === "word-bomb") {
    const bomb = createWordBomb();
    state = { id: game.id, bomb };
    prompt = `💣 اكتب كلمات تحوي «${bomb.fragment}» خلال ٦٠ ثانية، كلمة في كل رسالة: *.game <كلمة>* (جماعيًا: *.كلمة_ملغومة*)`;
  } else if (game.id === "emoji-story") {
    const story = createEmojiStory();
    state = { id: game.id, story };
    prompt = `📖 اكتب قصة قصيرة تجمع: ${story.emojis.join(" ")}\nأرسلها: *.game <قصتك>* (للتصويت الجماعي: *.قصة_الإيموجي*)`;
  } else if (game.id === "drawing-guess") {
    const drawing = createDrawing();
    state = { id: game.id, drawing };
    prompt = `🎨 ما هذا؟\n${drawing.art}\nخمّن: *.game <تخمينك>* (جماعيًا: *.خمن_الرسمة*)`;
  } else {
    const a = 2 + Math.floor(Math.random() * 18), b = 2 + Math.floor(Math.random() * 18);
    const op = Math.random() < 0.5 ? "+" : "×";
    state = { id: game.id, answer: op === "+" ? a + b : a * b };
    prompt = `⚡ احسب بسرعة: *${a} ${op} ${b}*\nأرسل الناتج: *.game إجابتك*`;
  }
  state.updatedAt = Date.now();
  global.gameCatalogSessions.set(key, state);
  return `💬 *${game.name}*\n${prompt}\n\nللإلغاء: *.game إلغاء*`;
}

function answerTextGame(state, input, key) {
  const answer = normalize(digits(input));
  state.updatedAt = Date.now();
  if (state.id === "guess-number") {
    const guess = Number(answer);
    if (!Number.isInteger(guess) || guess < 1 || guess > 20) return "اكتب رقماً من 1 إلى 20: *.game 12*";
    state.tries += 1;
    if (guess === state.target) { global.gameCatalogSessions.delete(key); return `🎉 صحيح! الرقم كان *${state.target}* — احتجت ${state.tries} من 5 محاولات.`; }
    if (state.tries >= 5) { global.gameCatalogSessions.delete(key); return `انتهت المحاولات. الرقم كان *${state.target}*. ابدأ جولة جديدة بـ *.game ألعاب نصية*.`; }
    return `${guess < state.target ? "⬆️ أعلى" : "⬇️ أقل"} — بقي ${5 - state.tries} محاولات.`;
  }
  if (state.id === "text-rps") {
    const mine = ({ حجر: "حجر", ورقه: "ورقة", مقص: "مقص" })[answer];
    if (!mine) return "اختر حجر أو ورقة أو مقص: *.game ورقة*";
    const bot = pick(["حجر", "ورقة", "مقص"]);
    global.gameCatalogSessions.delete(key);
    const outcome = mine === bot ? "تعادل 🤝" : ({ حجر: "مقص", ورقة: "حجر", مقص: "ورقة" })[mine] === bot ? "فزت 🎉" : "فاز البوت 🤖";
    return `${outcome} — أنت: ${mine} · البوت: ${bot}`;
  }
  if (state.id === "trivia-league") {
    const r = leagueAnswer(state.league, key, Number(answer));
    if (!r.ok) return r.error;
    if (!r.right) return "❌ ليست الصحيحة — حاول مرة أخرى: *.game <رقم>*";
    if (r.done) { global.gameCatalogSessions.delete(key); return `🏁 انتهى الدوري! نقاطك: ${state.league.scores[key] || 0} 🏆`; }
    const cur = r.next;
    return `✅ صحيحة! +${r.gained} نقطة\n🏆 الجولة ${cur.round} من ${cur.total}: ${cur.question}\n${cur.options.map((o, i) => `${i + 1}️⃣ ${o}`).join("\n")}`;
  }
  if (state.id === "word-bomb") {
    const r = wordBombSubmit(state.bomb, key, input);
    if (!r.ok) { if (r.done) global.gameCatalogSessions.delete(key); return `❌ ${r.error}`; }
    if (r.already) return "♻️ هذه الكلمة استُخدمت — جرّب غيرها.";
    return `✅ +${r.gained} · كلمات مقبولة: ${r.count} · متبقٍ ${r.secondsLeft} ثانية 💣`;
  }
  if (state.id === "emoji-story") {
    const r = emojiStorySubmit(state.story, key, input);
    if (!r.ok) return `❌ ${r.error}`;
    global.gameCatalogSessions.delete(key);
    return `📖 قصة جميلة! العبها جماعيًا مع التصويت: *.قصة_الإيموجي*`;
  }
  if (state.id === "drawing-guess") {
    const r = drawingGuess(state.drawing, key, input);
    if (!r.ok) return `❌ ${r.error}`;
    if (!r.right) return `❌ ليس هذا (محاولة ${r.attempts})${r.hint ? `\n💡 تلميح: ${r.hint}` : ""}`;
    global.gameCatalogSessions.delete(key);
    return `🎉 خمّنتها! الجواب: *${r.answer}* · +${r.gained} نقطة`;
  }
  const correct = state.id === "math-sprint" ? answer === String(state.answer) : state.answers.includes(answer);
  global.gameCatalogSessions.delete(key);
  return correct ? "✅ إجابة صحيحة! ابدأ جولة أخرى بـ *.game ألعاب نصية*." : "❌ إجابة غير صحيحة. ابدأ جولة جديدة بـ *.game ألعاب نصية*.";
}

async function deliver(m, conn, text, { groupAck = true } = {}) {
  if (!String(m.chat || "").endsWith("@g.us")) return m.reply(text);
  try {
    await conn.sendMessage(m.sender, { text });
    return groupAck ? m.reply("📩 أرسلت لك رابط اللعبة في الخاص — افتحه من هناك 🎮") : undefined;
  } catch {
    global.gameCatalogSessions.delete(sessionKey(m));
    return m.reply("⚠️ تعذر الإرسال في الخاص، ولم أبدأ جولة. افتح محادثة مع البوت ثم أعد المحاولة.");
  }
}

async function replyGameLink(m, conn, game) {
  let url = game.url;
  if (url.startsWith("/games/")) url = gameLink(game.id, m.chat, m.sender, m.pushName || m.sender.split("@")[0]);
  if (!url) return m.reply("⚙️ رابط ألعاب الويب غير مهيأ. اطلب من المالك ضبط GAMES_URL على رابط HTTPS عام.");
  const body = `🎮 *${game.name}*\n${game.description}\n\n👇 افتح اللعبة من الزر الأخضر بالأسفل.`;
  const isGroup = String(m.chat || "").endsWith("@g.us");
  try {
    await sendInteractiveCard(conn, isGroup ? m.sender : m.chat, {
      title: `🎮 ${game.name}`,
      body,
      fallbackBody: webCtaFallback(body, ".الالعاب"),
      footer: IDENTITY.signature,
      buttons: [openWebviewButton("🎮 افتح للعب", url), ctaUrlButton("🌐 فتح في المتصفح", url)],
    }, isGroup ? null : m);
  } catch {
    return deliver(m, conn, webCtaFallback(body, ".الالعاب"));
  }
  if (isGroup) return m.reply("📩 أرسلت لك زر اللعبة في الخاص — افتحه من هناك 🎮");
}

const handler = async (m, { conn, command = "", args = [] }) => {
  cleanSessions();
  if (isThrottled(m)) return;
  const cmd = normalize(command);
  const argText = args.join(" ").trim();
  try {
    const games = loadGameCatalog();
    if (["بحث_لعبة", "findgame"].includes(cmd)) {
      const query = normalize(argText);
      if (!query) return m.reply("اكتب اسم اللعبة بعد الأمر، مثال: *.findgame شطرنج*.");
      const found = games.filter((g) => normalize(g.id).includes(query) || normalize(g.name).includes(query) || normalize(g.description).includes(query)).slice(0, 6);
      if (!found.length) return m.reply(`لم أجد لعبة باسم «${argText}». جرّب *.games* لعرض الفهرس.`);
      if (found.length === 1) return found[0].type === "text"
        ? deliver(m, conn, launchTextGame(found[0], sessionKey(m)))
        : replyGameLink(m, conn, found[0]);
      return m.reply(["🔎 *نتائج البحث:*", ...found.map((g) => `• ${g.type === "link" ? "🌐" : "💬"} *${g.name}* — ${g.description}`), "", "ابدأ لعبة عشوائية بالتصنيف: *.game مهارة*"].join("\n"));
    }
    if (["الالعاب", "العاب", "games"].includes(cmd)) {
      let filtered = games;
      if (normalize(args[0]) === normalize("تصنيفات")) return m.reply(`🗂️ *تصنيفات الألعاب*\n${listCategories(games)}\n\nلعرض تصنيف: *.games ألغاز*`);
      let page = 1;
      const numeric = digits(args.at(-1) || "");
      if (/^\d+$/.test(numeric)) page = Number(numeric);
      const categoryToken = args.filter((a) => !/^\d+$/.test(digits(a))).join(" ");
      if (categoryToken) {
        const category = categoryFor(categoryToken);
        if (!category) return m.reply(`لم أتعرف على التصنيف. التصنيفات: ${GAME_CATEGORIES.join("، ")}.`);
        filtered = games.filter((g) => g.category === category);
      }
      const result = listPage(filtered, page);
      if (result.error) return m.reply(result.error);
      const htmlOk = await sendHtmlAppMessage(m, conn, {
        title: "ألعاب MUSASHI", label: "🎮 اضغط لفتح الألعاب",
        html: buildSectionHtml({
          icon: "🎮", title: "الألعاب", subtitle: "كل لعبة تفتح داخل واتساب بأمرها",
          sections: [
            { title: "🕹️ ألعاب HTML داخل واتساب", lines: HTML_GAMES.map((g) => `${g.icon} .${g.command} — ${g.title}: ${g.desc}`) },
            { title: `💬 دليل الألعاب — صفحة ${page}`, lines: result.entries.map((g) => `${g.type === "link" ? "🌐" : "💬"} ${g.name} — ${g.description}`) },
          ],
          commands: [{ cmd: ".شطرنج", label: "الشطرنج" }, { cmd: ".دومينو", label: "دومينو" }, { cmd: ".مركز_الألعاب", label: "المركز" }, { cmd: ".اركيد", label: "الأركيد" }],
        }),
      });
      if (htmlOk) return;
      try {
        return await sendInteractiveCard(conn, m.chat, {
          title: "🎮 دليل الألعاب",
          body: `${result.text}\n\n${htmlGamesListText()}`,
          fallbackBody: `${result.text}\n\n${htmlGamesListText()}`,
          footer: IDENTITY.signature,
          buttons: result.entries.map((g) => quickReplyButton(`${g.type === "link" ? "🎮" : "💬"} ${g.name}`, `.لعب ${g.id}`)),
        }, m);
      } catch {
        return m.reply(`${result.text}\n\n${htmlGamesListText()}`);
      }
    }
    if (!["لعب", "لعبه", "game", "randomgame"].includes(cmd)) return;
    const key = sessionKey(m), active = global.gameCatalogSessions.get(key);
    if (active) {
      const action = normalize(argText);
      if (["الغاء", "إلغاء", "cancel", "وقف"].includes(action)) { global.gameCatalogSessions.delete(key); return deliver(m, conn, "تم إلغاء جولتك. اكتب *.game* لبدء لعبة أخرى.", { groupAck: false }); }
      if (!argText) return deliver(m, conn, "جولتك مستمرة — أرسل إجابتك بعد الأمر، مثلاً: *.game 12*.", { groupAck: false });
      return deliver(m, conn, answerTextGame(active, argText, key), { groupAck: false });
    }
    const category = argText ? categoryFor(argText) : null;
    if (argText && !category) {
      const query = normalize(argText);
      const matches = games.filter((g) => normalize(g.id) === query || normalize(g.name).includes(query));
      if (matches.length === 1) return matches[0].type === "text"
        ? deliver(m, conn, launchTextGame(matches[0], key))
        : replyGameLink(m, conn, matches[0]);
      if (matches.length > 1) return m.reply(`وجدت أكثر من لعبة بهذا الاسم. حدّدها عبر *.findgame ${argText}*.`);
      return m.reply(`لا توجد جولة نشطة ولا أعرف هذا التصنيف أو الاسم. استخدم *.game* أو التصنيفات: ${GAME_CATEGORIES.join("، ")}.`);
    }
    const pool = games.filter((g) => !category || g.category === category);
    if (!pool.length) return m.reply("لا توجد ألعاب في هذا التصنيف بعد. جرّب *.games*." );
    const chosen = pick(pool);
    if (chosen.type === "text") return deliver(m, conn, launchTextGame(chosen, key));
    return replyGameLink(m, conn, chosen);
  } catch (error) {
    console.error("[game-catalog]", error?.message || error);
    return m.reply("تعذر فتح دليل الألعاب الآن. جرّب مرة أخرى بعد قليل.");
  }
};

handler.command = ["الالعاب", "العاب", "لعب", "بحث_لعبة"];
handler.usage = ["الالعاب [صفحة]", "الالعاب [تصنيف] [صفحة]", "لعب [تصنيف]", "بحث_لعبة [اسم]"];
handler.example = ".الالعاب 2";
handler.category = "games";
handler.desc = "دليل ألعاب بترقيم وبحث واختيار عشوائي حسب التصنيف، مع ألعاب نصية بحالة خاصة بكل لاعب ومهلة ضد التكرار.";

export default handler;
