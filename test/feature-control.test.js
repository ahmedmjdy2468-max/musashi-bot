/**
 * تم تحديث ملف الاختبارات هذا ليطابق البنية الفعلية الحالية لـ MUSASHI BOT v5/v6:
 * - استُبدلت المسارات القديمة المحذوفة (modules/menu.js, modules/info/help.js, core/catalog.js,
 *   core/underDev.js, system/legacy/*) بالملفات الفعلية (modules/system/menu.js, modules/system/help.js,
 *   core/commandDocs.js, core/config.js).
 * - أُزيلت اختبارات plugins_legacy المحذوفة مع الإبقاء على كافة اختبارات التحكم بالميزات والحماية
 *   وكشف البوتات والترحيب والمساعدة والبوتات الفرعية وUltraDB.
 */
import test, { beforeEach } from "node:test";
import assert from "node:assert/strict";
import { EventEmitter } from "node:events";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

import settingsHandler from "../modules/admin/settings.js";
import menuHandler, { CATEGORIES, getCategoryById } from "../modules/system/menu.js";
import helpHandler from "../modules/system/help.js";
import antiLink from "../modules/auto/anti-link.js";
import antiInsult from "../modules/auto/anti-insult.js";
import antiSpam from "../modules/auto/anti-spam.js";
import noBots from "../modules/auto/noBots.js";
import featureGate from "../modules/auto/01-feature-gate.js";
import { group as handleGroupEvent } from "../core/control.js";
import { getCommandDoc } from "../core/commandDocs.js";
import { isInstanceOwner } from "../core/config.js";
import { isFeatureEnabled, setFeatureEnabled } from "../core/features.js";
import { antiSpamGuard } from "../core/anti-spam.js";
import { sendInstallConfirmation } from "../modules/subs/sub.js";
import UltraDB from "../core/UltraDB.js";
import controlHandler from "../modules/admin/control.js";
import protectionCommands from "../modules/admin/protection_cmds.js";
import {
  attachBotDiscoveryRecorder,
  loadBotPatterns,
  matchBotPatterns,
  recordGroupMessages,
} from "../core/botDiscovery.js";

const CHAT = "120363099999999999@g.us";
const MEMBER = "887766554433@s.whatsapp.net";

function makeConn() {
  const sent = [];
  return {
    sent,
    async sendMessage(chat, payload) {
      sent.push({ chat, payload });
      return { key: { id: `test-${sent.length}` } };
    },
    async groupParticipantsUpdate(chat, participants, action) {
      sent.push({ chat, payload: { participants, action } });
      return [{ status: "200" }];
    },
  };
}

function makeMessage(overrides = {}) {
  const replies = [];
  return {
    replies,
    isGroup: true,
    isOwner: false,
    isAdmin: false,
    isBaileys: false,
    fromMe: false,
    chat: CHAT,
    sender: MEMBER,
    key: { id: `msg-${Math.random().toString(36).slice(2)}`, participant: MEMBER },
    text: "",
    async reply(text) { replies.push(String(text)); },
    ...overrides,
  };
}

beforeEach(() => {
  global.db = { groups: { [CHAT]: { features: {} } }, settings: {} };
  global.menus = {};
  global.__musashiWarnProcessed = new Set();
  antiSpamGuard.clear();
});

test("owner identity verification fails closed without a configured owner", () => {
  const oldOwner = process.env.OWNER_PHONE_NUMBER;
  const oldDeveloper = process.env.DEVELOPER_PHONE;
  delete process.env.OWNER_PHONE_NUMBER;
  delete process.env.DEVELOPER_PHONE;
  global.db.settings = {};
  try {
    assert.equal(isInstanceOwner("111111111@s.whatsapp.net", { bot: {}, conn: {} }), false);
    global.db.settings.ownerJid = "222222222@s.whatsapp.net";
    assert.equal(isInstanceOwner("222222222@s.whatsapp.net", { bot: {}, conn: {} }), true);
    assert.equal(isInstanceOwner("111111111@s.whatsapp.net", { bot: {}, conn: {} }), false);
  } finally {
    if (oldOwner !== undefined) process.env.OWNER_PHONE_NUMBER = oldOwner;
    if (oldDeveloper !== undefined) process.env.DEVELOPER_PHONE = oldDeveloper;
  }
});

