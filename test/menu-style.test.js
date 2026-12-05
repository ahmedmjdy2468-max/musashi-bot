import test from "node:test";
import assert from "node:assert/strict";

import {
  MENU_BORDER,
  SPARK_DIVIDER,
  circled,
  sectionBar,
  commandLine,
  descriptionLine,
  creditLine,
  plainCreditLine,
  footerBar,
  sparkBox,
  infoBox,
  menuCreditFooter,
} from "../core/menuStyle.js";
import { CATEGORIES, formatCategoryChunks, formatCommandBlock } from "../modules/system/menu.js";
import apkHandler from "../modules/downloads/apk.js";
import { DEVELOPER } from "../core/theme.js";

test("menuStyle: circled numbering covers 1..50 then falls back", () => {
  assert.equal(circled(1), "❶");
  assert.equal(circled(10), "❿");
  assert.equal(circled(11), "⑪");
  assert.equal(circled(21), "㉑");
  assert.equal(circled(50), "㊿");
  assert.equal(circled(51), "(51)");
});

test("menuStyle: credits always resolve to the instance developer (AHMED MAGDI)", () => {
  assert.ok(DEVELOPER.name.length > 0);
  assert.match(creditLine(), new RegExp(`┇${DEVELOPER.name}`));
  assert.match(plainCreditLine(), new RegExp(`BY \\| ${DEVELOPER.name}`));
  assert.match(menuCreditFooter(), new RegExp(DEVELOPER.name));
  assert.equal(DEVELOPER.name, "AHMED MAGDI");
});

test("menuStyle: section bars and boxes match the requested layout", () => {
  const bar = sectionBar("قـسـم التـحـمـيـل", "📥");
  assert.match(bar, /❖━═━━━═╊⊰❄️⊱╉═━━━═━❖/);
  assert.match(bar, /┃⌯📥︙ 〘 قـسـم التـحـمـيـل 〙/);

  const line = commandLine(3, "ترايد", ".");
  assert.equal(line, "> *❸ ➥/ترايد*");
  assert.equal(descriptionLine("شرح مختصر"), "_شرح مختصر_");

  const box = infoBox(["🌐 : Attack on Titan", "النوع : مانجا 📚"]);
  assert.match(box, /╭─+╮/);
  assert.match(box, /\| 🌐 : Attack on Titan/);
  assert.match(box, /╰─+╯/);

  assert.match(sparkBox(["| 1 | 🎮 : x"]), /✧❖✧❖✧❖✧❖/);
  assert.match(footerBar("موساشي بوت"), new RegExp(`〘 موساشي بوت 〙[\\s\\S]*${DEVELOPER.name}`));
});

test("menu: category chunks render numbered ➥ command lines with credits footer", () => {
  const cat = CATEGORIES.find((c) => c.key === "downloads");
  const items = [
    { cmd: "ترايد", usage: "ترايد", desc: "بحث تطبيقات", ownerOnly: false, adminOnly: false },
    { cmd: "انمي", usage: "انمي", desc: "تحميل انمي", ownerOnly: false, adminOnly: false },
  ];
  const chunks = formatCategoryChunks(cat, items, ".");
  assert.ok(Array.isArray(chunks) && chunks.length >= 1);
  const text = chunks.join("\n");
  assert.match(text, /❖━═━━━═╊⊰❄️⊱╉═━━━═━❖/);
  assert.match(text, /┃ ⌯①︎︙ \*\.ترايد\*/);
  assert.match(text, /┃ ⌯②︎︙ \*\.انمي\*/);
  const monoExpected = [...DEVELOPER.name].map((c) => /[A-Z]/.test(c) ? String.fromCodePoint(0x1d670 + c.charCodeAt(0) - 65) : c).join("");
  assert.match(text, new RegExp(`\u{1d671}\u{1d688}\u2507${monoExpected}`.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")));
});

test("menu: detailed formatCommandBlock places a lighter italic description under the bold command", () => {
  const block = formatCommandBlock({ cmd: "شبح", usage: "شبح [تشغيل|ايقاف]", desc: "شرح طويل", ownerOnly: true });
  assert.match(block, /🔹 \*\.شبح \[تشغيل\|ايقاف\]\* 👑\n_شرح طويل_/);
});

test("downloads: apk modules render spark/box outputs with credits", async () => {
  for (const handler of [apkHandler]) {
    assert.ok(Array.isArray(handler.command) && handler.command.length >= 1);
    assert.doesNotMatch(handler.command.join(""), /[a-z]/i);
  }

  const replies = [];
  const m = { reply: async (t) => replies.push(t), react: async () => {} };
  await apkHandler(m, { command: "تطبيق", text: "" });
  assert.equal(replies.length, 1);
  for (const r of replies) {
    assert.match(r, /✧❖✧❖✧❖✧❖/);
    assert.match(r, new RegExp(`BY \\| ${DEVELOPER.name}|𝐁𝐘┇${DEVELOPER.name}`));
  }
});
