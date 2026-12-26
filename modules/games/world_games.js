/**
 * 🔱 MUSASHI BOT · modules/games/world_games.js
 * ألعاب جماعية مشهورة في بوتات واتساب العربية والأجنبية، بكود أصلي نظيف
 * (أفكار وظيفية فقط من Knight Bot / FMA WAbot / SYNTHET / TheMystic-Bot-MD):
 *   .مشنقة [فئة]        خمّن الكلمة حرفاً حرفاً (اكتب الحرف مباشرة)
 *   .سفن                حرب سفن ضد موساشي على لوحة 6×6 (.سفن ج4)
 *   .مافيا              مافيا جماعية: انضمام/بدء/تصويت، أدوار سرية بالخاص
 *   .اونو               بطاقات موساشي ضد البوت أو جماعياً (يدك بالخاص)
 *   .خمن_ايموجي         خمّن العبارة من الإيموجي
 *   .عاصمة              خمّن عاصمة الدولة
 *   .قنبلة              مرّر القنبلة قبل ما تنفجر (جماعية)
 *   .العاب_العالم       قائمة الألعاب الجديدة
 * بلا قمار وبلا رهان: مكافآت مون صغيرة ثابتة بسقف grantReward وحدث فريد.
 */
import crypto from "node:crypto";
import { IDENTITY } from "../../core/theme.js";
import { normalizeArabic } from "../../core/normalizeArabic.js";
import { grantReward, formatRewardBadges } from "../../core/samurai.js";
import { recordGameResult } from "../../core/gamestats.js";
import { recordQuestProgress } from "../../core/quests.js";

const rand = (n) => crypto.randomInt(n);
const pick = (arr) => arr[rand(arr.length)];
export const norm = (s) => normalizeArabic(String(s || "")).replace(/[ً-ٰٟ]/g, "").replace(/\s+/g, " ").trim();
const mention = (jid) => `@${String(jid).split("@")[0]}`;
const box = (title, lines) => [`╭─┈─┈─⟞ ${title} ⟝─┈─┈─╮`, ...lines.map((l) => `┃ ${l}`), `╰─┈─┈─⟞ ⚔️ ⟝─┈─┈─╯`, `> *${IDENTITY.signature}*`].join("\n");

function store() { global.worldGames ??= {}; return global.worldGames; }
function setGame(chat, kind, game, timeoutMs, onTimeout) {
  const s = store(); const key = `${chat}:${kind}`;
  if (s[key]?.timer) clearTimeout(s[key].timer);
  game.id = crypto.randomUUID(); game.kind = kind; game.chat = chat; game.startedAt = Date.now();
  if (timeoutMs) { game.timer = setTimeout(() => { if (store()[key] === game) { delete store()[key]; onTimeout?.(game); } }, timeoutMs); game.timer.unref?.(); }
  s[key] = game; return game;
}
function getGame(chat, kind) { return store()[`${chat}:${kind}`] || null; }
function endGame(chat, kind) { const s = store(); const g = s[`${chat}:${kind}`]; if (g?.timer) clearTimeout(g.timer); delete s[`${chat}:${kind}`]; return g; }
function reward(chat, jid, kind, xp, mon) {
  try {
    const g = grantReward(jid, { xp, cookies: mon, isGameWin: true, source: `game:${kind}`, eventId: `${kind}:${chat}:${jid}:${Date.now()}` });
    recordQuestProgress(jid, "game", 1); recordGameResult(chat, jid, kind);
    return ` (+${g.xpAdded} XP · 🪙 +${g.cookiesAdded} مون${formatRewardBadges(g)})`;
  } catch { return ""; }
}

/* ---------------- المشنقة ---------------- */
export const HANGMAN_WORDS = {
  حيوانات: ["أسد", "نمر", "فيل", "زرافة", "تمساح", "بطريق", "كنغر", "ذئب", "صقر", "حوت"],
  فواكه: ["تفاح", "موز", "عنب", "مانجو", "بطيخ", "فراولة", "أناناس", "ليمون", "خوخ", "رمان"],
  دول: ["عمان", "اليمن", "مصر", "اليابان", "المغرب", "السعودية", "الأردن", "الكويت", "قطر", "تونس"],
  رياضة: ["كرة", "سباحة", "ملاكمة", "تنس", "جري", "شطرنج", "كاراتيه", "رماية", "تزلج", "مصارعة"],
  طبيعة: ["جبل", "بحر", "نهر", "صحراء", "غابة", "بركان", "شلال", "قمر", "نجم", "مطر"],
};
export function hangmanMask(word, guessed) {
  return [...word].map((ch) => (ch === " " ? " " : guessed.has(norm(ch)) ? ch : "⬜")).join(" ");
}
export function hangmanGuess(game, letter) {
  const l = norm(letter).replace(/[^ء-ي]/g, "");
  if (l.length !== 1) return { ok: false, reason: "letter" };
  if (game.guessed.has(l)) return { ok: false, reason: "repeat" };
  game.guessed.add(l);
  const hit = [...game.word].some((ch) => norm(ch) === l);
  if (!hit) game.wrong += 1;
  const won = [...game.word].every((ch) => ch === " " || game.guessed.has(norm(ch)));
  return { ok: true, hit, won, lost: game.wrong >= 6 };
}
const GALLOWS = ["😀", "😐", "😟", "😨", "😱", "💀", "☠️"];

