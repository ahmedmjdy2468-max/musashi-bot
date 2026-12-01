import assert from "node:assert/strict";
import test from "node:test";
import handler, { buildSubOwnerMenuText, SUB_OWNER_BORDER } from "../modules/subs/sub_owner.js";
import beforeHook from "../modules/auto/atuo.js";
import banHandler from "../modules/owner/ban.js";

function makeDb() {
  global.db = {
    users: {},
    groups: {},
    settings: {},
    subConfigs: {},
    touch: () => {},
  };
  return global.db;
}

function makeM(overrides = {}) {
  const replies = [];
  return {
    replies,
    reply: async (t) => replies.push(t),
    react: async () => {},
    chat: overrides.chat || "111@s.whatsapp.net",
    sender: overrides.sender || "966500000001@s.whatsapp.net",
    isGroup: overrides.isGroup || false,
    isOwner: overrides.isOwner || false,
    pushName: "Tester",
    mentionedJid: overrides.mentionedJid || [],
    quoted: overrides.quoted || null,
    text: overrides.text || "",
  };
}

const SUB_BOT = { isSubBot: true, id: "966500000009", subId: "966500000009" };
const MAIN_BOT = { isSubBot: false };
const OWNER_SENDER = "966500000002@s.whatsapp.net";

function setupSubInstance() {
  makeDb();
  global.db.subConfigs["966500000009"] = {
    ownerJid: OWNER_SENDER,
    ownerPhone: "966500000002",
    ownerName: "Magdy",
    mode: "public",
    admins: [],
  };
}

test("sub-owner commands are registered Arabic-only with valid category", () => {
  const expected = [
    "خاص", "عام", "اطفاء", "اصحي", "صديق", "ازاله_صديق",
    "اصدقاء", "المحظورين", "منع_خاص", "فك_خاص", "تشغيل_ادمن", "تعطيل_ادمن",
  ];
  for (const cmd of expected) assert.ok(handler.command.includes(cmd), `missing ${cmd}`);
  for (const cmd of handler.command) assert.doesNotMatch(cmd, /[a-z]/i);
  assert.equal(handler.category, "sub");
  assert.equal(handler.command.includes("حالة"), false);
  assert.equal(handler.command.includes("بلوك"), false);
  assert.equal(handler.command.includes("فك_حظر"), false);
  assert.ok(banHandler.command.includes("بلوك"));
  assert.ok(banHandler.command.includes("فك_حظر"));
});

test("buildSubOwnerMenuText renders the ❄️ menu with 15 commands and AHMED MAGDI credits", () => {
  const text = buildSubOwnerMenuText();
  assert.ok(text.includes(SUB_OWNER_BORDER));
  assert.ok(text.includes("اوامــر صــاحـب الـبـوت الــفـرعـي"));
  for (const cmd of ["خاص", "عام", "بلوك", "فك_حظر", "اطفاء", "اصحي", "صديق", "ازاله_صديق", "اصدقاء", "المحظورين", "منع_خاص", "فك_خاص", "تشغيل_ادمن", "تعطيل_ادمن", "حالة"]) {
    assert.ok(text.includes(`┇.${cmd}`), `menu missing ${cmd}`);
  }
  assert.ok(text.includes("𝐁𝐘┇AHMED MAGDI"));
  assert.ok(!/Toki|ᏖᎾᏦᎥ|GOJO/i.test(text));
});

test("non-owner cannot use sub-owner commands", async () => {
  setupSubInstance();
  const m = makeM();
  await handler(m, { conn: {}, bot: SUB_BOT, args: [], text: "", command: "عام" });
  assert.match(m.replies[0], /صاحب البوت الفرعي/);
});

test("خاص / عام switch the sub-bot mode", async () => {
  setupSubInstance();
  const m1 = makeM({ sender: OWNER_SENDER });
  await handler(m1, { conn: {}, bot: SUB_BOT, args: [], text: "", command: "خاص" });
  assert.equal(global.db.subConfigs["966500000009"].mode, "private");
  assert.match(m1.replies[0], /الوضع الخاص/);

  const m2 = makeM({ sender: OWNER_SENDER });
  await handler(m2, { conn: {}, bot: SUB_BOT, args: [], text: "", command: "عام" });
  assert.equal(global.db.subConfigs["966500000009"].mode, "public");
});

