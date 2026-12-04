import test from "node:test";
import assert from "node:assert/strict";
import {
  PALETTE,
  samuraiCard,
  samuraiSuccess,
  samuraiError,
  samuraiWarning,
  samuraiProgressBar,
} from "../core/design/palette.js";
import {
  quickReplyButton,
  ctaUrlButton,
  openWebviewButton,
  ctaCopyButton,
  singleSelectButton,
  sendInteractiveCard,
  sendSectionMenu,
  sendCarouselCards,
  sendMediaAlbum,
} from "../lib/interactive.js";
import * as cards from "../core/design/cards.js";

test("design/palette: Cyber-Samurai colors & unified cards", () => {
  assert.equal(PALETTE.purple, "#7C3AED");
  assert.equal(PALETTE.gold, "#F5C542");
  assert.equal(PALETTE.bgDeep, "#07040F");
  assert.match(samuraiProgressBar(60), /60%/);
  assert.match(samuraiCard({ title: "اختبار", lines: ["سطر 1"] }), /اختبار/);
  assert.match(samuraiSuccess("نجاح"), /✅/);
  assert.match(samuraiError("خطأ"), /❌/);
  assert.match(samuraiWarning("تنبيه", ["سبب"]), /⚠️/);
});

test("lib/interactive: button builders & safe fallback delivery", async () => {
  const b1 = quickReplyButton("القائمة", ".اوامر");
  assert.equal(b1.name, "quick_reply");
  const b2 = ctaUrlButton("القناة", "https://whatsapp.com/channel/test");
  assert.equal(b2.name, "cta_url");
  const b2w = openWebviewButton("افتح البنك", "https://bank.example.com/bank");
  // بعد إصلاح «صح دون رد»: open_webview يُرسل الآن باسم cta_url المقبول من كل الحسابات
  assert.equal(b2w.name, "cta_url");
  const b2wParams = JSON.parse(b2w.buttonParamsJson);
  assert.equal(b2wParams.webview_interaction, true, "زر الويب يفتح داخل واتساب في النسخ الحديثة");
  assert.equal(b2wParams.url, "https://bank.example.com/bank");
  const b3 = ctaCopyButton("نسخ الكود", "123456");
  assert.equal(b3.name, "cta_copy");
  const b4 = singleSelectButton("الأقسام", [{ title: "عام", rows: [] }]);
  assert.equal(b4.name, "single_select");

  const sent = [];
  const mockConn = {
    sendMessage: async (jid, payload) => {
      sent.push({ jid, payload });
      return { key: { id: "m1" } };
    },
  };

  await sendInteractiveCard(mockConn, "123@s.whatsapp.net", { body: "مرحباً", buttons: [b1] });
  await sendSectionMenu(mockConn, "123@s.whatsapp.net", { body: "الأقسام", sections: [] });
  await sendCarouselCards(mockConn, "123@s.whatsapp.net", {
    body: "أفضل الأنمي",
    cards: [{ title: "ناروتو", body: "تقييم 9.0" }],
  });
  await sendMediaAlbum(mockConn, "123@s.whatsapp.net", [
    { type: "image", media: Buffer.from("img1"), caption: "صورة 1" },
    { type: "image", media: Buffer.from("img2") },
  ]);
  assert.equal(sent.length, 5);
});

test("design/cards: all 9 card renderers are exported and callable", async () => {
  const fns = [
    ["renderWelcomeCard", { name: "أحمد", groupName: "قلعة الساموراي", memberCount: 42 }],
    ["renderProfileCard", { name: "موساشي", rank: "شوغون", level: 18, xp: 16400, nextXp: 17500, cookies: 520, warnings: 0, nickname: "سيد النصلين", clanName: "عشيرة الفجر", favoriteCharacter: "مياموتو موساشي (Lv.5)", wins: 12, achievementsCount: 7, registeredDate: "2026/05/01" }],
    ["renderGachaCard", { name: "مياموتو موساشي الأوحد", anime: "فاجابوند", rarity: "سرية", rarityColor: "#F43F5E", stars: "★★★★★", element: "نور", level: 3, power: 480, hp: 285, atk: 84, def: 52, skill: "أسلوب السماء والأرض", ownerName: "أحمد", isNew: true }],
    ["renderStatsCard", { title: "إحصائيات النظام", metrics: [{ label: "الرام", value: "120 MB" }] }],
    ["renderWarningCard", { name: "مخالف", warnCount: 2, maxWarns: 3, reason: "إرسال روابط" }],
    ["renderLeaderboardCard", { entries: [{ rank: 1, name: "أحمد", score: "150 نقطة" }] }],
    ["renderMenuBannerCard", { ownerName: "موساشي", totalCommands: 392, categoriesCount: 21, ramMB: 98, uptime: "3س 20د" }],
    ["renderAdminCard", { name: "خالد", groupName: "الساموراي", action: "promote", by: "المالك" }],
    ["renderBotIntroCard", { ownerName: "موساشي", totalCommands: 392, modulesCount: 169 }],
  ];
  for (const [name, args] of fns) {
    assert.equal(typeof cards[name], "function");
    const out = await cards[name](args);
    if (out !== null) {
      assert.ok(Buffer.isBuffer(out) && out.length > 5000, `${name} should return a valid PNG buffer`);
      assert.equal(out[0], 0x89);
      assert.equal(out[1], 0x50); // P
      assert.equal(out[2], 0x4e); // N
      assert.equal(out[3], 0x47); // G
    }
  }
});