/* ---------------- حرب السفن ---------------- */
export const SHIP_COLS = ["أ", "ب", "ج", "د", "هـ", "و"];
export function placeShips(size = 6, lengths = [3, 2, 2], rng = rand) {
  const cells = new Set(); const ships = [];
  for (const len of lengths) {
    for (let tries = 0; tries < 200; tries++) {
      const horiz = rng(2) === 0; const r = rng(size); const c = rng(size);
      const pts = Array.from({ length: len }, (_, i) => [horiz ? r : r + i, horiz ? c + i : c]);
      if (pts.some(([y, x]) => y >= size || x >= size || cells.has(`${y},${x}`))) continue;
      pts.forEach(([y, x]) => cells.add(`${y},${x}`)); ships.push(pts); break;
    }
  }
  return { cells, ships };
}
export function parseCoord(text, size = 6) {
  const t = norm(text).replace(/\s/g, "");
  const m = t.match(/^([ابجدهو])([1-6])$/) || t.match(/^([1-6])([ابجدهو])$/);
  if (!m) return null;
  const letter = /[ابجدهو]/.test(m[1]) ? m[1] : m[2];
  const num = /[1-6]/.test(m[1]) ? m[1] : m[2];
  const col = "ابجدهو".indexOf(letter); const row = Number(num) - 1;
  if (col < 0 || col >= size || row < 0 || row >= size) return null;
  return [row, col];
}
export function shipBoard(shots, ships, reveal = false) {
  const shipCells = new Set(ships.flatMap((s) => s.map(([y, x]) => `${y},${x}`)));
  const lines = [`⬛ ${SHIP_COLS.map((c) => `${c} `).join("")}`];
  for (let y = 0; y < 6; y++) {
    let row = `${y + 1} `;
    for (let x = 0; x < 6; x++) {
      const k = `${y},${x}`;
      row += shots.has(k) ? (shipCells.has(k) ? "💥" : "🌊") : reveal && shipCells.has(k) ? "🚢" : "⬜";
    }
    lines.push(row);
  }
  return lines.join("\n");
}

/* ---------------- خمن الإيموجي والعواصم ---------------- */
export const EMOJI_PHRASES = [
  ["🦁👑", "الأسد الملك"], ["🕷️🧑", "الرجل العنكبوت"], ["🦇🧑", "باتمان"], ["🚢🧊", "تايتانيك"],
  ["🐼🥋", "كونغ فو باندا"], ["🧙⚡", "هاري بوتر"], ["🐠🔍", "نيمو"], ["🚀🌕", "رحلة إلى القمر"],
  ["🍕🇮🇹", "بيتزا إيطالية"], ["⚽🏆", "كأس العالم"], ["🐪🏜️", "سفينة الصحراء"], ["🦅🇺🇸", "النسر الأمريكي"],
  ["🍯🐻", "ويني الدب"], ["❄️👸", "ملكة الثلج"], ["🦖🌋", "الديناصور"], ["🎸🎤", "نجم الروك"],
];
export const CAPITALS = [
  ["عُمان", "مسقط"], ["اليمن", "صنعاء"], ["السعودية", "الرياض"], ["مصر", "القاهرة"], ["اليابان", "طوكيو"],
  ["فرنسا", "باريس"], ["إيطاليا", "روما"], ["إسبانيا", "مدريد"], ["ألمانيا", "برلين"], ["بريطانيا", "لندن"],
  ["تركيا", "أنقرة"], ["إيران", "طهران"], ["العراق", "بغداد"], ["الأردن", "عمان"], ["المغرب", "الرباط"],
  ["الجزائر", "الجزائر"], ["تونس", "تونس"], ["قطر", "الدوحة"], ["الكويت", "الكويت"], ["الإمارات", "أبوظبي"],
  ["كندا", "أوتاوا"], ["أستراليا", "كانبرا"], ["البرازيل", "برازيليا"], ["الهند", "نيودلهي"], ["الصين", "بكين"],
];

/* ---------------- بطاقات موساشي (أونو) ---------------- */
export const CARD_COLORS = ["أحمر", "أزرق", "أخضر", "أصفر"];
const COLOR_EMOJI = { "أحمر": "🟥", "أزرق": "🟦", "أخضر": "🟩", "أصفر": "🟨", "برية": "🌈" };
export function buildDeck() {
  const deck = [];
  for (const color of CARD_COLORS) {
    for (let n = 0; n <= 9; n++) deck.push({ color, value: String(n) });
    for (const v of ["تخطي", "عكس", "اسحب2"]) deck.push({ color, value: v });
  }
  for (let i = 0; i < 4; i++) deck.push({ color: "برية", value: "برية" });
  for (let i = deck.length - 1; i > 0; i--) { const j = rand(i + 1); [deck[i], deck[j]] = [deck[j], deck[i]]; }
  return deck;
}
export const cardText = (c) => `${COLOR_EMOJI[c.color] || ""} ${c.color} ${c.value}`;
export function canPlay(card, top, activeColor) {
  return card.color === "برية" || card.color === activeColor || card.value === top.value;
}
export function parseCard(text) {
  const t = norm(text);
  if (t.includes("بري")) return { color: "برية", value: "برية" };
  const color = CARD_COLORS.find((c) => t.includes(norm(c)));
  if (!color) return null;
  const value = ["تخطي", "عكس", "اسحب2"].find((v) => t.includes(norm(v))) || (t.match(/[0-9]/) || [])[0];
  return value ? { color, value } : null;
}

