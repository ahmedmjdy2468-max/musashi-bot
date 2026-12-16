/**
 * ألعاب أركيد جديدة في واتساب — جلسات دائمة ونقاط ولوحة صدارة موحدة.
 * .أركيد_جديد · .سودوكو · .ذاكرة_بطاقات · .لعبة2048 · .كلمات_عربية
 * .رقم_سري · .كتابة_سريعة · .حجر_موسع · .داما · .مينسويبر · .صدارة_الأركيد
 */
import {
  newSudoku, sudokuWon, newMemory, memoryFlip, new2048, move2048,
  ARABIC_WORDS, wordGuess, newNumberGame, numberGuess, TYPING_TEXTS, typingScore,
  RPSLS, rpsls, newMines, minesOpen, newCheckers, checkersPlay, shuffle,
} from "../../lib/games/arcade.js";
import { gameSessions } from "../../lib/games/sessionStore.js";
import { gameLink } from "../../lib/gamesWeb.js";
import { IDENTITY } from "../../core/theme.js";
import { openWebviewButton, ctaUrlButton, sendInteractiveCard, webCtaFallback } from "../../lib/interactive.js";

const store = () => gameSessions();
const key = (chat, sender, game) => `arcade:${game}:${chat}:${sender}`;
const get = (m, game) => store().get(key(m.chat, m.sender, game));
const set = (m, game, s) => store().set(key(m.chat, m.sender, game), s);
const award = (m, game, pts) => { store().addScore(m.sender, game, pts, m.pushName || ""); return `\n🏆 +${pts} نقطة`; };
const gridText = (rows) => `\`\`\`\n${rows.join("\n")}\`\`\``;

