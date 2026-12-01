import assert from "node:assert/strict";
import test from "node:test";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { loadBotPatterns, matchBotPatterns, matchBotPatternRules } from "../core/botDiscovery.js";
import {
  handleAntiBotMessageObservation,
  clearAntiBotRuntimeTrackers,
} from "../core/antiBot.js";
import { getCommandDoc } from "../core/commandDocs.js";
import { normalizeArabic } from "../core/normalizeArabic.js";

const OWNER = "966500000000@s.whatsapp.net";
const BOT_JID = "966500000009@s.whatsapp.net";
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

function makeConn({ isBotAdmin = true } = {}) {
  const sent = [];
  return {
    user: { id: BOT_JID },
    sent,
    async sendMessage(chat, payload) {
      sent.push({ chat, payload });
      return { key: { id: `s-${sent.length}` } };
    },
    async groupMetadata() {
      return {
        subject: "مجموعة اختبار",
        announce: false,
        locked: false,
        participants: [
          { id: BOT_JID, admin: isBotAdmin ? "admin" : null },
          { id: MEMBER, admin: null },
        ],
      };
    },
    async groupParticipantsUpdate(chat, targets, action) {
      this.updates = this.updates || [];
      this.updates.push({ chat, targets, action });
      return [{ status: "200" }];
    },
  };
}

function makeMsg(overrides = {}) {
  const replies = [];
  return {
    replies,
    reply: async (t) => replies.push(String(t)),
    react: async () => {},
    isGroup: true,
    isOwner: false,
    isAdmin: false,
    fromMe: false,
    isBaileys: false,
    chat: GRP,
    sender: MEMBER,
    subject: "مجموعة اختبار",
    mentionedJid: [],
    quoted: null,
    text: "",
    body: "",
    pushName: "مختبِر",
    key: { id: `k-${Math.random().toString(36).slice(2)}`, participant: MEMBER },
    ...overrides,
  };
}

const BOT_OBJ = { isSubBot: false };

test("A1) bot-patterns v2: framework IDs match, official/iOS hyphen IDs do NOT", () => {
  const { rules, error } = loadBotPatterns();
  assert.equal(error, null);
  assert.ok(rules.length >= 3);
  const noHyphenRule = rules.every((r) => r.id !== "hyphen_in_id");
  assert.ok(noHyphenRule, "قاعدة الشرطة الخاطئة يجب أن تكون محذوفة");

  const cases = [
    ["GOJO-ABC123XYZ", true],
    ["TOKI_AB12CD", true],
    ["3EB0B430B6F8B4C2C1D2E3F4A5B6C7", true],
    ["BAE5A1B2C3D4E5F6A7B8", true],
    ["3EB0B430B6F8B4C2C1D2", false],
    ["B7A0C2D4-E5F6-4789-A0B1-C2D3E4F5A6B7", false],
    ["3EB0B8F07C5E1A2D3C4B", false],
    ["F3A9C2B1D4E5F6A7B8C9D0E1", false],
  ];
  for (const [id, expected] of cases) {
    const matched = matchBotPatterns(id, rules).length > 0;
    assert.equal(matched, expected, `معرّف ${id} يجب أن يكون ${expected ? "مطابقاً" : "غير مطابق"}`);
  }
});

test("A2) strict flag: 3EB0-long and framework rules promote, BAE does not", () => {
  const { rules } = loadBotPatterns();
  const gojo = matchBotPatternRules("GOJO-ABC123XYZ", rules);
  assert.equal(gojo.length, 1);
  assert.equal(gojo[0].strict, true);

  const long = matchBotPatternRules("3EB0B430B6F8B4C2C1D2E3F4A5B6C7", rules);
  assert.equal(long.length, 1);
  assert.equal(long[0].strict, true);

  const bae = matchBotPatternRules("BAE5A1B2C3D4E5F6A7B8", rules);
  assert.equal(bae.length, 1);
  assert.notEqual(bae[0].strict, true);
});