/* ---------------- المافيا ---------------- */
export function assignRoles(players, rng = rand) {
  const idx = players.map((_, i) => i);
  for (let i = idx.length - 1; i > 0; i--) { const j = rng(i + 1); [idx[i], idx[j]] = [idx[j], idx[i]]; }
  const roles = {};
  players.forEach((p) => { roles[p] = "مواطن"; });
  roles[players[idx[0]]] = "مافيا";
  if (players.length >= 6) roles[players[idx[1]]] = "طبيب";
  if (players.length >= 7) roles[players[idx[2]]] = "محقق";
  return roles;
}
export function mafiaWinner(game) {
  const alive = game.players.filter((p) => game.alive.has(p));
  const mafia = alive.filter((p) => game.roles[p] === "مافيا").length;
  if (mafia === 0) return "المواطنون";
  if (mafia >= alive.length - mafia) return "المافيا";
  return null;
}

/* ---------------- المعالج ---------------- */
async function send(conn, chat, text, mentions) {
  return conn.sendMessage(chat, mentions?.length ? { text, mentions } : { text }).catch(() => {});
}

const handler = async (m, { conn, command, text = "" }) => {
  const input = String(text || "").trim();
  const sub = norm(input.split(/\s+/)[0] || "");
  const rest = input.split(/\s+/).slice(1).join(" ");

  if (command === "العاب_العالم") {
    return m.reply(box("🎮 ألعاب العالم في موساشي", [
      "🪢 *.مشنقة* — خمّن الكلمة حرفاً حرفاً",
      "🚢 *.سفن* — حرب سفن ضد موساشي (.سفن ج4)",
      "🕵️ *.مافيا* — مافيا جماعية بأدوار سرية",
      "🃏 *.اونو* — بطاقات موساشي ضد البوت أو جماعياً",
      "😀 *.خمن_ايموجي* — خمّن العبارة من الإيموجي",
      "🏛️ *.عاصمة* — خمّن عاصمة الدولة",
      "💣 *.قنبلة* — مرّر القنبلة قبل الانفجار",
      "وألعابك القديمة: .اكس .كونكت .شطرنج .كودنيمز .مركز_الألعاب",
    ]));
  }

  /* المشنقة */
  if (command === "مشنقة") {
    let game = getGame(m.chat, "hangman");
    if (sub === "انهاء" || sub === "إنهاء") { endGame(m.chat, "hangman"); return m.reply("🪢 أُنهيت لعبة المشنقة."); }
    if (!game || sub === "جديدة" || HANGMAN_WORDS[input]) {
      const category = HANGMAN_WORDS[input] ? input : pick(Object.keys(HANGMAN_WORDS));
      game = setGame(m.chat, "hangman", { word: pick(HANGMAN_WORDS[category]), category, guessed: new Set(), wrong: 0 },
        5 * 60_000, async (g) => send(conn, m.chat, `⏰ انتهى وقت المشنقة! الكلمة كانت: *${g.word}*`));
      return m.reply(box("🪢 المشنقة", [`الفئة: *${category}*`, hangmanMask(game.word, game.guessed), "اكتب حرفاً واحداً مباشرة، أو *.مشنقة <حرف>*", "6 أخطاء وتخسر!"]));
    }
    const letter = input.replace(/\s/g, "");
    if (!letter) return m.reply(box("🪢 المشنقة", [`الفئة: *${game.category}*`, hangmanMask(game.word, game.guessed), `${GALLOWS[game.wrong]} أخطاء: ${game.wrong}/6`]));
    return guessHangman(m, conn, game, letter);
  }

  /* السفن */
  if (command === "سفن" || command === "حرب_سفن") {
    let game = getGame(m.chat, "ships");
    if (sub === "انهاء") { endGame(m.chat, "ships"); return m.reply("🚢 أُنهيت حرب السفن."); }
    if (!game || sub === "جديدة") {
      game = setGame(m.chat, "ships", {
        player: m.sender, botFleet: placeShips(), myFleet: placeShips(),
        myShots: new Set(), botShots: new Set(),
      }, 10 * 60_000, async () => send(conn, m.chat, "⏰ انتهى وقت حرب السفن!"));
      return m.reply(box("🚢 حرب السفن ضد موساشي", [
        "عندك 3 سفن مخفية، وموساشي عنده 3. أغرق سفنه أولاً!",
        shipBoard(game.myShots, game.botFleet.ships),
        "أطلق بـ *.سفن ج4* (حرف أ-و + رقم 1-6)",
      ]));
    }
    if (game.player !== m.sender) return m.reply("🚢 هذه المعركة للاعب آخر. اكتب *.سفن جديدة* لبدء معركتك.");
    const coord = parseCoord(input);
    if (!coord) return m.reply("🚢 اكتب إحداثية صحيحة مثل *.سفن ج4*");
    const key = coord.join(",");
    if (game.myShots.has(key)) return m.reply("🚢 أطلقت هنا من قبل! اختر مكاناً آخر.");
    game.myShots.add(key);
    const hit = game.botFleet.cells.has(key);
    const botSunk = [...game.botFleet.cells].every((c) => game.myShots.has(c));
    if (botSunk) {
      endGame(m.chat, "ships");
      return m.reply(box("🏆 انتصرت في حرب السفن!", [shipBoard(game.myShots, game.botFleet.ships, true), `أغرقت كل سفن موساشي!${reward(m.chat, m.sender, "ships", 300, 15)}`]));
    }
    let botKey; do { botKey = `${rand(6)},${rand(6)}`; } while (game.botShots.has(botKey));
    game.botShots.add(botKey);
    const botHit = game.myFleet.cells.has(botKey);
    const mySunk = [...game.myFleet.cells].every((c) => game.botShots.has(c));
    if (mySunk) {
      endGame(m.chat, "ships");
      return m.reply(box("💀 غرقت سفنك!", [shipBoard(game.myShots, game.botFleet.ships, true), "موساشي أغرق كل سفنك. اكتب *.سفن جديدة* للانتقام!"]));
    }
    return m.reply(box("🚢 حرب السفن", [
      hit ? "💥 إصابة مباشرة!" : "🌊 أخطأت، ماء فقط.",
      botHit ? "🔥 موساشي أصاب سفينتك!" : "🛡️ موساشي أخطأ سفنك.",
      shipBoard(game.myShots, game.botFleet.ships),
      `إصاباتك: ${[...game.botFleet.cells].filter((c) => game.myShots.has(c)).length}/7 · إصابات موساشي: ${[...game.myFleet.cells].filter((c) => game.botShots.has(c)).length}/7`,
    ]));
  }

  /* خمن الإيموجي + العاصمة */
  if (command === "خمن_ايموجي" || command === "عاصمة") {
    const kind = command === "عاصمة" ? "capital" : "emoji";
    let game = getGame(m.chat, kind);
    if (sub === "انهاء") { endGame(m.chat, kind); return m.reply("أُنهيت اللعبة."); }
    if (!game || sub === "جديدة" || !input) {
      const [prompt, answer] = kind === "capital" ? pick(CAPITALS) : pick(EMOJI_PHRASES);
      game = setGame(m.chat, kind, { answer, prompt }, 90_000,
        async (g) => send(conn, m.chat, `⏰ انتهى الوقت! الإجابة: *${g.answer}*`));
      return m.reply(kind === "capital"
        ? box("🏛️ خمّن العاصمة", [`ما عاصمة *${prompt}*؟`, "اكتب الجواب مباشرة أو *.عاصمة <جواب>*"])
        : box("😀 خمّن الإيموجي", [prompt, "اكتب العبارة مباشرة أو *.خمن_ايموجي <جواب>*"]));
    }
    return answerQuiz(m, conn, game, kind, input);
  }

  /* القنبلة */
  if (command === "قنبلة") {
    if (!m.isGroup) return m.reply("💣 لعبة القنبلة للمجموعات فقط!");
    let game = getGame(m.chat, "bomb");
    if (sub === "انهاء") { endGame(m.chat, "bomb"); return m.reply("💣 أُبطلت القنبلة."); }
    if (!game) {
      const fuse = 30_000 + rand(60_000);
      game = setGame(m.chat, "bomb", { holder: m.sender, passes: 0 }, fuse, async (g) => {
        await send(conn, m.chat, `💥 انفجرت القنبلة عند ${mention(g.holder)} بعد ${g.passes} تمريرة!`, [g.holder]);
      });
      return conn.sendMessage(m.chat, { text: `💣 القنبلة عند ${mention(m.sender)}! مرّرها بسرعة بـ *.قنبلة @عضو* قبل ما تنفجر (30-90 ثانية)`, mentions: [m.sender] });
    }
    if (game.holder !== m.sender) return m.reply(`💣 القنبلة عند ${mention(game.holder)}، مو عندك!`, );
    const target = (m.mentionedJid || [])[0];
    if (!target || target === m.sender) return m.reply("💣 مرّرها لعضو آخر: *.قنبلة @عضو*");
    game.holder = target; game.passes += 1;
    if (game.passes >= 10) {
      const winner = m.sender; endGame(m.chat, "bomb");
      return conn.sendMessage(m.chat, { text: `🏆 10 تمريرات! نجوتوا من القنبلة، وآخر ممرّر ${mention(winner)} يفوز${reward(m.chat, winner, "bomb", 200, 10)}`, mentions: [winner] });
    }
    return conn.sendMessage(m.chat, { text: `💣 القنبلة صارت عند ${mention(target)}! (${game.passes}/10 تمريرات)`, mentions: [target] });
  }

  /* الأونو */
  if (command === "اونو" || command === "أونو" || command === "بطاقات_موساشي") return unoHandler(m, conn, input, sub, rest);

  /* المافيا */
  if (command === "مافيا") return mafiaHandler(m, conn, input, sub, rest);
};

