/**
 * 🎉 ألعاب جماعية نصية (Batch 2) فوق core/groupPartyGames.js:
 *   .دوري_الأسئلة [جواب <رقم>|حالة|انهاء]   ٥ جولات، أول صحيحة تحسم
 *   .كلمة_ملغومة [<كلمة>|حالة|انهاء]       كلمة تحوي المقطع قبل الانفجار
 *   .قصة_الإيموجي [<قصة>|تصويت|صوت <رقم>|نتيجة|انهاء]
 *   .خمن_الرسمة [<تخمين>|انهاء]            فن نصي أصلي
 *   .ألعاب_جماعية                          القائمة
 * نقاط داخلية بسقف، بلا عملة/قمار/سبام. الأسماء بلا أرقام هاتف.
 */
import { normalizeArabic } from "../../core/normalizeArabic.js";
import {
  createLeague, leagueCurrent, leagueAnswer, leagueStandings,
  createWordBomb, wordBombSubmit,
  createEmojiStory, emojiStorySubmit, emojiStoryOpenVote, emojiStoryVote, emojiStoryResult,
  createDrawing, drawingGuess,
  getGroupPartySession, setGroupPartySession, clearGroupPartySession,
} from "../../core/groupPartyGames.js";

const norm = (s) => normalizeArabic(String(s || ""));
const is = (sub, ...words) => words.some((w) => sub === norm(w));
const name = (m) => String(m.pushName || "لاعب").slice(0, 32);

const LIST = [
  "╭─┈─┈─⨠ 🎉 ألعاب جماعية — موساشي ⨠─┈─┈─╮",
  "│ 🏆 *.دوري_الأسئلة* — دوري ٥ جولات، ثم *.دوري_الأسئلة جواب 2*",
  "│ 💣 *.كلمة_ملغومة* — كلمة تحوي المقطع، ثم *.كلمة_ملغومة <كلمة>*",
  "│ 📖 *.قصة_الإيموجي* — اكتب قصة، ثم تصويت ونتيجة",
  "│ 🎨 *.خمن_الرسمة* — خمّن الفن النصي: *.خمن_الرسمة بيت*",
  "│ 🌐 ألعاب ويب جديدة: *.حفلة_الألعاب_2* · كل الألعاب: *.مركز_الألعاب*",
  "╰─┈─┈─⨠ ⚔️ ⨠─┈─┈─╯",
].join("\n");

function leagueText(cur) {
  return [
    `🏆 *دوري الأسئلة — الجولة ${cur.round} من ${cur.total}*`,
    cur.question,
    ...cur.options.map((o, i) => `${i + 1}️⃣ ${o}`),
    "> أول إجابة صحيحة تحسم الجولة: *.دوري_الأسئلة جواب <رقم>*",
  ].join("\n");
}
function standingsText(g, names) {
  const rows = leagueStandings(g);
  if (!rows.length) return "لا نقاط بعد.";
  return rows.map((r, i) => `${i + 1}. ${names[r.player] || "لاعب"} — ${r.points} نقطة`).join("\n");
}

