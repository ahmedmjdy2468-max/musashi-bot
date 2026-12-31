/**
 * ⚖️ MUSASHI BOT · test/legal-command.test.js
 * بطاقة «قوانين موساشي»: .قوانين في الخاص (و.قوانين قانوني) وأسماؤها
 * المباشرة ترسل 3 أزرار CTA خضراء لصفحات الموقع القانونية
 * (#/privacy · #/terms · #/copyright)، بلا رابط/توكن/رقم في النص.
 * تعارض موثّق: «قوانين» محجوز لقوانين المجموعة في welcome-rules —
 * لا يُسجَّل مرتين، وفي المجموعة تُرفق البطاقة بعد قوانين المجموعة.
 */
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const read = (rel) => readFileSync(new URL(`../${rel}`, import.meta.url), "utf8");

function mockChat(isGroup) {
  const sent = [];
  const replies = [];
  const conn = {
    sendMessage: async (chat, payload) => { sent.push({ chat, payload }); return {}; },
  };
  const m = {
    chat: isGroup ? "120363000000000000@g.us" : "96800000000@s.whatsapp.net",
    sender: "96800000000@s.whatsapp.net",
    isGroup,
    reply: async (text) => { replies.push(text); return {}; },
  };
  return { conn, m, sent, replies };
}

test("البطاقة القانونية: 3 أزرار CTA لصفحات #/privacy و#/terms و#/copyright وبلا رابط في النص", async () => {
  const prev = process.env.GAMES_URL;
  process.env.GAMES_URL = "https://musashi.example";
  try {
    const mod = await import("../modules/system/legal.js");
    assert.deepEqual(mod.default.command, ["قوانين_موساشي", "الخصوصية", "شروط_الاستخدام", "حقوق_النشر"]);
    assert.ok(!mod.default.command.includes("قوانين"), "لا إعادة تسجيل لاسم محجوز لقوانين المجموعة");
    assert.equal(mod.default.category, "info");
    assert.ok(mod.default.desc && mod.default.usage.includes(".قوانين_موساشي"));

    const card = mod.legalCard();
    assert.equal(card.buttons.length, 3, "ثلاثة أزرار بالضبط");
    const urls = card.buttons.map((b) => {
      assert.equal(b.name, "cta_url");
      return JSON.parse(b.buttonParamsJson);
    });
    // رابط قانوني مرقّم النسخة: /manga/?v=<build>#/… (الهاش بعد الاستعلام يعمل)
    assert.deepEqual(
      urls.map((p) => p.url.replace(/\?v=[^#]+/, "?v=BUILD")),
      [
        "https://musashi.example/manga/?v=BUILD#/privacy",
        "https://musashi.example/manga/?v=BUILD#/terms",
        "https://musashi.example/manga/?v=BUILD#/copyright",
      ]);
    assert.match(urls[0].display_text, /الخصوصية/);
    assert.match(urls[1].display_text, /شروط الاستخدام/);
    assert.match(urls[2].display_text, /حقوق النشر/);
    for (const text of [card.title, card.body, card.fallbackBody]) {
      assert.doesNotMatch(text, /https?:\/\//, "لا رابط مكشوف في النص");
      assert.doesNotMatch(text, /[?&](t|token|u|c)=/, "لا توكن في النص");
      assert.doesNotMatch(text, /\d{9,}/, "لا رقم هاتف في النص");
    }
  } finally {
    if (prev === undefined) delete process.env.GAMES_URL;
    else process.env.GAMES_URL = prev;
  }
});

test("بلا GAMES_URL: لا أزرار ورسالة ضبط واضحة", async () => {
  const prevGames = process.env.GAMES_URL;
  const prevPublic = process.env.PUBLIC_WEB_URL;
  delete process.env.GAMES_URL;
  delete process.env.PUBLIC_WEB_URL;
  try {
    const { legalCard } = await import("../modules/system/legal.js");
    const card = legalCard();
    assert.equal(card.buttons.length, 0);
    assert.match(card.body, /خدمة الموقع غير جاهزة/);
    assert.doesNotMatch(card.body, /GAMES_URL/);
    assert.doesNotMatch(card.fallbackBody, /https?:\/\//);
  } finally {
    if (prevGames !== undefined) process.env.GAMES_URL = prevGames;
    if (prevPublic !== undefined) process.env.PUBLIC_WEB_URL = prevPublic;
  }
});

test(".قوانين في الخاص و.قوانين قانوني في المجموعة يرسلان البطاقة وحدها بلا رابط مكشوف", async () => {
  const prev = process.env.GAMES_URL;
  process.env.GAMES_URL = "https://musashi.example";
  try {
    const welcomeRules = (await import("../modules/admin/welcome-rules.js")).default;
    assert.equal(welcomeRules.command.filter((c) => c === "قوانين").length, 1, "«قوانين» مسجّل مرة واحدة فقط");

    for (const [isGroup, text] of [[false, ""], [true, "قانوني"]]) {
      const { conn, m, sent, replies } = mockChat(isGroup);
      await welcomeRules(m, { conn, bot: {}, command: "قوانين", text, args: text ? [text] : [] });
      const texts = [...replies, ...sent.map((s) => s.payload.text || "")];
      assert.equal(texts.length, 1, "رسالة بطاقة واحدة");
      assert.match(texts[0], /قوانين موساشي/);
      assert.doesNotMatch(texts[0], /https?:\/\//, "لا رابط مكشوف في النص المرسل");
      assert.doesNotMatch(texts[0], /نفّذ هذا الأمر داخل المجموعة/);
    }

    // الاسم المباشر يعمل في المجموعة أيضًا
    const legal = (await import("../modules/system/legal.js")).default;
    const { conn, m, sent, replies } = mockChat(true);
    await legal(m, { conn });
    const texts = [...replies, ...sent.map((s) => s.payload.text || "")];
    assert.equal(texts.length, 1);
    assert.match(texts[0], /سياسة الخصوصية/);
    assert.doesNotMatch(texts[0], /https?:\/\//);
  } finally {
    if (prev === undefined) delete process.env.GAMES_URL;
    else process.env.GAMES_URL = prev;
  }
});

test("في المجموعة: قوانين المجموعة كما هي والبطاقة تُرفق بعدها (.القوانين بلا بطاقة)", () => {
  const src = read("modules/admin/welcome-rules.js");
  assert.match(src, /await m\.reply\(formatted\.text\);\n\s+\/\/ \.قوانين \(لا \.القوانين\) يُرفق بطاقة الصفحات القانونية/);
  assert.match(src, /if \(cmd === "قوانين"\) await sendLegalCard\(conn, m\);/);
  assert.match(src, /"تعيين_قوانين"/, "أمر تعيين قوانين المجموعة محفوظ");
  const docs = read("core/commandDocs.js");
  for (const name of ["قوانين_موساشي", "الخصوصية", "شروط_الاستخدام", "حقوق_النشر"]) {
    assert.match(docs, new RegExp(`${name}:`), `شرح ${name} في commandDocs`);
  }
  assert.match(read("web/server/assistantKb.js"), /\.قوانين_موساشي/, "مذكور في قاعدة معرفة المساعد");
});
