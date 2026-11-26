/**
 * 🔱 MUSASHI BOT · test/command-audit.test.js
 * اختبارات التدقيق الشامل والقبول النهائي:
 * 1) منع النجاح إذا كان هناك أمر معلن غير قابل للتحميل أو استيراد محلي مكسور أو اعتمادية غير مسجلة.
 * 2) كشف أي أمر بدون معالج تنفيذي فعلي أو usage ميّت غير موجود في handler.command.
 * 3) كشف الأوامر غير الظاهرة في قائمة .اوامر أو المفتقدة للشرح الشفاف في commandDocs.
 * 4) كشف تعارض الأسماء والصلاحيات (المالك، المشرف، العضو، الخاص، المجموعة، البوت الفرعي).
 * 5) اختبار جميع الإصلاحات والميزات الجديدة المستلهمة من GitHub + لوحة التحكم الآمنة + منع تكرار الرسائل + استمرار البيانات.
 */
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { pathToFileURL } from "node:url";

import UltraDB from "../core/UltraDB.js";
import { CATEGORIES } from "../modules/system/menu.js";
import { getCommandDoc } from "../core/commandDocs.js";
import { normalizeArabic } from "../core/normalizeArabic.js";
import { setFeatureEnabled } from "../core/features.js";
import { recordCommandError, getRecentErrors, clearRecentErrors } from "../core/analytics.js";
import { clearMessageDedup } from "../core/messageDedup.js";
import dedupHook from "../modules/auto/00-dedup.js";
import autoReplyHook from "../modules/auto/auto-replies.js";
import antiInsultHook from "../modules/auto/anti-insult.js";
import { checkAiRateLimit, clearAiRateLimits, MAX_MEMORY_PER_USER } from "../lib/aiMemory.js";
import {
  clearAutoReplyCooldowns,
  clearScheduledTimers,
  restoreScheduledMessages,
} from "../core/groupTools.js";
import { createDashboardServer, buildSafeDashboardSnapshot } from "../core/webDashboard.js";

import hidetagHandler from "../modules/admin/h.js";
import res2Handler from "../modules/admin/res2.js";
import errorsHandler from "../modules/owner/errors.js";
import cleanHandler from "../modules/owner/clean.js";
import assistantHandler from "../modules/ai/assistant.js";
import diagnoseHandler from "../modules/system/diagnose.js";
import helpHandler from "../modules/system/help.js";
import groupToolsHandler from "../modules/group/group_tools.js";
import wordChainHandler from "../modules/games/word_chain.js";
import tournamentHandler from "../modules/games/tournament.js";
import viewOnceHandler from "../modules/tools/viewonce_and_fetch.js";
import { restorePendingReminders, parseReminderInput } from "../modules/tools/daily_utilities.js";

const ROOT = path.resolve(process.cwd());
const MODULES_DIR = path.join(ROOT, "modules");
const PKG = JSON.parse(fs.readFileSync(path.join(ROOT, "package.json"), "utf8"));
const DECLARED_DEPS = new Set([
  ...Object.keys(PKG.dependencies || {}),
  ...Object.keys(PKG.optionalDependencies || {}),
  ...Object.keys(PKG.devDependencies || {}),
]);
const NODE_BUILTINS = new Set([
  "fs", "path", "os", "url", "http", "https", "crypto", "stream", "events", "util",
  "child_process", "buffer", "querystring", "zlib", "net", "tls", "dns", "timers", "assert",
]);

function walkJs(dir, out = []) {
  for (const ent of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, ent.name);
    if (ent.isDirectory()) walkJs(full, out);
    else if (ent.isFile() && ent.name.endsWith(".js")) out.push(full);
  }
  return out;
}

function makeTempDB() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "musashi-audit-t-"));
  const dbPath = path.join(dir, "database.json");
  global.db = new UltraDB(dbPath);
  clearMessageDedup();
  clearAutoReplyCooldowns();
  clearScheduledTimers();
  clearAiRateLimits();
  return { dir, dbPath };
}

function rmTempDB(dir) {
  try { global.db?.flushSync?.(); } catch {}
  clearScheduledTimers();
  try { fs.rmSync(dir, { recursive: true, force: true }); } catch {}
}