test("kick and demote refuse protected targets (owner & bot)", async () => {
  const updates = [];
  const replies = [];
  const conn = { user: { id: "999999999:1@s.whatsapp.net" }, async groupParticipantsUpdate(...args) { updates.push(args); } };
  const bot = { config: { owners: [{ jid: "888888888@s.whatsapp.net" }] } };
  for (const cmd of ["طرد", "خفض"]) {
    for (const target of ["888888888@s.whatsapp.net", "999999999@s.whatsapp.net"]) {
      await controlHandler({
        chat: CHAT, sender: MEMBER, quoted: { sender: target }, mentionedJid: [],
        async reply(value) { replies.push(String(value)); },
      }, { command: cmd, conn, bot, text: "" });
    }
  }
  assert.deepEqual(updates, []);
  assert.equal(replies.length, 4);
  assert.ok(replies.every((message) => /لا يمكن (طرد|تخفيض)/u.test(message)));
});

test("the group activation list is one message and stores a selected feature centrally", async () => {
  const conn = makeConn();
  const m = makeMessage({ isAdmin: true });
  await settingsHandler(m, { conn, bot: { getAllCommands: () => [] }, command: "تفعيل", text: "" });
  assert.equal(conn.sent.length, 1);
  assert.match(conn.sent[0].payload.text, /إعدادات هذه المجموعة/u);
  assert.match(conn.sent[0].payload.text, /الطقس/u);

  const weatherIndex = (global.menus[conn.sent[0].key?.id || Object.keys(global.menus)[0]]?.featureKeys || []).indexOf("weather") + 1;
  assert.ok(weatherIndex > 0, "weather must exist in control panel");

  setFeatureEnabled("weather", false, { chatId: CHAT, isGroup: true });
  await settingsHandler(m, { conn, bot: { getAllCommands: () => [] }, command: "تفعيل", text: String(weatherIndex), args: [String(weatherIndex)] });
  assert.equal(global.db.groups[CHAT].features.weather, true);
  assert.equal(isFeatureEnabled("weather", { chatId: CHAT, isGroup: true }), true);

  conn.sent.length = 0;
  await settingsHandler(m, { conn, bot: { getAllCommands: () => [] }, command: "تفعيل", text: "" });
  assert.match(conn.sent[0].payload.text, /🟢 \*الطقس\*/u);
});

test("a non-admin cannot change group features", async () => {
  setFeatureEnabled("weather", true, { chatId: CHAT, isGroup: true });
  const m = makeMessage();
  await settingsHandler(m, { conn: makeConn(), bot: {}, command: "تعطيل", text: "الطقس", args: ["الطقس"] });
  assert.equal(global.db.groups[CHAT].features.weather, true);
  assert.match(m.replies.join("\n"), /لا تملك صلاحية التغيير/u);
});

test("main menu displays organized categories and browsing guidance", async () => {
  const conn = makeConn();
  await menuHandler(makeMessage({ pushName: "مختبر" }), {
    conn,
    bot: {
      getAllCommands: () => [
        { command: ["اوامر"], usage: ["اوامر"], category: "info" },
        { command: ["ساموراي"], usage: ["ساموراي"], category: "samurai" },
      ],
    },
    text: "",
    command: "اوامر",
  });
  const caption = conn.sent.map(item => item.payload?.text || item.payload?.caption || "").join("\n");
  assert.match(caption, /الأقسام/u);
  assert.match(caption, /\.اوامر الكل/u);
  assert.ok(CATEGORIES.length >= 21);
  assert.ok(getCategoryById(14)?.key === "samurai");
});

test("disabled games are blocked before execution and resume when enabled", async () => {
  const m = makeMessage({ body: ".سؤال" });
  setFeatureEnabled("games", false, { chatId: CHAT, isGroup: true });
  assert.equal(await featureGate(m), true);
  assert.match(m.replies.at(-1), /الألعاب.*متوقفة/u);
  setFeatureEnabled("games", true, { chatId: CHAT, isGroup: true });
  assert.equal(await featureGate(m), false);
});

