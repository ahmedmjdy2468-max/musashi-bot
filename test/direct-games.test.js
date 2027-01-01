import test from "node:test";
import assert from "node:assert/strict";
import handler, { DIRECT_GAMES, resetDirectGames } from "../modules/games/directGames.js";

function fake() {
  const sent = [];
  const conn = {
    sendMessage: async (jid, payload) => { sent.push({ jid, payload }); return { key: { id: `m${sent.length}` } }; },
  };
  const m = {
    chat: "123@g.us", sender: "111@s.whatsapp.net",
    reply: async (text) => { sent.push({ text }); return { key: { id: "r" } }; },
  };
  return { sent, conn, m };
}

test("direct games: menu lists thirty-eight distinct games with text fallback", async () => {
  resetDirectGames();
  const { sent, conn, m } = fake();
  await handler(m, { command: "العاب_مباشرة", conn });
  assert.equal(DIRECT_GAMES.length, 38);
  assert.match(JSON.stringify(sent), /كنز_الأبواب/);
  assert.match(JSON.stringify(sent), /أمثال/);
  assert.match(JSON.stringify(sent), /مزاد_المون/);
  assert.match(JSON.stringify(sent), /مرادف/);
  assert.match(JSON.stringify(sent), /عكس_الكلمة/);
  assert.match(JSON.stringify(sent), /جمع_الكلمة/);
  assert.match(JSON.stringify(sent), /مفرد_الجمع/);
  assert.match(JSON.stringify(sent), /نوع_الكلمة/);
  assert.match(JSON.stringify(sent), /مذكر_مؤنث/);
  assert.match(JSON.stringify(sent), /حرف_أول/);
  assert.match(JSON.stringify(sent), /كلمة_معكوسة/);
  assert.match(JSON.stringify(sent), /حرف_أخير/);
  assert.match(JSON.stringify(sent), /عدد_الحروف/);
  assert.match(JSON.stringify(sent), /حرف_وسط/);
  assert.match(JSON.stringify(sent), /كلمة_ناقصة/);
  assert.match(JSON.stringify(sent), /حرف_قبل_الأخير/);
  assert.match(JSON.stringify(sent), /عدد_الكلمات/);
  assert.match(JSON.stringify(sent), /حرف_ثاني/);
  assert.match(JSON.stringify(sent), /مثنى_الكلمة/);
  assert.match(JSON.stringify(sent), /حرف_ثالث/);
  assert.match(JSON.stringify(sent), /نوع_الجملة/);
  assert.match(JSON.stringify(sent), /حرف_رابع/);
  assert.match(JSON.stringify(sent), /مفرد_المثنى/);
  assert.match(JSON.stringify(sent), /حرف_خامس/);
  assert.match(JSON.stringify(sent), /جمع_المؤنث/);
  assert.match(JSON.stringify(sent), /حرف_سادس/);
  assert.match(JSON.stringify(sent), /جمع_المذكر/);
  assert.match(JSON.stringify(sent), /جذر_الكلمة/);
  assert.match(JSON.stringify(sent), /وزن_الكلمة/);
  assert.match(JSON.stringify(sent), /همزة_الكلمة/);
  assert.match(JSON.stringify(sent), /ترتيب_زمني/);
  assert.match(JSON.stringify(sent), /تاء_مربوطة/);
  assert.match(JSON.stringify(sent), /ألف_مقصورة/);
  assert.match(JSON.stringify(sent), /تنوين_الكلمة/);
  const menuPayload = sent.find((row) => row.payload)?.payload;
  const params = menuPayload?.interactiveMessage?.nativeFlowMessage?.buttons?.[0]?.buttonParamsJson
    || menuPayload?.buttons?.[0]?.buttonParamsJson
    || "";
  if (params) {
    const parsed = JSON.parse(params);
    for (const section of parsed.sections || []) {
      assert.ok((section.rows || []).length <= 10, "قسم القائمة يتجاوز عشرة صفوف");
    }
  }
});

