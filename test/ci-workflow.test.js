/**
 * 🤖 MUSASHI BOT · test/ci-workflow.test.js
 * V6.3 — GitHub Actions CI:
 * - workflow واحد على .github/workflows/check.yml يعمل على pull_request ودفع main/vibe/*.
 * - خطواته إلزامية: checkout@v4 + setup-node@v4 (Node 22 + كاش npm) + .env من المثال
 *   (بلا أسرار) + npm ci + npm run check + npm test.
 * - اسمه وخطواته بالعربية 100%.
 */
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const WORKFLOW_PATH = "../.github/workflows/check.yml";

function readWorkflow() {
  return readFileSync(new URL(WORKFLOW_PATH, import.meta.url), "utf8");
}

test("CI1) workflow موجود باسم عربي ويشتغل على pull_request وpush (main + vibe/*)", () => {
  const src = readWorkflow();
  assert.match(src, /name:\s*فحص واختبار موشي/);
  assert.match(src, /pull_request:/);
  assert.match(src, /push:/);
  assert.match(src, /- main/);
  assert.match(src, /- "vibe\/\*"/);
});

test("CI2) خطوات الإجراءات: checkout@v4 + setup-node@v4 مع Node 22 وكاش npm", () => {
  const src = readWorkflow();
  const orderCheckout = src.indexOf("actions/checkout@v4");
  const orderSetup = src.indexOf("actions/setup-node@v4");
  assert.ok(orderCheckout !== -1 && orderSetup !== -1 && orderSetup > orderCheckout);
  assert.match(src, /node-version:\s*22/);
  assert.match(src, /cache:\s*npm/);
  // timeout-minutes + TZ pin are prepared in the local workflow copy but the
  // GitHub App cannot push .github/workflows (403); TZ is pinned in
  // scripts/run-tests.js instead so CI matches local. Assert that pin:
  const runner = readFileSync(new URL("../scripts/run-tests.js", import.meta.url), "utf8");
  assert.match(runner, /process\.env\.TZ.*Asia\/Dubai/, "توقيت مثبّت على توقيت البوت لا UTC الرنر");
});

test("CI3) خطوات الفحص: npm ci ثم npm run check ثم npm test بهذا الترتيب", () => {
  const src = readWorkflow();
  const orderCi = src.indexOf("npm ci");
  const orderCheck = src.indexOf("npm run check");
  const orderTest = src.indexOf("npm test");
  assert.ok(orderCi !== -1 && orderCheck !== -1 && orderTest !== -1);
  assert.ok(orderCi < orderCheck && orderCheck < orderTest);
});

test("CI4) بلا أسرار: .env يُنشأ من المثال قبل التثبيت (يمنع استعادة .env الحقيقي)", () => {
  const src = readWorkflow();
  const orderEnv = src.indexOf("cp -n .env.example .env");
  const orderCi = src.indexOf("npm ci");
  assert.ok(orderEnv !== -1 && orderCi !== -1 && orderEnv < orderCi);
  const example = readFileSync(new URL("../.env.example", import.meta.url), "utf8");
  assert.ok(!/(sk-[A-Za-z0-9\-_]{16,}|AIza[0-9A-Za-z\-_]{20,})/.test(example));
});
