/**
 * 🔴 MUSASHI BOT · test/bank-redesign.test.js
 * اختبارات إعادة تصميم بنك موساشي (BR1–BR4):
 * - BR1: إجراء التحويل الفوري عبر واجهة الويب (ضريبة صحيحة + حد يومي + رفض رقم غير صالح).
 * - BR2: استلام الهدايا (يومي/أسبوعي/شهري) ثم رفض التكرار داخل مدة الانتظار.
 * - BR3: قيود صفحة bank.html (9 أقسام + أزرار العودة + عناصر MusashiUI/المساعد الإلزامية).
 * - BR4: حالة البنك تعرض جاهزية الهدايا وحدود التحويل الحقيقية.
 */
import test from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

process.env.WEB_SECRET ||= "musashi-test-secret-0123456789";

import {
  signWebToken,
  handleBankWebRequest,
  ensureBankAccount,
  clearBankWebState,
} from "../lib/bankWeb.js";
import { TRANSFER_MIN_AMOUNT, TRANSFER_DAILY_LIMIT, TRANSFER_TAX_RATE } from "../core/shop.js";
import { resetWebScoresRuntime } from "../lib/gamesWeb.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));

const CHAT = "120363000000000002@g.us";
const PLAYER = "966500000003@s.whatsapp.net";
const RECEIVER = "966500000006@s.whatsapp.net";
const RECEIVER_NUM = "966500000006";

function setupDb() {
  global.db = {
    users: {},
    groups: {},
    settings: {},
    bank: { accounts: {}, stats: { transfers: 0, transferred: 0 }, loans: {} },
    touch: () => {},
    flushSync: () => {},
  };
}

function startTestServer() {
  const server = http.createServer((req, res) => {
    const url = new URL(req.url || "/", "http://localhost");
    handleBankWebRequest(req, res, url).catch(() => {
      res.writeHead(500, { "Content-Type": "application/json" });
      res.end(JSON.stringify({ ok: false, error: "خطأ داخلي" }));
    });
  });
  return new Promise((resolve) => {
    server.listen(0, "127.0.0.1", () => resolve(server));
  });
}

function request(port, pathReq, { method = "GET", body } = {}) {
  return new Promise((resolve, reject) => {
    const req = http.request(
      {
        host: "127.0.0.1",
        port,
        path: pathReq,
        method,
        headers: { Connection: "close", ...(body ? { "Content-Type": "application/json" } : {}) },
      },
      (res) => {
        let data = "";
        res.on("data", (c) => (data += c));
        res.on("end", () => resolve({ status: res.statusCode, body: data }));
      }
    );
    req.on("error", reject);
    if (body) req.write(body);
    req.end();
  });
}

function act(port, action, extra = {}, { token = signWebToken({ u: PLAYER, c: CHAT }) } = {}) {
  return request(port, "/api/bank/action", {
    method: "POST",
    body: JSON.stringify({ token, action, ...extra }),
  });
}

function tokenUrl(extra = "") {
  return `/api/bank/state?token=${encodeURIComponent(signWebToken({ u: PLAYER, c: CHAT }))}${extra}`;
}

test.afterEach(() => {
  clearBankWebState();
  resetWebScoresRuntime();
  global.db = undefined;
});

