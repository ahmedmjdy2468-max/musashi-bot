/**
 * 📊 MUSASHI BOT · test/profiles.test.js
 * الملفان الشخصيان الدائمان:
 * - PF1) ملف الشطرنج (نمط chess.com): نقاط الغرفة/البوت، سقف الأدنى، الرتب، السلاسل، السجل، ضد البوت، كش مات.
 * - PF2) ملف القارئ: سقف نبضة القراءة، تكرار الفصول، السلاسل اليومية، تجميع المكتبة، الرتب بالساعات.
 * - PF3) HTTP: /api/chess/profile و /api/chess/result بالتوكن.
 * - PF4) HTTP: جولة شطرنج غرفة عبر /api/rooms → تسجيل نتيجتَي اللاعبين تلقائيًا.
 * - PF5) HTTP: /api/manga/profile + reading_time + chapter_read.
 * بلا أي طلب شبكة — كل شيء عبر توقيع UltraDB المحلي.
 */
process.env.WEB_SECRET ||= "musashi-test-secret-0123456789";

import test from "node:test";
import assert from "node:assert/strict";
import { EventEmitter } from "node:events";

import {
  recordChessResult, getChessProfile, chessRankTitle,
  CHESS_POINTS_START, CHESS_POINTS_FLOOR, CHESS_HISTORY_MAX,
  resetChessProfilesForTests,
} from "../core/chessProfile.js";
import {
  recordReadingTime, recordChapterRead, getMangaProfile,
  READING_MAX_CHUNK_SECONDS, resetMangaProfilesForTests,
} from "../core/mangaProfile.js";
import { saveProgress } from "../core/mangalib.js";
import { maskJid, displayJid } from "../core/privacy.js";
import {
  createGameRoom, joinGameRoom, resetGameRoomsForTests,
} from "../core/gameRooms.js";
import { handleGamesWebRequest, startPlaySession } from "../lib/gamesWeb.js";
import { handleMangaWebRequest } from "../lib/mangaWeb.js";
import { signWebToken } from "../lib/bankWeb.js";
import { signScopedWebToken } from "../lib/bank/webToken.js";

const P1 = "966500000001@s.whatsapp.net";
const P2 = "966500000002@s.whatsapp.net";

function seedDb() {
  global.db = { users: {}, manga: {}, touch: () => {}, flushSync: () => {} };
}

function fakeReq(method, url, body) {
  const req = new EventEmitter();
  req.method = method;
  req.url = url;
  req.pipe = () => {};
  process.nextTick(() => {
    if (body) req.emit("data", Buffer.from(body));
    req.emit("end");
  });
  return req;
}

function fakeRes() {
  return {
    statusCode: null,
    headers: null,
    body: "",
    writeHead(code, headers) { this.statusCode = code; this.headers = headers; },
    end(chunk) { if (chunk) this.body += String(chunk); this.ended = true; },
  };
}

async function callGames(method, url, body) {
  const res = fakeRes();
  await handleGamesWebRequest(fakeReq(method, url, body), res);
  let json = null;
  try { json = JSON.parse(res.body); } catch {}
  return { res, json };
}

async function callManga(method, path, { body } = {}) {
  const res = fakeRes();
  const url = new URL("http://localhost" + path);
  const parts = url.pathname.split("/").filter(Boolean);
  await handleMangaWebRequest(fakeReq(method, path, body), res, url, parts);
  let json = null;
  try { json = JSON.parse(res.body); } catch {}
  return { res, json };
}

