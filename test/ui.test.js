import { test } from "node:test";
import assert from "node:assert/strict";
import {
  fmtNum, fmtCookies, fmtDurationAr, progressBar, card, listCard,
  errorAr, cooldownAr, quickButtons, truncateAr,
  searchCommands, didYouMean, renderSearchResults, renderCommandHelp,
} from "../lib/ui/index.js";

test("fmtNum groups thousands", () => {
  assert.equal(fmtNum(1234567), "1,234,567");
  assert.equal(fmtNum(0), "0");
  assert.equal(fmtNum(-5000), "-5,000");
  assert.equal(fmtNum("abc"), "0");
});

test("fmtCookies arabic forms", () => {
  assert.match(fmtCookies(1), /مون واحد/);
  assert.match(fmtCookies(2), /مونان/);
  assert.match(fmtCookies(1500), /1,500 مون/);
});

test("fmtDurationAr", () => {
  assert.equal(fmtDurationAr(30_000), "30 ثانية");
  assert.match(fmtDurationAr(2 * 3600_000 + 5 * 60_000), /ساعتان و5 دقائق/);
  assert.match(fmtDurationAr(2 * 86400_000), /يومان/);
});

test("progressBar clamps", () => {
  assert.match(progressBar(0.5, 10), /50%$/);
  assert.match(progressBar(2, 10), /100%$/);
  assert.match(progressBar(-1, 10), /0%$/);
});

test("card skips nulls and adds footer", () => {
  const out = card({ title: "عنوان", icon: "🎁", lines: ["سطر", null, { gap: true }, "آخر"], footer: "توقيع" });
  assert.match(out, /🎁 عنوان/);
  assert.match(out, /┃ سطر/);
  assert.match(out, /> \*توقيع\*/);
  assert.ok(!out.includes("null"));
});

test("listCard empty state", () => {
  assert.match(listCard({ title: "قائمة", items: [] }), /لا يوجد شيء/);
});

test("errorAr known and unknown codes", () => {
  assert.match(errorAr("admin_only"), /للمشرفين/);
  // رسالة ألطف قصدًا (تدقيق PR32) بدل «خطأ غير متوقع» الغامضة
  assert.match(errorAr("whatever"), /تعذّر إتمام الطلب الآن/);
  assert.doesNotMatch(errorAr("whatever"), /غير متوقع/);
  assert.match(cooldownAr(90_000), /دقيقتان|دقيقة/);
});

test("quickButtons shape matches interactive.js and caps at 3", () => {
  const btns = quickButtons([
    { text: "أ", id: ".أ" }, { text: "ب", id: ".ب" },
    { text: "ج", id: ".ج" }, { text: "د", id: ".د" }, null,
  ]);
  assert.equal(btns.length, 3);
  assert.equal(btns[0].name, "quick_reply");
  assert.deepEqual(JSON.parse(btns[0].buttonParamsJson), { display_text: "أ", id: ".أ" });
});

test("truncateAr", () => {
  assert.equal(truncateAr("قصير", 10), "قصير");
  assert.equal(truncateAr("12345678901", 5).length, 5);
});

const COMMANDS = [
  { command: ["ملصق", "ستيكر"], desc: "تحويل صورة إلى ملصق", category: "sticker" },
  { command: ["مهامي", "استلام"], desc: "مهام يومية وأسبوعية", category: "quests" },
  { command: ["هدايا", "اهداء"], desc: "هدايا بين الأعضاء", category: "bank" },
  { command: ["ملصق"], desc: "مكرر يجب تجاهله", category: "sticker" },
];

test("searchCommands ranks exact > prefix > desc and dedupes", () => {
  assert.equal(searchCommands(COMMANDS, "ملصق")[0].primary, "ملصق");
  assert.equal(searchCommands(COMMANDS, "ملصق").length, 1);
  assert.equal(searchCommands(COMMANDS, "مهام")[0].primary, "مهامي");
  assert.equal(searchCommands(COMMANDS, "يومية")[0].primary, "مهامي");
  assert.equal(searchCommands(COMMANDS, ".هدايا")[0].primary, "هدايا");
  assert.deepEqual(searchCommands(COMMANDS, ""), []);
  assert.deepEqual(searchCommands(COMMANDS, "zzzz"), []);
});

test("didYouMean suggests close command only", () => {
  assert.equal(didYouMean(COMMANDS, "ملصق"), "ملصق");
  assert.equal(didYouMean(COMMANDS, "مهامى"), "مهامي");
  assert.equal(didYouMean(COMMANDS, "zzzzzzzz"), null);
});

test("renderSearchResults and renderCommandHelp", () => {
  assert.match(renderSearchResults(searchCommands(COMMANDS, "هدايا"), "هدايا"), /\.هدايا/);
  assert.match(renderSearchResults([], "س"), /لا توجد أوامر/);
  const help = renderCommandHelp(COMMANDS[0], { categoryLabel: "🎨 الملصقات" });
  assert.match(help, /\.ملصق/);
  assert.match(help, /ستيكر/);
  assert.match(help, /متاح للجميع/);
});
