import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { formatUptime, formatMenuDate, formatMainMenu, collectCommandsByCategory } from "../modules/system/menu.js";

test("commands card: status/uptime/date + buttons الأوامر/تنصيب musashi.cv", () => {
  assert.equal(formatUptime(3661), "1 ساعة و1 دقيقة و1 ثانية");
  assert.match(formatMenuDate(new Date("2026-12-31T00:00:00Z")), /الخميس/);
  const grouped = collectCommandsByCategory({ getAllCommands: () => [] }, {});
  const text = formatMainMenu(grouped, {
    prefix: ".", ownerName: "أحمد", isOwnerUser: false, totalCmds: 0,
    uptimeSeconds: 3661, now: new Date("2026-12-31T00:00:00Z"),
  });
  assert.match(text, /الحالة: \*مستقر ومتصل\*/);
  assert.match(text, /وقت التشغيل: \*1 ساعة و1 دقيقة و1 ثانية\*/);
  assert.match(text, /التاريخ:/);
  const src = fs.readFileSync(new URL("../modules/system/menu.js", import.meta.url), "utf8");
  assert.match(src, /title: "📂 الأوامر"/);
  assert.match(src, /display_text: "🌸 تنصيب بوتي"/);
  assert.match(src, /url: OFFICIAL_SITE\.url/); // افتراضياً https://musashi.cv في core/theme.js
});

test("chess: difficulty/undo/sound/player cards/coords/new round", () => {
  const html = fs.readFileSync(new URL("../lib/webgames/html20/chess.html", import.meta.url), "utf8");
  for (const needle of ["سهل", "متوسط", "محترف", "تراجع", "soundBtn", "أنت (الأبيض)", "الخصم (الأسود)", "جولة جديدة", '"abcdefgh"[c]', "🔱 موساشي"]) {
    assert.ok(html.includes(needle), needle);
  }
  assert.doesNotMatch(html, /https?:\/\//);
});

test("20 games: unified Musashi footer/polish, no external refs", () => {
  const dir = new URL("../lib/webgames/html20/", import.meta.url);
  const files = fs.readdirSync(dir).filter((f) => f.endsWith(".html"));
  assert.equal(files.length, 20);
  for (const f of files) {
    const html = fs.readFileSync(path.join(dir.pathname, f), "utf8");
    assert.ok(html.includes('id="musashi-polish"'), f);
    assert.ok(html.includes("🔱 موساشي"), f);
    assert.doesNotMatch(html, /https?:\/\//, f);
  }
});
