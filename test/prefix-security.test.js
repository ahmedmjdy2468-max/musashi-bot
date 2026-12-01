/**
 * 🔐 MUSASHI BOT · test/prefix-security.test.js
 * MUSASHI V6 — Command Prefix & Sub-Bot Security:
 * - البادئة الرسمية والوحيدة "." — لا أوامر بـ "? ! # /" ولا من رسائل عادية.
 * - عزل البوتات الفرعية: رفض أوامر النظام في طبقة التنفيذ + سجل أمني لكل رفض.
 * - مساحات بيانات معزولة: كتابة بوت فرعي لا تمس قاعدة بيانات البوت الأساسي.
 */
import test from "node:test";
import assert from "node:assert/strict";

import {
  parseFlexibleCommand,
  extractCommandCandidates,
  DEFAULT_PREFIXES,
} from "../core/normalizeArabic.js";
import { withPrimaryGuard, isSubBotContext, PRIMARY_ONLY_MESSAGE } from "../core/primaryGuard.js";
import { recordSecurityEvent, getSecurityEvents } from "../core/securityLog.js";
import { isPrimaryBotOwner } from "../core/config.js";
import {
  resolveBotScope,
  isUnscopedSubBot,
  getScopedGroupsMap,
  getScopedGroup,
  getScopedSettings,
} from "../core/botScope.js";
import restartHandler from "../modules/owner/restart.js";
import backupHandler from "../modules/owner/backup.js";
import addOwnerHandler from "../modules/owner/add_owner.js";
import subGuard from "../modules/auto/00-sub-guard.js";

const CHAT = "120363077777777777@g.us";
const OWNER = "966500000101@s.whatsapp.net";
const SUB_OWNER = "966500000102@s.whatsapp.net";
const MEMBER = "966500000103@s.whatsapp.net";

function setupDb() {
  global.db = {
    users: {},
    groups: {},
    settings: { ownerJid: OWNER },
    subConfigs: { sub1: { ownerLid: "966500000102" } },
    subBotSpaces: {},
    securityLogs: [],
    touch: () => {},
    flushSync: () => {},
  };
}

function makeM({ sender = MEMBER, chat = CHAT, body = "" } = {}) {
  const replies = [];
  const reactions = [];
  return {
    sender,
    chat,
    body,
    text: body,
    replies,
    reactions,
    reply: async (t) => {
      replies.push(String(t));
      return { key: { id: "r" } };
    },
    react: async (r) => {
      reactions.push(r);
      return { key: { id: "x" } };
    },
  };
}

/* ══════════════ 1) بادئة الأوامر — النقطة الوحيدة ══════════════ */

test("P1) الأوامر بالبادئة النقطية تعمل: .help و.منيو و.تفعيل", () => {
  setupDb();
  for (const raw of [".help", ".منيو", ".تفعيل", ".الرحمة", ".تسجيل مشرف @user"]) {
    const parsed = parseFlexibleCommand(raw);
    assert.ok(parsed, `${raw} يجب أن يُحلَّل كأمر`);
    assert.equal(parsed.prefix, ".");
  }
  assert.equal(parseFlexibleCommand(".منيو").command, "منيو");
  assert.equal(parseFlexibleCommand(".تفعيل.").command, "تفعيل", "الترقيم اللاحق يُساق بشرط النقطة الافتتاحية");
  assert.equal(DEFAULT_PREFIXES.length, 1);
  assert.equal(DEFAULT_PREFIXES[0], ".");
});

test("P2) الرسائل التي تبدأ بـ ? أو ! أو # أو / ليست أوامر", () => {
  setupDb();
  for (const raw of ["?help", "!help", "#help", "/help", "?منيو", "!منيو", "#منيو", "/منيو", "؟مساعدة"]) {
    assert.equal(parseFlexibleCommand(raw), null, `${raw} يجب ألا يُحلَّل كأمر`);
  }
});