test("A3) confirmed bot is kicked instantly on first message (strict mode)", async () => {
  setupDB();
  clearAntiBotRuntimeTrackers();
  global.db.groups[GRP] = { features: { antibot: true, antibot_strict: true } };
  const conn = makeConn({ isBotAdmin: true });
  const m = makeMsg({ sender: MEMBER, key: { id: "GOJO-ABC123XYZ", participant: MEMBER } });

  const res = await handleAntiBotMessageObservation(m, { conn, bot: BOT_OBJ });
  assert.equal(res.flagged, true);
  assert.equal(res.kicked, true);

  const kicks = (conn.updates || []).filter((u) => u.action === "remove");
  assert.equal(kicks.length, 1);
  assert.deepEqual(kicks[0].targets, [MEMBER]);
  assert.deepEqual(global.db.groups[GRP].blockedBotJids.map((j) => j.split("@")[0]), [MEMBER.split("@")[0]]);
  assert.ok(conn.sent.some((s) => String(s.payload.text || "").includes("طرد فوري")));
});

test("A4) suspicious bot (BAE, non-strict rule) is flagged for review but NOT kicked", async () => {
  setupDB();
  clearAntiBotRuntimeTrackers();
  global.db.groups[GRP] = { features: { antibot: true, antibot_strict: true } };
  const conn = makeConn({ isBotAdmin: true });
  const m = makeMsg({ sender: MEMBER, key: { id: "BAE5A1B2C3D4E5F6A7B8", participant: MEMBER } });

  const res = await handleAntiBotMessageObservation(m, { conn, bot: BOT_OBJ });
  assert.equal(res.flagged, true);
  assert.equal(res.kicked, undefined);
  assert.equal(res.confidence, "suspicious");
  assert.equal((conn.updates || []).length, 0);
  assert.equal((global.db.groups[GRP].blockedBotJids || []).length, 0);
});

test("A5) regular human message is never flagged", async () => {
  setupDB();
  clearAntiBotRuntimeTrackers();
  global.db.groups[GRP] = { features: { antibot: true, antibot_strict: true } };
  const conn = makeConn({ isBotAdmin: true });
  const m = makeMsg({ sender: MEMBER, key: { id: "3EB0B8F07C5E1A2D3C4B", participant: MEMBER } });

  const res = await handleAntiBotMessageObservation(m, { conn, bot: BOT_OBJ });
  assert.equal(res.flagged, false);
  assert.equal((conn.updates || []).length, 0);
});

test("A6) admins and owners are exempt from observation", async () => {
  setupDB();
  clearAntiBotRuntimeTrackers();
  global.db.groups[GRP] = { features: { antibot: true, antibot_strict: true } };
  const conn = makeConn({ isBotAdmin: true });
  const m = makeMsg({ isAdmin: true, sender: MEMBER, key: { id: "GOJO-ABC123XYZ", participant: MEMBER } });

  const res = await handleAntiBotMessageObservation(m, { conn, bot: BOT_OBJ });
  assert.equal(res.flagged, false);
  assert.equal(res.exempt, true);
});

test("A7) new admin commands are registered Arabic-only with valid docs", async () => {
  const groupMeta = (await import("../modules/admin/group_meta.js")).default;
  const res2 = (await import("../modules/admin/res2.js")).default;
  const welcomeRules = (await import("../modules/admin/welcome-rules.js")).default;
  const modes = (await import("../modules/admin/modes.js")).default;
  const story = (await import("../modules/admin/story.js")).default;
  const protectionCmds = (await import("../modules/admin/protection_cmds.js")).default;

  assert.ok(groupMeta.command.includes("وصف"));
  assert.ok(groupMeta.command.includes("اسم"));
  assert.ok(res2.command.includes("قبول"));
  assert.ok(welcomeRules.command.includes("ترحيب"));
  assert.ok(modes.command.includes("اوضاع"));
  assert.ok(story.command.includes("استوري"));
  assert.ok(protectionCmds.command.includes("كشف_بوتات"));

  const all = [groupMeta, res2, welcomeRules, modes, story, protectionCmds];
  for (const mod of all) {
    for (const cmd of mod.command) assert.doesNotMatch(cmd, /[a-z]/i, `أمر غير عربي: ${cmd}`);
    for (const usage of mod.usage) {
      const word = usage.split(/[\s/]+/)[0];
      assert.ok(
        mod.command.some((c) => normalizeArabic(c) === normalizeArabic(word)),
        `كلمة الاستخدام «${word}» ليست ضمن أوامر الوحدة`
      );
    }
  }
  for (const mod of all) assert.ok(mod.category, "كل وحدة تحتاج category");
  assert.equal(modes.category, "admin");
  assert.equal(story.category, "admin");
});