/* ── PF1: حسابات ملف الشطرنج ── */
test("PF1: ملف الشطرنج — نقاط الغرفة والبوت والسقف والرتب والسلاسل والسجل", () => {
  seedDb();
  resetChessProfilesForTests();

  assert.equal(CHESS_POINTS_START, 800);
  assert.equal(chessRankTitle(800), chessRankTitle(CHESS_POINTS_START));
  assert.equal(chessRankTitle(799), "🌱 مبتدئ الطريق");
  assert.equal(chessRankTitle(2000), "👑 موساشي الأسطورة");
  assert.equal(chessRankTitle(1999), chessRankTitle(1999));
  assert.notEqual(chessRankTitle(1999), "👑 موساشي الأسطورة");

  let p = getChessProfile(P1);
  assert.equal(p.points, CHESS_POINTS_START);
  assert.equal(p.games, 0);
  assert.equal(p.winRate, 0);

  const w1 = recordChessResult(P1, { mode: "room", result: "win", reason: "checkmate" });
  assert.equal(w1.delta, 24);
  const w2 = recordChessResult(P1, { mode: "room", result: "win" });
  assert.equal(w2.delta, 24);
  const l1 = recordChessResult(P1, { mode: "room", result: "loss" });
  assert.equal(l1.delta, -12);
  const d1 = recordChessResult(P1, { mode: "room", result: "draw" });
  assert.equal(d1.delta, 4);

  const b1 = recordChessResult(P1, { mode: "bot", result: "win", level: 1 });
  assert.equal(b1.delta, 8);
  // جدول نقاط البوت 1-10 (CHESS_BOT_POINTS): المستوى 3 فوز +16 / خسارة -9.
  const b3 = recordChessResult(P1, { mode: "bot", result: "loss", level: 3 });
  assert.equal(b3.delta, -9);

  p = getChessProfile(P1);
  assert.equal(p.points, CHESS_POINTS_START + 24 + 24 - 12 + 4 + 8 - 9);
  assert.equal(p.wins, 3);
  assert.equal(p.losses, 2);
  assert.equal(p.draws, 1);
  assert.equal(p.games, 6);
  assert.equal(p.streak, 0);
  assert.equal(p.bestStreak, 2);
  assert.equal(p.checkmates, 1);
  assert.equal(p.vsBot.wins, 1);
  assert.equal(p.vsBot.losses, 1);
  assert.equal(p.vsBot.draws, 0);
  assert.equal(p.history.length, 6);
  assert.equal(p.history[0].points, p.points);
  assert.ok(p.winRate > 0 && p.winRate <= 100);

  const bad = recordChessResult(P1, { mode: "bot", result: "nonsense" });
  assert.equal(bad.ok, false);

  for (let i = 0; i < CHESS_HISTORY_MAX + 5; i++) {
    recordChessResult(P1, { mode: "room", result: "draw" });
  }
  p = getChessProfile(P1);
  assert.equal(p.history.length, CHESS_HISTORY_MAX, "السجل يُقص عند الحد الأقصى");

  // خسارة المستوى 3 = -9، فيلزم أكثر من 93 خسارة للنزول من ~939 إلى السقف 100.
  for (let i = 0; i < 120; i++) recordChessResult(P1, { mode: "bot", result: "loss", level: 3 });
  p = getChessProfile(P1);
  assert.equal(p.points, CHESS_POINTS_FLOOR, "النقاط لا تنزل تحت السقف الأدنى");
  assert.equal(chessRankTitle(p.points), "🌱 مبتدئ الطريق");
  resetChessProfilesForTests();
});

/* ── PF2: حسابات ملف القارئ ── */
test("PF2: ملف القارئ — سقف النبضة وتكرار الفصول والسلاسل والرتب بالساعات", () => {
  seedDb();
  resetMangaProfilesForTests();
  resetMangaProfilesForTests();

  const big = recordReadingTime(P2, READING_MAX_CHUNK_SECONDS + 500);
  assert.equal(big.added, READING_MAX_CHUNK_SECONDS, "النبضة تُقص عند السقف");
  const zero = recordReadingTime(P2, 0);
  assert.equal(zero.added, 0);

  const c1 = recordChapterRead(P2, "manga-one", "5");
  assert.equal(c1.counted, true);
  const c2 = recordChapterRead(P2, "manga-one", "5");
  assert.equal(c2.counted, false, "نفس الفصل لا يُحسب مرتين");
  const c3 = recordChapterRead(P2, "manga-one", "6");
  assert.equal(c3.counted, true);
  assert.equal(c3.chaptersRead, 2);

  saveProgress(P2, "manga-one", { chapter: "6", page: 3, totalPages: 20, title: "عمل تجريبي" });

  const prof = getMangaProfile(P2);
  assert.equal(prof.chaptersRead, 2);
  assert.equal(prof.worksStarted, 1, "الأعمال المبدوءة من مكتبة UltraDB");
  assert.ok(prof.hoursRead >= READING_MAX_CHUNK_SECONDS / 3600);
  assert.ok(prof.minutesToday >= READING_MAX_CHUNK_SECONDS / 60);
  assert.ok(prof.dayStreak >= 1);
  assert.ok(Array.isArray(prof.days) && prof.days.length >= 1);
  assert.ok(Array.isArray(prof.recent));
  assert.ok(prof.rank.includes("قارئ") || prof.rank.includes("القراءة"));
  resetMangaProfilesForTests();
});

