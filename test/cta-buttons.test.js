/**
 * 🟢 أزرار CTA بدل الروابط الخام — «ما اريد على شكل رابط اريد زي كذا» (المانجا).
 * - كل رسالة ويب: الرابط الموقّع داخل زر cta_url فقط، لا t=/رابط طويل/رقم في النص.
 * - fallback عند تعذّر الزر: إرشاد قصير بلا كشف توكن.
 */
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";

process.env.WEB_SECRET ||= "musashi-test-secret-0123456789";

import { stripSignedWebUrls, webCtaFallback, sendInteractiveCard, openWebviewButton } from "../lib/interactive.js";
import panelLink from "../modules/bank/panel_link.js";
import mangaWeb from "../modules/manga/manga_web.js";
import topHandler from "../modules/bank/top.js";
import arcadeV2 from "../modules/games/arcade_v2.js";
import { webPlayLine, chessStandaloneLine } from "../lib/gamesWeb.js";

const SENDER = "966500000099@s.whatsapp.net";
const PRIVATE = SENDER;
const GROUP = "120363000000000099@g.us";

function makeConn() {
  const sent = [], relayed = [];
  return {
    sent, relayed,
    sendMessage: async (chat, payload, opts) => { sent.push({ chat, payload, opts }); return { key: { id: "m" } }; },
    relayMessage: async (jid, message, opts) => { relayed.push({ jid, message, opts }); return { key: { id: "r" } }; },
    user: { id: "966500000000@s.whatsapp.net" },
  };
}
function makeM(chat = PRIVATE) {
  const replies = [];
  return {
    replies, chat, sender: SENDER, pushName: "أحمد", command: "", text: "", args: [],
    reply: async (t) => { replies.push(String(t)); return { key: { id: "x" } }; },
    react: async () => {},
  };
}
function allTexts(conn, m) {
  return [...conn.sent.map((s) => String(s.payload?.text || s.payload?.caption || "")), ...(m?.replies || [])].join("\n");
}
function assertNoRawSigned(text, label) {
  assert.ok(!/[?&]t=/.test(text), `${label}: لا t= في النص`);
  assert.ok(!/https?:\/\/\S{60,}/.test(text), `${label}: لا رابط طويل في النص`);
  assert.ok(!text.includes("966500000099"), `${label}: لا رقم المستخدم في النص`);
}
function setup() {
  global.db = { users: {}, groups: {}, settings: {}, clans: {}, bank: { accounts: {}, stats: { transfers: 0, transferred: 0 }, loans: {} }, touch: () => {}, flushSync: () => {} };
  process.env.GAMES_URL = "https://games.example.com";
}
test.afterEach(() => { delete process.env.GAMES_URL; delete process.env.ENABLE_NATIVE_BUTTONS; global.db = undefined; });

test("CTA1) stripSignedWebUrls/webCtaFallback يحذفان الموقّع ويبقيان العام القصير", () => {
  const signed = "https://games.example.com/panel?c=120363%40g.us&u=966500000099%40s.whatsapp.net&t=abc.def";
  const out = webCtaFallback(`افتح:\n🔗 ${signed}\nالقناة: https://whatsapp.com/channel/abc`, ".لوحة_البوت");
  assertNoRawSigned(out, "fallback");
  assert.ok(out.includes("https://whatsapp.com/channel/abc"), "الرابط العام القصير يبقى");
  assert.match(out, /زر CTA/);
  assert.equal(stripSignedWebUrls(signed), "");
});

test("CTA2) .لوحة_البوت بأزرار مفعّلة: زرّا المانجا أولًا والتوكن داخل الزر فقط", async () => {
  setup(); process.env.ENABLE_NATIVE_BUTTONS = "true";
  const conn = makeConn(); const m = makeM();
  await panelLink(m, { conn });
  if (!conn.relayed.length) {
    // نسخة بلا Baileys مثبّتة: fallback النظيف هو السلوك الصحيح
    assertNoRawSigned(allTexts(conn, m), "fallback اللوحة بلا Baileys");
    assert.match(allTexts(conn, m), /زر CTA/);
    return;
  }
  assert.equal(conn.relayed.length, 1, "بطاقة Native Flow واحدة");
  const im = conn.relayed[0].message.viewOnceMessage.message.interactiveMessage;
  assertNoRawSigned(`${im.header.title}\n${im.body.text}\n${im.footer.text}`, "نص بطاقة اللوحة");
  const buttons = im.nativeFlowMessage.buttons;
  assert.ok(buttons.length >= 2 && buttons.every((b) => b.name === "cta_url"), "كلها أزرار CTA");
  const p0 = JSON.parse(buttons[0].buttonParamsJson);
  const p1 = JSON.parse(buttons[1].buttonParamsJson);
  assert.match(p0.display_text, /افتح لوحة التحكم/);
  assert.match(p1.display_text, /فتح في المتصفح/);
  assert.match(p0.url, /\/panel\?.*t=/, "التوكن داخل الزر");
  assert.equal(p0.webview_interaction, true);
});