async function guessHangman(m, conn, game, letter) {
  const r = hangmanGuess(game, letter);
  if (!r.ok) return m.reply(r.reason === "repeat" ? "🪢 جرّبت هذا الحرف من قبل!" : "🪢 اكتب حرفاً عربياً واحداً.");
  if (r.won) {
    endGame(m.chat, "hangman");
    return conn.sendMessage(m.chat, { text: `🎉 ${mention(m.sender)} خمّن الكلمة: *${game.word}*${reward(m.chat, m.sender, "hangman", 200, 10)}`, mentions: [m.sender] });
  }
  if (r.lost) {
    endGame(m.chat, "hangman");
    return m.reply(box("☠️ خسرتوا المشنقة", [`الكلمة كانت: *${game.word}*`, "اكتب *.مشنقة* للعب من جديد"]));
  }
  return m.reply(box("🪢 المشنقة", [
    r.hit ? `✅ الحرف «${norm(letter)}» موجود!` : `❌ الحرف «${norm(letter)}» غير موجود.`,
    hangmanMask(game.word, game.guessed),
    `${GALLOWS[game.wrong]} أخطاء: ${game.wrong}/6 · جرّبتوا: ${[...game.guessed].join(" ")}`,
  ]));
}

async function answerQuiz(m, conn, game, kind, input) {
  if (norm(input) === norm(game.answer) || norm(input).includes(norm(game.answer))) {
    endGame(m.chat, kind);
    return conn.sendMessage(m.chat, {
      text: `🎉 ${mention(m.sender)} جاوب صح: *${game.answer}*${reward(m.chat, m.sender, kind, 150, 8)}`,
      mentions: [m.sender],
    });
  }
  return m.reply("❌ مو هي، جرّب مرة ثانية!");
}

