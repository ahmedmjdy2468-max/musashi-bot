import { spawnSync } from "node:child_process";

const tasks = [
  ["فحص الصياغة", ["scripts/check-syntax.js"]],
  ["فحص الأوامر والتكرارات", ["scripts/check-commands.js"]],
  [
    "اختبارات جميع الوحدات والأنظمة وتدقيق الأوامر",
    [
      "--test",
      "test/aljin-features.test.js",
      "test/design-system.test.js",
      "test/feature-control.test.js",
      "test/reception.test.js",
      "test/sticker.test.js",
      "test/v6-systems.test.js",
      "test/transactions.test.js",
      "test/p1-security.test.js",
      "test/p2-navigation.test.js",
      "test/p3-economy.test.js",
      "test/p4-games.test.js",
      "test/p5-profile.test.js",
      "test/manga.test.js",
      "test/mangasources.test.js",
      "test/animeinfo.test.js",
      "test/webbridge.test.js",
      "test/webadapter.test.js",
      "test/webphone.test.js",
      "test/botdetect.test.js",
      "test/sitecmd.test.js",
      "test/command-audit.test.js",
      "test/control-and-systems.test.js",
    ],
  ],
];

let failed = false;
for (const [label, args] of tasks) {
  console.log(`\n=== ${label} ===`);
  const r = spawnSync(process.execPath, args, { stdio: "inherit", shell: false });
  if (r.error || r.status !== 0) failed = true;
}
process.exitCode = failed ? 1 : 0;
