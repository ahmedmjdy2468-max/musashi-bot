/**
 * 🎮 MUSASHI BOT · core/gameRooms.js
 * قاعة الألعاب الجماعية (غرف أونلاين داخل ويب البوت):
 * - كل غرفة = لعبة (اكس او / كونكت فور / حجر ورقة مقص / ترافيا) بوضعين: مبارزة ثنائية أو غرفة متعددة اللاعبين.
 * - «مع البوت» يعمل داخل صفحة اللعبة نفسها بدون خادم (ذكاء محلي) — الغرف للعب مع الأشخاص.
 * - الخصوصية: اختيارات حجر/ورقة/مقص وجواب الترافيا الصحيح لا يُرسلان للاعبين قبل الكشف.
 * - الغرف في الذاكرة مع صلاحية 30 دقيقة وحد أقصى للعدد — لا يمس UltraDB البنيوي إطلاقًا.
 */

import { displayJid } from "./privacy.js";
import { identitiesMatch } from "./identity.js";
import { newChessGame, chessPlayMove, chessStatus, chessBoard64, chessMovesAlgebraic, chessFen } from "./chessEngine.js";

export const ROOM_TTL_MS = 30 * 60 * 1000;
export const CHESS_CLOCK_MS = 10 * 60 * 1000;
/** أنماط ساعة غرف الشطرنج الموحّدة (قائمة بيضاء — baseMs=null يعني بلا ساعة). */
export const CHESS_TIME_CONTROLS = Object.freeze({
  bullet1: { baseMs: 60_000, incMs: 0 }, bullet2: { baseMs: 120_000, incMs: 1_000 },
  blitz3: { baseMs: 180_000, incMs: 2_000 }, blitz5: { baseMs: 300_000, incMs: 0 },
  rapid10: { baseMs: 600_000, incMs: 5_000 }, rapid15: { baseMs: 900_000, incMs: 10_000 },
  classical30: { baseMs: 1_800_000, incMs: 0 }, classical60: { baseMs: 3_600_000, incMs: 30_000 },
  unlimited: { baseMs: null, incMs: 0 },
});
export function chessClockInit(tcId) {
  const tc = CHESS_TIME_CONTROLS[String(tcId || "")];
  if (!tc) return { tc: "legacy10", incMs: 0, baseMs: CHESS_CLOCK_MS, remainingMs: [CHESS_CLOCK_MS, CHESS_CLOCK_MS], runningSince: null };
  return { tc: String(tcId), incMs: tc.incMs, baseMs: tc.baseMs, remainingMs: [tc.baseMs, tc.baseMs], runningSince: null };
}
export const MAX_ROOMS = 40;
export const TRIVIA_ROUNDS = 10;
export const TRIVIA_POINTS = 10;

// 🔑 أكواد الغرف القصيرة (إضافة): 5 أحرف من أبجدية بلا رموز ملتبسة (لا O/0، لا I/1، لا L) —
// يكتبها اللاعب في صفحة اللعبة ليدخل الغرفة الأونلاين بدل معرّفات r الطويلة.
export const ROOM_CODE_ALPHABET = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";
export const ROOM_CODE_LEN = 5;

export const ROOM_GAMES = {
  xo: { title: "اكس او", icon: "❌⭕", minPlayers: 2, maxPlayers: 2 },
  connect4: { title: "كونكت فور", icon: "🔴🟡", minPlayers: 2, maxPlayers: 2 },
  rps: { title: "حجر ورقة مقص", icon: "✊✋✌️", minPlayers: 2, maxPlayers: 2 },
  trivia: { title: "ترافيا جماعي", icon: "🧠", minPlayers: 1, maxPlayers: 8 },
  chess: { title: "شطرنج", icon: "♟️", minPlayers: 2, maxPlayers: 2 },
};

const XO_LINES = [
  [0, 1, 2], [3, 4, 5], [6, 7, 8],
  [0, 3, 6], [1, 4, 7], [2, 5, 8],
  [0, 4, 8], [2, 4, 6],
];

const C4_ROWS = 6;
const C4_COLS = 7;