test("anti-link, anti-insult and anti-spam follow their feature switches", async () => {
  const conn = makeConn();
  const m = makeMessage({ text: "https://example.com" });
  assert.equal(await antiLink(m, { conn }), false);
  setFeatureEnabled("antilink", true, { chatId: CHAT, isGroup: true });
  assert.equal(await antiLink(m, { conn }), true);
  assert.ok(conn.sent.some(item => item.payload?.delete));

  conn.sent.length = 0;
  const insult = makeMessage({ text: "كسمك يا وسخ" });
  assert.equal(await antiInsult(insult, { conn }), false); // قبل التفعيل: كلمة شديدة بلا مفعول
  setFeatureEnabled("antibad", true, { chatId: CHAT, isGroup: true });
  assert.equal(await antiInsult(makeMessage({ text: "كسمك يا وسخ" }), { conn }), true); // شديد → حذف وعقوبة
  assert.ok(conn.sent.some(item => item.payload?.delete));

  conn.sent.length = 0;
  const spamMessage = () => makeMessage({ text: "رسالة متكررة للاختبار" });
  setFeatureEnabled("antispam", true, { chatId: CHAT, isGroup: true });
  await antiSpam(spamMessage(), { conn });
  await antiSpam(spamMessage(), { conn });
  assert.equal(await antiSpam(spamMessage(), { conn }), true);
  assert.ok(conn.sent.some(item => item.payload?.delete));

  conn.sent.length = 0;
  setFeatureEnabled("antispam", false, { chatId: CHAT, isGroup: true });
  await antiSpam(spamMessage(), { conn });
  await antiSpam(spamMessage(), { conn });
  await antiSpam(spamMessage(), { conn });
  assert.equal(conn.sent.length, 0);
});

test("bot messages are not auto-removed while contact protection follows its switch", async () => {
  const conn = makeConn();
  const botMessage = makeMessage({ isBot: true, text: "رسالة آلية" });
  assert.equal(await noBots(botMessage, { conn, bot: {} }), false);
  setFeatureEnabled("antibot", true, { chatId: CHAT, isGroup: true });
  assert.equal(await noBots(botMessage, { conn, bot: {} }), false);
  assert.equal(conn.sent.some(item => item.payload?.action === "remove"), false);

  conn.sent.length = 0;
  const contactMessage = makeMessage({ message: { contactMessage: { displayName: "اختبار" } } });
  setFeatureEnabled("anticontact", false, { chatId: CHAT, isGroup: true });
  assert.equal(await noBots(contactMessage, { conn, bot: {} }), false);
  setFeatureEnabled("anticontact", true, { chatId: CHAT, isGroup: true });
  assert.equal(await noBots(contactMessage, { conn, bot: {} }), true);
  assert.ok(conn.sent.some(item => item.payload?.delete));
});

test("anti-bot legacy flags merge into one canonical group switch", () => {
  global.db.groups[CHAT] = { antiBots: false, antiBot: true };
  assert.equal(isFeatureEnabled("antibot", { chatId: CHAT, isGroup: true }), true);
  assert.equal(global.db.groups[CHAT].features.antibot, true);
  assert.equal(global.db.groups[CHAT].antiBots, true);
  assert.equal(global.db.groups[CHAT].antiBot, true);
});

