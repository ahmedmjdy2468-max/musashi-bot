/**
 * 🏦 بنك موحّد واحد: الجديد والكلاسيكي والأوامر على حساب ورصيد وBank ID واحد،
 * كل الميزات داخل /bank، بلا كوكيز ولا رقم جزئي ولا شريط أبيض.
 */
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

process.env.WEB_SECRET ||= "musashi-test-secret-0123456789";

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), "utf8");

import { signWebToken, handleBankWebRequest, ensureBankAccount } from "../lib/bankWeb.js";
import { handleBankTopWebRequest, buildUnifiedBankView, BANK_TOP_ACTIONS } from "../lib/bank/bankTopWeb.js";
import { accountView, walletOf } from "../lib/bank/bankCore.js";
import { BANK_FEATURE_GROUPS } from "../lib/bank/features.js";

const ME = "968900000001@s.whatsapp.net";
const OTHER = "968900000002@s.whatsapp.net";
const CHAT = "120363000000000002@g.us";

function setup() {
  global.db = {
    users: {
      // رصيد منقسم تاريخياً: mon جديد + cookies كلاسيكي — يجب أن يُدمج بلا فقد
      [ME]: { name: "أحمد", mon: 3000, cookies: 2000, xp: 4200, level: 9, inventory: {} },
      [OTHER]: { name: "968900000002", mon: 9000, xp: 500, level: 3, inventory: {} },
    },
    groups: {}, settings: {},
    bank: { accounts: {}, loans: {}, stats: { transfers: 0, transferred: 0 } },
    touch: () => {},
  };
  const acc = ensureBankAccount(ME);
  acc.balance = 4000; acc.savings = 1000;
  acc.createdAt = Date.now() - 30 * 86_400_000;
  ensureBankAccount(OTHER);
  return acc;
}

function fakeRes() {
  return {
    status: 0, headers: {}, body: "",
    writeHead(status, headers) { this.status = status; this.headers = headers || {}; },
    end(body) { this.body = body ? String(body) : ""; },
  };
}
function fakeReq(method, bodyObj) {
  const chunks = bodyObj ? [Buffer.from(JSON.stringify(bodyObj))] : [];
  return {
    method, headers: {},
    on(ev, fn) {
      if (ev === "data") chunks.forEach(fn);
      if (ev === "end") fn();
    },
    destroy() {},
  };
}
async function callTop(method, pathname, bodyObj) {
  const token = signWebToken({ u: ME, c: CHAT });
  const url = new URL(`http://localhost${pathname}${pathname.includes("?") ? "&" : "?"}t=${encodeURIComponent(token)}`);
  const parts = url.pathname.split("/").filter(Boolean);
  const res = fakeRes();
  const handled = await handleBankTopWebRequest(fakeReq(method, bodyObj), res, url, parts);
  assert.equal(handled, true, pathname);
  return { res, json: res.body ? JSON.parse(res.body) : null, token };
}
async function callClassicState() {
  const token = signWebToken({ u: ME, c: CHAT });
  const url = new URL(`http://localhost/api/bank/state?token=${encodeURIComponent(token)}`);
  const res = fakeRes();
  await handleBankWebRequest(fakeReq("GET"), res, url);
  return JSON.parse(res.body);
}

test.afterEach(() => { global.db = undefined; });

test("U1) الجديد والكلاسيكي: نفس Bank ID ونفس الرصيد المدمج بلا فقد", async () => {
  const acc = setup();
  const { json: view } = await callTop("GET", "/api/bank/view");
  assert.equal(view.ok, true);
  assert.equal(view.wallet, 5000, "mon 3000 + cookies 2000 يُدمجان");
  assert.equal(view.balance, 4000);
  assert.equal(view.bankId, acc.bankId);
  assert.equal(view.name, "أحمد");
  assert.equal(view.level, 9);
  assert.equal(global.db.users[ME].mon, 5000);
  assert.equal("cookies" in global.db.users[ME], false, "مصدر واحد: mon فقط بعد اللمسة");

  const classic = await callClassicState();
  assert.equal(classic.client.bankId, view.bankId, "نفس Bank ID");
  assert.equal(classic.client.wallet, view.wallet, "نفس المحفظة");
  assert.equal(classic.client.bank, view.balance, "نفس رصيد البنك");
  assert.equal(classic.client.total, view.netWorth, "نفس الثروة الصافية");
  assert.equal(classic.client.level, 9);
  assert.equal(accountView(global.db, ME).bankId, view.bankId);
});

test("U2) /bank-classic يحوّل إلى /bank مع حفظ التوكن", async () => {
  setup();
  const token = signWebToken({ u: ME, c: CHAT });
  const url = new URL(`http://localhost/bank-classic?t=${encodeURIComponent(token)}&x=1`);
  const res = fakeRes();
  await handleBankTopWebRequest(fakeReq("GET"), res, url, ["bank-classic"]);
  assert.equal(res.status, 302);
  assert.ok(res.headers.Location.startsWith("/bank?"));
  assert.ok(res.headers.Location.includes(encodeURIComponent(token)), "التوكن محفوظ");
  assert.ok(res.headers.Location.includes("x=1"));
});

test("U3) عملية عبر API الجديد تنعكس في الكلاسيكي، وidempotency لا يخصم مرتين", async () => {
  setup();
  const body = { action: "deposit", amount: 1000, idemKey: "dep-1" };
  const first = await callTop("POST", "/api/bank/op", body);
  assert.equal(first.json.ok, true, first.res.body);
  assert.equal(first.json.view.wallet, 4000);
  assert.equal(first.json.view.balance, 5000);

  const again = await callTop("POST", "/api/bank/op", body);
  assert.equal(again.json.ok, true);
  assert.equal(again.json.duplicate, true);
  assert.equal(walletOf(global.db.users[ME]), 4000, "لا خصم ثانٍ");
  assert.equal(global.db.bank.accounts[ME].balance, 5000);

  const classic = await callClassicState();
  assert.equal(classic.client.wallet, 4000);
  assert.equal(classic.client.bank, 5000);
});

