/**
 * 🔱 MUSASHI BOT · test/clans-hardening.test.js
 * اختبارات قسم النقابات + تحصينات الشبح والاستقبال:
 * - دورة طلب اللقب كاملة (استماره → طلبات_لقب → قبول_لقب → مين_لقب)
 * - رفض_لقب مع السبب ثم عرض الحالة
 * - تغيير_لقب الذاتي ورفض اللقب المحجوز
 * - editNickname على عضو له لقب يدوي فقط (بدون تسجيل استقبال)
 * - الشبح: تجاهل رسائل الـ replay (النسخ المعاد تحميلها) وعدم إعادة إرسالها
 */
import test, { beforeEach } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";

import clansHandler from "../modules/group/clans.js";
import { handleGhostMessage } from "../modules/stealth/ghost.js";
import { editNickname } from "../core/reception.js";
import { writeJsonAtomic, readJson } from "../core/state-io.js";
import { inState } from "../core/paths.js";

const CHAT = "120363044400000001@g.us";
const PRIMARY = "120363044400000002@g.us";
const ADMIN = "966500000011@s.whatsapp.net";
const MEMBER = "966500000012@s.whatsapp.net";
const OTHER = "966500000013@s.whatsapp.net";
const OWNER = "966500000010@s.whatsapp.net";

function makeConn() {
  const sent = [];
  return {
    sent,
    async sendMessage(chat, payload) {
      sent.push({ chat, payload });
      return { key: { id: `msg-${sent.length}` } };
    },
  };
}

function mockCharacterFetch() {
  return async (url, options = {}) => {
    if (String(url).includes("graphql.anilist.co")) {
      const request = JSON.parse(options.body || "{}");
      const search = request.variables?.search || "Unknown Character";
      return {
        ok: true,
        async json() {
          return {
            data: {
              Character: {
                id: 77,
                name: { full: search, first: search, last: "", native: "", alternative: [], alternativeSpoiler: [] },
                media: { edges: [{ node: { type: "ANIME", title: { romaji: "Testing Anime", english: "Testing Anime", native: "" } } }] },
              },
            },
          };
        },
      };
    }
    throw new Error(`unexpected fetch: ${url}`);
  };
}

beforeEach(() => {
  global.db = {
    users: {},
    groups: { [CHAT]: { features: { reception: true } } },
    settings: {},
    clans: {},
    touch: () => {},
    flushSync: () => {},
  };
});

test("clans: full request lifecycle from application to admin approval", async () => {
  const conn = makeConn();
  const originalFetch = global.fetch;
  global.fetch = mockCharacterFetch();
  try {
    await clansHandler(
      { isGroup: true, isAdmin: false, isOwner: false, chat: CHAT, sender: MEMBER, async reply() {} },
      { conn, bot: null, command: "استماره", text: "Leorio Paradinight" }
    );
    assert.equal(global.db.groups[CHAT].nicknameRequests[MEMBER].status, "pending");
    assert.match(conn.sent.at(-1).payload.text, /تم إرسال استمارتك/u);
    assert.match(conn.sent.at(-1).payload.text, /AHMED MAGDI/u);

    await clansHandler(
      { isGroup: true, isAdmin: true, isOwner: false, chat: CHAT, sender: ADMIN, async reply() {} },
      { conn, bot: null, command: "طلبات_لقب", text: "" }
    );
    assert.match(conn.sent.at(-1).payload.text, /Leorio Paradinight/u);
    assert.deepEqual(conn.sent.at(-1).payload.mentions, [MEMBER]);

    await clansHandler(
      { isGroup: true, isAdmin: true, isOwner: false, chat: CHAT, sender: ADMIN, mentionedJid: [MEMBER], async reply() {} },
      { conn, bot: null, command: "قبول_لقب", text: `@${MEMBER.split("@")[0]}` }
    );
    const group = global.db.groups[CHAT];
    assert.equal(group.nicknameRequests[MEMBER].status, "accepted");
    assert.equal(group.nicknames[MEMBER].nickname, "Leorio Paradinight");
    assert.equal(group.nicknames[MEMBER].verification, "clan_request");
    assert.equal(group.receptionMembers[MEMBER].nickname, "Leorio Paradinight");
    assert.match(conn.sent.at(-1).payload.text, /تم قبول العضو/u);
    assert.deepEqual(conn.sent.at(-1).payload.mentions, [MEMBER]);

    await clansHandler(
      { isGroup: true, isAdmin: false, isOwner: false, chat: CHAT, sender: OTHER, async reply() {} },
      { conn, bot: null, command: "مين_لقب", text: "Leorio Paradinight" }
    );
    assert.match(conn.sent.at(-1).payload.text, /Leorio Paradinight/u);
    assert.deepEqual(conn.sent.at(-1).payload.mentions, [MEMBER]);
  } finally {
    global.fetch = originalFetch;
  }
});

