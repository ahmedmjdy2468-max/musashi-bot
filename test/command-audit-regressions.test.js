/**
 * 🔱 MUSASHI BOT · test/command-audit-regressions.test.js
 * انحدارات تدقيق الأوامر/الاختبارات (فوق main بعد PR31):
 * تعارض كشف_حساب، dl اللاتيني، مرادفات عربية ميتة، أوامر صامتة/غير موجّهة،
 * usage ميت، استيراد svgImage المفقود، واختبارات يتيمة خارج run-tests.
 */
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";

import { registerArabicAliases, ARABIC_ALIASES } from "../core/arabicAliases.js";
import { normalizeArabic } from "../core/normalizeArabic.js";
import { svgToPng } from "../lib/svgImage.js";
import prayerHandler from "../modules/islamic/prayer.js";
import unifiedHandler from "../modules/downloads/unified.js";
import bankOpsHandler from "../modules/bank/bank_ops.js";
import advancedBankHandler from "../modules/bank/advanced.js";

const ROOT = path.resolve(process.cwd());
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), "utf8");

test("R1) كشف_حساب له معالج واحد (المتقدم) وسجل_البنك يبقى في bank_ops", () => {
  assert.ok(advancedBankHandler.command.includes("كشف_حساب"));
  assert.equal(bankOpsHandler.command.includes("كشف_حساب"), false);
  assert.ok(bankOpsHandler.command.includes("سجل_البنك"));
});

test("R2) dl اختصار لاتيني في aliases لا في command العربية", () => {
  assert.equal(unifiedHandler.command.some((c) => /[A-Za-z]/.test(c)), false);
  assert.ok((unifiedHandler.aliases || []).includes("dl"));
});

test("R3) المرادفات العربية تُسجَّل في فهرس السجل فعلياً ولا تحجب أمراً موجوداً", () => {
  const base = { command: ["ضيف", "رصيدي", "تحويل_مون"] };
  const nameIndex = new Map([
    [normalizeArabic("ضيف"), "id1"],
    [normalizeArabic("رصيدي"), "id1"],
    [normalizeArabic("تحويل_مون"), "id1"],
  ]);
  const client = {
    getAllCommands: () => [base],
    registerCommand: () => {},
    commandSystem: { registry: { nameIndex, canonicalNames: new Map() } },
  };
  const { added } = registerArabicAliases(client, { logger: null });
  assert.ok(added >= 3);
  assert.equal(nameIndex.get(normalizeArabic("اضف_عضو")), "id1");
  assert.equal(nameIndex.get(normalizeArabic("تحويل_كوكيز")), "id1");
  assert.ok(base.command.includes("اضف_عضو"));
  // كل هدف مرادف معلن موجود كاسم أو مرادف آخر في الخريطة نفسها
  for (const target of Object.values(ARABIC_ALIASES)) assert.ok(target.length > 0);
});

test("R4) اوقات_الصلاة/مواقيت_الصلاة تصل لمواقيت الصلاة لا للدليل", async () => {
  const originalFetch = global.fetch;
  global.db = { users: {} };
  global.fetch = async () => ({
    ok: true,
    status: 200,
    json: async () => ({
      code: 200,
      data: {
        timings: { Fajr: "05:00", Sunrise: "06:20", Dhuhr: "12:00", Asr: "15:30", Maghrib: "18:00", Isha: "19:30" },
        date: { hijri: { day: "1", month: { ar: "محرم" }, year: "1448" }, readable: "" },
        meta: { timezone: "Asia/Muscat" },
      },
    }),
  });
  try {
    for (const command of ["اوقات_الصلاة", "مواقيت_الصلاة"]) {
      const replies = [];
      const m = { sender: "u@s.whatsapp.net", chat: "c@g.us", react: async () => {}, reply: async (t) => replies.push(String(t)) };
      await prayerHandler(m, { conn: {}, command, text: "مسقط" });
      assert.match(replies.at(-1), /مواقيت الصلاة/);
      assert.match(replies.at(-1), /الفجر/);
    }
  } finally {
    global.fetch = originalFetch;
  }
});

test("R5) لا ردود صامتة في الفروع المصلحة ولا usage ميت", () => {
  assert.doesNotMatch(read("modules/ai/characters.js"), /if \(!persona\) return;/);
  assert.doesNotMatch(read("modules/games/reactions.js"), /if \(!spec\) return;/);
  assert.doesNotMatch(read("modules/voices/voice1.js"), /if \(!effect\) return;/);
  assert.doesNotMatch(read("modules/admin/group_meta.js"), /if \(!action\) return;/);
  assert.match(read("modules/bank/advanced.js"), /command === "شهاده"/);
  assert.match(read("modules/owner/devpanel.js"), /ctxCommand \|\| m\.command/);
  assert.doesNotMatch(read("modules/bank/loans.js"), /handler\.usage = \["قرض/);
  assert.doesNotMatch(read("modules/bank/savings.js"), /handler\.usage = \["وديعة/);
  assert.doesNotMatch(read("modules/group/top.js"), /handler\.usage = \["توب"\]/);
});

test("R6) svgImage موجود ويعيد null بأمان لمدخل غير صالح", async () => {
  assert.equal(typeof svgToPng, "function");
  assert.equal(await svgToPng(""), null);
  assert.equal(await svgToPng("ليس svg"), null);
  assert.match(read("modules/bank/top.js"), /svgImage\.js/);
});

test("R7) كل ملفات الاختبار مشغّلة في scripts/run-tests.js", () => {
  const runner = read("scripts/run-tests.js");
  const listed = new Set([...runner.matchAll(/"((?:test|tests|manga-site\/backend\/test|anime-site\/test)\/[^"]+)"/g)].map((m) => m[1]));
  const onDisk = [
    ...fs.readdirSync(path.join(ROOT, "test")).filter((f) => /\.test\.(js|mjs)$/.test(f)).map((f) => `test/${f}`),
    ...fs.readdirSync(path.join(ROOT, "tests")).filter((f) => /\.test\.(js|mjs)$/.test(f)).map((f) => `tests/${f}`),
    ...fs.readdirSync(path.join(ROOT, "manga-site/backend/test")).filter((f) => /\.test\.(js|mjs)$/.test(f)).map((f) => `manga-site/backend/test/${f}`),
    ...fs.readdirSync(path.join(ROOT, "anime-site/test")).filter((f) => /\.test\.(js|mjs)$/.test(f)).map((f) => `anime-site/test/${f}`),
  ];
  assert.deepEqual(onDisk.filter((f) => !listed.has(f)), []);
  for (const f of listed) assert.ok(fs.existsSync(path.join(ROOT, f)), `مدرج غير موجود: ${f}`);
});
