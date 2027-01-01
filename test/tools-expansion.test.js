/**
 * 🔱 MUSASHI BOT · test/tools-expansion.test.js
 * اختبارات قسم الأدوات الموسّع (Toki-style tools section):
 * - تسجيل الأوامر العربية الجديدة بدون تكرار أو أحرف لاتينية
 * - سلوك: بوكس، حالتي، تشفير (alias)، فحص_رقم، رابط_واتس، ميمز (رفض بلا صورة)، جوده (رفض بلا صورة)
 * - حقوق AHMED MAGDI
 */
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";

import mediaFx from "../modules/tools/media_fx.js";
import webTools from "../modules/tools/web_tools.js";
import textFx from "../modules/tools/text_fx.js";
import halati from "../modules/tools/halati.js";
import offlineTools from "../modules/tools/offline_tools.js";
import qrcodeGen from "../modules/tools/qrcode_gen.js";
import { normalizeArabic } from "../core/normalizeArabic.js";
import { getCommandDoc } from "../core/commandDocs.js";

function makeM(overrides = {}) {
  const replies = [];
  const reacts = [];
  return {
    replies,
    reacts,
    chat: overrides.chat || "966500000003@s.whatsapp.net",
    sender: overrides.sender || "966500000002@s.whatsapp.net",
    pushName: overrides.pushName || "أحمد",
    isGroup: overrides.isGroup || false,
    isOwner: overrides.isOwner || false,
    args: overrides.args || [],
    text: overrides.text || "",
    command: overrides.command || "",
    quoted: overrides.quoted === undefined ? null : overrides.quoted,
    reply: async (t) => {
      replies.push(t);
      return { key: { id: "reply" } };
    },
    react: async (e) => {
      reacts.push(e);
    },
  };
}

function makeConn() {
  const sent = [];
  return {
    sent,
    sendMessage: async (chat, payload, opts) => {
      sent.push({ chat, payload, opts });
      return { key: { id: "msg" } };
    },
  };
}

