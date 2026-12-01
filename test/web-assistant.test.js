/**
 * 🤖 MUSASHI BOT · test/web-assistant.test.js
 * المساعد الذكي لصفحات الويب الداخلية (البنك + المانجا/المانهوا):
 * - askWebAssistant: مسار الذكاء الاصطناعي عبر محرك مُحقَن، والرجوع لقاعدة المعرفة العربية عند الفشل.
 * - الخصوصية: كل رد يُنقّى من أي أرقام طويلة (هاتف/معرّف واتساب) قبل العرض.
 * - المساران: POST ai_ask في /api/bank/action و POST /api/manga/assistant (توكن + معدّل خاص).
 * - تنظيف السؤال والسجل: بلا محارف تحكم، بلا وسوم، السجل ≤ 6 رسائل.
 * بلا أي طلب شبكة — المفتاح MUSASHI_WEB_AI_DISABLED=1 يوقف محرك الذكاء كلياً في اختبارات المسارات.
 */
import test from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import fs from "node:fs";

process.env.WEB_SECRET ||= "musashi-test-secret-0123456789";
process.env.MUSASHI_WEB_AI_DISABLED = "1";

import {
  askWebAssistant,
  sanitizeHistory,
  stripSensitive,
} from "../lib/webAssistant.js";
import {
  signWebToken,
  handleBankWebRequest,
  ensureBankAccount,
  clearBankWebState,
  AI_ACTIONS_PER_WINDOW,
} from "../lib/bankWeb.js";
import {
  handleMangaWebRequest,
  resetMangaWebForTests,
} from "../lib/mangaWeb.js";
import { toggleFavorite, saveProgress } from "../core/mangalib.js";

const CHAT = "120363000000000099@g.us";
const JID = "966500000099@s.whatsapp.net";

function seedDb() {
  global.db = {
    users: {},
    manga: {},
    bank: { accounts: {}, stats: { transfers: 0, transferred: 0 }, loans: {} },
    touch: () => {},
    flushSync: () => {},
  };
}

function fakeReq(method, url, body) {
  const req = new http.IncomingMessage(null);
  req.method = method;
  req.url = url;
  process.nextTick(() => {
    if (body) req.emit("data", Buffer.from(body));
    req.emit("end");
  });
  return req;
}

function fakeRes() {
  return {
    statusCode: null,
    headers: null,
    body: "",
    writeHead(code, headers) { this.statusCode = code; this.headers = headers; },
    end(chunk) { if (chunk) this.body += String(chunk); this.ended = true; },
  };
}

async function callBank(payload) {
  const res = fakeRes();
  const url = new URL("http://localhost/api/bank/action");
  await handleBankWebRequest(fakeReq("POST", "/api/bank/action", JSON.stringify(payload)), res, url);
  return { res, json: JSON.parse(res.body || "{}") };
}

async function callManga(path, body) {
  const res = fakeRes();
  const url = new URL("http://localhost" + path);
  const parts = url.pathname.split("/").filter(Boolean);
  await handleMangaWebRequest(fakeReq("POST", path, body ? JSON.stringify(body) : undefined), res, url, parts);
  return { res, json: JSON.parse(res.body || "{}") };
}

function assertNoSensitive(text) {
  assert.ok(!/\d{7,}/.test(String(text)), "الرد يحتوي أرقاماً طويلة (تسريب محتمل لمعرّف)");
  assert.ok(!String(text).includes("@s.whatsapp.net"), "الرد يحتوي معرّف واتساب خام");
}

test("WA1) مسار الذكاء الاصطناعي: محرك مُحقَن يُجيب، والرد يُنقّى من الأرقام الطويلة", async () => {
  delete process.env.MUSASHI_WEB_AI_DISABLED;
  const engine = async () => ({ text: "رصيدك آمن. تواصل معنا على 966500000099 أو 966500000099@s.whatsapp.net", model: "x", provider: "t" });
  const out = await askWebAssistant({ domain: "bank", question: "كيف أؤمّن رصيدي؟" }, { engine });
  process.env.MUSASHI_WEB_AI_DISABLED = "1";
  assert.equal(out.ok, true);
  assert.equal(out.source, "ai");
  assertNoSensitive(out.reply);
});

test("WA2) فشل المحرك → قاعدة المعرفة العربية (kb) وسؤال فارغ مرفوض", async () => {
  const out = await askWebAssistant({ domain: "bank", question: "كيف يُحسب القرض؟" }, { engine: async () => { throw new Error("down"); } });
  assert.equal(out.ok, true);
  assert.equal(out.source, "kb");
  assert.ok(out.reply.includes("قرض"));
  const empty = await askWebAssistant({ domain: "bank", question: "  <>  " }, { engine: async () => ({ text: "لا يهم" }) });
  assert.equal(empty.ok, false);
  const kb2 = await askWebAssistant({ domain: "manga", question: "كيف أضيف مستودع تاتشيومي؟" }, { engine: async () => { throw new Error("down"); } });
  assert.equal(kb2.source, "kb");
  assert.ok(kb2.reply.includes("مستودع"));
});

