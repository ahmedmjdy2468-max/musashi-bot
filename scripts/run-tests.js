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
      "test/command-audit.test.js",
      "test/control-and-systems.test.js",
      "test/qrcode.test.js",
      "test/menu-style.test.js",
      "test/sticker-expansion.test.js",
      "test/downloads-expansion.test.js",
      "test/dev-commands.test.js",
      "test/sound-sticker.test.js",
      "test/sticker-api.test.js",
      "test/transferred-features.test.js",
      "test/sticker-pack.test.js",
      "test/edit-search.test.js",
      "test/sub-owner.test.js",
      "test/tools-expansion.test.js",
      "test/shazam.test.js",
      "test/admin-expansion.test.js",
      "test/games-toki.test.js",
      "test/games-web.test.js",
      "test/ai-expansion.test.js",
      "test/subs-extra.test.js",
      "test/bot-info.test.js",
      "test/voice-change.test.js",
      "test/arcade-expansion.test.js",
      "test/clans-hardening.test.js",
      "test/message-templates.test.js",
      "test/bank-web.test.js",
      "test/portal-privacy.test.js",
      "test/v6-hardening.test.js",
  "test/antibot-v6.test.js",
  "test/antibot-undo-v6.test.js",
  "test/apk-v6.test.js",
  "test/story-v6.test.js",
  "test/reception-edge-v6.test.js",
  "test/shukumei-rename.test.js",
  "test/antibad-smart.test.js",
  "test/prefix-security.test.js",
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
