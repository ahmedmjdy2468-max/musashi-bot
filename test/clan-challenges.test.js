/**
 * ⚔️ MUSASHI BOT · test/clan-challenges.test.js
 * V6.7 — تحديات وحروب بين العشائر:
 * - إعلان تحدٍّ يتطلب عضوية وعشيرة موجودة ومختلفة + منع التكرار والازدحام.
 * - الحسم حتمي (قوة = نقاط العشيرة ×2 + خبرة الأعضاء + مستوياتهم ×50) مع مكافآت grantReward.
 * - الرفض والانتهاء بالمدة (48 ساعة) + أوامر عربية جديدة إضافية بلا تعديل samurai.js.
 */
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

import {
  clanPower,
  listClanChallenges,
  challengeClan,
  acceptClanChallenge,
  declineClanChallenge,
  CLAN_WIN_POINTS,
  CLAN_LOSS_POINTS,
} from "../core/clanWars.js";
import { createClan, ensureUserRecord } from "../core/samurai.js";

const NOW = Date.UTC(2026, 11, 1, 12);

async function setupTwoClans() {
  global.db = {};
  await createClan("leader-a@s.whatsapp.net", "عشيرة الصقر", { isOwner: true, now: NOW });
  await createClan("leader-b@s.whatsapp.net", "عشيرة الذئب", { isOwner: true, now: NOW });
  const a = ensureUserRecord("leader-a@s.whatsapp.net");
  const b = ensureUserRecord("leader-b@s.whatsapp.net");
  a.xp = 500;
  a.level = 5;
  b.xp = 100;
  b.level = 1;
  return { a: "عشيرة الصقر", b: "عشيرة الذئب" };
}

test("CC1) إعلان التحدي: يتطلب عضوية وعشيرة موجودة ومختلفة", async () => {
  const { a } = await setupTwoClans();
  const outsider = await challengeClan("lonely@s.whatsapp.net", a, { now: NOW });
  assert.equal(outsider.ok, false);
  assert.match(outsider.error, /لعشيرة/);

  const ghost = await challengeClan("leader-a@s.whatsapp.net", "عشيرة_خيالية", { now: NOW });
  assert.equal(ghost.ok, false);
  assert.match(ghost.error, /لا توجد عشيرة/);

  const self = await challengeClan("leader-a@s.whatsapp.net", a, { now: NOW });
  assert.equal(self.ok, false);
  assert.match(self.error, /نفسها/);

  const ok = await challengeClan("leader-a@s.whatsapp.net", "عشيرة الذئب", { now: NOW });
  assert.equal(ok.ok, true);
  assert.equal(ok.challenge.status, "pending");
  assert.equal(ok.challenge.fromName, "عشيرة الصقر");
  assert.equal(ok.challenge.toName, "عشيرة الذئب");
});

test("CC2) المنع: تحدٍّ مكرر بين الزوج نفسه + تهدئة 12 ساعة بعد الحسم", async () => {
  const { a } = await setupTwoClans();
  await challengeClan("leader-a@s.whatsapp.net", "عشيرة الذئب", { now: NOW });
  const dup = await challengeClan("leader-b@s.whatsapp.net", a, { now: NOW + 1000 });
  assert.equal(dup.ok, false);
  assert.match(dup.error, /معلّق/);

  await acceptClanChallenge("leader-b@s.whatsapp.net", { now: NOW + 2000 });
  const soon = await challengeClan("leader-a@s.whatsapp.net", "عشيرة الذئب", { now: NOW + 3600 * 1000 });
  assert.equal(soon.ok, false);
  assert.match(soon.error, /انتظار/);
  const after = await challengeClan("leader-a@s.whatsapp.net", "عشيرة الذئب", {
    now: NOW + 13 * 3600 * 1000,
  });
  assert.equal(after.ok, true);
});

