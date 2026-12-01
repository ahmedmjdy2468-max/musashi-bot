/**
 * 🔱 MUSASHI BOT · test/shukumei-rename.test.js
 * اختبارات إعادة تسمية نظام «الرحمة» إلى «القدر — SHUKUMEI (宿命)»:
 * 1) الأمر الجديد الرسمي .القدر (و.قدر) يعرض عداد القدر — SHUKUMEI (宿命).
 * 2) الأمر القديم .الرحمة يظل اسمًا بديلًا متوافقًا يعرض نفس العرض.
 * 3) تسجيل الأوامر (handler.command) وسجل الميزات (core/features.js) يتضمن الجديد والقديم.
 * 4) سلامة بيانات الغاتشا: مفاتيح الحفظ (pityCounter، epicPity، guaranteedFeatured، starDust)
 *    غير مُعاد تسميتها والعدادات مستمرة بعد السحب — بدون أي ترحيل أو تصفير.
 * 5) الواجهات (البوابة التفاعلية + صفحة الويب) تعرض الاسم الرسمي الجديد.
 */
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

import UltraDB from "../core/UltraDB.js";
import { setFeatureEnabled } from "../core/features.js";
import { setGroupRole } from "../core/groupRoles.js";
import { pullCharacter, getPityStatus, getPullHistory } from "../core/gacha.js";
import { clearAllDuels } from "../core/duels.js";
import { clearAllLocks } from "../core/locks.js";
import gachaHandler from "../modules/gacha/gacha.js";

const OWNER = "968900000001@s.whatsapp.net";
const MEMBER = "968900000005@s.whatsapp.net";
const BOT_JID = "968999999999@s.whatsapp.net";
const GRP_CHR = "120363100000000003@g.us";
const ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url)));

function setupDB() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "musashi-shukumei-test-"));
  const dbPath = path.join(dir, "database.json");
  global.db = new UltraDB(dbPath);
  global.db.settings.ownerJid = OWNER;
  global.db.settings.ownerLocked = true;
  global.menus = {};
  clearAllLocks();
  clearAllDuels();
  return { dir, dbPath };
}

function teardownDB(dir) {
  try { global.db?.flushSync?.(); } catch {}
  try { fs.rmSync(dir, { recursive: true, force: true }); } catch {}
}

function makeConn() {
  const sent = [];
  return {
    user: { id: BOT_JID },
    sent,
    async sendMessage(chat, payload) {
      sent.push({ chat, payload });
      return { key: { id: `m-${sent.length}` } };
    },
    async msgUrl(chat, text) {
      sent.push({ chat, payload: { text } });
      return { key: { id: `u-${sent.length}` } };
    },
  };
}

function makeMsg(overrides = {}) {
  const replies = [];
  return {
    replies,
    isGroup: true,
    isOwner: false,
    isAdmin: false,
    chat: GRP_CHR,
    sender: MEMBER,
    pushName: "مختبر",
    mentionedJid: [],
    key: { id: `k-${Math.random().toString(36).slice(2)}`, participant: overrides.sender || MEMBER },
    body: "",
    text: "",
    async reply(txt) {
      replies.push(String(txt));
      return { key: { id: `r-${replies.length}` } };
    },
    ...overrides,
  };
}

function setupGachaScope() {
  setGroupRole("characters", GRP_CHR, { applyDefaults: true, setBy: OWNER });
  setFeatureEnabled("gacha", true, { chatId: GRP_CHR, isGroup: true });
}