test("clans: rejection with reason is shown to the applicant", async () => {
  const conn = makeConn();
  const originalFetch = global.fetch;
  global.fetch = mockCharacterFetch();
  try {
    await clansHandler(
      { isGroup: true, isAdmin: false, isOwner: false, chat: CHAT, sender: MEMBER, async reply() {} },
      { conn, bot: null, command: "استماره", text: "Biscuit Krueger" }
    );
    await clansHandler(
      { isGroup: true, isAdmin: true, isOwner: false, chat: CHAT, sender: ADMIN, mentionedJid: [MEMBER], async reply() {} },
      { conn, bot: null, command: "رفض_لقب", text: `@${MEMBER.split("@")[0]} الاسم غير مناسب للنقابة` }
    );
    assert.equal(global.db.groups[CHAT].nicknameRequests[MEMBER].status, "rejected");
    assert.equal(global.db.groups[CHAT].nicknameRequests[MEMBER].reason, "الاسم غير مناسب للنقابة");
    assert.match(conn.sent.at(-1).payload.text, /تم رفض طلب/u);

    await clansHandler(
      { isGroup: true, isAdmin: false, isOwner: false, chat: CHAT, sender: MEMBER, async reply() {} },
      { conn, bot: null, command: "طلب_لقب", text: "" }
    );
    assert.match(conn.sent.at(-1).payload.text, /تم رفض طلبك/u);
    assert.match(conn.sent.at(-1).payload.text, /الاسم غير مناسب للنقابة/u);
  } finally {
    global.fetch = originalFetch;
  }
});

test("clans: taken nickname is rejected and self-service change updates every store", async () => {
  const conn = makeConn();
  const originalFetch = global.fetch;
  global.fetch = mockCharacterFetch();
  global.db.groups[CHAT].nicknames = { [OTHER]: "Feitan Portor" };
  try {
    await clansHandler(
      { isGroup: true, isAdmin: false, isOwner: false, chat: CHAT, sender: MEMBER, async reply() {} },
      { conn, bot: null, command: "استماره", text: "Feitan Portor" }
    );
    assert.match(conn.sent.at(-1).payload.text, /محجوز/u);
    assert.equal(global.db.groups[CHAT].nicknameRequests?.[MEMBER], undefined);

    global.db.groups[CHAT].nicknames[MEMBER] = { nickname: "Kite", verification: "admin_manual" };
    global.db.groups[CHAT].receptionMembers = { [MEMBER]: { userJid: MEMBER, nickname: "Kite" } };
    await clansHandler(
      { isGroup: true, isAdmin: false, isOwner: false, chat: CHAT, sender: MEMBER, async reply() {} },
      { conn, bot: null, command: "تغيير_لقب", text: "Machi Komacine" }
    );
    const group = global.db.groups[CHAT];
    assert.equal(group.nicknames[MEMBER].nickname, "Machi Komacine");
    assert.equal(group.nicknames[MEMBER].verification, "admin_manual");
    assert.equal(group.receptionMembers[MEMBER].nickname, "Machi Komacine");
    assert.match(conn.sent.at(-1).payload.text, /تم تغيير لقبك/u);
    assert.deepEqual(conn.sent.at(-1).payload.mentions, [MEMBER]);
  } finally {
    global.fetch = originalFetch;
  }
});

test("editNickname works for a member who only has a manual nickname", async () => {
  const originalFetch = global.fetch;
  global.fetch = mockCharacterFetch();
  global.db.groups[CHAT].nicknames = { [MEMBER]: "Old Nick" };
  try {
    const result = await editNickname(CHAT, MEMBER, "Shaiapouf", null);
    assert.equal(result.ok, true, result.error || "editNickname should succeed");
    const stored = global.db.groups[CHAT].nicknames[MEMBER];
    assert.equal(typeof stored === "string" ? stored : stored.nickname, "Shaiapouf");
  } finally {
    global.fetch = originalFetch;
  }
});

test("editNickname reports unregistered members on an empty group", async () => {
  const result = await editNickname("120363044400000099@g.us", MEMBER, "Anything", null);
  assert.equal(result.ok, false);
  assert.match(result.error, /غير مسجل/u);
});

test("ghost: replayed messages are ignored and never re-sent or re-stored", async () => {
  const sock = { sent: [], async sendMessage(chat, payload) { this.sent.push({ chat, payload }); return {}; } };
  const originalFetch = global.fetch;
  global.fetch = async () => { throw new Error("ghost must not fetch"); };
  const stateFile = inState("ghost.json");
  const originalState = readJson(stateFile, null);
  global.db.settings.ownerJid = OWNER;
  writeJsonAtomic(stateFile, { on: true, edit: true, dest: "owner" });
  try {
    const normal = {
      key: { id: "CLANTEST-MSG-1", remoteJid: CHAT, participant: MEMBER, fromMe: false },
      message: { conversation: "رسالة عادية" },
    };
    await handleGhostMessage(sock, normal, null, { replay: true });
    assert.equal(sock.sent.length, 0, "replay must be ignored even when ghost is on");

    await handleGhostMessage(sock, normal, null);
    assert.equal(sock.sent.length, 0, "storing a normal message must not send anything");

    const revoke = {
      key: { id: "CLANTEST-RVK-1", remoteJid: CHAT, participant: MEMBER },
      message: { protocolMessage: { type: 0, key: { id: "CLANTEST-MSG-1", remoteJid: CHAT, fromMe: false } } },
    };
    await handleGhostMessage(sock, revoke, null);
    assert.equal(sock.sent.length, 1);
    assert.match(sock.sent[0].payload.text, /رسالة محذوفة/u);
    assert.match(sock.sent[0].payload.text, /رسالة عادية/u);
    assert.deepEqual(sock.sent[0].payload.mentions, [MEMBER]);
    assert.equal(sock.sent[0].chat, OWNER);

    await handleGhostMessage(sock, normal, null, { replay: true });
    assert.equal(sock.sent.length, 1, "replay after revoke must not add any sends");
  } finally {
    global.fetch = originalFetch;
    if (originalState === null) {
      try { fs.rmSync(stateFile); } catch {}
    } else {
      writeJsonAtomic(stateFile, originalState);
    }
  }
});
