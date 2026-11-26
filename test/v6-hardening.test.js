/**
 * 🔱 MUSASHI BOT · test/v6-hardening.test.js
 * - عزل أوامر النظام (شل/تقييم) للمالك الأساسي فقط مع منع أصحاب البوتات الفرعية.
 * - سجل الأحداث الأمنية لكل رفض وتنفيذ.
 * - الاستقبال: منع تكرار الألقاب، نقاط الداعي مرة واحدة فقط حتى بعد المغادرة وإعادة التسجيل.
 */
import test from "node:test";
import assert from "node:assert/strict";

import shellHandler from "../modules/owner/shell.js";
import systemToggle from "../modules/owner/systemToggle.js";
import evalHandler from "../modules/owner/eval.js";
import { recordSecurityEvent, getSecurityEvents } from "../core/securityLog.js";
import {
  beginReceptionForAddedMembers,
  handleReceptionMessage,
  removeGroupNicknamesWhenMembersLeave,
} from "../core/reception.js";
import receptionHandler from "../modules/admin/reception.js";

const CHAT = "120363044444444444@g.us";
const OWNER = "966500000041@s.whatsapp.net";
const SUB_OWNER = "966500000042";
const MEMBER = "966500000043@s.whatsapp.net";
const INVITER = "966500000044@s.whatsapp.net";
const OTHER_MEMBER = "966500000045@s.whatsapp.net";

function setupDb() {
  global.db = {
    users: {},
    groups: {
      [CHAT]: {
        features: { reception: true },
        receptionInviteLink: "https://chat.whatsapp.com/HardeningLink12345",
        rules: "قوانين الاختبار",
        receptionWelcomeText: "أهلاً بك",
      },
    },
    settings: { ownerJid: OWNER, systemCommandsEnabled: true },
    subConfigs: { sub1: { ownerLid: SUB_OWNER } },
    touch: () => {},
    flushSync: () => {},
    securityLogs: [],
  };
}

function makeM({ sender = OWNER, chat = CHAT, replyText = null } = {}) {
  const replies = [];
  return {
    sender,
    chat,
    replies,
    reply: async (t) => {
      replies.push(String(t));
      return { key: { id: "r" } };
    },
    react: async () => {},
    ...(replyText ? { text: replyText } : {}),
  };
}

function makeConn() {
  const sent = [];
  return {
    sent,
    sendMessage: async (chat, payload) => {
      sent.push({ chat, payload });
      return { key: { id: `s${sent.length}` } };
    },
  };
}

test("S1) أمر الشل مرفوض لصاحب البوت الفرعي ويُسجّل في سجل الأمن", async () => {
  setupDb();
  const m = makeM({ sender: SUB_OWNER });
  await shellHandler(m, { text: "echo hacked", bot: { isSubBot: true, subId: "sub1", id: "sub1" } });
  assert.match(m.replies[0], /النظام متاحة للمالك/);
  assert.equal(shellHandler.noSub, true, "الشل عليه noSub في منظّم الأوامر");
  const events = getSecurityEvents({ chatId: CHAT });
  assert.ok(events.some((e) => e.type === "system_command_denied" && e.reason === "shell"), "حدث رفض مسجّل");
});

test("S2) أمر التقييم مرفوض لصاحب البوت الفرعي ويُسجّل في سجل الأمن", async () => {
  setupDb();
  const m = makeM({ sender: SUB_OWNER });
  await evalHandler(m, { text: "process.exit", bot: { isSubBot: true, subId: "sub1", id: "sub1" } });
  assert.match(m.replies[0], /النظام متاحة للمالك/);
  assert.equal(evalHandler.noSub, true);
  const events = getSecurityEvents({ chatId: CHAT });
  assert.ok(events.some((e) => e.type === "system_command_denied" && e.reason === "eval"));
});

test("S3) الشل يعمل للمالك الأساسي ويُسجّل التنفيذ في سجل الأمن", async () => {
  setupDb();
  const m = makeM({ sender: OWNER });
  await shellHandler(m, { text: "echo musashi-v6-ok", bot: { isSubBot: false } });
  assert.match(m.replies[0], /musashi-v6-ok/);
  const events = getSecurityEvents({ chatId: CHAT });
  assert.ok(events.some((e) => e.type === "system_command_exec" && /musashi-v6-ok/.test(e.reason)), "حدث تنفيذ مسجّل");
});

test("R1) اللقب نفسه مرفوض لعضو ثانٍ داخل مجموعة الاستقبال نفسها", async () => {
  setupDb();
  const conn = makeConn();
  const first = await handleReceptionMessage({
    isGroup: true, chat: CHAT, sender: MEMBER, body: "Naruto", key: { participant: MEMBER },
  });
  assert.equal(first, false, "لا تسجيل بدون بدء استقبال");

  await beginReceptionForAddedMembers({ sock: makeConn() }, { chat: CHAT, participants: [MEMBER], author: INVITER });
  const ok1 = await handleReceptionMessage({
    isGroup: true, chat: CHAT, sender: MEMBER, body: "Naruto", key: { participant: MEMBER },
  });
  assert.match(ok1, /من الشخص الذي أضافك/);

  await beginReceptionForAddedMembers({ sock: makeConn() }, { chat: CHAT, participants: [OTHER_MEMBER], author: INVITER });
  const ok2 = await handleReceptionMessage({
    isGroup: true, chat: CHAT, sender: OTHER_MEMBER, body: "Naruto", key: { participant: OTHER_MEMBER },
  });
  assert.match(ok2, /مستخدم بالفعل|اختر لقباً آخر/u);
  assert.equal(conn.sent.length, 0);
});

