/**
 * 🔱 MUSASHI BOT · modules/games/htmlGames.js
 * 20 لعبة HTML تفاعلية داخل واتساب (أحمر غامق/ذهبي، عربي RTL، لمس).
 *
 * المكتبة: @yydz/baileys (github:Yudzxml/baileys) — موثقة:
 *   sendHtmlApp / checkHtmlApp من حزمة المكتبة المعدلة.
 *   await sendHtmlApp(sock, jid, html, { title, label, height, trustedSources });
 *   sock.sendHtmlApp(jid, html, { label })  // shim على السوكت نفسه
 * الاعتمادان @whiskeysockets/baileys وbaileys في package.json يشيران
 * لنفس المستودع، فتبقى استيرادات البوت الحالية كما هي.
 * الإرسال: sendHtmlApp (richResponseMessage) أولًا، وعند الفشل/غيابها
 * بطاقة زر «افتح للعب» على خادم ألعاب البوت، ثم نص (ويب/iOS).
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { openWebviewButton, sendInteractiveCard } from "../../lib/interactive.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
export const HTML_GAMES_DIR = path.join(__dirname, "../../lib/webgames/html20");

/** key = مفتاح WEB_GAMES/الرابط، file داخل lib/webgames/html20، command أمر واتساب. */
export const HTML_GAMES = [
  { key: "rg_domino", file: "domino.html", title: "دومينو", icon: "🁢", command: "دومينو", desc: "دومينو ضد الكمبيوتر" },
  { key: "rg_tictactoe", file: "tictactoe.html", title: "إكس-أو", icon: "❌", command: "اكس_او", desc: "إكس-أو ضد الكمبيوتر" },
  { key: "rg_connect4", file: "connect4.html", title: "أربعة في صف", icon: "🔴", command: "اربعة_في_صف", desc: "صفّ أربعة قبل خصمك" },
  { key: "rg_memory", file: "memory.html", title: "الذاكرة", icon: "🧠", command: "ذاكرة_موساشي", desc: "طابِق البطاقات" },
  { key: "rg_snake", file: "snake.html", title: "الثعبان", icon: "🐍", command: "الثعبان", desc: "الثعبان الكلاسيكي" },
  { key: "rg_2048", file: "game2048.html", title: "2048", icon: "🔢", command: "لعبة_2048", desc: "ادمج الأرقام حتى 2048" },
  { key: "rg_password", file: "password.html", title: "كلمة السر", icon: "🔑", command: "كلمة_السر", desc: "خمّن كلمة السر" },
  { key: "rg_quiz", file: "quiz.html", title: "مسابقة ثقافية", icon: "❔", command: "مسابقة_موساشي", desc: "أسئلة ثقافية سريعة" },
  { key: "rg_hangman", file: "hangman.html", title: "الرجل المشنوق", icon: "🎈", command: "المشنوق", desc: "خمّن الكلمة قبل انفجار البالونات" },
  { key: "rg_mines", file: "minesweeper.html", title: "كاسحة الألغام", icon: "💣", command: "كاسحة_الالغام", desc: "اكشف الخانات وتجنّب الألغام" },
  { key: "rg_sudoku", file: "sudoku.html", title: "سودوكو", icon: "🧩", command: "سودوكو_موساشي", desc: "سودوكو بحلول وحيدة" },
  { key: "rg_chess", file: "chess.html", title: "الشطرنج", icon: "♟️", command: "شطرنج_موساشي", desc: "شطرنج ضد الكمبيوتر" },
  { key: "rg_checkers", file: "checkers.html", title: "الداما", icon: "⚫", command: "داما_موساشي", desc: "داما بأكل إجباري" },
  { key: "rg_rps", file: "rps.html", title: "حجر ورقة مقص", icon: "✊", command: "حجر_ورقة_مقص", desc: "حجر ورقة مقص ضد الكمبيوتر" },
  { key: "rg_breakout", file: "breakout.html", title: "تكسير الطوب", icon: "🧱", command: "تكسير_الطوب", desc: "مضرب وكرة ضد جدار الطوب" },
  { key: "rg_pong", file: "pong.html", title: "بينغ بونغ", icon: "🏓", command: "بينغ_بونغ", desc: "بينغ بونغ ضد الكمبيوتر" },
  { key: "rg_numbers", file: "numbers.html", title: "ترتيب الأرقام", icon: "🔢", command: "ارقام_موساشي", desc: "رتّب الأرقام بالترتيب" },
  { key: "rg_math", file: "math.html", title: "سرعة الحساب", icon: "⚡", command: "سرعة_الحساب", desc: "احسب بأسرع وقت" },
  { key: "rg_simon", file: "simon.html", title: "سيمون", icon: "🎨", command: "سيمون", desc: "كرّر تسلسل الألوان" },
  { key: "rg_target", file: "target.html", title: "اضرب الهدف", icon: "🎯", command: "اضرب_الهدف", desc: "اضرب الأهداف بسرعة" },
];

export const HTML_GAME_BY_COMMAND = new Map(HTML_GAMES.map((g) => [g.command, g]));

const htmlCache = new Map();
export function loadHtmlGame(game) {
  if (!htmlCache.has(game.key)) {
    htmlCache.set(game.key, fs.readFileSync(path.join(HTML_GAMES_DIR, game.file), "utf8"));
  }
  return htmlCache.get(game.key);
}

