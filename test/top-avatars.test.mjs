/**
 * 🖼️ صور واتساب في قائمة top — بالأسماء وبلا أرقام.
 * تشغيل: node --test test/top-avatars.test.mjs
 */
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

process.env.WEB_SECRET ||= "musashi-test-secret-0123456789";

import { createAvatarService, safeAvatarUrl } from "../lib/bank/avatars.js";
import { topCardSvg, topWhatsAppText } from "../lib/bank/leaderboard.js";
import { handleBankTopWebRequest } from "../lib/bank/bankTopWeb.js";
import { signWebToken } from "../lib/bankWeb.js";
import { containsFullPhone } from "../core/privacy.js";

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const read = (p) => fs.readFileSync(path.join(ROOT, p), "utf8");

// أرقام اختبار موسومة — ليست أرقام أشخاص حقيقيين
const A = "96890000001@s.whatsapp.net";
const B = "96890000002@s.whatsapp.net";
const C = "96890000003@s.whatsapp.net";
const D = "96890000004@s.whatsapp.net";
const PIC = "https://pps.whatsapp.net/v/t61.24694-24/12345678_987654321_n.jpg?ccb=11-4&oh=abc123&oe=65F0A1B2";

function db() {
  return {
    users: {
      [A]: { mon: 9000, level: 9, name: "محارب_أ" },
      [B]: { mon: 5000, level: 12, name: "محارب_ب" },
      [C]: { mon: 3000, level: 7, name: "محارب_ج" },
      [D]: { mon: 1000, level: 5 }, // بلا اسم → مقنّع
    },
    bank: { accounts: {}, loans: {} },
    clans: {},
  };
}

test("avatars: صورة ناجحة، فشل، وبلا conn = null دون رمي", async () => {
  const ok = createAvatarService({ conn: { profilePictureUrl: async () => PIC } });
  assert.equal(await ok.getAvatarUrl(A), PIC);

  const failing = createAvatarService({
    conn: { profilePictureUrl: async () => { throw new Error("no pic"); } },
  });
  assert.equal(await failing.getAvatarUrl(A), null);

  const noPic = createAvatarService({ conn: { profilePictureUrl: async () => undefined } });
  assert.equal(await noPic.getAvatarUrl(A), null);

  const noConn = createAvatarService({ conn: null });
  const prev = global.__musashiSock;
  delete global.__musashiSock;
  try { assert.equal(await noConn.getAvatarUrl(A), null); }
  finally { if (prev !== undefined) global.__musashiSock = prev; }

  // مجموعات/غير مستخدم لا تُجلب أصلًا
  let calls = 0;
  const svc = createAvatarService({ conn: { profilePictureUrl: async () => { calls += 1; return PIC; } } });
  assert.equal(await svc.getAvatarUrl("120363000000000002@g.us"), null);
  assert.equal(calls, 0);
});

test("avatars: مهلة الجلب لا تعلّق، والرفض المتأخر لا يكسر شيئًا", async () => {
  const slow = createAvatarService({
    timeoutMs: 30,
    conn: { profilePictureUrl: () => new Promise((r) => setTimeout(() => r(PIC), 200)) },
  });
  const t0 = Date.now();
  assert.equal(await slow.getAvatarUrl(A), null);
  assert.ok(Date.now() - t0 < 150, "رجع قبل اكتمال الجلب البطيء");

  const slowReject = createAvatarService({
    timeoutMs: 20,
    conn: { profilePictureUrl: () => new Promise((_, rej) => setTimeout(() => rej(new Error("late")), 60)) },
  });
  assert.equal(await slowReject.getAvatarUrl(A), null);
  await new Promise((r) => setTimeout(r, 90)); // لا unhandled rejection
});

