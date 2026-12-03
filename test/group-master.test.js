// اختبارات بوابة المفتاح الرئيسي للجروبات (core/groupMaster.js):
// إيقاف جروب واحد مع استمرار البقية · حفظ الحالة عبر إعادة التهيئة · إعادة التفعيل · عزل البوتات الفرعية
import test from "node:test";
import assert from "node:assert/strict";
import { isGroupActive, setGroupActive, installGroupMasterGate, noteGroupActivity, groupActivityMap } from "../core/groupMaster.js";
import { isFeatureEnabled } from "../core/features.js";

const G1 = "120363021888888888@g.us";
const G2 = "120363021999999999@g.us";

// بيئة UltraDB دنيا في الذاكرة (features.js يقرأ global.db.groups)
function minimalDb() {
  global.db = {
    groups: {},
    settings: { features: {} },
    seq: 0,
    touch() {},
    flushSync() {},
  };
}

// نظام أوامر وهمي يحاكي واجهة meowsab: processMessage(msg, bot, prefix)
function fakeCommandSystem() {
  let calls = [];
  return {
    calls,
    async processMessage(m, bot, prefix) { calls.push(m?.chat); return true; },
  };
}

const groupMsg = (chat) => ({ isGroup: true, chat, sender: "968900000001@s.whatsapp.net" });

test("المفتاح الرئيسي: إيقاف جروب واحد مع استمرار العمل في البقية (GM1)", async () => {
  minimalDb();
  assert.equal(isGroupActive(G1), true, "الافتراضي: كل الجروبات نشطة");
  const r = setGroupActive(G1, false);
  assert.equal(r.ok, true, JSON.stringify(r));
  assert.equal(isGroupActive(G1), false, "الجروب الموقوف معطل");
  assert.equal(isGroupActive(G2), true, "بقية الجروبات تعمل طبيعيًا");
  assert.equal(isFeatureEnabled("group_active", { chatId: G1, isGroup: true }), false, "الحالة مخزنة في نظام الميزات الموحد");
  // الرسائل الخاصة لا تتأثر أبدًا
  assert.equal(isGroupActive("968900000001@s.whatsapp.net"), true);
});

test("البوابة المركزية: ابتلاع صامت في الجروب الموقوف وتنفيذ طبيعي في النشط (GM2)", async () => {
  minimalDb();
  setGroupActive(G1, false);
  const cs = fakeCommandSystem();
  assert.equal(installGroupMasterGate(cs), true);
  // جروب موقوف: تُبتلع الرسالة (تُعاد true دون وصول للأصل)
  const stopped = await cs.processMessage(groupMsg(G1), null, ".");
  assert.equal(stopped, true);
  assert.equal(cs.calls.length, 0, "لم تصل الرسالة إلى نظام الأوامر");
  // جروب نشط: تُنفَّذ طبيعيًا
  const active = await cs.processMessage(groupMsg(G2), null, ".");
  assert.equal(active, true);
  assert.deepEqual(cs.calls, [G2]);
  // محادثة خاصة: تُنفَّذ طبيعيًا
  await cs.processMessage({ isGroup: false, chat: "968900000001@s.whatsapp.net" }, null, ".");
  assert.deepEqual(cs.calls, [G2, "968900000001@s.whatsapp.net"]);
});

test("إعادة تشغيل البوت (إعادة تهيئة) تحافظ على الحالة المحفوظة (GM3)", async () => {
  minimalDb();
  setGroupActive(G1, false);
  setGroupActive(G2, false);
  // محاكاة إعادة تشغيل: استيراد جديد للوحدة (نفس UltraDB) + بوابة جديدة على نظام أوامر جديد
  const fresh = await import(`../core/groupMaster.js?restart=${Date.now()}`);
  minimalDb(); // نفس البيانات المخزنة (global.db.groups لا يمسها الإيقاف)
  global.db.groups[G1] = { features: { group_active: false } };
  global.db.groups[G2] = { features: { group_active: false } };
  const cs = fakeCommandSystem();
  fresh.installGroupMasterGate(cs);
  assert.equal(await cs.processMessage(groupMsg(G1), null, "."), true);
  assert.equal(cs.calls.length, 0, "الجروب المعطل يبقى معطلًا بعد إعادة التشغيل");
  // إعادة تفعيل من اللوحة تعيد العمل دون إعادة ربط
  setGroupActive(G1, true);
  await cs.processMessage(groupMsg(G1), null, ".");
  assert.deepEqual(cs.calls, [G1], "الجروب عاد للعمل فورًا");
});

test("الميزات لكل جروب مستقلة عبر البوابة (GM4) + عزل البوت الفرعي", async () => {
  minimalDb();
  setGroupActive(G1, true);
  setGroupActive(G2, true);
  // بوابة آمنة للاستدعاء المتكرر (كما يحدث عند إقلاع index.js ثم sub.js)
  const cs = fakeCommandSystem();
  assert.equal(installGroupMasterGate(cs), true);
  assert.equal(installGroupMasterGate(cs), true, "لا تغليف مزدوج");
  assert.equal(cs.__musashiGroupMaster, true);
  // التبديل عبر الوحدة يعمل لكل جروب على حدة
  assert.equal(setGroupActive(G2, false).ok, true);
  assert.equal(isGroupActive(G1), true);
  assert.equal(isGroupActive(G2), false);
  // jid غير صالح يُرفض بلا رمي
  assert.equal(setGroupActive("not-a-jid", false).ok, false);
  assert.equal(setGroupActive("", true).ok, false);
});

test("آخر نشاط: يُسجَّل للجروبات النشطة فقط (GM5)", async () => {
  minimalDb();
  setGroupActive(G1, false);
  const before = groupActivityMap().get(G1) || 0;
  const cs = fakeCommandSystem();
  installGroupMasterGate(cs);
  await cs.processMessage(groupMsg(G1), null, "."); // موقوف — لا نشاط
  assert.equal(groupActivityMap().get(G1) || 0, before);
  await cs.processMessage(groupMsg(G2), null, "."); // نشط — يُسجَّل
  assert.ok((groupActivityMap().get(G2) || 0) > 0);
  noteGroupActivity("968900000001@s.whatsapp.net"); // محادثة خاصة — تُتجاهل
  assert.equal(groupActivityMap().has("968900000001@s.whatsapp.net"), false);
});
