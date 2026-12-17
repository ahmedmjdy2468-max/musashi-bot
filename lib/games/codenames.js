/**
 * 🕵️ MUSASHI BOT · lib/games/codenames.js
 * لعبة «كودنيمز» جماعية أصلية: فريقان (أحمر/أزرق)، قائد لكل فريق يعرف
 * مفتاح الألوان سرًا، ولوحة 25 كلمة عربية. منطق نقي قابل للاختبار،
 * بلا أي اعتماد على واتساب — الوحدة في modules/games/codenames.js تربطه.
 * القواعد: الفريق البادئ 9 كلمات، الآخر 8، محايد 7، قاتل 1 (خسارة فورية).
 * التلميح كلمة واحدة + عدد، والتخمين الصحيح يستمر حتى العدد+1.
 */

export const TEAMS = ["red", "blue"];
export const TEAM_AR = { red: "الأحمر", blue: "الأزرق" };
export const TEAM_ICON = { red: "🔴", blue: "🔵" };
export const otherTeam = (t) => (t === "red" ? "blue" : "red");

/** بنك كلمات عربية واسع (أسماء ملموسة قابلة للتلميح) — أكثر من 380 كلمة. */
export const WORD_BANK = [
  "بطارية","فراشة","عصير","جرادة","كهرباء","صقيع","قدر","حداد","ذئب","دب",
  "نسر","نخلة","زهر","لعبة","نهر","بقدونس","حقنة","سماعة","أحمر","كسوف",
  "بومة","حزن","سكين","وزة","حمار","قمر","شمس","بحر","جبل","صحراء",
  "مطر","ثلج","نار","ريح","سحابة","برق","رعد","موج","رمل","حجر",
  "شجرة","وردة","تفاح","عنب","ليمون","بطيخ","جزر","بصل","ثوم","قمح",
  "أرز","خبز","عسل","حليب","قهوة","شاي","سكر","ملح","فلفل","زيت",
  "حصان","جمل","أسد","نمر","فيل","قرد","ثعلب","أرنب","سلحفاة","ضفدع",
  "سمكة","قرش","حوت","بطريق","بطة","ديك","حمامة","صقر","غزال","ماعز",
  "كلب","قط","فأر","نملة","نحلة","عنكبوت","دودة","حلزون","أخطبوط","سرطان",
  "سيارة","طائرة","قطار","سفينة","دراجة","حافلة","صاروخ","غواصة","منطاد","عربة",
  "باب","نافذة","مفتاح","قفل","جسر","برج","قلعة","خيمة","بيت","مدرسة",
  "مستشفى","سوق","مكتبة","متحف","مسرح","ملعب","مسبح","حديقة","شارع","مدينة",
  "قرية","جزيرة","وادي","كهف","بركان","شلال","بحيرة","غابة","مزرعة","بئر",
  "كتاب","قلم","ورقة","مقص","مسطرة","حقيبة","ساعة","نظارة","هاتف","حاسوب",
  "كاميرا","تلفاز","راديو","مصباح","كرسي","طاولة","سرير","مرآة","مروحة","ثلاجة",
  "فرن","مكواة","مكنسة","سلة","صندوق","حبل","سلسلة","مسمار","مطرقة","منشار",
  "سيف","درع","رمح","قوس","سهم","خوذة","تاج","خاتم","قلادة","عملة",
  "ذهب","فضة","ألماس","لؤلؤ","ياقوت","زمرد","نحاس","حديد","زجاج","خشب",
  "طبيب","معلم","مهندس","طيار","بحار","فلاح","خباز","نجار","رسام","مغني",
  "ممثل","كاتب","شاعر","قاضي","شرطي","جندي","ملك","أمير","لص","ساحر",
  "عين","أذن","أنف","يد","قلب","عقل","شعر","سن","لسان","كتف",
  "كرة","شطرنج","ورق","نرد","دمية","طائرة ورقية","بالون","هدية","شمعة","علم",
  "خريطة","بوصلة","تلسكوب","مجهر","عصا مشي","مظلة","قبعة","حذاء","قميص","فستان",
  "معطف","قفاز","جورب","حزام","زر","جيب","مرساة","شراع","مجداف","شبكة",
  "صنارة","فخ","قفص","عش","بيضة","ريشة","قرن","ذيل","جناح","مخلب",
  "نجمة","كوكب","مدار","مجرة","شهاب","خسوف","فجر","غروب","ليل","نهار",
  "ربيع","صيف","خريف","شتاء","عيد","زفاف","سفر","حلم","سر","كنز",
  "موسيقى","رقص","أغنية","لوحة","تمثال","قصة","أسطورة","لغز","سحر","ظل",
  "صوت","صدى","رائحة","طعم","لون","ضوء","ظلام","حرارة","برودة","سرعة",
  "قوة","ذكاء","شجاعة","خوف","فرح","غضب","حب","سلام","حرب","نصر",
  "مدرج","ميناء","مطار","محطة","نفق","سد","منارة","طاحونة","بستان","حقل",
  "تمر","تين","زيتون","رمان","خوخ","مشمش","كرز","فراولة","أناناس","مانجو",
  "بطاطس","طماطم","خيار","خس","سبانخ","باذنجان","فاصوليا","عدس","حمص","ذرة",
  "لحم","دجاج","بيض","جبن","زبدة","مربى","شوكولاتة","آيسكريم","كعكة","فطيرة",
  "ماء","عصير عنب","خل","عصا","عجلة","محرك","مولد","سلك","مفتاح كهرباء","شاشة",
  "لوحة مفاتيح","طابعة","ماوس","سماعة رأس","ميكروفون","مكبر","عدسة","فيلم","صورة","إطار",
  "جريدة","مجلة","رسالة","طابع","ظرف","ختم","توقيع","شهادة","جائزة","ميدالية",
  "كأس","بطولة","سباق","هدف","حكم","جمهور","فريق","لاعب","مدرب","ملاكم",
  "سباح","عداء","فارس","رامي","صياد","غواص","متسلق","رحالة","مستكشف","عالم",
];