const handler = async (m, { conn, command, text = "" }) => {
  const args = String(text || "").trim().split(/\s+/).filter(Boolean);
  const cmd = String(command || "");

  if (cmd === "أركيد_جديد" || cmd === "العاب_جديدة") {
    const link = gameLink("arcade2", m.chat, m.sender, m.pushName);
    const listText =
      `🕹️ *أركيد موساشي الجديد*\n\n` +
      `🧩 *.سودوكو* [سهل|متوسط|صعب] ثم *.سودوكو 1 1 5* (صف عمود رقم)\n` +
      `🧠 *.ذاكرة_بطاقات* ثم *.ذاكرة_بطاقات 1 5*\n` +
      `🔢 *.لعبة2048* ثم *.لعبة2048 يسار/يمين/فوق/تحت*\n` +
      `🔤 *.كلمات_عربية* ثم خمّن الكلمة\n` +
      `🎲 *.رقم_سري* ثم *.رقم_سري 50*\n` +
      `⌨️ *.كتابة_سريعة* — انسخ النص بسرعة\n` +
      `✊ *.حجر_موسع حجر* (حجر/ورقة/مقص/سحلية/سبوك)\n` +
      `♟️ *.داما* ثم *.داما b6 a5* · 💣 *.مينسويبر* ثم *.مينسويبر 3 4*\n` +
      `🏆 *.صدارة_الأركيد*${link ? `\n\n👇 نسخة الويب (ثعبان/تتريس وأكثر) من الزر الأخضر بالأسفل.` : ""}`;
    if (!link) return m.reply(listText);
    const isGroup = String(m.chat || "").endsWith("@g.us");
    await sendInteractiveCard(conn, isGroup ? m.sender : m.chat, {
      title: "🕹️ أركيد موساشي الجديد",
      body: listText,
      fallbackBody: webCtaFallback(listText, ".أركيد_جديد"),
      footer: IDENTITY.signature,
      buttons: [openWebviewButton("🕹️ افتح الأركيد", link), ctaUrlButton("🌐 فتح في المتصفح", link)],
    }, isGroup ? null : m).catch(() => {});
    if (isGroup) return m.reply(`${listText}\n\n📩 أرسلت لك زر نسخة الويب في الخاص 🕹️`);
    return;
  }
  if (cmd === "صدارة_الأركيد") {
    const board = store().leaderboard(null, 10);
    return m.reply(board.length
      ? `🏆 *صدارة الأركيد*\n${board.map((p, i) => `${i + 1}. ${p.name} — ${p.points} نقطة`).join("\n")}`
      : "🏆 لا نقاط بعد — العب *.أركيد_جديد* وابدأ!");
  }

  if (cmd === "سودوكو") {
    let s = get(m, "sudoku");
    if (!s || ["سهل", "متوسط", "صعب", "جديد"].includes(args[0])) {
      const diff = { سهل: "easy", صعب: "hard" }[args[0]] || "medium";
      const { puzzle, solution } = newSudoku(diff);
      s = set(m, "sudoku", { grid: puzzle.map((r) => [...r]), given: puzzle.map((r) => r.map(Boolean)), solution, mistakes: 0 });
    } else if (args.length === 3) {
      const [r, c, v] = args.map(Number);
      if (![r, c, v].every((n) => n >= 1 && n <= 9)) return m.reply("❌ الصيغة: *.سودوكو صف عمود رقم* (1-9)");
      if (s.given[r - 1][c - 1]) return m.reply("❌ هذه الخلية معطاة لا تُغيَّر.");
      s.grid[r - 1][c - 1] = v;
      if (v !== s.solution[r - 1][c - 1]) s.mistakes++;
      set(m, "sudoku", s);
      if (sudokuWon(s.grid, s.solution)) {
        store().delete(key(m.chat, m.sender, "sudoku"));
        return m.reply(`🎉 حللت السودوكو! أخطاء: ${s.mistakes}${award(m, "sudoku", Math.max(20, 120 - s.mistakes * 10))}`);
      }
    }
    return m.reply(`🧩 *سودوكو* — أخطاء: ${s.mistakes}\n${gridText(s.grid.map((row) => row.map((v) => v || "·").join(" ")))}\n✏️ *.سودوكو صف عمود رقم*`);
  }

  if (cmd === "ذاكرة_بطاقات") {
    let s = get(m, "memory");
    if (!s || args[0] === "جديد") s = set(m, "memory", newMemory(8));
    else if (args.length === 2) {
      const [i, j] = args.map((n) => Number(n) - 1);
      const res = memoryFlip(s, i, j);
      if (!res.ok) return m.reply(`❌ ${res.error} — اختر رقمين 1-16`);
      set(m, "memory", s);
      if (res.won) { store().delete(key(m.chat, m.sender, "memory")); return m.reply(`🎉 أكملت الذاكرة في ${s.moves} محاولة!${award(m, "memory", Math.max(20, 160 - s.moves * 5))}`); }
      if (!res.match) return m.reply(`❌ ${s.cards[i].icon} ≠ ${s.cards[j].icon} — حاول مجدداً. المحاولات: ${s.moves}`);
    }
    const rows = [];
    for (let r = 0; r < 4; r++) rows.push(s.cards.slice(r * 4, r * 4 + 4).map((c, i) => (c.done ? c.icon : String(r * 4 + i + 1).padStart(2, "0"))).join(" "));
    return m.reply(`🧠 *ذاكرة* — أزواج: ${s.matched}/8 · محاولات: ${s.moves}\n${gridText(rows)}\n✏️ *.ذاكرة_بطاقات رقم رقم*`);
  }

  if (cmd === "لعبة2048") {
    let s = get(m, "2048");
    if (!s || args[0] === "جديد") s = set(m, "2048", new2048());
    const dirs = { يسار: "left", يمين: "right", فوق: "up", تحت: "down", left: "left", right: "right", up: "up", down: "down" };
    if (dirs[args[0]]) {
      const res = move2048(s, dirs[args[0]]);
      set(m, "2048", s);
      if (res.over) { store().delete(key(m.chat, m.sender, "2048")); return m.reply(`🔢 انتهت اللعبة! النقاط: ${s.score}${award(m, "2048", Math.min(200, Math.round(s.score / 20)))}`); }
      if (!res.moved) return m.reply("⚠️ لا حركة ممكنة بهذا الاتجاه.");
    }
    return m.reply(`🔢 *2048* — النقاط: ${s.score}\n${gridText(s.grid.map((row) => row.map((v) => String(v || "·").padStart(5)).join("")))}\n✏️ *.لعبة2048 يسار/يمين/فوق/تحت*`);
  }

  if (cmd === "كلمات_عربية") {
    let s = get(m, "word");
    if (!s || args[0] === "جديد") {
      const secret = ARABIC_WORDS[Math.floor(Math.random() * ARABIC_WORDS.length)];
      s = set(m, "word", { secret, tries: 0, max: 6 });
      return m.reply(`🔤 خمّن الكلمة العربية (${[...secret].length} أحرف) في ${s.max} محاولات.\n🟩 حرف صحيح بمكانه · 🟨 موجود بمكان آخر · ⬛ غير موجود\n✏️ *.كلمات_عربية <كلمة>*`);
    }
    const res = wordGuess(s.secret, args[0] || "");
    if (!res.ok) return m.reply(`❌ ${res.error}`);
    s.tries++; set(m, "word", s);
    if (res.won) { store().delete(key(m.chat, m.sender, "word")); return m.reply(`${res.marks}\n🎉 أصبت «${s.secret}» في ${s.tries}!${award(m, "word", Math.max(20, 110 - s.tries * 15))}`); }
    if (s.tries >= s.max) { store().delete(key(m.chat, m.sender, "word")); return m.reply(`${res.marks}\n💀 انتهت المحاولات — الكلمة: «${s.secret}»`); }
    return m.reply(`${res.marks}\nمحاولة ${s.tries}/${s.max}`);
  }

  if (cmd === "رقم_سري") {
    let s = get(m, "number");
    if (!s || args[0] === "جديد") { s = set(m, "number", newNumberGame(100)); return m.reply("🎲 اخترت رقماً بين 1 و100 — خمّن: *.رقم_سري 50*"); }
    const res = numberGuess(s, args[0]);
    if (!res.ok) return m.reply(`❌ ${res.error}`);
    set(m, "number", s);
    if (res.won) { store().delete(key(m.chat, m.sender, "number")); return m.reply(`🎯 أصبت في ${res.tries} محاولة!${award(m, "number", Math.max(10, 100 - res.tries * 10))}`); }
    return m.reply(`${res.hint} (محاولة ${res.tries})`);
  }

  if (cmd === "كتابة_سريعة") {
    let s = get(m, "typing");
    if (!s || !args.length) {
      const target = TYPING_TEXTS[Math.floor(Math.random() * TYPING_TEXTS.length)];
      s = set(m, "typing", { target, startedAt: Date.now() });
      return m.reply(`⌨️ انسخ النص التالي بأسرع ما يمكن:\n\n*${target}*\n\n✏️ *.كتابة_سريعة <النص>*`);
    }
    const typed = args.join(" ");
    const secs = Math.max(1, (Date.now() - s.startedAt) / 1000);
    const res = typingScore(s.target, typed, secs);
    store().delete(key(m.chat, m.sender, "typing"));
    return m.reply(`⌨️ الدقة: ${res.accuracy}% · السرعة: ${res.wpm} كلمة/دقيقة${award(m, "typing", Math.min(150, res.points))}`);
  }

  if (cmd === "حجر_موسع") {
    const bot = shuffle(Object.keys(RPSLS))[0];
    const res = rpsls(args[0], bot);
    if (!res.ok) return m.reply(`✊ ${res.error}\nمثال: *.حجر_موسع سبوك*`);
    const txt = { win: "🎉 فزت!", lose: "💀 خسرت", draw: "🤝 تعادل" }[res.result];
    return m.reply(`أنت: ${args[0]} · البوت: ${bot}\n${txt}${res.result === "win" ? award(m, "rpsls", 15) : ""}`);
  }

  if (cmd === "داما") {
    let s = get(m, "checkers");
    if (!s || args[0] === "جديد") s = set(m, "checkers", { ...newCheckers(), vsBot: true });
    const sq = (t) => /^[a-h][1-8]$/i.test(t || "") ? [8 - Number(t[1]), t.toLowerCase().charCodeAt(0) - 97] : null;
    if (args.length === 2 && sq(args[0]) && sq(args[1])) {
      if (s.turn !== "w") return m.reply("⏳ ليس دورك.");
      const res = checkersPlay(s, sq(args[0]), sq(args[1]));
      if (!res.ok) return m.reply(`❌ ${res.error}`);
      if (res.winner) { store().delete(key(m.chat, m.sender, "checkers")); return m.reply(`♟️ فزت بالداما!${award(m, "checkers", 80)}`); }
      if (!res.mustContinue) { // رد البوت: أول نقلة قانونية (أسر إجباري داخل المنطق)
        const { checkersMoves } = await import("../../lib/games/arcade.js");
        let guard = 0;
        while (s.turn === "b" && guard++ < 8) {
          const moves = checkersMoves(s);
          if (!moves.length) break;
          const mv = shuffle(moves)[0];
          const br = checkersPlay(s, mv.from, mv.to);
          if (br.winner) { store().delete(key(m.chat, m.sender, "checkers")); return m.reply("♟️ فاز البوت بالداما 💀"); }
          if (!br.mustContinue) break;
        }
      }
      set(m, "checkers", s);
    }
    const glyph = { w: "⚪", W: "👑", b: "⚫", B: "♚" };
    const rows = s.board.map((row, r) => `${8 - r} ${row.map((c) => glyph[c] || "·").join(" ")}`);
    return m.reply(`♟️ *داما* (أنت ⚪) — الأسر إجباري\n${gridText([...rows, "  a b c d e f g h"])}\n✏️ *.داما b6 a5*`);
  }

  if (cmd === "مينسويبر") {
    let s = get(m, "mines");
    if (!s || args[0] === "جديد") s = set(m, "mines", newMines(8, 8, 10));
    if (args.length === 2) {
      const [r, c] = args.map((n) => Number(n) - 1);
      const res = minesOpen(s, r, c);
      set(m, "mines", s);
      if (res.boom) { store().delete(key(m.chat, m.sender, "mines")); return m.reply("💥 انفجر لغم! *.مينسويبر* للعب مجدداً"); }
      if (res.won) { store().delete(key(m.chat, m.sender, "mines")); return m.reply(`🎉 نظّفت الحقل!${award(m, "mines", 100)}`); }
    }
    const rows = s.grid.map((row) => row.map((c) => (c.open ? (c.n || "·") : "■")).join(" "));
    return m.reply(`💣 *مينسويبر* 8×8 (10 ألغام) — مفتوح: ${s.opened}\n${gridText(rows)}\n✏️ *.مينسويبر صف عمود*`);
  }
  return m.reply("🕹️ اكتب *.أركيد_جديد* لقائمة الألعاب الجديدة.");
};

handler.usage = ["أركيد_جديد", "سودوكو", "لعبة2048"];
handler.category = "games";
handler.command = ["أركيد_جديد", "العاب_جديدة", "سودوكو", "ذاكرة_بطاقات", "لعبة2048", "كلمات_عربية", "رقم_سري", "كتابة_سريعة", "حجر_موسع", "داما", "مينسويبر", "صدارة_الأركيد"];
handler.desc = "ألعاب جديدة: سودوكو، ذاكرة، 2048، كلمات عربية، داما، مينسويبر وغيرها بنقاط موحدة";
export default handler;