const handler = async (m, { command, text = "" }) => {
  const cmd = norm(command);
  const input = String(text || "").trim();
  const words = input.split(/\s+/).filter(Boolean);
  const sub = norm(words[0] || "");
  const rest = words.slice(1).join(" ");
  const chat = m.chat;
  const player = m.sender;
  // أسماء العرض فقط (لا أرقام) لجداول الترتيب داخل الجلسة
  const remember = (g) => { (g.names ??= {})[player] = name(m); return g; };

  if (cmd === norm("ألعاب_جماعية")) return m.reply(LIST);

  if (cmd === norm("دوري_الأسئلة")) {
    let g = getGroupPartySession(chat, "triviaLeague");
    if (is(sub, "انهاء", "إنهاء")) { clearGroupPartySession(chat, "triviaLeague"); return m.reply("🏁 أُنهي الدوري."); }
    if (is(sub, "حالة", "ترتيب")) {
      if (!g) return m.reply("لا دوري جارٍ — ابدأ بـ *.دوري_الأسئلة*");
      return m.reply(`🏆 *الترتيب*\n${standingsText(g, g.names || {})}`);
    }
    if (is(sub, "جواب", "إجابة") || (/^\d+$/.test(sub) && g)) {
      if (!g) return m.reply("لا دوري جارٍ — ابدأ بـ *.دوري_الأسئلة*");
      remember(g);
      const r = leagueAnswer(g, player, is(sub, "جواب", "إجابة") ? rest : sub);
      if (!r.ok) return m.reply(`❌ ${r.error}`);
      if (!r.right) return m.reply(`❌ ${name(m)}: ليست الصحيحة — الجولة ما زالت مفتوحة!`);
      if (r.already) return m.reply("✅ الجولة حُسمت مسبقًا.");
      let out = `✅ *${name(m)}* حسم الجولة! +${r.gained} نقطة\n💡 ${r.why}`;
      if (r.done) {
        out += `\n\n🏁 *انتهى الدوري!*\n${standingsText(g, g.names || {})}`;
        clearGroupPartySession(chat, "triviaLeague");
      } else out += `\n\n${leagueText(r.next)}`;
      return m.reply(out);
    }
    g = remember(setGroupPartySession(chat, "triviaLeague", createLeague()));
    return m.reply(leagueText(leagueCurrent(g)));
  }

  if (cmd === norm("كلمة_ملغومة")) {
    let g = getGroupPartySession(chat, "wordBomb");
    if (is(sub, "انهاء", "إنهاء")) { clearGroupPartySession(chat, "wordBomb"); return m.reply("💣 أُبطلت الكلمة الملغومة."); }
    if (is(sub, "حالة")) {
      if (!g) return m.reply("لا جولة جارية — ابدأ بـ *.كلمة_ملغومة*");
      const left = Math.max(0, Math.ceil((g.endsAt - Date.now()) / 1000));
      return m.reply(`💣 المقطع «${g.fragment}» · كلمات مقبولة: ${Object.keys(g.used).length} · متبقٍ ${left} ثانية`);
    }
    if (!g || is(sub, "جديدة", "ابدأ") || !input) {
      g = remember(setGroupPartySession(chat, "wordBomb", createWordBomb()));
      return m.reply(`💣 *كلمة ملغومة!* اكتبوا كلمات تحوي «*${g.fragment}*» خلال ٦٠ ثانية — كل كلمة جديدة +٥ نقاط:\n*.كلمة_ملغومة <كلمة>*`);
    }
    remember(g);
    const r = wordBombSubmit(g, player, input);
    if (!r.ok) {
      if (r.done) clearGroupPartySession(chat, "wordBomb");
      return m.reply(`❌ ${r.error}`);
    }
    if (r.already) return m.reply(`♻️ ${r.error} (المقطع «${g.fragment}»)`);
    return m.reply(`✅ *${name(m)}* +${r.gained} · كلمات مقبولة: ${r.count} · متبقٍ ${r.secondsLeft} ثانية 💣`);
  }

  if (cmd === norm("قصة_الإيموجي")) {
    let g = getGroupPartySession(chat, "emojiStory");
    if (is(sub, "انهاء", "إنهاء")) { clearGroupPartySession(chat, "emojiStory"); return m.reply("📖 أُنهيت قصة الإيموجي."); }
    if (!g || is(sub, "جديدة", "ابدأ") || !input) {
      g = remember(setGroupPartySession(chat, "emojiStory", createEmojiStory()));
      return m.reply(`📖 *قصة الإيموجي* ${g.emojis.join(" ")}\nاكتب قصة قصيرة تجمعها كلها:\n*.قصة_الإيموجي <قصتك>*\nثم *.قصة_الإيموجي تصويت* لفتح التصويت.`);
    }
    remember(g);
    if (is(sub, "تصويت")) {
      const r = emojiStoryOpenVote(g);
      if (!r.ok) return m.reply(`❌ ${r.error}`);
      return m.reply([
        "🗳️ *التصويت مفتوح!* صوّت لأفضل قصة (ليست قصتك): *.قصة_الإيموجي صوت <رقم>*",
        ...r.entries.map((e) => `${e.n}. ${g.names?.[e.player] || "لاعب"}: ${e.text}`),
        "> ثم *.قصة_الإيموجي نتيجة*",
      ].join("\n"));
    }
    if (is(sub, "صوت")) {
      const r = emojiStoryVote(g, player, rest);
      if (!r.ok) return m.reply(`❌ ${r.error}`);
      return m.reply(r.already ? "♻️ صوتك مسجل مسبقًا." : `🗳️ سُجّل صوت ${name(m)} (${r.count} صوت حتى الآن)`);
    }
    if (is(sub, "نتيجة")) {
      const r = emojiStoryResult(g);
      if (!r.ok) return m.reply(`❌ ${r.error}`);
      clearGroupPartySession(chat, "emojiStory");
      const rows = r.ranked.map((x, i) => `${i + 1}. ${g.names?.[x.player] || "لاعب"} — ${x.votes} صوت (+${x.points} نقطة)`);
      return m.reply(`📖 *نتيجة قصة الإيموجي*\n${rows.join("\n")}${r.winner ? `\n🏆 الفائز: *${g.names?.[r.winner.player] || "لاعب"}*` : "\nلا أصوات بعد — لا فائز."}`);
    }
    const r = emojiStorySubmit(g, player, input);
    if (!r.ok) return m.reply(`❌ ${r.error}`);
    return m.reply(`📖 ${r.replaced ? "حُدّثت" : "سُجّلت"} قصة ${name(m)} (${r.count} قصة) — افتحوا التصويت بـ *.قصة_الإيموجي تصويت*`);
  }

  if (cmd === norm("خمن_الرسمة")) {
    let g = getGroupPartySession(chat, "drawing");
    if (is(sub, "انهاء", "إنهاء")) { clearGroupPartySession(chat, "drawing"); return m.reply("🎨 أُنهيت الرسمة."); }
    if (!g || is(sub, "جديدة", "ابدأ") || !input) {
      g = remember(setGroupPartySession(chat, "drawing", createDrawing()));
      return m.reply(`🎨 *خمّن الرسمة!* ما هذا؟\n\`\`\`\n${g.art}\n\`\`\`\n*.خمن_الرسمة <تخمينك>*`);
    }
    remember(g);
    const r = drawingGuess(g, player, input);
    if (!r.ok) return m.reply(`❌ ${r.error}`);
    if (!r.right) return m.reply(`❌ ليس هذا (محاولة ${r.attempts})${r.hint ? `\n💡 تلميح: ${r.hint}` : ""}`);
    clearGroupPartySession(chat, "drawing");
    return m.reply(`🎉 *${name(m)}* خمّنها! الجواب: *${r.answer}* · +${r.gained} نقطة\nرسمة جديدة: *.خمن_الرسمة*`);
  }

  return m.reply(LIST);
};

handler.command = ["دوري_الأسئلة", "كلمة_ملغومة", "قصة_الإيموجي", "خمن_الرسمة", "ألعاب_جماعية"];
handler.usage = handler.command;
handler.example = ".ألعاب_جماعية";
handler.category = "games";
handler.desc = "ألعاب جماعية نصية: دوري أسئلة ٥ جولات، كلمة ملغومة بالمقطع، قصة إيموجي مع تصويت، وخمّن الرسمة بالفن النصي — نقاط داخلية بسقف بلا قمار.";
handler.description = handler.desc;
handler.register = true;

export default handler;