test("direct games: doors, dice, arrow and vote work by text commands", async () => {
  resetDirectGames();
  const { sent, conn, m } = fake();
  const rng = () => 0; // trap/answer/bot are deterministic
  await handler(m, { command: "كنز_الأبواب", args: [], conn, rng });
  await handler(m, { command: "كنز_الأبواب", args: ["2"], conn, rng });
  await handler(m, { command: "مبارزة_النرد", args: [], conn, rng });
  await handler(m, { command: "مبارزة_النرد", args: ["رمي"], conn, rng });
  await handler(m, { command: "اتجاه_السهم", args: [], conn, rng });
  await handler(m, { command: "اتجاه_السهم", args: ["يمين"], conn, rng });
  await handler(m, { command: "تصويت_الكنز", args: [], conn, rng });
  for (const sender of ["1@s.whatsapp.net", "2@s.whatsapp.net", "3@s.whatsapp.net"]) {
    await handler({ ...m, sender }, { command: "تصويت_الكنز", args: ["1"], conn, rng });
  }
  assert.match(JSON.stringify(sent), /poll|تصويت_الكنز/);
  assert.match(JSON.stringify(sent), /وجدت الكنز|السلسلة|مجموعك/);
});

test("direct games: proverb, sentence and auction work by text", async () => {
  resetDirectGames();
  const { sent, conn, m } = fake();
  const rng = () => 0;
  await handler(m, { command: "أمثال", args: [], conn, rng });
  await handler(m, { command: "أمثال", args: ["الفرج"], conn, rng });
  await handler(m, { command: "ترتيب_الجملة", args: [], conn, rng });
  await handler(m, { command: "ترتيب_الجملة", args: ["أحب", "القراءة", "كل", "مساء"], conn, rng });
  await handler(m, { command: "مزاد_المون", args: [], conn, rng });
  for (const [sender, bid] of [["1@s.whatsapp.net", "30"], ["2@s.whatsapp.net", "50"], ["3@s.whatsapp.net", "80"]]) {
    await handler({ ...m, sender }, { command: "مزاد_المون", args: [bid], conn, rng });
  }
  const blob = JSON.stringify(sent);
  assert.match(blob, /صحيح|الفرج/);
  assert.match(blob, /جملة صحيحة|أحب القراءة كل مساء/);
  assert.match(blob, /أُغلق المزاد|فزت بالمزاد/);
});

test("direct games: synonym and antonym work by text", async () => {
  resetDirectGames();
  const { sent, conn, m } = fake();
  const rng = () => 0;
  await handler(m, { command: "مرادف", args: [], conn, rng });
  await handler(m, { command: "مرادف", args: ["فرحان"], conn, rng });
  await handler(m, { command: "عكس_الكلمة", args: [], conn, rng });
  await handler(m, { command: "عكس_الكلمة", args: ["نهار"], conn, rng });
  const blob = JSON.stringify(sent);
  assert.match(blob, /صحيح/);
  assert.match(blob, /فرحان|نهار/);
});

test("direct games: plural and singular work by text", async () => {
  resetDirectGames();
  const { sent, conn, m } = fake();
  const rng = () => 0;
  await handler(m, { command: "جمع_الكلمة", args: [], conn, rng });
  await handler(m, { command: "جمع_الكلمة", args: ["كتب"], conn, rng });
  await handler(m, { command: "مفرد_الجمع", args: [], conn, rng });
  await handler(m, { command: "مفرد_الجمع", args: ["كتاب"], conn, rng });
  const blob = JSON.stringify(sent);
  assert.match(blob, /صحيح/);
  assert.match(blob, /كتب|كتاب/);
});

test("direct games: word type and gender work by text", async () => {
  resetDirectGames();
  const { sent, conn, m } = fake();
  const rng = () => 0;
  await handler(m, { command: "نوع_الكلمة", args: [], conn, rng });
  await handler(m, { command: "نوع_الكلمة", args: ["اسم"], conn, rng });
  await handler(m, { command: "مذكر_مؤنث", args: [], conn, rng });
  await handler(m, { command: "مذكر_مؤنث", args: ["مذكر"], conn, rng });
  const blob = JSON.stringify(sent);
  assert.match(blob, /صحيح/);
  assert.match(blob, /مدرسة|معلم/);
});