test(".بلوك / .فك_حظر block per-instance only and never leak into global users", async () => {
  setupSubInstance();
  const target = "966500000077@s.whatsapp.net";
  const sentTexts = [];
  const sendConn = { sendMessage: async (chat, payload) => { sentTexts.push(payload.text); return { key: { id: "ban-msg" } }; } };
  const ban = makeM({ sender: OWNER_SENDER, mentionedJid: [target] });
  await banHandler(ban, { conn: sendConn, bot: SUB_BOT, text: "", command: "بلوك" });
  assert.deepEqual(global.db.subConfigs["966500000009"].blockedJids, [target]);
  assert.equal(global.db.users[target]?.banned, undefined);
  assert.match(sentTexts[0], /تم حظر/);

  const strangerBan = makeM({ mentionedJid: [target] });
  await banHandler(strangerBan, { conn: sendConn, bot: SUB_BOT, text: "", command: "بلوك" });
  assert.deepEqual(global.db.subConfigs["966500000009"].blockedJids, [target]);

  const list = makeM({ sender: OWNER_SENDER });
  await handler(list, { conn: {}, bot: SUB_BOT, args: [], text: "", command: "المحظورين" });
  assert.match(list.replies[0], /قائمة المحظورين/);
  assert.match(list.replies[0], /966500000077/);

  const unban = makeM({ sender: OWNER_SENDER, mentionedJid: [target] });
  await banHandler(unban, { conn: sendConn, bot: SUB_BOT, text: "", command: "فك_حظر" });
  assert.deepEqual(global.db.subConfigs["966500000009"].blockedJids, []);
  assert.equal(global.db.users[target]?.banned, undefined);
});

test("instance blocks are isolated between sub-bots and from the main bot", async () => {
  setupSubInstance();
  global.db.subConfigs["966500000010"] = { ownerJid: OWNER_SENDER, admins: [], mode: "public" };
  const target = "966500000077@s.whatsapp.net";
  const sendConn = { sendMessage: async () => ({ key: { id: "x" } }) };

  await banHandler(makeM({ sender: OWNER_SENDER, mentionedJid: [target] }), { conn: sendConn, bot: SUB_BOT, text: "", command: "بلوك" });
  assert.deepEqual(global.db.subConfigs["966500000009"].blockedJids, [target]);
  assert.equal(global.db.subConfigs["966500000010"].blockedJids, undefined);
  assert.equal(global.db.users[target]?.banned, undefined);

  const opts1 = { conn: {}, bot: SUB_BOT };
  const opts2 = { conn: {}, bot: { isSubBot: true, id: "966500000010", subId: "966500000010" } };
  assert.equal(await beforeHook({ chat: "120363@g.us", sender: target, isGroup: true }, opts1), true);
  assert.equal(await beforeHook({ chat: "120363@g.us", sender: target, isGroup: true }, opts2), false);

  global.db.users[target] = { banned: true };
  assert.equal(await beforeHook({ chat: "120363@g.us", sender: target, isGroup: true }, opts2), true);
  delete global.db.users[target];
});

test("main-bot ban still uses the global users list (DB compatibility)", async () => {
  makeDb();
  const target = "966500000077@s.whatsapp.net";
  const sendConn = { sendMessage: async () => ({ key: { id: "x" } }) };
  const ownerM = makeM({ sender: "966500000001@s.whatsapp.net", isOwner: true, mentionedJid: [target] });
  await banHandler(ownerM, { conn: sendConn, bot: MAIN_BOT, text: "", command: "بلوك" });
  assert.equal(global.db.users[target].banned, true);
  assert.equal(global.db.subConfigs["966500000009"]?.blockedJids, undefined);

  const list = makeM({ sender: "966500000001@s.whatsapp.net", isOwner: true });
  await handler(list, { conn: {}, bot: MAIN_BOT, args: [], text: "", command: "المحظورين" });
  assert.match(list.replies[0], /966500000077/);
});

test("صديق / ازاله_صديق / اصدقاء manage the friends whitelist", async () => {
  setupSubInstance();
  const target = "966500000088@s.whatsapp.net";
  const add = makeM({ sender: OWNER_SENDER, mentionedJid: [target] });
  await handler(add, { conn: {}, bot: SUB_BOT, args: [], text: "", command: "صديق" });
  assert.ok(global.db.subConfigs["966500000009"].friends.includes(target));

  const list = makeM({ sender: OWNER_SENDER });
  await handler(list, { conn: {}, bot: SUB_BOT, args: [], text: "", command: "اصدقاء" });
  assert.match(list.replies[0], /قائمة الأصدقاء/);

  const remove = makeM({ sender: OWNER_SENDER, mentionedJid: [target] });
  await handler(remove, { conn: {}, bot: SUB_BOT, args: [], text: "", command: "ازاله_صديق" });
  assert.equal(global.db.subConfigs["966500000009"].friends.length, 0);
});

