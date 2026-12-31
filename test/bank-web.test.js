/**
 * 🔴 MUSASHI BOT · test/bank-web.test.js
 * اختبارات بنك MUSASHI (صفحة الويب داخل واتساب):
 * - رفض كل طلب بدون توكن أو بتوكن منتهي/معدّل أو لا يخصّ الحساب (HMAC).
 * - إيداع/سحب حقيقيان على UltraDB مع حدود المبالغ.
 * - شراء وبيع بالأسعار اليومية الفعلية (بيع = 60% من سعر اليوم).
 * - القروض: قرض نشط واحد فقط + فائدة 10% + سداد.
 * - حد معدل الطلبات (429) وقسم المالك المرفوض من السيرفر لغير المالك.
 */
import test from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { execFileSync } from "node:child_process";

process.env.WEB_SECRET ||= "musashi-test-secret-0123456789";

import {
  signWebToken,
  verifyWebToken,
  handleBankWebRequest,
  ensureBankAccount,
  dailyPrice,
  sellPrice,
  DEPOSIT_MAX,
  LOAN_MIN,
  LOAN_MAX,
  clearBankWebState,
  bankLink,
  publicWebBase,
} from "../lib/bankWeb.js";
import { resetWebScoresRuntime } from "../lib/gamesWeb.js";
import { SHOP_ITEMS, getItemPrice } from "../core/shop.js";

const CHAT = "120363000000000002@g.us";
const PLAYER = "966500000003@s.whatsapp.net";
const OWNER = "966500000004@s.whatsapp.net";
const OTHER = "966500000005@s.whatsapp.net";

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