test("P3) علامات الترقيم داخل الرسائل العادية لا تشغّل أوامر (منيو. / help! / كيف حالك؟)", () => {
  setupDb();
  for (const raw of ["منيو.", "help!", "كيف حالك؟", "ما رأيك؟.", "سؤال: منيو؟", "شكراً..."]) {
    assert.equal(parseFlexibleCommand(raw), null, `${raw} رسالة عادية وليست أمراً`);
  }
});

test("P4) لا يستجيب البوت لذكر اسم الأمر في محادثة عادية", () => {
  setupDb();
  for (const raw of ["كيف أستخدم المنيو", "هل يوجد أمر تفعيل هنا", "shell هو أمر خطير", "من فضلك اشرح eval"]) {
    assert.equal(parseFlexibleCommand(raw), null, `${raw} ذكر عادي وليس أمراً`);
  }
});

test("P5) البادئة مفروضة على مستوى المصدر حتى لو مرّرت بادئات مخصصة (بوت فرعي أو إعدادات)", () => {
  setupDb();
  for (const custom of [["!"], ["/"], ["#", "?", "."], "!"]) {
    assert.equal(parseFlexibleCommand("!x", custom), null, `بادئة ${JSON.stringify(custom)} لا تعمل`);
    assert.equal(parseFlexibleCommand("/x", custom), null);
    assert.equal(parseFlexibleCommand("#x", custom), null);
    const ok = parseFlexibleCommand(".x", custom);
    assert.ok(ok, "النقطة تعمل دائماً");
    assert.equal(ok.prefix, ".");
  }
});

test("P6) الأوامر متعددة الكلمات تعمل كما هي بعد إصلاح البادئة (لا تغيير في الأسماء)", () => {
  setupDb();
  const parsed = parseFlexibleCommand(".تسجيل مشرف @user");
  const cands = extractCommandCandidates(parsed);
  assert.ok(cands.some((c) => c.command === "تسجيل_مشرف" && c.args[0] === "@user"));
  const parsed2 = parseFlexibleCommand(".إضافة قانون احترام الأعضاء");
  const cands2 = extractCommandCandidates(parsed2);
  assert.ok(cands2.some((c) => c.command === "اضافه_قانون"));
});

/* ══════════════ 2) عزل البوتات الفرعية — طبقة التنفيذ ══════════════ */

test("S1) أمر إعادة التشغيل مرفوض في طبقة التنفيذ للبوت الفرعي ويُسجَّل أمنياً", async () => {
  setupDb();
  const m = makeM({ sender: SUB_OWNER, body: ".رسرتارت" });
  const conn = { msgUrl: async () => { throw new Error("يجب ألا يُنفَّذ إعادة التشغيل!"); } };
  const bot = { isSubBot: true, subId: "sub1", restart: () => { throw new Error("restart ممنوع!"); } };
  await restartHandler(m, { conn, bot });
  assert.equal(m.replies.length, 1, "يُرسل رفضاً بديلاً");
  assert.match(m.replies[0], /للبوت الأساسي/);
  assert.equal(restartHandler.noSub, true, "خاصية noSub محفوظة على المعالج المُغلَّف");
  assert.ok(Array.isArray(restartHandler.command) && restartHandler.command.length >= 1, "أسماء الأوامر محفوظة");
  const restartName = restartHandler.command[0];
  assert.equal(parseFlexibleCommand(`.${restartName}`).command, restartName.replace(/-/g, "_"), "الأمر يُستدعى بالنقطة كما هو");
  const events = getSecurityEvents({ chatId: CHAT });
  assert.ok(
    events.some((e) => e.type === "sub_bot_privilege_escalation" && e.reason === "restart" && e.action === "block"),
    "المحاولة مسجلة في السجل الأمني"
  );
});

test("S2) أمر النسخ الاحتياطي (استخراج الكود والملفات) مرفوض للبوت الفرعي ويُسجَّل", async () => {
  setupDb();
  const m = makeM({ sender: SUB_OWNER });
  await backupHandler(m, { bot: { isSubBot: true, subId: "sub1" } });
  assert.match(m.replies[0], /للبوت الأساسي/);
  const events = getSecurityEvents({ chatId: CHAT });
  assert.ok(events.some((e) => e.type === "sub_bot_privilege_escalation" && e.reason === "backup"));
});

