// اختبارات قائمة أوامر الموقع: كل أمر يُعرض مرة واحدة فقط — الأسماء المتشابهة بعد
// التوحيد العربي (همزات/ة-ه/شرطة سفلية) هي أمر واحد فعلياً ولا يجوز تكرارها في العرض.
import test from "node:test";
import assert from "node:assert/strict";
import { resolve } from "node:path";
import { createRealAdapter } from "../server/adapters/real.js";
import { normalizeArabic } from "../server/util.js";

const MODULES_DIR = resolve(import.meta.dirname, "../../modules");
const makeAdapter = () => createRealAdapter({ SubBots: { list: () => [], get: () => null, on: undefined }, modulesDir: MODULES_DIR });

test("قائمة الأوامر: كل اسم فريد بعد التوحيد العربي عبر كل التصنيفات", () => {
  const cats = makeAdapter().commands();
  assert.ok(cats.length >= 20, `يوجد تصنيفات كافية (${cats.length})`);
  const seen = new Map();
  let total = 0;
  for (const c of cats) {
    for (const cmd of c.commands) {
      const key = normalizeArabic(cmd.name).trim();
      total++;
      assert.ok(!seen.has(key), `أمر مكرر في العرض: .${cmd.name} (مطابق لـ .${seen.get(key)})`);
      seen.set(key, cmd.name);
    }
  }
  assert.ok(total >= 900, `عدد الأوامر المعروضة معقول (${total})`);
});

test("قائمة الأوامر: صيغ الهمزة/ة-ه لا تظهر مرتين (أمثلة معروفة كانت مكررة)", () => {
  const cats = makeAdapter().commands();
  const names = new Set(cats.flatMap((c) => c.commands.map((x) => x.name)));
  const knownGroups = [
    ["شهادة", "شهدة"],
    ["أنمي", "انمي"],
    ["صيانة", "صيانه"],
    ["اية", "آية"],
    ["أذكار", "اذكار"],
  ];
  for (const group of knownGroups) {
    const present = group.filter((n) => names.has(n));
    assert.ok(present.length <= 1, `صيغة واحدة فقط من «${group.join(" / ")}» — وجد: ${present.join("، ")}`);
  }
});

test("قائمة الأوامر: كل إدخال له اسم، والأولوية للصيغة صاحبة الشرح", () => {
  const cats = makeAdapter().commands();
  let withDesc = 0, total = 0;
  for (const c of cats) {
    for (const cmd of c.commands) {
      total++;
      assert.ok(cmd.name, "اسم غير فارغ");
      assert.equal(typeof cmd.desc, "string", "شرح نصي");
      if (cmd.desc) withDesc++;
    }
  }
  // أغلب الأوامر لها شرح (كما في commandDocs)
  assert.ok(withDesc > total * 0.8, `أغلب الأوامر موثّقة (${withDesc}/${total})`);
});