test("bot discovery scans first message IDs, counts unexamined members, and waits for confirmation", async () => {
  const conn = makeConn();
  const botJid = "999999999@s.whatsapp.net";
  const adminJid = "777777777@s.whatsapp.net";
  const targetJid = "333333333@s.whatsapp.net";
  conn.user = { id: botJid };
  let metadataReads = 0;
  conn.groupMetadata = async () => {
    metadataReads++;
    return { participants: [
      { id: botJid, admin: "admin" },
      { id: adminJid, admin: "admin" },
      { id: targetJid },
      { id: "444444444@s.whatsapp.net" },
    ] };
  };

  const regularMember = makeMessage({ sender: "666666666@s.whatsapp.net" });
  await protectionCommands(regularMember, { conn, command: "كشف_البوتات", args: [] });
  assert.match(regularMember.replies.join("\n"), /للمشرفين في المجموعة فقط/u);
  assert.equal(metadataReads, 0);

  global.db.groups[CHAT].botDiscovery = {
    members: {
      [targetJid]: { jid: targetJid, aliases: [targetJid], firstMessageId: "BAEfirst-message", firstSeenAt: "2026-11-18T00:00:00.000Z" },
    },
    whitelist: [],
  };
  setFeatureEnabled("antibot", true, { chatId: CHAT, isGroup: true });
  const admin = makeMessage({ isAdmin: true, sender: adminJid });
  await protectionCommands(admin, { conn, command: "كشف_البوتات", args: [] });
  assert.equal(metadataReads, 1);
  assert.match(conn.sent[0].payload.text, /333333333.*معرّف الرسالة يبدأ بـ BAE/u);
  assert.match(conn.sent[0].payload.text, /لم يرسلوا منذ بدء التسجيل: \*2\*/u);
  assert.match(conn.sent[0].payload.text, /النتيجة تقريبية/u);
  assert.match(conn.sent[0].payload.text, /تأكيد الطرد/u);
  assert.equal(conn.sent.some(item => item.payload?.action === "remove"), false);

  const confirmation = makeMessage({ isAdmin: true, sender: adminJid, body: "تأكيد الطرد" });
  await protectionCommands.before(confirmation, { conn });
  assert.equal(conn.sent.filter(item => item.payload?.action === "remove").length, 1);
  assert.equal(conn.sent.at(-1).payload.text.includes("تم الطرد"), true);
});

test("messages.upsert discovery recorder stores only first IDs and does not alter messages", () => {
  const saved = [];
  const db = { groups: {}, flushSync() { saved.push(true); } };
  const messages = [
    {
      key: { remoteJid: CHAT, participant: MEMBER, participantAlt: "887766554433@lid", id: "3EB0" + "a".repeat(36) },
      messageTimestamp: 1_800_000_000,
      message: { conversation: "لا تحفظ نص الرسالة" },
    },
    {
      key: { remoteJid: CHAT, participant: MEMBER, id: "BAE-later" },
      messageTimestamp: 1_800_000_001,
      message: { conversation: "نص ثانٍ لا يُخزّن" },
    },
    {
      key: { remoteJid: MEMBER, id: "private-message-id" },
      message: { conversation: "رسالة خاصة لا تُسجّل" },
    },
  ];
  const original = JSON.stringify(messages);
  assert.equal(recordGroupMessages(messages, db), 1);
  const record = db.groups[CHAT].botDiscovery.members[MEMBER];
  assert.equal(record.firstMessageId, "3EB0" + "a".repeat(36));
  assert.equal(record.firstSeenAt, new Date(1_800_000_000_000).toISOString());
  assert.ok(record.aliases.includes("887766554433@lid"));
  assert.doesNotMatch(JSON.stringify(db), /لا تحفظ نص الرسالة|نص ثانٍ لا يُخزّن/u);
  assert.equal(JSON.stringify(messages), original);
  assert.equal(saved.length, 1);
});

test("bot discovery recorder attaches once to the Baileys messages.upsert event", () => {
  const ev = new EventEmitter();
  const sock = { ev };
  const db = { groups: {}, flushSync() {} };
  assert.equal(attachBotDiscoveryRecorder(sock, () => db), true);
  assert.equal(attachBotDiscoveryRecorder(sock, () => db), false);
  ev.emit("messages.upsert", {
    messages: [{
      key: { remoteJid: CHAT, participant: MEMBER, id: "BAE-upsert" },
      messageTimestamp: 1_800_000_010,
      message: { conversation: "لن يُقرأ هذا النص" },
    }],
  });
  assert.equal(db.groups[CHAT].botDiscovery.members[MEMBER].firstMessageId, "BAE-upsert");
  assert.doesNotMatch(JSON.stringify(db), /لن يُقرأ هذا النص/u);
});