/** بنك أسئلة عربي مدمج — ثابت وآمن (إضافي، لا يغيّر أي بنك أسئلة قديم). */
export const TRIVIA_BANK = Object.freeze([
  { q: "ما هي عاصمة اليابان؟", c: ["طوكيو", "أوساكا", "كيوتو", "سيول"], a: 0 },
  { q: "من هو مؤلف «ون بيس»؟", c: ["أودا", "كيشيموتو", "تايت", "أراكاوا"], a: 0 },
  { q: "كم عدد لاعبي كرة القدم في الفريق الواحد داخل الملعب؟", c: ["9", "10", "11", "12"], a: 2 },
  { q: "ما أكبر كوكب في المجموعة الشمسية؟", c: ["زحل", "المشتري", "نبتون", "الأرض"], a: 1 },
  { q: "ماذا يعني اختصار «AI»؟", c: ["الطيران الدولي", "الذكاء الاصطناعي", "الإنترنت المتقدم", "الهوية الرقمية"], a: 1 },
  { q: "أي حيوان يُلقّب بـ«سفينة الصحراء»؟", c: ["الحصان", "الجمل", "النعامة", "الغزال"], a: 1 },
  { q: "في أي سنة هبط الإنسان على القمر لأول مرة؟", c: ["1965", "1969", "1972", "1958"], a: 1 },
  { q: "ما هي اللغة الأكثر تحدثًا في العالم بلغتها الأم؟", c: ["الإنجليزية", "الإسبانية", "المندرين الصينية", "الهندية"], a: 2 },
  { q: "من بطل سلسلة «ناروتو»؟", c: ["ساسكي", "ناروتو", "كاكاشي", "إيتاتشي"], a: 1 },
  { q: "كم ضلعًا للمثلث؟", c: ["2", "3", "4", "5"], a: 1 },
  { q: "ما أطول نهر في العالم؟", c: ["الأمازون", "النيل", "المسيسيبي", "اليانغتسي"], a: 1 },
  { q: "ما اسم البحر الذي يفصل السعودية عن مصر؟", c: ["العربي", "الأحمر", "المتوسط", "بحر العدن"], a: 1 },
  { q: "من مخترع المصباح الكهربائي التجاري؟", c: ["نيوتن", "إديسون", "تسلا", "غراهام بيل"], a: 1 },
  { q: "ما عاصمة مصر؟", c: ["الإسكندرية", "القاهرة", "أسوان", "بورسعيد"], a: 1 },
  { q: "أي هذه الأنمي يعتمد على الشطرنج والقتال الذهني؟", c: ["هنتر", "دث نوت", "بليتش", "هجوم العمالقة"], a: 1 },
  { q: "كم دقيقة في اليوم الواحد؟", c: ["1200", "1440", "1600", "2400"], a: 1 },
  { q: "ما العنصر الأكثر وفرة في الغلاف الجوي للأرض؟", c: ["الأكسجين", "النيتروجين", "ثاني أكسيد الكربون", "الهيدروجين"], a: 1 },
  { q: "من فاز بكأس العالم 2022؟", c: ["فرنسا", "الأرجنتين", "البرازيل", "كرواتيا"], a: 1 },
  { q: "ماذا يرمز رمز «⭕» في اكس او؟", c: ["اللاعب الأول", "اللاعب الثاني", "الفائز", "التعادل"], a: 1 },
  { q: "ما هو أصغر كوكب في المجموعة الشمسية؟", c: ["عطارد", "المريخ", "الزهرة", "بلوتو"], a: 0 },
  { q: "كم لاعبًا في فريق كرة السلة داخل الملعب؟", c: ["5", "6", "7", "11"], a: 0 },
  { q: "ما هي عاصمة السعودية؟", c: ["جدة", "الدمام", "الرياض", "مكة"], a: 2 },
  { q: "أي سلسلة ألعاب منها شخصية «كريتوس»؟", c: ["ذا لاست أوف أس", "غود أوف وار", "أونشارتد", "سبايدرمان"], a: 1 },
  { q: "ما المعدل الطبيعي لحرارة جسم الإنسان؟", c: ["34°", "37°", "39°", "40°"], a: 1 },
{ q: "من أشهر أعمال نجيب محفوظ؟", c: ["ثلاثية المستحيل", "زينب", "الليل والنهاية", "قلعة الشعر"], a: 0 },
  { q: "كم ثانية في الساعة؟", c: ["600", "3600", "36000", "60"], a: 1 },
  { q: "ما اسم الفضاء بين الأرض والقمر يصل إليه الإنسان؟", c: ["الفضاء الخارجي", "الميزوسفير", "الستراتوسفير", "الغلاف الأيوني"], a: 0 },
  { q: "أي حيوان أكبر حيوان بري؟", c: ["الزراف", "الفيل الأفريقي", "وحيد القرن", "الفرس"], a: 1 },
  { q: "ما لغة البرمجة التي تعمل بها MUSASHI BOT؟", c: ["Python", "JavaScript", "Java", "PHP"], a: 1 },
  { q: "كم لونًا في قوس قزح؟", c: ["5", "6", "7", "8"], a: 2 },
  { q: "من مؤسسة «Akatsuki» في ناروتو؟", c: ["ياهيكو", "بين", "توبو", "مادارا"], a: 0 },
  { q: "ما هي أسرع حيوان بري؟", c: ["الأسد", "الفهد الصياد", "الحصان", "الغزال"], a: 1 },
  { q: "كم عدد عظام جسم الإنسان البالغ؟", c: ["106", "206", "306", "406"], a: 1 },
  { q: "ما عاصمة قطر؟", c: ["الوكرة", "الدوحة", "الخور", "الريان"], a: 1 },
  { q: "أي هذه الكواكب يُسمى «الكوكب الأحمر»؟", c: ["الزهرة", "المريخ", "عطارد", "المشتري"], a: 1 },
  { q: "من مكتشف الأمريكا؟", c: ["ماجلان", "كولومبوس", "كوك", "فاسكو"], a: 1 },
  { q: "كم شهرًا في السنة الهجرية؟", c: ["10", "11", "12", "13"], a: 2 },
  { q: "ما اسم أول هاتف ذكي أطلقته سامسونج بسلسلة Galaxy S؟", c: ["Galaxy S", "Galaxy Note", "Galaxy A", "Galaxy Z"], a: 0 },
  { q: "ما البحيرة الأكبر في العالم؟", c: ["فيكتوريا", "بحر قزوين", "سوبيريور", "تنجانيقا"], a: 1 },
  { q: "في أي قارة تقع الصحراء الكبرى؟", c: ["آسيا", "أستراليا", "أفريقيا", "أمريكا الجنوبية"], a: 2 },
  { q: "كم عدد أرجل العنكبوت؟", c: ["6", "8", "10", "12"], a: 1 },
  { q: "من بطل مسلسل «لعبة الحبار» الأول؟", c: ["سونغ كي هون", "لي جونغ جاي", "تشو سانغ وو", "كانغ ساي بيك"], a: 0 },
  { q: "ما هي عاصمة المغرب؟", c: ["الدار البيضاء", "الرباط", "مراكش", "فاس"], a: 1 },
  { q: "أي هذه الرياضات تستخدم مضربًا وشبكة؟", c: ["الجولف", "التنس", "البولينج", "الهوكي"], a: 1 },
  { q: "كم يبلغ طول الماراثون الرسمي بالكيلومترات تقريبًا؟", c: ["32", "38", "42", "50"], a: 2 },
  { q: "من هو «الساموراي» في الثقافة اليابانية؟", c: ["تاجر", "محارب", "فلاح", "حاكم"], a: 1 },
  { q: "ما أسرع كائن على الأرض نسبةً لحجمه؟", c: ["النملة", "الخنفساء النمر", "الصرصور", "الدبر"], a: 1 },
  { q: "كم عدد اللاعبين في فريق الكرة الطائرة داخل الملعب؟", c: ["4", "5", "6", "7"], a: 2 },
]);