test("U4) ميزات قديمة تعمل من API الموحّد: وظيفة/راتب/مكافأة/متجر/هدف/شهادة/تأمين/حوالة/هدية", async () => {
  setup();
  const op = async (action, extra = {}) => {
    const { json } = await callTop("POST", "/api/bank/op", { action, ...extra, idemKey: `${action}-${Math.random()}` });
    assert.equal(json.ok, true, `${action}: ${JSON.stringify(json)}`);
    assert.doesNotMatch(json.message || "", /كوكيز/);
    return json;
  };
  await op("job_apply", { jobId: "guard" });
  const salary = await op("salary");
  assert.ok(salary.view.wallet > 5000, "الراتب في المحفظة نفسها");
  await op("gift_claim", { type: "daily" });
  const otherId = global.db.bank.accounts[OTHER].bankId;
  await op("gift_send", { to: otherId, giftId: "tea", note: "سلام" });
  await op("goal_create", { name: "سيف", target: 5000 });
  const goalId = buildUnifiedBankView(global.db, ME).goals[0].id;
  await op("goal_deposit", { goalId, amount: 500 });
  await op("cert_buy", { amount: 1000, term: 7 });
  await op("insurance_buy");
  await op("remittance_schedule", { to: otherId, amount: 200, hours: 24, repeat: "weekly" });
  const view = buildUnifiedBankView(global.db, ME);
  assert.equal(view.job.id, "guard");
  assert.equal(view.goals[0].saved, 500);
  assert.equal(view.certificates.length, 1);
  assert.equal(view.insurance.active, true);
  assert.equal(view.remittances[0].toBankId, otherId);
  assert.equal("to" in view.remittances[0], false, "لا jid مستلم");
  assert.ok(view.shop.length > 0 && view.jobs.length > 0 && view.giftCatalog.length > 0);
  assert.ok(view.statement && view.profile.bankId === view.bankId);
});

test("U5) قرض قديم user.loan يُهاجَر ويظهر في العرض الموحّد و.ديوني", async () => {
  setup();
  global.db.users[ME].loan = { principal: 800, debt: 880, at: Date.now() - 86400000 };
  const view = buildUnifiedBankView(global.db, ME);
  assert.equal(view.loan.remaining, 880);
  assert.equal(global.db.users[ME].loan, undefined);
  const { getLoanStatus } = await import("../modules/bank/loans.js");
  assert.equal(getLoanStatus(ME).debt, 880);
});

test("U6) لا كوكيز ولا رقم جزئي في صفحة البنك ولا ردود API، والصورة الذهبية ثابتة", async () => {
  setup();
  const html = read("lib/webgames/bank-top.html");
  assert.doesNotMatch(html, /كوكيز/);
  assert.doesNotMatch(html, /••••/);
  assert.doesNotMatch(html, /bank-classic/);
  assert.match(html, /\/assets\/musashi\/sunset-samurai\.webp/);
  assert.match(html, /hero-art/);
  const { json: view } = await callTop("GET", "/api/bank/view");
  const raw = JSON.stringify(view);
  assert.doesNotMatch(raw, /كوكيز|••••|968900000001|968900000002|s\.whatsapp\.net/);
  const classic = await callClassicState();
  assert.doesNotMatch(JSON.stringify(classic), /كوكيز|••••|968900000001|s\.whatsapp\.net/);
  const { json: top } = await callTop("GET", "/api/top?kind=rich");
  assert.doesNotMatch(JSON.stringify(top), /••••|968900000002|s\.whatsapp\.net/);
  assert.ok(top.rows.every((r) => !/^\d+$/.test(r.name)), "اسم رقمي يصبح محارب");
});

test("U7) الشريط الأبيض: لا حقن صورة علامة على صفحات البنك", () => {
  const ui = read("lib/webgames/musashi-ui.js");
  assert.match(ui, /isBankPage/);
  assert.match(ui, /var card = isBankPage \? null/);
  assert.match(ui, /if \(!isBankPage\) aurora\.appendChild/);
});

test("U8) كل ميزات الجرد حاضرة في الصفحة وعملياتها مسجلة في API", () => {
  const html = read("lib/webgames/bank-top.html");
  for (const group of BANK_FEATURE_GROUPS) {
    for (const item of group.items) {
      assert.ok(html.includes(item.name), `ميزة غائبة من الصفحة: ${item.name}`);
      for (const cmd of item.cmds) assert.ok(html.includes(`.${cmd}`), `أمر غائب: .${cmd}`);
    }
  }
  for (const action of ["deposit", "withdraw", "savings_in", "vault_lock", "loan", "repay",
    "transfer", "job_apply", "salary", "gift_claim", "shop_buy", "shop_use", "gift_send",
    "goal_create", "cert_buy", "insurance_buy", "remittance_schedule", "robbery",
    "register", "unregister"]) {
    assert.ok(BANK_TOP_ACTIONS.includes(action), `عملية غائبة: ${action}`);
    assert.ok(html.includes(action), `الصفحة لا تستدعي: ${action}`);
  }
  for (const section of ["المكافآت وسلسلة الدخول", "الوظائف والراتب", "المتجر والحقيبة",
    "صندوق الهدايا", "أهداف الادخار", "شهادات الإيداع", "التأمين ضد السرقة",
    "الحوالات المجدولة", "السرقة", "كشف الحساب", "بروفايل المحارب والتسجيل"]) {
    assert.ok(html.includes(section), `قسم غائب: ${section}`);
  }
});
