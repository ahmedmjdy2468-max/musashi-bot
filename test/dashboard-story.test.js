import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { validateStory, STORY_LIMITS } from "../web/server/story.js";
import { createMockAdapter } from "../web/server/adapters/mock.js";

const read = (p) => readFileSync(new URL(`../${p}`, import.meta.url), "utf8");
const G = "120363000000000000@g.us";

test("story validation: text/group/media limits", () => {
  assert.ok(validateStory({ text: "مرحبا", groupJids: [G] }).value);
  assert.match(validateStory({ text: "x".repeat(1501), groupJids: [G] }).error, /1500/);
  assert.ok(validateStory({ text: "x", groupJids: [] }).error);
  assert.ok(validateStory({ text: "x", groupJids: ["bad"] }).error);
  const big = Buffer.alloc(STORY_LIMITS.image + 1).toString("base64");
  assert.ok(validateStory({ groupJids: [G], mediaBase64: big, mime: "image/png" }).error);
  assert.ok(validateStory({ groupJids: [G], mediaBase64: Buffer.from("x").toString("base64"), mime: "application/x-msdownload" }).error);
});

test("mock adapter: ownerStats + publishStory only own groups", async () => {
  const a = createMockAdapter();
  a.seedGroups("966500000000", [{ id: G, name: "جروب", size: 3, botAdmin: true, active: true, features: {} }]);
  const st = await a.ownerStats("966500000000");
  assert.equal(st.groups, 1); assert.equal(st.adminGroups, 1);
  const out = await a.publishStory("966500000000", validateStory({ text: "سلام", groupJids: [G] }).value);
  assert.equal(out.groups, 1);
  await assert.rejects(() => a.publishStory("966500000000", validateStory({ text: "x", groupJids: ["120363111111111111@g.us"] }).value), /ليست من مجموعات/);
});

test("dashboard/story wiring: OTP route, audit, mask, honest غير مهيأ", () => {
  const app = read("web/server/app.js");
  assert.match(app, /\/api\/owner\/story", requireOwner/);
  assert.match(app, /audit\("owner_story", maskPhone/);
  assert.match(app, /ownerStats/);
  const pages = read("web/src/pages.tsx");
  for (const s of ["StoryCreator", "ستوري جروبات بوتي", "جروبات الأدمن", "غير مهيأ", "بها البوت أدمن", "ابحث في التفعيلات", "1500"])
    assert.ok(pages.includes(s), s);
  assert.match(read("web/server/adapters/real.js"), /status@broadcast/);
});