const roomsRoot = () => {
  global.gameRooms ??= new Map();
  return global.gameRooms;
};

function cleanText(value, maxLen) {
  return String(value || "").replace(/[\u0000-\u001f<>]/g, "").trim().slice(0, maxLen);
}

function newRoomId() {
  return `r${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`;
}

/** كود قصير فريد بين الغرف الحيّة (إضافة — لا يمس أي منطق قديم). */
function newRoomCode(now = Date.now()) {
  const taken = new Set();
  for (const room of roomsRoot().values()) {
    if (now - room.updatedAt <= ROOM_TTL_MS && room.code) taken.add(room.code);
  }
  for (let attempt = 0; attempt < 50; attempt++) {
    let code = "";
    for (let i = 0; i < ROOM_CODE_LEN; i++) {
      code += ROOM_CODE_ALPHABET[Math.floor(Math.random() * ROOM_CODE_ALPHABET.length)];
    }
    if (!taken.has(code)) return code;
  }
  return `R${Date.now().toString(36).slice(-4).toUpperCase()}`;
}

/** البحث عن غرفة حيّة بالكود (إضافة). */
function findRoomByCode(code, now = Date.now()) {
  const wanted = String(code || "").toUpperCase().trim();
  if (!wanted) return null;
  for (const room of roomsRoot().values()) {
    if (room.code === wanted && now - room.updatedAt <= ROOM_TTL_MS) return room;
  }
  return null;
}

function pruneRooms(now = Date.now()) {
  const store = roomsRoot();
  for (const [id, room] of store) {
    if (now - room.updatedAt > ROOM_TTL_MS) store.delete(id);
  }
  if (store.size > MAX_ROOMS) {
    const sorted = [...store.entries()].sort((a, b) => a[1].updatedAt - b[1].updatedAt);
    for (const [id] of sorted.slice(0, store.size - MAX_ROOMS)) store.delete(id);
  }
}