test("A8) new admin commands have real docs", () => {
  for (const word of ["كشف_بوتات", "وصف", "اسم", "قبول", "ترحيب", "اوضاع", "استوري"]) {
    const doc = getCommandDoc(word);
    assert.doesNotMatch(doc, /^تنفيذ أمر/, `لا يوجد شرح للأمر ${word}`);
  }
});

test("A9) .ترحيب sets a custom welcome message for the group", async () => {
  setupDB();
  global.db.groups[GRP] = {};
  const conn = makeConn();
  const welcomeRules = (await import("../modules/admin/welcome-rules.js")).default;
  const m = makeMsg({ isAdmin: true, isOwner: true, text: "أهلاً {name} في {group}" });
  const repliesBefore = m.replies.length;
  await welcomeRules(m, { conn, bot: BOT_OBJ, command: "ترحيب", text: "أهلاً {name} في {group}", args: ["أهلاً", "{name}", "في", "{group}"] });
  assert.ok(m.replies.length > repliesBefore);
  assert.equal(global.db.groups[GRP].welcomeMessage, "أهلاً {name} في {group}");
});

test("A10) .اوضاع renders a modes board with feature states", async () => {
  setupDB();
  global.db.groups[GRP] = { features: { antibot: true, antilink: true } };
  const conn = makeConn();
  const modes = (await import("../modules/admin/modes.js")).default;
  const m = makeMsg({ isAdmin: true });
  await modes(m, { conn, bot: BOT_OBJ });
  assert.ok(m.replies.length === 0, "الرد يُرسل عبر conn.sendMessage");
  const sent = conn.sent[0];
  assert.ok(sent && sent.chat === GRP);
  const text = String(sent.payload.text || "");
  assert.ok(text.includes("أوضاع المجموعة"));
  assert.ok(text.includes("مضاد البوتات") && text.includes("✅"));
  assert.ok(text.includes("مضاد الروابط") && text.includes("✅"));
  assert.ok(text.includes("مضاد الشتائم") && text.includes("❌"));
  assert.ok(text.includes("AHMED MAGDI"));
});

test("A11) .استوري posts text and quoted media to status@broadcast", async () => {
  setupDB();
  const conn = makeConn();
  const story = (await import("../modules/admin/story.js")).default;

  const mText = makeMsg({ isAdmin: true, text: "مرحباً بالجميع" });
  await story(mText, { conn, text: "مرحباً بالجميع" });
  assert.ok(mText.replies[0].includes("تم نشر الاستوري"));
  assert.equal(conn.sent[0].chat, "status@broadcast");
  assert.ok(String(conn.sent[0].payload.text).includes("مرحباً بالجميع"));

  const mImg = makeMsg({
    isAdmin: true,
    quoted: { mimetype: "image/jpeg", caption: "", sender: MEMBER, download: async () => Buffer.from("img") },
    text: "",
  });
  await story(mImg, { conn, text: "" });
  assert.equal(conn.sent[1].chat, "status@broadcast");
  assert.ok(conn.sent[1].payload.image);
  assert.equal(conn.sent[1].payload.caption, undefined);

  const mNone = makeMsg({ isAdmin: true, text: "" });
  await story(mNone, { conn, text: "" });
  assert.ok(mNone.replies[0].includes("استوري"));
});

