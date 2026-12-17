import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const EXCLUDE = new Set([
  "core/arabicAliases.js", // أسماء أوامر قديمة مقصودة
  "lib/economy/currency.js", // تعريف الهجرة والاسم القديم
  "web/server/assistantKb.js", // كلمة بحث وشرح تاريخي مقصود
  "web/server/config.js", // تعليق عن HTTP cookies
]);

function walk(dir) {
  return readdirSync(path.join(root, dir), { withFileTypes: true }).flatMap((e) => {
    const rel = `${dir}/${e.name}`;
    if (e.isDirectory()) return walk(rel);
    return /\.(js|html|ts|tsx)$/.test(e.name) ? [rel] : [];
  });
}

test("لا كوكيز في نصوص الويب والرسائل الظاهرة", () => {
  const bad = ["modules", "lib", "core", "web"].flatMap(walk)
    .filter((rel) => !EXCLUDE.has(rel))
    .filter((rel) => /كوكيز|🍪/.test(readFileSync(path.join(root, rel), "utf8")));
  assert.deepEqual(bad, []);
});

test("الأسماء المستعارة ومفاتيح البيانات باقية", () => {
  const aliases = readFileSync(path.join(root, "core/arabicAliases.js"), "utf8");
  assert.match(aliases, /"تحويل_كوكيز": "تحويل_مون"/);
  assert.match(aliases, /"كوكيز": "رصيدي"/);
  const gacha = readFileSync(path.join(root, "lib/webgames/gacha.html"), "utf8");
  assert.match(gacha, /استرداد مون 10%/);
  assert.doesNotMatch(gacha, /كوكيز|🍪/);
});
