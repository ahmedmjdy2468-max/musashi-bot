/**
 * 📊 MUSASHI BOT · test/group-weekly-report.test.js
 * V6.8 — الإحصائيات والتقارير الأسبوعية للمجموعات:
 * - مفاتيح أسبوعية (إثنين UTC) + تدوير تلقائي مع أرشفة وحدّ 4 أسابيع.
 * - عدّ الرسائل/الأوامر/أكثر الأعضاء تفاعلاً + مقارنة الأسبوع السابق.
 * - خطاف إضافي في zz-activity-tracker + أمر عربي جديد .تقرير_اسبوعي.
 * - تجاهل غير المجموعات (@g.us فقط) — بلا لمس UltraDB الحالي.
 */
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

process.env.WEB_SECRET ||= "musashi-test-secret-0123456789";

import {
  GROUP_WEEKLY_KEEP_ARCHIVES,
  weekKey,
  noteGroupActivity,
  getGroupWeeklyReport,
  resetGroupWeeklyStatsForTests,
} from "../core/groupWeeklyStats.js";

function freshDb() {
  global.db = {};
  resetGroupWeeklyStatsForTests();
}

test("GW1) مفاتيح الأسبوع: ثابتة داخل الأسبوع وتتغير كل إثنين UTC", () => {
  const monday = Date.UTC(2026, 10, 30); // إثنين
  assert.equal(weekKey(monday), weekKey(monday + 24 * 3600 * 1000 * 6));
  assert.notEqual(weekKey(monday), weekKey(monday + 7 * 24 * 3600 * 1000));
  assert.match(weekKey(monday), /^w\d+$/);
});

test("GW2) العدّ: رسائل وأوامر وأكثر الأعضاء تفاعلاً داخل المجموعات فقط", () => {
  freshDb();
  const chat = "12345@g.us";
  const now = Date.UTC(2026, 10, 30, 12);
  assert.equal(noteGroupActivity("1234@s.whatsapp.net", { now }), false);
  for (let i = 0; i < 7; i++) noteGroupActivity(chat, { sender: "a@s.whatsapp.net", now });
  for (let i = 0; i < 3; i++) noteGroupActivity(chat, { sender: "b@s.whatsapp.net", now });
  noteGroupActivity(chat, { sender: "a@s.whatsapp.net", isCommand: true, now });
  const rep = getGroupWeeklyReport(chat, now);
  assert.equal(rep.messages, 11);
  assert.equal(rep.commands, 1);
  assert.equal(rep.topUsers[0].jid, "a@s.whatsapp.net");
  assert.equal(rep.topUsers[0].count, 8);
  assert.equal(rep.topUsers.length, 2);
  assert.equal(rep.previous, null);
});

test("GW3) التدوير: بداية أسبوع جديد تصفّر العدّاد وتؤرشف السابق مع مقارنة", () => {
  freshDb();
  const chat = "999@g.us";
  const week1 = Date.UTC(2026, 10, 23, 10);
  const week2 = week1 + 7 * 24 * 3600 * 1000;
  noteGroupActivity(chat, { sender: "a@s.whatsapp.net", now: week1 });
  noteGroupActivity(chat, { sender: "a@s.whatsapp.net", now: week1 });
  const rep2 = getGroupWeeklyReport(chat, week2);
  assert.equal(rep2.messages, 0);
  assert.notEqual(rep2.weekKey, weekKey(week1));
  assert.ok(rep2.previous, "الأرشيف السابق مفقود");
  assert.equal(rep2.previous.messages, 2);
  assert.deepEqual(rep2.previous.topUsers, [{ jid: "a@s.whatsapp.net", count: 2 }]);
});

test("GW4) الاحتفاظ بآخر 4 أسابيع مؤرشفة فقط", () => {
  freshDb();
  const chat = "777@g.us";
  let now = Date.UTC(2026, 7, 3, 10);
  for (let w = 0; w < 6; w++) {
    noteGroupActivity(chat, { sender: "a@s.whatsapp.net", now });
    now += 7 * 24 * 3600 * 1000;
  }
  const archives = Object.keys(global.db.groupWeeklyArchive[chat]);
  assert.ok(archives.length <= GROUP_WEEKLY_KEEP_ARCHIVES);
  assert.equal(archives.length, GROUP_WEEKLY_KEEP_ARCHIVES);
});

test("GW5) التوصيل: خطاف zz-activity-tracker + أمر .تقرير_اسبوعي عربي مسجّل", () => {
  const tracker = readFileSync(new URL("../modules/auto/zz-activity-tracker.js", import.meta.url), "utf8");
  const orderImport = tracker.indexOf('from "../../core/groupWeeklyStats.js"');
  const orderCall = tracker.indexOf("noteGroupActivity(m.chat");
  assert.ok(orderImport !== -1 && orderCall !== -1 && orderCall > orderImport);
  const src = readFileSync(new URL("../modules/group/weekly_report.js", import.meta.url), "utf8");
  assert.match(src, /command = \["تقرير_اسبوعي"/);
  assert.match(src, /category = "group"/);
  assert.match(src, /isGroup/);
  assert.match(src, /export default handler;/);
});
