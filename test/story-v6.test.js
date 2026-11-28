import assert from "node:assert/strict";
import test from "node:test";
import story, { buildStatusRecipients } from "../modules/admin/story.js";

const OWNER = "966500000000@s.whatsapp.net";
const ADMIN = "966500000002@s.whatsapp.net";
const MEMBER = "966500000006@s.whatsapp.net";
const GRP = "120363100000000010@g.us";

function setupDB() {
  global.db = {
    users: {},
    groups: {},
    settings: { ownerJid: OWNER },
    subConfigs: {},
    securityEvents: [],
    touch: () => {},
    flushSync: () => {},
  };
  return global.db;
}

function makeM(overrides = {}) {
  const replies = [];
  return {
    replies,
    reply: async (t) => replies.push(t),
    chat: overrides.chat || GRP,
    sender: overrides.sender || ADMIN,
    isGroup: overrides.isGroup ?? true,
    isAdmin: overrides.isAdmin ?? true,
    isOwner: overrides.isOwner || false,
    pushName: "Tester",
    text: overrides.text || "",
    mentionedJid: [],
    quoted: overrides.quoted || null,
  };
}

const conn = () => {
  const sent = [];
  return {
    sent,
    async sendMessage(chat, payload, opts) {
      sent.push({ chat, payload, opts });
      return { key: { id: `s-${sent.length}` } };
    },
  };
};

test("T1) status reaches real recipients: contacts + publisher, not only the publisher", async () => {
  setupDB();
  global.db.users[MEMBER] = {};
  global.db.users[OWNER] = {};
  const c = conn();
  const m = makeM({ text: "مرحباً بالجميع" });
  await story(m, { conn: c, bot: { isSubBot: false }, text: "مرحباً بالجميع" });

  const call = c.sent[0];
  assert.equal(call.chat, "status@broadcast");
  const list = call.opts.statusJidList;
  assert.ok(list.includes(ADMIN), "publisher must be a recipient");
  assert.ok(list.includes(MEMBER), "known contacts must receive the status");
  assert.equal(list.length, 3);
  assert.match(m.replies[0], /المستلمون: \*3\*/);
});

test("T2) banned and instance-blocked users are excluded from status recipients", () => {
  setupDB();
  global.db.users[MEMBER] = { banned: true };
  global.db.users[OWNER] = {};
  global.db.subConfigs["966500000009"] = { blockedJids: [OWNER] };
  const list = buildStatusRecipients(ADMIN, { isSubBot: true, id: "966500000009", subId: "966500000009" });
  assert.ok(list.includes(ADMIN));
  assert.ok(!list.includes(MEMBER), "globally banned must be excluded");
  assert.ok(!list.includes(OWNER), "instance-blocked must be excluded");
  assert.equal(list.length, 1);
});

test("T3) '.استوري لي <نص>' publishes privately to the publisher only", async () => {
  setupDB();
  global.db.users[MEMBER] = {};
  const c = conn();
  const m = makeM({ text: "لي سلام خاص" });
  await story(m, { conn: c, bot: { isSubBot: false }, text: "لي سلام خاص" });
  assert.deepEqual(c.sent[0].opts.statusJidList, [ADMIN]);
  assert.ok(String(c.sent[0].payload.text).includes("سلام"));
  assert.match(m.replies[0], /المستلمون: \*1\*/);
  assert.match(m.replies[0], /خاص بك فقط/);

  const empty = makeM({ text: "لي" });
  await story(empty, { conn: c, bot: { isSubBot: false }, text: "لي" });
  assert.equal(c.sent.length, 1);
  assert.match(empty.replies[0], /أرسل نصًا/);
});

test("T4) publish permissions: member denied in group, non-owner denied in private", async () => {
  setupDB();
  const c = conn();
  const memberInGroup = makeM({ sender: MEMBER, isAdmin: false });
  await story(memberInGroup, { conn: c, bot: { isSubBot: false }, text: "x" });
  assert.equal(c.sent.length, 0);
  assert.match(memberInGroup.replies[0], /للمشرفين/);

  const strangerPrivate = makeM({ chat: MEMBER, sender: MEMBER, isGroup: false, isAdmin: false });
  await story(strangerPrivate, { conn: c, bot: { isSubBot: false }, text: "x" });
  assert.equal(c.sent.length, 0);
  assert.match(strangerPrivate.replies[0], /للمشرفين/);

  const ownerPrivate = makeM({ chat: OWNER, sender: OWNER, isGroup: false, isOwner: true });
  await story(ownerPrivate, { conn: c, bot: { isSubBot: false }, text: "تقرير اليوم" });
  assert.equal(c.sent.length, 1);
  assert.equal(c.sent[0].chat, "status@broadcast");
  assert.ok(String(c.sent[0].payload.text).includes("تقرير اليوم"));
});

test("T5) quoted image is downloaded and posted as media status", async () => {
  setupDB();
  const c = conn();
  let downloaded = 0;
  const m = makeM({
    quoted: {
      mimetype: "image/jpeg",
      caption: "",
      sender: MEMBER,
      download: async () => { downloaded++; return Buffer.from("img"); },
    },
    text: "",
  });
  await story(m, { conn: c, bot: { isSubBot: false }, text: "" });
  assert.equal(downloaded, 1);
  assert.equal(c.sent[0].chat, "status@broadcast");
  assert.ok(c.sent[0].payload.image);
  assert.equal(c.sent[0].payload.caption, undefined);
});

test("T6) send failure reports an error instead of fake success", async () => {
  setupDB();
  const failing = {
    async sendMessage() { throw new Error("network down"); },
  };
  const m = makeM({ text: "hello" });
  await story(m, { conn: failing, bot: { isSubBot: false }, text: "hello" });
  assert.match(m.replies[0], /تعذّر نشر/);
});
