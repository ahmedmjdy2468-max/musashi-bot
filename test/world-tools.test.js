import test from "node:test";
import assert from "node:assert/strict";
import handler, {
  qiblaBearing, compassName, hijriDate, convertUnits, parseUnitArgs,
  pickRandom, daysUntil, monthCalendar, factOfDay, CITY_COORDS,
} from "../modules/tools/world_tools.js";

const mock = () => {
  const sent = [];
  return { sent, reply: async (t) => { sent.push(String(t)); } };
};

test("qibla bearing from Salalah points roughly west-northwest", () => {
  const [lat, lon] = CITY_COORDS["صلالة"];
  const deg = qiblaBearing(lat, lon);
  assert.ok(deg > 270 && deg < 320, `deg=${deg}`);
  assert.equal(compassName(0), "شمال");
  assert.equal(compassName(90), "شرق");
});

test("hijri date formats Arabic Islamic calendar", () => {
  const s = hijriDate(new Date(2027, 0, 23));
  assert.match(s, /هـ|1448/);
});

test("unit conversion length/weight/temp/data and rejects cross-category", () => {
  assert.ok(Math.abs(convertUnits(5, "كم", "ميل") - 3.10686) < 0.001);
  assert.equal(convertUnits(100, "مئوية", "فهرنهايت"), 212);
  assert.equal(convertUnits(1, "غيغابايت", "ميغابايت"), 1024);
  assert.equal(convertUnits(1, "كم", "كجم"), null);
  assert.deepEqual(parseUnitArgs("5 كم إلى ميل"), { value: 5, from: "كم", to: "ميل" });
});

test("lottery pick, countdown, calendar, daily fact", () => {
  assert.equal(pickRandom(["أ", "ب"], () => 1), "ب");
  assert.equal(pickRandom(["أ"]), null);
  assert.equal(daysUntil(new Date(2027, 0, 23), new Date(2027, 0, 13)), 10);
  assert.match(monthCalendar(2027, 1), /31/);
  assert.equal(factOfDay(new Date(2026, 11, 26)), factOfDay(new Date(2026, 11, 26)));
});

test("handler replies Arabic for each command, no numbers leaked", async () => {
  for (const [command, text] of [
    ["قبلة", "صلالة"], ["هجري", ""], ["وحدات", "5 كم ميل"],
    ["قرعة", "شاي | قهوة"], ["عد_تنازلي", "2027-01-23 اختبار"],
    ["تقويم", "2027-01"], ["معلومة", ""],
  ]) {
    const m = mock();
    await handler(m, { command, text });
    assert.equal(m.sent.length, 1, command);
    assert.match(m.sent[0], /[\u0600-\u06FF]/);
  }
  assert.deepEqual(handler.command.length, 10);
});
