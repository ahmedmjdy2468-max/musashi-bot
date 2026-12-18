import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

import UltraDB from "../core/UltraDB.js";
import { getBalance, setBalance } from "../lib/economy/currency.js";
import { withLock, clearAllLocks } from "../core/locks.js";
import { isFeatureEnabled, setFeatureEnabled } from "../core/features.js";
import {
  registerSamurai,
  createClan,
  joinClan,
  leaveClan,
  competeClanWar,
  awardSamuraiXP,
  grantReward,
  getSamuraiProfile,
  getSamuraiRankings,
  listClans,
  DAILY_BONUS_XP_CAP,
  DAILY_BONUS_COOKIES_CAP,
} from "../core/samurai.js";
import {
  pullCharacter,
  grantReceptionCharacter,
  getCollection,
  setFavoriteCharacter,
  upgradeCharacter,
  sellCharacter,
  proposeTrade,
  acceptTrade,
  rejectTrade,
  clearPendingTrades,
  RARITIES,
  GACHA_TIERS,
  PULL_COST,
} from "../core/gacha.js";
import {
  getWeaponInfo,
  getWeaponsInventory,
  buyWeapon,
  sellWeapon,
  equipWeapon,
  upgradeWeapon,
  createDuelChallenge,
  acceptDuel,
  performDuelAction,
  getDuelHistory,
  getDuelLeaderboard,
  cleanupExpiredDuels,
  clearAllDuels,
} from "../core/duels.js";
import {
  createAntiSpamGuard,
  normalizeSpamText,
  computeTextSimilarity,
  inspectMentions,
  inspectDisruptiveText,
  extractMediaFingerprint,
} from "../core/anti-spam.js";
import {
  applyViolation,
  getWarningCount,
  setViolationPunishment,
  resetAllWarnings,
} from "../core/warningSystem.js";
import { getSecurityEvents } from "../core/securityLog.js";
import { containsLink } from "../modules/auto/anti-link.js";
import antiSpamHook from "../modules/auto/anti-spam.js";
import {
  getUserQuests,
  recordQuestProgress,
  recordGenuineActivity,
  claimCompletedQuests,
  clearQuestTracker,
} from "../core/quests.js";
import { trackMessageActivity, trackCommandUsage } from "../core/analytics.js";
import ownerDashboardHandler, { buildOwnerDashboardData } from "../modules/owner/owner_dashboard.js";
import { getCommandDoc } from "../core/commandDocs.js";
import {
  buyShopItem,
  useShopItem,
  getUserBag,
  consumeShieldIfAvailable,
  transferCookies,
  TRANSFER_DAILY_LIMIT,
} from "../core/shop.js";
import {
  BOSS_ROSTER,
  RAID_DURATION_MS,
  RAID_COOLDOWN_MS,
  spawnBossRaid,
  strikeBoss,
  getActiveRaid,
  getRaidLeaderboard,
  getRaidCooldownRemaining,
  cleanupExpiredRaids,
  distributeBossBudget,
  clearAllRaids,
} from "../core/bossRaid.js";
import giftHandler from "../modules/bank/gift.js";
import triviaHandler, { triviaQuestions } from "../modules/games/trivia.js";
import challengesHandler from "../modules/games/challenges.js";
import xoHandler from "../modules/games/xo.js";
import connect4Handler from "../modules/games/connect4.js";
import chessHandler from "../modules/games/chess.js";
import { gameSessions } from "../lib/games/sessionStore.js";
import snakesHandler from "../modules/games/snakes.js";
import foxHandler from "../modules/games/fox.js";
import countryHandler from "../modules/games/country.js";
import breakHandler from "../modules/games/break.js";
import gamesTypingHandler from "../modules/games/games.js";
import eyeHandler from "../modules/games/eye.js";
import { antiSpamGuard } from "../core/anti-spam.js";

function setupTempDB() {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "musashi-v6-test-"));
  const dbPath = path.join(tmpDir, "database.json");
  global.db = new UltraDB(dbPath);
  clearAllLocks();
  clearPendingTrades();
  clearAllDuels();
  clearAllRaids();
  clearQuestTracker();
  global.__musashiWarnProcessed = new Set();
  return { tmpDir, dbPath };
}

function cleanupTempDir(tmpDir) {
  try {
    global.db?.flushSync?.();
  } catch {}
  try {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  } catch {}
}

test("1) Samurai & Clans: register, create/join/leave clan, war cooldown & XP cap anti-abuse", async () => {
  const { tmpDir } = setupTempDB();
  try {
    const u1 = "1111111111@s.whatsapp.net";
    const u2 = "2222222222@s.whatsapp.net";

    const reg = await registerSamurai(u1, "موساشي");
    assert.equal(reg.ok, true);
    assert.equal(reg.alreadyRegistered, false);
    assert.equal(global.db.users[u1].xp, 50);
    assert.equal(getBalance(global.db.users[u1]), 100);

    // إعادة التسجيل لا تمنح مكافأة مكررة
    const reg2 = await registerSamurai(u1, "موساشي");
    assert.equal(reg2.alreadyRegistered, true);
    assert.equal(getBalance(global.db.users[u1]), 100);

    // تأسيس عشيرة: يجب رفض العضو المبتدئ (مستوى < 5 أو انتصارات < 3 أو كوكيز < 3000)
    const failClan = await createClan(u1, "عشيرة الفجر");
    assert.equal(failClan.ok, false);

    // استيفاء شروط النخبة (Lv.5 = 1200 XP + 3 انتصارات + 3500 كوكيز)
    global.db.users[u1].xp = 1300;
    global.db.users[u1].samurai.wins = 3;
    setBalance(global.db.users[u1], 3500);
    const okClan = await createClan(u1, "عشيرة الفجر");
    assert.equal(okClan.ok, true);
    assert.equal(okClan.clan.name, "عشيرة الفجر");
    assert.equal(getBalance(global.db.users[u1]), 500);

    // انضمام عضو ثانٍ
    const joined = await joinClan(u2, "عشيرة الفجر");
    assert.equal(joined.ok, true);
    assert.equal(joined.clan.members.length, 2);

    // حرب العشائر + منع التكرار بالتبريد
    const now = Date.now();
    const war1 = await competeClanWar(u1, { now });
    assert.equal(war1.ok, true);
    assert.ok(war1.pointsGained > 0);

    const war2 = await competeClanWar(u1, { now: now + 5_000 });
    assert.equal(war2.ok, false);
    assert.equal(war2.cooldown, true);

    // الحد اليومي لـ XP الإضافي لمنع الاستغلال
    const capRes = awardSamuraiXP(u1, { xp: DAILY_BONUS_XP_CAP + 500, now });
    assert.equal(capRes.capped, true);

    // مغادرة القائد تنقل القيادة للعضو الثاني
    const left = await leaveClan(u1);
    assert.equal(left.ok, true);
    assert.equal(left.newLeader, u2);
    assert.equal(listClans().length, 1);

    // مغادرة آخر عضو تحلّ العشيرة
    const left2 = await leaveClan(u2);
    assert.equal(left2.disbanded, true);
    assert.equal(listClans().length, 0);

    const ranks = getSamuraiRankings(5);
    assert.ok(ranks.length >= 1);
    assert.ok(getSamuraiProfile(u1).achievementsCount >= 3);
  } finally {
    cleanupTempDir(tmpDir);
  }
});