test("S3) منح الصلاحيات (إضافة مالك) مرفوض للبوت الفرعي — لا يمنح نفسه صلاحيات", async () => {
  setupDb();
  const m = makeM({ sender: SUB_OWNER });
  await addOwnerHandler(m, { args: [MEMBER], bot: { isSubBot: true, subId: "sub1" } });
  assert.match(m.replies[0], /للبوت الأساسي/);
  const events = getSecurityEvents({ chatId: CHAT });
  assert.ok(events.some((e) => e.type === "sub_bot_privilege_escalation" && e.reason === "add_owner"));
  assert.equal(global.db.settings.owners?.length || 0, 0, "لم يُضَف أي مالك");
});

test("S4) الحاجز المركزي (00-sub-guard) يحجب أوامر noSub للبوت الفرعي قبل الموزّع", async () => {
  setupDb();
  const fakeBot = {
    isSubBot: true,
    subId: "sub1",
    findCommand: (cmd) => ({ noSub: true, command: [cmd] }),
  };
  const m = makeM({ sender: MEMBER, body: ".شل ls -la" });
  const handled = await subGuard(m, { bot: fakeBot, isSubBot: true }, fakeBot);
  assert.equal(handled, true, "الأمر محجوب قبل الوصول للموزّع");
  assert.match(m.replies[0], /للبوت الأساسي/);
  const events = getSecurityEvents({ chatId: CHAT });
  assert.ok(events.some((e) => e.type === "sub_bot_privilege_escalation" && /noSub:/.test(e.reason)));
});

test("S5) الحاجز المركزي لا يمس البوت الأساسي ولا الرسائل العادية ولا أوامر ? بلا نقطة", async () => {
  setupDb();
  const fakeBot = {
    isSubBot: false,
    findCommand: (cmd) => ({ noSub: true, command: [cmd] }),
  };
  const subBot = { isSubBot: true, subId: "sub1", findCommand: (cmd) => ({ noSub: true, command: [cmd] }) };

  assert.equal(await subGuard(makeM({ body: ".شل ls" }), { bot: fakeBot, isSubBot: false }, fakeBot), false);
  assert.equal(await subGuard(makeM({ body: "مرحبا كيف حالكم" }), { bot: subBot, isSubBot: true }, subBot), false);
  assert.equal(await subGuard(makeM({ body: "?شل ls" }), { bot: subBot, isSubBot: true }, subBot), false);
  assert.equal(await subGuard(makeM({ body: "شل؟" }), { bot: subBot, isSubBot: true }, subBot), false);
  assert.equal(getSecurityEvents({ chatId: CHAT }).length, 0, "لا أحداث أمنية لمحاولات غير ممنوعة");
});

test("S6) أوامر النظام للمالك الأساسي فقط: هوية مالك البوت الفرعي ليست مالك MUSASHI", () => {
  setupDb();
  const subBotCtx = { isSubBot: true, subId: "sub1", id: "sub1", ownerJid: SUB_OWNER };
  assert.equal(isPrimaryBotOwner(SUB_OWNER, { bot: subBotCtx }), false, "مالك الفرعي ليس مالك الأساسي");
  assert.equal(isPrimaryBotOwner(OWNER, { bot: subBotCtx }), false, "حتى المالك الأساسي لا ينفذ عبر سياق فرعي");
  const mainCtx = { isSubBot: false, config: { owners: [{ jid: OWNER }] } };
  assert.equal(isPrimaryBotOwner(OWNER, { bot: mainCtx }), true, "المالك الأساسي معترف به على البوت الأساسي");
  assert.equal(isPrimaryBotOwner(SUB_OWNER, { bot: mainCtx }), false, "مالك الفرعي مرفوض على الأساسي");
});

test("S7) فحص isSubBotContext يرفض ويسجل حتى عند استدعاء الوظائف الداخلية مباشرة", () => {
  setupDb();
  assert.equal(isSubBotContext({ chat: CHAT, sender: MEMBER }, { bot: { isSubBot: true, subId: "sub1" } }, "internal_call"), true);
  assert.equal(isSubBotContext({ chat: CHAT, sender: OWNER }, { bot: { isSubBot: false } }, "internal_call"), false);
  const events = getSecurityEvents({ chatId: CHAT });
  assert.ok(events.some((e) => e.type === "sub_bot_privilege_escalation" && e.reason === "internal_call"));
});