test("WA3) تنظيف السجل: آخر 6 رسائل فقط، بلا محارف تحكم، والأدوار مقيدة", () => {
  const raw = Array.from({ length: 10 }, (_, i) => ({ role: i % 2 ? "assistant" : "user", content: `رسالة ${i} <b>x</b>\u0000` }));
  const clean = sanitizeHistory(raw);
  assert.equal(clean.length, 6);
  for (const m of clean) {
    assert.ok(["user", "assistant"].includes(m.role));
    assert.ok(!/[<>]/.test(m.content));
    assert.ok(!/\u0000/.test(m.content));
  }
  const safe = sanitizeHistory([{ role: "system", content: "خبيث" }, { role: "user", content: "سؤال" }]);
  assert.equal(safe.length, 1);
  assert.equal(safe[0].role, "user");
});

test("WA4) مسار البنك ai_ask: رد kb مع MUSASHI_WEB_AI_DISABLED وخصوصية محفوظة", async () => {
  seedDb();
  clearBankWebState();
  ensureBankAccount(JID);
  const token = signWebToken({ u: JID, c: CHAT });
  const out = await callBank({ token, action: "ai_ask", question: "كيف تُحسب فائدة الوديعة اليومية؟" });
  assert.equal(out.res.statusCode, 200);
  assert.equal(out.json.ok, true);
  assert.equal(out.json.source, "kb");
  assertNoSensitive(out.json.reply);
  const bad = await callBank({ token, action: "ai_ask", question: "" });
  assert.equal(bad.json.ok, false);
});

test("WA5) مسار البنك ai_ask: معدّل خاص 5 دقائق (8 أسئلة) ثم 429", async () => {
  seedDb();
  clearBankWebState();
  const token = signWebToken({ u: JID, c: CHAT });
  let last = null;
  for (let i = 0; i <= AI_ACTIONS_PER_WINDOW; i++) {
    last = await callBank({ token, action: "ai_ask", question: `سؤال رقم ${i} عن الشهادات؟` });
  }
  assert.equal(last.res.statusCode, 429);
  clearBankWebState();
});

test("WA6) مسار المانجا assistant: توكن مطلوب، رد kb بلا أي معرّفات رغم وجود مفضلة", async () => {
  seedDb();
  await resetMangaWebForTests();
  const noTok = await callManga("/api/manga/assistant", { question: "اقترح لي عمل" });
  assert.equal(noTok.res.statusCode, 401);
  const token = signWebToken({ u: JID, c: CHAT });
  toggleFavorite(JID, "solo-leveling", { title: "Solo Leveling" });
  saveProgress(JID, "solo-leveling", { chapter: "12", page: 3, totalPages: 20, title: "Solo Leveling" });
  const out = await callManga("/api/manga/assistant", { token, question: "اقترح لي مانهوا مثل ما أقرأ؟", history: [{ role: "user", content: "أحب الأكشن" }] });
  assert.equal(out.res.statusCode, 200);
  assert.equal(out.json.ok, true);
  assert.equal(out.json.source, "kb");
  assertNoSensitive(out.json.reply);
  const badJson = await callManga("/api/manga/assistant", undefined);
  await callManga("/api/manga/assistant", {});
  assert.ok(true);
});

test("WA7) معدّل مساعد المانجا: 429 بعد 8 أسئلة ثم يُمسح لإعادة الاختبار", async () => {
  seedDb();
  await resetMangaWebForTests();
  const token = signWebToken({ u: JID, c: CHAT });
  let last = null;
  for (let i = 0; i < 8; i++) {
    last = await callManga("/api/manga/assistant", { token, question: `توصية رقم ${i}؟` });
    assert.equal(last.res.statusCode, 200);
  }
  last = await callManga("/api/manga/assistant", { token, question: "واحدة أخيرة؟" });
  assert.equal(last.res.statusCode, 429);
  await resetMangaWebForTests();
  const again = await callManga("/api/manga/assistant", { token, question: "بعد التصفير؟" });
  assert.equal(again.res.statusCode, 200);
});

test("WA8) ودجتا الويب: أزرار ونقاط الاتصال موجودة في bank.html و manga.html", () => {
  const bank = fs.readFileSync(new URL("../lib/webgames/bank.html", import.meta.url), "utf8");
  const manga = fs.readFileSync(new URL("../lib/webgames/manga.html", import.meta.url), "utf8");
  for (const [html, endpoint] of [[bank, "/api/bank/action"], [manga, "/api/manga/assistant"]]) {
    assert.ok(html.includes('id="aiFab"'), "زر عائم مفقود");
    assert.ok(html.includes('id="aiForm"'), "نموذج المحادثة مفقود");
    assert.ok(html.includes(endpoint), "نقطة الاتصال مفقودة");
    assert.ok(html.includes("ai_ask") || endpoint === "/api/manga/assistant", "الإجراء مفقود");
    assert.ok(html.includes('dir="rtl"') || html.includes("ai-panel"), "النمط العربي مفقود");
    assert.ok(html.includes('history: hist'), "سجل المحادثة مفقود");
  }
  assert.ok(bank.includes('action: "ai_ask"'), "إجراء ai_ask مفقود في صفحة البنك");
});