test("bot discovery rules come from bot-patterns.json and enforce the configured length", () => {
  const loaded = loadBotPatterns();
  assert.equal(loaded.error, null);
  assert.deepEqual(matchBotPatterns("BAE-message", loaded.rules), [
    "معرّف الرسالة يبدأ بـ BAE (توقيع مكتبة Baileys)",
  ]);
  assert.deepEqual(matchBotPatterns("3EB0" + "a".repeat(36), loaded.rules), [
    "معرّف رسالة طويل يبدأ بـ 3EB0 (مولّد أطر البوتات)",
  ]);
  assert.deepEqual(matchBotPatterns("GOJO-ABC123XYZ", loaded.rules), [
    "معرّف الرسالة يحمل وسم إطار بوت (مثل GOJO- أو TOKI-)",
  ]);
  assert.deepEqual(matchBotPatterns("3EB0" + "a".repeat(35), loaded.rules), [
    "معرّف رسالة طويل يبدأ بـ 3EB0 (مولّد أطر البوتات)",
  ]);
  assert.deepEqual(matchBotPatterns("B7A0C2D4-E5F6-4789-A0B1-C2D3E4F5A6B7", loaded.rules), []);
});

test("bot discovery whitelist is group-scoped and exempts the member from bot removal", async () => {
  const conn = makeConn();
  const target = "333333333@s.whatsapp.net";
  const m = makeMessage({ isAdmin: true, mentionedJid: [target] });
  await protectionCommands(m, { conn, command: "استثناء", args: [] });
  assert.deepEqual(global.db.groups[CHAT].botDiscovery.whitelist, [target]);

  setFeatureEnabled("antibot", true, { chatId: CHAT, isGroup: true });
  const message = makeMessage({ sender: target, isBot: true, text: "رسالة آلية" });
  assert.equal(await noBots(message, { conn, bot: {} }), false);
  assert.equal(conn.sent.some(item => item.payload?.action === "remove"), false);

  await protectionCommands(m, { conn, command: "إلغاء_الاستثناء", args: [] });
  assert.deepEqual(global.db.groups[CHAT].botDiscovery.whitelist, []);
});

test("bot discovery refuses to scan when the bot is not a group admin", async () => {
  const conn = makeConn();
  conn.user = { id: "999999999@s.whatsapp.net" };
  conn.groupMetadata = async () => ({
    participants: [
      { id: conn.user.id },
      { id: MEMBER, admin: "admin" },
    ],
  });
  setFeatureEnabled("antibot", true, { chatId: CHAT, isGroup: true });
  const admin = makeMessage({ isAdmin: true });
  await protectionCommands(admin, { conn, command: "كشف_البوتات", args: [] });
  assert.match(admin.replies.join("\n"), /يجب أن يكون البوت مشرفاً/u);
  assert.equal(conn.sent.length, 0);
});

test("confirmed bot removal reports a safe per-member failure", async () => {
  const conn = makeConn();
  conn.user = { id: "999999999@s.whatsapp.net" };
  conn.groupMetadata = async () => ({
    participants: [
      { id: conn.user.id, admin: "admin" },
      { id: "777777777@s.whatsapp.net", admin: "admin" },
      { id: "333333333@s.whatsapp.net" },
    ],
  });
  conn.groupParticipantsUpdate = async () => { throw new Error("simulated permission failure"); };
  global.db.groups[CHAT].botDiscovery = {
    members: {
      "333333333@s.whatsapp.net": {
        jid: "333333333@s.whatsapp.net",
        aliases: ["333333333@s.whatsapp.net"],
        firstMessageId: "BAE-first",
        firstSeenAt: new Date().toISOString(),
      },
    },
    whitelist: [],
  };
  setFeatureEnabled("antibot", true, { chatId: CHAT, isGroup: true });
  const admin = makeMessage({ isAdmin: true, sender: "777777777@s.whatsapp.net" });
  await protectionCommands(admin, { conn, command: "كشف_البوتات", args: [] });

  const previousError = console.error;
  console.error = () => {};
  try {
    const confirmation = makeMessage({ isAdmin: true, sender: admin.sender, body: "تأكيد الطرد" });
    await protectionCommands.before(confirmation, { conn });
  } finally {
    console.error = previousError;
  }
  assert.match(conn.sent.at(-1).payload.text, /❌ @333333333 — فشل الطرد/u);
  assert.doesNotMatch(conn.sent.at(-1).payload.text, /simulated permission failure/u);
});

