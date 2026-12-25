/**
 * 🏦 MUSASHI BOT · test/bank-webview.test.js
 * فتح البنك من داخل واتساب:
 * - زر open_webview بمعيار in_app_webview: true
 * - زر cta_url احتياطي للمتصفح
 * - بطاقة .بنك تصل للخاص مع الرابط الكامل وتعمل عبر GAMES_URL
 * - التحقق من التوكين HMAC للرابط
 */
import test from "node:test";
import assert from "node:assert/strict";

import { openWebviewButton, ctaUrlButton } from "../lib/interactive.js";
import { bankLink } from "../lib/bankWeb.js";
import { verifyScopedWebToken } from "../lib/bank/webToken.js";
import portal from "../modules/bank/portal.js";

const CHAT = "120363000000000888@g.us";
const USER = "966500000012@s.whatsapp.net";

function setupDb() {
  global.db = {
    users: {},
    groups: {},
    settings: {},
    subConfigs: {},
    bank: { accounts: {}, stats: { transfers: 0, transferred: 0 } },
    touch: () => {},
    flushSync: () => {},
  };
}

test("زر الويب (كان open_webview) يُرسل الآن cta_url المقبول من كل الحسابات — إصلاح «صح دون رد»", () => {
  const btn = openWebviewButton("🏦 افتح البنك", "https://musashi.spcfy.eu/bank?x=1");
  assert.equal(btn.name, "cta_url");
  const params = JSON.parse(btn.buttonParamsJson);
  assert.equal(params.display_text, "🏦 افتح البنك");
  assert.equal(params.url, "https://musashi.spcfy.eu/bank?x=1");
  assert.equal(params.merchant_url, params.url);
  assert.equal(params.landing_page_url, params.url);
  // فتح داخل متصفح واتساب الداخلي في الإصدارات الداعمة
  assert.equal(params.webview_interaction, true);
});

test("زر cta_url الاحتياطي يُبنى بنفس الرابط", () => {
  const btn = ctaUrlButton("🌐 فتح في المتصفح", "https://musashi.spcfy.eu/bank?x=1");
  assert.equal(btn.name, "cta_url");
  const params = JSON.parse(btn.buttonParamsJson);
  assert.equal(params.url, "https://musashi.spcfy.eu/bank?x=1");
  assert.equal(params.merchant_url, params.url);
  // توافق موسّع: فتح داخل متصفح واتساب الداخلي عند الإصدارات الداعمة
  assert.equal(params.webview_interaction, true);
  assert.equal(params.landing_page_url, "https://musashi.spcfy.eu/bank?x=1");
});

test("bankLink يبني رابط HTTPS عام من GAMES_URL بتوكين مقيّد صالح و?t= فقط", () => {
  process.env.GAMES_URL = "https://musashi.spcfy.eu";
  const url = bankLink(CHAT, USER, "Art");
  assert.ok(url.startsWith("https://musashi.spcfy.eu/bank?"));
  const params = new URL(url).searchParams;
  assert.equal(params.get("u"), null, "لا رقم في الرابط");
  assert.equal(params.get("c"), null, "لا محادثة في الرابط");
  assert.equal(params.get("n"), null, "لا اسم في الرابط");
  const token = params.get("t");
  const v = verifyScopedWebToken(token);
  assert.equal(v.ok, true);
  assert.equal(v.payload.scope, "bank");
  assert.equal(v.payload.u, USER);
  assert.equal(v.payload.c, CHAT);
  assert.ok(v.payload.exp - v.payload.iat <= 60 * 60 * 1000, "انتهاء ساعة كحد أقصى لا سنة");
  delete process.env.GAMES_URL;
});

test("bankLink يرجع null بدون GAMES_URL (لا روابط IP داخلية)", () => {
  delete process.env.GAMES_URL;
  delete process.env.PUBLIC_WEB_URL;
  assert.equal(bankLink(CHAT, USER, "Art"), null);
});

test(".بنك في مجموعة: تصل البطاقة للخاص وfallback بلا رابط خام/توكن", async () => {
  setupDb();
  process.env.GAMES_URL = "https://musashi.spcfy.eu";
  const sent = [];
  const conn = { sendMessage: async (jid, payload) => (sent.push({ jid, payload }), { key: { id: "m1" } }) };
  const replies = [];
  const m = {
    chat: CHAT,
    sender: USER,
    pushName: "Art",
    isGroup: true,
    reply: async (t) => replies.push(t),
  };
  await portal(m, { conn });
  const toPrivate = sent.find((s) => s.jid === USER);
  assert.ok(toPrivate, "لم تُرسل البطاقة للخاص");
  const text = toPrivate.payload.text || "";
  assert.ok(text.includes("بنك MUSASHI"));
  assert.ok(!text.includes("https://"), "لا رابط خام في fallback");
  assert.ok(!/[?&]t=/.test(text), "لا توكن في النص");
  assert.match(text, /زر CTA/);
  assert.ok(replies.join(" ").includes("الخاص"));
  delete process.env.GAMES_URL;
});

test(".بنك في الخاص: يرد مباشرة على نفس المحادثة", async () => {
  setupDb();
  process.env.GAMES_URL = "https://musashi.spcfy.eu";
  const sent = [];
  const conn = { sendMessage: async (jid, payload) => (sent.push({ jid, payload }), { key: { id: "m2" } }) };
  const m = {
    chat: USER,
    sender: USER,
    pushName: "Art",
    isGroup: false,
    reply: async () => {},
  };
  await portal(m, { conn });
  assert.equal(sent.length, 1);
  assert.equal(sent[0].jid, USER);
  assert.ok((sent[0].payload.text || "").includes("بنك MUSASHI"));
  delete process.env.GAMES_URL;
});
