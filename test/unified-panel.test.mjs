import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import http from "node:http";
import {
  SECTIONS, canAccess, searchSections, buildLink, legacyRedirect, LEGACY_MAP, sectionFromHash,
} from "../lib/panel/panelCore.js";
import { handleUnifiedPanelWebRequest, PANEL_PAGE } from "../lib/unifiedPanelWeb.js";

// تحديث مقصود: قسم anime (موساشي أنمي) فصارت الأقسام 12.
test("الأقسام الاثنا عشر المطلوبة كلها موجودة بمعرّفات فريدة", () => {
  assert.deepEqual(SECTIONS.map((s) => s.id),
    ["install", "groups", "games", "gacha", "weapons", "clans", "bank", "manga", "anime", "assistant", "settings", "health"]);
  assert.equal(new Set(SECTIONS.map((s) => s.id)).size, SECTIONS.length);
});

test("الصلاحيات: زائر/مسجّل/مالك/مطوّر", () => {
  assert.equal(canAccess("guest", "guest"), true);
  assert.equal(canAccess("guest", "registered"), false);
  assert.equal(canAccess("guest", "owner"), false);
  assert.equal(canAccess("registered", "registered"), true);
  assert.equal(canAccess("registered", "owner"), false);
  assert.equal(canAccess("owner", "registered"), true);
  assert.equal(canAccess("owner", "dev"), false);      // المالك ليس مطوّرًا تلقائيًا
  assert.equal(canAccess("dev", "dev"), true);
  assert.equal(canAccess("dev", "owner"), false);      // المطوّر لا يفتح بيانات مالك بعينه
  assert.equal(canAccess("dev", "registered"), true);
});

test("كل رابط فرعي له صلاحية معلنة ومسار داخلي", () => {
  for (const s of SECTIONS) for (const l of s.links) {
    assert.ok(["guest", "registered", "owner", "dev"].includes(l.role), `${s.id}:${l.label}`);
    assert.ok(l.href.startsWith("/"), l.href);
    assert.ok(!/^https?:/.test(l.href), "لا روابط خارجية في اللوحة");
  }
});

test("البحث العربي: تطبيع همزات وتاء مربوطة وكلمات مفتاحية", () => {
  assert.deepEqual(searchSections("شطرنج").map((s) => s.id), ["games"]);
  assert.ok(searchSections("عشيره").some((s) => s.id === "clans"));   // ة→ه
  assert.ok(searchSections("اسلحة").some((s) => s.id === "clans"));   // أ→ا
  assert.ok(searchSections("مانجا").some((s) => s.id === "manga"));
  assert.equal(searchSections("").length, 12); // 12 قسمًا بعد إضافة anime
  assert.equal(searchSections("كلمة-لا-وجود-لها").length, 0);
});

test("توكن اللوحة لا يتجاوز اللوحة ولا يتسرب لأي قسم أو للتنصيب/المانجا", () => {
  const ctx = { token: "TOK", chat: "c1", user: "u1", name: "ن" };
  const clan = SECTIONS.find((s) => s.id === "clans").links[0];
  // عقد v3: كل قسم برابطه المقيّد الخاص من واتساب؛ توكن panel للوحة وحدها
  // وبلا c/u/n في أي رابط.
  assert.equal(buildLink(clan, ctx), "/clanwars");
  assert.equal(buildLink({ href: "/panel", token: true }, ctx), "/panel?t=TOK");
  for (const id of ["install", "groups", "manga", "anime", "assistant", "games", "gacha", "weapons", "clans", "bank"])
    for (const l of SECTIONS.find((s) => s.id === id).links)
      assert.ok(!buildLink(l, ctx).includes("TOK"), `${id}:${l.href}`);
  // /dev و/bankdev برابط dev مقيّد منفصل — لا توكن اللوحة.
  for (const l of SECTIONS.find((s) => s.id === "settings").links)
    assert.ok(!buildLink(l, ctx).includes("TOK"), `settings:${l.href}`);
  // حتى لو وُسم رابط تنصيب خطأً token:true يمنعه allowlist المسارات
  assert.equal(buildLink({ href: "/#dashboard", token: true }, ctx), "/#dashboard");
  assert.equal(buildLink(clan, {}), "/clanwars"); // بلا توكن: رابط نظيف
});