test("CC3) الحسم: فائز حتمي بقوة أعلى + مكافآت ونقاط عشيرة وإنجاز", async () => {
  const { b } = await setupTwoClans();
  await challengeClan("leader-a@s.whatsapp.net", b, { now: NOW });

  const clanA = global.db.clans[Object.keys(global.db.clans).find((k) => global.db.clans[k].name === "عشيرة الصقر")];
  const clanB = global.db.clans[Object.keys(global.db.clans).find((k) => global.db.clans[k].name === "عشيرة الذئب")];
  const pointsA = Number(clanA.points);
  const pointsB = Number(clanB.points);
  const cookiesB = Number(global.db.users["leader-b@s.whatsapp.net"].mon ?? global.db.users["leader-b@s.whatsapp.net"].cookies ?? 0);

  const res = await acceptClanChallenge("leader-b@s.whatsapp.net", { now: NOW + 1000 });
  assert.equal(res.ok, true);
  assert.equal(res.winner.name, "عشيرة الصقر");
  assert.ok(res.winner.power > res.loser.power);
  assert.equal(res.challenge.status, "resolved");
  assert.equal(res.challenge.winnerName, "عشيرة الصقر");
  assert.equal(Number(clanA.points), pointsA + CLAN_WIN_POINTS);
  assert.equal(Number(clanB.points), Math.max(0, pointsB - CLAN_LOSS_POINTS));
  assert.ok(Number(global.db.users["leader-a@s.whatsapp.net"].mon ?? global.db.users["leader-a@s.whatsapp.net"].cookies ?? 0) > cookiesB);
  assert.ok(clanA.warHistory?.length === 1 && clanB.warHistory?.length === 1);
  assert.equal(global.db.users["leader-b@s.whatsapp.net"].samurai.achievements.includes("clan_warrior"), true);

  const nothing = await acceptClanChallenge("leader-b@s.whatsapp.net", { now: NOW + 3000 });
  assert.equal(nothing.ok, false);
});

test("CC4) الرفض والانتهاء بالمدة (48 ساعة)", async () => {
  const { b } = await setupTwoClans();
  await challengeClan("leader-a@s.whatsapp.net", b, { now: NOW });
  const dec = await declineClanChallenge("leader-b@s.whatsapp.net", { now: NOW + 1000 });
  assert.equal(dec.ok, true);
  assert.equal(dec.challenge.status, "declined");
  assert.equal(listClanChallenges().length, 0);

  await challengeClan("leader-b@s.whatsapp.net", "عشيرة الصقر", { now: NOW + 13 * 3600 * 1000 });
  const afterExpiry = NOW + 13 * 3600 * 1000 + 49 * 3600 * 1000;
  assert.equal(listClanChallenges({ now: afterExpiry }).length, 0, "التحدي المنتهي يُسقط تلقائياً");
  const archived = Object.values(global.db.clanChallenges).find((ch) => ch.status === "expired");
  assert.ok(archived, "التحدي المنتهي غير موجود");
});

test("CC5) قوة العشيرة + الأوامر الجديدة إضافية عربية", async () => {
  const { b } = await setupTwoClans();
  const clanB = global.db.clans[Object.keys(global.db.clans).find((k) => global.db.clans[k].name === b)];
  const expected = clanB.points * 2 + 100 + 1 * 50;
  assert.equal(clanPower(clanB), expected);
  assert.equal(clanPower(null), 0);

  const src = readFileSync(new URL("../modules/samurai/clan_challenges.js", import.meta.url), "utf8");
  const orderImport = src.indexOf('from "../../core/clanWars.js"');
  const orderCommands = src.indexOf('handler.command = ["تحدى_عشيرة"');
  const orderExport = src.indexOf("export default handler;");
  assert.ok(orderImport !== -1 && orderCommands !== -1 && orderExport !== -1);
  assert.ok(orderImport < orderCommands && orderCommands < orderExport);
  for (const cmd of ["تحدى_عشيرة", "قبول_تحد", "رفض_تحد", "تحديات_العشائر"]) {
    assert.ok(src.includes(`"${cmd}"`), `أمر ${cmd} مفقود`);
  }
  const samuraiSrc = readFileSync(new URL("../core/samurai.js", import.meta.url), "utf8");
  assert.ok(!samuraiSrc.includes("clanChallenges"), "samurai.js يجب ألا يُعدّل");
});
