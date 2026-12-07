// حارس مصدري: دليل الألعاب يجب ألا ينهار عند غياب data/games.json (نشر جديد من الحزمة).
// الجذر: loadGameCatalog كان يستدعي fs.statSync مباشرة → ENOENT → «تعذر فتح دليل الألعاب».
// الإصلاح: ملف افتراضي data/games.default.json يُشحن في الحزمة + تسامح مع الغياب.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, existsSync } from "node:fs";
import path from "node:path";

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname.replace(/^\/(\w:)/, "$1")), "..");

test("GC1: الكتالوج الافتراضي موجود وصالح (كل الألعاب المدمجة + النصية)", async () => {
  const { loadGameCatalog, GAME_CATALOG_DEFAULT_PATH } = await import(`${ROOT}/core/gameCatalog.js`);
  assert.ok(existsSync(GAME_CATALOG_DEFAULT_PATH), "data/games.default.json يجب أن يوجد في المستودع");
  const games = loadGameCatalog();
  assert.ok(games.length >= 10, "الكتالوج الافتراضي يجب أن يضم الألعاب المدمجة");
  const ids = new Set(games.map((g) => g.id));
  for (const id of ["chess", "sonic", "snake", "xo", "connect4", "trivia", "gacha"]) {
    assert.ok(ids.has(id), `اللعبة المدمجة ${id} مفقودة من الكتالوج الافتراضي`);
  }
  for (const g of games) {
    if (g.type === "text") assert.equal(g.url, null, `اللعبة النصية ${g.id} يجب أن يكون url=null`);
  }
});

test("GC2: loadGameCatalog لا يرمي ENOENT عندما data/games.json غير موجود", async () => {
  const src = readFileSync(`${ROOT}/core/gameCatalog.js`, "utf8");
  assert.ok(
    src.includes("GAME_CATALOG_DEFAULT_PATH"),
    "يجب أن يعتمد الكتالوج الافتراضي",
  );
  assert.ok(
    /try\s*\{\s*stat\s*=\s*fs\.statSync\(GAME_CATALOG_PATH\);/.test(src),
    "قراءة data/games.json يجب أن تكون داخل try (تسامح مع الغياب)",
  );
  assert.ok(
    !/const stat = fs\.statSync\(GAME_CATALOG_PATH\);/.test(src),
    "لا يجوز رجوع statSync غير المحمي (سبب انهيار الدليل)",
  );
});

test("GC3: ملف الكتالوج الافتراضي مصفوفة JSON سليمة بمعرفات فريدة", async () => {
  const { GAME_CATALOG_DEFAULT_PATH } = await import(`${ROOT}/core/gameCatalog.js`);
  const raw = JSON.parse(readFileSync(GAME_CATALOG_DEFAULT_PATH, "utf8"));
  assert.ok(Array.isArray(raw), "الافتراضي يجب أن يكون مصفوفة JSON");
  const ids = raw.map((g) => g.id);
  assert.equal(new Set(ids).size, ids.length, "لا تكرار في المعرفات");
  const fields = ["id", "name", "category", "type", "url", "description"].sort().join("|");
  for (const g of raw) {
    assert.equal(Object.keys(g).sort().join("|"), fields, `حقول الإدخال ${g.id} غير مطابقة`);
  }
});

test("GC4: ملف المستخدم الحقيقي له الأولوية على الافتراضي", async () => {
  const src = readFileSync(`${ROOT}/core/gameCatalog.js`, "utf8");
  const fnStart = src.indexOf("export function loadGameCatalog");
  assert.ok(fnStart > 0, "loadGameCatalog يجب أن تكون مصدَّرة");
  const fnBody = src.slice(fnStart, src.indexOf("function assertPublicHttps", fnStart));
  const statIdx = fnBody.indexOf("fs.statSync(GAME_CATALOG_PATH)");
  const defIdx = fnBody.indexOf("GAME_CATALOG_DEFAULT_PATH");
  assert.ok(statIdx > -1, "يجب أن تحاول قراءة data/games.json أولاً");
  assert.ok(defIdx > -1, "يجب أن يرجع للافتراضي عند غيابه");
  assert.ok(statIdx < defIdx, "أولوية الملف الحقيقي قبل الافتراضي");
});
