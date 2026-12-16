/**
 * 🔱 MUSASHI BOT · test/sitecmd.test.js
 * اختبارات أمر الموقع الرسمي (.الموقع) وزر cta_url الخاص به.
 */
import test from "node:test";
import assert from "node:assert/strict";
import handler, { buildSiteButtons, buildSiteCaption } from "../modules/system/site.js";
import { OFFICIAL_SITE, IDENTITY } from "../core/theme.js";

test("أمر الموقع مسجل بأسماء عربية صحيحة", () => {
  assert.ok(Array.isArray(handler.command));
  assert.ok(handler.command.includes("الموقع"));
  assert.ok(handler.command.every((c) => !/[a-z]/i.test(c)));
});

test("الرابط الافتراضي هو الدومين المسجل", () => {
  if (!process.env.SITE_PUBLIC_URL) {
    assert.equal(OFFICIAL_SITE.url, "https://musashi.cc.cd");
  } else {
    assert.match(OFFICIAL_SITE.url, /^https:\/\//);
  }
});

test("زر الموقع cta_url يفتح رابط HTTPS", () => {
  const buttons = buildSiteButtons();
  assert.equal(buttons[0].name, "cta_url");
  assert.equal(buttons[0].params.url, OFFICIAL_SITE.url);
  assert.match(buttons[0].params.url, /^https:\/\//);
  assert.ok(buttons[0].params.display_text.length > 0);
});

test("زر القناة الرسمية موجود بجانب زر الموقع", () => {
  const buttons = buildSiteButtons();
  assert.equal(buttons[1].name, "cta_url");
  assert.match(buttons[1].params.url, /^https:\/\//);
});

test("البطاقة بلا رابط خام (الفتح من زر CTA) وتذكر التوقيع", () => {
  const caption = buildSiteCaption();
  assert.ok(!caption.includes(OFFICIAL_SITE.url));
  assert.match(caption, /الزر الأخضر/);
  assert.ok(caption.includes(IDENTITY.signature));
});

test("الهوية تعرض siteUrl مطابقًا للموقع الرسمي", () => {
  assert.equal(IDENTITY.siteUrl, OFFICIAL_SITE.url);
});