test("CTA3) .لوحة_البوت و.مانجا_ويب و.توب و.أركيد_جديد بلا أزرار: fallback نظيف", async () => {
  setup(); process.env.ENABLE_NATIVE_BUTTONS = "false";
  for (const [label, handler, extra] of [
    ["لوحة", panelLink, {}],
    ["مانجا", mangaWeb, {}],
    ["توب", topHandler, { command: "توب", args: [] }],
    ["أركيد", arcadeV2, { command: "أركيد_جديد" }],
  ]) {
    const conn = makeConn(); const m = makeM();
    await handler(m, { conn, ...extra });
    const texts = allTexts(conn, m);
    assert.ok(texts.length > 0, `${label}: وصلت رسالة`);
    assertNoRawSigned(texts, label);
    assert.ok(!texts.includes("https://"), `${label}: لا رابط خام إطلاقًا في fallback`);
  }
});

test("CTA4) .توب في مجموعة: القائمة بالمجموعة وزر الويب في الخاص فقط", async () => {
  setup(); process.env.ENABLE_NATIVE_BUTTONS = "true";
  const conn = makeConn(); const m = makeM(GROUP);
  await topHandler(m, { conn, command: "توب", args: [] });
  assert.equal(conn.relayed.filter((r) => r.jid === GROUP).length, 0, "لا زر موقّع في المجموعة");
  if (conn.relayed.length) {
    assert.equal(conn.relayed.filter((r) => r.jid === SENDER).length, 1, "البطاقة في الخاص");
  } else {
    assert.ok(conn.sent.some((s) => s.chat === SENDER), "fallback الخاص بلا Baileys");
  }
  assertNoRawSigned(allTexts(conn, m), "نص المجموعة");
});

test("CTA5) sendInteractiveCard ينقّي fallback قديمًا يحمل رابطًا موقّعًا", async () => {
  setup(); process.env.ENABLE_NATIVE_BUTTONS = "false";
  const conn = makeConn();
  const url = "https://games.example.com/bank?u=966500000099%40s.whatsapp.net&t=secret.token";
  await sendInteractiveCard(conn, PRIVATE, {
    title: "بنك", body: `الجسم ${url}`, fallbackBody: `احتياطي 🔗 ${url}`,
    buttons: [openWebviewButton("🏦 افتح البنك", url)],
  });
  assertNoRawSigned(allTexts(conn), "fallback المركزي");
  assert.match(allTexts(conn), /زر CTA/);
});

test("CTA6) webPlayLine/chessStandaloneLine بلا رابط", () => {
  setup();
  for (const line of [webPlayLine("xo", GROUP, SENDER, "أحمد"), chessStandaloneLine(GROUP, SENDER, "أحمد")]) {
    assert.match(line, /زر CTA/);
    assertNoRawSigned(line, "سطر الويب");
  }
});

test("CTA7) فحص مصدر: لا fallback يحمل رابطًا خامًا في بوابات الويب", () => {
  const files = [
    "modules/bank/panel_link.js", "modules/bank/portal.js", "modules/bank/top.js",
    "modules/clanwars/clanwars.js", "modules/duels/arena_web.js",
    "modules/gacha/gachaPortal.js", "modules/games/arcadePortal.js",
    "modules/games/arcade_v2.js", "modules/games/casino.js", "modules/games/catalog.js",
    "modules/games/chess.js", "modules/games/hub.js", "modules/manga/manga_web.js",
    "modules/owner/bank_dev.js", "modules/owner/devpanel.js",
    "modules/system/site.js", "modules/weapons/portal.js", "lib/gamesWeb.js",
  ];
  for (const file of files) {
    const src = fs.readFileSync(path.join(process.cwd(), file), "utf8");
    assert.ok(!/🔗 \$\{(url|webUrl|link|joinLink)\}/.test(src), `${file}: لا 🔗 رابط خام`);
    assert.ok(!/fallbackBody:[^,\n]*\$\{(url|webUrl|link|joinLink)\}/.test(src), `${file}: fallback بلا رابط`);
    assert.ok(!src.includes("bodyWithLink"), `${file}: لا bodyWithLink`);
  }
});
