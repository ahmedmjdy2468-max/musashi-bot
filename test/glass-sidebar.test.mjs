import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const tsx = readFileSync(new URL("../web/src/MusashiInstall.tsx", import.meta.url), "utf8");
const css = readFileSync(new URL("../web/src/musashi.css", import.meta.url), "utf8");
const mangaCss = readFileSync(new URL("../manga-site/src/css/app.css", import.meta.url), "utf8");
const animeCss = readFileSync(new URL("../anime-site/public/styles.css", import.meta.url), "utf8");

test("شريط اللوحة قابل للطي مع حفظ التفضيل وتلميحات", () => {
  assert.match(tsx, /musashi-sidebar-collapsed/);
  assert.match(tsx, /aria-expanded=\{!sidebarCollapsed\}/);
  assert.match(tsx, /data-label=\{item\.label\}/);
  assert.match(css, /\.mu-shell\.sidebar-collapsed\{grid-template-columns:82px/);
  assert.match(css, /content:attr\(data-label\)/);
});

test("مؤشر نشط منزلق وقائمة فرعية للوحة التحكم", () => {
  assert.match(tsx, /mu-nav-indicator/);
  assert.match(tsx, /مجموعات البوت/);
  assert.match(tsx, /aria-expanded=\{dashboardSubmenuOpen\}/);
  assert.match(css, /\.mu-nav-indicator\{[^}]*transition:transform/);
});

test("الزجاج لا يكسر تمرير PR38 ولا تقليل الحركة", () => {
  assert.match(css, /\.mu-sidebar \{[^}]*overflow-y: auto; overflow-x: hidden; overscroll-behavior: contain;/s);
  assert.match(css, /backdrop-filter:blur\(18px\) saturate\(1\.25\)/);
  assert.match(css, /@media \(prefers-reduced-motion:reduce\)\{\s*\.mu-shell,\.mu-nav-indicator/);
  assert.match(tsx, /e\.key === "Escape"/);
});

test("درج المانجا وشريط الأنمي زجاجيان بخفة", () => {
  assert.match(mangaCss, /\.drawer\{background:linear-gradient/);
  assert.match(mangaCss, /overscroll-behavior:contain/);
  assert.match(animeCss, /\.topbar\{background:linear-gradient/);
  assert.match(animeCss, /\.bottomnav a\.active\{background:linear-gradient/);
});