function baseInitState(game, chessTc = "") {
  if (game === "xo") return { board: Array(9).fill(""), turn: 0, winner: null, winLine: null, round: 1, scores: [0, 0] };
  if (game === "connect4") return { board: Array(C4_ROWS * C4_COLS).fill(0), turn: 0, winner: null, winLine: null, round: 1, scores: [0, 0] };
  if (game === "rps") return { choices: [null, null], result: null, round: 1, scores: [0, 0] };
  if (game === "trivia") {
    const qs = pickTriviaRounds();
    return { qs, qi: 0, wrong: {}, revealed: null, finished: false, scores: {} };
  }
  if (game === "chess") return {
    pos: newChessGame(), winner: null, reason: null, round: 1, scores: [0, 0],
    clock: chessClockInit(chessTc),
    drawOffer: null, chat: [], chatSentAt: {},
  };
  return {};
}

function pickTriviaRounds(count = TRIVIA_ROUNDS) {
  const idxs = [...TRIVIA_BANK.keys()];
  for (let i = idxs.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [idxs[i], idxs[j]] = [idxs[j], idxs[i]];
  }
  return idxs.slice(0, Math.min(count, idxs.length));
}

/** أسماء بديلة (LID/الهاتف/لاحقات الأجهزة) تُخزَّن مع كل لاعب لمطابقة الهوية الواحدة بأشكالها المتعددة. */
function cleanAliases(aliases) {
  if (!Array.isArray(aliases)) return [];
  const out = [];
  for (const a of aliases) {
    const v = cleanText(a, 64);
    if (v && !out.includes(v)) out.push(v);
  }
  return out.slice(0, 6);
}

/** فهرس اللاعب بمطابقة jid أو أي اسم بديل مسجّل أو نفس الرقم المجرد (هوية واحدة بأشكال مختلفة). */
function playerIndexOf(room, who, aliases = []) {
  const candidates = [String(who || ""), ...(Array.isArray(aliases) ? aliases : [])].filter(Boolean);
  for (let i = 0; i < room.players.length; i++) {
    const player = room.players[i];
    const targets = [player.jid, ...(Array.isArray(player.aliases) ? player.aliases : [])].filter(Boolean);
    for (const c of candidates) {
      if (targets.includes(c)) return i;
      for (const t of targets) {
        if (c !== t && identitiesMatch([c], [t])) return i;
      }
    }
  }
  return -1;
}

/** تحديث هوية مقعد لاعب قائم (عندما يعود بمعرّف مكافئ جديد) مع دمج الأسماء البديلة. */
function refreshSeatIdentity(player, who, aliases = []) {
  if (player.jid !== who) player.jid = who;
  const merged = cleanAliases([...(player.aliases || []), who, ...aliases]);
  player.aliases = merged.filter((a) => a !== player.jid);
}

export function createGameRoom(game, { jid, name = "", aliases = [], chessTc = "" } = {}, { now = Date.now() } = {}) {
  pruneRooms(now);
  const meta = ROOM_GAMES[String(game || "")];
  if (!meta) return { ok: false, error: "لعبة غرف غير معروفة." };
  const who = cleanText(jid, 64);
  if (!who) return { ok: false, error: "هوية اللاعب مفقودة." };
  const store = roomsRoot();
  const id = newRoomId();
  const room = {
    id,
    code: newRoomCode(now),
    game,
    host: who,
    players: [{ jid: who, name: displayJid(who, cleanText(name, 24)), aliases: cleanAliases(aliases) }],
    state: baseInitState(game, chessTc),
    status: game === "trivia" ? "playing" : "waiting",
    createdAt: now,
    updatedAt: now,
  };
  store.set(id, room);
  return { ok: true, roomId: id, code: room.code, room: publicRoom(room, who, aliases) };
}

export function joinGameRoom(roomId, { jid, name = "", aliases = [], reclaim = false, reclaimVerified = false } = {}, { now = Date.now() } = {}) {
  pruneRooms(now);
  const room = roomsRoot().get(String(roomId || ""));
  if (!room) return { ok: false, error: "الغرفة غير موجودة أو انتهت صلاحيتها." };
  const who = cleanText(jid, 64);
  if (!who) return { ok: false, error: "هوية اللاعب مفقودة." };
  const meta = ROOM_GAMES[room.game];
  const existingIdx = playerIndexOf(room, who, aliases);
  if (existingIdx >= 0) {
    refreshSeatIdentity(room.players[existingIdx], who, aliases);
    room.updatedAt = now;
    return { ok: true, room: publicRoom(room, who, aliases), rejoined: true };
  }
  if (room.players.length >= meta.maxPlayers) {
    // استعادة المقعد: عاد اللاعب بمعرّف مكافئ جديد (LID مقابل رقم الهاتف) بعد فقدان جلسته —
    // نطابق الاسم المعروض حرفياً لنعيد له مقعده بدل تركه متفرجاً معطَّل الأزرار.
    // أمان: الاسم وحده لا يكفي أبداً (علني) — يلزم reclaimVerified الذي لا يضعه
    // إلا مستدعٍ خادمي تحقق من سر المقعد (بوابة gamesWeb)، فالاستدعاء المباشر
    // بـreclaim فقط لا يسرق مقعداً.
    if (reclaim && reclaimVerified === true) {
      const want = cleanText(name, 24);
      const seat = room.players.find((p) => p.name && p.name === want);
      if (seat) {
        refreshSeatIdentity(seat, who, aliases);
        room.updatedAt = now;
        return { ok: true, room: publicRoom(room, who, aliases), reclaimed: true };
      }
    }
    return { ok: false, error: `الغرفة مكتملة (${meta.maxPlayers} لاعبين).` };
  }
  room.players.push({ jid: who, name: displayJid(who, cleanText(name, 24)), aliases: cleanAliases(aliases) });
  room.updatedAt = now;
  if (room.players.length >= meta.minPlayers && room.status === "waiting") {
    room.status = "playing";
    if (room.game === "chess") room.state.clock.runningSince = now;
  }
  return { ok: true, room: publicRoom(room, who, aliases) };
}

