/**
 * ألعاب Musashi المباشرة داخل واتساب — clean-room.
 * أزرار/قوائم/استطلاع عند توفرها، ونفس الأوامر النصية دائمًا كبديل.
 */
import { quickReplyButton, sendInteractiveCard, sendSectionMenu } from "../../lib/interactive.js";

const TTL_MS = 5 * 60 * 1000;
const sessions = new Map();
const keyOf = (m, game) => `${m.chat}:${game}:${m.sender}`;
const groupKey = (m, game) => `${m.chat}:${game}:group`;
const norm = (s = "") => String(s).trim().toLowerCase().replace(/[إأآ]/g, "ا").replace(/ة/g, "ه");
const rand = (n, rng = Math.random) => Math.floor(rng() * n);

function get(key) {
  const s = sessions.get(key);
  if (s && Date.now() - s.at > TTL_MS) { sessions.delete(key); return null; }
  return s || null;
}
function set(key, value) { value.at = Date.now(); sessions.set(key, value); return value; }

async function card(m, conn, title, body, buttons) {
  const fallback = `${body}\n\n⌨️ البديل النصي يعمل دائمًا بالأوامر الظاهرة أعلاه.`;
  return sendInteractiveCard(conn, m.chat, {
    title, body, fallbackBody: fallback,
    buttons: buttons.map(([label, id]) => quickReplyButton(label, id)),
  }, m);
}

async function editBoard(m, conn, session, text) {
  if (!session?.boardKey || typeof conn?.sendMessage !== "function") return false;
  try {
    await conn.sendMessage(m.chat, { text, edit: session.boardKey });
    return true;
  } catch { return false; }
}

export const DIRECT_GAMES = [
  ["كنز_الأبواب", "🚪 خمسة طوابق وثلاثة أبواب"],
  ["مبارزة_النرد", "🎲 ارمِ أو ثبّت ضد البوت"],
  ["اتجاه_السهم", "🧭 خمّن الاتجاه وحافظ على السلسلة"],
  ["تصويت_الكنز", "🗳️ تصويت جماعي على باب الكنز"],
];

async function menu(m, conn) {
  const body = ["🎮 *ألعاب مباشرة داخل واتساب*", ...DIRECT_GAMES.map(([c, d], i) => `${i + 1}. *.${c}* — ${d}`)].join("\n");
  const sections = [{ title: "اختر لعبة", rows: DIRECT_GAMES.map(([c, d]) => ({ title: `.${c}`, description: d, id: `.${c}` })) }];
  try {
    return await sendSectionMenu(conn, m.chat, { title: "🎮 ألعاب مباشرة", body, sections }, m);
  } catch {
    return card(m, conn, "🎮 ألعاب مباشرة", body, DIRECT_GAMES.slice(0, 3).map(([c]) => [`🎮 ${c}`, `.${c}`]));
  }
}

async function doors(m, conn, arg, rng) {
  const key = keyOf(m, "doors");
  let s = get(key);
  const pick = Number(arg);
  if (!s || ![1, 2, 3].includes(pick)) {
    s = set(key, { floor: 1, score: 0, trap: 1 + rand(3, rng), boardKey: null });
    const msg = await card(m, conn, "🚪 كنز الأبواب",
      `الطابق *1/5* — اختر بابًا:\n*.كنز_الأبواب 1* أو *2* أو *3*`,
      [["🚪 1", ".كنز_الأبواب 1"], ["🚪 2", ".كنز_الأبواب 2"], ["🚪 3", ".كنز_الأبواب 3"]]);
    s.boardKey = msg?.key || null;
    return msg;
  }
  if (pick === s.trap) {
    sessions.delete(key);
    await editBoard(m, conn, s, `💥 وقعت في فخ الطابق ${s.floor}. النقاط: ${s.score}`);
    return m.reply(`💥 باب ${pick} كان فخًا! انتهت الجولة بنقاط *${s.score}*. ابدأ: *.كنز_الأبواب*`);
  }
  s.score += s.floor * 10;
  if (s.floor === 5) {
    sessions.delete(key);
    await editBoard(m, conn, s, `🏆 وصلت الكنز! النقاط: ${s.score}`);
    return m.reply(`🏆 فتحت باب الكنز! نقاطك *${s.score}*.`);
  }
  s.floor += 1; s.trap = 1 + rand(3, rng); s.at = Date.now();
  await editBoard(m, conn, s, `✅ نجوت! الطابق ${s.floor}/5 · النقاط ${s.score}`);
  const msg = await card(m, conn, "🚪 كنز الأبواب",
    `✅ نجوت! الطابق *${s.floor}/5* · النقاط *${s.score}*\nاختر: *.كنز_الأبواب 1/2/3*`,
    [["🚪 1", ".كنز_الأبواب 1"], ["🚪 2", ".كنز_الأبواب 2"], ["🚪 3", ".كنز_الأبواب 3"]]);
  s.boardKey = msg?.key || s.boardKey;
  return msg;
}

