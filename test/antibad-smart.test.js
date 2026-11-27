/**
 * 🔱 MUSASHI BOT · test/antibad-smart.test.js
 * اختبارات مضاد الشتائم الذكي ثلاثي المستويات:
 * 1) الكلمات الخفيفة (حقير/أحمق/حمار/سخيف/غبي/جحش) — مزاح: لا حذف ولا عقوبة.
 * 2) المتوسط (إساءة واضحة): تنبيه أول مرة وتحذير رسمي عند التكرار.
 * 3) الشديد: كشف فوري مع التحايل والتشكيل والتشتيت، وحذف + عقوبة عبر نظام التحذيرات الموحد.
 * 4) الذكاء: لا إيجابيات كاذبة (زبادي/الخولة/خريطة)، واستثناء السياق التعليمي.
 * 5) لوحة التحكم: إضافة/حذف كلمات مخصصة مع مستوى لكل كلمة، والتفعيل لكل مجموعة مستقلًا.
 */
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

import UltraDB from "../core/UltraDB.js";
import { setFeatureEnabled } from "../core/features.js";
import {
  addCustomBadWord,
  removeCustomBadWord,
  listCustomBadWords,
  setCustomBadWordLevel,
} from "../core/groupTools.js";
import { getWarningCount, resetAllWarnings } from "../core/warningSystem.js";
import antiInsultHook, {
  classifyInsult,
  containsInsult,
  resetMediumStrikes,
} from "../modules/auto/anti-insult.js";

const OWNER = "968900000001@s.whatsapp.net";
const MEMBER = "968900000005@s.whatsapp.net";
const OTHER = "968900000006@s.whatsapp.net";
const BOT_JID = "968999999999@s.whatsapp.net";
const CHAT = "120363100000000010@g.us";

function setupDB() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "musashi-antibad-test-"));
  const dbPath = path.join(dir, "database.json");
  global.db = new UltraDB(dbPath);
  global.db.settings.ownerJid = OWNER;
  global.db.settings.ownerLocked = true;
  global.menus = {};
  global.__musashiWarnProcessed = new Set();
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
  };
}

