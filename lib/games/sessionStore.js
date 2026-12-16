/**
 * مخزن جلسات ألعاب دائم على القرص (JSON ذرّي) — يبقى بعد إعادة التشغيل.
 * يمنع النقلات المكررة بمعرّفات نقلات، وينتهي بعد TTL.
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DEFAULT_FILE = process.env.GAME_SESSIONS_FILE ||
  path.resolve(__dirname, "..", "..", "state", "game-sessions.json");

export class SessionStore {
  constructor(file = DEFAULT_FILE, { ttlMs = 24 * 3600 * 1000 } = {}) {
    this.file = file; this.ttlMs = ttlMs; this.data = { sessions: {}, scores: {} };
    try { const raw = JSON.parse(fs.readFileSync(file, "utf8")); if (raw?.sessions) this.data = raw; } catch {}
    this.prune();
  }
  prune(now = Date.now()) {
    for (const [k, s] of Object.entries(this.data.sessions))
      if (now - (s.updatedAt || 0) > this.ttlMs) delete this.data.sessions[k];
  }
  save() {
    fs.mkdirSync(path.dirname(this.file), { recursive: true });
    const tmp = `${this.file}.tmp-${process.pid}`;
    fs.writeFileSync(tmp, JSON.stringify(this.data));
    fs.renameSync(tmp, this.file);
  }
  get(key) { this.prune(); return this.data.sessions[key] || null; }
  set(key, session) {
    session.updatedAt = Date.now();
    session.moveIds = (session.moveIds || []).slice(-200);
    this.data.sessions[key] = session; this.save(); return session;
  }
  delete(key) { delete this.data.sessions[key]; this.save(); }
  /** true إن كانت النقلة جديدة وسُجّلت؛ false إن مكررة (غش/إعادة إرسال). */
  claimMove(key, moveId) {
    const s = this.get(key); if (!s) return false;
    s.moveIds ??= [];
    if (moveId && s.moveIds.includes(moveId)) return false;
    if (moveId) s.moveIds.push(moveId);
    this.set(key, s); return true;
  }
  addScore(player, game, points, name = "") {
    const p = (this.data.scores[player] ??= { name, total: 0, games: {} });
    if (name) p.name = name;
    p.total += points; p.games[game] = (p.games[game] || 0) + points;
    this.save(); return p;
  }
  leaderboard(game = null, top = 10) {
    return Object.entries(this.data.scores)
      .map(([id, p]) => ({ id, name: p.name || id.split("@")[0], points: game ? (p.games[game] || 0) : p.total }))
      .filter((x) => x.points > 0).sort((a, b) => b.points - a.points).slice(0, top);
  }
}
let _store = null;
export function gameSessions() { return (_store ??= new SessionStore()); }