async function dice(m, conn, arg, rng) {
  const key = keyOf(m, "dice");
  let s = get(key);
  const action = norm(arg);
  if (!s || !["رمي", "ارم", "ثبت", "تثبيت"].includes(action)) {
    s = set(key, { total: 0, rolls: 0, bot: 12 + rand(7, rng) });
    return card(m, conn, "🎲 مبارزة النرد",
      `هدف البوت السري بين 12 و18. مجموعك *0*.\n*.مبارزة_النرد رمي* أو *.مبارزة_النرد ثبت*`,
      [["🎲 ارمِ", ".مبارزة_النرد رمي"], ["🛑 ثبّت", ".مبارزة_النرد ثبت"]]);
  }
  if (action === "رمي" || action === "ارم") {
    const roll = 1 + rand(6, rng);
    s.total += roll; s.rolls += 1; s.at = Date.now();
    if (s.total > 21) {
      sessions.delete(key);
      return m.reply(`🎲 رميت *${roll}* فصار مجموعك *${s.total}* وتجاوزت 21 — خسرت.`);
    }
    return card(m, conn, "🎲 مبارزة النرد",
      `🎲 رميت *${roll}* · مجموعك *${s.total}* · رميات ${s.rolls}\n*.مبارزة_النرد رمي* أو *.مبارزة_النرد ثبت*`,
      [["🎲 ارمِ", ".مبارزة_النرد رمي"], ["🛑 ثبّت", ".مبارزة_النرد ثبت"]]);
  }
  sessions.delete(key);
  const result = s.total > s.bot ? "🏆 فزت" : s.total === s.bot ? "🤝 تعادل" : "💀 خسرت";
  return m.reply(`${result}! مجموعك *${s.total}* ضد البوت *${s.bot}*.`);
}

async function arrow(m, conn, arg, rng) {
  const dirs = [["يمين", "➡️"], ["يسار", "⬅️"], ["فوق", "⬆️"]];
  const key = keyOf(m, "arrow");
  let s = get(key);
  const pick = dirs.findIndex(([name]) => norm(arg) === norm(name));
  if (!s || pick < 0) {
    s = set(key, { streak: 0, answer: rand(3, rng) });
    return card(m, conn, "🧭 اتجاه السهم",
      "خمّن اتجاه السهم المخفي:\n*.اتجاه_السهم يمين/يسار/فوق*",
      dirs.map(([name, icon]) => [`${icon} ${name}`, `.اتجاه_السهم ${name}`]));
  }
  if (pick !== s.answer) {
    const streak = s.streak;
    sessions.delete(key);
    return m.reply(`❌ كان الاتجاه ${dirs[s.answer][1]} *${dirs[s.answer][0]}*. سلسلتك: *${streak}*.`);
  }
  s.streak += 1; s.answer = rand(3, rng); s.at = Date.now();
  return card(m, conn, "🧭 اتجاه السهم",
    `✅ صحيح! السلسلة *${s.streak}*. خمّن التالي:\n*.اتجاه_السهم يمين/يسار/فوق*`,
    dirs.map(([name, icon]) => [`${icon} ${name}`, `.اتجاه_السهم ${name}`]));
}

async function vote(m, conn, arg, rng) {
  const key = groupKey(m, "vote");
  let s = get(key);
  const pick = Number(arg);
  if (!s || ![1, 2, 3].includes(pick)) {
    s = set(key, { treasure: 1 + rand(3, rng), votes: new Map() });
    try {
      await conn.sendMessage(m.chat, {
        poll: { name: "🗳️ أي باب يخفي الكنز؟", values: ["🚪 الباب 1", "🚪 الباب 2", "🚪 الباب 3"], selectableCount: 1 },
      });
    } catch {}
    return card(m, conn, "🗳️ تصويت الكنز",
      "صوّت بزر أو نصًا: *.تصويت_الكنز 1/2/3*\nعند اكتمال 3 أصوات يُفتح الباب.",
      [["🚪 1", ".تصويت_الكنز 1"], ["🚪 2", ".تصويت_الكنز 2"], ["🚪 3", ".تصويت_الكنز 3"]]);
  }
  if (s.votes.has(m.sender)) return m.reply("🗳️ صوتك مسجل مسبقًا.");
  s.votes.set(m.sender, pick); s.at = Date.now();
  if (s.votes.size < 3) return m.reply(`🗳️ سُجّل صوتك للباب ${pick} (${s.votes.size}/3).`);
  const counts = [0, 0, 0];
  for (const v of s.votes.values()) counts[v - 1] += 1;
  const chosen = counts.indexOf(Math.max(...counts)) + 1;
  sessions.delete(key);
  return m.reply(chosen === s.treasure
    ? `🏆 اختارت المجموعة الباب ${chosen} ووجدت الكنز! الأصوات: ${counts.join(" · ")}`
    : `💥 اختارت المجموعة الباب ${chosen}، لكن الكنز كان خلف ${s.treasure}. الأصوات: ${counts.join(" · ")}`);
}

export function resetDirectGames() { sessions.clear(); }

async function handler(m, { command, args = [], conn, rng = Math.random }) {
  const arg = args[0] || "";
  if (command === "العاب_مباشرة" || command === "ألعاب_مباشرة") return menu(m, conn);
  if (command === "كنز_الأبواب") return doors(m, conn, arg, rng);
  if (command === "مبارزة_النرد") return dice(m, conn, arg, rng);
  if (command === "اتجاه_السهم") return arrow(m, conn, arg, rng);
  if (command === "تصويت_الكنز") return vote(m, conn, arg, rng);
  return menu(m, conn);
}

handler.usage = ["العاب_مباشرة", "كنز_الأبواب", "مبارزة_النرد", "اتجاه_السهم", "تصويت_الكنز"];
handler.category = "games";
handler.command = handler.usage;
handler.desc = "ألعاب عربية مباشرة داخل واتساب بالأزرار والقوائم والتصويت مع بديل نصي";
export default handler;