test("المداخل القديمة: بدائل تُحوَّل والصفحات الوظيفية تبقى", () => {
  assert.equal(legacyRedirect("/control", "?t=TOK&evil=1"), "/panel?t=TOK");
  assert.equal(legacyRedirect("/dashboard", ""), "/panel#groups");
  assert.equal(legacyRedirect("/games", "?t=TOK"), "/panel?t=TOK#games");
  assert.equal(legacyRedirect("/panel.html", ""), "/panel");
  for (const keep of ["/hub", "/clanwars", "/bank", "/manga", "/weapons", "/arena", "/dev", "/", "/panel"])
    assert.equal(legacyRedirect(keep, "?t=TOK"), null, keep);
  // كل وجهة في الخريطة تشير لقسم موجود
  for (const m of LEGACY_MAP) {
    const id = m.to.split("#")[1];
    if (id) assert.ok(SECTIONS.some((s) => s.id === id), m.to);
  }
});

test("هاش اللوحة: قسم معروف أو رئيسية", () => {
  assert.equal(sectionFromHash("#games")?.id, "games");
  assert.equal(sectionFromHash("#/clans")?.id, "clans");
  assert.equal(sectionFromHash("#home"), null);
  assert.equal(sectionFromHash(""), null);
  assert.equal(sectionFromHash("#nope"), null);
});

test("الصفحة: بحث وصلاحيات وحالة حية، بلا بيانات وهمية مشحونة", () => {
  const html = fs.readFileSync(PANEL_PAGE, "utf8");
  assert.match(html, /لوحة تحكم/);
  assert.match(html, /id="q"/);
  assert.match(html, /\/api\/me/); assert.match(html, /\/health/); assert.match(html, /\/api\/health/);
  assert.match(html, /panel\/panel-core\.js/);
  assert.match(html, /replaceState/); // مسح التوكن من شريط العنوان
  assert.doesNotMatch(html, /preview-role|as=owner/); // لا مفتاح أدوار وهمي في المشحون
});

async function withServer(fn) {
  const srv = http.createServer(async (req, res) => {
    const url = new URL(req.url, "http://localhost");
    const parts = url.pathname.split("/").filter(Boolean);
    if (!(await handleUnifiedPanelWebRequest(req, res, url, parts))) {
      res.writeHead(404); res.end("fallthrough");
    }
  });
  await new Promise((r) => srv.listen(0, "127.0.0.1", r));
  try { await fn(`http://127.0.0.1:${srv.address().port}`); } finally { srv.close(); }
}

test("الخادم: /panel وpanel-core.js وتحويلات و404 و405 وCSP", async () => {
  await withServer(async (base) => {
    const page = await fetch(`${base}/panel`);
    assert.equal(page.status, 200);
    assert.match(await page.text(), /لوحة تحكم البوت/);
    assert.match(page.headers.get("content-security-policy"), /frame-ancestors 'none'/);
    assert.equal(page.headers.get("x-content-type-options"), "nosniff");

    const core = await fetch(`${base}/panel/panel-core.js`);
    assert.equal(core.status, 200);
    assert.match(await core.text(), /SECTIONS/);

    const red = await fetch(`${base}/control?t=TOK`, { redirect: "manual" });
    assert.equal(red.status, 302);
    assert.equal(red.headers.get("location"), "/panel?t=TOK");

    const fall = await fetch(`${base}/hub`);           // وظيفي قديم: لا يبتلعه المعالج
    assert.equal(await fall.text(), "fallthrough");

    assert.equal((await fetch(`${base}/panel/nope`)).status, 404);
    assert.equal((await fetch(`${base}/panel`, { method: "POST" })).status, 405);
  });
});