test("اطفاء / اصحي toggle the bot per-group inside the instance scope", async () => {
  setupSubInstance();
  const chat = "120363@g.us";
  const off = makeM({ sender: OWNER_SENDER, isGroup: true, chat });
  await handler(off, { conn: {}, bot: SUB_BOT, args: [], text: "", command: "اطفاء" });
  assert.equal(global.db.subBotSpaces["966500000009"].groups[chat].subBotOff, true);
  assert.equal(global.db.groups[chat]?.subBotOff, undefined);

  const opts = { conn: {}, bot: SUB_BOT };
  assert.equal(await beforeHook({ chat, sender: "966500000099@s.whatsapp.net", isGroup: true }, opts), true);
  assert.equal(await beforeHook({ chat, sender: OWNER_SENDER, isGroup: true }, opts), false);

  const on = makeM({ sender: OWNER_SENDER, isGroup: true, chat });
  await handler(on, { conn: {}, bot: SUB_BOT, args: [], text: "", command: "اصحي" });
  assert.equal(global.db.subBotSpaces["966500000009"].groups[chat].subBotOff, false);
  assert.equal(await beforeHook({ chat, sender: "966500000099@s.whatsapp.net", isGroup: true }, opts), false);
});

test("group off state does not leak between instances or into the main bot", async () => {
  setupSubInstance();
  global.db.subConfigs["966500000010"] = { ownerJid: OWNER_SENDER, admins: [], mode: "public" };
  const chat = "120363@g.us";
  await handler(makeM({ sender: OWNER_SENDER, isGroup: true, chat }), { conn: {}, bot: SUB_BOT, args: [], text: "", command: "اطفاء" });

  const opts2 = { conn: {}, bot: { isSubBot: true, id: "966500000010", subId: "966500000010" } };
  assert.equal(await beforeHook({ chat, sender: "966500000099@s.whatsapp.net", isGroup: true }, opts2), false);

  const optsMain = { conn: {}, bot: MAIN_BOT };
  assert.equal(await beforeHook({ chat, sender: "966500000099@s.whatsapp.net", isGroup: true }, optsMain), false);
});

test("اطفاء / اصحي on the main bot write to db.groups and are enforced", async () => {
  makeDb();
  const chat = "120363@g.us";
  const ownerM = makeM({ sender: "966500000001@s.whatsapp.net", isOwner: true, isGroup: true, chat });
  await handler(ownerM, { conn: {}, bot: MAIN_BOT, args: [], text: "", command: "اطفاء" });
  assert.equal(global.db.groups[chat].subBotOff, true);

  const optsMain = { conn: {}, bot: MAIN_BOT };
  assert.equal(await beforeHook({ chat, sender: "966500000099@s.whatsapp.net", isGroup: true }, optsMain), true);
  assert.equal(await beforeHook({ chat, sender: "966500000001@s.whatsapp.net", isGroup: true, isOwner: true }, optsMain), false);
});

test("منع_خاص / فك_خاص toggle private lock", async () => {
  setupSubInstance();
  const m1 = makeM({ sender: OWNER_SENDER });
  await handler(m1, { conn: {}, bot: SUB_BOT, args: [], text: "", command: "منع_خاص" });
  assert.equal(global.db.subConfigs["966500000009"].blockPrivate, true);

  const m2 = makeM({ sender: OWNER_SENDER });
  await handler(m2, { conn: {}, bot: SUB_BOT, args: [], text: "", command: "فك_خاص" });
  assert.equal(global.db.subConfigs["966500000009"].blockPrivate, false);
});

test("before hook blocks banned users, respects friends, group-off and private-lock", async () => {
  setupSubInstance();
  const bannedUser = "966500000077@s.whatsapp.net";
  global.db.users[bannedUser] = { banned: true };

  const opts = { conn: {}, bot: SUB_BOT };
  assert.equal(await beforeHook({ chat: "120363@g.us", sender: bannedUser, isGroup: true }, opts), true);

  global.db.subConfigs["966500000009"].friends = [bannedUser];
  assert.equal(await beforeHook({ chat: "120363@g.us", sender: bannedUser, isGroup: true }, opts), false);

  const stranger = "966500000099@s.whatsapp.net";
  global.db.subConfigs["966500000009"].subBotOff = true;
  assert.equal(await beforeHook({ chat: "120363@g.us", sender: stranger, isGroup: true }, opts), true);

  global.db.subConfigs["966500000009"].subBotOff = false;
  global.db.subConfigs["966500000009"].blockPrivate = true;
  assert.equal(await beforeHook({ chat: "966500000099@s.whatsapp.net", sender: stranger, isGroup: false }, opts), true);
  assert.equal(await beforeHook({ chat: "966500000099@s.whatsapp.net", sender: bannedUser, isGroup: false }, opts), false);

  global.db.subConfigs["966500000009"].mode = "private";
  global.db.subConfigs["966500000009"].blockPrivate = false;
  assert.equal(await beforeHook({ chat: "966500000099@s.whatsapp.net", sender: stranger, isGroup: false }, opts), true);
});

test("before hook on main bot is unaffected by sub-only gates", async () => {
  makeDb();
  const opts = { conn: {}, bot: MAIN_BOT };
  const stranger = "966500000099@s.whatsapp.net";
  assert.equal(await beforeHook({ chat: "120363@g.us", sender: stranger, isGroup: true }, opts), false);
});