export function htmlGamesListText() {
  return [
    "🎮 *ألعاب HTML داخل واتساب (20)* 🎮",
    ...HTML_GAMES.map((g) => `${g.icon} *.${g.command}* — ${g.title}: ${g.desc}`),
    "",
    "أرسل أمر أي لعبة وتفتح داخل المحادثة.",
  ].join("\n");
}

/** تحميل sendHtmlApp/checkHtmlApp من المكتبة المعدلة (قابلة للحقن للاختبار). */
export async function loadHtmlAppHelpers(deps = {}) {
  if (deps.sendHtmlApp || deps.checkHtmlApp) return deps;
  try {
    const mod = await import("@whiskeysockets/baileys");
    return { sendHtmlApp: mod.sendHtmlApp, checkHtmlApp: mod.checkHtmlApp };
  } catch {
    return {};
  }
}

/**
 * إرسال لعبة واحدة: richResponseMessage عبر sendHtmlApp الموثقة،
 * وإلا بطاقة زر ويب، وإلا نص. يعيد "rich" | "webview" | "text".
 */
export async function sendHtmlGame(m, conn, game, deps = {}) {
  const html = deps.html ?? loadHtmlGame(game);
  const sock = conn?.sock || conn;
  const helpers = await loadHtmlAppHelpers(deps);

  if (typeof helpers.checkHtmlApp === "function") {
    try {
      const audit = helpers.checkHtmlApp(html);
      if (audit && audit.ok === false) throw new Error("checkHtmlApp failed");
    } catch {
      // فشل الفحص المسبق لا يمنع البديل بالزر/النص
      return sendHtmlGameFallback(m, conn, game, deps);
    }
  }

  try {
    if (typeof helpers.sendHtmlApp === "function") {
      await helpers.sendHtmlApp(sock, m.chat, html, {
        title: `${game.title} MUSASHI`,
        label: `${game.icon} اضغط للعب • ${game.title}`,
        height: 640,
        trustedSources: [],
      });
      return "rich";
    }
    if (typeof sock?.sendHtmlApp === "function") {
      // shim موثق: sock.sendHtmlApp(jid, html, options)
      await sock.sendHtmlApp(m.chat, html, {
        title: `${game.title} MUSASHI`,
        label: `${game.icon} اضغط للعب • ${game.title}`,
        height: 640,
        trustedSources: [],
      });
      return "rich";
    }
  } catch {}

  return sendHtmlGameFallback(m, conn, game, deps);
}

async function sendHtmlGameFallback(m, conn, game, deps = {}) {
  const body = [
    `${game.icon} *${game.title} MUSASHI* ${game.icon}`,
    game.desc,
    "",
    "🎮 افتح اللعبة من الزر الأخضر بالأسفل.",
  ].join("\n");
  let link = deps.link ?? null;
  if (link === null && !deps.skipLink) {
    try {
      const { gameLink } = await import("../../lib/gamesWeb.js");
      link = gameLink(game.key, m.chat, m.sender, m.pushName);
    } catch {}
  }
  try {
    await sendInteractiveCard(
      conn,
      m.chat,
      {
        title: `${game.icon} ${game.title}`,
        body,
        footer: "MUSASHI BOT • BY AHMED MAGDI",
        buttons: link ? [openWebviewButton("🎮 افتح للعب", link)] : [],
        fallbackBody: `${body}\n\n👇 إن لم يظهر زر اللعب حدّث واتساب ثم أعد إرسال *.${game.command}*`,
      },
      m
    );
    return link ? "webview" : "text";
  } catch {
    await m.reply(body);
    return "text";
  }
}

const handler = async (m, { conn, command = "" }) => {
  const alias = { "شطرنج_المطور": "شطرنج_موساشي", "2048": "لعبة_2048", tictactoe: "اكس_او", connect4: "اربعة_في_صف", snake: "الثعبان", sudoku: "سودوكو_موساشي", chess: "شطرنج_موساشي", checkers: "داما_موساشي", minesweeper: "كاسحة_الالغام", hangman: "المشنوق", simon: "سيمون", pong: "بينغ_بونغ" };
  const game = HTML_GAME_BY_COMMAND.get(alias[String(command).trim()] || String(command).trim());
  if (!game || game.command === "دومينو") return; // الدومينو لها وحدتها الخاصة
  await m.react?.(game.icon).catch(() => {});
  return sendHtmlGame(m, conn, game);
};

handler.usage = HTML_GAMES.filter((g) => g.command !== "دومينو").map((g) => g.command);
handler.category = "games";
handler.command = ["شطرنج_المطور", "اكس_او", "اربعة_في_صف", "ذاكرة_موساشي", "الثعبان", "لعبة_2048", "كلمة_السر", "مسابقة_موساشي", "المشنوق", "كاسحة_الالغام", "سودوكو_موساشي", "شطرنج_موساشي", "داما_موساشي", "حجر_ورقة_مقص", "تكسير_الطوب", "بينغ_بونغ", "ارقام_موساشي", "سرعة_الحساب", "سيمون", "اضرب_الهدف"];
handler.aliases = ["2048", "tictactoe", "connect4", "snake", "sudoku", "chess", "checkers", "minesweeper", "hangman", "simon", "pong"];
handler.desc =
  "20 لعبة HTML تفاعلية داخل واتساب (أحمر/ذهبي): اكس_او، اربعة_في_صف، الثعبان، 2048، سودوكو_موساشي، شطرنج_موساشي وغيرها — القائمة في .العاب";
export default handler;
