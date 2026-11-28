import test from "node:test";
import assert from "node:assert/strict";
import { normPhone } from "../web/server/util.js";

test("normPhone: مع +", () => {
  assert.equal(normPhone("+966501234567"), "966501234567");
});

test("normPhone: بدون + مباشرة", () => {
  assert.equal(normPhone("966501234567"), "966501234567");
});

test("normPhone: بادئة 00", () => {
  assert.equal(normPhone("00966501234567"), "966501234567");
});

test("normPhone: فواصل ورموز", () => {
  assert.equal(normPhone("(966) 501-234-567"), "966501234567");
  assert.equal(normPhone("966 501 234 567"), "966501234567");
});

test("normPhone: أرقام عربية-هندية", () => {
  assert.equal(normPhone("٩٦٦٥٠١٢٣٤٥٦٧"), "966501234567");
  assert.equal(normPhone("+٩٦٦٥٠١٢٣٤٥٦٧"), "966501234567");
});

test("normPhone: أرقام فارسية", () => {
  assert.equal(normPhone("۹۶۶۵۰۱۲۳۴۵۶۷"), "966501234567");
});

test("normPhone: رقم محلي يبدأ بـ0 يُرفض", () => {
  assert.equal(normPhone("0501234567"), null);
  assert.equal(normPhone("00501234567".replace(/^00/, "0")), null);
});

test("normPhone: مدخلات غير صالحة", () => {
  assert.equal(normPhone("abc"), null);
  assert.equal(normPhone(""), null);
  assert.equal(normPhone("123"), null);
  assert.equal(normPhone(966501234567), null);
  assert.equal(normPhone(null), null);
});