/* ---------------- أونو ---------------- */
function unoStateText(game) {
  const turn = game.players[game.turn];
  return [
    `🃏 البطاقة العليا: *${cardText(game.top)}* · اللون الحالي: *${game.activeColor}*`,
    `🎯 دور: ${turn === "bot" ? "موساشي 🤖" : mention(turn)}`,
    game.players.map((p) => `${p === "bot" ? "🤖 موساشي" : mention(p)}: ${game.hands[p].length} بطاقة`).join(" · "),
  ];
}
function unoAdvance(game, steps = 1) {
  game.turn = ((game.turn + game.direction * steps) % game.players.length + game.players.length) % game.players.length;
}
function unoDraw(game, player, n = 1) {
  for (let i = 0; i < n; i++) {
    if (!game.deck.length) { game.deck = buildDeck(); }
    game.hands[player].push(game.deck.pop());
  }
}
function unoApply(game, card, chosenColor) {
  game.top = card;
  game.activeColor = card.color === "برية" ? (chosenColor || pick(CARD_COLORS)) : card.color;
  if (card.value === "عكس") game.direction *= -1;
  if (card.value === "تخطي") unoAdvance(game, 2);
  else if (card.value === "اسحب2") { unoAdvance(game, 1); unoDraw(game, game.players[game.turn], 2); unoAdvance(game, 1); }
  else unoAdvance(game, 1);
}
async function unoSendHand(conn, game, player) {
  if (player === "bot") return;
  await send(conn, player, `🃏 يدك في بطاقات موساشي:\n${game.hands[player].map(cardText).join(" · ")}\nالعب في المجموعة بـ *.اونو العب أحمر 5* أو *.اونو اسحب*`);
}
async function unoBotTurn(m, conn, game) {
  while (game.players[game.turn] === "bot") {
    const hand = game.hands.bot;
    const idx = hand.findIndex((c) => canPlay(c, game.top, game.activeColor));
    if (idx === -1) { unoDraw(game, "bot"); unoAdvance(game, 1); await send(conn, m.chat, "🤖 موساشي سحب بطاقة ومرّر الدور."); break; }
    const [card] = hand.splice(idx, 1);
    if (!hand.length) { endGame(m.chat, "uno"); await send(conn, m.chat, `🤖 موساشي لعب ${cardText(card)} وخلّص بطاقاته وفاز! اكتب *.اونو* للانتقام.`); return; }
    unoApply(game, card);
    await send(conn, m.chat, box("🃏 بطاقات موساشي", [`🤖 موساشي لعب: *${cardText(card)}*`, ...unoStateText(game)]), game.players.filter((p) => p !== "bot"));
  }
}
async function unoHandler(m, conn, input, sub, rest) {
  let game = getGame(m.chat, "uno");
  if (sub === "انهاء") { endGame(m.chat, "uno"); return m.reply("🃏 أُنهيت لعبة البطاقات."); }
  if (sub === "انضمام") {
    if (!game || game.phase !== "waiting") return m.reply("🃏 ما فيه لعبة تنتظر. اكتب *.اونو جماعي* لفتح لعبة جماعية.");
    if (game.players.includes(m.sender)) return m.reply("🃏 أنت منضم أصلاً!");
    if (game.players.length >= 6) return m.reply("🃏 اللعبة ممتلئة (6 لاعبين).");
    game.players.push(m.sender);
    return conn.sendMessage(m.chat, { text: `🃏 انضم ${mention(m.sender)}! اللاعبون: ${game.players.length} — اكتبوا *.اونو بدء* للبدء`, mentions: [m.sender] });
  }
  if (sub === "جماعي") {
    if (!m.isGroup) return m.reply("🃏 الجماعي للمجموعات. في الخاص اكتب *.اونو* ضد موساشي.");
    game = setGame(m.chat, "uno", { phase: "waiting", players: [m.sender], hands: {}, deck: [], top: null, activeColor: null, turn: 0, direction: 1 },
      3 * 60_000, async () => send(conn, m.chat, "⏰ أُلغيت لعبة البطاقات لعدم البدء."));
    return m.reply("🃏 لعبة بطاقات جماعية! اكتبوا *.اونو انضمام* (2-6 لاعبين) ثم *.اونو بدء*");
  }
  if (sub === "بدء") {
    if (!game || game.phase !== "waiting") return m.reply("🃏 افتح لعبة أولاً بـ *.اونو جماعي*");
    if (game.players.length < 2) return m.reply("🃏 تحتاج لاعبين على الأقل.");
    game.phase = "playing"; game.deck = buildDeck();
    for (const p of game.players) { game.hands[p] = game.deck.splice(0, 7); }
    do { game.top = game.deck.pop(); } while (game.top.color === "برية");
    game.activeColor = game.top.color;
    for (const p of game.players) await unoSendHand(conn, game, p);
    return conn.sendMessage(m.chat, { text: box("🃏 بدأت بطاقات موساشي!", [...unoStateText(game), "يدك وصلتك بالخاص. العب: *.اونو العب أحمر 5*"]), mentions: game.players });
  }
  if (!game || sub === "جديدة") {
    game = setGame(m.chat, "uno", { phase: "playing", players: [m.sender, "bot"], hands: {}, deck: buildDeck(), top: null, activeColor: null, turn: 0, direction: 1 },
      10 * 60_000, async () => send(conn, m.chat, "⏰ انتهى وقت البطاقات!"));
    game.hands[m.sender] = game.deck.splice(0, 7); game.hands.bot = game.deck.splice(0, 7);
    do { game.top = game.deck.pop(); } while (game.top.color === "برية");
    game.activeColor = game.top.color;
    return m.reply(box("🃏 بطاقات موساشي ضد البوت", [
      ...unoStateText(game),
      `يدك: ${game.hands[m.sender].map(cardText).join(" · ")}`,
      "العب: *.اونو العب أحمر 5* · اسحب: *.اونو اسحب*",
    ]));
  }
  if (sub === "يدي") { await unoSendHand(conn, game, m.sender); return m.reply("🃏 أرسلت يدك بالخاص."); }
  if (game.phase !== "playing") return m.reply("🃏 اللعبة ما بدأت بعد.");
  if (game.players[game.turn] !== m.sender) return m.reply(`🃏 مو دورك! دور ${mention(game.players[game.turn])}`);
  if (sub === "اسحب") {
    unoDraw(game, m.sender); unoAdvance(game, 1);
    await m.reply(box("🃏 سحبت بطاقة", [`يدك: ${game.hands[m.sender].map(cardText).join(" · ")}`, ...unoStateText(game)]));
    return unoBotTurn(m, conn, game);
  }
  if (sub === "العب") {
    const card = parseCard(rest);
    if (!card) return m.reply("🃏 اكتب البطاقة مثل *.اونو العب أحمر 5* أو *.اونو العب برية أخضر*");
    const hand = game.hands[m.sender];
    const idx = hand.findIndex((c) => c.color === card.color && c.value === card.value);
    if (idx === -1) return m.reply(`🃏 ما عندك ${cardText(card)}! يدك: ${hand.map(cardText).join(" · ")}`);
    if (!canPlay(card, game.top, game.activeColor)) return m.reply(`🃏 ما تقدر تلعبها على ${cardText(game.top)} (اللون الحالي ${game.activeColor}).`);
    hand.splice(idx, 1);
    if (!hand.length) {
      endGame(m.chat, "uno");
      return conn.sendMessage(m.chat, { text: `🏆 ${mention(m.sender)} خلّص بطاقاته وفاز ببطاقات موساشي!${reward(m.chat, m.sender, "uno", 300, 15)}`, mentions: [m.sender] });
    }
    const chosen = CARD_COLORS.find((c) => norm(rest).includes(norm(c)));
    unoApply(game, card, chosen);
    await conn.sendMessage(m.chat, { text: box("🃏 بطاقات موساشي", [`${mention(m.sender)} لعب: *${cardText(card)}*`, ...unoStateText(game)]), mentions: game.players.filter((p) => p !== "bot") });
    return unoBotTurn(m, conn, game);
  }
  return m.reply(box("🃏 بطاقات موساشي", [...unoStateText(game), "العب: *.اونو العب أحمر 5* · *.اونو اسحب* · *.اونو يدي*"]));
}