test("BR1) إجراء transfer عبر واجهة الويب: ضريبة 5% صحيحة + حد يومي + رفض رقم غير صالح", async () => {
  setupDb();
  global.db.users[PLAYER] = { name: "مصدر", cookies: 20_000 };
  global.db.users[RECEIVER] = { name: "مستلم", cookies: 100 };
  const server = await startTestServer();
  try {
    const port = server.address().port;
    ensureBankAccount(PLAYER, {});

    // رقم غير صالح (حروف) يُرفض من الخادم مباشرة
    const bad = await act(port, "transfer", { to: "abc", amount: 200 });
    assert.equal(JSON.parse(bad.body).ok, false);
    assert.match(JSON.parse(bad.body).error, /رقم/);

    // رقم قصير جداً يُرفض
    const short = await act(port, "transfer", { to: "123", amount: 200 });
    assert.equal(JSON.parse(short.body).ok, false);

    // تحويل صحيح: 200 كوكيز → ضريبة 10 وصافي 190 للمستلم
    const good = await act(port, "transfer", { to: RECEIVER_NUM, amount: 200 });
    const goodBody = JSON.parse(good.body);
    assert.equal(goodBody.ok, true, goodBody.error || "");
    assert.match(goodBody.message, /200/);
    assert.match(goodBody.message, /190/);
    assert.equal(global.db.users[RECEIVER].cookies, 100 + 200 - Math.max(1, Math.round(200 * TRANSFER_TAX_RATE)));
    assert.equal(global.db.users[PLAYER].cookies, 20_000 - 200);
    // سجل البنك يوثّق التحويل
    const st = JSON.parse((await request(port, tokenUrl())).body);
    assert.ok(st.log.some((e) => e.type === "transfer" && e.amount === -200));

    // تجاوز الحد اليومي يُرفض (الحد 5000 — بعد 200 يبقى 4800 فقط)
    const big = await act(port, "transfer", { to: RECEIVER_NUM, amount: 4800 });
    assert.equal(JSON.parse(big.body).ok, true, JSON.parse(big.body).error || "");
    const over = await act(port, "transfer", { to: RECEIVER_NUM, amount: 300 });
    const overBody = JSON.parse(over.body);
    assert.equal(overBody.ok, false);
    assert.match(overBody.error, new RegExp(String(TRANSFER_DAILY_LIMIT)));

    // المبلغ دون الحد الأدنى يُرفض بمنطق transferCookies المشترك
    const tiny = await act(port, "transfer", { to: "966500000007", amount: 10 });
    assert.equal(JSON.parse(tiny.body).ok, false);
    assert.match(JSON.parse(tiny.body).error, new RegExp(String(TRANSFER_MIN_AMOUNT)));
  } finally {
    server.closeAllConnections?.();
    server.close();
  }
});

test("BR2) gift_claim يمنح المكافأة ثم يرفض التكرار داخل مدة الانتظار", async () => {
  setupDb();
  global.db.users[PLAYER] = { name: "محارب", cookies: 0 };
  const server = await startTestServer();
  try {
    const port = server.address().port;
    ensureBankAccount(PLAYER, {});

    const first = await act(port, "gift_claim", { type: "daily" });
    const firstBody = JSON.parse(first.body);
    assert.equal(firstBody.ok, true, firstBody.error || "");
    assert.match(firstBody.message, /هدية/);
    assert.match(firstBody.message, /سلسلتك: 1 يوم/);

    // الكوكيز والخبرة أُضيفت فعلياً
    const user = global.db.users[PLAYER];
    assert.ok(Number(user.cookies) >= 150);
    assert.ok(Number(user.xp) >= 100);
    assert.equal(Number(user.dailyStreak), 1);

    // التكرار فوراً يُرفض برسالة الانتظار
    const second = await act(port, "gift_claim", { type: "daily" });
    const secondBody = JSON.parse(second.body);
    assert.equal(secondBody.ok, false);
    assert.match(secondBody.error, /انتظر/);
    assert.match(secondBody.error, /هدية يومي/);

    // نوع غير معروف يُرفض
    const unknown = await act(port, "gift_claim", { type: "yearly" });
    assert.equal(JSON.parse(unknown.body).ok, false);

    // الهدايا الأسبوعية والشهرية مستقلة عن اليومية
    const weekly = await act(port, "gift_claim", { type: "weekly" });
    assert.equal(JSON.parse(weekly.body).ok, true);
    const monthly = await act(port, "gift_claim", { type: "monthly" });
    assert.equal(JSON.parse(monthly.body).ok, true);
  } finally {
    server.closeAllConnections?.();
    server.close();
  }
});

