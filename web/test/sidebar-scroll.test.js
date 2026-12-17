import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const css = readFileSync(new URL("../src/musashi.css", import.meta.url), "utf8");
const tsx = readFileSync(new URL("../src/MusashiInstall.tsx", import.meta.url), "utf8");

test("sidebar scrolls internally instead of clipping its items", () => {
  assert.match(css, /\.mu-sidebar \{[^}]*height: 100dvh/);
  assert.match(css, /\.mu-sidebar \{[^}]*overflow-y: auto/);
  assert.match(css, /\.mu-sidebar \{[^}]*overscroll-behavior: contain/);
  assert.match(css, /\.mu-sidebar > \* \{ flex-shrink: 0; \}/);
  assert.match(css, /env\(safe-area-inset-bottom/);
});

test("mobile drawer keeps pan-y scrolling and locks body scroll", () => {
  assert.match(css, /touch-action:pan-y/);
  assert.match(tsx, /document\.body\.style\.overflow = "hidden"/);
  assert.match(tsx, /document\.body\.style\.overflow = previousOverflow/);
});
