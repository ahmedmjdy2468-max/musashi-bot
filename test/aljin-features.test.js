import test from "node:test";
import assert from "node:assert/strict";
import { encodeMorse, decodeMorse, computeBmi } from "../modules/tools/offline_tools.js";
import { parseSizeToMB, getMaxDownloadMB, setMaxDownloadMB } from "../core/limits.js";
import { extractViewOnce } from "../modules/stealth/peek.js";
import { CATEGORIES, MENU_GROUPS, buildMenuSections, formatCommandBlock } from "../modules/system/menu.js";
import { getCommandDoc } from "../core/commandDocs.js";
import { getAntiCallMode, setAntiCallMode } from "../modules/owner/anti_call.js";
import { formatAfkDuration } from "../modules/group/afk.js";
import { getAnonPartner } from "../modules/games/anonchat.js";

test("offline_tools: Morse encode & decode roundtrip", () => {
  const encoded = encodeMorse("SOS");
  assert.equal(encoded, "... --- ...");
  assert.equal(decodeMorse(encoded), "SOS");
});

test("offline_tools: BMI calculation", () => {
  const res = computeBmi(70, 175);
  assert.equal(res.bmi, 22.9);
  assert.match(res.status, /طبيعي/);
});

test("core/limits: parseSizeToMB & setter", () => {
  assert.equal(parseSizeToMB("500mb"), 500);
  assert.equal(parseSizeToMB("1gb"), 1024);
  const orig = getMaxDownloadMB();
  assert.equal(setMaxDownloadMB(600), 600);
  setMaxDownloadMB(orig);
});

test("stealth/peek: extractViewOnce unwraps viewOnceMessageV2", () => {
  const fakeMsg = {
    message: {
      viewOnceMessageV2: {
        message: {
          imageMessage: { mimetype: "image/jpeg", caption: "secret" },
        },
      },
    },
  };
  const vo = extractViewOnce(fakeMsg);
  assert.equal(vo.type, "image");
  assert.equal(vo.node.caption, "secret");
});

test("menu: Al-Jin style categories are present and unique", () => {
  const keys = CATEGORIES.map((c) => c.key);
  assert.equal(new Set(keys).size, keys.length);
  assert.ok(keys.includes("stealth"));
  assert.ok(keys.includes("movies"));
  assert.ok(keys.includes("documents"));
  assert.ok(keys.includes("islamic"));
});

test("menu: categories are grouped once and quick search links are available", () => {
  const groupedKeys = MENU_GROUPS.flatMap((group) => group.keys);
  assert.equal(new Set(groupedKeys).size, groupedKeys.length);
  assert.deepEqual([...groupedKeys].sort(), CATEGORIES.map((category) => category.key).sort());

  const counts = new Map(CATEGORIES.map((category) => [category.key, [{}, {}]]));
  const sections = buildMenuSections(CATEGORIES, counts, "/");
  // صفوف اكتشاف مقصودة وموثقة (docs/DISCOVERY.md): الأسلحة/الصدارة/مركز
  // الألعاب/لوحة البوت بأوامرها الواحدة داخل «ابدأ هنا»، والقسم مقسوم لقسمين
  // حتى لا يتجاوز أي قسم حد 10 صفوف — لذلك أول قسمين هما صفوف البداية.
  const startRowIds = sections.slice(0, 2).flatMap((section) => section.rows.map((row) => row.id));
  assert.deepEqual(startRowIds.slice(-2), ["/بحث_امر", "/اوامر الكل"]);
  assert.deepEqual(startRowIds.slice(0, 10), ["musashi:view:bank", "musashi:view:gacha", "/الاسلحة", "/توب", "/مركز_الألعاب", "/لوحة_البوت", "musashi:view:games", "musashi:view:manga", "musashi:view:quests", "musashi:view:profile"]);
  assert.ok(sections.every((section) => section.rows.length <= 10));

  const categoryRows = sections.slice(2).flatMap((section) => section.rows);
  assert.equal(categoryRows.length, CATEGORIES.length);
  assert.ok(categoryRows.every((row) => row.description.includes("2 أمر")));
});

test("ChisatoBOT features: anti_call state, AFK duration, anonchat", () => {
  const orig = getAntiCallMode();
  assert.equal(setAntiCallMode("block"), "block");
  assert.equal(getAntiCallMode(), "block");
  setAntiCallMode(orig);

  const dur = formatAfkDuration(Date.now() - 125_000);
  assert.match(dur, /دقيقة/);
  assert.equal(getAnonPartner("nonexistent@s.whatsapp.net"), null);
});

test("menu & commandDocs: command name is bold and description uses lighter italics", () => {
  const doc = getCommandDoc("شبح");
  assert.ok(doc.length > 40);
  const block = formatCommandBlock({ cmd: "شبح", usage: "شبح [تشغيل|ايقاف]", desc: doc, ownerOnly: true });
  assert.match(block, /🔹 \*\.شبح \[تشغيل\|ايقاف\]\* 👑\n_[\s\S]+_/);
});
