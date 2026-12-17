import assert from "node:assert/strict";
import test from "node:test";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const read = (p) => fs.readFileSync(path.join(root, p), "utf8");
const bank = read("lib/webgames/bank.html");
const gacha = read("lib/webgames/gacha.html");
const hub = read("lib/webgames/hub.html");

test("unslop: bank drops purple/cyan washes and gradient title, keeps gold identity", () => {
  assert.ok(!bank.includes("rgba(124, 58, 237, 0.28)"), "purple body wash gone");
  assert.ok(!bank.includes("rgba(34, 211, 238"), "cyan wash gone");
  assert.ok(!bank.includes("--glow: 0 0 28px"), "purple glow token gone");
  assert.ok(bank.includes("--gold: #F5C542"), "gold identity kept");
  assert.ok(bank.includes("hero-art"), "golden hero image kept");
  assert.ok(!bank.includes('content: "⚔️"'), "emoji watermark replaced");
  assert.ok(bank.includes('content: "文"'), "mon mark watermark");
});

test("unslop: gacha drops magenta wash, shine sweep and gradient title, keeps rarity cue", () => {
  assert.ok(!gacha.includes("rgba(192,38,211,.22)"), "magenta body wash gone");
  assert.ok(!gacha.includes("bannerSweep"), "shine sweep animation gone");
  assert.ok(!gacha.includes("background:linear-gradient(100deg, #FDE68A"), "gradient title gone");
  assert.ok(gacha.includes("wishCard.r-أسطورية") || gacha.includes("wishCard"), "rarity cards kept");
  assert.ok(gacha.includes("--gold:#F5C542"), "gold identity kept");
});

test("unslop: hub drops violet wash, gradient logo and duplicate emoji", () => {
  assert.ok(!hub.includes("rgba(139,92,246,.18)"), "violet wash gone");
  assert.ok(!hub.includes("background:linear-gradient(90deg,var(--violet)"), "gradient logo gone");
  assert.ok(!hub.includes("<h1>🎮"), "duplicate emoji in heading gone");
  assert.ok(hub.includes("مركز ألعاب MUSASHI"), "title kept");
});