test("T1) وحدات الأدوات الجديدة مسجّلة بأسماء عربية فقط وبدون تكرار", () => {
  const modules = [
    ["media_fx.js", mediaFx],
    ["web_tools.js", webTools],
    ["text_fx.js", textFx],
    ["halati.js", halati],
  ];
  const seen = new Map();
  for (const [file, h] of modules) {
    assert.ok(Array.isArray(h.command) && h.command.length > 0, `${file} بدون أوامر`);
    assert.equal(h.category, "tools", `${file} فئة خاطئة`);
    assert.ok(Array.isArray(h.usage) && h.usage.length > 0, `${file} بدون usage`);
    for (const cmd of h.command) {
      assert.doesNotMatch(cmd, /[a-z]/i, `أمر لاتيني في ${file}: ${cmd}`);
      const key = normalizeArabic(cmd);
      assert.ok(!seen.has(key), `أمر مكرر: ${cmd} (في ${file} و ${seen.get(key)})`);
      seen.set(key, file);
    }
    for (const u of h.usage) {
      const word = u.trim().split(/[\s/]+/)[0].replace(/^[./!#]+/, "");
      assert.ok(
        h.command.some((c) => normalizeArabic(c) === normalizeArabic(word)),
        `usage ميت في ${file}: ${u}`
      );
      const doc = getCommandDoc(word);
      assert.ok(doc && !doc.startsWith("تنفيذ أمر"), `شرح مفقود للأمر .${word}`);
    }
  }
});

test("T2) كيو_ار alias للباركود و تشفير alias للتشفير64 مسجّلان", () => {
  assert.ok(qrcodeGen.command.includes("كيو_ار"));
  assert.ok(offlineTools.command.includes("تشفير"));
  assert.ok(offlineTools.command.includes("تشفير64"));
});

test("T3) .بوكس يزيّن النص داخل صندوق", async () => {
  const m = makeM({ command: "بوكس", args: ["مرحبا"], text: "مرحبا" });
  const conn = makeConn();
  await textFx(m, { conn, command: "بوكس", args: ["مرحبا"], text: "مرحبا" });
  assert.equal(conn.sent.length, 1);
  const text = conn.sent[0].payload.text;
  assert.match(text, /╭/u);
  assert.match(text, /مرحبا/u);
  assert.match(text, /AHMED MAGDI/u);
});

test("T4) .حالتي يعرض بطاقة الحالة مع حقوق AHMED MAGDI", async () => {
  global.db = { users: { [makeM().sender]: { name: "أحمد", messages: 42, xp: 250, level: 2 } } };
  const m = makeM({ command: "حالتي" });
  const conn = makeConn();
  await halati(m, { conn });
  assert.equal(conn.sent.length, 1);
  const text = conn.sent[0].payload.text;
  assert.match(text, /حــالــتــي/u);
  assert.match(text, /أحمد/u);
  assert.match(text, /42/u);
  assert.match(text, /AHMED MAGDI/u);
  assert.match(text, /✅/u);
  delete global.db;
});

test("T5) .تشفير alias يشفّر ويفك التشفير", async () => {
  const replies1 = makeM({ command: "تشفير" });
  await offlineTools(replies1, { command: "تشفير", args: ["مرحبا"], text: "مرحبا" });
  const enc = replies1.replies[0];
  assert.match(enc, /التشفير/u);
  const b64 = enc.match(/```\n?([^`]+)```/)?.[1]?.trim() || "";
  assert.equal(Buffer.from(b64, "base64").toString("utf8"), "مرحبا");

  const replies2 = makeM({ command: "تشفير" });
  await offlineTools(replies2, { command: "تشفير", args: ["فك", b64], text: `فك ${b64}` });
  assert.match(replies2.replies[0], /مرحبا/u);
});

test("T6) .فحص_رقم يرفض الرقم غير الصالح ويحلّل الرقم الصالح", async () => {
  const bad = makeM({ command: "فحص_رقم", args: ["123"], text: "123" });
  const conn1 = makeConn();
  await webTools(bad, { conn: conn1, command: "فحص_رقم", args: ["123"], text: "123" });
  assert.equal(conn1.sent.length, 0);
  assert.match(bad.replies[0], /غير صالح/u);

  const good = makeM({ command: "فحص_رقم", args: ["966501234567"], text: "966501234567" });
  const conn2 = makeConn();
  await webTools(good, { conn: conn2, command: "فحص_رقم", args: ["966501234567"], text: "966501234567" });
  const out = [...good.replies, ...conn2.sent.map((item) => JSON.stringify(item.payload))].join("\n");
  assert.match(out, /SA/u);
  assert.match(out, /صالح/u);
  assert.doesNotMatch(out, /966501234567/u);
  assert.doesNotMatch(out, /https?:\/\//u);
});

test("T7) .رابط_واتس يفتح واتساب بزر أخضر بلا رقم أو رابط مكشوف", async () => {
  const m = makeM({ command: "رابط_واتس", args: ["966501234567"], text: "966501234567" });
  const conn = makeConn();
  await webTools(m, { conn, command: "رابط_واتس", args: ["966501234567"], text: "966501234567" });
  const out = [...m.replies, ...conn.sent.map((item) => JSON.stringify(item.payload))].join("\n");
  assert.match(out, /واتساب/u);
  assert.doesNotMatch(out, /966501234567/u);
  assert.doesNotMatch(out, /https?:\/\//u);
});

test("T8) .ميمز1 و .جوده يرفضان دون صورة مقتبسة", async () => {
  const m1 = makeM({ command: "ميمز1", args: ["نص"], text: "نص" });
  const conn1 = makeConn();
  await textFx(m1, { conn: conn1, command: "ميمز1", args: ["نص"], text: "نص" });
  assert.match(m1.replies[0], /صورة/u);

  const m2 = makeM({ command: "جوده" });
  const conn2 = makeConn();
  await mediaFx(m2, { conn: conn2, command: "جوده", args: [] });
  assert.match(m2.replies[0], /صورة/u);
});

test("T9) .ميمز2 يرسم النص أسفل الصورة (نهاية إلى نهاية)", { timeout: 60000 }, async () => {
  const canvas = await import("@napi-rs/canvas");
  const sharpMod = await import("sharp");
  const sharp = sharpMod.default || sharpMod;

  const cnv = canvas.createCanvas(400, 300);
  const ctx = cnv.getContext("2d");
  ctx.fillStyle = "#336699";
  ctx.fillRect(0, 0, 400, 300);
  const imgPng = Buffer.from(cnv.toBuffer("image/png"));

  const m = makeM({
    command: "ميمز2",
    args: ["نص التجربة"],
    text: "نص التجربة",
    quoted: {
      msg: { mimetype: "image/png" },
      download: async () => imgPng,
    },
  });
  const conn = makeConn();
  await textFx(m, { conn, command: "ميمز2", args: ["نص التجربة"], text: "نص التجربة" });
  assert.equal(conn.sent.length, 1);
  const out = conn.sent[0].payload.image;
  assert.ok(Buffer.isBuffer(out));
  const meta = await sharp(out).metadata();
  assert.equal(meta.format, "jpeg");
  assert.ok(conn.sent[0].payload.caption.includes("AHMED MAGDI"));
  assert.ok(m.reacts.includes("✅"));
});

test("T10) .قص و .بيكسل يعالجان الصورة فعليًا", { timeout: 60000 }, async () => {
  const sharpMod = await import("sharp");
  const sharp = sharpMod.default || sharpMod;
  const imgPng = await sharp({ create: { width: 600, height: 800, channels: 3, background: "#448822" } }).png().toBuffer();

  for (const cmd of ["قص", "بيكسل"]) {
    const m = makeM({
      command: cmd,
      quoted: {
        msg: { mimetype: "image/png" },
        download: async () => imgPng,
      },
    });
    const conn = makeConn();
    await mediaFx(m, { conn, command: cmd, args: [] });
    assert.equal(conn.sent.length, 1, `${cmd} لم يرسل نتيجة`);
    assert.ok(Buffer.isBuffer(conn.sent[0].payload.image), `${cmd} لم يرجع صورة`);
    assert.ok(conn.sent[0].payload.caption.includes("AHMED MAGDI"));
  }
});

test("T11) .تحويل_صيغه يرفض صيغة غير معروفة ويحوّل إلى png", { timeout: 60000 }, async () => {
  const bad = makeM({ command: "تحويل_صيغه", args: ["exe"] });
  const conn1 = makeConn();
  await mediaFx(bad, { conn: conn1, command: "تحويل_صيغه", args: ["exe"] });
  assert.match(bad.replies[0], /الصيغة/u);

  const sharpMod = await import("sharp");
  const sharp = sharpMod.default || sharpMod;
  const imgPng = await sharp({ create: { width: 100, height: 100, channels: 3, background: "#aa4422" } }).png().toBuffer();
  const m = makeM({
    command: "تحويل_صيغه",
    args: ["png"],
    quoted: {
      msg: { mimetype: "image/png" },
      download: async () => imgPng,
    },
  });
  const conn = makeConn();
  await mediaFx(m, { conn, command: "تحويل_صيغه", args: ["png"] });
  assert.equal(conn.sent.length, 1);
  assert.equal(conn.sent[0].payload.mimetype, "image/png");
  assert.equal(conn.sent[0].payload.fileName, "MUSASHI.png");
});

test("T12) .سكرب و .سكرين و .باكج ترفض بدون مدخلات", async () => {
  for (const cmd of ["سكرب", "سكرين", "باكج", "بروفايل_انستا"]) {
    const m = makeM({ command: cmd, args: [], text: "" });
    const conn = makeConn();
    await webTools(m, { conn, command: cmd, args: [], text: "" });
    assert.ok(m.replies.length > 0, `${cmd} لم يطلب مدخلات`);
    assert.equal(conn.sent.length, 0, `${cmd} أرسل رغم غياب المدخلات`);
  }
});

test("T13) حقوق AHMED MAGDI في كل القوائم الجديدة", () => {
  const files = [
    path.join(process.cwd(), "modules/tools/media_fx.js"),
    path.join(process.cwd(), "modules/tools/web_tools.js"),
    path.join(process.cwd(), "modules/tools/text_fx.js"),
    path.join(process.cwd(), "modules/tools/halati.js"),
  ];
  for (const f of files) {
    assert.ok(fs.existsSync(f), `ملف مفقود: ${f}`);
  }
  const docs = fs.readFileSync(path.join(process.cwd(), "core/commandDocs.js"), "utf8");
  for (const word of ["جوده", "بيكسل", "زيتي", "تنقيه", "قص", "ضغط", "تحويل_صيغه", "اصلي", "صوره_حيه", "ليجو", "ماينكرافت", "سكرين", "سكرب", "باكج", "بروفايل_انستا", "فحص_رقم", "رابط_واتس", "بوكس", "ميمز1", "ميمز2", "كود_صوره", "حالتي", "كيو_ار"]) {
    assert.ok(docs.includes(word), `شرح مفقود في commandDocs: ${word}`);
  }
});

test("T14) .ip alias + .ايبي — شكل Toki مع العلم والخريطة وحقوق AHMED MAGDI", async () => {
  const utilities = (await import("../modules/tools/utilities.js")).default;
  assert.ok(Array.isArray(utilities.aliases) && utilities.aliases.includes("ip"), "alias ip مسجّل");

  const sample = {
    status: "success",
    query: "8.8.8.8",
    country: "United States",
    countryCode: "US",
    regionName: "California",
    city: "San Jose",
    zip: "95025",
    timezone: "America/Los_Angeles",
    isp: "Google LLC",
    org: "Google LLC",
    as: "AS15169 Google LLC",
    lat: 37.3393939,
    lon: -121.8949553,
  };
  const originalFetch = global.fetch;
  global.fetch = async () => ({ json: async () => sample });

  try {
    const m = makeM({ command: "ip", text: "8.8.8.8" });
    await utilities(m, { conn: makeConn(), command: "ip", text: "8.8.8.8", args: ["8.8.8.8"] });
    const out = m.replies.join("\n");
    assert.ok(out.includes("معلومات IP"), "العنوان الرئيسي");
    assert.ok(out.includes("8.8.8.8"), "عنوان IP");
    assert.ok(out.includes("(IPv4)"), "وسم IPv4");
    assert.ok(out.includes("United States"), "الدولة");
    assert.ok(out.includes("🇺🇸"), "علم الدولة");
    assert.ok(out.includes("San Jose"), "المدينة");
    assert.ok(out.includes("95025"), "الرمز البريدي");
    assert.ok(out.includes("AS15169"), "ASN");
    assert.ok(out.includes("https://maps.google.com/?q=37.3393939,-121.8949553"), "رابط الخريطة");
    assert.ok(out.includes("AHMED MAGDI"), "حقوق AHMED MAGDI");

    const mEmpty = makeM({ command: "ip", text: "" });
    await utilities(mEmpty, { conn: makeConn(), command: "ip", text: "", args: [] });
    const usageOut = mEmpty.replies.join("\n");
    assert.ok(usageOut.includes("اكتب IP أو دومين"), "رسالة الاستخدام");
    assert.ok(usageOut.includes(".ip 8.8.8.8"), "مثال الاستخدام");

    const mFail = makeM({ command: "ip", text: "1.2.3.4" });
    global.fetch = async () => ({ json: async () => ({ status: "fail", message: "invalid query" }) });
    await utilities(mFail, { conn: makeConn(), command: "ip", text: "1.2.3.4", args: ["1.2.3.4"] });
    assert.ok(mFail.replies.join("\n").includes("تعذّر تنفيذ الأمر"), "رسالة الخطأ");
  } finally {
    global.fetch = originalFetch;
  }
});
