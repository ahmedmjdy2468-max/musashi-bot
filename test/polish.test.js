import { test } from "node:test";
import assert from "node:assert/strict";
import { GIFT_CATALOG, findGift, sendGift, getInbox, getCollection, giftStats } from "../lib/polish/gifts.js";
import {
  currentSeason, seasonCheckin, recordSeasonActivity, getSeasonProgress,
  claimSeasonTiers, seasonLeaderboard,
} from "../lib/polish/seasons.js";
import { evaluateBadges, claimBadges, claimableBadges } from "../lib/polish/badges.js";
import { noteGroupPulse, getGroupPulse } from "../lib/polish/groupPulse.js";
import { classifyMessage, deobfuscate, extractLinks, createFloodTracker, getGuardSettings, setGuardEnabled, updateAllowlist } from "../lib/polish/guard.js";
import { smartWelcome, noteJoin, raidAlert } from "../lib/polish/welcome.js";

const A = "111@s.whatsapp.net", B = "222@s.whatsapp.net";
const freshDb = () => ({ polish: {}, touch() {} });
function fakeWallet(balances = {}) {
  return {
    balances,
    spend(jid, amt) {
      if ((balances[jid] || 0) < amt) return { ok: false, balance: balances[jid] || 0 };
      balances[jid] -= amt; return { ok: true, balance: balances[jid] };
    },
    earn(jid, amt) { balances[jid] = (balances[jid] || 0) + amt; return { ok: true, balance: balances[jid] }; },
  };
}

/* ── الهدايا ── */
test("gifts: catalog, find by index/name, send + inbox + collection", () => {
  const db = freshDb(); const wallet = fakeWallet({ [A]: 1000 });
  assert.equal(findGift("2").id, "flower");
  assert.equal(findGift("٢").id, "flower");
  assert.equal(findGift("ساكورا").id, "flower");
  const res = sendGift({ from: A, to: B, giftId: "flower", note: "أحسنت", wallet, db, now: 1_000_000 });
  assert.equal(res.ok, true);
  assert.equal(wallet.balances[A], 850);
  assert.equal(getInbox(B, { db })[0].gift.id, "flower");
  assert.equal(getCollection(B, { db })[0].count, 1);
  assert.deepEqual(giftStats(A, { db }), { sentTotal: 1, receivedTotal: 0 });
});

test("gifts: self, insufficient, cooldown, daily cap", () => {
  const db = freshDb(); const wallet = fakeWallet({ [A]: 100 });
  assert.equal(sendGift({ from: A, to: A, giftId: "tea", wallet, db }).code, "self_target");
  assert.equal(sendGift({ from: A, to: B, giftId: "crown", wallet, db }).code, "not_enough_cookies");
  const rich = fakeWallet({ [A]: 999999 });
  const t = Date.UTC(2026, 0, 5, 12);
  assert.equal(sendGift({ from: A, to: B, giftId: "tea", wallet: rich, db, now: t }).ok, true);
  assert.equal(sendGift({ from: A, to: B, giftId: "tea", wallet: rich, db, now: t + 1000 }).code, "cooldown");
  for (let i = 1; i < 10; i++) {
    assert.equal(sendGift({ from: A, to: B, giftId: "tea", wallet: rich, db, now: t + i * 61_000 }).ok, true);
  }
  assert.equal(sendGift({ from: A, to: B, giftId: "tea", wallet: rich, db, now: t + 11 * 61_000 }).code, "daily_limit");
});

/* ── الموسم ── */
test("seasons: theme, checkin once/day, streak, caps, tiers, leaderboard", () => {
  const db = freshDb(); const wallet = fakeWallet({});
  const jan = Date.UTC(2026, 0, 10, 12);
  assert.match(currentSeason(jan).name, /صقيع/);
  assert.equal(seasonCheckin(A, { db, now: jan }).ok, true);
  assert.equal(seasonCheckin(A, { db, now: jan + 3600_000 }).code, "already_done");
  const day2 = seasonCheckin(A, { db, now: jan + 86400_000 });
  assert.equal(day2.streak, 2);
  // سقف مصدر الألعاب اليومي ٥٠
  let added = 0;
  for (let i = 0; i < 20; i++) added += recordSeasonActivity(A, "game", { db, now: jan }).added;
  assert.equal(added, 50);
  assert.equal(recordSeasonActivity(A, "nope", { db, now: jan }).ok, false);
  // درجات: نقاط كافية لدرجتين على الأقل بعد أيام متعددة
  for (let d = 2; d < 12; d++) seasonCheckin(A, { db, now: jan + d * 86400_000 });
  const progress = getSeasonProgress(A, { db, now: jan + 11 * 86400_000 });
  assert.ok(progress.points >= 150, `points=${progress.points}`);
  const claim = claimSeasonTiers(A, { wallet, db, now: jan + 11 * 86400_000 });
  assert.equal(claim.ok, true);
  assert.ok(wallet.balances[A] >= 350);
  assert.equal(claimSeasonTiers(A, { wallet, db, now: jan + 11 * 86400_000 }).code, "already_done");
  assert.equal(seasonLeaderboard({ db, now: jan })[0].jid, A);
});