test("2) Anime Gacha: multi-tier banners (500..8000), reception starter link, upgrade, sell, 2-party trade", async () => {
  const { tmpDir } = setupTempDB();
  try {
    const u1 = "3333333333@s.whatsapp.net";
    const u2 = "4444444444@s.whatsapp.net";
    setBalance(global.db.users[u1], 3000);
    setBalance(global.db.users[u2], 3000);

    // اختبار ربط الاستقبال بشخصية الأنمي (تُضاف تلقائياً كشخصية بداية ولا تُباع)
    const starter = grantReceptionCharacter(u1, { nickname: "ياماتو", animeTitle: "ون بيس" });
    assert.equal(starter.ok, true);
    assert.equal(getCollection(u1).characters[0].name, "ياماتو");
    assert.equal(getCollection(u1).characters[0].isReceptionStarter, true);
    const cannotSellStarter = await sellCharacter(u1, "1");
    assert.equal(cannotSellStarter.ok, false);

    // اختبار بوابة برونزي (500 كوكيز): لا تُخرج أبداً شخصية أسطورية أو سرية
    const t0 = 1_700_000_000_000;
    const p1 = await pullCharacter(u1, { tier: "برونزي", now: t0 });
    assert.equal(p1.ok, true);
    assert.ok(["عادية", "نادرة"].includes(p1.character.rarity));
    assert.equal(getBalance(global.db.users[u1]), 3000 - GACHA_TIERS["برونزي"].cost);
    assert.equal(PULL_COST, 500);

    // البوابة الذهبية والأسطورية مقفولة على المبتدئ (مستوى أقل من المطلوب)
    const lockedGold = await pullCharacter(u1, { tier: "ذهبي", now: t0 + 20_000 });
    assert.equal(lockedGold.ok, false);
    assert.equal(lockedGold.levelLocked, true);

    // منع السحب المتكرر أثناء التبريد
    const p1Spam = await pullCharacter(u1, { tier: "برونزي", now: t0 + 1_000 });
    assert.equal(p1Spam.ok, false);
    assert.equal(p1Spam.cooldown, true);

    const p2 = await pullCharacter(u2, { tier: "برونزي", now: t0 });
    assert.equal(p2.ok, true);

    // تطوير الشخصية الثانية في u1 (الأولى هي شخصية الاستقبال)
    const up = await upgradeCharacter(u1, "2");
    assert.equal(up.ok, true);
    assert.equal(up.stats.level, 2);

    // تعيين مفضلة
    const fav = setFavoriteCharacter(u1, "2");
    assert.equal(fav.ok, true);

    // عرض تبادل بموافقة الطرفين (شخصية #2 من u1 مع #1 من u2)
    const prop = proposeTrade({
      fromJid: u1,
      toJid: u2,
      chatId: "grp@g.us",
      offerSelector: "2",
      requestSelector: "1",
      now: t0,
    });
    assert.equal(prop.ok, true);

    // لا يمكن بيع الشخصية المحجوزة في تبادل
    const blockedSell = await sellCharacter(u1, "2", { now: t0 + 500 });
    assert.equal(blockedSell.ok, false);

    // لا يمكن للعارض قبول عرضه بنفسه
    const selfAccept = await acceptTrade(u1, prop.trade.id, { now: t0 + 1000 });
    assert.equal(selfAccept.ok, false);

    // موافقة الطرف الثاني تتم التبادل ذرّياً
    const accepted = await acceptTrade(u2, prop.trade.id, { now: t0 + 2000 });
    assert.equal(accepted.ok, true);
    assert.equal(getCollection(u1).characters[1].uid, p2.character.uid);
    assert.equal(getCollection(u2).characters[0].uid, p1.character.uid);

    // بيع شخصية غير محجوزة يعيد كوكيز
    const balBefore = getBalance(global.db.users[u1]);
    const sold = await sellCharacter(u1, "2", { now: t0 + 3000 });
    assert.equal(sold.ok, true);
    assert.ok(getBalance(global.db.users[u1]) > balBefore);

    // اختبار رفض التبادل
    await pullCharacter(u1, { tier: "برونزي", now: t0 + 30_000 });
    const prop2 = proposeTrade({ fromJid: u1, toJid: u2, chatId: "grp@g.us", offerSelector: "2", requestSelector: "1", now: t0 + 30_000 });
    assert.equal(prop2.ok, true);
    const rej = rejectTrade(u1, prop2.trade.id, { now: t0 + 31_000 });
    assert.equal(rej.ok, true);
  } finally {
    cleanupTempDir(tmpDir);
  }
});

test("3) Duels & Weapons Shop: buy/equip/upgrade/sell weapons, battle, anti-concurrent & timeout", async () => {
  const { tmpDir } = setupTempDB();
  try {
    const p1 = "5555555555@s.whatsapp.net";
    const p2 = "6666666666@s.whatsapp.net";
    const p3 = "7777777777@s.whatsapp.net";
    setBalance(global.db.users[p1], 3000);
    setBalance(global.db.users[p2], 3000);

    // لا يمكن بيع سيف التدريب الخشبي المجاني
    const cannotSellWood = await sellWeapon(p1, "1");
    assert.equal(cannotSellWood.ok, false);

    // شراء خنجر الكوناي (600 كوكيز) وتجهيزه تلقائياً
    const bought = await buyWeapon(p1, "2");
    assert.equal(bought.ok, true);
    assert.equal(bought.autoEquipped, true);
    assert.equal(getWeaponsInventory(p1).weapons.length, 2);

    // السلاح الأسطوري مقفول على المبتدئ (شرط Lv.14)
    const lockedSword = await buyWeapon(p1, "7");
    assert.equal(lockedSword.ok, false);
    assert.equal(lockedSword.levelLocked, true);

    // تطوير السلاح المجهّز
    const wBefore = getWeaponInfo(p1);
    const wUp = await upgradeWeapon(p1);
    assert.equal(wUp.ok, true);
    assert.equal(wUp.weapon.level, wBefore.level + 1);
    assert.ok(wUp.weapon.atkBonus > wBefore.atkBonus);

    // تبديل السلاح وبيعه
    assert.equal(equipWeapon(p1, "1").ok, true);
    const balPreSell = getBalance(global.db.users[p1]);
    const soldWpn = await sellWeapon(p1, "2");
    assert.equal(soldWpn.ok, true);
    assert.ok(getBalance(global.db.users[p1]) > balPreSell);

    // سحب شخصية لكل مقاتل
    await pullCharacter(p1, { tier: "برونزي", now: 1000 });
    await pullCharacter(p2, { tier: "برونزي", now: 1000 });

    const t0 = 5_000;
    const chal = createDuelChallenge({ chatId: "g1@g.us", challengerJid: p1, targetJid: p2, now: t0 });
    assert.equal(chal.ok, true);

    // منع التداخل (p1 مشغول بمبارزة معلّقة)
    const clash = createDuelChallenge({ chatId: "g1@g.us", challengerJid: p1, targetJid: p3, now: t0 });
    assert.equal(clash.ok, false);

    // قبول المبارزة
    const acc = await acceptDuel(p2, { now: t0 + 1000 });
    assert.equal(acc.ok, true);

    // لا يجوز لـ p2 اللعب قبل دوره
    const outOfTurn = await performDuelAction(p2, "attack", { now: t0 + 2000 });
    assert.equal(outOfTurn.ok, false);

    // خوض الجولات حتى النهاية
    let finished = null;
    let step = 0;
    let curTime = t0 + 3000;
    while (!finished && step < 40) {
      const actor = acc.duel.turnJid;
      const move = step === 0 ? "skill" : step === 1 ? "defend" : "attack";
      const turn = await performDuelAction(actor, move, { now: curTime });
      assert.equal(turn.ok, true);
      if (turn.finished) finished = turn;
      step++;
      curTime += 2000;
    }

    assert.ok(finished, "يجب أن تنتهي المبارزة بفائز محدد");
    assert.ok(finished.rewardCookies > 0);
    assert.equal(getDuelHistory(5).length, 1);
    assert.equal(getDuelLeaderboard(5)[0].wins, 1);

    // اختبار انتهاء المهلة التلقائي للتحدي
    const chal2 = createDuelChallenge({ chatId: "g1@g.us", challengerJid: p1, targetJid: p3, now: 100_000 });
    assert.equal(chal2.ok, true);
    const expired = cleanupExpiredDuels(100_000 + 120_000);
    assert.equal(expired.length, 1);
  } finally {
    cleanupTempDir(tmpDir);
  }
});