export function normalizeArabic(s = "") {
  return String(s)
    .trim()
    .replace(/[ً-ٰٟ]/g, "")
    .replace(/[إأآا]/g, "ا")
    .replace(/ى/g, "ي")
    .replace(/ة/g, "ه")
    .replace(/ؤ/g, "و")
    .replace(/ئ/g, "ي")
    .replace(/\s+/g, " ")
    .toLowerCase();
}

export function shuffle(arr, rng = Math.random) {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

export function createLobby(createdBy, name = "") {
  return {
    game: "codenames",
    phase: "lobby",
    createdBy,
    teams: {
      red: { players: [], spymaster: null },
      blue: { players: [], spymaster: null },
    },
    board: [],
    first: null,
    turn: null,
    clue: null,
    winner: null,
    endReason: null,
    timerMin: 0,
    turnStartedAt: null,
    log: [],
    createdAt: Date.now(),
  };
}

export function teamOf(state, jid) {
  for (const t of TEAMS) if (state.teams[t].players.some((p) => p.jid === jid)) return t;
  return null;
}
export const isSpymaster = (state, jid) => TEAMS.some((t) => state.teams[t].spymaster === jid);

export function joinTeam(state, jid, name, team) {
  if (!TEAMS.includes(team)) return { ok: false, error: "الفريق أحمر أو أزرق فقط." };
  if (state.phase !== "lobby") return { ok: false, error: "اللعبة بدأت — الانضمام يكون قبل البدء." };
  const cur = teamOf(state, jid);
  if (cur === team) return { ok: true, already: true, team };
  if (cur) {
    state.teams[cur].players = state.teams[cur].players.filter((p) => p.jid !== jid);
    if (state.teams[cur].spymaster === jid) state.teams[cur].spymaster = null;
  }
  state.teams[team].players.push({ jid, name: name || "لاعب" });
  return { ok: true, team };
}

export function setSpymaster(state, jid, team) {
  if (state.phase !== "lobby") return { ok: false, error: "القائد يُعيَّن قبل بدء اللعبة." };
  if (teamOf(state, jid) !== team) return { ok: false, error: `انضم للفريق ${TEAM_AR[team]} أولًا ثم اطلب القيادة.` };
  const cur = state.teams[team].spymaster;
  if (cur && cur !== jid) return { ok: false, error: `قائد الفريق ${TEAM_AR[team]} معيّن بالفعل.` };
  state.teams[team].spymaster = jid;
  return { ok: true, team };
}

export function canStart(state) {
  for (const t of TEAMS) {
    if (!state.teams[t].spymaster) return { ok: false, error: `الفريق ${TEAM_AR[t]} بلا قائد — اكتب *.كودنيمز قائد ${TEAM_AR[t]}*` };
    const guessers = state.teams[t].players.filter((p) => p.jid !== state.teams[t].spymaster);
    if (!guessers.length) return { ok: false, error: `الفريق ${TEAM_AR[t]} يحتاج مخمّنًا واحدًا على الأقل غير القائد.` };
  }
  return { ok: true };
}

export function startGame(state, rng = Math.random) {
  const chk = canStart(state);
  if (!chk.ok) return chk;
  const words = shuffle(WORD_BANK, rng).slice(0, 25);
  state.first = rng() < 0.5 ? "red" : "blue";
  const colors = shuffle([
    ...Array(9).fill(state.first),
    ...Array(8).fill(otherTeam(state.first)),
    ...Array(7).fill("neutral"),
    "assassin",
  ], rng);
  state.board = words.map((word, i) => ({ word, color: colors[i], revealed: false }));
  state.phase = "playing";
  state.turn = state.first;
  state.clue = null;
  state.winner = null;
  state.endReason = null;
  state.log = [];
  state.turnStartedAt = Date.now();
  return { ok: true, first: state.first };
}

export const remaining = (state, team) =>
  state.board.filter((c) => c.color === team && !c.revealed).length;

export function giveClue(state, jid, word, count) {
  if (state.phase !== "playing") return { ok: false, error: "لا لعبة جارية." };
  if (state.clue) return { ok: false, error: "يوجد تلميح جارٍ — فريقك يخمّن الآن." };
  if (state.teams[state.turn].spymaster !== jid)
    return { ok: false, error: `التلميح من قائد الفريق ${TEAM_AR[state.turn]} فقط.` };
  const w = String(word || "").trim();
  const n = Number(count);
  if (!w || /\s/.test(w)) return { ok: false, error: "التلميح كلمة واحدة فقط. مثال: *.كودنيمز تلميح بحر 2*" };
  if (!Number.isInteger(n) || n < 1 || n > 9) return { ok: false, error: "عدد التلميح من 1 إلى 9." };
  const nw = normalizeArabic(w);
  const clash = state.board.find((c) => !c.revealed && (normalizeArabic(c.word) === nw ||
    normalizeArabic(c.word).includes(nw) || nw.includes(normalizeArabic(c.word))));
  if (clash) return { ok: false, error: "ممنوع: التلميح لا يكون كلمة من اللوحة ولا جزءًا منها." };
  state.clue = { word: w, count: n, left: n + 1, by: jid };
  state.turnStartedAt = Date.now();
  state.log.push({ type: "clue", team: state.turn, word: w, count: n });
  return { ok: true, clue: state.clue };
}

function endTurn(state) {
  state.turn = otherTeam(state.turn);
  state.clue = null;
  state.turnStartedAt = Date.now();
}

function finish(state, winner, reason) {
  state.phase = "ended";
  state.winner = winner;
  state.endReason = reason;
  state.clue = null;
}

export function guess(state, jid, query) {
  if (state.phase !== "playing") return { ok: false, error: "لا لعبة جارية." };
  if (!state.clue) return { ok: false, error: `بانتظار تلميح قائد الفريق ${TEAM_AR[state.turn]}.` };
  if (isSpymaster(state, jid)) return { ok: false, error: "القائد لا يخمّن — التخمين للمخمّنين فقط 🕵️" };
  if (teamOf(state, jid) !== state.turn)
    return { ok: false, error: `الدور للفريق ${TEAM_AR[state.turn]} الآن.` };
  const q = String(query || "").trim();
  let idx = -1;
  if (/^\d{1,2}$/.test(q)) idx = Number(q) - 1;
  else idx = state.board.findIndex((c) => normalizeArabic(c.word) === normalizeArabic(q));
  if (idx < 0 || idx > 24) return { ok: false, error: "الكلمة غير موجودة في اللوحة — خمّن بالكلمة أو رقمها 1-25." };
  const card = state.board[idx];
  if (card.revealed) return { ok: false, error: `«${card.word}» مكشوفة أصلًا.` };
  card.revealed = true;
  const team = state.turn;
  state.log.push({ type: "guess", team, word: card.word, color: card.color });

  if (card.color === "assassin") {
    finish(state, otherTeam(team), "assassin");
    return { ok: true, type: "assassin", word: card.word, winner: state.winner };
  }
  if (remaining(state, "red") === 0 || remaining(state, "blue") === 0) {
    finish(state, remaining(state, "red") === 0 ? "red" : "blue", "complete");
    return { ok: true, type: card.color === team ? "correct" : "opponent", word: card.word, winner: state.winner };
  }
  if (card.color === team) {
    state.clue.left -= 1;
    if (state.clue.left <= 0) { endTurn(state); return { ok: true, type: "correct", word: card.word, turnEnded: true }; }
    return { ok: true, type: "correct", word: card.word, left: state.clue.left };
  }
  endTurn(state);
  return { ok: true, type: card.color === "neutral" ? "neutral" : "opponent", word: card.word, turnEnded: true };
}

export function passTurn(state, jid) {
  if (state.phase !== "playing" || !state.clue) return { ok: false, error: "لا دور تخمين جارٍ للتمرير." };
  if (isSpymaster(state, jid) || teamOf(state, jid) !== state.turn)
    return { ok: false, error: "التمرير من مخمّني الفريق صاحب الدور." };
  endTurn(state);
  return { ok: true, turn: state.turn };
}

export function isTimedOut(state, now = Date.now()) {
  return Boolean(state.timerMin > 0 && state.phase === "playing" && state.clue &&
    state.turnStartedAt && now - state.turnStartedAt > state.timerMin * 60_000);
}
export function applyTimeout(state) {
  const was = state.turn;
  endTurn(state);
  return was;
}

const esc = (s) => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

export function boardText(state, { reveal = false } = {}) {
  const mark = (c) => {
    if (!c.revealed && !reveal) return "⬜";
    return { red: "🟥", blue: "🟦", neutral: "🟨", assassin: "⬛" }[c.color];
  };
  const rows = [];
  for (let r = 0; r < 5; r++) {
    rows.push(state.board.slice(r * 5, r * 5 + 5)
      .map((c, i) => `${mark(c)} ${r * 5 + i + 1}.${c.word}`).join(" | "));
  }
  return rows.join("\n");
}

/** لوحة SVG أصلية بهوية موساشي الداكنة/الذهبية. reveal=true لمفتاح القائد فقط. */
export function boardSvg(state, { reveal = false, subtitle = "" } = {}) {
  const W = 1000, H = 1160, pad = 36, gap = 14;
  const cw = (W - pad * 2 - gap * 4) / 5, ch = 128, top = 300;
  const fill = (c) => {
    if (!c.revealed && !reveal) return "#e8dcc3";
    return { red: "#b03040", blue: "#2a5fa8", neutral: "#c9b896", assassin: "#15151c" }[c.color];
  };
  const ink = (c) => (!c.revealed && !reveal) || c.color === "neutral" ? "#241d12" : "#ffffff";
  const cards = state.board.map((c, i) => {
    const x = pad + (i % 5) * (cw + gap), y = top + Math.floor(i / 5) * (ch + gap);
    const dim = reveal && !c.revealed ? ' opacity="0.92"' : "";
    const cross = c.color === "assassin" && (c.revealed || reveal)
      ? `<text x="${x + cw - 20}" y="${y + 30}" font-size="26" fill="#e5484d" text-anchor="middle" font-weight="bold">✕</text>` : "";
    const dot = reveal && !c.revealed && c.color !== "assassin"
      ? `<circle cx="${x + cw - 20}" cy="${y + 22}" r="8" fill="${fill(c)}" stroke="#0d0f14" stroke-width="2"/>` : "";
    return `<g${dim}><rect x="${x}" y="${y}" width="${cw}" height="${ch}" rx="18" fill="${fill(c)}" stroke="#c9a227" stroke-opacity="0.35" stroke-width="2"/>` +
      `<text x="${x + 16}" y="${y + 30}" font-size="20" fill="${ink(c)}" opacity="0.65">${i + 1}</text>${cross}${dot}` +
      `<text x="${x + cw / 2}" y="${y + ch / 2 + 14}" font-size="34" font-weight="bold" fill="${ink(c)}" text-anchor="middle">${esc(c.word)}</text></g>`;
  }).join("");
  const status = state.phase === "ended"
    ? `انتهت اللعبة — فاز الفريق ${TEAM_AR[state.winner]}`
    : state.clue
      ? `تلميح ${TEAM_AR[state.turn]}: «${esc(state.clue.word)}» × ${state.clue.count} · باقي ${state.clue.left} تخمينات`
      : `دور قائد الفريق ${TEAM_AR[state.turn] || ""}`;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">` +
    `<rect width="${W}" height="${H}" fill="#0d0f14"/>` +
    `<rect x="14" y="14" width="${W - 28}" height="${H - 28}" rx="28" fill="none" stroke="#c9a227" stroke-opacity="0.5" stroke-width="3"/>` +
    `<text x="${W / 2}" y="92" font-size="58" font-weight="bold" fill="#e8c766" text-anchor="middle">🕵️ كودنيمز موساشي</text>` +
    `<text x="${W / 2}" y="136" font-size="26" fill="#b8b2a4" text-anchor="middle">${esc(subtitle || (reveal ? "مفتاح القائد — سري" : "اللوحة"))}</text>` +
    `<g font-size="27" font-weight="bold">` +
    `<rect x="${pad}" y="168" width="290" height="96" rx="18" fill="#3a1420" stroke="#b03040" stroke-width="2"/>` +
    `<text x="${pad + 145}" y="208" fill="#f0b7bf" text-anchor="middle">الفريق الأحمر</text>` +
    `<text x="${pad + 145}" y="248" fill="#ffffff" text-anchor="middle">${remaining(state, "red")} كلمات متبقية</text>` +
    `<rect x="${W - pad - 290}" y="168" width="290" height="96" rx="18" fill="#12263f" stroke="#2a5fa8" stroke-width="2"/>` +
    `<text x="${W - pad - 145}" y="208" fill="#b7d2f0" text-anchor="middle">الفريق الأزرق</text>` +
    `<text x="${W - pad - 145}" y="248" fill="#ffffff" text-anchor="middle">${remaining(state, "blue")} كلمات متبقية</text></g>` +
    `<text x="${W / 2}" y="222" font-size="27" font-weight="bold" fill="#e8c766" text-anchor="middle">${esc(status)}</text>` +
    cards +
    `<text x="${W / 2}" y="${H - 34}" font-size="23" fill="#8a8474" text-anchor="middle">🟥 أحمر · 🟦 أزرق · 🟨 محايد · ✕ القاتل — MUSASHI</text></svg>`;
}

export function rulesText() {
  return [
    "🕵️ *كودنيمز موساشي — القواعد*",
    "",
    "لوحة 25 كلمة، فريقان 🔴 أحمر و🔵 أزرق. لكل فريق *قائد* يعرف ألوان الكلمات سرًا (تصله في الخاص)، ومخمّنون لا يعرفون.",
    "الفريق البادئ له 9 كلمات، والآخر 8، والمحايد 7، و*القاتل* كلمة واحدة.",
    "",
    "🎯 في دور فريقك يعطي القائد تلميحًا: كلمة واحدة + عدد (مثال: بحر 2 = كلمتان من كلماتنا تتصلان بالبحر).",
    "تخمّنون كلمة كلمة: صح ✅ تكملون حتى العدد+1 · كلمة الخصم تنحسب له وينتقل الدور · محايد 🟨 ينتهي الدور · القاتل ⬛ خسارة فورية!",
    "🏆 من يكشف كل كلماته أولًا يفوز.",
    "",
    "📜 *الأوامر:*",
    "• *.كودنيمز* — إنشاء لعبة / عرض الحالة",
    "• *.كودنيمز احمر* / *.كودنيمز ازرق* — الانضمام لفريق",
    "• *.كودنيمز قائد احمر* / *.كودنيمز قائد ازرق* — أنا القائد",
    "• *.كودنيمز بدء* — بدء اللعبة (يصل المفتاح للقائدين في الخاص)",
    "• *.كودنيمز تلميح بحر 2* — تلميح القائد",
    "• *.كودنيمز خمن سمكة* أو *.كودنيمز خمن 7* — التخمين",
    "• *.كودنيمز مرر* — إنهاء دور التخمين · *.كودنيمز لوحة* — اللوحة",
    "• *.كودنيمز مفتاحي* — إعادة إرسال مفتاح القائد في الخاص",
    "• *.كودنيمز وقت 3* — مؤقّت 3 دقائق للدور (0 للإلغاء)",
    "• *.كودنيمز إعادة* — جولة جديدة بنفس الفريقين · *.كودنيمز انهاء* — إلغاء",
    "",
    "🛡️ القائد لا يخمّن، والتلميح ممنوع يكون كلمة من اللوحة.",
    "إعادة عرض هذا الشرح: *.قواعد_كودنيمز*",
  ].join("\n");
}