test("direct games: first letter and reversed word work by text", async () => {
  resetDirectGames();
  const { sent, conn, m } = fake();
  const rng = () => 0;
  await handler(m, { command: "حرف_أول", args: [], conn, rng });
  await handler(m, { command: "حرف_أول", args: ["م"], conn, rng });
  await handler(m, { command: "كلمة_معكوسة", args: [], conn, rng });
  await handler(m, { command: "كلمة_معكوسة", args: ["كتاب"], conn, rng });
  const blob = JSON.stringify(sent);
  assert.match(blob, /صحيح/);
  assert.match(blob, /مدرسة|كتاب/);
});

test("direct games: last letter and letter count work by text", async () => {
  resetDirectGames();
  const { sent, conn, m } = fake();
  const rng = () => 0;
  await handler(m, { command: "حرف_أخير", args: [], conn, rng });
  await handler(m, { command: "حرف_أخير", args: ["ة"], conn, rng });
  await handler(m, { command: "عدد_الحروف", args: [], conn, rng });
  await handler(m, { command: "عدد_الحروف", args: ["٤"], conn, rng });
  const blob = JSON.stringify(sent);
  assert.match(blob, /صحيح/);
  assert.match(blob, /مدرسة|كتاب/);
});

test("direct games: middle letter and missing letter work by text", async () => {
  resetDirectGames();
  const { sent, conn, m } = fake();
  const rng = () => 0;
  await handler(m, { command: "حرف_وسط", args: [], conn, rng });
  await handler(m, { command: "حرف_وسط", args: ["م"], conn, rng });
  await handler(m, { command: "كلمة_ناقصة", args: [], conn, rng });
  await handler(m, { command: "كلمة_ناقصة", args: ["ا"], conn, rng });
  const blob = JSON.stringify(sent);
  assert.match(blob, /صحيح/);
  assert.match(blob, /قمر|كت_ب/);
});

test("direct games: penultimate letter and word count work by text", async () => {
  resetDirectGames();
  const { sent, conn, m } = fake();
  const rng = () => 0;
  await handler(m, { command: "حرف_قبل_الأخير", args: [], conn, rng });
  await handler(m, { command: "حرف_قبل_الأخير", args: ["م"], conn, rng });
  await handler(m, { command: "عدد_الكلمات", args: [], conn, rng });
  await handler(m, { command: "عدد_الكلمات", args: ["٣"], conn, rng });
  const blob = JSON.stringify(sent);
  assert.match(blob, /صحيح/);
  assert.match(blob, /قمر|موساشي يحرس المكتبة/);
});

test("direct games: second letter and dual form work by text", async () => {
  resetDirectGames();
  const { sent, conn, m } = fake();
  const rng = () => 0;
  await handler(m, { command: "حرف_ثاني", args: [], conn, rng });
  await handler(m, { command: "حرف_ثاني", args: ["م"], conn, rng });
  await handler(m, { command: "مثنى_الكلمة", args: [], conn, rng });
  await handler(m, { command: "مثنى_الكلمة", args: ["كتابان"], conn, rng });
  const blob = JSON.stringify(sent);
  assert.match(blob, /صحيح/);
  assert.match(blob, /قمر|كتاب/);
});

test("direct games: third letter and sentence type work by text", async () => {
  resetDirectGames();
  const { sent, conn, m } = fake();
  const rng = () => 0;
  await handler(m, { command: "حرف_ثالث", args: [], conn, rng });
  await handler(m, { command: "حرف_ثالث", args: ["ر"], conn, rng });
  await handler(m, { command: "نوع_الجملة", args: [], conn, rng });
  await handler(m, { command: "نوع_الجملة", args: ["اسمية"], conn, rng });
  const blob = JSON.stringify(sent);
  assert.match(blob, /صحيح/);
  assert.match(blob, /قمر|السماء صافية/);
});

