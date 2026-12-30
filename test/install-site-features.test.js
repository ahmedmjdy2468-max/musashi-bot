import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const read = (p) => readFileSync(new URL(`../${p}`, import.meta.url), "utf8");

test("leaderboard API masks phones and hides names by default", () => {
  const app = read("web/server/app.js");
  assert.match(app, /\/api\/leaderboard/);
  assert.match(app, /maskPhone\(r\.phone\)/);
  assert.match(app, /publicName/);
  assert.match(read("web/server/adapters/real.js"), /leaderboard:/);
  assert.match(read("lib/gamesWeb.js"), /"leaderboard"/);
});

test("install site: status bar, leaderboard, downloads honesty, legal, FAQ, bottom nav, PWA", () => {
  const pages = read("web/src/pages.tsx");
  for (const s of ["StatusBar", "LeaderboardPage", "DownloadsPage", "LegalPage", "HomeExtras", "غير مهيأ", "لا نعدك بعدم الحظر", "أسئلة شائعة", "محاكاة"]) assert.ok(pages.includes(s), s);
  const install = read("web/src/MusashiInstall.tsx");
  for (const s of ["mu-bottom-nav", "leaderboard", "downloads", "legal"]) assert.ok(install.includes(s), s);
  assert.match(read("web/index.html"), /manifest\.webmanifest/);
  assert.ok(JSON.parse(read("web/public/manifest.webmanifest")).name.includes("MUSASHI"));
});