test("4) Enhanced Anti-Spam, Warnings, Configurable Punishments, Security Log & Sub-bot Safety", async () => {
  const { tmpDir } = setupTempDB();
  try {
    const guard = createAntiSpamGuard({ maxDuplicates: 3, maxMessages: 6 });
    const chatId = "sec-group@g.us";
    const sender = "8888888888@s.whatsapp.net";

    // تطبيع المسافات والتشكيل والرموز
    assert.equal(normalizeSpamText("مَـرْحَباً!!!   بِكُمْ"), normalizeSpamText("مرحبا بكم"));

    // كشف التكرار المتحايل
    const r1 = guard.inspect({ chatId, sender, text: "اشتركوا في العرض الحصري الآن!!!", now: 1000 });
    const r2 = guard.inspect({ chatId, sender, text: "اشتركوا   في   العَرض  الحصري  الان", now: 2000 });
    const r3 = guard.inspect({ chatId, sender, text: "اشتركوا في العرض الحصري الان...", now: 3000 });
    assert.equal(r1.blocked, false);
    assert.equal(r2.blocked, false);
    assert.equal(r3.blocked, true);
    assert.equal(r3.isDuplicate, true);

    // كشف التشابه القريب دون false positive على الكلمات القصيرة الطبيعية
    const guard2 = createAntiSpamGuard({ maxDuplicates: 3 });
    assert.equal(guard2.inspect({ chatId, sender: "n1@s.whatsapp.net", text: "هلا", now: 1000 }).blocked, false);
    assert.equal(guard2.inspect({ chatId, sender: "n1@s.whatsapp.net", text: "هلا", now: 2000 }).blocked, false);
    assert.equal(guard2.inspect({ chatId, sender: "n1@s.whatsapp.net", text: "هلا", now: 3000 }).blocked, false);
    assert.ok(computeTextSimilarity("عروض مجانية رائعة لكل أعضاء المجموعة الآن", "عروض مجانية رائعة لكل اعضاء المجموعه الان!") >= 0.84);

    // كشف تكرار الوسائط والملصقات
    const fp = extractMediaFingerprint({
      message: { stickerMessage: { fileSha256: Buffer.from("abc123"), fileLength: 1024, mimetype: "image/webp" } },
    });
    assert.ok(fp?.fingerprint);
    assert.equal(guard2.inspectMedia({ chatId, sender, mediaFingerprint: fp.fingerprint, now: 1000 }).blocked, false);
    assert.equal(guard2.inspectMedia({ chatId, sender, mediaFingerprint: fp.fingerprint, now: 2000 }).blocked, false);
    assert.equal(guard2.inspectMedia({ chatId, sender, mediaFingerprint: fp.fingerprint, now: 3000 }).blocked, true);

    // كشف المنشن والنص التخريبي والدخول والخروج المتكرر والروابط المتحايلة
    assert.equal(inspectMentions({ mentionCount: 10 }).blocked, true);
    assert.equal(inspectMentions({ mentionCount: 3 }).blocked, false);
    assert.equal(inspectDisruptiveText({ text: "أ".repeat(3000) }).blocked, true);
    assert.equal(inspectDisruptiveText({ text: "م" + "\u064E".repeat(60) }).blocked, true);
    assert.equal(containsLink("discord.gg/abc123"), true);
    assert.equal(containsLink("xn--test-abc.com/path"), true);
    assert.equal(containsLink("مرحباً بكم في المجموعة"), false);

    for (let i = 0; i < 3; i++) {
      assert.equal(guard2.inspectMembershipChurn({ chatId, sender: "raid@s.whatsapp.net", now: 1000 + i * 1000 }).flagged, false);
    }
    assert.equal(guard2.inspectMembershipChurn({ chatId, sender: "raid@s.whatsapp.net", now: 5000 }).flagged, true);

    // نظام التحذيرات الموحد + عقوبة الكتم عند 3/3 + عدم تكرار نفس الرسالة + سجل الحماية
    const sent = [];
    const kicks = [];
    const mockConn = {
      sendMessage: async (jid, payload) => sent.push({ jid, payload }),
      groupParticipantsUpdate: async (jid, users, act) => kicks.push({ jid, users, act }),
    };

    setViolationPunishment(chatId, "antispam", "mute");
    const m1 = { chat: chatId, sender, key: { id: "msg-1" }, isOwner: false, isAdmin: false };
    const v1 = await applyViolation(mockConn, m1, { reasonLabel: "تكرار الرسائل", violationType: "antispam", isDuplicate: true });
    assert.equal(v1.count, 1);

    // نفس معرف الرسالة لا يضاعف التحذير
    const v1Dup = await applyViolation(mockConn, m1, { reasonLabel: "تكرار الرسائل", violationType: "antispam", isDuplicate: true });
    assert.equal(v1Dup.duplicate, true);
    assert.equal(getWarningCount(chatId, sender), 1);

    await applyViolation(mockConn, { ...m1, key: { id: "msg-2" } }, { reasonLabel: "تكرار الرسائل", violationType: "antispam", isDuplicate: true });
    const v3 = await applyViolation(mockConn, { ...m1, key: { id: "msg-3" } }, { reasonLabel: "تكرار الرسائل", violationType: "antispam", isDuplicate: true });
    assert.equal(v3.muted, true);
    assert.equal(v3.kicked, false);
    assert.equal(kicks.length, 0);
    assert.ok(global.db.groups[chatId].mute.includes(sender));
    assert.ok(getSecurityEvents({ chatId }).length >= 3);

    // استثناء البوت الفرعي والمشرفين
    setFeatureEnabled("antimention", true, { chatId, isGroup: true });
    const subBlocked = await antiSpamHook(
      { isGroup: true, chat: chatId, sender, mentionedJid: Array(10).fill("1@s.whatsapp.net"), text: "hi" },
      { conn: mockConn, bot: { isSubBot: true } }
    );
    assert.equal(subBlocked, false);
    resetAllWarnings(chatId);
  } finally {
    cleanupTempDir(tmpDir);
  }
});