test("A12) silent_mode feature exists with safe defaults and gate blocks members", async () => {
  setupDB();
  const { isFeatureEnabled } = await import("../core/features.js");
  assert.equal(isFeatureEnabled("silent_mode", { chatId: GRP, isGroup: true }), false);
  global.db.groups[GRP] = { features: { silent_mode: true } };
  assert.equal(isFeatureEnabled("silent_mode", { chatId: GRP, isGroup: true }), true);

  const before = (await import("../modules/auto/atuo.js")).default;
  const m = makeMsg({ sender: MEMBER });
  const blocked = await before(m, { conn: makeConn(), bot: BOT_OBJ });
  assert.equal(blocked, true, "العضو العادي يجب أن يُحجب في الوضع الصامت");

  const mAdmin = makeMsg({ sender: MEMBER, isAdmin: true });
  const notBlocked = await before(mAdmin, { conn: makeConn(), bot: BOT_OBJ });
  assert.equal(notBlocked, false, "المشرف يجب أن يبقى مخلّصاً في الوضع الصامت");
});

test("A13) antibot_strict feature exists and defaults to enabled", async () => {
  setupDB();
  const { isFeatureEnabled, setFeatureEnabled } = await import("../core/features.js");
  assert.equal(isFeatureEnabled("antibot_strict", { chatId: GRP, isGroup: true }), true);
  const res = setFeatureEnabled("antibot_strict", false, { chatId: GRP, isGroup: true, bot: BOT_OBJ });
  assert.equal(res.ok, true);
  assert.equal(isFeatureEnabled("antibot_strict", { chatId: GRP, isGroup: true, bot: BOT_OBJ }), false);
});

test("A14) blocked-bot list (from instant kick) keeps kicking re-joins", async () => {
  setupDB();
  clearAntiBotRuntimeTrackers();
  global.db.groups[GRP] = {
    features: { antibot: true, antibot_strict: true },
    blockedBotJids: [MEMBER],
  };
  const { inspectAccountIndicators } = await import("../core/antiBot.js");
  const inspection = inspectAccountIndicators(GRP, MEMBER, { scope: BOT_OBJ });
  assert.equal(inspection.confidence, "confirmed");
});

test("A15) .استوري يعمل في الخاص لصاحب البوت ويُرفض عن غير المصرّح لهم", async () => {
  setupDB();
  const conn = makeConn();
  const story = (await import("../modules/admin/story.js")).default;

  const mOwner = makeMsg({ isGroup: false, isOwner: true, chat: OWNER, sender: OWNER });
  await story(mOwner, { conn, bot: BOT_OBJ, text: "حالة خاصة" });
  assert.equal(conn.sent[0].chat, "status@broadcast");
  assert.ok(String(conn.sent[0].payload.text).includes("حالة خاصة"));
  assert.ok(mOwner.replies[0].includes("تم نشر"));

  const mInstanceOwner = makeMsg({ isGroup: false, isOwner: false, chat: OWNER, sender: OWNER });
  await story(mInstanceOwner, { conn, bot: BOT_OBJ, text: "" });
  assert.ok(mInstanceOwner.replies[0].includes("استوري"));

  const mStranger = makeMsg({ isGroup: false, isOwner: false, chat: MEMBER, sender: MEMBER });
  await story(mStranger, { conn, bot: BOT_OBJ, text: "حالة غير مصرّح بها" });
  assert.equal(conn.sent.length, 1);
  assert.ok(mStranger.replies[0].includes("⛔"));

  const mMember = makeMsg({ sender: MEMBER, isAdmin: false });
  await story(mMember, { conn, bot: BOT_OBJ, text: "حالة عضو" });
  assert.equal(conn.sent.length, 1);
  assert.ok(mMember.replies[0].includes("⛔"));
});