/** الانضمام بكود الغرفة القصير (إضافة — يفوّض إلى joinGameRoom). */
export function joinGameRoomByCode(code, opts = {}, ctx = {}) {
  pruneRooms(ctx.now);
  const room = findRoomByCode(code, ctx.now);
  if (!room) return { ok: false, error: "الكود غير صحيح أو انتهت صلاحية الغرفة." };
  return joinGameRoom(room.id, opts, ctx);
}

export function leaveGameRoom(roomId, jid, { now = Date.now() } = {}) {
  pruneRooms(now);
  const room = roomsRoot().get(String(roomId || ""));
  if (!room) return { ok: false, error: "الغرفة غير موجودة." };
  const idx = room.players.findIndex((p) => p.jid === String(jid || ""));
  if (idx < 0) return { ok: false, error: "أنت لست في هذه الغرفة." };
  room.players.splice(idx, 1);
  room.updatedAt = now;
  if (!room.players.length) {
    roomsRoot().delete(room.id);
    return { ok: true, closed: true };
  }
  if (room.players.length < ROOM_GAMES[room.game].minPlayers && room.status !== "ended") room.status = "waiting";
  return { ok: true, closed: false, room: publicRoom(room, String(jid)) };
}

export function listPublicRooms({ game = "" } = {}) {
  pruneRooms();
  const out = [];
  for (const room of roomsRoot().values()) {
    if (game && room.game !== game) continue;
    if (room.status === "ended") continue;
    out.push({
      id: room.id,
      code: room.code || "",
      game: room.game,
      host: room.players[0]?.name || "—",
      players: room.players.length,
      maxPlayers: ROOM_GAMES[room.game].maxPlayers,
      status: room.status,
      at: room.createdAt,
    });
  }
  return out.sort((a, b) => b.at - a.at).slice(0, 20);
}

export function roomSnapshot(roomId, jid, { now = Date.now(), aliases = [] } = {}) {
  pruneRooms(now);
  const room = roomsRoot().get(String(roomId || ""));
  if (!room) return { ok: false, error: "الغرفة غير موجودة أو انتهت صلاحيتها." };
  if (room.game === "chess") settleChessClock(room, now);
  room.updatedAt = now;
  return { ok: true, room: publicRoom(room, String(jid || ""), aliases) };
}

function settleChessClock(room, now) {
  const s = room.state;
  if (!s.clock || room.status !== "playing" || s.winner != null || s.clock.runningSince == null) return false;
  const side = s.pos.turn;
  if (s.clock.remainingMs[side] == null) { s.clock.runningSince = now; return false; }
  const elapsed = Math.max(0, now - s.clock.runningSince);
  s.clock.remainingMs[side] = Math.max(0, s.clock.remainingMs[side] - elapsed);
  s.clock.runningSince = now;
  if (s.clock.remainingMs[side] > 0) return false;
  s.winner = 1 - side;
  s.reason = "timeout";
  s.clock.runningSince = null;
  room.status = "ended-round";
  room.updatedAt = now;
  return true;
}