test("5) Quests, Anti-Fake Activity, Owner Dashboard Security & UltraDB Persistence Across Restart", async () => {
  const { tmpDir, dbPath } = setupTempDB();
  try {
    const user = "9999999999@s.whatsapp.net";
    const chatId = "active-grp@g.us";
    const t0 = 1_750_000_000_000;

    // المهام: تجاهل السبام والتكرار والرسائل القصيرة
    assert.equal(recordGenuineActivity(user, chatId, "ها", { now: t0 }), false);
    assert.equal(recordGenuineActivity(user, chatId, "رسالة طبيعية مفيدة في المجموعة", { isSpam: true, now: t0 }), false);
    assert.equal(recordGenuineActivity(user, chatId, "رسالة طبيعية مفيدة في المجموعة", { now: t0 }), true);
    // رسالة ثانية خلال أقل من 4 ثوانٍ تُرفض
    assert.equal(recordGenuineActivity(user, chatId, "رسالة ثانية سريعة جداً", { now: t0 + 1000 }), false);

    recordQuestProgress(user, "game", 1, { now: t0 });
    const qState = getUserQuests(user, { now: t0 });
    assert.ok(qState.claimableCount >= 2); // daily_login + daily_game

    const claim1 = await claimCompletedQuests(user, { now: t0 });
    assert.equal(claim1.ok, true);
    assert.ok(claim1.totalCookies > 0 && claim1.totalXp > 0);

    // منع الاستلام المكرر لنفس المهام
    const claim2 = await claimCompletedQuests(user, { now: t0 + 5000 });
    assert.equal(claim2.ok, false);
    assert.equal(claim2.noneAvailable, true);

    // لوحة إحصائيات المالك: رفض غير المالك + منع تسريب ENV
    let nonOwnerReply = "";
    await ownerDashboardHandler(
      { chat: chatId, sender: user, isOwner: false, reply: (t) => (nonOwnerReply = t) },
      { conn: {}, bot: {} }
    );
    assert.match(nonOwnerReply, /للمالك فقط|لمالك النسخة فقط/);

    trackMessageActivity({ chatId, sender: user, isGroup: true });
    trackCommandUsage("ساموراي");
    const dash = buildOwnerDashboardData({ conn: { user: { id: "bot@s.whatsapp.net" } }, bot: {} });
    assert.ok(dash.totalMessages >= 1);
    assert.ok(dash.ramRssMB > 0);
    assert.match(dash.connectionStatus, /متصل/);
    assert.equal(JSON.stringify(dash).includes("BOT_PHONE_NUMBER"), false);

    // حفظ قاعدة البيانات وإعادة قراءتها في مثيل UltraDB جديد تماماً (محاكاة Restart)
    setFeatureEnabled("samurai", false, { chatId, isGroup: true });
    assert.equal(isFeatureEnabled("samurai", { chatId, isGroup: true }), false);
    global.db.flushSync();

    const reloaded = new UltraDB(dbPath);
    global.db = reloaded;
    assert.equal(isFeatureEnabled("samurai", { chatId, isGroup: true }), false);
    assert.ok(getBalance(reloaded.users[user]) > 0);
    assert.ok(reloaded.analytics.totalMessages >= 1);

    // التحقق من قفل التزامن
    const lockRes = await withLock("test:mutex", async () => {
      const inner = await withLock("test:mutex", async () => "should-not-run");
      assert.equal(inner.locked, true);
      return "ok";
    });
    assert.equal(lockRes.result, "ok");

    // التحقق من وجود شرح شفاف لكل أمر جديد
    for (const cmd of [
      "ساموراي", "سحب", "مبارزة", "مهامي", "استلام", "لوحة_المالك", "سجل_الحماية", "عقوبة_الحماية",
      "المتجر", "شراء", "حقيبتي", "استخدام", "رصيدي", "تحويل_مون" // الاسم الرسمي بعد هجرة العملة (القديم مرادف يعمل), "غارة", "ضرب_الزعيم", "متصدري_الغارة",
    ]) {
      const doc = getCommandDoc(cmd);
      assert.ok(doc.length > 25 && !doc.startsWith("تنفيذ أمر"), `الشرح ناقص للأمر: ${cmd}`);
    }
  } finally {
    cleanupTempDir(tmpDir);
  }
});

test("6) General Shop, Bag, Buffs (Shield/XP x2/VIP/Tickets), Cookie Transfer & Cooperative Boss Raid", async () => {
  const { tmpDir } = setupTempDB();
  try {
    const u1 = "1212121212@s.whatsapp.net";
    const u2 = "2323232323@s.whatsapp.net";
    const chatId = "raid-grp@g.us";
    const t0 = 1_760_000_000_000;

    // منح رصيد ومستوى كافٍ للاختبار (Lv.6 = 1800 XP)
    await registerSamurai(u1, "ساسكي");
    await registerSamurai(u2, "ناروتو");
    global.db.users[u1].xp = 2000;
    setBalance(global.db.users[u1], 30000);
    global.db.users[u2].xp = 800;
    setBalance(global.db.users[u2], 2000);

    // 1) درع الحماية من السرقة: شراء وتفعيل واستهلاك شحنة (3 -> 2)
    const buyShield = await buyShopItem(u1, "1");
    assert.equal(buyShield.ok, true);
    assert.equal(getUserBag(u1).items.length, 1);
    const useShield = await useShopItem(u1, "1", { now: t0 });
    assert.equal(useShield.ok, true);
    const s1 = consumeShieldIfAvailable(u1);
    assert.equal(s1.shielded, true);
    assert.equal(s1.remaining, 2);

    // 2) جرعة الخبرة ×2 + وسام النخبة VIP (+15% كوكيز)
    assert.equal((await buyShopItem(u1, "2")).ok, true);
    assert.equal((await useShopItem(u1, "1", { now: t0 })).ok, true); // slot 1 after shield consumed
    assert.equal((await buyShopItem(u1, "6")).ok, true); // elite_vip
    assert.equal((await useShopItem(u1, "1", { now: t0 })).ok, true);
    assert.equal(global.db.users[u1].premium, true);

    const boosted = awardSamuraiXP(u1, { xp: 50, cookies: 100, now: t0 + 1000 });
    assert.equal(boosted.xpAdded, 100); // ×2 XP active!
    assert.equal(boosted.cookiesAdded, 115); // +15% VIP active!

    // 3) تذكرة استدعاء فضية (سحب مجاني عبر التذكرة)
    assert.equal((await buyShopItem(u1, "3")).ok, true);
    const ticketPull = await useShopItem(u1, "1", { now: t0 + 2000 });
    assert.equal(ticketPull.ok, true);
    assert.ok(ticketPull.pullResult?.ok);
    assert.equal(getCollection(u1).characters.length, 1);

    // 4) التحويل الآمن للكوكيز (ضريبة 5% + حد يومي 5000)
    const xfer = await transferCookies(u1, u2, "1000", { now: t0 });
    assert.equal(xfer.ok, true);
    assert.equal(xfer.tax, 50);
    assert.equal(xfer.net, 950);
    const overLimit = await transferCookies(u1, u2, String(TRANSFER_DAILY_LIMIT), { now: t0 + 1000 });
    assert.equal(overLimit.ok, false);

    // 5) غارة الزعيم الجماعية (استدعاء + تبريد الضربة + هزيمة تعاونية + MVP + إنجاز + تبريد الغارة)
    const spawned = await spawnBossRaid(chatId, { now: t0, bossIndex: 0 }); // forest_oni 2200 HP
    assert.equal(spawned.ok, true);
    assert.equal(spawned.alreadyActive, false);

    const h1 = await strikeBoss(chatId, u1, "ساسكي", { now: t0 + 1000 });
    assert.equal(h1.ok, true);
    assert.ok(h1.damage >= 18);

    // منع السبام بالضرب أثناء الـ 15 ثانية
    const hSpam = await strikeBoss(chatId, u1, "ساسكي", { now: t0 + 3000 });
    assert.equal(hSpam.ok, false);
    assert.equal(hSpam.cooldown, true);

    // مشاركة اللاعب الثاني وعرض المتصدرين
    const h2 = await strikeBoss(chatId, u2, "ناروتو", { now: t0 + 2000 });
    assert.equal(h2.ok, true);
    const board = getRaidLeaderboard(chatId, t0 + 2500);
    assert.equal(board.ranking.length, 2);

    // استكمال الضرب حتى إسقاط الزعيم
    let defeated = null;
    let clock = t0 + 20_000;
    for (let i = 0; i < 80 && !defeated; i++) {
      const actor = i % 3 === 0 ? u2 : u1; // u1 deals more total damage -> MVP
      const res = await strikeBoss(chatId, actor, actor === u1 ? "ساسكي" : "ناروتو", { now: clock });
      assert.equal(res.ok, true);
      if (res.defeated) defeated = res;
      clock += 20_000;
    }

    assert.ok(defeated, "يجب إسقاط الزعيم بعد الضربات المتتالية");
    assert.equal(defeated.payouts.length, 2);
    assert.equal(defeated.payouts[0].jid, u1);
    assert.equal(defeated.payouts[0].isMvp, true);
    assert.ok(global.db.users[u1].samurai.achievements.includes("boss_slayer"));
    assert.ok(global.db.users[u2].samurai.achievements.includes("boss_slayer"));

    // منع بدء غارة جديدة فوراً خلال التبريد
    const tooSoon = await spawnBossRaid(chatId, { now: clock + 5000 });
    assert.equal(tooSoon.ok, false);
    assert.equal(tooSoon.cooldown, true);
  } finally {
    cleanupTempDir(tmpDir);
  }
});