test("welcome and goodbye events obey the unified switches", async () => {
  const sent = [];
  const ctx = { config: { info: { nameBot: "MUSASHI" } }, sock: { async msgUrl(chat, text) { sent.push({ chat, text }); } } };
  const addEvent = { chat: CHAT, participants: [MEMBER], subject: "مجموعة اختبار" };
  assert.equal(await handleGroupEvent(ctx, addEvent, "add"), 9999);
  assert.equal(sent.length, 0);
  setFeatureEnabled("welcome", true, { chatId: CHAT, isGroup: true });
  await handleGroupEvent(ctx, addEvent, "add");
  assert.equal(sent.length, 1);
  assert.match(sent[0].text, /أهلاً بك/u);

  setFeatureEnabled("goodbye", true, { chatId: CHAT, isGroup: true });
  await handleGroupEvent(ctx, { ...addEvent, participants: [MEMBER] }, "remove");
  assert.equal(sent.length, 2);
  assert.match(sent[1].text, /غادر/u);
});

test("Arabic help lookup resolves commandDocs label, permissions and example", async () => {
  const doc = getCommandDoc("ضغط_فيديو");
  assert.ok(doc.length > 10 && !doc.startsWith("تنفيذ أمر"));

  const m = makeMessage({ isGroup: false, chat: MEMBER });
  await helpHandler(m, {
    args: ["ضغط_فيديو"],
    command: "مساعدة",
    prefix: ".",
    bot: { getAllCommands: () => [{ command: ["ضغط_فيديو"], category: "tools", usage: ["ضغط_فيديو"], desc: "" }] },
  });
  const help = m.replies.join("\n");
  assert.match(help, /\*\.ضغط_فيديو\*/u);
  assert.match(help, /\n_[^\n]+_/u);
  assert.match(help, /مثال الاستخدام/u);
  assert.match(help, /الصلاحية/u);
});

test("installation confirmation is sent to the original PN/LID chat", async () => {
  const conn = makeConn();
  const m = makeMessage({ isGroup: false, chat: "123456789@lid", sender: "123456789@lid", pushName: "مستخدم" });
  await sendInstallConfirmation(conn, "123456789", m, "https://example.com/image.jpg", "123456789@s.whatsapp.net");
  assert.equal(conn.sent.length, 2);
  assert.equal(conn.sent[0].chat, m.chat);
  assert.match(conn.sent[0].payload.text, /تم تفعيل وتنصيب نسختك بنجاح/u);
  assert.equal(conn.sent[1].chat, m.chat);
  assert.match(conn.sent[1].payload.text, /اوامــر صــاحـب الـبـوت الــفـرعـي/u);
  assert.match(conn.sent[1].payload.text, /AHMED MAGDI/u);
});

test("group installation confirmation goes privately to the installer before reacting", async () => {
  const conn = makeConn();
  const events = [];
  const m = makeMessage({
    isGroup: true,
    chat: CHAT,
    sender: "123456789@lid",
    async react(emoji) { events.push(`react:${emoji}`); },
  });
  conn.sendMessage = async (chat, payload) => {
    events.push(`send:${chat}`);
    conn.sent.push({ chat, payload });
    return { key: { id: "confirmation-sent" } };
  };

  await sendInstallConfirmation(conn, "123456789", m, "https://example.com/image.jpg", "123456789@s.whatsapp.net");

  assert.equal(conn.sent[0].chat, m.sender);
  assert.equal(conn.sent[1].chat, m.sender);
  assert.match(conn.sent[1].payload.text, /اوامــر صــاحـب الـبـوت الــفـرعـي/u);
  assert.deepEqual(events, [`send:${m.sender}`, `send:${m.sender}`, "react:✅"]);
});

test("UltraDB db.getGroup and db.setGroup persist group metadata atomically", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "musashi-db-group-"));
  const file = path.join(dir, "database.json");
  try {
    const db = new UltraDB(file);
    const group = db.getGroup(CHAT);
    assert.ok(group);
    group.welcome = true;
    assert.equal(db.groups[CHAT].welcome, true);
    db.setGroup(CHAT, { antilink: true });
    assert.equal(db.getGroup(CHAT).antilink, true);
    db.flushSync();
    assert.deepEqual(JSON.parse(fs.readFileSync(file, "utf8")).groups[CHAT], { welcome: true, antilink: true, jid: CHAT });
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
