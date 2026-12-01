import test from "node:test";
import assert from "node:assert/strict";
import {
  loadBotPatterns,
  matchBotPatterns,
  matchBotNameRules,
  recordGroupMessages,
} from "../core/botDiscovery.js";

const { rules, nameRules, error } = loadBotPatterns();

test("bot-patterns: قواعد صالحة مع قواعد أسماء", () => {
  assert.equal(error, null);
  assert.ok(rules.length >= 3);
  assert.ok(nameRules.length >= 2);
});

test("matchBotPatterns: prefix + length + maxLength", () => {
  assert.ok(matchBotPatterns("BAEXYZ", rules).length >= 1);
  assert.ok(matchBotPatterns("3EB0" + "A".repeat(36), rules).length >= 1);
  assert.ok(matchBotPatterns("3EB0A1B2C3D4", rules).some(r => r.includes("قصير")));
  assert.equal(matchBotPatterns("3EB0" + "A".repeat(50), rules).filter(r => r.includes("قصير")).length, 0);
});

test("matchBotNameRules: أسماء بوتات واضحة", () => {
  const reasons = (name) => matchBotNameRules(name, nameRules);
  assert.ok(reasons("Ahmed Bot").length >= 1);
  assert.ok(reasons("بوت المجموعة").length >= 1);
  assert.ok(reasons("wa_bot service").length >= 1);
  assert.ok(reasons("USERBOT Pro").length >= 1);
});

test("matchBotNameRules: حدود الكلمة تمنع المطابقة الخاطئة", () => {
  assert.deepEqual(matchBotNameRules("roboto", nameRules), []);
  assert.deepEqual(matchBotNameRules("أحمد عبدالله", nameRules), []);
  assert.deepEqual(matchBotNameRules("", nameRules), []);
  assert.deepEqual(matchBotNameRules(null, nameRules), []);
});

test("recordGroupMessages: يخزّن pushName للسجلات الجديدة والمحدثة", () => {
  const db = { groups: {}, flushSync() {} };
  const msg = (id, sender, name) => ({
    key: { id, remoteJid: "123@g.us", participant: sender },
    pushName: name,
    messageTimestamp: 1700000000,
  });
  recordGroupMessages([msg("AAA1", "967700000001@s.whatsapp.net", "Ahmed Bot")], db);
  let rec = Object.values(db.groups["123@g.us"].botDiscovery.members)[0];
  assert.equal(rec.pushName, "Ahmed Bot");

  recordGroupMessages([msg("AAA2", "967700000001@s.whatsapp.net", "Ahmed B")], db);
  rec = Object.values(db.groups["123@g.us"].botDiscovery.members)[0];
  assert.equal(rec.pushName, "Ahmed B");

  recordGroupMessages([msg("AAA3", "967700000001@s.whatsapp.net", "")], db);
  rec = Object.values(db.groups["123@g.us"].botDiscovery.members)[0];
  assert.equal(rec.pushName, "Ahmed B");
});