test("7) Boss Raid UltraDB Persistence: active raid, participants, damage, hits, post-restart cooldown & safe expired cleanup", async () => {
  const { tmpDir, dbPath } = setupTempDB();
  try {
    const chatA = "persist-raid-a@g.us";
    const chatB = "persist-raid-b@g.us";
    const chatC = "persist-raid-c@g.us";
    const u1 = "7100000001@s.whatsapp.net";
    const u2 = "7100000002@s.whatsapp.net";
    const t0 = 1_770_000_000_000;

    // 1) بدء غارة في chatA وتوجيه ضربتين
    const spA = await spawnBossRaid(chatA, { now: t0, bossIndex: 0 });
    assert.equal(spA.ok, true);
    const hit1 = await strikeBoss(chatA, u1, "موساشي", { now: t0 + 1000 });
    const hit2 = await strikeBoss(chatA, u2, "زورو", { now: t0 + 2000 });
    assert.equal(hit1.ok, true);
    assert.equal(hit2.ok, true);

    const hpBeforeRestart = hit2.raid.hp;
    const expiresBeforeRestart = hit2.raid.expiresAt;
    const totalHitsBefore = hit2.raid.totalHits;

    // حفظ قاعدة البيانات ومحاكاة إعادة التشغيل الكامل بإنشاء مثيل UltraDB جديد
    global.db.flushSync();
    global.db = new UltraDB(dbPath);

    // 2) التحقق من استعادة الغارة بالكامل (الوقت، المشاركون، الضرر، الضربات)
    const restored = getActiveRaid(chatA, t0 + 5000);
    assert.ok(restored, "يجب استعادة الغارة النشطة من UltraDB بعد إعادة التشغيل");
    assert.equal(restored.boss.id, "forest_oni");
    assert.equal(restored.hp, hpBeforeRestart);
    assert.equal(restored.expiresAt, expiresBeforeRestart);
    assert.equal(restored.totalHits, totalHitsBefore);
    assert.equal(restored.damageByPlayer[u1].totalDamage, hit1.damage);
    assert.equal(restored.damageByPlayer[u1].hits, 1);
    assert.equal(restored.damageByPlayer[u2].totalDamage, hit2.damage);
    assert.equal(restored.damageByPlayer[u2].hits, 1);

    // تبريد ضربة اللاعب (15 ثانية) ما زال محفوظاً بعد إعادة التشغيل
    const hitTooSoon = await strikeBoss(chatA, u1, "موساشي", { now: t0 + 6000 });
    assert.equal(hitTooSoon.ok, false);
    assert.equal(hitTooSoon.cooldown, true);

    // 3) إسقاط الزعيم ثم إعادة التشغيل للتحقق من عدم إمكانية تجاوز فترة التبريد
    // كل لاعب يضرب كل 16 ثانية بالتناوب (8 ثوانٍ بين ضربة u1 وضربة u2) فتهزم الغارة ضمن مدة الـ 20 دقيقة
    let clock = t0 + 20_000;
    let defeated = null;
    for (let i = 0; i < 140 && !defeated; i++) {
      const actor = i % 2 === 0 ? u1 : u2;
      const r = await strikeBoss(chatA, actor, actor === u1 ? "موساشي" : "زورو", { now: clock });
      assert.equal(r.ok, true);
      if (r.defeated) defeated = r;
      clock += 8_000;
    }
    assert.ok(defeated, "يجب إسقاط الزعيم بعد الاستعادة");

    // إعادة تشغيل كاملة بعد الهزيمة
    global.db.flushSync();
    global.db = new UltraDB(dbPath);

    assert.equal(getActiveRaid(chatA, clock + 1000), null);
    assert.ok(getRaidCooldownRemaining(chatA, clock + 1000) > 0);
    const bypassAttempt = await spawnBossRaid(chatA, { now: clock + 10_000 });
    assert.equal(bypassAttempt.ok, false);
    assert.equal(bypassAttempt.cooldown, true);

    // 4) التنظيف الآمن للغارات المنتهية مع الحفاظ على الغارة النشطة وفترة التبريد السارية
    const spB = await spawnBossRaid(chatB, { now: clock + 10_000, bossIndex: 1 }); // ستنتهي عند clock + 10_000 + 20m
    assert.equal(spB.ok, true);
    const spC = await spawnBossRaid(chatC, { now: clock + 15 * 60_000, bossIndex: 1 }); // ستنتهي عند clock + 35m
    assert.equal(spC.ok, true);

    const checkAt = clock + 22 * 60_000; // chatB انتهت (>20m)، chatC نشطة، وتبريد chatA لا يزال سارياً (<30m)
    const cleaned = cleanupExpiredRaids(checkAt);
    assert.deepEqual(cleaned, [chatB]);
    assert.equal(getActiveRaid(chatB, checkAt), null);
    assert.ok(getActiveRaid(chatC, checkAt), "يجب ألا يحذف التنظيف الغارات النشطة");
    assert.ok(getRaidCooldownRemaining(chatA, checkAt) > 0, "يجب الحفاظ على تبريد chatA الساري");

    // بعد انقضاء فترة التبريد الكاملة لـ chatA يُسمح باستدعاء زعيم جديد
    const afterCooldown = await spawnBossRaid(chatA, { now: clock + RAID_COOLDOWN_MS + 1000, bossIndex: 0 });
    assert.equal(afterCooldown.ok, true);
    assert.equal(afterCooldown.alreadyActive, false);
  } finally {
    cleanupTempDir(tmpDir);
  }
});

