import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

import UltraDB from "../core/UltraDB.js";
import { clearAllLocks } from "../core/locks.js";
import theftHandler from "../modules/bank/theft.js";

function setupTempDB() {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "musashi-p1-test-"));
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

function fakeM(sender, chat = "chat@s.whatsapp.net") {
  const replies = [];
  const sends = [];
  return {
    sender,
    chat,
    chatId: chat,
    mentionedJid: [],
    reply: async (text) => {
      replies.push(text);
      return { text };
    },
    react: async () => {},
    __replies: replies,
    __sends: sends,
  };
}

const fakeConn = {
  profilePictureUrl: async () => "https://example.com/pic.png",
  sendMessage: async (jid, content) => content,
};

test("P1-1) السرقة: القفل يمنع السباق — رصيد الضحية لا يصبح سالباً أبداً", async () => {
  const { tmpDir } = setupTempDB();
  try {
    const thief = "100@s.whatsapp.net";
    const victim = "200@s.whatsapp.net";
    global.db.users[thief] = { xp: 500 };
    global.db.users[victim] = { xp: 300 };

    const m1 = fakeM(thief);
    m1.mentionedJid = [victim];

    await Promise.all([
      theftHandler(m1, { conn: fakeConn }),
      theftHandler(fakeM(thief), { conn: fakeConn }),
    ]);

    const victimXp = Number(global.db.users[victim].xp) || 0;
    const thiefXp = Number(global.db.users[thief].xp) || 0;
    assert.ok(victimXp >= 0, `رصيد الضحية لا يجوز أن يصبح سالباً (كان ${victimXp})`);
    assert.ok(thiefXp >= 0, "رصيد السارق لا يجوز أن يصبح سالباً");
    assert.ok(victimXp <= 300, "الضحية لا تفقد أكثر مما لديها");
  } finally {
    cleanupTempDir(tmpDir);
  }
});

test("P1-2) السرقة: الكولداون يمنع التكرار الفوري", async () => {
  const { tmpDir } = setupTempDB();
  try {
    const thief = "300@s.whatsapp.net";
    const victim = "400@s.whatsapp.net";
    global.db.users[thief] = { xp: 500 };
    global.db.users[victim] = { xp: 1000 };

    const m1 = fakeM(thief);
    m1.mentionedJid = [victim];
    await theftHandler(m1, { conn: fakeConn });

    const m2 = fakeM(thief);
    m2.mentionedJid = [victim];
    await theftHandler(m2, { conn: fakeConn });

    assert.ok(
      m2.__replies.some((t) => t.includes("دقيقة") || t.includes("لحظة")),
      `يجب رفض المحاولة الثانية بكولداون/قفل: ${JSON.stringify(m2.__replies)}`
    );
    assert.ok(Number(global.db.users[victim].xp) >= 0);
  } finally {
    cleanupTempDir(tmpDir);
  }
});

test("P1-3) السرقة: رفض السرقة من النفس ومن عضو بلا نقاط", async () => {
  const { tmpDir } = setupTempDB();
  try {
    const thief = "500@s.whatsapp.net";
    global.db.users[thief] = { xp: 500 };

    const self = fakeM(thief);
    self.mentionedJid = [thief];
    await theftHandler(self, { conn: fakeConn });
    assert.ok(self.__replies.some((t) => t.includes("نفسك")));

    const poor = "600@s.whatsapp.net";
    const m2 = fakeM(thief);
    m2.mentionedJid = [poor];
    await theftHandler(m2, { conn: fakeConn });
    assert.ok(m2.__replies.some((t) => t.includes("نقاط")));
  } finally {
    cleanupTempDir(tmpDir);
  }
});