/* ---------------- مافيا ---------------- */
function mafiaList(game) {
  return game.players.map((p, i) => `${i + 1}. ${mention(p)}${game.alive.has(p) ? "" : " 💀"}`).join("\n");
}
async function mafiaCheckEnd(m, conn, game) {
  const winner = mafiaWinner(game);
  if (!winner) return false;
  endGame(m.chat, "mafia");
  const mafia = game.players.filter((p) => game.roles[p] === "مافيا");
  await conn.sendMessage(m.chat, {
    text: box("🕵️ انتهت المافيا!", [`🏆 الفائز: *${winner}*`, `المافيا كانت: ${mafia.map(mention).join(" ")}`, mafiaList(game)]),
    mentions: game.players,
  });
  for (const p of game.players) if ((winner === "المافيا") === (game.roles[p] === "مافيا")) reward(m.chat, p, "mafia", 250, 12);
  return true;
}
async function mafiaNight(m, conn, game) {
  game.phase = "night"; game.night = {};
  await conn.sendMessage(m.chat, { text: box("🌙 ليل المافيا", ["نامت القرية… أصحاب الأدوار يتصرفون بالخاص:", "المافيا: *.مافيا هدف <رقم>*", "الطبيب: *.مافيا عالج <رقم>*", "المحقق: *.مافيا حقق <رقم>*", mafiaList(game)]), mentions: game.players });
  const need = game.players.filter((p) => game.alive.has(p) && game.roles[p] !== "مواطن");
  for (const p of need) await send(conn, p, `🕵️ دورك: *${game.roles[p]}*\n${mafiaList(game)}\nتصرّف هنا بالخاص قبل انتهاء الليل.`);
  game.timer = setTimeout(() => { void mafiaDawn(m, conn, game); }, 90_000); game.timer.unref?.();
}
async function mafiaDawn(m, conn, game) {
  if (getGame(m.chat, "mafia") !== game || game.phase !== "night") return;
  const target = game.night.target; const saved = game.night.heal && game.night.heal === target;
  let line = "🌅 صباح هادئ، ما مات أحد الليلة.";
  if (target && game.alive.has(target) && !saved) { game.alive.delete(target); line = `🌅 وُجد ${mention(target)} ميتاً! كان: *${game.roles[target]}*`; }
  else if (target && saved) line = "🌅 حاولت المافيا القتل، لكن الطبيب أنقذ الضحية!";
  if (await mafiaCheckEnd(m, conn, game)) return;
  game.phase = "day"; game.votes = {};
  await conn.sendMessage(m.chat, { text: box("☀️ نهار المافيا", [line, mafiaList(game), "صوّتوا على المشتبه: *.مافيا صوت <رقم>* (الأغلبية تُعدم)"]), mentions: game.players });
  game.timer = setTimeout(() => { void mafiaVoteResult(m, conn, game); }, 120_000); game.timer.unref?.();
}
async function mafiaVoteResult(m, conn, game) {
  if (getGame(m.chat, "mafia") !== game || game.phase !== "day") return;
  const counts = {};
  for (const v of Object.values(game.votes)) counts[v] = (counts[v] || 0) + 1;
  const sorted = Object.entries(counts).sort((a, b) => b[1] - a[1]);
  if (!sorted.length || (sorted[1] && sorted[0][1] === sorted[1][1])) {
    await send(conn, m.chat, "⚖️ تعادل/لا أصوات، ما أُعدم أحد اليوم.");
  } else {
    const out = sorted[0][0]; game.alive.delete(out);
    await conn.sendMessage(m.chat, { text: `⚖️ أُعدم ${mention(out)} بأغلبية الأصوات. كان: *${game.roles[out]}*`, mentions: [out] });
  }
  if (await mafiaCheckEnd(m, conn, game)) return;
  return mafiaNight(m, conn, game);
}
async function mafiaHandler(m, conn, input, sub, rest) {
  let game = getGame(m.chat, "mafia") || Object.values(store()).find((g) => g.kind === "mafia" && g.players?.includes(m.sender));
  const num = Number(rest) - 1;
  if (["هدف", "عالج", "حقق"].includes(sub)) {
    if (!game || game.phase !== "night") return m.reply("🕵️ ما فيه ليل مافيا نشط لك.");
    const role = game.roles[m.sender];
    const want = { "هدف": "مافيا", "عالج": "طبيب", "حقق": "محقق" }[sub];
    if (role !== want || !game.alive.has(m.sender)) return m.reply("🕵️ هذا التصرف مو لدورك.");
    const target = game.players[num];
    if (!target || !game.alive.has(target)) return m.reply("🕵️ اختر رقم لاعب حي من القائمة.");
    if (sub === "هدف") game.night.target = target;
    if (sub === "عالج") game.night.heal = target;
    if (sub === "حقق") return m.reply(`🔍 ${mention(target)}: ${game.roles[target] === "مافيا" ? "مافيا! 😈" : "مو مافيا ✅"}`);
    const need = game.players.filter((p) => game.alive.has(p) && game.roles[p] !== "مواطن");
    const done = need.every((p) => game.roles[p] === "محقق" || (game.roles[p] === "مافيا" && game.night.target) || (game.roles[p] === "طبيب" && game.night.heal));
    await m.reply("🕵️ سُجّل تصرفك سراً.");
    if (done) { clearTimeout(game.timer); return mafiaDawn({ chat: game.chat }, conn, game); }
    return;
  }
  if (!m.isGroup) return m.reply("🕵️ المافيا تُلعب في مجموعة. الأدوار والتصرفات الليلية بالخاص.");
  if (sub === "انهاء") { endGame(m.chat, "mafia"); return m.reply("🕵️ أُنهيت لعبة المافيا."); }
  if (sub === "انضمام") {
    if (!game || game.phase !== "waiting") return m.reply("🕵️ ما فيه لعبة تنتظر. اكتب *.مافيا* لفتح لعبة.");
    if (game.players.includes(m.sender)) return m.reply("🕵️ أنت منضم أصلاً!");
    if (game.players.length >= 10) return m.reply("🕵️ اللعبة ممتلئة (10).");
    game.players.push(m.sender);
    return conn.sendMessage(m.chat, { text: `🕵️ انضم ${mention(m.sender)}! (${game.players.length}/10، الحد الأدنى 5) — *.مافيا بدء*`, mentions: [m.sender] });
  }
  if (sub === "بدء") {
    if (!game || game.phase !== "waiting") return m.reply("🕵️ افتح لعبة أولاً بـ *.مافيا*");
    if (game.players.length < 5) return m.reply(`🕵️ تحتاج 5 لاعبين على الأقل (الحالي ${game.players.length}).`);
    game.roles = assignRoles(game.players); game.alive = new Set(game.players);
    for (const p of game.players) await send(conn, p, `🕵️ دورك السري في المافيا: *${game.roles[p]}*\nلا تخبر أحداً!`);
    await conn.sendMessage(m.chat, { text: box("🕵️ بدأت المافيا!", ["وصلت الأدوار السرية بالخاص.", mafiaList(game)]), mentions: game.players });
    return mafiaNight(m, conn, game);
  }
  if (sub === "صوت") {
    if (!game || game.phase !== "day") return m.reply("🕵️ التصويت في النهار فقط.");
    if (!game.alive.has(m.sender)) return m.reply("💀 الأموات ما يصوتون!");
    const target = game.players[num];
    if (!target || !game.alive.has(target) || target === m.sender) return m.reply("🕵️ صوّت برقم لاعب حي آخر: *.مافيا صوت 3*");
    game.votes[m.sender] = target;
    const aliveCount = game.players.filter((p) => game.alive.has(p)).length;
    await m.reply(`🗳️ سُجّل صوتك (${Object.keys(game.votes).length}/${aliveCount}).`);
    if (Object.keys(game.votes).length >= aliveCount) { clearTimeout(game.timer); return mafiaVoteResult(m, conn, game); }
    return;
  }
  if (!game || sub === "جديدة") {
    game = setGame(m.chat, "mafia", { phase: "waiting", players: [m.sender], roles: {}, alive: new Set(), votes: {}, night: {} },
      3 * 60_000, async () => send(conn, m.chat, "⏰ أُلغيت المافيا لعدم البدء."));
    return m.reply("🕵️ لعبة مافيا! اكتبوا *.مافيا انضمام* (5-10 لاعبين) ثم *.مافيا بدء*\nالأدوار سرية بالخاص: مافيا، طبيب، محقق، مواطنون.");
  }
  return m.reply(box("🕵️ المافيا", [mafiaList(game), `المرحلة: ${game.phase}`]));
}

