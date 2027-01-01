import test from "node:test";
import assert from "node:assert/strict";
import handler, {
  SEALS,
  buildSealSequence,
  parseSealAnswer,
  sealsMatch,
} from "../modules/games/seal_memory.js";

function fake(chat = "seal@g.us") {
  const replies = [];
  const sent = [];
  const m = {
    chat,
    sender: "966501234567@s.whatsapp.net",
    text: "",
    reply: async (t) => { replies.push(String(t)); },
  };
  const conn = {
    sendMessage: async (...args) => { sent.push(args); },
  };
  return { m, conn, replies, sent };
}

test("تسلسل الأختام محلي وبلا تكرار داخل الجولة", () => {
  const seq = buildSealSequence(4, () => 0);
  assert.equal(seq.length, 4);
  assert.equal(new Set(seq).size, 4);
  for (const seal of seq) assert.ok(SEALS.includes(seal));
});

test("مطابقة الإجابة تقبل التطبيع العربي", () => {
  assert.deepEqual(parseSealAnswer("سيف، قمر تنين"), ["سيف", "قمر", "تنين"]);
  assert.equal(sealsMatch(["نجمة"], ["نجمه"]), true);
  assert.equal(sealsMatch(["سيف", "قمر"], ["قمر", "سيف"]), false);
});

test("بدء الجولة يعرض الأختام بلا رابط", async () => {
  global.sealMemoryGames = {};
  const { m, replies } = fake("seal-start@g.us");
  await handler(m, { conn: { sendMessage: async () => {} }, text: "" });
  assert.match(replies[0], /ختم موساشي/);
  assert.match(replies[0], /سيف|قمر|تنين|صقر|موج|نجمة|درع|ريشة/);
  assert.doesNotMatch(replies[0], /https?:\/\//);
  const game = global.sealMemoryGames[m.chat];
  assert.equal(game.sequence.length, 3);
  clearTimeout(game.timer);
  delete global.sealMemoryGames[m.chat];
});

test("الإجابة الصحيحة تطيل التسلسل ثم الفوز بلا رقم مكشوف في نص الجائزة عند غياب السجل", async () => {
  global.sealMemoryGames = {};
  const chat = "seal-play@g.us";
  const { m, conn, replies, sent } = fake(chat);
  await handler(m, { conn, text: "" });
  let game = global.sealMemoryGames[chat];
  const answer = game.sequence.join(" ");
  m.text = `.ختم_موساشي ${answer}`;
  const advanced = await handler(m, { conn, text: answer });
  assert.equal(advanced, true);
  game = global.sealMemoryGames[chat];
  assert.equal(game.sequence.length, 4);

  while (global.sealMemoryGames[chat] && global.sealMemoryGames[chat].sequence.length < 6) {
    m.text = global.sealMemoryGames[chat].sequence.join(" ");
    await handler.before(m, { conn });
  }
  m.text = global.sealMemoryGames[chat].sequence.join(" ");
  await handler.before(m, { conn });
  assert.equal(global.sealMemoryGames[chat], undefined);
  const out = [...replies, ...sent.map((args) => String(args[1]?.text || ""))].join("\n");
  assert.match(out, /اكتمل ختم موساشي|ترتيب صحيح/);
  assert.doesNotMatch(out, /https?:\/\//);
});
