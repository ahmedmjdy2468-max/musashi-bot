/**
 * 🕵️ MUSASHI BOT · modules/games/codenames.js
 * كودنيمز جماعية: .كودنيمز (إنشاء/انضمام/قيادة/بدء/تلميح/تخمين) و.قواعد_كودنيمز
 * مفتاح الألوان يصل القائدين في الخاص فقط — لا يُعرض في المجموعة أبدًا.
 * الجلسة دائمة عبر gameSessions (تبقى بعد إعادة التشغيل)، ونقاط للفائزين.
 */
import {
  TEAMS, TEAM_AR, TEAM_ICON, createLobby, joinTeam, setSpymaster, canStart,
  startGame, giveClue, guess, passTurn, remaining, boardText, boardSvg,
  rulesText, teamOf, isSpymaster, isTimedOut, applyTimeout, normalizeArabic,
} from "../../lib/games/codenames.js";
import { gameSessions } from "../../lib/games/sessionStore.js";
import { svgToPng } from "../../lib/svgImage.js";
import { IDENTITY } from "../../core/theme.js";

const key = (chat) => `codenames:${chat}`;
const store = () => gameSessions();
const load = (chat) => store().get(key(chat));
const save = (chat, s) => store().set(key(chat), s);
const nameOf = (state, jid) => {
  for (const t of TEAMS) {
    const p = state.teams[t].players.find((x) => x.jid === jid);
    if (p) return p.name;
  }
  return "لاعب";
};
const teamLine = (state, t) => {
  const ps = state.teams[t].players;
  const list = ps.length
    ? ps.map((p) => `${p.name}${state.teams[t].spymaster === p.jid ? " 🕵️(قائد)" : ""}`).join("، ")
    : "—";
  return `${TEAM_ICON[t]} *${TEAM_AR[t]}:* ${list}`;
};

async function sendBoard(conn, chat, state, caption) {
  const png = await svgToPng(boardSvg(state), { width: 1000 }).catch(() => null);
  if (png) return conn.sendMessage(chat, { image: png, caption });
  return conn.sendMessage(chat, { text: `${caption}\n\n${boardText(state)}` });
}

async function sendKey(conn, state, team) {
  const jid = state.teams[team].spymaster;
  if (!jid) return false;
  const caption =
    `🕵️ *مفتاحك السري — قائد الفريق ${TEAM_AR[team]}* ${TEAM_ICON[team]}\n` +
    `لا تشاركه مع أحد! كلماتك ملوّنة بلون فريقك، والقاتل ✕.\n` +
    `عند دورك: *.كودنيمز تلميح <كلمة> <عدد>* في المجموعة.`;
  const png = await svgToPng(boardSvg(state, { reveal: true }), { width: 1000 }).catch(() => null);
  try {
    if (png) await conn.sendMessage(jid, { image: png, caption });
    else await conn.sendMessage(jid, { text: `${caption}\n\n${boardText(state, { reveal: true })}` });
    return true;
  } catch { return false; }
}

function statusText(state) {
  if (state.phase === "lobby") {
    return [
      "🕵️ *كودنيمز موساشي — غرفة الانتظار*",
      teamLine(state, "red"), teamLine(state, "blue"),
      "",
      "انضم: *.كودنيمز احمر* أو *.كودنيمز ازرق*",
      "القيادة: *.كودنيمز قائد احمر* / *.كودنيمز قائد ازرق*",
      "البدء: *.كودنيمز بدء* (قائد + مخمّن على الأقل لكل فريق)",
      "القواعد: *.قواعد_كودنيمز*",
    ].join("\n");
  }
  const head = state.phase === "ended"
    ? `🏆 انتهت اللعبة — فاز الفريق ${TEAM_AR[state.winner]} ${TEAM_ICON[state.winner]}`
    : state.clue
      ? `🎯 تلميح ${TEAM_AR[state.turn]}: *«${state.clue.word}» × ${state.clue.count}* · باقي ${state.clue.left} تخمينات — *.كودنيمز خمن <كلمة/رقم>*`
      : `🕵️ دور قائد الفريق ${TEAM_AR[state.turn]} لإعطاء التلميح: *.كودنيمز تلميح <كلمة> <عدد>*`;
  return [
    head,
    `🔴 الأحمر: ${remaining(state, "red")} متبقية · 🔵 الأزرق: ${remaining(state, "blue")} متبقية`,
    teamLine(state, "red"), teamLine(state, "blue"),
  ].join("\n");
}

