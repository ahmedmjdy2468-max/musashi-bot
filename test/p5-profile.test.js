import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

import UltraDB from "../core/UltraDB.js";
import { clearAllLocks } from "../core/locks.js";
import { DEFAULT_NAV_VIEWS, getNavView } from "../core/navigation.js";
import { recordGameResult } from "../core/gamestats.js";
import { JOBS } from "../modules/bank/jobs.js";
import { takeLoan } from "../modules/bank/loans.js";
import profileHandler from "../modules/bank/profile.js";

function setupTempDB() {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "musashi-p5-test-"));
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

test("1) قوائم التنقل: قسم البنك يضم الوظائف والراتب والقرض والأغنياء، وقسم الألعاب يضم ترتيب الألعاب", () => {
  const bank = getNavView("bank");
  assert.ok(bank, "قسم البنك مسجّل");
  const bankCmds = bank.actions.map((a) => a.command);
  for (const cmd of ["وظائف", "راتب", "قرض", "الأغنياء"]) {
    assert.ok(bankCmds.includes(cmd), `قسم البنك يضم ${cmd}`);
  }

  const games = getNavView("games");
  assert.ok(games, "قسم الألعاب مسجّل");
  assert.ok(
    games.actions.map((a) => a.command).includes("ترتيب_الألعاب"),
    "قسم الألعاب يضم ترتيب_الألعاب"
  );

  for (const view of DEFAULT_NAV_VIEWS) {
    for (const action of view.actions) {
      assert.ok(action.command && action.label && action.desc, `صف صالح: ${view.id}/${action.command}`);
    }
  }
});

test("2) البروفايل الموحد: يعرض الوظيفة وحالة القرض وإحصاءات ألعاب المحادثة وXP المتبقي", async () => {
  const { tmpDir } = setupTempDB();
  try {
    const chat = "111@g.us";
    const u1 = "aaa@s.whatsapp.net";
    const now = Date.now();

    global.db.users[u1] = { cookies: 3000, xp: 50, job: "vendor" };
    recordGameResult(chat, u1, "xo", { won: true, now });
    recordGameResult(chat, u1, "chess", { won: false, now });
    await takeLoan(u1, "500", { now });

    let sent = null;
    const conn = {
      sendMessage: async (_c, payload) => { sent = payload; },
      profilePictureUrl: async () => null,
    };
    const m = {
      chat,
      sender: u1,
      isGroup: true,
      prefix: ".",
      mentionedJid: [],
      quoted: null,
      reply: async () => {},
    };

    await profileHandler(m, { conn, bot: null });
    assert.ok(sent, "يجب إرسال بطاقة البروفايل");
    const text = sent.caption || sent.text || "";
    assert.ok(text.includes("الوظيفة: *🏪 بائع في السوق*"), "سطر الوظيفة الحالية");
    assert.ok(text.includes("دين متبقٍ *535*"), "سطر حالة القرض");
    assert.ok(text.includes("فوز من 2 جولة"), "سطر إحصاءات ألعاب المحادثة");
    assert.ok(text.includes("المتبقي للترقية"), "سطر XP المتبقي");
  } finally {
    cleanupTempDir(tmpDir);
  }
});

test("3) البروفايل بدون وظيفة أو قرض أو ألعاب: رسائل إرشادية بدل القيم الفارغة", async () => {
  const { tmpDir } = setupTempDB();
  try {
    const chat = "222@g.us";
    const u1 = "bbb@s.whatsapp.net";
    global.db.users[u1] = { cookies: 10, xp: 0 };

    let sent = null;
    const conn = {
      sendMessage: async (_c, payload) => { sent = payload; },
      profilePictureUrl: async () => null,
    };
    const m = {
      chat,
      sender: u1,
      isGroup: true,
      prefix: ".",
      mentionedJid: [],
      quoted: null,
      reply: async () => {},
    };

    await profileHandler(m, { conn, bot: null });
    const text = sent.caption || sent.text || "";
    assert.ok(text.includes("غير معيَّنة"), "إرشاد التعيين في وظيفة");
    assert.ok(text.includes("سجلك نظيف"), "لا يوجد قرض");
    assert.ok(text.includes("لم تلعب هنا بعد"), "لا نتائج ألعاب بعد");
  } finally {
    cleanupTempDir(tmpDir);
  }
});

test("4) ثبات بيانات المستخدم: البروفايل لا يعدّل الرصيد أو الدين", async () => {
  const { tmpDir } = setupTempDB();
  try {
    const chat = "333@g.us";
    const u1 = "ccc@s.whatsapp.net";
    global.db.users[u1] = { cookies: 777, xp: 120 };
    await takeLoan(u1, "300", {});

    const conn = {
      sendMessage: async () => {},
      profilePictureUrl: async () => null,
    };
    const m = { chat, sender: u1, isGroup: true, prefix: ".", mentionedJid: [], quoted: null, reply: async () => {} };
    await profileHandler(m, { conn, bot: null });

    assert.equal(global.db.users[u1].mon, 777 + 300, "الرصيد ثابت");
    assert.equal(global.db.bank.loans[u1][0].total - global.db.bank.loans[u1][0].paid, 321, "الدين ثابت في سجل البنك");
    assert.ok(JOBS.length >= 8, "قائمة الوظائف سليمة");
  } finally {
    cleanupTempDir(tmpDir);
  }
});
