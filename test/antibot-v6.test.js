import { test, beforeEach } from "node:test";
import assert from "node:assert/strict";
import {
  inspectAccountIndicators,
  isKnownBotInAnyGroup,
  handleAntiBotMessageObservation,
} from "../core/antiBot.js";
import { matchBotPatternRules, loadBotPatterns } from "../core/botDiscovery.js";

const GROUP_A = "120363077777777001@g.us";
const GROUP_B = "120363077777777002@g.us";
const OWNER = "966500000061@s.whatsapp.net";
const BOT_NUM = "966500000099";
const HUMAN = "966500000062@s.whatsapp.net";
const BOT = "966500000063@s.whatsapp.net";

function setupDb() {
  global.db = {
    users: {},
    groups: {
      [GROUP_A]: { features: { antibot: true }, blockedBotJids: [BOT] },
      [GROUP_B]: { features: { antibot: true }, blockedBotJids: [] },
    },
    settings: { ownerJid: OWNER },
    securityLogs: [],
    touch: () => {},
    flushSync: () => {},
  };
}

beforeEach(() => {
  setupDb();
});

test("A1) قواعد صارمة: بصمة 3EB0 بطول 12 وصيغة UUID → مؤكدة", () => {
  const { rules } = loadBotPatterns();
  const short = matchBotPatternRules("3EB0A1B2C3D4", rules);
  assert.ok(short.some((r) => r.id === "baileys_3eb0_short" && r.strict), "قاعدة 3EB0-12 صارمة موجودة");

  const strictInspection = inspectAccountIndicators(GROUP_B, HUMAN, { messageId: "3EB0A1B2C3D4", scope: null, strict: true });
  assert.equal(strictInspection.confidence, "confirmed");
  assert.ok(strictInspection.indicators.length > 0);

  const uuid = "0f1e2d3c-4b5a-6978-8796-a5b4c3d2e1f0";
  const uuidInspection = inspectAccountIndicators(GROUP_B, HUMAN, { messageId: uuid, scope: null, strict: true });
  assert.equal(uuidInspection.confidence, "confirmed", "UUID بصيغة إطار برمجي يُعتبر مؤكداً");
});

test("A2) قواعد غير صارمة → شبهة فقط، والهوية الرسمية السليمة لا تُشتبه", () => {
  const baileys22 = inspectAccountIndicators(GROUP_B, HUMAN, { messageId: "3EB0ABCDEFGHIJKLMNOPQR", scope: null });
  assert.equal(baileys22.confidence, "suspicious", "3EB0 بطول 22 (مولّد Baileys) شبهة للمراجعة");

  const lowerHex = "a".repeat(32);
  const hexInspection = inspectAccountIndicators(GROUP_B, HUMAN, { messageId: lowerHex, scope: null });
  assert.equal(hexInspection.confidence, "suspicious", "سداسي صغير 32 خانة شبهة للمراجعة");

  const official = "A1B2C3D4E5F60718293A4B5C6D7E8F90";
  const cleanInspection = inspectAccountIndicators(GROUP_B, HUMAN, { messageId: official, scope: null });
  assert.equal(cleanInspection.confidence, "none", "هوية رسمية سليمة (سداسي كبير 32) لا تُشتبه");
});

test("A3) الذاكرة العابرة للمجموعات: بوت مطرود من مجموعة أخرى يُكشف فوراً", () => {
  assert.equal(isKnownBotInAnyGroup(GROUP_B, BOT, [], null), true, "مطرود من المجموعة A");
  assert.equal(isKnownBotInAnyGroup(GROUP_B, HUMAN, [], null), false, "حساب نظيف");

  const inspection = inspectAccountIndicators(GROUP_B, BOT, { messageId: "A1B2C3D4E5F60718293A4B5C6D7E8F90", scope: null });
  assert.equal(inspection.confidence, "confirmed", "بوت متكرر → مؤكد فوراً حتى بهوية سليمة");
  assert.ok(inspection.indicators.some((t) => t.includes("مجموعة أخرى")), "المؤشر العابر للمجموعات ظاهر");
});

test("A4) الطرد الفوري عند أول رسالة لمعروف بالحظر عبر المجموعات + قائمة الحظر والتسجيل", async () => {
  const kicked = [];
  const sent = [];
  const conn = {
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
      sent.push(payload);
      return { key: { id: "x1" } };
    },
  };
  const m = {
    isGroup: true,
    chat: GROUP_B,
    subject: "مجموعة اختبار",
    sender: BOT,
    key: { id: "A1B2C3D4E5F60718293A4B5C6D7E8F90", participant: BOT },
    fromMe: false,
    isBaileys: false,
    isAdmin: false,
    isOwner: false,
  };
  const res = await handleAntiBotMessageObservation(m, { conn, bot: null });
  assert.equal(res.flagged, true, "الرسالة مُعلَّمة");
  assert.equal(res.kicked, true, "الطرد الفوري من أول رسالة");
  assert.equal(kicked.length, 1);
  assert.equal(kicked[0].action, "remove");
  assert.ok(global.db.groups[GROUP_B].blockedBotJids.some((b) => String(b).includes("966500000063")), "أُضيف لقائمة حظر المجموعة الثانية");
  assert.ok(sent.some((p) => String(p.text).includes("طرد فوري")), "إشعار الإدارة وصل");
});

test("A5) الحساب السليم لا يُطرد ولا يُشتبه به", async () => {
  const kicked = [];
  const conn = {
    user: { id: `${BOT_NUM}@s.whatsapp.net` },
    groupMetadata: async () => ({ subject: "g", participants: [{ id: `${BOT_NUM}@s.whatsapp.net`, admin: "admin" }] }),
    groupParticipantsUpdate: async (chat, jids, action) => {
      kicked.push(jids);
      return "ok";
    },
    sendMessage: async () => ({ key: { id: "x2" } }),
  };
  const m = {
    isGroup: true,
    chat: GROUP_B,
    subject: "g",
    sender: HUMAN,
    key: { id: "A1B2C3D4E5F60718293A4B5C6D7E8F90", participant: HUMAN },
    fromMe: false,
    isBaileys: false,
    isAdmin: false,
    isOwner: false,
  };
  const res = await handleAntiBotMessageObservation(m, { conn, bot: null });
  assert.equal(res.flagged, false, "لا شبهة على الحساب السليم");
  assert.equal(kicked.length, 0, "لا طرد");
});