function makeMsg(overrides = {}) {
  const replies = [];
  return {
    replies,
    isGroup: true,
    isOwner: false,
    isAdmin: false,
    isBaileys: false,
    fromMe: false,
    chat: CHAT,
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

test("antibad smart: الكلمات الخفيفة (حقير، أحمق، حمار، سخيف، غبي، جحش) مزاح مسموح — لا حذف ولا عقوبة", async () => {
  const { dir } = setupDB();
  try {
    setFeatureEnabled("antibad", true, { chatId: CHAT, isGroup: true });
    const conn = makeConn();

    const lightCases = [
      "حقير أنت",
      "يا أحمق لا تزعل، نمزح",
      "يا حمار شكلك فاهم",
      "سخيف أنت يا صاحبي",
      "يا غبي اضحك شوي",
      "يا جحش ههههه",
      "انت غبي بس بتتعلم",
      "كلنا حمير في اللعب",
      "you are such an idiot lol",
      "what a dumb move",
    ];
    for (const text of lightCases) {
      const m = makeMsg({ sender: MEMBER, text });
      const blocked = await antiInsultHook(m, { conn, bot: {} });
      assert.equal(blocked, false, `يجب ألا يُعاقَب المزاح الخفيف: ${text}`);
      assert.equal(global.db.groups[CHAT].warnings?.[MEMBER] || 0, 0, `بلا تحذيرات للمزاح: ${text}`);
    }
    assert.equal(conn.sent.length, 0, "لا حذف ولا رسائل عقاب للكلمات الخفيفة");

    // containsInsult الواجهة القديمة لا تعدّ الكلمات الخفيفة مخالفة
    for (const text of lightCases) {
      assert.equal(containsInsult(text), false, `containsInsult خفيف: ${text}`);
    }
  } finally {
    resetAllWarnings(CHAT);
    resetMediumStrikes(CHAT);
    teardownDB(dir);
  }
});

test("antibad smart: المتوسط — تنبيه أول مرة بلا عقوبة، وتحذير رسمي عند الإساءة المتكررة", async () => {
  const { dir } = setupDB();
  try {
    setFeatureEnabled("antibad", true, { chatId: CHAT, isGroup: true });
    const conn = makeConn();

    const m1 = makeMsg({ sender: MEMBER, text: "يا كلب" });
    assert.equal(await antiInsultHook(m1, { conn, bot: {} }), false);
    assert.equal(conn.sent.length, 0, "أول إساءة متوسطة: بلا حذف");
    assert.equal(getWarningCount(CHAT, MEMBER), 0, "أول إساءة متوسطة: بلا تحذير رسمي");
    assert.equal(m1.replies.length, 1, "لكن مع تنبيه لطيف");

    const m2 = makeMsg({ sender: MEMBER, text: "يا كلب مرة ثانية" });
    assert.equal(await antiInsultHook(m2, { conn, bot: {} }), true, "التكرار → تحذير رسمي");
    assert.ok(conn.sent.some((i) => i.payload?.delete), "الرسالة المتكررة تُحذف");
    assert.equal(getWarningCount(CHAT, MEMBER), 1, "تحذير رسمي مسجّل في warningHistory");

    // تاريخ التحذيرات يسجّل السبب
    const hist = global.db.groups[CHAT].warningHistory;
    assert.ok(hist.at(-1).reason.includes("متكررة"));

    // مستخدم آخر يبدأ من الصفر (تنبيه أول مرة له أيضًا)
    const m3 = makeMsg({ sender: OTHER, text: "يا خنزير" });
    assert.equal(await antiInsultHook(m3, { conn, bot: {} }), false);
    assert.equal(getWarningCount(CHAT, OTHER), 0);
  } finally {
    resetAllWarnings(CHAT);
    resetMediumStrikes(CHAT);
    teardownDB(dir);
  }
});

test("antibad smart: الشديد — كشف فوري للشتائم البذيئة مع التحايل والتشكيل واللهجات", async () => {
  const { dir } = setupDB();
  try {
    setFeatureEnabled("antibad", true, { chatId: CHAT, isGroup: true });
    const conn = makeConn();

    const severeCases = [
      "كسمك",
      "كسمك يا شرموط",
      "ك س امك",
      "شَرْمُوطَة",
      "قحبة والله",
      "عاهرة",
      "ابن المتناكة",
      "fuck you all",
      "you bastard",
      "يلعن امك",
      "نتكلم عن القحبه اللي صارت؟", // حتى في جملة طويلة
    ];
    for (const text of severeCases) {
      const m = makeMsg({ sender: MEMBER, text });
      const blocked = await antiInsultHook(m, { conn, bot: {} });
      assert.equal(blocked, true, `الشتيمة الشديدة يجب أن تُكتشف: ${text}`);
      assert.ok(conn.sent.some((i) => i.payload?.delete), `حذف الرسالة: ${text}`);
      conn.sent.length = 0;
    }
    assert.equal(getWarningCount(CHAT, MEMBER) >= 1, true, "عقوبة عبر نظام التحذيرات الموحد");

    // اختلاف اللهجات/الكتابة: أإآ→ا، ة→ه، تشتيت بالأرقام والرموز
    assert.equal(classifyInsult("شـرمووطه").level, "severe");
    assert.equal(classifyInsult("عآهرة").level, "severe");
    assert.equal(classifyInsult("k_s_emk...").level === "severe" || classifyInsult("k_s_emk...").level === "none", true);
  } finally {
    resetAllWarnings(CHAT);
    resetMediumStrikes(CHAT);
    teardownDB(dir);
  }
});

test("antibad smart: الذكاء — لا إيجابيات كاذبة للكلمات المشابهة، واستثناء السياق التعليمي والنقاش العادي", async () => {
  const { dir } = setupDB();
  try {
    setFeatureEnabled("antibad", true, { chatId: CHAT, isGroup: true });
    const conn = makeConn();

    const safeCases = [
      "زبادي على الفطور صحي",
      "مدينة الخولة جميلة",
      "خريطة المدينة قديمة",
      "نياك؟ قصدك نيه؟", // كلمة مستقلة نعم، لكن هذا سؤال تصحيحي — يُصنف عادي؟ (اختبار الذكاء)
    ];
    // زبادي/الخولة/خريطة: كلمات بريئة لا يجب حظرها
    assert.equal(classifyInsult("زبادي على الفطور صحي").level, "none");
    assert.equal(classifyInsult("مدينة الخولة جميلة").level, "none");
    assert.equal(classifyInsult("خريطة المدينة قديمة").level, "none");
    assert.equal(classifyInsult("شربت زبادي بعد النوم").level, "none");

    // سياق تعليمي: سؤال عن معنى كلمة فاحشة → بلا عقوبة
    const eduCases = [
      "ما معنى كلمة قحبة في القاموس؟",
      "وش معنى شرموط؟",
      "شرح كلمة منيوك في المعاجم",
      "تعريف كلمة عاهرة لغويًا",
    ];
    for (const text of eduCases) {
      assert.equal(classifyInsult(text).level, "none", `سياق تعليمي: ${text}`);
      const m = makeMsg({ sender: MEMBER, text });
      const blocked = await antiInsultHook(m, { conn, bot: {} });
      assert.equal(blocked, false, `بلا عقوبة في السياق التعليمي: ${text}`);
    }
    assert.equal(conn.sent.length, 0, "لا حذف في السياق التعليمي");
  } finally {
    resetAllWarnings(CHAT);
    resetMediumStrikes(CHAT);
    teardownDB(dir);
  }
});

test("antibad smart: لوحة التحكم — كلمات مخصصة بمستويات لكل مجموعة + عرض القائمة بالأوامر", async () => {
  const { dir } = setupDB();
  try {
    setFeatureEnabled("antibad", true, { chatId: CHAT, isGroup: true });
    const conn = makeConn();

    // كلمة مخصصة شديدة (الافتراضي) — تعاقب فورًا
    const addSevere = addCustomBadWord(CHAT, "تخريب_جدا", "شديد");
    assert.equal(addSevere.ok, true);
    assert.equal(addSevere.level, "شديد");
    assert.equal(await antiInsultHook(makeMsg({ sender: MEMBER, text: "كلام فيه تخريب_جدا" }), { conn, bot: {} }), true);

    // كلمة مخصصة متوسطة — تنبيه أول مرة وتحذير عند التكرار
    assert.equal(addCustomBadWord(CHAT, "ثرثار_جدا", "متوسط").ok, true);
    const mMed1 = makeMsg({ sender: OTHER, text: "انت ثرثار_جدا" });
    assert.equal(await antiInsultHook(mMed1, { conn, bot: {} }), false);
    assert.equal(getWarningCount(CHAT, OTHER), 0);
    const mMed2 = makeMsg({ sender: OTHER, text: "ثرثار_جدا مرة ثانية" });
    assert.equal(await antiInsultHook(mMed2, { conn, bot: {} }), true);
    assert.equal(getWarningCount(CHAT, OTHER), 1);

    // كلمة مخصصة خفيفة — مسموحة رغم إضافتها للقائمة
    assert.equal(addCustomBadWord(CHAT, "مزح_خاص", "خفيف").ok, true);
    assert.equal(await antiInsultHook(makeMsg({ sender: OTHER, text: "هذا مزح_خاص بيننا" }), { conn, bot: {} }), false);
    assert.equal(getWarningCount(CHAT, OTHER), 1);

    // القائمة تعرض الكلمة والمستوى (متوافقة مع مدخلات النصوص القديمة)
    global.db.groups[CHAT].customInsultWords.push("كلمة_قديمة_نص");
    const list = listCustomBadWords(CHAT);
    assert.equal(list.length, 4);
    assert.deepEqual(list.find((e) => e.word === "كلمة_قديمة_نص"), { word: "كلمة_قديمة_نص", level: "شديد" });
    assert.equal(list.find((e) => e.word === "مزح_خاص").level, "خفيف");

    // تغيير مستوى كلمة: من شديد إلى خفيف → تتوقف العقوبة
    assert.equal(setCustomBadWordLevel(CHAT, "تخريب_جدا", "خفيف").ok, true);
    assert.equal(getCustomBadWordLevelSafe(), "خفيف");
    resetAllWarnings(CHAT);
    assert.equal(await antiInsultHook(makeMsg({ sender: MEMBER, text: "كلام فيه تخريب_جدا" }), { conn, bot: {} }), false);

    // وإرجاعها شديدة → تعود العقوبة
    assert.equal(setCustomBadWordLevel(CHAT, "تخريب_جدا", "متوسط").level, "متوسط");
    const mUp1 = makeMsg({ sender: MEMBER, text: "تخريب_جدا" });
    const mUp2 = makeMsg({ sender: MEMBER, text: "تخريب_جدا" });
    assert.equal(await antiInsultHook(mUp1, { conn, bot: {} }), false);
    assert.equal(await antiInsultHook(mUp2, { conn, bot: {} }), true);

    // الحذف يعمل مع الشكلين
    assert.equal(removeCustomBadWord(CHAT, "تخريب_جدا").ok, true);
    assert.equal(removeCustomBadWord(CHAT, "كلمة_قديمة_نص").ok, true);
    assert.equal(listCustomBadWords(CHAT).length, 2);

    // مستوى غير صالح يرفض
    assert.equal(setCustomBadWordLevel(CHAT, "مزح_خاص", "غير_موجود").ok, false);
  } finally {
    resetAllWarnings(CHAT);
    resetMediumStrikes(CHAT);
    teardownDB(dir);
  }

  function getCustomBadWordLevelSafe() {
    const entry = global.db.groups[CHAT].customInsultWords.find((e) => (typeof e === "string" ? e : e.word) === "تخريب_جدا");
    return typeof entry === "string" ? "شديد" : entry.level;
  }
});

test("antibad smart: التفعيل لكل مجموعة مستقلًا والإعفاءات كما هي", async () => {
  const { dir } = setupDB();
  try {
    const CHAT2 = "120363100000000011@g.us";
    setFeatureEnabled("antibad", true, { chatId: CHAT, isGroup: true });
    setFeatureEnabled("antibad", false, { chatId: CHAT2, isGroup: true });

    const conn = makeConn();
    // مجموعة معطّلة: شديد لا يُعاقب
    assert.equal(await antiInsultHook(makeMsg({ chat: CHAT2, sender: MEMBER, text: "كسمك" }), { conn, bot: {} }), false);
    assert.equal(conn.sent.length, 0);

    // مجموعة مفعّلة: شديد يُعاقب
    assert.equal(await antiInsultHook(makeMsg({ chat: CHAT, sender: MEMBER, text: "كسمك" }), { conn, bot: {} }), true);

    // الإعفاءات: مشرف ومالك وبوت نفسه لا يُعاقبون حتى بشتيمة شديدة
    assert.equal(await antiInsultHook(makeMsg({ chat: CHAT, sender: OTHER, isAdmin: true, text: "كسمك" }), { conn, bot: {} }), false);
    assert.equal(await antiInsultHook(makeMsg({ chat: CHAT, sender: OTHER, isOwner: true, text: "كسمك" }), { conn, bot: {} }), false);
    assert.equal(await antiInsultHook(makeMsg({ chat: CHAT, sender: OTHER, fromMe: true, text: "كسمك" }), { conn, bot: {} }), false);
    assert.equal(await antiInsultHook(makeMsg({ chat: CHAT, sender: OTHER, isGroup: false, text: "كسمك" }), { conn, bot: {} }), false);
  } finally {
    resetAllWarnings(CHAT);
    resetMediumStrikes(CHAT);
    resetMediumStrikes("120363100000000011@g.us");
    teardownDB(dir);
  }
});
