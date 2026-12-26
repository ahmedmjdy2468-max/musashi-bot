import test from "node:test";
import assert from "node:assert/strict";
import {
  tasbeehAdd, tasbeehSet, tasbeehReset, islamicQuizStart, islamicQuizAnswer,
  allahName, ALLAH_NAMES, zakatCalc, nextPrayer, formatCountdown,
  dailyPick, DAILY_VERSES, adhkarStart, adhkarNext,
  wifiQrPayload, passwordStrength, captionFor, audioSizeEstimate,
} from "../core/islamicMediaUtilities.js";

const J = "batch3-test@s.whatsapp.net";
global.db = { users: {}, chats: {} };

test("tasbeeh counts, wraps at target, validates step", () => {
  tasbeehReset(J); tasbeehSet(J, { dhikr: "الحمد لله", target: 33 });
  let r = tasbeehAdd(J, 30);
  assert.equal(r.count, 30); assert.equal(r.reached, false);
  r = tasbeehAdd(J, 5);
  assert.equal(r.reached, true); assert.equal(r.rounds, 1); assert.equal(r.count, 2);
  assert.equal(tasbeehAdd(J, 0).ok, false);
  assert.equal(tasbeehAdd(J, 99999).ok, false);
});

test("islamic quiz: correct awards capped points, consumed once", () => {
  const s = islamicQuizStart(J, () => 0); // first question, answer index 1
  assert.ok(s.question.includes("سور"));
  const r = islamicQuizAnswer(J, 2);
  assert.equal(r.correct, true); assert.ok(r.awarded > 0 && r.awarded <= 10);
  assert.equal(islamicQuizAnswer(J, 2).ok, false); // no replay
  islamicQuizStart(J, () => 0);
  assert.equal(islamicQuizAnswer(J, 1).correct, false);
});

test("allah names: 99 entries, by number and search", () => {
  assert.equal(ALLAH_NAMES.length, 99);
  assert.equal(allahName("1").name, "الرحمن");
  assert.equal(allahName("99").name, "الصبور");
  assert.equal(allahName("الرزاق").ok, true);
  assert.equal(allahName("100").ok, false);
});

test("zakat money and gold with nisab", () => {
  assert.equal(zakatCalc({ amount: 10000 }).zakat, 250);
  const below = zakatCalc({ amount: 1000, goldPricePerGram: 25 }); // nisab 2125
  assert.equal(below.nisabReached, false); assert.equal(below.zakat, 0);
  const gold = zakatCalc({ goldGrams: 100, goldPricePerGram: 25 });
  assert.equal(gold.nisabReached, true); assert.equal(gold.zakat, 62.5);
  assert.equal(zakatCalc({ goldGrams: 50, goldPricePerGram: 25 }).zakat, 0);
  assert.equal(zakatCalc({ amount: -5 }).ok, false);
});

test("next prayer countdown incl. tomorrow wrap", () => {
  const timings = { Fajr: "05:10", Dhuhr: "12:15", Asr: "15:30", Maghrib: "18:05", Isha: "19:35" };
  const n = nextPrayer(timings, 11 * 60);
  assert.equal(n.label, "الظهر"); assert.equal(n.inMinutes, 75);
  const late = nextPrayer(timings, 23 * 60);
  assert.equal(late.label, "الفجر"); assert.equal(late.tomorrow, true);
  assert.equal(formatCountdown(75), "1 ساعة و15 دقيقة");
  assert.equal(formatCountdown(30), "30 دقيقة");
});

test("daily pick is deterministic within a day", () => {
  const t = Date.parse("2026-12-27T10:00:00Z");
  assert.equal(dailyPick(DAILY_VERSES, t), dailyPick(DAILY_VERSES, t + 3600e3));
});

test("adhkar guided session walks to completion", () => {
  const s = adhkarStart(J, "morning");
  assert.equal(s.step, 1); assert.equal(s.total, 6);
  let r;
  for (let i = 0; i < 6; i++) r = adhkarNext(J);
  assert.equal(r.done, true);
  assert.equal(adhkarNext(J).ok, false);
});

test("wifi QR payload escapes separators, open network", () => {
  const r = wifiQrPayload("Home;Net", "pass:word1");
  assert.equal(r.ok, true);
  assert.ok(r.payload.includes("S:Home\\;Net"));
  assert.ok(r.payload.includes("P:pass\\:word1"));
  assert.ok(wifiQrPayload("Cafe", "مفتوحة").payload.includes("T:nopass"));
  assert.equal(wifiQrPayload("Home", "short").ok, false);
  assert.equal(wifiQrPayload("", "password1").ok, false);
});

test("password strength: common is weak, long mixed is strong, never echoes", () => {
  const weak = passwordStrength("123456");
  assert.ok(weak.bits <= 10); assert.ok(weak.level.includes("ضعيفة"));
  const strong = passwordStrength("Xk9!mQ2#vL8$pR4&");
  assert.ok(strong.bits >= 90);
  assert.ok(!JSON.stringify(strong).includes("Xk9"));
  assert.equal(passwordStrength("").ok, false);
});

test("caption templates insert topic and honor style", () => {
  const r = captionFor("غروب البحر", "هادئ", () => 0);
  assert.equal(r.ok, true); assert.equal(r.style, "هادئ");
  assert.ok(r.caption.includes("غروب البحر"));
  assert.equal(captionFor("", null).ok, false);
});

test("audio size estimate math and validation", () => {
  const r = audioSizeEstimate(60, 128);
  assert.equal(r.mb, 57.6);
  assert.equal(audioSizeEstimate(0).ok, false);
  assert.equal(audioSizeEstimate(60, 2).ok, false);
});