test("S8) مساحة بيانات مستقلة: كتابة بوت فرعي تصيب subBotSpaces ولا تمس قاعدة البوت الأساسي", () => {
  setupDb();
  const subCtx = { isSubBot: true, subId: "sub1" };
  const mainCtx = { isSubBot: false };

  const scope = resolveBotScope(subCtx);
  assert.equal(scope.isSubBot, true);
  assert.equal(scope.scopeKey, "sub:sub1");
  assert.equal(isUnscopedSubBot(subCtx), false, "بوت فرعي بمعرّف صالح");

  const subGroups = getScopedGroupsMap(subCtx);
  subGroups[CHAT] = { welcome: "من مساحة الفرعي" };
  assert.equal(global.db.groups[CHAT], undefined, "قاعدة البوت الأساسي لم تُلمس");

  const mainGroups = getScopedGroupsMap(mainCtx);
  mainGroups[CHAT] = { welcome: "من الأساسي" };
  assert.equal(getScopedGroup(CHAT, subCtx).welcome, "من مساحة الفرعي", "عزل الكتابة والقراءة بين النطاقات");

  getScopedSettings(subCtx).reception = true;
  assert.equal(global.db.settings.reception, undefined, "إعدادات الفرعي معزولة عن الأساسي");
  assert.equal(global.db.subBotSpaces.sub1.settings.reception, true);
  assert.equal(isUnscopedSubBot({ isSubBot: true }), true, "بوت فرعي بلا معرّف يُرفض fail-closed");
  assert.equal(isUnscopedSubBot({ isSubBot: true, subId: "sub1" }), false, "بوت فرعي بمعرّف صالح ليس unscoped");
});

test("S9) withPrimaryGuard يحافظ على كل الخصائص الميتاسية ويجعل الرفض في التنفيذ لا في الإخفاء", async () => {
  setupDb();
  let executed = 0;
  const inner = async () => { executed += 1; return "ran"; };
  inner.command = ["امر_اختبار"];
  inner.noSub = true;
  inner.owner = true;
  const wrapped = withPrimaryGuard(inner, "test_feature");

  assert.equal(wrapped.command, inner.command);
  assert.equal(wrapped.noSub, true);
  assert.equal(wrapped.owner, true);

  const m = makeM({ sender: MEMBER });
  const r = await wrapped(m, { bot: { isSubBot: true, subId: "sub1" } });
  assert.equal(executed, 0, "الوظيفة الداخلية لم تُنفَّذ");
  assert.ok(typeof r !== "string", "يُرفض الطلب");
  assert.match(m.replies[0], /للبوت الأساسي/);

  const m2 = makeM({ sender: OWNER });
  const r2 = await wrapped(m2, { bot: { isSubBot: false } });
  assert.equal(executed, 1, "تعمل على البوت الأساسي");
  assert.equal(r2, "ran");
});

test("S10) كل الرفض يُسجَّل في سجل أمني موحّد ويصمد أمام إغراق المحاولات", () => {
  setupDb();
  recordSecurityEvent({ chatId: CHAT, sender: MEMBER, type: "sub_bot_privilege_escalation", reason: "noSub:شل", action: "block" });
  const before = getSecurityEvents({ chatId: CHAT, limit: 100 }).length;
  for (let i = 0; i < 50; i++) {
    recordSecurityEvent({ chatId: CHAT, sender: MEMBER, type: "sub_bot_privilege_escalation", reason: "noSub:شل", action: "block" });
  }
  const events = getSecurityEvents({ chatId: CHAT, limit: 100 });
  assert.equal(events.length, before + 50, "كل محاولة مسجلة");
  assert.equal(events[0].type, "sub_bot_privilege_escalation");
  assert.ok(events[0].reason.length > 0);
  assert.ok(PRIMARY_ONLY_MESSAGE.length > 0);
});