/* إجابات مباشرة بدون أمر */
handler.before = async (m, { conn }) => {
  if (!m.text || /^[./!#]/.test(m.text.trim())) return false;
  const text = m.text.trim();
  const hang = getGame(m.chat, "hangman");
  if (hang && /^[ء-ي]$/.test(norm(text))) { await guessHangman(m, conn, hang, text); return true; }
  for (const kind of ["emoji", "capital"]) {
    const game = getGame(m.chat, kind);
    if (game && norm(text) === norm(game.answer)) { await answerQuiz(m, conn, game, kind, text); return true; }
  }
  return false;
};

handler.command = ["مشنقة", "سفن", "حرب_سفن", "مافيا", "اونو", "أونو", "بطاقات_موساشي", "خمن_ايموجي", "عاصمة", "قنبلة", "العاب_العالم"];
handler.category = "games";
handler.usage = ["مشنقة [فئة]", "سفن [ج4]", "مافيا [انضمام/بدء/صوت رقم]", "اونو [جماعي/العب أحمر 5/اسحب]", "خمن_ايموجي", "عاصمة", "قنبلة [@عضو]", "العاب_العالم"];
handler.desc = "ألعاب عالمية: مشنقة، حرب سفن، مافيا، بطاقات أونو، خمن الإيموجي، العواصم، القنبلة";
export default handler;