function awardWinners(state) {
  if (state.awarded || !state.winner) return "";
  state.awarded = true;
  for (const p of state.teams[state.winner].players) {
    const pts = state.teams[state.winner].spymaster === p.jid ? 60 : 50;
    try { store().addScore(p.jid, "codenames", pts, p.name); } catch {}
  }
  return "\n🏆 +50 نقطة لكل لاعب في الفريق الفائز (+60 للقائد) — في صدارة الأركيد.";
}

const handler = async (m, { conn, command, text = "" }) => {
  const cmd = String(command || "");
  if (cmd === "قواعد_كودنيمز") return m.reply(`${rulesText()}\n\n> *${IDENTITY.signature}*`);

  const isGroup = String(m.chat || "").endsWith("@g.us");
  const args = String(text || "").trim().split(/\s+/).filter(Boolean);
  const sub = normalizeArabic(args[0] || "");
  let state = load(m.chat);

  if (!state || sub === "جديد" || sub === "انشاء" || sub === "إنشاء") {
    if (state?.phase === "playing" && sub !== "جديد")
      return m.reply("🕵️ توجد لعبة جارية — *.كودنيمز لوحة* لعرضها، أو *.كودنيمز انهاء* لإلغائها.");
    if (!isGroup && !state)
      return m.reply("🕵️ كودنيمز لعبة مجموعات — العبها في مجموعة مع فريقين.\n" + rulesText());
    state = save(m.chat, createLobby(m.sender, m.pushName));
    if (!args.length || sub === "جديد" || sub === "انشاء")
      return m.reply(statusText(state));
  }

  // مؤقّت اختياري: انتهى وقت التخمين → ينتقل الدور
  if (isTimedOut(state) && !["لوحه", "مفتاحي"].includes(sub)) {
    const was = applyTimeout(state);
    save(m.chat, state);
    await m.reply(`⏰ انتهى وقت تخمين الفريق ${TEAM_AR[was]} — الدور الآن لقائد الفريق ${TEAM_AR[state.turn]}.`);
  }

  const teamArg = (a) => {
    const n = normalizeArabic(a || "");
    if (["احمر", "الاحمر", "red"].includes(n)) return "red";
    if (["ازرق", "الازرق", "blue"].includes(n)) return "blue";
    return null;
  };

  if (!args.length || sub === "حاله" || sub === "لوحه") {
    if (state.phase === "lobby") return m.reply(statusText(state));
    return sendBoard(conn, m.chat, state, statusText(state));
  }

  if (teamArg(args[0])) {
    const r = joinTeam(state, m.sender, m.pushName, teamArg(args[0]));
    if (!r.ok) return m.reply(`❌ ${r.error}`);
    save(m.chat, state);
    return m.reply(`${TEAM_ICON[r.team]} انضممت للفريق ${TEAM_AR[r.team]}!\n${statusText(state)}`);
  }

  if (sub === "قايد") {
    const team = teamArg(args[1]) || teamOf(state, m.sender);
    if (!team) return m.reply("❌ حدّد الفريق: *.كودنيمز قائد احمر* أو *.كودنيمز قائد ازرق*");
    const r = setSpymaster(state, m.sender, team);
    if (!r.ok) return m.reply(`❌ ${r.error}`);
    save(m.chat, state);
    return m.reply(`🕵️ صرت قائد الفريق ${TEAM_AR[team]}! المفتاح السري يصلك في الخاص عند البدء.\n${statusText(state)}`);
  }

  if (sub === "بدء" || sub === "ابدا" || sub === "ابدأ") {
    const r = startGame(state);
    if (!r.ok) return m.reply(`❌ ${r.error}\n${statusText(state)}`);
    state.awarded = false;
    save(m.chat, state);
    const sent = [];
    for (const t of TEAMS) sent.push(await sendKey(conn, state, t));
    await sendBoard(conn, m.chat, state,
      `🕵️ *بدأت كودنيمز!* الفريق البادئ: ${TEAM_AR[state.first]} ${TEAM_ICON[state.first]} (9 كلمات)\n${statusText(state)}`);
    if (sent.includes(false))
      return m.reply("⚠️ تعذّر إرسال المفتاح لأحد القائدين في الخاص — ليكتب *.كودنيمز مفتاحي* هنا وسأعيد إرساله له خاصًا.");
    return;
  }

  if (sub === "مفتاحي") {
    if (!isSpymaster(state, m.sender)) return m.reply("❌ المفتاح للقائدين فقط.");
    if (state.phase === "lobby") return m.reply("❌ اللعبة لم تبدأ بعد.");
    const team = TEAMS.find((t) => state.teams[t].spymaster === m.sender);
    const ok = await sendKey(conn, state, team);
    return m.reply(ok ? "📩 أرسلت مفتاحك في الخاص 🕵️" : "⚠️ تعذّر الإرسال في الخاص — راسل البوت خاصًا أولًا ثم أعد المحاولة.");
  }

  if (sub === "تلميح") {
    const r = giveClue(state, m.sender, args[1], args[2]);
    if (!r.ok) return m.reply(`❌ ${r.error}`);
    save(m.chat, state);
    return sendBoard(conn, m.chat, state, statusText(state));
  }

  if (sub === "خمن" || sub === "تخمين") {
    const r = guess(state, m.sender, args.slice(1).join(" "));
    if (!r.ok) return m.reply(`❌ ${r.error}`);
    const award = r.winner ? awardWinners(state) : "";
    save(m.chat, state);
    const msg = {
      correct: `✅ «${r.word}» صحيحة!${r.winner ? "" : r.turnEnded ? " انتهت تخمينات التلميح — الدور للفريق الآخر." : ` أكملوا: باقي ${r.left} تخمينات.`}`,
      opponent: `😬 «${r.word}» كلمة الخصم! انحسبت له وانتقل الدور.`,
      neutral: `🟨 «${r.word}» محايدة — انتهى الدور.`,
      assassin: `⬛💀 «${r.word}» هي القاتل! خسارة فورية.`,
    }[r.type];
    return sendBoard(conn, m.chat, state, `${msg}\n${statusText(state)}${award}`);
  }

  if (sub === "مرر" || sub === "تمرير") {
    const r = passTurn(state, m.sender);
    if (!r.ok) return m.reply(`❌ ${r.error}`);
    save(m.chat, state);
    return m.reply(`⏭️ مرّرتم الدور — الآن قائد الفريق ${TEAM_AR[state.turn]} يعطي التلميح.`);
  }

  if (sub === "وقت") {
    const n = Number(args[1]);
    if (!Number.isInteger(n) || n < 0 || n > 10) return m.reply("❌ *.كودنيمز وقت 3* (دقائق، 0 للإلغاء، حد أقصى 10)");
    state.timerMin = n;
    save(m.chat, state);
    return m.reply(n ? `⏰ مؤقّت الدور: ${n} دقائق.` : "⏰ أُلغي مؤقّت الدور.");
  }

  if (sub === "اعادة" || sub === "اعاده" || sub === "ريماتش") {
    if (state.phase === "playing") return m.reply("❌ اللعبة جارية — أنهِها أولًا بـ*.كودنيمز انهاء*");
    const r = startGame(state);
    if (!r.ok) return m.reply(`❌ ${r.error}\n${statusText(state)}`);
    state.awarded = false;
    save(m.chat, state);
    for (const t of TEAMS) await sendKey(conn, state, t);
    return sendBoard(conn, m.chat, state, `🔁 *جولة جديدة بنفس الفريقين!* البادئ: ${TEAM_AR[state.first]} ${TEAM_ICON[state.first]}\n${statusText(state)}`);
  }

  if (sub === "انهاء" || sub === "انهاء" || sub === "الغاء") {
    if (state.createdBy !== m.sender && !isSpymaster(state, m.sender))
      return m.reply("❌ الإنهاء لمنشئ اللعبة أو أحد القائدين.");
    store().delete(key(m.chat));
    return m.reply("🕵️ أُنهيت لعبة كودنيمز. *.كودنيمز* لبدء لعبة جديدة.");
  }

  return m.reply("🕵️ أوامر كودنيمز في *.قواعد_كودنيمز*\n" + statusText(state));
};

handler.usage = ["كودنيمز", "قواعد_كودنيمز"];
handler.category = "games";
handler.command = ["كودنيمز", "قواعد_كودنيمز"];
handler.desc = "لعبة كودنيمز جماعية: فريقان وقائدان ولوحة 25 كلمة عربية ومفتاح سري في الخاص";
export default handler;