test("avatars: رابط فيه الرقم الكامل أو http يُرفض (خصوصية)", async () => {
  const withPhone = `https://pps.whatsapp.net/pic/96890000001.jpg`;
  const encoded = `https://pps.whatsapp.net/pic/%39%36%38%39%30%30%30%30%30%30%31.jpg`;
  for (const bad of [withPhone, encoded, "http://pps.whatsapp.net/pic.jpg",
    "https://user:pass@pps.whatsapp.net/pic.jpg", "javascript:alert(1)", "not-a-url"]) {
    const svc = createAvatarService({ conn: { profilePictureUrl: async () => bad } });
    assert.equal(await svc.getAvatarUrl(A), null, `يُرفض: ${bad}`);
    assert.equal(safeAvatarUrl(bad, A), null);
  }
  assert.equal(safeAvatarUrl(PIC, A), PIC);
  assert.ok(!containsFullPhone(PIC, [A, B, C, D]));
});

test("avatars: كاش نجاح/فشل وTTL وحدّ حجم وتزامن محدود", async () => {
  let calls = 0;
  const svc = createAvatarService({
    conn: { profilePictureUrl: async () => { calls += 1; return PIC; } },
  });
  await svc.getAvatarUrl(A); await svc.getAvatarUrl(A);
  assert.equal(calls, 1, "الثانية من الكاش");

  let failCalls = 0;
  const failing = createAvatarService({
    conn: { profilePictureUrl: async () => { failCalls += 1; throw new Error("x"); } },
  });
  await failing.getAvatarUrl(A); await failing.getAvatarUrl(A);
  assert.equal(failCalls, 1, "الفشل يُكاش أيضًا فلا إغراق لواتساب");

  // TTL: بعد انتهاء صلاحية النجاح يُجلب من جديد
  let clock = 1_000_000;
  let ttlCalls = 0;
  const ttlSvc = createAvatarService({
    now: () => clock, okTtlMs: 1000, failTtlMs: 100,
    conn: { profilePictureUrl: async () => { ttlCalls += 1; return PIC; } },
  });
  await ttlSvc.getAvatarUrl(A);
  clock += 999; await ttlSvc.getAvatarUrl(A);
  assert.equal(ttlCalls, 1);
  clock += 2; await ttlSvc.getAvatarUrl(A);
  assert.equal(ttlCalls, 2, "انتهت الصلاحية فجُلب مجددًا");

  // حدّ الحجم: الأقدم يخرج
  const small = createAvatarService({
    cacheMax: 2, conn: { profilePictureUrl: async () => PIC },
  });
  await small.getAvatarUrl(A); await small.getAvatarUrl(B); await small.getAvatarUrl(C);
  assert.equal(small.cacheSize(), 2);

  // تزامن محدود
  let active = 0, peak = 0;
  const many = createAvatarService({
    concurrency: 2,
    conn: { profilePictureUrl: async () => {
      active += 1; peak = Math.max(peak, active);
      await new Promise((r) => setTimeout(r, 25));
      active -= 1; return PIC;
    } },
  });
  const urls = await many.getAvatarUrls([A, B, C, D], { totalTimeoutMs: 5000 });
  assert.equal(urls.size, 4);
  assert.ok([...urls.values()].every((u) => u === PIC));
  assert.ok(peak <= 2, `ذروة التزامن ${peak} ≤ 2`);
});

test("avatars: مهلة إجمالية ترجع بما وصل ولا تعلّق الطلب", async () => {
  const svc = createAvatarService({
    timeoutMs: 5000,
    conn: { profilePictureUrl: async (jid) => {
      if (jid === B) await new Promise((r) => setTimeout(r, 300));
      return PIC;
    } },
  });
  const t0 = Date.now();
  const urls = await svc.getAvatarUrls([A, B], { totalTimeoutMs: 60 });
  assert.ok(Date.now() - t0 < 250);
  assert.equal(urls.get(A), PIC);
  assert.equal(urls.get(B), null, "البطيء = null الآن، ويملأ الكاش في الخلفية");
});

