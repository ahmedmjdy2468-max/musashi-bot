/**
 * منطق نقي لواجهة الشطرنج الموحّدة (متصفح + اختبارات Node).
 * لا DOM هنا: ترتيب المربعات/الإحداثيات، الساعات، الثيمات، Elo، ومسارات قديمة.
 * التصميم الأساس: أخضر/كريمي (صفحة غرفة Art) — ألوان أصلية للمشروع.
 */
export const FILES = "abcdefgh";

/** ترتيب عرض المربعات بصريًا (يسار→يمين، أعلى→أسفل) لأي اتجاه رقعة. */
export function squareOrder(flipped = false) {
  const out = [];
  const ranks = flipped ? [1, 2, 3, 4, 5, 6, 7, 8] : [8, 7, 6, 5, 4, 3, 2, 1];
  const files = flipped ? [7, 6, 5, 4, 3, 2, 1, 0] : [0, 1, 2, 3, 4, 5, 6, 7];
  for (const rank of ranks) for (const file of files) out.push(`${FILES[file]}${rank}`);
  return out;
}

/**
 * إحداثيات تُرسم داخل المربع: حرف الملف على الصف السفلي البصري فقط،
 * ورقم الرتبة على العمود الأيسر البصري فقط. مع dir=ltr على الرقعة
 * يكون الصف السفلي a..h (أبيض) أو h..a (مقلوبة) — صحيح في الحالتين.
 */
export function coordLabels(square, flipped = false) {
  const file = FILES.indexOf(square[0]);
  const rank = Number(square[1]);
  const bottomRank = flipped ? 8 : 1;
  const leftFile = flipped ? 7 : 0;
  return {
    file: rank === bottomRank ? FILES[file] : "",
    rank: file === leftFile ? String(rank) : "",
  };
}

export const TIME_CONTROLS = Object.freeze([
  { id: "bullet1", cat: "bullet", label: "رصاصة 1+0", baseMs: 60_000, incMs: 0 },
  { id: "bullet2", cat: "bullet", label: "رصاصة 2+1", baseMs: 120_000, incMs: 1_000 },
  { id: "blitz3", cat: "blitz", label: "خاطف 3+2", baseMs: 180_000, incMs: 2_000 },
  { id: "blitz5", cat: "blitz", label: "خاطف 5+0", baseMs: 300_000, incMs: 0 },
  { id: "rapid10", cat: "rapid", label: "سريع 10+5", baseMs: 600_000, incMs: 5_000 },
  { id: "rapid15", cat: "rapid", label: "سريع 15+10", baseMs: 900_000, incMs: 10_000 },
  { id: "classical30", cat: "classical", label: "كلاسيك 30+0", baseMs: 1_800_000, incMs: 0 },
  { id: "classical60", cat: "classical", label: "كلاسيك 60+30", baseMs: 3_600_000, incMs: 30_000 },
  { id: "unlimited", cat: "classical", label: "بلا ساعة", baseMs: Infinity, incMs: 0 },
]);
export const tcById = (id) => TIME_CONTROLS.find((t) => t.id === id) || TIME_CONTROLS[4];

export function formatClock(ms) {
  if (!Number.isFinite(ms)) return "∞";
  const t = Math.max(0, ms);
  const m = Math.floor(t / 60000);
  const s = Math.floor(t / 1000) % 60;
  const base = `${m}:${String(s).padStart(2, "0")}`;
  return t < 20_000 ? `${base}.${Math.floor(t / 100) % 10}` : base;
}