test("SHUKUMEI rename: .القدر (الرسمي) و.الرحمة (البديل القديم) يعملان ويعرضان عداد القدر — SHUKUMEI (宿命)", async () => {
  const { dir } = setupDB();
  try {
    setupGachaScope();
    const conn = makeConn();
    const bot = { config: { owners: [{ jid: OWNER }] } };
    global.db.users[MEMBER] = { xp: 1500, level: 5, cookies: 120_000 };

    // 1) الأمر الرسمي الجديد .القدر
    const mNew = makeMsg({ chat: GRP_CHR, sender: MEMBER });
    await gachaHandler(mNew, { conn, bot, command: "القدر", text: "" });
    const newReply = mNew.replies.at(-1);
    assert.match(newReply, /عداد القدر — SHUKUMEI \(宿命\)/u);
    assert.ok(!/رحمة/u.test(newReply), "عرض القدر الرسمي يجب ألا يذكر «الرحمة»");

    // 2) الاسم المختصر .قدر يعرض نفس العرض
    const mShort = makeMsg({ chat: GRP_CHR, sender: MEMBER });
    await gachaHandler(mShort, { conn, bot, command: "قدر", text: "" });
    assert.match(mShort.replies.at(-1), /SHUKUMEI/u);

    // 3) الاسم البديل القديم .الرحمة يظل يعمل ويعرض نفس عداد القدر
    const mLegacy = makeMsg({ chat: GRP_CHR, sender: MEMBER });
    await gachaHandler(mLegacy, { conn, bot, command: "الرحمة", text: "" });
    const legacyReply = mLegacy.replies.at(-1);
    assert.match(legacyReply, /عداد القدر — SHUKUMEI \(宿命\)/u);
    assert.equal(legacyReply, newReply);

    // 4) الاسم البديل القديم .حالة_السحب يظل يعمل
    const mStatus = makeMsg({ chat: GRP_CHR, sender: MEMBER });
    await gachaHandler(mStatus, { conn, bot, command: "حالة_السحب", text: "" });
    assert.match(mStatus.replies.at(-1), /SHUKUMEI/u);

    // 5) تسجيل الأوامر: الجديد والقديم معًا في handler.command
    assert.equal(gachaHandler.command.includes("القدر"), true);
    assert.equal(gachaHandler.command.includes("قدر"), true);
    assert.equal(gachaHandler.command.includes("الرحمة"), true);
    assert.equal(gachaHandler.usage.includes("القدر"), true);
    assert.equal(gachaHandler.usage.includes("الرحمة"), false);

    // 6) سجل الميزات (core/features.js) يتضمن الجديد والقديم
    const featuresSrc = readFileSync(path.join(ROOT, "core/features.js"), "utf8");
    const gachaFeatureMatch = featuresSrc.match(/key:\s*"gacha"[\s\S]{0,800}?commands:\s*\[([^\]]+)\]/);
    assert.ok(gachaFeatureMatch, "ميزة gacha يجب أن تُعرَّف بقائمة أوامر في core/features.js");
    const commandsList = gachaFeatureMatch[1];
    assert.match(commandsList, /"القدر"/u);
    assert.match(commandsList, /"قدر"/u);
    assert.match(commandsList, /"الرحمة"/u);
  } finally {
    teardownDB(dir);
  }
});