/* ── الأوسمة ── */
test("badges: evaluate tiers/progress, claim once", () => {
  const db = freshDb(); const wallet = fakeWallet({});
  const snapshot = { cookies: 12000, xp: 100, questsClaimed: 30, giftsSent: 3 };
  const evaluated = evaluateBadges(snapshot);
  const wealth = evaluated.find((b) => b.id === "wealth");
  assert.equal(wealth.tier.id, "silver");
  assert.equal(wealth.nextThreshold, 50000);
  assert.equal(evaluated.find((b) => b.id === "xp").tier, null);
  const ready = claimableBadges(A, snapshot, { db });
  assert.ok(ready.length >= 4); // wealth bronze+silver, quests bronze+silver, giver bronze
  const claim = claimBadges(A, snapshot, { wallet, db });
  assert.equal(claim.ok, true);
  assert.equal(wallet.balances[A], claim.totalCookies);
  assert.equal(claimBadges(A, snapshot, { wallet, db }).code, "already_done");
});

/* ── نبض المجموعة ── */
test("groupPulse: counts, peak hour with Oman offset, growth, empty state", () => {
  const db = freshDb(); const chat = "123@g.us";
  assert.equal(getGroupPulse(chat, { db }).hasData, false);
  assert.equal(noteGroupPulse("not-a-group", { sender: A, db }), false);
  const now = Date.UTC(2026, 0, 12, 16, 0); // 20:00 بتوقيت عُمان
  for (let i = 0; i < 5; i++) noteGroupPulse(chat, { sender: A, isCommand: i === 0, db, now });
  noteGroupPulse(chat, { sender: B, isMedia: true, db, now });
  const pulse = getGroupPulse(chat, { db, now });
  assert.equal(pulse.hasData, true);
  assert.equal(pulse.today.messages, 6);
  assert.equal(pulse.today.commands, 1);
  assert.equal(pulse.peakHour, 20);
  assert.equal(pulse.week.uniqueMembers, 2);
  assert.equal(pulse.topMembers[0].jid, A);
  assert.equal(pulse.growthPct, null);
});

/* ── الحماية الذكية ── */
test("guard: plain/invite/obfuscated/shortener links, allowlist, spam text", () => {
  assert.equal(classifyMessage("مرحباً بالجميع كيف الحال").decision, "allow");
  assert.equal(classifyMessage("ادخل https://chat.whatsapp.com/AbCdEfGh").decision, "delete");
  const obf = classifyMessage("hxxps://evil[.]xyz/win");
  assert.ok(obf.score >= 55, `score=${obf.score} reasons=${obf.reasons}`);
  assert.match(deobfuscate("example dot com"), /example\.com/);
  assert.equal(extractLinks("زر www.youtube.com/watch?v=1 الآن")[0].host, "youtube.com");
  assert.equal(
    classifyMessage("شاهد https://youtube.com/watch?v=1", { allowlist: ["youtube.com"] }).decision,
    "allow");
  assert.ok(classifyMessage("https://bit.ly/abc").reasons.some((r) => r.includes("مختصَر")));
  assert.ok(classifyMessage("😀".repeat(25)).score >= 25);
  assert.ok(classifyMessage("اشتري ".repeat(10)).reasons.some((r) => r.includes("تكرار")));
  assert.ok(classifyMessage("سلام", { mentionCount: 20 }).score >= 30);
});

test("guard: flood tracker + per-group settings persist", () => {
  const flood = createFloodTracker({ windowMs: 10_000, maxMessages: 3 });
  assert.equal(flood.note("x", 0), false);
  flood.note("x", 100); flood.note("x", 200);
  assert.equal(flood.note("x", 300), true);
  assert.equal(flood.note("x", 20_000), false);

  const db = freshDb(); const chat = "123@g.us";
  assert.deepEqual(getGuardSettings(chat, { db }), { enabled: false, allowlist: [] });
  setGuardEnabled(chat, true, { db });
  assert.equal(updateAllowlist(chat, "https://www.YouTube.com/watch", "add", { db }).domain, "youtube.com");
  assert.equal(updateAllowlist(chat, "ليس نطاقاً", "add", { db }).ok, false);
  assert.deepEqual(getGuardSettings(chat, { db }), { enabled: true, allowlist: ["youtube.com"] });
  updateAllowlist(chat, "youtube.com", "remove", { db });
  assert.deepEqual(getGuardSettings(chat, { db }).allowlist, []);
});

/* ── الترحيب الذكي ── */
test("welcome: new vs returning, join counting, raid detection", () => {
  const db = freshDb(); const chat = "123@g.us";
  assert.match(smartWelcome({ name: "سارة", groupName: "الدوجو", joinCount: 1 }), /عضو جديد/);
  assert.match(smartWelcome({ name: "سارة", joinCount: 3 }), /عودة حميدة/);
  assert.match(smartWelcome({ name: "سارة", rules: "لا سبام" }), /لا سبام/);
  const t = 1_000_000;
  assert.equal(noteJoin(chat, A, { db, now: t }).joinCount, 1);
  assert.equal(noteJoin(chat, A, { db, now: t + 1000 }).joinCount, 2);
  let raid = false;
  for (let i = 0; i < 4; i++) raid = noteJoin(chat, `90${i}@s.whatsapp.net`, { db, now: t + 2000 + i }).isRaid;
  assert.equal(raid, true);
  assert.match(raidAlert({ burstCount: 6 }), /موجة انضمام/);
});

test("gift catalog prices are positive and ids unique", () => {
  assert.equal(new Set(GIFT_CATALOG.map((g) => g.id)).size, GIFT_CATALOG.length);
  assert.ok(GIFT_CATALOG.every((g) => g.price > 0 && g.name && g.icon));
});