/* ── PF3: HTTP ملف الشطرنج + تسجيل نتيجة البوت ── */
test("PF3: HTTP /api/chess/profile و /api/chess/result بالتوكن", async () => {
  seedDb();
  resetChessProfilesForTests();
  const token = signScopedWebToken({ u: P1, c: P1, scope: "games" });

  const noTok = await callGames("GET", "/api/chess/profile?t=bad");
  assert.equal(noTok.res.statusCode, 401);

  const empty = await callGames("GET", `/api/chess/profile?t=${encodeURIComponent(token)}`);
  assert.equal(empty.res.statusCode, 200);
  assert.equal(empty.json.ok, true);
  assert.equal(empty.json.profile.points, CHESS_POINTS_START);

  const badBody = await callGames("POST", "/api/chess/result", JSON.stringify({ token, result: "maybe" }));
  assert.equal(badBody.res.statusCode, 400);

  const chessSession = startPlaySession(P1, "chess", { level: 3, now: Date.now() - 300_000 });
  const rec = await callGames("POST", "/api/chess/result", JSON.stringify({
    token, result: "win", level: 3, moves: 34, reason: "checkmate", checkmate: true, sessionId: chessSession.sessionId,
  }));
  assert.equal(rec.res.statusCode, 200);
  assert.equal(rec.json.ok, true);
  assert.equal(rec.json.delta, 16, "فوز على بوت مستوى 3 في جدول 1-10");
  assert.equal(rec.json.profile.points, CHESS_POINTS_START + 16);
  assert.equal(rec.json.profile.wins, 1);
  assert.equal(rec.json.profile.checkmates, 1);
  assert.equal(rec.json.profile.vsBot.wins, 1);
  resetChessProfilesForTests();
});

/* ── PF4: جولة شطرنج غرفة عبر HTTP تسجّل نتيجتَي اللاعبين ── */
test("PF4: كش مات في غرفة شطرنج عبر /api/rooms يحدّث ملفي اللاعبين تلقائيًا", async () => {
  const savedProxy = process.env.SITE_PROXY;
  process.env.SITE_PROXY = "0";
  try {
    seedDb();
    resetChessProfilesForTests();
    resetGameRoomsForTests();
    const tokA = signScopedWebToken({ u: P1, c: "chat1@g.us", scope: "games" });
    const tokB = signScopedWebToken({ u: P2, c: "chat1@g.us", scope: "games" });

    const mk = createGameRoom("chess", { jid: P1, name: "أحمد" });
    assert.ok(mk.ok);
    const jn = joinGameRoom(mk.roomId, { jid: P2, name: "سالم" });
    assert.ok(jn.ok);

    const seq = [
      [tokA, "f2", "f3"], [tokB, "e7", "e5"],
      [tokA, "g2", "g4"], [tokB, "d8", "h4"],
    ];
    let last = null;
    for (const [tok, from, to] of seq) {
      const r = await callGames("POST", "/api/rooms", JSON.stringify({
        token: tok, op: "move", roomId: mk.roomId, move: { from, to },
      }));
      assert.equal(r.res.statusCode, 200, `${from}${to}`);
      last = r.json;
    }
    assert.equal(last.room.state.winner, 1, "الأبيض استسلم بطريقة الطالب — الأسود (اللاعب الثاني) يفوز");
    assert.equal(last.room.state.reason, "checkmate");

    const profA = getChessProfile(P1);
    const profB = getChessProfile(P2);
    assert.equal(profA.points, CHESS_POINTS_START - 12, "الخاسر في الغرفة -12");
    assert.equal(profB.points, CHESS_POINTS_START + 24, "الفائز في الغرفة +24");
    assert.equal(profA.losses, 1);
    assert.equal(profB.wins, 1);
    assert.equal(profB.streak, 1);
    assert.equal(profB.history[0].mode, "room");
    assert.equal(profB.history[0].reason, "checkmate");
    assert.equal(profA.history[0].opponent, maskJid(P2), "الخصم يُعرض مقنّعًا — لا أرقام في الملف الشخصي");
    assert.ok(!JSON.stringify(profA).includes(P2), "لا رقم كامل في ملف الشطرنج");
    assert.ok(!JSON.stringify(profB).includes(P2), "لا رقم كامل في ملف الفائز");
  } finally {
    if (savedProxy === undefined) delete process.env.SITE_PROXY;
    else process.env.SITE_PROXY = savedProxy;
    resetGameRoomsForTests();
    resetChessProfilesForTests();
  }
});