/** إجراءات الشطرنج التي لا تغيّر اللوح: استسلام، عرض/قبول التعادل، ودردشة. */
export function chessRoomAction(roomId, jid, action, value = "", { now = Date.now(), aliases = [] } = {}) {
  pruneRooms(now);
  const room = roomsRoot().get(String(roomId || ""));
  if (!room || room.game !== "chess") return { ok: false, error: "غرفة الشطرنج غير موجودة." };
  const who = String(jid || "");
  const idx = playerIndexOf(room, who, aliases);
  if (idx < 0) return { ok: false, error: "هذا الإجراء للاعبين داخل الغرفة فقط." };
  refreshSeatIdentity(room.players[idx], who, aliases);
  settleChessClock(room, now);
  const s = room.state;
  if (action === "chat") {
    const text = cleanText(value, 240);
    if (!text) return { ok: false, error: "اكتب رسالة قصيرة أولاً." };
    if (now - (s.chatSentAt[who] || 0) < 800) return { ok: false, error: "انتظر قليلاً قبل إرسال رسالة أخرى." };
    s.chatSentAt[who] = now;
    s.chat.push({ name: room.players[idx].name, text, at: now });
    if (s.chat.length > 60) s.chat.splice(0, s.chat.length - 60);
  } else if (action === "resign") {
    if (s.winner != null || room.status !== "playing") return { ok: false, error: "المباراة منتهية." };
    s.winner = 1 - idx;
    s.reason = "resignation";
    s.clock.runningSince = null;
    room.status = "ended-round";
  } else if (action === "offer-draw") {
    if (s.winner != null || room.status !== "playing") return { ok: false, error: "المباراة منتهية." };
    if (s.drawOffer === idx) return { ok: false, error: "أرسلت عرض تعادل بالفعل." };
    s.drawOffer = idx;
  } else if (action === "accept-draw") {
    if (s.drawOffer == null || s.drawOffer === idx || s.winner != null) return { ok: false, error: "لا يوجد عرض تعادل من اللاعب الآخر." };
    s.winner = "draw";
    s.reason = "agreement";
    s.drawOffer = null;
    s.clock.runningSince = null;
    room.status = "ended-round";
  } else if (action === "decline-draw") {
    if (s.drawOffer == null || s.drawOffer === idx) return { ok: false, error: "لا يوجد عرض تعادل لقبوله أو رفضه." };
    s.drawOffer = null;
  } else {
    return { ok: false, error: "إجراء غير معروف." };
  }
  room.updatedAt = now;
  return { ok: true, room: publicRoom(room, who) };
}

function publicRoom(room, viewer, aliases = []) {
  const meta = ROOM_GAMES[room.game];
  const myIdx = playerIndexOf(room, viewer, aliases);
  return {
    id: room.id,
    code: room.code || "",
    game: room.game,
    gameTitle: meta.title,
    icon: meta.icon,
    host: room.players[0]?.name || displayJid(room.host),
    status: room.status,
    players: room.players.map((p) => ({ name: p.name, me: p.jid === viewer })),
    myIndex: myIdx,
    myTurn: room.status === "playing" && turnOf(room) === myIdx,
    state: maskedState(room, myIdx),
  };
}

function turnOf(room) {
  if (room.game === "rps" || room.game === "trivia") return -1;
  if (room.game === "chess") return room.state.pos.turn;
  return room.state.turn;
}

function maskedState(room, myIdx) {
  const s = room.state;
  if (room.game === "rps") {
    return {
      round: s.round,
      scores: s.scores,
      result: s.result,
      myChoice: myIdx >= 0 ? s.choices[myIdx] : null,
      chosen: s.choices.map((c, i) => (c == null ? false : (s.result || i === myIdx ? true : true))),
      choices: s.result ? s.choices : s.choices.map((c, i) => (i === myIdx ? c : null)),
    };
  }
  if (room.game === "trivia") {
    const q = TRIVIA_BANK[s.qs[s.qi]] || null;
    return {
      qi: s.qi,
      total: s.qs.length,
      finished: s.finished,
      revealed: s.revealed,
      wrong: s.wrong[s.qs[s.qi]] || [],
      scores: s.scores,
      question: q ? { q: q.q, c: q.c, a: s.revealed != null ? q.a : null } : null,
    };
  }
  if (room.game === "chess") {
    const st = chessStatus(s.pos);
    return {
      round: s.round,
      scores: s.scores,
      winner: s.winner,
      reason: s.reason,
      board: chessBoard64(s.pos),
      turn: s.pos.turn,
      check: st.check,
      over: st.over,
      lastSan: s.pos.sans[s.pos.sans.length - 1] || null,
      history: s.pos.sans.slice(-30),
      legal: st.over ? [] : chessMovesAlgebraic(s.pos),
      fen: chessFen(s.pos),
      clock: { remainingMs: [...s.clock.remainingMs], runningSince: s.clock.runningSince, incMs: s.clock.incMs || 0, baseMs: s.clock.baseMs ?? null, tc: s.clock.tc || "legacy10" },
      drawOffer: s.drawOffer == null ? null : { from: room.players[s.drawOffer]?.name || "الخصم", mine: s.drawOffer === myIdx },
      chat: s.chat.slice(-30),
    };
  }
  return s;
}

function xoWinner(board) {
  for (const line of XO_LINES) {
    const [a, b, c] = line;
    if (board[a] && board[a] === board[b] && board[a] === board[c]) return { mark: board[a], line };
  }
  return board.every(Boolean) ? { mark: "draw", line: null } : null;
}