test("BR3) صفحة bank.html: 9 أقسام + أزرار العودة + عناصر MusashiUI/المساعد الإلزامية", () => {
  const html = fs.readFileSync(path.join(__dirname, "..", "lib", "webgames", "bank.html"), "utf8");

  // 9 أقسام البنك الرئيسية كبطاقات data-go (الثامنة مساعدة + التاسعة العودة عبر data-home)
  const sectionTiles = [
    'data-go="transfer"', 'data-go="deposit"', 'data-go="withdraw"', 'data-go="gifts"',
    'data-go="streak"', 'data-go="rich"', 'data-go="rules"', 'data-go="help"',
  ];
  for (const sel of sectionTiles) assert.ok(html.includes(sel), `بطاقة القسم مفقودة: ${sel}`);
  assert.ok(html.includes("أقسام البنك"), "عنوان أقسام البنك مفقود");

  // زر العودة للقائمة الرئيسية في كل نافذة داخلية (18 نافذة)
  const views = (html.match(/class="view" id="v-/g) || []).length;
  const homeBtns = (html.match(/data-home/g) || []).length;
  assert.equal(views, 18);
  assert.ok(homeBtns >= views, "كل نافذة داخلية يجب أن تحوي زر العودة");
  assert.ok(html.includes("🏠 العودة للقائمة الرئيسية"));

  // عناصر WU2/WA8 الإلزامية
  assert.ok(html.includes('lang="ar" dir="rtl"'), "RTL عربي مطلوب");
  assert.equal((html.match(/<script src="\/ui\/musashi-ui.js" defer><\/script>/g) || []).length, 1);
  const uiTagPos = html.indexOf('<script src="/ui/musashi-ui.js" defer>');
  assert.ok(uiTagPos > 0 && uiTagPos < html.indexOf("</body>"), "وسم musashi-ui.js يجب أن يكون قبل </body>");

  // توازن حراس MusashiUI مع استدعاءاته (WU3)
  const calls = (html.match(/MusashiUI\.[A-Za-z.]+\(/g) || []).length;
  const guards = (html.match(/typeof MusashiUI !== "undefined"/g) || []).length;
  assert.ok(calls >= 1, "يجب وجود استدعاء MusashiUI.sfx.coin()");
  assert.equal(calls, guards, "كل استدعاء MusashiUI يجب أن يسبقه حارس typeof");

  // عناصر المساعد الذكي
  assert.ok(html.includes('id="aiFab"'));
  assert.ok(html.includes('id="aiForm"'));
  assert.ok(html.includes('action: "ai_ask"'));
  assert.ok(html.includes("history: hist"));
  assert.ok(html.includes("/api/bank/action"));

  // نوافذ الأقسام التسعة الأساسية موجودة كواجهات داخلية
  for (const v of ["transfer", "deposit", "withdraw", "gifts", "streak", "rich", "rules", "help", "commands"]) {
    assert.ok(html.includes(`id="v-${v}"`), `نافذة v-${v} مفقودة`);
  }
});

test("BR4) حالة البنك تعرض جاهزية الهدايا وحدود التحويل الحقيقية", async () => {
  setupDb();
  global.db.users[PLAYER] = { name: "محارب", cookies: 500 };
  const server = await startTestServer();
  try {
    const port = server.address().port;
    ensureBankAccount(PLAYER, {});
    const res = await request(port, tokenUrl());
    assert.equal(res.status, 200);
    const body = JSON.parse(res.body);
    assert.equal(body.ok, true);

    // جاهزية الهدايا الثلاث
    assert.ok(body.gifts, "gifts مفقودة من الحالة");
    assert.equal(body.gifts.daily.ready, true);
    assert.equal(body.gifts.weekly.ready, true);
    assert.equal(body.gifts.monthly.ready, true);
    assert.equal(typeof body.gifts.streak, "number");
    assert.ok(body.gifts.milestone >= 1);

    // حدود التحويل الحقيقية من core/shop.js
    assert.equal(body.limits.transferMin, TRANSFER_MIN_AMOUNT);
    assert.equal(body.limits.transferDailyLimit, TRANSFER_DAILY_LIMIT);
    assert.equal(body.limits.transferFee, TRANSFER_TAX_RATE);

    // بعد الاستلام: daily غير جاهزة وweekly تظل جاهزة
    await act(port, "gift_claim", { type: "daily" });
    const after = JSON.parse((await request(port, tokenUrl())).body);
    assert.equal(after.gifts.daily.ready, false);
    assert.ok(after.gifts.daily.remainingMs > 0);
    assert.equal(after.gifts.weekly.ready, true);
  } finally {
    server.closeAllConnections?.();
    server.close();
  }
});
