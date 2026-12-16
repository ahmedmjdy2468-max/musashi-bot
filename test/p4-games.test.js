import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

import UltraDB from "../core/UltraDB.js";
import { clearAllLocks } from "../core/locks.js";
import {
  recordGameResult,
  getChatGameLeaderboard,
  getUserGameSummary,
  consumeGamePlay,
  peekGamePlays,
  GAME_DAILY_LIMIT,
  GAME_NAMES,
} from "../core/gamestats.js";
import leaderboardHandler from "../modules/games/leaderboard.js";

function setupTempDB() {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "musashi-p4-test-"));
  global.db = new UltraDB(path.join(tmpDir, "database.json"));
  clearAllLocks();
  return { tmpDir };
}

function cleanupTempDir(tmpDir) {
  try {
    global.db?.flushSync?.();
  } catch {}
  try {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  } catch {}
}

test("1) تسجيل نتائج الألعاب: حفظ في UltraDB، عزل المحادثات، وتراكم الفوز/اللعب", () => {
  const { tmpDir } = setupTempDB();
  try {
    const now = Date.now();
    const chatA = "111@g.us";
    const chatB = "222@g.us";
    const u1 = "aaa@s.whatsapp.net";
    const u2 = "bbb@s.whatsapp.net";

    recordGameResult(chatA, u1, "xo", { won: true, now });
    recordGameResult(chatA, u1, "xo", { won: true, now });
    recordGameResult(chatA, u1, "xo", { won: false, now });
    recordGameResult(chatA, u2, "xo", { won: true, now });
    recordGameResult(chatB, u1, "xo", { won: true, now });

    const rec = global.db.gameStats.xo[chatA][u1];
    assert.deepEqual({ wins: rec.wins, plays: rec.plays }, { wins: 2, plays: 3 });

    const boardA = getChatGameLeaderboard(chatA, { gameId: "xo" });
    assert.equal(boardA[0].jid, u1, "الأعلى فوزًا أولًا في محادثة A");
    assert.equal(boardA[0].wins, 2);
    assert.equal(boardA[1].jid, u2);

    assert.equal(getChatGameLeaderboard(chatB, { gameId: "xo" }).length, 1, "محادثة B معزولة");
    assert.equal(getChatGameLeaderboard(chatB, { gameId: "xo" })[0].jid, u1);

    const overall = getChatGameLeaderboard(chatA, {});
    assert.equal(overall[0].jid, u1, "اللوحة المجمّعة تجمع كل الألعاب");

    const summary = getUserGameSummary(chatA, u1);
    assert.equal(summary.length, 1);
    assert.equal(summary[0].game, "xo");
    assert.equal(summary[0].name, GAME_NAMES.xo);
  } finally {
    cleanupTempDir(tmpDir);
  }
});

test("2) الحد اليومي: يُسمح حتى الحد ثم يُمنع، ويتجدد في يوم جديد", () => {
  const { tmpDir } = setupTempDB();
  try {
    const u1 = "aaa@s.whatsapp.net";
    const morning = new Date();
    morning.setHours(9, 0, 0, 0);
    const t1 = morning.getTime();

    for (let i = 0; i < GAME_DAILY_LIMIT; i++) {
      const res = consumeGamePlay(u1, "quiz", { now: t1 });
      assert.equal(res.allowed, true, `محاولة ${i + 1} مسموحة`);
    }
    assert.equal(peekGamePlays(u1, "quiz", { now: t1 }).count, GAME_DAILY_LIMIT);

    const blocked = consumeGamePlay(u1, "quiz", { now: t1 });
    assert.equal(blocked.allowed, false, "تجاوز الحد اليومي ممنوع");
    assert.equal(blocked.remaining, 0);

    const nextDay = t1 + 24 * 60 * 60 * 1000 + 60 * 60 * 1000;
    const renewed = consumeGamePlay(u1, "quiz", { now: nextDay });
    assert.equal(renewed.allowed, true, "اليوم الجديد يبدأ عدًا جديدًا");
    assert.equal(renewed.count, 1);
  } finally {
    cleanupTempDir(tmpDir);
  }
});

test("3) لوحة ترتيب الألعاب: بطاقة الترتيب بلا Mentions وبلا أرقام (خصوصية الصدارة)", async () => {
  const { tmpDir } = setupTempDB();
  try {
    const chat = "111@g.us";
    const u1 = "aaa@s.whatsapp.net";
    const u2 = "bbb@s.whatsapp.net";
    recordGameResult(chat, u1, "xo", { won: true });
    recordGameResult(chat, u1, "chess", { won: true });
    recordGameResult(chat, u2, "xo", { won: true });

    let sent = null;
    const conn = { sendMessage: async (_c, payload) => { sent = payload; } };
    const m = { chat, sender: u1, reply: async (t) => { sent = { text: t }; } };

    await leaderboardHandler(m, { conn, text: "", prefix: "." });
    assert.ok(sent, "يجب إرسال بطاقة الترتيب");
    assert.ok(sent.text.includes("أبطال"), "البطاقة تعرض أبطال المحادثة");
    // خصوصية الصدارة مقصودة وموثقة (docs/DISCOVERY.md + discover-privacy):
    // لا منشن @رقم ولا رقم كامل — الاسم الآمن/المقنّع فقط (هنا «عضو» لغياب الاسم والرقم).
    assert.deepEqual(sent.mentions, [], "لا منشن في الصدارة");
    assert.ok(!sent.text.includes("@aaa") && !sent.text.includes("@bbb"), "لا معرّفات خام في النص");
    assert.ok(sent.text.includes("🥇") && sent.text.includes("🥈"), "الميدالية الأولى ثم الثانية");

    sent = null;
    await leaderboardHandler(m, { conn, text: "شطرنج", prefix: "." });
    assert.ok(sent.text.includes("شطرنج"), "التصفية على لعبة محددة تعمل");
    assert.deepEqual(sent.mentions, [], "لا منشن حتى مع التصفية");

    sent = null;
    await leaderboardHandler(m, { conn, text: "لعبة_غير_موجودة", prefix: "." });
    assert.ok(sent, "لعبة غير معروفة تعرض إرشادًا");
    assert.ok(sent.text.includes("غير معروفة") || sent.text.includes("الألعاب المتتبعة"));
  } finally {
    cleanupTempDir(tmpDir);
  }
});

test("4) لوحة فارغة: رسالة إرشادية دون Mentions", async () => {
  const { tmpDir } = setupTempDB();
  try {
    let replied = null;
    const m = { chat: "999@g.us", sender: "aaa@s.whatsapp.net", reply: async (t) => { replied = t; } };
    await leaderboardHandler(m, { conn: {}, text: "", prefix: "." });
    assert.ok(replied, "يجب الرد برسالة إرشادية");
    assert.ok(replied.includes("لا توجد نتائج"), "توضّح أنه لا توجد نتائج بعد");
  } finally {
    cleanupTempDir(tmpDir);
  }
});