test("8) Boss Raid Reward Budget: never exceeds boss cookies/XP budget with 2, 10, and 20 participants (MVP within budget)", async () => {
  const { tmpDir } = setupTempDB();
  try {
    // اختبار دالة التوزيع المباشرة مع تساوي الضرر للتأكد أن MVP يحصل على زيادة ضمن الميزانية
    const equalTwo = distributeBossBudget(
      [{ jid: "a", totalDamage: 1100 }, { jid: "b", totalDamage: 1100 }],
      1400
    );
    assert.equal(equalTwo[0] + equalTwo[1], 1400);
    assert.ok(equalTwo[0] > equalTwo[1], "الـ MVP يجب أن يحصل على حصة أكبر عند تساوي الضرر");

    // اختبار غارات كاملة حقيقية مع 2، 10، و20 مشاركاً
    const scenarios = [
      { count: 2, bossIndex: 0, chatId: "budget-2@g.us" },   // forest_oni: 1400 cookies, 450 XP
      { count: 10, bossIndex: 1, chatId: "budget-10@g.us" }, // kyoto_dragon: 2400 cookies, 700 XP
      { count: 20, bossIndex: 0, chatId: "budget-20a@g.us" }, // forest_oni: 1400 cookies, 450 XP (أصغر ميزانية × 20 لاعب!)
      { count: 20, bossIndex: 4, chatId: "budget-20b@g.us" }, // shogun_shade: 7500 cookies, 1800 XP
    ];

    let clock = 1_780_000_000_000;
    for (const sc of scenarios) {
      const boss = BOSS_ROSTER[sc.bossIndex];
      const players = Array.from({ length: sc.count }, (_, idx) => `82${sc.count}${String(idx).padStart(6, "0")}@s.whatsapp.net`);
      // إعطاء اللاعب 0 مستوى أعلى قليلاً ليحقق أعلى ضرر (MVP) بينما يشارك جميع اللاعبين بفعالية
      global.db.users[players[0]].xp = 4500;

      const sp = await spawnBossRaid(sc.chatId, { now: clock, bossIndex: sc.bossIndex });
      assert.equal(sp.ok, true);

      let defeated = null;
      // كل جولة (كل 16 ثانية) يضرب كل المشاركين بتبريد مستقل لكل لاعب كما في الواقع
      let round = 0;
      while (!defeated && round < 65) {
        const roundTime = clock + 1000 + round * 16_000;
        for (let i = 0; i < players.length && !defeated; i++) {
          const r = await strikeBoss(sc.chatId, players[i], `لاعب_${i + 1}`, { now: roundTime + i * 10 });
          assert.equal(r.ok, true);
          if (r.defeated) defeated = r;
        }
        round++;
      }
      clock += round * 16_000 + 2000;

      assert.ok(defeated, `يجب إسقاط الزعيم في سيناريو ${sc.count} مشارك`);
      assert.equal(defeated.payouts.length, sc.count, `يجب توزيع المكافآت على جميع الـ ${sc.count} مشارك`);

      const sumBaseCookies = defeated.payouts.reduce((s, p) => s + p.baseCookies, 0);
      const sumBaseXp = defeated.payouts.reduce((s, p) => s + p.baseXp, 0);
      const sumGrantedCookies = defeated.payouts.reduce((s, p) => s + p.cookiesAdded, 0);
      const sumGrantedXp = defeated.payouts.reduce((s, p) => s + p.xpAdded, 0);

      // الميزانية لا تُتجاوز أبداً لا في الحصص الأساسية ولا في المصروف الفعلي للاعبين العاديين
      assert.ok(sumBaseCookies <= boss.rewardCookies, `تجاوزت كوكيز الغارة الميزانية (${sumBaseCookies} > ${boss.rewardCookies})`);
      assert.ok(sumBaseXp <= boss.rewardXp, `تجاوزت XP الغارة الميزانية (${sumBaseXp} > ${boss.rewardXp})`);
      assert.equal(sumBaseCookies, boss.rewardCookies);
      assert.equal(sumBaseXp, boss.rewardXp);
      assert.ok(sumGrantedCookies <= boss.rewardCookies);
      assert.ok(sumGrantedXp <= boss.rewardXp);

      // MVP يحصل على أعلى جائزة وتبقى ضمن الميزانية والتوزيع متناسب مع الضرر
      assert.equal(defeated.payouts[0].isMvp, true);
      for (let i = 1; i < defeated.payouts.length; i++) {
        assert.ok(defeated.payouts[0].baseCookies >= defeated.payouts[i].baseCookies);
        if (defeated.payouts[i - 1].totalDamage > defeated.payouts[i].totalDamage) {
          assert.ok(defeated.payouts[i - 1].baseCookies >= defeated.payouts[i].baseCookies);
        }
      }
      clock += RAID_COOLDOWN_MS + 60_000;
    }
  } finally {
    cleanupTempDir(tmpDir);
  }
});

