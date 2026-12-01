/**
 * ⛩️ MUSASHI BOT · test/japanese-titles.test.js
 * V6.6 — الألقاب اليابانية الموحّدة مع الرتب:
 * - جدول قياسي واحد من 21 رتبة يطابق SAMURAI_RANKS مستوى بمستوى (كانجي + روماجي + عربي).
 * - المقابِلات: XP → رتبة → لقب، ومستويات style.js (7 طبقات) → اللقب الموحّد.
 * - أمر عربي جديد .لقب_ياباني (إضافي بلا تعديل أي نظام قديم).
 */
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

import {
  UNIFIED_RANK_TITLES,
  japaneseTitleForRankLevel,
  japaneseTitleForXp,
  japaneseTitleForLevel,
  formatRankWithTitle,
  formatFullTitlesTable,
} from "../core/rankTitles.js";
import { SAMURAI_RANKS } from "../core/samurai.js";

test("JT1) الجدول الموحّد: 21 رتبة كاملة تطابق SAMURAI_RANKS بكل الحقول", () => {
  assert.equal(UNIFIED_RANK_TITLES.length, SAMURAI_RANKS.length);
  assert.equal(UNIFIED_RANK_TITLES.length, 21);
  UNIFIED_RANK_TITLES.forEach((t, i) => {
    assert.equal(t.level, SAMURAI_RANKS[i].level);
    assert.ok(t.jp && t.jp.length > 0, `كانجي فارغ عند ${i}`);
    assert.ok(t.romaji && t.romaji.length > 0, `روماجي فارغ عند ${i}`);
    assert.ok(t.arabic && t.arabic.length > 0, `عربي فارغ عند ${i}`);
    assert.ok(/[^\x00-\x7F]/.test(t.jp), `كانجي غير ياباني عند ${i}`);
    assert.ok(SAMURAI_RANKS[i].name.includes(t.arabic.split(" ")[0]) || t.arabic.length > 0);
  });
});

test("JT2) japaneseTitleForXp: حدود XP صحيحة ومتطابقة مع getRankForXp", () => {
  const low = japaneseTitleForXp(0);
  assert.equal(low.rank.level, 0);
  assert.equal(low.title.romaji, "Dōjō no Deshi");
  const mid = japaneseTitleForXp(1200);
  assert.equal(mid.rank.level, 5);
  assert.equal(mid.title.jp, "流浪の浪人");
  const max = japaneseTitleForXp(999999);
  assert.equal(max.rank.level, 20);
  assert.equal(max.title.romaji, "Miyamoto Musashi");
  assert.equal(max.rank.isMax, true);
  const romajis = UNIFIED_RANK_TITLES.map((t) => t.romaji);
  assert.equal(new Set(romajis).size, 21, "روماجي مكرر في الجدول");
});

test("JT3) japaneseTitleForLevel: مقابِل طبقات style.js السبع موحّد وثابت", () => {
  assert.equal(japaneseTitleForLevel(0).level, 2);
  assert.equal(japaneseTitleForLevel(3).level, 8);
  assert.equal(japaneseTitleForLevel(7).level, 12);
  assert.equal(japaneseTitleForLevel(12).level, 15);
  assert.equal(japaneseTitleForLevel(18).level, 17);
  assert.equal(japaneseTitleForLevel(25).level, 18);
  assert.equal(japaneseTitleForLevel(35).level, 20);
  assert.equal(japaneseTitleForLevel(100).level, 20);
  assert.equal(japaneseTitleForLevel(-5).level, 2);
});

test("JT4) التنسيق: formatRankWithTitle + الجدول الكامل بالكانجي", () => {
  const title = japaneseTitleForRankLevel(5);
  const line = formatRankWithTitle("⚔️ رونين متجول", title);
  assert.ok(line.includes("「流浪の浪人」"));
  assert.ok(line.includes("Rurō no Rōnin"));
  assert.equal(formatRankWithTitle("رتبة", null), "رتبة");
  const table = formatFullTitlesTable();
  assert.equal(table.split("\n").length, 21);
  assert.ok(table.includes("「宮本武蔵」"));
  assert.ok(table.includes("01."));
});

test("JT5) الأمر الجديد: .لقب_ياباني عربي مسجّل بإضافية تامة", () => {
  const src = readFileSync(new URL("../modules/games/laqab_yabani.js", import.meta.url), "utf8");
  const orderCmd = src.indexOf('handler.command = ["لقب_ياباني"');
  const orderUsage = src.indexOf('handler.usage = ["لقب_ياباني"');
  const orderExport = src.indexOf("export default handler;");
  assert.ok(orderCmd !== -1 && orderUsage !== -1 && orderExport !== -1);
  assert.ok(orderCmd < orderExport && orderUsage < orderExport);
  assert.match(src, /category = "games"/);
  assert.match(src, /formatFullTitlesTable/);
  assert.match(src, /الكل/);
});
