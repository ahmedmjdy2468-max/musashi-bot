/**
 * 🏦 حراسة استعادة اكتشاف ميزات البنك القديمة:
 * كل أمر قديم مسجل في ملفه، ومذكور في المساعدة وبطاقة .بنك وصفحة bank-top،
 * ولا «كوكيز» في نصوص modules/bank (العملة: المون 🪙).
 */
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { fileURLToPath } from "node:url";
import path from "node:path";

import { BANK_FEATURE_COMMANDS, bankPortalFeatureLines } from "../lib/bank/features.js";
import { bankHelpText } from "../lib/bank/messages.js";

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const read = (rel) => readFileSync(path.join(root, rel), "utf8");

/** أمر قديم ← ملفه المسجل فيه */
const LEGACY = {
  "شهادة": "advanced.js", "شهاداتي": "advanced.js", "تأمين": "advanced.js",
  "حوالة": "advanced.js", "حوالاتي": "advanced.js", "كشف_حساب": "advanced.js",
  "يومي": "gift.js", "اسبوعي": "gift.js", "شهري": "gift.js",
  "هدايا": "gifts.js", "اهداء": "gifts.js", "صندوق_الهدايا": "gifts.js",
  "هدف_ادخار": "goals.js", "اهدافي": "goals.js",
  "وظائف": "jobs.js", "وظيفة": "jobs.js", "راتب": "jobs.js",
  "ديوني": "loans.js", "قرضي": "loans.js",
  "بروفايل": "profile.js", "بطاقتي": "profile.js",
  "ثروات": "richlist.js",
  "وديعتي": "savings.js", "سحب_الوديعة": "savings.js",
  "المتجر": "shop.js", "شراء": "shop.js", "حقيبتي": "shop.js",
  "استخدام": "shop.js", "رصيدي": "shop.js",
  "سلسلة": "streak.js",
  "سرقة": "theft.js",
  "تسجيل": "v.js", "حذف_تسجيلي": "v.js",
};

test("كل أمر قديم مسجل في handler.command بملفه", () => {
  for (const [cmd, file] of Object.entries(LEGACY)) {
    const src = read(`modules/bank/${file}`);
    const m = src.match(/handler\.command\s*=\s*\[([^\]]*)\]/);
    assert.ok(m, `${file}: لا handler.command`);
    assert.ok(m[1].includes(`"${cmd}"`), `${file}: الأمر .${cmd} غير مسجل`);
  }
});

test("الكتالوج يغطي كل الأوامر القديمة", () => {
  for (const cmd of Object.keys(LEGACY))
    assert.ok(BANK_FEATURE_COMMANDS.includes(cmd), `الكتالوج ينقصه .${cmd}`);
});

test("كل أمر مذكور في مساعدة البنك وبطاقة portal وصفحة bank-top", () => {
  const help = bankHelpText();
  const portalLines = bankPortalFeatureLines().join("\n");
  const portalSrc = read("modules/bank/portal.js");
  const html = read("lib/webgames/bank-top.html");
  assert.ok(portalSrc.includes("bankPortalFeatureLines"), "portal لا يستخدم قسم الميزات");
  for (const cmd of BANK_FEATURE_COMMANDS) {
    assert.ok(help.includes(`.${cmd}`), `المساعدة لا تذكر .${cmd}`);
    assert.ok(html.includes(`.${cmd}`), `bank-top لا تذكر .${cmd}`);
    // بطاقة portal مضغوطة (حد 1024 حرفاً): أمر واحد على الأقل من كل ميزة،
    // والبقية تصلها عبر .مساعدة_البنك المذكورة في البطاقة نفسها
    assert.ok(portalLines.includes("مساعدة_البنك"));
  }
  for (const cmd of ["وظائف", "يومي", "المتجر", "هدايا", "شهادة", "تأمين", "حوالة", "ديوني", "ثروات", "بروفايل", "تسجيل"])
    assert.ok(portalLines.includes(`.${cmd}`), `بطاقة portal لا تذكر .${cmd}`);
});

test("أزرار portal السريعة للوظائف/يومي/المتجر ضمن حد 10 أزرار", () => {
  const src = read("modules/bank/portal.js");
  for (const cmd of [".وظائف", ".يومي", ".المتجر"])
    assert.ok(src.includes(`quickReplyButton(`) && src.includes(`"${cmd}"`), `لا زر سريع لـ ${cmd}`);
  const quick = (src.match(/quickReplyButton\(/g) || []).length;
  const cta = (src.match(/ctaUrlButton\(/g) || []).length;
  const webview = (src.match(/openWebviewButton\(/g) || []).length;
  assert.ok(quick + cta + webview <= 10, `أزرار portal ${quick + cta + webview} تتجاوز حد واتساب 10`);
});

test("صفحة bank-top فيها شبكة الميزات وكل الأقسام داخلها بلا بنك كلاسيكي", () => {
  const html = read("lib/webgames/bank-top.html");
  assert.ok(html.includes("ميزات البنك") && html.includes("feat-grid"));
  assert.ok(!html.includes("bank-classic"), "لا رابط لبنك ثانٍ");
  for (const s of ["الوظائف والراتب", "المتجر والحقيبة", "صندوق الهدايا", "شهادات الإيداع"])
    assert.ok(html.includes(s), `قسم داخل الصفحة: ${s}`);
});

test("لا «كوكيز» ولا 🍪 في نصوص modules/bank — العملة المون", () => {
  for (const file of readdirSync(path.join(root, "modules/bank"))) {
    if (!file.endsWith(".js")) continue;
    const src = read(`modules/bank/${file}`);
    assert.ok(!src.includes("كوكيز") && !src.includes("🍪"), `${file}: ما زال فيه كوكيز/🍪`);
  }
});

test("level.js خطّاف ترقية بلا أمر (موثّق، ليس يتيماً منسياً)", () => {
  const src = read("modules/bank/level.js");
  assert.ok(src.includes("export default async function before"));
  assert.ok(!src.includes("handler.command"));
});