function request(port, path, { method = "GET", body } = {}) {
  return new Promise((resolve, reject) => {
    const req = http.request(
      {
        host: "127.0.0.1",
        port,
        path,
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

test.afterEach(() => {
  clearBankWebState();
  resetWebScoresRuntime();
  global.db = undefined;
});

test("B1) كل طلب بلا توكن أو بتوكن منتهي/معدّل/لغيره يُرفض 401", async () => {
  setupDb();
  const server = await startTestServer();
  try {
    const port = server.address().port;
    const noToken = await request(port, "/api/bank/state");
    assert.equal(noToken.status, 401);

    const expired = signWebToken({ u: PLAYER, c: CHAT, ttlMs: -1000 });
    const expiredRes = await request(port, `/api/bank/state?token=${encodeURIComponent(expired)}`);
    assert.equal(expiredRes.status, 401);
    assert.match(expiredRes.body, /انتهت/);

    const good = signWebToken({ u: PLAYER, c: CHAT });
    const tampered = (() => { const i = Math.floor(good.length / 2); return good.slice(0, i) + (good[i] === "A" ? "B" : "A") + good.slice(i + 1); })();
    assert.equal((await request(port, `/api/bank/state?token=${encodeURIComponent(tampered)}`)).status, 401);

    const garbage = await request(port, "/api/bank/state?token=not.a-token");
    assert.equal(garbage.status, 401);

    const wrongUser = verifyWebToken(signWebToken({ u: OTHER, c: CHAT }), { u: PLAYER });
    assert.equal(wrongUser.ok, false);
    const wrongChat = verifyWebToken(signWebToken({ u: PLAYER, c: OTHER }), { c: CHAT });
    assert.equal(wrongChat.ok, false);

    const posted = await request(port, "/api/bank/action", {
      method: "POST",
      body: JSON.stringify({ action: "deposit", amount: 100 }),
    });
    assert.equal(posted.status, 401, "POST بدون توكن يُرفض أيضاً");
  } finally {
    server.closeAllConnections?.();
    server.close();
  }
});

test("B2) الحالة تعرض أرصدة حقيقية من UltraDB وقسم المالك مخفي لغيره", async () => {
  setupDb();
  global.db.users[PLAYER] = { name: "أحمد مجدي", cookies: 2500 };
  const server = await startTestServer();
  try {
    const port = server.address().port;
    const res = await request(port, `/api/bank/state?token=${encodeURIComponent(signWebToken({ u: PLAYER, c: CHAT }))}`);
    assert.equal(res.status, 200);
    const state = JSON.parse(res.body);
    assert.equal(state.ok, true);
    assert.equal(state.client.wallet, 2500);
    assert.equal(state.client.bank, 0);
    assert.equal(state.client.total, 2500);
    assert.match(state.client.accountNumber, /^MUS-/);
    assert.match(state.client.accountNumber, /^MUS-[A-Z0-9]{4}-[A-Z0-9]{4}$/); // صيغة Bank ID منذ PR33
    assert.equal(state.isOwner, false);
    assert.equal(state.ownerStats, null);
    assert.ok(state.commands.length > 0);
    assert.ok(state.shop.some((s) => s.id === "theft_shield"));
    assert.equal(ensureBankAccount(PLAYER).balance, 0);
  } finally {
    server.closeAllConnections?.();
    server.close();
  }
});

test("B3) إيداع وسحب حقيقيان مع حدود المبالغ", async () => {
  setupDb();
  global.db.users[PLAYER] = { name: "أحمد", cookies: 1000 };
  const server = await startTestServer();
  try {
    const port = server.address().port;
    const dep = await act(port, "deposit", { amount: 400 });
    assert.equal(dep.status, 200);
    let out = JSON.parse(dep.body);
    assert.equal(out.wallet, 600);
    assert.equal(out.bank, 400);

    const wd = await act(port, "withdraw", { amount: 250 });
    assert.equal(wd.status, 200);
    out = JSON.parse(wd.body);
    assert.equal(out.wallet, 850);
    assert.equal(out.bank, 150);

    const tooMuch = await act(port, "deposit", { amount: 900 });
    assert.equal(tooMuch.status, 400, "سحب أكثر من المحفظة يُرفض");

    global.db.users[PLAYER].mon = 60000;
    const over = await act(port, "deposit", { amount: 99999 });
    assert.equal(over.status, 400, "فوق حد الإيداع اليومي الموحّد يُرفض بلا خصم");
    assert.equal(global.db.users[PLAYER].mon, 60000);
  } finally {
    server.closeAllConnections?.();
    server.close();
  }
});

test("B4) الشراء بالسعر اليومي الديناميكي والبيع بـ60% من سعر اليوم", async () => {
  setupDb();
  const item = SHOP_ITEMS.find((i) => i.id === "theft_shield");
  global.db.users[PLAYER] = { name: "أحمد", cookies: 5000, inventory: {} };
  const server = await startTestServer();
  try {
    const port = server.address().port;
    const paid = getItemPrice(item);
    const buy = await act(port, "buy", { itemId: "theft_shield" });
    assert.equal(buy.status, 200);
    assert.equal(global.db.users[PLAYER].inventory.theft_shield, 1);
    assert.equal(global.db.users[PLAYER].mon, 5000 - paid);

    const sell = await act(port, "sell", { itemId: "theft_shield" });
    assert.equal(sell.status, 200);
    assert.equal(global.db.users[PLAYER].inventory.theft_shield, 0);
    assert.equal(global.db.users[PLAYER].mon, 5000 - paid + sellPrice(item));

    const sellEmpty = await act(port, "sell", { itemId: "theft_shield" });
    assert.equal(sellEmpty.status, 400, "بيع ما لا تملكه يُرفض");
  } finally {
    server.closeAllConnections?.();
    server.close();
  }
});

test("B5) القروض: قرض نشط واحد + فائدة الأجل الموحّدة + سداد كلي وجزئي", async () => {
  setupDb();
  global.db.users[PLAYER] = { name: "أحمد", cookies: 200 };
  const server = await startTestServer();
  try {
    const port = server.address().port;
    const small = await act(port, "loan_take", { amount: 50 });
    assert.equal(small.status, 400, "أقل من LOAN_MIN يُرفض");
    assert.equal(JSON.parse(small.body).error.includes(String(LOAN_MIN)), true);

    ensureBankAccount(PLAYER).createdAt = Date.now() - 30 * 86400000;
    const take = await act(port, "loan_take", { amount: 1000 });
    assert.equal(take.status, 200);
    assert.equal(global.db.users[PLAYER].mon, 1200);
    const loan = global.db.bank.loans[PLAYER][0];
    assert.equal(loan.total, 1070); // أجل 14 يوماً بفائدة 7% الموحّدة
    assert.equal(loan.paid, 0);

    const second = await act(port, "loan_take", { amount: 1000 });
    assert.equal(second.status, 400, "قرض نشط واحد فقط");
    assert.ok(JSON.parse(second.body).error.includes("قرض"));

    const big = await act(port, "loan_take", { amount: LOAN_MAX * 100 });
    assert.equal(big.status, 400);

    const partial = await act(port, "loan_pay", { amount: 100 });
    assert.equal(partial.status, 200);
    assert.equal(global.db.bank.loans[PLAYER][0].paid, 100);
    assert.equal(global.db.users[PLAYER].mon, 1100);

    const full = await act(port, "loan_pay", {});
    assert.equal(full.status, 200);
    assert.equal(global.db.users[PLAYER].mon, 130);
    assert.equal(global.db.bank.accounts[PLAYER].loanId, null);
  } finally {
    server.closeAllConnections?.();
    server.close();
  }
});

test("B6) حد معدل الطلبات: العملية 21 تُرد بـ429", async () => {
  setupDb();
  global.db.users[PLAYER] = { name: "أحمد", cookies: 0 };
  const server = await startTestServer();
  try {
    const port = server.address().port;
    let last;
    for (let i = 0; i < 21; i++) last = await act(port, "resign", {});
    assert.equal(last.status, 429);
    assert.match(last.body, /معدل|كبير|انتظر/);
  } finally {
    server.closeAllConnections?.();
    server.close();
  }
});

test("B7) قسم المالك: 403 لغير المالك و200 للمالك ببيانات حقيقية", async () => {
  setupDb();
  global.db.users[PLAYER] = { name: "أحمد", cookies: 700 };
  global.db.users[OWNER] = { name: "المالك", cookies: 300 };
  const server = await startTestServer();
  try {
    const port = server.address().port;
    const denied = await act(port, "owner_stats");
    assert.equal(denied.status, 403);

    global.db.settings.ownerJid = OWNER;
    const allowed = await act(port, "owner_stats", {}, { token: signWebToken({ u: OWNER, c: CHAT }) });
    assert.equal(allowed.status, 200);
    const stats = JSON.parse(allowed.body).stats;
    assert.equal(stats.accounts >= 0, true);
    assert.equal(stats.walletTotal, 1000);

    const state = await request(port, `/api/bank/state?token=${encodeURIComponent(signWebToken({ u: OWNER, c: CHAT }))}`);
    const ownerState = JSON.parse(state.body);
    assert.equal(ownerState.isOwner, true);
    assert.ok(ownerState.ownerSection.length > 0);
  } finally {
    server.closeAllConnections?.();
    server.close();
  }
});

test("B8) جوائز الألعاب: مون حقيقي بسقف يومي أمني", async () => {
  setupDb();
  const { recordWebScore, GAME_REWARD_DAILY_CAP, GAME_REWARD_MAX_PER_SCORE } = await import("../lib/gamesWeb.js");
  global.db.users[PLAYER] = { name: "أحمد", cookies: 0 };
  const first = await recordWebScore({ game: "xo", chat: CHAT, player: PLAYER, name: "أحمد", score: 4000 });
  assert.equal(first.isNewBest, true);
  assert.ok(first.reward > 0 && first.reward <= GAME_REWARD_MAX_PER_SCORE);
  assert.equal(global.db.users[PLAYER].mon, first.reward);
  assert.equal(global.db.users[PLAYER].webGames.rewardToday, first.reward);

  global.db.users[PLAYER].webGames.rewardToday = GAME_REWARD_DAILY_CAP;
  const capped = await recordWebScore({ game: "xo", chat: CHAT, player: PLAYER, name: "أحمد", score: 5000 });
  assert.equal(capped.reward, 0, "تجاوز السقف اليومي لا يمنح شيئاً");
  assert.equal(global.db.users[PLAYER].mon, first.reward);
});

test("B9) أسعار اليوم ثابتة للجميع والبيع دائماً 60% منها", () => {
  setupDb();
  const now = Date.now();
  for (const item of SHOP_ITEMS) {
    const p1 = dailyPrice(item, now);
    const p2 = dailyPrice(item, now);
    assert.equal(p1, p2);
    assert.equal(sellPrice(item, now), Math.max(25, Math.round(p1 * 0.6)));
    assert.ok(p1 >= 50);
  }
});

test("B8) رابط البنك HTTPS عام فقط — بلا IP داخلي وبلا زر عند غياب الإعداد", () => {
  setupDb();
  delete process.env.GAMES_URL;
  delete process.env.PUBLIC_WEB_URL;
  assert.equal(publicWebBase(), null, "بدون GAMES_URL لا عنوان عام");
  assert.equal(bankLink(CHAT, PLAYER), null, "بدون GAMES_URL لا رابط بنك");

  for (const bad of ["http://172.18.0.147:3000", "http://bank.example.com", "https://10.0.0.7"]) {
    process.env.GAMES_URL = bad;
    assert.equal(bankLink(CHAT, PLAYER), null, `عنوان مرفوض: ${bad}`);
  }

  process.env.GAMES_URL = "https://bank.example.com";
  const link = bankLink(CHAT, PLAYER, "أحمد");
  assert.ok(link.startsWith("https://bank.example.com/bank?"));
  const parsed = new URL(link);
  assert.ok(parsed.searchParams.get("t"), "الرابط يحمل توكن مقيّداً موقّعاً");
  assert.equal(parsed.searchParams.get("c"), null, "لا محادثة في الرابط");
  assert.equal(parsed.searchParams.get("u"), null, "لا رقم في الرابط");
  assert.equal(parsed.searchParams.get("n"), null, "لا اسم في الرابط");
  delete process.env.GAMES_URL;
});

/* ─── حراسة نحوية: سكربتات صفحات الويب كلها تُترجم بلا أخطاء ───
 * عطل ميداني (6f510c2): اقتباس خاطئ في سطر أزرار فلترة الوظائف بbank.html
 * أسقط ترجمة السكربت الرئيسي كاملاً فظهر البنك غلافاً فقط بلا أي أقسام أو
 * أزرار («البنك فاضي»). هذا الاختبار يفحص ترجمة كل <script> داخلي في كل
 * صفحات lib/webgames/*.html ليلتقط أي خطأ نحوي قبل النشر. */
test("BW-S1: كل سكربتات صفحات webgames تُترجم نحوياً بلا أخطاء", () => {
  const dir = path.join(process.cwd(), "lib", "webgames");
  const pages = fs.readdirSync(dir).filter((f) => f.endsWith(".html"));
  assert.ok(pages.length >= 15, `عدد صفحات webgames متوقع ≥15، وجد ${pages.length}`);
  for (const page of pages) {
    const html = fs.readFileSync(path.join(dir, page), "utf8");
    const scripts = [...html.matchAll(/<script(?![^>]*\bsrc=)([^>]*)>([\s\S]*?)<\/script>/g)];
    scripts.forEach((m, i) => {
      const [, attrs, code] = m;
      // panel.html سكربتها type="module" فعلًا (import من /panel/panel-core.js)
      // — new Function يرفض import خارج module زورًا. نفحصها كوحدة حقيقية
      // بـ node --check على ملف .mjs مؤقت، والكلاسيكية كما كانت.
      const check = /type\s*=\s*"module"/.test(attrs)
        ? () => {
            const tmp = path.join(os.tmpdir(), `musashi-bws1-${process.pid}-${page}-${i}.mjs`);
            try { fs.writeFileSync(tmp, code); execFileSync(process.execPath, ["--check", tmp], { stdio: "pipe" }); }
            finally { fs.rmSync(tmp, { force: true }); }
          }
        : () => new Function(code);
      assert.doesNotThrow(check,
        `صفحة ${page} script[${i}] فيها خطأ نحوي يُسقط السكربت كاملاً (الصفحة تظهر بلا أقسام)`);
    });
  }
});

test("BW-S2: صفحة البنك تحوي أقسامها الأساسية وزر التحويل", () => {
  const html = fs.readFileSync(path.join(process.cwd(), "lib", "webgames", "bank.html"), "utf8");
  for (const needle of ['data-go="transfer"', "تحويل الأموال", "إيداع الأموال", "أقسام البنك", 'id="app"']) {
    assert.ok(html.includes(needle), `عنصر مفقود من bank.html: ${needle}`);
  }
});
