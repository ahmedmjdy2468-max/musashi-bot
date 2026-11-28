import { test, beforeEach } from "node:test";
import assert from "node:assert/strict";
import {
  handleAntiBotMessageObservation,
  handleAntiBotGroupJoin,
  undoAntiBotKick,
  listAntiBotKickLog,
  listAntiBotWhitelist,
} from "../core/antiBot.js";

const GROUP = "120363077777777301@g.us";
const GROUP2 = "120363077777777302@g.us";
const OWNER = "966500000071@s.whatsapp.net";
const BOT_NUM = "966500000099";
const HUMAN = "966500000072@s.whatsapp.net";
const BOT = "966500000073@s.whatsapp.net";

function setupDb() {
  global.db = {
    users: {},
    groups: {
      [GROUP]: { features: { antibot: true }, blockedBotJids: [] },
      [GROUP2]: { features: { antibot: true }, blockedBotJids: [BOT] },
    },
    settings: { ownerJid: OWNER },
    securityLogs: [],
    touch: () => {},
    flushSync: () => {},
  };
}

function makeConn(kicked, sent) {
  return {
    user: { id: `${BOT_NUM}@s.whatsapp.net` },
    groupMetadata: async () => ({
      subject: "مجموعة اختبار",
      participants: [{ id: `${BOT_NUM}@s.whatsapp.net`, admin: "admin" }],
    }),
    groupParticipantsUpdate: async (chat, jids, action) => {
      kicked.push({ chat, jids, action });
      return "ok";
    },
    sendMessage: async (chat, payload) => {
      sent.push({ chat, payload });
      return { key: { id: "m1" } };
    },
  };
}

function makeMsg(sender) {
  return {
    isGroup: true,
    chat: GROUP,
    subject: "مجموعة اختبار",
    sender,
    key: { id: "A1B2C3D4E5F60718293A4B5C6D7E8F90", participant: sender },
    fromMe: false,
    isBaileys: false,
    isAdmin: false,
    isOwner: false,
  };
}

beforeEach(() => {
  setupDb();
});

test("U1) الطرد الفوري يُسجَّل في سجل الطرد والتراجع يزيل الحظر ويستثني ويعيد العضو", async () => {
  const kicked = [];
  const sent = [];
  const conn = makeConn(kicked, sent);

  const res = await handleAntiBotMessageObservation(makeMsg(BOT), { conn, bot: null });
  assert.equal(res.kicked, true, "الطرد الفوري تم");
  assert.equal(kicked.filter((k) => k.action === "remove").length, 1, "أمر طرد واحد");
  assert.ok(global.db.groups[GROUP].blockedBotJids.some((b) => String(b).includes("966500000073")), "أُضيف لقائمة حظر المجموعة");

  const log = listAntiBotKickLog(GROUP, null);
  assert.equal(log.length, 1, "سجل الطرد فيه مدخل واحد");
  assert.equal(log[0].undone, false, "لم يُتراجع بعد");
  assert.ok(log[0].indicators.length > 0, "المؤشرات مسجلة");
  assert.ok(sent.some((p) => String(p?.payload?.text || "").includes("تراجع_طرد")), "رسالة الطرد توضح أمر التراجع");

  const undo = await undoAntiBotKick(GROUP, BOT, { bot: null, conn, undoneBy: OWNER });
  assert.equal(undo.ok, true, "التراجع نجح");
  assert.equal(undo.readded, true, "أُعيدت الإضافة");
  assert.equal(undo.whitelisted, true, "أُضيف للاستثناءات");
  assert.ok(kicked.some((k) => k.action === "add" && k.jids[0] === BOT), "محاولة إعادة الإضافة عبر groupParticipantsUpdate(add)");
  assert.equal(global.db.groups[GROUP].blockedBotJids.length, 0, "أُزيل من قائمة حظر المجموعة");
  assert.ok(listAntiBotWhitelist(GROUP, null).some((j) => j === BOT), "موجود في الاستثناءات");

  const log2 = listAntiBotKickLog(GROUP, null);
  assert.equal(log2.length, 1, "السجل لم يتضخم");
  assert.equal(log2[0].undone, true, "المدخل مُعلَّم كتراجع");
  assert.equal(log2[0].undoneBy, OWNER, "من قام بالتراجع مسجل");

  kicked.length = 0;
  const res2 = await handleAntiBotMessageObservation(makeMsg(BOT), { conn, bot: null });
  assert.equal(res2.flagged, false, "لا يشتبه به بعد التراجع (استثناء)");
  assert.equal(kicked.length, 0, "لم يُطرد مرة أخرى");

  const secTypes = (global.db.securityLogs || []).map((e) => e.type);
  assert.ok(secTypes.includes("antibot_kick_undone"), "سجل تدقيق التراجع موجود");
});

test("U2) التراجع عن حساب لم يُطرد يرفض بدون أي تغيير", async () => {
  const kicked = [];
  const conn = makeConn(kicked, []);
  const undo = await undoAntiBotKick(GROUP, HUMAN, { bot: null, conn });
  assert.equal(undo.ok, false, "التراجع مرفوض");
  assert.equal(undo.notFound, true, "السبب: لا يوجد طرد مسجل");
  assert.equal(kicked.length, 0, "لم يُنفَّذ أي إجراء على واتساب");
  assert.equal(listAntiBotKickLog(GROUP, null).length, 0, "السجل فارغ");
});

test("U3) طرد عند الانضمام (group_add) يُسجَّل في السجل ويقبل التراجع", async () => {
  const kicked = [];
  const sent = [];
  const conn = makeConn(kicked, sent);
  global.db.groups[GROUP].blockedBotJids.push(BOT);

  const res = await handleAntiBotGroupJoin({ sock: conn, bot: null }, { chat: GROUP, participants: [BOT] });
  assert.equal(res.flagged.length, 1, "الحساب مُعلَّم");
  assert.equal(res.flagged[0].removed, true, "تم طرده عند الانضمام");

  const log = listAntiBotKickLog(GROUP, null);
  assert.equal(log.length, 1, "سجل الطرد فيه مدخل");
  assert.equal(log[0].action, "removed_confirmed_bot", "نوع العملية صحيح");

  const undo = await undoAntiBotKick(GROUP, BOT, { bot: null, conn, undoneBy: OWNER });
  assert.equal(undo.ok, true, "التراجع نجح");
  assert.equal(undo.readded, true, "أُعيدت الإضافة");
  assert.equal(global.db.groups[GROUP].blockedBotJids.length, 0, "أُزيل من قائمة الحظر");
  assert.ok(listAntiBotWhitelist(GROUP, null).some((j) => j === BOT), "موجود في الاستثناءات");
});