test("9) Unified Rewards: legacy games, daily gift, quests, ×2 XP, VIP +15%, no double boost & daily cap", async () => {
  const { tmpDir } = setupTempDB();
  try {
    const u1 = "9100000001@s.whatsapp.net";
    const u2 = "9100000002@s.whatsapp.net";
    const chatId = "games-grp@g.us";
    const sent = [];
    const mockConn = {
      profilePictureUrl: async () => "https://example.com/p.png",
      sendMessage: async (jid, payload) => {
        sent.push({ jid, payload });
        return { key: { id: `sent-${sent.length}` } };
      },
    };
    const mkMsg = (sender, text = "", extra = {}) => ({
      chat: chatId,
      sender,
      text,
      isGroup: true,
      reply: async (t) => sent.push({ jid: chatId, payload: { text: t } }),
      ...extra,
    });

    await registerSamurai(u1, "لوفي");
    await registerSamurai(u2, "لاو");

    // تفعيل جرعة ×2 XP (لمدة ساعة) ووسام VIP (+15% كوكيز) على u1
    global.db.users[u1].buffs = { xpBoostUntil: Date.now() + 3_600_000 };
    global.db.users[u1].premium = true;

    // 1) اختبار .يومي (gift.js): Base 100 XP & 150 cookies -> 200 XP & 173 cookies (مضاعفة مرة واحدة فقط)
    const xpBeforeGift = global.db.users[u1].xp;
    const cookiesBeforeGift = getBalance(global.db.users[u1]);
    await giftHandler(mkMsg(u1), { conn: mockConn, command: "يومي" });
    assert.equal(global.db.users[u1].xp - xpBeforeGift, 200);
    assert.equal(getBalance(global.db.users[u1]) - cookiesBeforeGift, Math.round(150 * 1.15)); // 173

    // إعادة استدعاء .يومي فوراً مرفوضة بالتبريد
    const xpAfterGift = global.db.users[u1].xp;
    await giftHandler(mkMsg(u1), { conn: mockConn, command: "يومي" });
    assert.equal(global.db.users[u1].xp, xpAfterGift);

    // 2) اختبار مسابقة ثقافية (trivia.js): Base 150 XP & 4 cookies -> 300 XP & 5 cookies
    global.triviaGames = {
      [chatId]: { messageId: "triv-1", question: triviaQuestions[0], timer: null },
    };
    const xpBeforeTriv = global.db.users[u1].xp;
    const cBeforeTriv = getBalance(global.db.users[u1]);
    await triviaHandler.before(
      mkMsg(u1, String(triviaQuestions[0].answer + 1), { quoted: { id: "triv-1" } }),
      { conn: mockConn }
    );
    assert.equal(global.db.users[u1].xp - xpBeforeTriv, 300);
    assert.equal(getBalance(global.db.users[u1]) - cBeforeTriv, Math.round(4 * 1.15)); // 5

    // 3) اختبار الألغاز (challenges.js): Base 150 XP & 3 cookies -> 300 XP & 3 cookies
    global.challengeGames = {
      [chatId]: { type: "exact", answer: "السحاب", timer: null },
    };
    const xpBeforeChal = global.db.users[u1].xp;
    await challengesHandler.before(mkMsg(u1, "السحاب"), { conn: mockConn });
    assert.equal(global.db.users[u1].xp - xpBeforeChal, 300);

    // 4) اختبار علم (country.js): Base 100 XP & 2 cookies -> 200 XP & 2 cookies
    global.gameActive = {
      [chatId]: { answer: "اليابان", image: "https://flagcdn.com/w640/jp.png", msgId: "flag-1", timeout: null },
    };
    const xpBeforeFlag = global.db.users[u1].xp;
    await countryHandler.before(
      mkMsg(u1, "اليابان", { quoted: { id: "flag-1" } }),
      { conn: mockConn }
    );
    assert.equal(global.db.users[u1].xp - xpBeforeFlag, 200);

    // 5) اختبار XO (xo.js) + Connect4 (connect4.js) + Chess (chess.js) + Break + Typing + Snakes + Fox + Eye
    // XO: Base 500 XP -> تبقّى من حد XP اليومي (1500 - 300 - 300 - 200 = 700)، فـ 500*2=1000 يُقيّد عند 700!
    global.xoGames = {
      [chatId]: {
        player1: u1,
        player2: u2,
        board: ["X", "X", null, "O", "O", null, null, null, null],
        turn: "X",
        status: "playing",
        waitingTimer: null,
      },
    };
    const xpBeforeXo = global.db.users[u1].xp;
    const cBeforeXo = getBalance(global.db.users[u1]);
    await xoHandler.before(mkMsg(u1, "3"), { conn: mockConn });
    assert.equal(global.db.users[u1].xp - xpBeforeXo, 700, "يجب تقييد XP الألعاب بالحد اليومي (1500) رغم جرعة ×2");
    assert.equal(getBalance(global.db.users[u1]) - cBeforeXo, Math.round(10 * 1.15)); // 12

    // الآن وصل u1 للحد اليومي للـ XP؛ الفوز بلعبة أخرى (Connect4) يعطي 0 XP إضافي (منع الاستغلال!) لكن يحفظ الكوكيز
    global.c4Games = {
      [chatId]: {
        player1: u1,
        player2: u2,
        board: [
          [null, null, null, null, null, null, null],
          [null, null, null, null, null, null, null],
          [null, null, null, null, null, null, null],
          [null, null, null, null, null, null, null],
          [null, null, null, null, null, null, null],
          ["R", "R", "R", null, "Y", "Y", null],
        ],
        turn: "R",
        status: "playing",
        waitingTimer: null,
      },
    };
    const xpBeforeC4 = global.db.users[u1].xp;
    const cBeforeC4 = getBalance(global.db.users[u1]);
    await connect4Handler.before(mkMsg(u1, "4"), { conn: mockConn });
    assert.equal(global.db.users[u1].xp, xpBeforeC4, "لا يجوز تجاوز حد XP اليومي في الألعاب المتكررة");
    assert.equal(getBalance(global.db.users[u1]) - cBeforeC4, Math.round(12 * 1.15)); // 14

    // اختبار لعبة التفكيك + الكتابة + الشطرنج + السلم + الثعلب + العين على u2 (بدون VIP/Boost) للتحقق من عمل الألعاب القديمة
    global.break = {
      games: { [chatId]: { answer: "م و س ا ش ي", timeout: null } },
      scores: { [chatId]: { [u2]: 19 } },
    };
    const u2Xp0 = global.db.users[u2].xp;
    await breakHandler.before(mkMsg(u2, "م و س ا ش ي"), { conn: mockConn });
    assert.equal(global.db.users[u2].xp - u2Xp0, 500);

    global.quiz = {
      games: { [chatId]: { answer: "كاتانا", timeout: null } },
      scores: { [chatId]: { [u2]: 19 } },
    };
    const u2Xp1 = global.db.users[u2].xp;
    await gamesTypingHandler.before(mkMsg(u2, "كاتانا"), { conn: mockConn });
    assert.equal(global.db.users[u2].xp - u2Xp1, 500);

    // التحقق من تحقق إنجاز game_master (>= 5 انتصارات) وتقدم مهمة الألعاب اليومية
    assert.ok(global.db.users[u1].samurai.gamesWon >= 5);
    assert.ok(global.db.users[u1].samurai.achievements.includes("game_master"));
    assert.equal(getUserQuests(u1).daily.find((q) => q.id === "daily_game").completed, true);

    // 6) اختبار عدم تكرار صرف نفس eventId وعدم مضاعفة الجرعة مرتين (alreadyBoosted) + حد كوكيز الألعاب اليومي
    const ev1 = grantReward(u2, { xp: 100, cookies: 50, eventId: "unique-ev-1" });
    const ev2 = grantReward(u2, { xp: 100, cookies: 50, eventId: "unique-ev-1" });
    assert.equal(ev1.xpAdded, 100);
    assert.equal(ev2.duplicate, true);
    assert.equal(ev2.xpAdded, 0);
    assert.equal(ev2.cookiesAdded, 0);

    const noDouble = grantReward(u1, { xp: 100, cookies: 100, alreadyBoosted: true, bypassCap: true, bypassCookieCap: true });
    assert.equal(noDouble.xpAdded, 100);
    assert.equal(noDouble.cookiesAdded, 100);
    assert.equal(noDouble.xpBoostApplied, false);
    assert.equal(noDouble.vipBonusApplied, false);

    // حد كوكيز الألعاب اليومي لمنع الاستغلال
    const cookieFlood = grantReward(u2, { cookies: DAILY_BONUS_COOKIES_CAP + 500 });
    assert.equal(cookieFlood.cookiesCapped, true);

    // اختبار فعلي لمسار الفوز في الشطرنج + السلم والثعبان + الثعلب + العين على لاعبين مستقلين مع جرعة ×2 وVIP
    const u3 = "9100000003@s.whatsapp.net";
    const u4 = "9100000004@s.whatsapp.net";
    const u5 = "9100000005@s.whatsapp.net";
    await registerSamurai(u3, "زورو");
    await registerSamurai(u4, "سانجي");
    await registerSamurai(u5, "نامي");
    global.db.users[u3].buffs = { xpBoostUntil: Date.now() + 3_600_000 };
    global.db.users[u3].premium = true;

    // 7) الشطرنج (chess.js): Base 1000 XP & 20 cookies -> u3 (×2 XP, VIP +15%) يتقيد عند 1500 XP + 23 كوكيز
    // الشطرنج الموحّد: جلسة دائمة بحالة FEN وقوانين كاملة (لا global.chessGames
    // ولا فوز بأسر الملك كما في الإعداد القديم) — نزرع ماتًا بالصف الأخير Ra8#
    // في مخزن جلسات موجَّه لملف مؤقت حتى لا نكتب في state/ بالمستودع.
    const sessions = gameSessions();
    const origSessionsFile = sessions.file;
    const origSessionsData = sessions.data;
    sessions.file = path.join(tmpDir, "game-sessions.json");
    sessions.data = { sessions: {}, scores: {} };
    sessions.set(`chess:${chatId}`, {
      white: u3, black: u4,
      fen: "6k1/5ppp/8/8/8/8/8/R5K1 w - - 0 1",
      sans: [], status: "playing", drawOffer: null,
    });
    const u3Xp0 = global.db.users[u3].xp;
    const u3C0 = getBalance(global.db.users[u3]);
    try {
      await chessHandler(mkMsg(u3, "a1 a8"), { conn: mockConn, text: "a1 a8" });
    } finally {
      sessions.file = origSessionsFile;
      sessions.data = origSessionsData;
    }
    assert.equal(global.db.users[u3].xp - u3Xp0, 1500); // 1000*2=2000 مقيدة بالحد اليومي 1500
    assert.equal(getBalance(global.db.users[u3]) - u3C0, Math.round(20 * 1.15)); // 23

    // 8) السلم والثعبان (snakes.js): Base 700 XP & 15 cookies على u4 (بدون VIP/Boost)
    const origRandom = Math.random;
    try {
      Math.random = () => 0; // النرد = 1 -> 99 + 1 = 100
      global.snakesGames = {
        [chatId]: {
          players: [u4, u5],
          positions: { [u4]: 99, [u5]: 40 },
          turnIndex: 0,
          status: "playing",
          waitingTimer: null,
        },
      };
      const u4Xp0 = global.db.users[u4].xp;
      const u4C0 = getBalance(global.db.users[u4]);
      await snakesHandler(mkMsg(u4, "رمي"), { conn: mockConn, text: "رمي" });
      assert.equal(global.db.users[u4].xp - u4Xp0, 700);
      assert.equal(getBalance(global.db.users[u4]) - u4C0, 15);
    } finally {
      Math.random = origRandom;
    }

    // 9) الثعلب الماكر (fox.js): اللاعبون يكشفون الثعلب u5 -> +300 XP و +6 كوكيز لكل من u4 و u3 (مع VIP على u3)
    global.foxGames = {
      [chatId]: {
        players: [u3, u4, u5],
        fox: u5,
        votes: { [u3]: u5, [u5]: u4 },
        status: "playing",
        waitingTimer: null,
      },
    };
    const u4XpBeforeFox = global.db.users[u4].xp;
    const u3CBeforeFox = getBalance(global.db.users[u3]);
    await foxHandler(mkMsg(u4, "تصويت", { mentionedJid: [u5] }), { conn: mockConn, text: "تصويت" });
    assert.equal(global.db.users[u4].xp - u4XpBeforeFox, 300);
    assert.equal(getBalance(global.db.users[u3]) - u3CBeforeFox, Math.round(6 * 1.15)); // 7

    // 10) لعبة العين (eye.js): انتهاء 10 جولات وتوزيع الجوائز على u4 (الأول +500 XP / 10 كوكيز) و u5 (الثاني +300 XP / 5 كوكيز)
    global.gameEye = {
      [chatId]: { round: 10, scores: { [u4]: 8, [u5]: 4 }, current: null },
    };
    const u5XpBeforeEye = global.db.users[u5].xp;
    const u5CBeforeEye = getBalance(global.db.users[u5]);
    const origFetch = global.fetch;
    try {
      global.fetch = async () => ({
        ok: true,
        json: async () => [{ name: "ايرين", img: "https://example.com/eye.jpg" }],
      });
      await eyeHandler(mkMsg(u4), { conn: mockConn, bot: {} });
    } finally {
      global.fetch = origFetch;
      if (global.gameEye?.[chatId]?.current?.timer) clearTimeout(global.gameEye[chatId].current.timer);
      delete global.gameEye[chatId];
    }
    assert.equal(global.db.users[u5].xp - u5XpBeforeEye, 300);
    assert.equal(getBalance(global.db.users[u5]) - u5CBeforeEye, 5);
  } finally {
    cleanupTempDir(tmpDir);
  }
});

