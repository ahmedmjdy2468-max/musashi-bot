/**
 * 🔴 MUSASHI BOT · test/subs-extra.test.js
 * اختبارات قسم البوتات الفرعية (نمط Toki بحقوق AHMED MAGDI):
 * - .تصويت ينشئ استفتاء حقيقيًا
 * - .الغاء_فولو مدموج في فولو
 * - .تنصيب محصور في البوت الأساسي فقط (noSub)
 */
import test from "node:test";
import assert from "node:assert/strict";

import vote from "../modules/subs/vote.js";
import follow from "../modules/subs/follow.js";
import sub from "../modules/subs/sub.js";
import { getCommandDoc } from "../core/commandDocs.js";

const CHAT = "120363000000000009@g.us";
const SENDER = "966500000009@s.whatsapp.net";

function setup() {
  global.db = { users: {}, groups: {}, settings: {}, touch: () => {}, flushSync: () => {} };
}

function makeM(overrides = {}) {
  const replies = [];
  return {
    replies,
    chat: CHAT,
    sender: SENDER,
    pushName: "أحمد",
    args: overrides.args || [],
    text: overrides.text || "",
    command: overrides.command || "",
    mentionedJid: [],
    reply: async (t) => {
      replies.push(t);
      return { key: { id: "reply" } };
    },
    react: async () => {},
  };
}

function makeConn() {
  const sent = [];
  return {
    sent,
    sendMessage: async (chat, payload, opts) => {
      sent.push({ chat, payload, opts });
      return { key: { id: `msg-${sent.length}` } };
    },
  };
}

test("S1) تصويت والغاء_فولو مسجّلة بقسم sub وشروحات عربية", () => {
  setup();
  assert.equal(vote.category, "sub");
  assert.deepEqual(vote.command, ["تصويت"]);
  assert.doesNotMatch(vote.command[0], /[a-z]/i);
  assert.ok(vote.usage.includes("تصويت"));
  assert.ok(getCommandDoc("تصويت") !== "تنفيذ أمر.");
  assert.ok(follow.command.includes("فولو") && follow.command.includes("الغاء_فولو"), "فولو بلا الغاء_فولو");
  assert.ok(getCommandDoc("الغاء_فولو") !== "تنفيذ أمر.");
  assert.equal(sub.noSub, true, "تنصيب يجب أن يكون noSub (أساسي فقط)");
});

test("S2) تصويت ينشئ استفتاء حقيقي بسؤال وخيارات", async () => {
  setup();
  const conn = makeConn();
  const m = makeM({ command: "تصويت", text: "أحسن لاعب | رونالدو | ميسي | صلاح" });
  await vote(m, { conn, text: "أحسن لاعب | رونالدو | ميسي | صلاح", command: "تصويت" });
  assert.equal(conn.sent.length, 1);
  const poll = conn.sent[0].payload.poll;
  assert.ok(poll, "لم يُرسل استفتاء");
  assert.equal(poll.name, "أحسن لاعب");
  assert.deepEqual(poll.values, ["رونالدو", "ميسي", "صلاح"]);
  assert.equal(poll.selectableCount, 1);
});

test("S3) تصويت بلا خيارات كافية يشرح الاستخدام", async () => {
  setup();
  const conn = makeConn();
  const m = makeM({ command: "تصويت", text: "" });
  await vote(m, { conn, text: "", command: "تصويت" });
  const box = String(m.replies[0]);
  assert.ok(box.includes("تصويت"));
  assert.ok(box.includes("خيار"));
  assert.ok(box.includes("AHMED MAGDI"), "شاشة الاستخدام بلا حقوق AHMED MAGDI");
  const m2 = makeM({ command: "تصويت", text: "سؤال فقط" });
  await vote(m2, { conn, text: "سؤال فقط", command: "تصويت" });
  assert.ok(String(m2.replies[0]).includes("خيارين"), "لا تنبيه لعدد الخيارات");
  assert.equal(conn.sent.length, 0, "لم يجب أن يرسل استفتاء بدون خيارات");
});