test("direct games: fourth letter and dual singular work by text", async () => {
  resetDirectGames();
  const { sent, conn, m } = fake();
  const rng = () => 0;
  await handler(m, { command: "حرف_رابع", args: [], conn, rng });
  await handler(m, { command: "حرف_رابع", args: ["ب"], conn, rng });
  await handler(m, { command: "مفرد_المثنى", args: [], conn, rng });
  await handler(m, { command: "مفرد_المثنى", args: ["كتاب"], conn, rng });
  const blob = JSON.stringify(sent);
  assert.match(blob, /صحيح/);
  assert.match(blob, /كتاب|كتابان/);
});

test("direct games: fifth letter and feminine plural work by text", async () => {
  resetDirectGames();
  const { sent, conn, m } = fake();
  const rng = () => 0;
  await handler(m, { command: "حرف_خامس", args: [], conn, rng });
  await handler(m, { command: "حرف_خامس", args: ["ة"], conn, rng });
  await handler(m, { command: "جمع_المؤنث", args: [], conn, rng });
  await handler(m, { command: "جمع_المؤنث", args: ["معلمات"], conn, rng });
  const blob = JSON.stringify(sent);
  assert.match(blob, /صحيح/);
  assert.match(blob, /مدرسة|معلمة/);
});

test("direct games: sixth letter and masculine plural work by text", async () => {
  resetDirectGames();
  const { sent, conn, m } = fake();
  const rng = () => 0;
  await handler(m, { command: "حرف_سادس", args: [], conn, rng });
  await handler(m, { command: "حرف_سادس", args: ["ى"], conn, rng });
  await handler(m, { command: "جمع_المذكر", args: [], conn, rng });
  await handler(m, { command: "جمع_المذكر", args: ["معلمون"], conn, rng });
  const blob = JSON.stringify(sent);
  assert.match(blob, /صحيح/);
  assert.match(blob, /مستشفى|معلم/);
});

test("direct games: root, pattern, hamza and chronology work by text", async () => {
  resetDirectGames();
  const { sent, conn, m } = fake();
  const rng = () => 0;
  await handler(m, { command: "جذر_الكلمة", args: [], conn, rng });
  await handler(m, { command: "جذر_الكلمة", args: ["كتب"], conn, rng });
  await handler(m, { command: "وزن_الكلمة", args: [], conn, rng });
  await handler(m, { command: "وزن_الكلمة", args: ["فاعل"], conn, rng });
  await handler(m, { command: "همزة_الكلمة", args: [], conn, rng });
  await handler(m, { command: "همزة_الكلمة", args: ["قطع"], conn, rng });
  await handler(m, { command: "ترتيب_زمني", args: [], conn, rng });
  const prompt = sent.map((row) => row.text || "").find((text) => text.includes("ترتيب زمني")) || "";
  const lines = prompt.split("\n").filter((line) => /^\d\)/.test(line));
  const rank = { "الهجرة النبوية": 1, "فتح مكة": 2, "حجة الوداع": 3 };
  const answer = lines
    .map((line, idx) => ({ idx: idx + 1, name: line.replace(/^\d\)\s*/, "") }))
    .sort((a, b) => rank[a.name] - rank[b.name])
    .map((row) => row.idx)
    .join(" ");
  await handler(m, { command: "ترتيب_زمني", args: answer.split(" "), conn, rng });
  const blob = JSON.stringify(sent);
  assert.match(blob, /صحيح/);
  assert.match(blob, /كاتب|الهجرة/);
});

test("direct games: ta marbuta, alef maqsura and tanween work by text", async () => {
  resetDirectGames();
  const { sent, conn, m } = fake();
  const rng = () => 0;
  await handler(m, { command: "تاء_مربوطة", args: [], conn, rng });
  await handler(m, { command: "تاء_مربوطة", args: ["مربوطة"], conn, rng });
  await handler(m, { command: "ألف_مقصورة", args: [], conn, rng });
  await handler(m, { command: "ألف_مقصورة", args: ["مقصورة"], conn, rng });
  await handler(m, { command: "تنوين_الكلمة", args: [], conn, rng });
  await handler(m, { command: "تنوين_الكلمة", args: ["ضم"], conn, rng });
  const blob = JSON.stringify(sent);
  assert.match(blob, /صحيح/);
  assert.match(blob, /مدرسة|مستشفى|كتاب/);
});