function c4Winner(board) {
  const at = (r, c) => (r >= 0 && r < C4_ROWS && c >= 0 && c < C4_COLS ? board[r * C4_COLS + c] : 0);
  const dirs = [[0, 1], [1, 0], [1, 1], [1, -1]];
  for (let r = 0; r < C4_ROWS; r++) {
    for (let c = 0; c < C4_COLS; c++) {
      const v = at(r, c);
      if (!v) continue;
      for (const [dr, dc] of dirs) {
        const cells = [[r, c]];
        for (let k = 1; k < 4; k++) cells.push([r + dr * k, c + dc * k]);
        if (cells.every(([rr, cc]) => at(rr, cc) === v)) {
          return { player: v, line: cells.map(([rr, cc]) => rr * C4_COLS + cc) };
        }
      }
    }
  }
  return board.every(Boolean) ? { player: 0, line: null } : null;
}

function rpsResult(a, b) {
  if (a === b) return -1;
  if ((a === "rock" && b === "scissors") || (a === "scissors" && b === "paper") || (a === "paper" && b === "rock")) return 0;
  return 1;
}

const RPS_VALID = new Set(["rock", "paper", "scissors"]);

/** تنفيذ حركة/اختيار/جواب داخل الغرفة مع كل التحقق. */
export function applyRoomMove(roomId, jid, move = {}, { now = Date.now(), aliases = [] } = {}) {
  pruneRooms(now);
  const room = roomsRoot().get(String(roomId || ""));
  if (!room) return { ok: false, error: "الغرفة غير موجودة أو انتهت صلاحيتها." };
  const who = String(jid || "");
  const myIdx = playerIndexOf(room, who, aliases);
  if (myIdx < 0) return { ok: false, error: "انضم للغرفة أولًا قبل اللعب." };
  refreshSeatIdentity(room.players[myIdx], who, aliases);
  room.updatedAt = now;
  const s = room.state;

  if (room.game === "xo" || room.game === "connect4") {
    if (move.rematch && s.winner != null) {
      room.state = baseInitState(room.game);
      room.state.round = s.round + 1;
      room.state.scores = s.scores;
      room.state.turn = (s.round + 1) % 2;
      return { ok: true, room: publicRoom(room, who) };
    }
    if (s.winner != null) return { ok: false, error: "الجولة انتهت — اضغط إعادة المباراة." };
    if (room.status !== "playing") return { ok: false, error: "في انتظار انضمام الخصم..." };
    if (s.turn !== myIdx) return { ok: false, error: "ليست دورك الآن." };
    if (room.game === "xo") {
      const pos = Math.floor(Number(move.pos));
      if (!Number.isInteger(pos) || pos < 0 || pos > 8) return { ok: false, error: "خانة غير صالحة." };
      if (s.board[pos]) return { ok: false, error: "الخانة مشغولة." };
      s.board[pos] = myIdx === 0 ? "X" : "O";
    } else {
      const col = Math.floor(Number(move.col));
      if (!Number.isInteger(col) || col < 0 || col >= C4_COLS) return { ok: false, error: "عمود غير صالح." };
      let row = -1;
      for (let r = C4_ROWS - 1; r >= 0; r--) {
        if (!s.board[r * C4_COLS + col]) { row = r; break; }
      }
      if (row < 0) return { ok: false, error: "العمود ممتلئ." };
      s.board[row * C4_COLS + col] = myIdx + 1;
    }
    const w = room.game === "xo" ? xoWinner(s.board) : c4Winner(s.board);
    if (w) {
      if (w.mark === "draw" || w.player === 0) {
        s.winner = "draw";
      } else {
        s.winner = room.game === "xo" ? w.mark : w.player;
        s.winLine = w.line;
        if (room.game === "connect4") s.scores[w.player - 1] += 1;
      }
      if (room.game === "xo" && w.mark !== "draw") {
        s.scores[myIdx] += 1;
        s.winLine = w.line;
      }
      room.status = "ended-round";
    } else {
      s.turn = 1 - s.turn;
    }
    return { ok: true, room: publicRoom(room, who) };
  }

  if (room.game === "rps") {
    const choice = cleanText(move.choice, 10).toLowerCase();
    if (!RPS_VALID.has(choice)) return { ok: false, error: "اختر حجر أو ورقة أو مقص." };
    if (s.choices[myIdx] && !s.result) return { ok: false, error: "اخترت بالفعل — انتظر خصمك." };
    if (s.result) {
      s.choices = [null, null];
      s.result = null;
      s.round += 1;
    }
    s.choices[myIdx] = choice;
    if (s.choices[0] && s.choices[1]) {
      const winner = rpsResult(s.choices[0], s.choices[1]);
      if (winner >= 0) s.scores[winner] += 1;
      s.result = { winner, choices: [...s.choices] };
    }
    return { ok: true, room: publicRoom(room, who) };
  }

  if (room.game === "trivia") {
    if (s.finished) return { ok: false, error: "انتهت الأسئلة — شاهد النتائج النهائية." };
    if (s.revealed != null) return { ok: false, error: "انتظر السؤال التالي..." };
    const qIdx = s.qs[s.qi];
    const q = TRIVIA_BANK[qIdx];
    const answer = Math.floor(Number(move.answer));
    if (!Number.isInteger(answer) || answer < 0 || answer > 3) return { ok: false, error: "جواب غير صالح." };
    s.wrong[qIdx] ??= [];
    if (s.wrong[qIdx].includes(myIdx)) return { ok: false, error: "جرّبت هذا السؤال بالفعل — انتظر البقية." };
    if (answer === q.a) {
      s.scores[myIdx] = (s.scores[myIdx] || 0) + TRIVIA_POINTS;
      s.revealed = { correct: myIdx, answer: q.a };
    } else {
      s.wrong[qIdx].push(myIdx);
      const active = room.players.map((_, i) => i).filter((i) => !s.wrong[qIdx].includes(i));
      if (!active.length) s.revealed = { correct: -1, answer: q.a };
      else return { ok: true, correct: false, room: publicRoom(room, who) };
    }
    if (s.revealed && s.qi + 1 >= s.qs.length) s.finished = true;
    return { ok: true, correct: answer === q.a, room: publicRoom(room, who) };
  }

  if (room.game === "chess") {
    if (settleChessClock(room, now)) return { ok: false, error: "انتهى وقتك.", room: publicRoom(room, who) };
    if (move.rematch && s.winner != null) {
      s.pos = newChessGame();
      s.winner = null;
      s.reason = null;
      s.clock = { ...chessClockInit(s.clock.tc), runningSince: now };
      s.drawOffer = null;
      s.round = s.round + 1;
      room.status = "playing";
      return { ok: true, room: publicRoom(room, who) };
    }
    if (s.winner != null) return { ok: false, error: "الجولة انتهت — اضغط إعادة المباراة." };
    if (room.status !== "playing") return { ok: false, error: "في انتظار انضمام الخصم..." };
    if (s.pos.turn !== myIdx) return { ok: false, error: "ليست دورك الآن." };
    const played = chessPlayMove(s.pos, { from: move.from, to: move.to, promo: move.promo });
    if (!played.ok) return { ok: false, error: played.error || "نقلة غير قانونية." };
    if (!played.status.over && s.clock.remainingMs[myIdx] != null) {
      // الزيادة بعد نقلة صاحبها فقط (الخصم سُوّي زمنه في settleChessClock
      // قبل النقلة) وبسقف زمن البداية — لا تزيد الساعة فوق البداية كل نقلة.
      const cap = s.clock.baseMs ?? CHESS_TIME_CONTROLS[s.clock.tc]?.baseMs ?? Infinity;
      s.clock.remainingMs[myIdx] = Math.min(cap, s.clock.remainingMs[myIdx] + (s.clock.incMs || 0));
    }
    s.clock.runningSince = played.status.over ? null : now;
    s.drawOffer = null;
    if (played.status.over) {
      s.winner = played.status.result === "draw" ? "draw" : (played.status.result === "w" ? 0 : 1);
      s.reason = played.status.reason;
      if (s.winner !== "draw") s.scores[s.winner] += 1;
      room.status = "ended-round";
    }
    return { ok: true, room: publicRoom(room, who) };
  }

  return { ok: false, error: "نوع حركة غير معروف." };
}

/** انتقال للسؤال التالي بعد كشفه (أي لاعب). */
export function nextTriviaQuestion(roomId, jid, { now = Date.now() } = {}) {
  pruneRooms(now);
  const room = roomsRoot().get(String(roomId || ""));
  if (!room || room.game !== "trivia") return { ok: false, error: "غرفة الترافيا غير موجودة." };
  const s = room.state;
  if (s.revealed == null) return { ok: false, error: "أجب عن السؤال الحالي أولًا." };
  s.revealed = null;
  s.wrong[s.qs[s.qi]] = [];
  if (s.qi + 1 < s.qs.length) s.qi += 1;
  room.updatedAt = now;
  return { ok: true, room: publicRoom(room, String(jid || "")) };
}

/** معرّفات جيد للاعبي الغرفة — للاستخدام الداخلي من الخادم (تسجيل النتائج). */
export function roomPlayers(roomId) {
  const room = roomsRoot().get(String(roomId || ""));
  if (!room) return [];
  return room.players.map((p) => p.jid);
}

export function resetGameRoomsForTests() {
  roomsRoot().clear();
}