test("avatars: data URI من نطاق واتساب فقط وبحدّ حجم/نوع", async () => {
  const png = Buffer.from([0x89, 0x50, 0x4e, 0x47]);
  const fetchOk = async () => ({
    ok: true,
    headers: { get: (h) => (h === "content-type" ? "image/jpeg" : String(png.length)) },
    arrayBuffer: async () => png,
  });
  const svc = createAvatarService({
    conn: { profilePictureUrl: async () => PIC }, fetchImpl: fetchOk,
  });
  const uri = await svc.avatarDataUri(A);
  assert.match(uri, /^data:image\/jpeg;base64,/);
  assert.ok(!containsFullPhone(uri, [A]));

  // مضيف غريب: لا جلب خادمي (SSRF) حتى لو الرابط https سليم الشكل
  let fetched = false;
  const foreign = createAvatarService({
    conn: { profilePictureUrl: async () => "https://example.com/pic.jpg" },
    fetchImpl: async () => { fetched = true; return fetchOk(); },
  });
  assert.equal(await foreign.avatarDataUri(A), null);
  assert.equal(fetched, false);

  // نوع غير صورة / حجم زائد
  const html = createAvatarService({
    conn: { profilePictureUrl: async () => PIC },
    fetchImpl: async () => ({
      ok: true, headers: { get: () => "text/html" }, arrayBuffer: async () => png,
    }),
  });
  assert.equal(await html.avatarDataUri(A), null);
  const huge = createAvatarService({
    maxBytes: 2, conn: { profilePictureUrl: async () => PIC }, fetchImpl: fetchOk,
  });
  assert.equal(await huge.avatarDataUri(A), null);
});

async function callTop(deps) {
  const token = signWebToken({ u: A, c: "120363000000000002@g.us" });
  const url = new URL(`http://localhost/api/top?kind=rich&t=${encodeURIComponent(token)}`);
  let status = 0, body = "";
  const res = {
    writeHead(s) { status = s; },
    end(b) { body = String(b || ""); },
  };
  const handled = await handleBankTopWebRequest({ method: "GET" }, res, url, ["api", "top"], deps);
  assert.equal(handled, true);
  return { status, body, json: JSON.parse(body) };
}

test("API /api/top: avatar لكل صف، وبلا jid/رقم كامل في JSON أو الروابط", async () => {
  const { status, body, json } = await callTop({
    db: db(),
    getAvatarUrls: async (jids) => new Map(jids.map((jid) => [
      jid,
      jid === A ? PIC
        : jid === B ? "https://pps.whatsapp.net/pic/96890000002.jpg" // فيه رقم B → يُرفض
        : null,
    ])),
  });
  assert.equal(status, 200);
  assert.equal(json.rows.length, 4);
  assert.equal(json.rows[0].avatar, PIC);
  assert.equal(json.rows[1].avatar, null, "رابط فيه الرقم الكامل لا يخرج");
  assert.equal(json.rows[2].avatar, null);
  assert.ok(json.rows.every((r) => "avatar" in r && !("jid" in r)));
  assert.ok(!containsFullPhone(body, [A, B, C, D]), "لا رقم كامل في الرد كله");
  for (const r of json.rows) if (r.avatar) assert.ok(!containsFullPhone(r.avatar, [A, B, C, D]));
});

test("API /api/top: فشل/بطء الصور لا يكسر الصدارة ولا يعلّقها", async () => {
  const broken = await callTop({
    db: db(),
    getAvatarUrls: async () => { throw new Error("conn down"); },
  });
  assert.equal(broken.status, 200);
  assert.ok(broken.json.rows.every((r) => r.avatar === null));

  // conn محقون بطيء + مهلة إجمالية قصيرة عبر deps
  const t0 = Date.now();
  const slow = await callTop({
    db: db(),
    conn: { profilePictureUrl: () => new Promise((r) => setTimeout(() => r(PIC), 400)) },
    avatarTimeoutMs: 5000,
    avatarTotalTimeoutMs: 50,
  });
  assert.ok(Date.now() - t0 < 300, "الطلب لم ينتظر الصور البطيئة");
  assert.equal(slow.status, 200);
  assert.ok(slow.json.rows.every((r) => r.avatar === null));
  assert.ok(!containsFullPhone(slow.body, [A, B, C, D]));
});