/* ── PF5: HTTP ملف القارئ + reading_time + chapter_read ── */
test("PF5: HTTP /api/manga/profile و reading_time و chapter_read", async () => {
  seedDb();
  resetMangaProfilesForTests();
  const token = signWebToken({ u: P2, c: P2 });

  const noTok = await callManga("GET", "/api/manga/profile");
  assert.equal(noTok.res.statusCode, 401);

  const ok = await callManga("GET", `/api/manga/profile?t=${encodeURIComponent(token)}`);
  assert.equal(ok.res.statusCode, 200);
  assert.equal(ok.json.ok, true);
  assert.equal(ok.json.profile.chaptersRead, 0);

  global.__mangaReadingPings?.clear();
  const originalNow = Date.now;
  let now = 1_800_000_000_000;
  const pingToken = signWebToken({ u: P2, c: P2, now });
  Date.now = () => now;
  try {
    const firstPing = await callManga("POST", "/api/manga/action", { body: JSON.stringify({ token: pingToken, op: "reading_time" }) });
    assert.equal(firstPing.json.added, 0, "النبضة الأولى لا تحتسب وقتاً غير مثبت");
    now += 30_000;
    const rt = await callManga("POST", "/api/manga/action", { body: JSON.stringify({ token: pingToken, op: "reading_time" }) });
    assert.equal(rt.res.statusCode, 200);
    assert.equal(rt.json.added, 30, "السيرفر يحسب الوقت بين نبضتين نشطتين فقط");
  } finally {
    Date.now = originalNow;
    global.__mangaReadingPings?.clear();
  }

  const cr = await callManga("POST", "/api/manga/action", { body: JSON.stringify({
    token, op: "chapter_read", mangaId: "md:one-piece", chapter: "101",
  }) });
  assert.equal(cr.res.statusCode, 200);
  assert.equal(cr.json.counted, true);
  const cr2 = await callManga("POST", "/api/manga/action", { body: JSON.stringify({
    token, op: "chapter_read", mangaId: "md:one-piece", chapter: "101",
  }) });
  assert.equal(cr2.json.counted, false, "تكرار الفصل عبر HTTP لا يُحسب");

  const again = await callManga("GET", `/api/manga/profile?t=${encodeURIComponent(token)}`);
  assert.equal(again.json.profile.chaptersRead, 1);
  assert.ok(getMangaProfile(P2, { now }).minutesToday >= 1);
  assert.ok(again.json.profile.dayStreak >= 1);
  resetMangaProfilesForTests();
});

/* ── PF6: سياسة الخصوصية — لا أرقام هواتف في أي عرض ── */
test("PF6: الخصوصية — رمز مقنّع للرقم واللقب أولاً في الغرفة والبنك والملف", async () => {
  seedDb();
  assert.equal(maskJid("966500000001@s.whatsapp.net"), "9665••••01");
  assert.equal(maskJid(""), "عضو");
  assert.equal(displayJid("966500000001@s.whatsapp.net"), "9665••••01");
  assert.equal(displayJid("966500000001@s.whatsapp.net", "  ساموراي "), "ساموراي");

  global.db.users[P1] = { name: "أسد" };
  assert.equal(displayJid(P1, global.db.users[P1]?.name), "أسد", "اللقب المحفوظ يظهر بدل الرقم");
  delete global.db.users[P1];

  resetGameRoomsForTests();
  const made = createGameRoom("xo", { jid: P1, name: "" });
  assert.ok(made.ok);
  assert.equal(made.room.players[0].name, "9665••••01", "غرفة بلا لقب → رمز مقنّع لا رقم");
  assert.equal(made.room.players[0].jid, undefined, "الغرفة العامة لا تحمل معرّفات الهواتف إطلاقاً");
  assert.ok(!JSON.stringify(made.room).includes(P1), "لا رقم في الغرفة العامة");
  resetGameRoomsForTests();

  resetChessProfilesForTests();
  recordChessResult(P2, { mode: "room", result: "win", opponent: P1 });
  const prof = getChessProfile(P2);
  assert.equal(prof.history[0].opponent, "9665••••01", "خصم الشطرنج يظهر مقنّعًا");
  assert.ok(!JSON.stringify(prof).includes(P1), "لا رقم للخصم في الملف الشطرنجي");
  resetChessProfilesForTests();
});