test("R2) نقاط الداعي تُحتسب مرة واحدة فقط حتى مع المغادرة وإعادة التسجيل", async () => {
  setupDb();
  await beginReceptionForAddedMembers({ sock: makeConn() }, { chat: CHAT, participants: [MEMBER], author: INVITER });
  await handleReceptionMessage({ isGroup: true, chat: CHAT, sender: MEMBER, body: "Naruto", key: { participant: MEMBER } });
  const done = await handleReceptionMessage({ isGroup: true, chat: CHAT, sender: MEMBER, body: "صديقي فهد", key: { participant: MEMBER }, sock: makeConn() });
  assert.match(done, /اكتمل تسجيلك/u);
  const settings = global.db.groups[CHAT];
  assert.equal(settings.receptionPoints[INVITER], 1, "أول تسجيل = نقطة واحدة");

  await removeGroupNicknamesWhenMembersLeave({ chat: CHAT, participants: [MEMBER] });
  assert.equal(settings.receptionRegistrations[MEMBER], undefined, "التسجيل حُذف مع المغادرة");

  await beginReceptionForAddedMembers({ sock: makeConn() }, { chat: CHAT, participants: [MEMBER], author: INVITER });
  await handleReceptionMessage({ isGroup: true, chat: CHAT, sender: MEMBER, body: "Naruto", key: { participant: MEMBER } });
  await handleReceptionMessage({ isGroup: true, chat: CHAT, sender: MEMBER, body: "صديقي فهد", key: { participant: MEMBER }, sock: makeConn() });

  assert.equal(settings.receptionPoints[INVITER], 1, "لا نقطة إضافية بعد إعادة التسجيل");
  assert.equal(settings.receptionAwardedInvites[MEMBER], INVITER, "سجل المكافأة محفوظ");
  assert.ok(settings.receptionRegistrations[MEMBER], "إعادة التسجيل تعمل طبيعياً");
});

test("R3) المغادرة تحذف اللقب والتسجيل وتُبقي نقاط الداعي", async () => {
  setupDb();
  await beginReceptionForAddedMembers({ sock: makeConn() }, { chat: CHAT, participants: [MEMBER], author: INVITER });
  await handleReceptionMessage({ isGroup: true, chat: CHAT, sender: MEMBER, body: "Naruto", key: { participant: MEMBER } });
  await handleReceptionMessage({ isGroup: true, chat: CHAT, sender: MEMBER, body: "صديقي فهد", key: { participant: MEMBER }, sock: makeConn() });
  const settings = global.db.groups[CHAT];

  const removed = await removeGroupNicknamesWhenMembersLeave({ chat: CHAT, participants: [MEMBER] });
  assert.equal(removed >= 1, true);
  assert.equal(settings.receptionMembers[MEMBER], undefined);
  assert.equal(settings.nicknames[MEMBER], undefined);
  assert.equal(settings.receptionPoints[INVITER], 1, "نقاط الداعي محفوظة");
});

test("S5) تنفيذ أوامر النظام معطّل افتراضياً حتى للمالك الأساسي حتى يفعّله", async () => {
  setupDb();
  global.db.settings.systemCommandsEnabled = undefined;
  const conn = makeConn();
  const m = makeM({ sender: OWNER });
  await shellHandler(m, { conn, bot: null, command: "شيرنق", text: "echo test" });
  assert.ok(m.replies.some((t) => /معطّل افتراضياً/.test(t)), "الرفض بسبب التعطيل الافتراضي");
  assert.ok(!conn.sent.some((s) => String(s.payload?.text || "").includes("musashi-v6-ok")), "لم يُنفَّذ أي أمر");

  await systemToggle(makeM({ sender: OWNER }), { conn, bot: null, command: "تشغيل_تنفيذ" });
  assert.equal(global.db.settings.systemCommandsEnabled, true, "التفعيل نجح");

  const m2 = makeM({ sender: OWNER });
  await shellHandler(m2, { conn, bot: { isSubBot: false }, command: "شيرنق", text: "echo musashi-v6-ok" });
  assert.ok(m2.replies.some((t) => t.includes("musashi-v6-ok")), "بعد التفعيل يعمل");
});

test("S6) أمر التفعيل/الإيقاف محجوز للمالك الأساسي", async () => {
  setupDb();
  global.db.settings.systemCommandsEnabled = false;
  const conn = makeConn();
  const m = makeM({ sender: SUB_OWNER });
  await systemToggle(m, { conn, bot: { isSubBot: true, subId: "sub1", id: "sub1" }, command: "تشغيل_تنفيذ" });
  assert.ok(m.replies.some((t) => /للمالك الأساسي فقط/.test(t)), "صاحب البوت الفرعي مرفوض");
  assert.notEqual(global.db.settings.systemCommandsEnabled, true, "لم يُفعّل");
});

test("S4) سجل الأمن محدود الحجم ولا يتضخم", () => {
  setupDb();
  for (let i = 0; i < 400; i++) {
    recordSecurityEvent({ chatId: CHAT, sender: OWNER, type: "t", reason: `r${i}`, action: "x" });
  }
  assert.equal(global.db.securityLogs.length <= 300, true);
});