test("10) Media Fingerprint Security: SHA-256 verified only, identical size+MIME without SHA-256 never punished", async () => {
  const { tmpDir } = setupTempDB();
  try {
    const chatId = "media-sec@g.us";
    const sender = "9500000001@s.whatsapp.net";
    const guard = createAntiSpamGuard({ maxMediaRepeats: 3 });

    // 1) صورتان مختلفتان لهما نفس الحجم (24576) ونفس MIME (image/jpeg) ببصمتي SHA-256 مختلفتين
    const imgA = {
      message: {
        imageMessage: {
          fileSha256: Buffer.from("photo-A-sha256-unique-bytes-1111"),
          fileLength: 24576,
          mimetype: "image/jpeg",
        },
      },
    };
    const imgB = {
      message: {
        imageMessage: {
          fileSha256: Buffer.from("photo-B-sha256-unique-bytes-2222"),
          fileLength: 24576,
          mimetype: "image/jpeg",
        },
      },
    };
    const fpA = extractMediaFingerprint(imgA);
    const fpB = extractMediaFingerprint(imgB);
    assert.equal(fpA.verified, true);
    assert.equal(fpB.verified, true);
    assert.notEqual(fpA.fingerprint, fpB.fingerprint);

    // إرسال الصورتين بالتناوب (نفس الحجم والنوع لكن محتوى مختلف) لا يفعّل أي حظر
    assert.equal(guard.inspectMedia({ chatId, sender, mediaFingerprint: fpA.fingerprint, verified: fpA.verified, now: 1000 }).blocked, false);
    assert.equal(guard.inspectMedia({ chatId, sender, mediaFingerprint: fpB.fingerprint, verified: fpB.verified, now: 2000 }).blocked, false);
    assert.equal(guard.inspectMedia({ chatId, sender, mediaFingerprint: fpA.fingerprint, verified: fpA.verified, now: 3000 }).blocked, false);
    assert.equal(guard.inspectMedia({ chatId, sender, mediaFingerprint: fpB.fingerprint, verified: fpB.verified, now: 4000 }).blocked, false);

    // 2) صورتان مختلفتان بدون SHA-256 لهما نفس الحجم ونفس MIME -> لا عقوبة تلقائية أبداً!
    const noShaImg1 = {
      message: { imageMessage: { fileLength: 24576, mimetype: "image/jpeg" } },
    };
    const noShaImg2 = {
      message: { imageMessage: { fileLength: 24576, mimetype: "image/jpeg" } },
    };
    const zeroShaImg = {
      message: { imageMessage: { fileSha256: Buffer.alloc(32, 0), fileLength: 24576, mimetype: "image/jpeg" } },
    };

    const fpNo1 = extractMediaFingerprint(noShaImg1);
    const fpNo2 = extractMediaFingerprint(noShaImg2);
    const fpZero = extractMediaFingerprint(zeroShaImg);
    assert.equal(fpNo1.verified, false);
    assert.equal(fpNo1.fingerprint, null);
    assert.equal(fpNo2.verified, false);
    assert.equal(fpZero.verified, false);
    assert.equal(fpZero.fingerprint, null);

    // اختبار خط الحماية الكامل (modules/auto/anti-spam.js) مع 5 صور متطابقة الحجم والنوع بدون SHA-256
    antiSpamGuard.clear();
    setFeatureEnabled("antimedia_spam", true, { chatId, isGroup: true });
    const mockConn = { sendMessage: async () => {}, groupParticipantsUpdate: async () => {} };
    for (let i = 0; i < 5; i++) {
      const blocked = await antiSpamHook(
        {
          isGroup: true,
          chat: chatId,
          sender,
          key: { id: `nosha-${i}` },
          isOwner: false,
          isAdmin: false,
          message: { imageMessage: { fileLength: 24576, mimetype: "image/jpeg" } },
        },
        { conn: mockConn, bot: {} }
      );
      assert.equal(blocked, false, "ممنوع العقوبة التلقائية بناءً على الحجم وMIME فقط");
    }
    assert.equal(getWarningCount(chatId, sender), 0);

    // 3) نفس الصورة ببصمة SHA-256 مطابقة تماماً تتكرر 3 مرات -> يُرصد التكرار الحقيقي بنجاح
    const guardReal = createAntiSpamGuard({ maxMediaRepeats: 3 });
    assert.equal(guardReal.inspectMedia({ chatId, sender, mediaFingerprint: fpA.fingerprint, verified: true, now: 1000 }).blocked, false);
    assert.equal(guardReal.inspectMedia({ chatId, sender, mediaFingerprint: fpA.fingerprint, verified: true, now: 2000 }).blocked, false);
    assert.equal(guardReal.inspectMedia({ chatId, sender, mediaFingerprint: fpA.fingerprint, verified: true, now: 3000 }).blocked, true);
  } finally {
    cleanupTempDir(tmpDir);
  }
});