test("A1) Every command module has valid local imports, declared npm deps, executable handler & no dead usage", async () => {
  const files = walkJs(MODULES_DIR).sort();
  const validCats = new Set(CATEGORIES.flatMap((c) => [c.key, ...c.aliases]));
  const seenCmds = new Map();
  let loadedCount = 0;

  for (const full of files) {
    const rel = path.relative(ROOT, full).replaceAll("\\", "/");
    const isAuto = rel.startsWith("modules/auto/");
    const src = fs.readFileSync(full, "utf8");

    // 1) التحقق من صحة جميع الاستيرادات المحلية ومن تسجيل جميع الحزم الخارجية في package.json
    for (const m of src.matchAll(/(?:import|from)\s*\(?["']([^"']+)["']/g)) {
      const imp = m[1];
      if (imp.startsWith("node:") || imp.startsWith("#")) continue;
      if (imp.startsWith(".")) {
        const clean = imp.split("?")[0].split("#")[0];
        const target = path.resolve(path.dirname(full), clean);
        const ok =
          fs.existsSync(target) ||
          fs.existsSync(target + ".js") ||
          fs.existsSync(path.join(target, "index.js"));
        assert.ok(ok, `استيراد محلي مكسور في ${rel}: ${imp}`);
      } else {
        const pkgName = imp.startsWith("@") ? imp.split("/").slice(0, 2).join("/") : imp.split("/")[0];
        if (!NODE_BUILTINS.has(pkgName)) {
          assert.ok(DECLARED_DEPS.has(pkgName), `حزمة خارجية غير مسجلة في package.json داخل ${rel}: ${pkgName}`);
        }
      }
    }

    // 2) محاولة التحميل الفعلي للوحدة (يُسمح فقط بعدم تثبيت حزم package.json في بيئة بدون node_modules)
    let mod;
    try {
      mod = await import(pathToFileURL(full).href);
      loadedCount++;
    } catch (err) {
      const msg = String(err?.message || err);
      const missingPkg = msg.match(/Cannot find package '([^']+)'/)?.[1];
      assert.ok(
        missingPkg && DECLARED_DEPS.has(missingPkg),
        `فشل تحميل الوحدة ${rel} بسبب غير متوقع: ${msg}`
      );
      continue;
    }

    const h = mod.default;
    const fn = typeof h === "function" ? h : typeof h?.execute === "function" ? h.execute : null;
    assert.ok(fn, `الوحدة ${rel} لا تملك معالجاً تنفيذياً فعلياً!`);

    const isBeforeHookOnly = isAuto || (typeof h === "function" && h.name === "before" && !h.command);
    if (isBeforeHookOnly) continue;

    // 3) يجب أن تملك كل وحدة أوامر قائمة command غير فارغة وأسماء عربية 100% دون تكرار
    const cmds = Array.isArray(h.command) ? h.command.map(String).filter(Boolean) : [];
    assert.ok(cmds.length > 0, `الوحدة ${rel} بدون مصفوفة command!`);

    const normCmdSet = new Set();
    for (const c of cmds) {
      assert.equal(/[a-z]/i.test(c), false, `أمر غير عربي .${c} في ${rel}`);
      const nc = normalizeArabic(c);
      normCmdSet.add(nc);
      if (seenCmds.has(nc) && seenCmds.get(nc) !== rel) {
        assert.fail(`تعارض أو تكرار الأمر .${c} بين ${seenCmds.get(nc)} و ${rel}`);
      }
      seenCmds.set(nc, rel);
    }

    // 4) التحقق من الظهور في قائمة .اوامر (فئة صالحة في CATEGORIES) ومن عدم وجود usage ميّت بلا أمر
    const cat = String(h.category || "").toLowerCase();
    assert.ok(validCats.has(cat), `فئة غير معروفة "${cat}" في ${rel} — لن تظهر بشكل صحيح في .اوامر`);

    const usages = Array.isArray(h.usage) ? h.usage.map(String).filter(Boolean) : [];
    assert.ok(usages.length > 0, `الوحدة ${rel} بدون usage للعرض في .اوامر`);
    for (const u of usages) {
      const word = u.trim().split(/[\s/]+/)[0].replace(/^[./!#]+/, "");
      assert.ok(
        normCmdSet.has(normalizeArabic(word)),
        `أمر معلن في usage (.${word}) داخل ${rel} غير موجود في handler.command!`
      );
      const doc = getCommandDoc(word);
      assert.ok(
        doc && !doc.startsWith("تنفيذ أمر"),
        `الأمر .${word} (${rel}) يفتقد الشرح الشفاف في core/commandDocs.js`
      );
    }

    // 5) فحص صلاحيات أوامر المالك الحساسة (منع التعارض وحماية البوت الفرعي)
    if (rel.startsWith("modules/owner/")) {
      const hasOwnerGuard = Boolean(h.owner) || /isOwner|isInstanceOwner|isDeveloper/.test(src);
      assert.ok(hasOwnerGuard, `ملف مالك بدون حماية صلاحيات المالك: ${rel}`);
    }
  }

  assert.ok(loadedCount >= 150, `عدد الوحدات المحملة فعلياً أقل من المتوقع: ${loadedCount}`);
});

test("A2) Fixed broken commands work cleanly at runtime (.مخفي, .ذاكرة, .اقبل_الطلبات, .الايرورات, .افتحها, .تنظيف)", async () => {
  const { dir } = makeTempDB();
  try {
    const sent = [];
    const replies = [];
    const conn = {
      user: { id: "96877843313:1@s.whatsapp.net" },
      async sendMessage(jid, payload, opts) { sent.push({ jid, payload, opts }); return { key: { id: `s-${sent.length}` } }; },
      async groupMetadata() {
        return {
          id: "g@g.us",
          subject: "دوجو الاختبار",
          participants: [
            { id: "968111@s.whatsapp.net", admin: "admin" },
            { id: "968222@s.whatsapp.net", admin: null },
          ],
        };
      },
      async groupRequestParticipantsList() { return [{ jid: "968333@s.whatsapp.net" }]; },
      async groupRequestParticipantsUpdate() { return [{ status: "200" }]; },
    };
    const mk = (extra = {}) => ({
      chat: "g@g.us",
      sender: "968111@s.whatsapp.net",
      isGroup: true,
      isAdmin: true,
      isOwner: true,
      text: "",
      quoted: null,
      mentionedJid: [],
      async react() {},
      async reply(t) { replies.push(String(t)); },
      ...extra,
    });

    // 1) .مخفي لم يعد ينهار بسبب images.random() ويرسل mentions لجميع الأعضاء
    await hidetagHandler(mk(), { conn, bot: { config: { info: { images: ["https://x.test/1.jpg"] } } }, text: "إعلان مهم" });
    assert.equal(sent.at(-1).payload.text, "إعلان مهم");
    assert.equal(sent.at(-1).payload.mentions.length, 2);

    // 2) .ذاكرة لم يعد ينهار بـ ReferenceError: MAX_MEMORY_PER_USER
    assert.ok(MAX_MEMORY_PER_USER >= 5);
    await assistantHandler(mk(), { conn, bot: {}, command: "ذاكرة", text: "", args: [] });
    assert.match(replies.at(-1), /الحد الأقصى:/u);

    // 3) .اقبل_الطلبات يعمل فعلياً ويُحجب عن البوت الفرعي بدون تصريح
    assert.equal(res2Handler.command.includes("اقبل_الطلبات"), true);
    assert.equal(res2Handler.noSub, true);
    await res2Handler(mk({ isOwner: false }), { conn, bot: { isSubBot: true }, text: "" });
    assert.match(replies.at(-1), /البوت الفرعي/u);
    await res2Handler(mk(), { conn, bot: { isSubBot: false }, text: "" });
    assert.match(replies.at(-1), /تم قبول \*1\* طلب/u);

    // 4) .الايرورات يعرض الأخطاء المنقّاة بلا أسرار ولا ينهار عند غياب bot.errors
    clearRecentErrors();
    recordCommandError({ command: "اختبار", file: "test.js", error: "Bearer secret_token_12345 failed" });
    await errorsHandler(mk(), { bot: {} });
    assert.match(replies.at(-1), /REDACTED/u);
    assert.doesNotMatch(replies.at(-1), /secret_token_12345/u);
    assert.equal(errorsHandler.noSub, true);
    assert.equal(cleanHandler.noSub, true);

    // 5) .افتحها بدون رد يعيد رسالة إرشادية واضحة دون خطأ
    await viewOnceHandler(mk(), { conn, text: "", command: "افتحها" });
    assert.match(replies.at(-1), /ردّ على رسالة العرض لمرة واحدة/u);
  } finally {
    rmTempDB(dir);
  }
});

test("A2b) Diagnostics protect operational details and expose only a safe recent-error count", async () => {
  const { dir } = makeTempDB();
  try {
    const chat = "diagnostics@g.us";
    const primary = "primary@g.us";
    global.db.settings.receptionMainGroupJid = primary;
    global.db.groups[chat] = {
      receptionEnabled: true,
      receptionPending: { one: { userJid: "968111@s.whatsapp.net" } },
      receptionRegistrations: { "968222@s.whatsapp.net": { nickname: "اختبار" } },
    };
    recordCommandError({ command: "اختبار", file: "test.js", error: "Bearer secret_token_12345 failed" });

    const replies = [];
    const conn = { user: { id: "bot@s.whatsapp.net" } };
    const mk = (extra = {}) => ({
      chat,
      isGroup: true,
      isOwner: false,
      isAdmin: false,
      async reply(text) { replies.push(String(text)); },
      ...extra,
    });

    await diagnoseHandler(mk(), { command: "تشخيص", conn });
    assert.match(replies.at(-1), /مالك البوت فقط/u);
    assert.doesNotMatch(replies.at(-1), /primary@g\.us|secret_token_12345/u);

    await diagnoseHandler(mk(), { command: "تشخيص_الاستقبال", conn });
    assert.match(replies.at(-1), /لمشرفي المجموعة فقط/u);

    await diagnoseHandler(mk({ isAdmin: true }), { command: "تشخيص_الاستقبال", conn });
    assert.match(replies.at(-1), /المجموعة الأساسية: لا/u);
    assert.doesNotMatch(replies.at(-1), /primary@g\.us/u);

    await diagnoseHandler(mk({ isOwner: true }), { command: "تشخيص", conn });
    assert.match(replies.at(-1), /الأخطاء المسجّلة مؤخرًا: 1/u);
    assert.doesNotMatch(replies.at(-1), /secret_token_12345|Bearer/u);
  } finally {
    rmTempDB(dir);
  }
});

test("A3) GitHub-inspired features: command search, group notes, auto-replies, polls, custom bad words, scheduled messages, word chain & tournaments + restart persistence", async () => {
  const { dir, dbPath } = makeTempDB();
  try {
    const chat = "gh-features@g.us";
    const admin = "968100001@s.whatsapp.net";
    const member = "968100002@s.whatsapp.net";
    const sent = [];
    const replies = [];
    const conn = {
      async sendMessage(jid, payload) { sent.push({ jid, payload }); return { key: { id: `m-${sent.length}` } }; },
      async groupMetadata() {
        return {
          id: chat,
          participants: [
            { id: admin, admin: "admin" },
            { id: member, admin: null },
          ],
        };
      },
    };
    const mk = (sender, isAdmin, extra = {}) => ({
      chat,
      sender,
      isGroup: true,
      isAdmin,
      isOwner: false,
      text: "",
      body: "",
      quoted: null,
      mentionedJid: [],
      key: { id: `id-${Math.random().toString(36).slice(2)}` },
      async reply(t) { replies.push(String(t)); },
      ...extra,
    });

    // 1) .بحث_امر (Al-Jin + Senku XMD)
    await helpHandler(mk(member, false), {
      command: "بحث_امر",
      args: ["ملصق"],
      prefix: ".",
      bot: {
        getAllCommands: () => [
          { command: ["ملصق"], category: "sticker", desc: "تحويل صورة إلى ملصق" },
          { command: ["ساموراي"], category: "samurai", desc: "بطاقة الساموراي" },
        ],
      },
    });
    assert.match(replies.at(-1), /\.ملصق/u);

    // 2) ملاحظات المجموعة (DANUWA-MD): منع العضو العادي من الحفظ + سماح المشرف + عرض للجميع
    await groupToolsHandler(mk(member, false), { conn, command: "حفظ_ملاحظة", text: "القوانين | الاحترام" });
    assert.match(replies.at(-1), /لمشرفي المجموعة فقط/u);
    await groupToolsHandler(mk(admin, true), { conn, command: "حفظ_ملاحظة", text: "القوانين | الاحترام واجب" });
    assert.match(replies.at(-1), /تم حفظ الملاحظة/u);
    await groupToolsHandler(mk(member, false), { conn, command: "ملاحظة", text: "القوانين" });
    assert.match(replies.at(-1), /الاحترام واجب/u);

    // 3) الردود التلقائية (Senku + Seaavey) + تبريد منع التكرار
    await groupToolsHandler(mk(admin, true), { conn, command: "اضف_رد", text: "السلام | وعليكم السلام 🌹" });
    setFeatureEnabled("autoreplies", true, { chatId: chat, isGroup: true });
    const ar1 = await autoReplyHook(mk(member, false, { text: "السلام" }), { bot: {} });
    assert.equal(ar1, true);
    assert.match(replies.at(-1), /وعليكم السلام/u);
    const arSpam = await autoReplyHook(mk(member, false, { text: "السلام" }), { bot: {} });
    assert.equal(arSpam, false); // تبريد 8 ثوانٍ

    // 4) الاستطلاعات والتصويت
    await groupToolsHandler(mk(member, false), { conn, command: "استطلاع", text: "أفضل أنمي؟ | ون بيس | ناروتو" });
    assert.match(replies.at(-1), /أفضل أنمي؟/u);
    await groupToolsHandler(mk(member, false), { conn, command: "تصويت_استطلاع", text: "1" });
    assert.match(replies.at(-1), /ون بيس/u);
    await groupToolsHandler(mk(admin, true), { conn, command: "اغلاق_استطلاع", text: "" });
    assert.match(replies.at(-1), /100%/u);

    // 5) الكلمات الممنوعة المخصصة متصلة فعلياً بـ anti-insult.js دون محرك ثانٍ
    await groupToolsHandler(mk(admin, true), { conn, command: "اضف_كلمة_ممنوعة", text: "تخريب_اختبار" });
    setFeatureEnabled("antibad", true, { chatId: chat, isGroup: true });
    const blockedCustom = await antiInsultHook(mk(member, false, { text: "كلام فيه تخريب_اختبار" }), { conn, bot: {} });
    assert.equal(blockedCustom, true);

    // 6) منشن المشرفين فقط (Senku XMD tagadmin)
    await groupToolsHandler(mk(member, false), { conn, command: "منشن_مشرفين", text: "محتاج مساعدة" });
    assert.deepEqual(sent.at(-1).payload.mentions, [admin]);

    // 7) جدولة رسالة مجموعة + استمرارها بعد إعادة التشغيل في UltraDB + التذكيرات في UltraDB
    await groupToolsHandler(mk(admin, true), { conn, command: "جدولة_رسالة", text: "10د | موعد المسابقة" });
    assert.equal(global.db.scheduledMessages.length, 1);

    const parsedRem = parseReminderInput("5د شرب الماء");
    assert.ok(parsedRem && parsedRem.ms === 300_000);
    global.db.reminders.push({ id: "rem1", chat, sender: member, message: "شرب الماء", dueAt: Date.now() + 300_000 });

    // 8) البطولة الجماعية + استمرارها بعد إعادة التشغيل + تتويج البطل بجوائز موحّدة
    await tournamentHandler(mk(admin, true), { conn, args: ["انشاء", "كأس الساموراي"] });
    await tournamentHandler(mk(member, false), { conn, args: ["انضمام"] });
    await tournamentHandler(mk(admin, true), { conn, args: ["بدء"] });

    // محاكاة إعادة تشغيل البوت بفتح مثيل UltraDB جديد تماماً
    global.db.flushSync();
    clearScheduledTimers();
    global.db = new UltraDB(dbPath);

    assert.equal(restoreScheduledMessages(conn), 1);
    restorePendingReminders(conn);
    assert.equal(global.db.groups[chat].notes[normalizeArabic("القوانين")].content, "الاحترام واجب");

    // استكمال البطولة بعد إعادة التشغيل وتتويج الفائز
    const xpBefore = Number(global.db.users[member]?.xp || 0);
    await tournamentHandler(mk(admin, true, { mentionedJid: [member] }), { conn, args: ["فوز"] });
    assert.equal(global.db.users[member].xp - xpBefore, 450);
    assert.ok(global.db.users[member].samurai.achievements.includes("tournament_champion"));

    // 9) لعبة سلسلة الكلمات الجماعية (Seaavey Bot)
    await wordChainHandler(mk(admin, true), { conn, text: "" });
    const wc = global.wordChainGames[chat];
    assert.ok(wc);
    const nextWord = `${wc.expectedLetter}اموراي`;
    const okMove = await wordChainHandler.before(mk(member, false, { text: nextWord }), { conn });
    assert.equal(okMove, true);
    clearTimeout(global.wordChainGames[chat]?.timer);
    delete global.wordChainGames[chat];
  } finally {
    rmTempDB(dir);
  }
});

test("A4) Stability & Security: message dedup, AI rate limit, and Optional Secure Web Dashboard (auth + no secret leak)", async () => {
  const { dir } = makeTempDB();
  try {
    // 1) منع معالجة نفس الرسالة أكثر من مرة
    const m1 = { chat: "c@g.us", key: { id: "DUP-MSG-001" } };
    assert.equal(await dedupHook(m1), false);
    const m2 = { chat: "c@g.us", key: { id: "DUP-MSG-001" } };
    assert.equal(await dedupHook(m2), true);

    // 2) حدود استخدام الذكاء الاصطناعي ومنع الرد المتكرر على الرسالة نفسها
    const r1 = checkAiRateLimit({ userId: "u@s.whatsapp.net", chatId: "c@g.us", isGroup: true, msgId: "AI-1" });
    assert.equal(r1.allowed, true);
    const rDup = checkAiRateLimit({ userId: "u@s.whatsapp.net", chatId: "c@g.us", isGroup: true, msgId: "AI-1" });
    assert.equal(rDup.allowed, false);
    assert.equal(rDup.duplicate, true);

    // 3) لوحة تحكم الويب الاختيارية الآمنة (ChisatoBOT inspired — built-in node:http, zero secrets)
    const server = createDashboardServer({
      password: "StrongMusashiPassword2026!",
      secret: "unit-test-hmac-secret",
      bot: { getAllCommands: () => [{ command: ["اوامر"] }] },
    });

    await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
    const { port } = server.address();
    const base = `http://127.0.0.1:${port}`;

    try {
      // بدون تسجيل دخول: /api/stats يرفض بـ 401
      const unauth = await fetch(`${base}/api/stats`);
      assert.equal(unauth.status, 401);

      // كلمة مرور خاطئة: 401
      const badLogin = await fetch(`${base}/login`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ password: "wrong" }),
      });
      assert.equal(badLogin.status, 401);

      // تسجيل دخول صحيح يمنح كوكي HttpOnly موقّع
      const goodLogin = await fetch(`${base}/login`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ password: "StrongMusashiPassword2026!" }),
      });
      assert.equal(goodLogin.status, 200);
      const cookie = goodLogin.headers.get("set-cookie");
      assert.match(cookie, /HttpOnly/i);
      assert.match(cookie, /SameSite=Strict/i);

      // قراءة /api/stats بالجلسة الموقعة + التحقق من عدم تسريب أي مفاتيح سرية
      const statsRes = await fetch(`${base}/api/stats`, { headers: { Cookie: cookie.split(";")[0] } });
      assert.equal(statsRes.status, 200);
      const statsJson = await statsRes.json();
      assert.equal(statsJson.ok, true);
      assert.equal(statsJson.data.loadedCommands, 1);
      const serialized = JSON.stringify(statsJson);
      assert.equal(serialized.includes("BOT_PHONE_NUMBER"), false);
      assert.equal(serialized.includes("StrongMusashiPassword2026"), false);

      // تأكد من عمل buildSafeDashboardSnapshot بشكل مستقل
      assert.ok(buildSafeDashboardSnapshot().ramRssMB > 0);
    } finally {
      await new Promise((resolve) => server.close(resolve));
    }
  } finally {
    rmTempDB(dir);
  }
});
