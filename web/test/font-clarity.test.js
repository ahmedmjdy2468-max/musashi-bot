import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const css = readFileSync(new URL("../src/musashi.css", import.meta.url), "utf8");
const html = readFileSync(new URL("../index.html", import.meta.url), "utf8");

test("site font is IBM Plex Sans Arabic from Google Fonts with swap", () => {
  assert.match(html, /family=IBM\+Plex\+Sans\+Arabic:wght@400;500;600;700&display=swap/);
  assert.doesNotMatch(html, /Cairo|DM\+Mono/);
  assert.doesNotMatch(css, /Cairo|DM Mono/);
  assert.match(css, /font-family: "IBM Plex Sans Arabic"/);
});

test("text is sharp: antialiased, no negative tracking on headings", () => {
  assert.match(css, /-webkit-font-smoothing: antialiased/);
  assert.match(css, /text-rendering: optimizeLegibility/);
  assert.doesNotMatch(css, /letter-spacing:-\./);
  assert.match(css, /\.mu h1, \.mu h2, \.mu h3, \.mu h4 \{ letter-spacing: 0; text-shadow: none; \}/);
});

test("menu and body sizes are comfortable, contrast raised", () => {
  assert.match(css, /\.mu-nav-item \{[^}]*min-height:48px/);
  assert.match(css, /\.mu-nav-item \{[^}]*font-size:15\.5px/);
  assert.match(css, /--muted: #cdc4da;/);
  assert.match(css, /--faint: #aaa1ba;/);
  assert.doesNotMatch(css, /font-size:(7|8|9|10)px/);
});