test("SHUKUMEI rename: بيانات الغاتشا سليمة — المفاتيح المحفوظة بدون تغيير والعدادات مستمرة بعد السحب", async () => {
  const { dir, dbPath } = setupDB();
  try {
    setupGachaScope();
    const t0 = Date.now() - 500_000;

    // بيانات قديمة محفوظة باسم النظام القديم (بدون أي ترحيل)
    global.db.users[MEMBER] = { xp: 1500, level: 5, cookies: 120_000 };
    await pullCharacter(MEMBER, { tier: "برونزي", now: t0, forceCharId: "tanjiro" });
    global.db.users[MEMBER].gacha.pityCounter = 12;
    global.db.users[MEMBER].gacha.epicPity = 4;
    global.db.users[MEMBER].gacha.guaranteedFeatured = true;
    global.db.users[MEMBER].gacha.starDust = 77;
    global.db.users[MEMBER].gacha.totalPulls = 5;

    // المفاتيح المحفوظة لم تُعد تسميتها ولا صُفّرت
    assert.equal(global.db.users[MEMBER].gacha.pityCounter, 12);
    assert.equal(global.db.users[MEMBER].gacha.epicPity, 4);
    assert.equal(global.db.users[MEMBER].gacha.guaranteedFeatured, true);
    assert.equal(global.db.users[MEMBER].gacha.starDust, 77);
    assert.equal(global.db.users[MEMBER].gacha.totalPulls, 5);
    assert.ok(Array.isArray(global.db.users[MEMBER].gacha.pullHistory));

    // getPityStatus يقرأ نفس المفاتيح (القدر = legendPity من pityCounter)
    const st = getPityStatus(MEMBER);
    assert.equal(st.legendPity, 12);
    assert.equal(st.epicPity, 4);
    assert.equal(st.guaranteedFeatured, true);
    assert.equal(st.starDust, 77);
    assert.equal(st.totalPulls, 5);

    // سحبة جديدة تكمل العداد من القيمة المخزنة (لا تصفير)
    const pull = await pullCharacter(MEMBER, { tier: "مميز", now: t0 + 20_000, forceCharId: "gojo" });
    assert.equal(pull.ok, true);
    assert.ok(global.db.users[MEMBER].gacha.pityCounter !== undefined);
    assert.equal(global.db.users[MEMBER].gacha.totalPulls, 6);
    assert.equal(getPullHistory(MEMBER, 5).length >= 2, true);

    // أوامر القدر/الرحمة تقرأ نفس البيانات بعد السحب
    const conn = makeConn();
    const bot = { config: { owners: [{ jid: OWNER }] } };
    const mNew = makeMsg({ chat: GRP_CHR, sender: MEMBER });
    await gachaHandler(mNew, { conn, bot, command: "القدر", text: "" });
    assert.match(mNew.replies.at(-1), /SHUKUMEI/u);
    const mLegacy = makeMsg({ chat: GRP_CHR, sender: MEMBER });
    await gachaHandler(mLegacy, { conn, bot, command: "الرحمة", text: "" });
    assert.match(mLegacy.replies.at(-1), /SHUKUMEI/u);

    // الحفظ الدائم في UltraDB بعد إعادة التشغيل — العدادات تبقى كما هي
    global.db.flushSync();
    const pityBeforeReload = global.db.users[MEMBER].gacha.pityCounter;
    global.db = new UltraDB(dbPath);
    assert.equal(global.db.users[MEMBER].gacha.pityCounter, pityBeforeReload);
    assert.equal(getPityStatus(MEMBER).legendPity, pityBeforeReload);
    assert.equal(getPityStatus(MEMBER).guaranteedFeatured, true);
  } finally {
    teardownDB(dir);
  }
});

test("SHUKUMEI rename: الواجهات والتوثيق تعرض الاسم الرسمي «القدر — SHUKUMEI (宿命)»", async () => {
  const portalSrc = readFileSync(path.join(ROOT, "modules/gacha/gachaPortal.js"), "utf8");
  assert.match(portalSrc, /القدر — SHUKUMEI \(宿命\)/u);
  assert.ok(!/رحمة/u.test(portalSrc), "البوابة التفاعلية يجب ألا تذكر «الرحمة»");

  const gachaHtml = readFileSync(path.join(ROOT, "lib/webgames/gacha.html"), "utf8");
  assert.match(gachaHtml, /القدر — SHUKUMEI \(宿命\)/u);
  assert.ok(!/رحمة/u.test(gachaHtml), "صفحة الويب يجب ألا تذكر «الرحمة»");

  const gachaCore = readFileSync(path.join(ROOT, "core/gacha.js"), "utf8");
  assert.match(gachaCore, /SHUKUMEI/u);
  assert.ok(!/رحمة/u.test(gachaCore), "core/gacha.js يجب ألا يذكر «الرحمة» بعد إعادة التسمية");

  const docs = readFileSync(path.join(ROOT, "docs/COMMANDS.md"), "utf8");
  assert.match(docs, /\.القدر/u);
  assert.match(docs, /الرحمة.*اسم بديل قديم متوافق/u);

  const commandDocs = readFileSync(path.join(ROOT, "core/commandDocs.js"), "utf8");
  assert.match(commandDocs, /القدر:/u);
  assert.match(commandDocs, /الرحمة:/u);

  const mainModule = readFileSync(path.join(ROOT, "modules/gacha/gacha.js"), "utf8");
  assert.ok(!/عداد الرحمة|نظام الرحمة/u.test(mainModule), "نصوص نظام الرحمة القديمة يجب أن تكون مستبدلة بالقدر");
});