test("SVG: صورة دائرية مقصوصة أو حرف، ورابط الرقم يُرفض، وبلا رقم كامل", () => {
  const dataUri = "data:image/png;base64,iVBORw0KGgo=";
  const svg = topCardSvg(db(), {
    kind: "rich", me: A,
    avatars: new Map([
      [A, dataUri],
      [B, "https://pps.whatsapp.net/pic/96890000002.jpg"], // رقم B → حرف بديل
      [C, PIC],
      // D بلا صورة → حرف
    ]),
  });
  assert.match(svg, /<clipPath id="avclip0">/);
  assert.match(svg, new RegExp(`<image href="${dataUri.replace(/[+/=]/g, "\\$&")}"[^>]*clip-path="url\\(#avclip0\\)"`));
  assert.match(svg, /<image href="https:\/\/pps\.whatsapp\.net[^>]*clip-path="url\(#avclip2\)"/);
  assert.ok(!svg.includes("96890000002"), "رابط الرقم لم يدخل البطاقة");
  assert.ok(!containsFullPhone(svg, [A, B, C, D]), "لا رقم كامل في SVG");
  // حرف البديل لـB ولـD: «محارب» — لا أول رقم من رقم مقنّع
  assert.match(svg, />م<\/text>/);
  assert.doesNotMatch(svg, />9<\/text>/);
  // بلا avatars أصلًا: حروف فقط ولا روابط خارجية (سلوك قديم محفوظ)
  const plain = topCardSvg(db(), { kind: "rich", me: A });
  assert.doesNotMatch(plain, /<image /);
  assert.doesNotMatch(plain.replace("http://www.w3.org/2000/svg", ""), /https?:\/\//);
  assert.ok(!containsFullPhone(plain, [A, B, C, D]));
});

test("نص .توب: أسماء فقط بلا أرقام/منشن (لم يتغيّر)", () => {
  const { text, mentions } = topWhatsAppText(db(), { kind: "rich", me: A });
  assert.deepEqual(mentions, []);
  assert.ok(!containsFullPhone(text, [A, B, C, D]));
  assert.ok(!/@\d{7,}/.test(text));
});

test("واجهة bank-top: أفاتار منصة/صفوف، بديل حرف، onerror، وDEMO مختلط", () => {
  const html = read("lib/webgames/bank-top.html");
  assert.match(html, /function avatarHtml\(/);
  assert.match(html, /avatar-fallback/);
  assert.match(html, /onerror="this\.remove\(\)"/);
  assert.match(html, /referrerpolicy="no-referrer"/, "لا تسرّب توكن الصفحة لخادم الصورة");
  assert.match(html, /alt="\$\{esc\(name\)\}"/);
  const renderTop = html.slice(html.indexOf("function renderTop"), html.indexOf("async function loadBank"));
  assert.match(renderTop, /avatarHtml\(r,/, "المنصة تعرض أفاتارًا");
  assert.match(renderTop, /avatarHtml\(r\)/, "الصفوف تعرض أفاتارًا");
  assert.match(html, /demoAvatar\("أ"/, "DEMO فيه صور اختبار محلية");
  assert.match(html, /avatar:null/, "وDEMO فيه صفوف بلا صورة لعرض البديل");
  assert.match(html, /\.avatar-wrap img\.avatar\{[^}]*border-radius:50%/);
});

test("index.js: ضبط __musashiSock عند open ومسحه عند close إن كان نفسه", () => {
  const src = read("index.js");
  assert.match(src, /connection === "open"\) global\.__musashiSock = sock/);
  assert.match(src, /connection === "close" && global\.__musashiSock === sock\) global\.__musashiSock = undefined/);
});

test("modules/bank/top.js: «توب صورة» يجلب عبر avatars بحمايته", () => {
  const src = read("modules/bank/top.js");
  assert.match(src, /avatarDataUris\(rows\.map\(\(r\) => r\.jid\), \{ conn/);
  assert.match(src, /topCardSvg\(global\.db, \{ kind, limit: 10, me: m\.sender, avatars \}\)/);
});