/** ساعة محلية: خصم من صاحب الدور + زيادة بعد نقلته + سقوط علم. */
export class LocalClock {
  constructor(tcId = "rapid10", now = Date.now()) {
    const tc = tcById(tcId);
    this.tc = tc;
    this.remaining = [tc.baseMs, tc.baseMs]; // [أبيض, أسود]
    this.turn = 0;
    this.lastAt = now;
    this.running = Number.isFinite(tc.baseMs);
  }
  snapshot(now = Date.now()) {
    const r = [...this.remaining];
    if (this.running) r[this.turn] = Math.max(0, r[this.turn] - (now - this.lastAt));
    return r;
  }
  /** بعد نقلة: يُرجع صاحب العلم الساقط (0/1) أو null. */
  press(now = Date.now()) {
    if (!this.running) { this.turn = 1 - this.turn; this.lastAt = now; return null; }
    this.remaining[this.turn] -= now - this.lastAt;
    if (this.remaining[this.turn] <= 0) {
      this.remaining[this.turn] = 0;
      this.running = false;
      return this.turn;
    }
    this.remaining[this.turn] += this.tc.incMs;
    this.turn = 1 - this.turn;
    this.lastAt = now;
    return null;
  }
  flagged(now = Date.now()) {
    if (!this.running) return null;
    return this.snapshot(now)[this.turn] <= 0 ? this.turn : null;
  }
  stop() { this.running = false; }
}

export const THEMES = Object.freeze({
  green: { label: "زمردي وبيج", light: "#f0e6cf", dark: "#4f7a5f" },
  sage: { label: "مريمية موساشي", light: "#dfd4bd", dark: "#6f806d" },
  wood: { label: "خشبي", light: "#ecdcb9", dark: "#a5714f" },
  blue: { label: "أزرق هادئ", light: "#dee3e6", dark: "#8ca2ad" },
  slate: { label: "أردوازي", light: "#d7dbe0", dark: "#64707d" },
  classic: { label: "كلاسيك", light: "#f0d9b5", dark: "#b58863" },
});

export const engineElo = (level) => 400 + Math.max(1, Math.min(10, Number(level) || 1)) * 180;
export const LEVEL_LABEL = ["", "مبتدئ", "هادئ", "سهل", "متوازن", "متوسط", "قوي", "خبير", "أستاذ", "وحش", "أسطورة"];

export function eloUpdate(rating, opponent, score, games = 0) {
  const expected = 1 / (1 + 10 ** ((opponent - rating) / 400));
  const k = games < 30 ? 40 : rating >= 2400 ? 16 : 32;
  return Math.max(100, Math.round(rating + k * (score - expected)));
}

/** وجهة أي مسار شطرنج قديم — مسار موحّد واحد /chess/ مع حفظ الاستعلام. */
export function legacyChessRedirect(pathname, search = "") {
  const p = String(pathname || "").replace(/\/+$/, "") || "/";
  const params = new URLSearchParams(String(search || "").replace(/^\?/, ""));
  const keep = () => (params.toString() ? `?${params.toString()}` : "");
  if (p === "/games/chess") { if (!params.get("mode")) params.set("mode", "menu"); return `/chess/${keep()}`; }
  if (p === "/games/chesslegend") { if (!params.get("mode")) params.set("mode", "engine"); return `/chess/${keep()}`; }
  if (p === "/chess2" || p === "/chess2/index.html") return `/chess/${keep()}`;
  if (p === "/chess2/online.html") { if (!params.get("mode")) params.set("mode", "room"); return `/chess/${keep()}`; }
  const assets = {
    "/chess2/style.css": "/chess/style.css",
    "/chess2/app.js": "/chess/app.js",
    "/chess2/online.css": "/chess/style.css",
    "/chess2/online.js": "/chess/app.js",
    "/chess2/chess-engine.js": "/ui/chess-engine.js",
    "/chess2/bridge.js": "/chess/app.js",
  };
  return assets[p] || null;
}

/** الحالة الابتدائية للصفحة: اختيار وضع فقط — لا مباراة ولا ساعة تعمل. */
export function initialUiState(search = "") {
  const q = new URLSearchParams(String(search || "").replace(/^\?/, ""));
  const mode = ["engine", "room", "puzzle", "local"].includes(q.get("mode")) ? q.get("mode") : "menu";
  return { screen: "home", mode, gameStarted: false, clockRunning: false, roomCode: (q.get("room") || "").slice(0, 40) };
}
