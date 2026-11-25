/**
 * 🔱 MUSASHI BOT · test/control-and-systems.test.js
 * اختبارات القبول الشاملة (13 بنداً) لتطوير:
 * 1) لوحة التحكم الـ 14 قسماً + تفعيل وإيقاف الميزات بشكل مستقل ودائم.
 * 2) توحيد أوامر الاستقبال والتفعيل والأسماء البديلة + منع حجبها أو خلطها بإيقاف البوت.
 * 3) نظام إدارة المشرفين المعتمدين + كشف المشرف غير المسجّل + كشف الترقية غير المعتمدة + حماية المالك والمطور.
 * 4) نظام المجموعات الثلاث المستقلة (الاستقبال · الرئيسية · عالم الشخصيات) + قفل الشخصيات + اشتراط الاستقبال.
 * 5) نظام الشخصيات المطور (التكرار العادل، مواد التطوير، التطور، السرعة، التدريب، لوحة اللاعب، الترتيب).
 * 6) حفظ جميع البيانات بعد إعادة التشغيل + ظهور الأوامر في .اوامر و .مساعدة وعدم اقتراح أوامر غير موجودة.
 */
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

import UltraDB from "../core/UltraDB.js";
import {
  CONTROL_SECTIONS,
  isFeatureEnabled,
  setFeatureEnabled,
  formatFeatureDisabledMessage,
} from "../core/features.js";
import { parseFlexibleCommand, extractCommandCandidates } from "../core/normalizeArabic.js";
import settingsHandler from "../modules/admin/settings.js";
import receptionHandler from "../modules/admin/reception.js";
import trustedAdminsHandler from "../modules/admin/trusted_admins.js";
import groupRolesHandler from "../modules/admin/group_roles.js";
import antiBotHandler from "../modules/admin/antibot.js";
import welcomeRulesHandler from "../modules/admin/welcome-rules.js";
import controlHandler from "../modules/admin/control.js";
import muteHandler from "../modules/admin/mute.js";
import deleteHandler from "../modules/admin/delete.js";
import linkHandler from "../modules/group/link.js";
import subtitleHandler from "../modules/movies/subtitle.js";
import noBotsHook from "../modules/auto/noBots.js";
import antiLinkHook from "../modules/auto/anti-link.js";
import { applyViolation } from "../core/warningSystem.js";
import {
  getGroupRules,
  getInviteTemplate,
  sendGroupInviteWithRules,
  clearRulesRuntimeState,
} from "../core/rules.js";
import { handleReceptionMessage } from "../core/reception.js";
import {
  addAntiBotWhitelist,
  getAntiBotStatus,
  handleAntiBotGroupJoin,
  handleAntiBotJoinRequest,
  inspectAccountIndicators,
  startAntiBotVerification,
  handleAntiBotVerificationMessage,
  sweepExpiredBotVerifications,
  clearAntiBotRuntimeTrackers,
} from "../core/antiBot.js";
import gachaHandler from "../modules/gacha/gacha.js";
import duelsHandler from "../modules/duels/duels.js";
import musashiVideosHandler from "../modules/system/musashi_videos.js";
import shopHandler from "../modules/bank/shop.js";
import stopHandler from "../modules/owner/stop.js";
import menuHandler from "../modules/system/menu.js";
import helpHandler from "../modules/system/help.js";
import featureGate from "../modules/auto/01-feature-gate.js";
import adminProtectionHook from "../modules/auto/admin-protection.js";
import { group as handleGroupEvent, handleReceptionJoinRequest } from "../core/control.js";
import {
  registerTrustedAdmin,
  removeTrustedAdmin,
  listTrustedAdmins,
  getTrustedAdminStatus,
  getTrustedAdminLogs,
  handleUnauthorizedPromotion,
  scanAndEnforceUnregisteredAdmins,
  sweepUnregisteredAdminsAcrossGroups,
  clearTrustedAdminRuntimeState,
} from "../core/trustedAdmins.js";
import {
  setGroupRole,
  getConfiguredGroups,
  listManagementGroups,
  setStrictCharactersGroup,
} from "../core/groupRoles.js";
import {
  pullCharacter,
  pullMultiCharacters,
  getCurrentFeaturedBanner,
  getPityStatus,
  getPullHistory,
  setPlayerTeam,
  getPlayerTeam,
  exploreArtifactDungeon,
  getUserArtifacts,
  equipArtifact,
  upgradeArtifact,
  salvageArtifact,
  getEquippedArtifactsSummary,
  exchangeStarDust,
  upgradeCharacter,
  trainCharacter,
  gatherDailyMaterials,
  getPlayerDashboard,
  getTopPlayers,
  getTopCharacters,
  getUserMaterials,
} from "../core/gacha.js";
import {
  getCurrentWeaponBanner,
  getWeaponBannerStatus,
  setEpitomizedPath,
  pullWeapon,
  pullMultiWeapons,
  refineWeapon,
  buyWeapon,
  equipWeapon,
  getWeaponsInventory,
  checkSignatureSynergy,
  buildCombatProfile,
  resolveElementalReaction,
  createDuelChallenge,
  acceptDuel,
  performDuelAction,
  clearAllDuels,
} from "../core/duels.js";
import { clearAllLocks } from "../core/locks.js";
import { DEVELOPER, getMusashiVideos, getMusashiVideoByIndex } from "../core/theme.js";

const OWNER = "968900000001@s.whatsapp.net";
const ADMIN_A = "968900000002@s.whatsapp.net";
const ADMIN_UNREG = "968900000003@s.whatsapp.net";
const CREATOR = "968900000004@s.whatsapp.net";
const MEMBER = "968900000005@s.whatsapp.net";
const BOT_JID = "968999999999@s.whatsapp.net";

const GRP_REC = "120363100000000001@g.us";
const GRP_PRI = "120363100000000002@g.us";
const GRP_CHR = "120363100000000003@g.us";

function setupDB() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "musashi-ctrl-test-"));
  const dbPath = path.join(dir, "database.json");
  global.db = new UltraDB(dbPath);
  global.db.settings.ownerJid = OWNER;
  global.db.settings.ownerLocked = true;
  global.menus = {};
  clearAllLocks();
  clearAllDuels();
  clearTrustedAdminRuntimeState();
  clearAntiBotRuntimeTrackers();
  clearRulesRuntimeState();
  return { dir, dbPath };
}

function teardownDB(dir) {
  try { global.db?.flushSync?.(); } catch {}
  try { fs.rmSync(dir, { recursive: true, force: true }); } catch {}
}

function makeConn({ participants = [], groupName = "مجموعة اختبار" } = {}) {
  const sent = [];
  const updates = [];
  const joinUpdates = [];
  return {
    user: { id: BOT_JID },
    sent,
    updates,
    joinUpdates,
    async sendMessage(chat, payload) {
      sent.push({ chat, payload });
      return { key: { id: `m-${sent.length}` } };
    },
    async msgUrl(chat, text) {
      sent.push({ chat, payload: { text } });
      return { key: { id: `u-${sent.length}` } };
    },
    async groupMetadata() {
      return { subject: groupName, participants };
    },
    async groupParticipantsUpdate(chat, targets, action) {
      updates.push({ chat, targets, action });
      return [{ status: "200" }];
    },
    async groupRequestParticipantsUpdate(chat, targets, action) {
      joinUpdates.push({ chat, targets, action });
      return targets.map((jid) => ({ jid, status: "200" }));
    },
  };
}

function makeMsg(overrides = {}) {
  const replies = [];
  return {
    replies,
    isGroup: true,
    isOwner: false,
    isAdmin: false,
    chat: GRP_REC,
    sender: ADMIN_A,
    pushName: "مختبر",
    mentionedJid: [],
    key: { id: `k-${Math.random().toString(36).slice(2)}`, participant: overrides.sender || ADMIN_A },
    body: "",
    text: "",
    async reply(txt) {
      replies.push(String(txt));
      return { key: { id: `r-${replies.length}` } };
    },
    ...overrides,
  };
}

test("1 & 2) Unified reception activation/deactivation, all aliases, 14-section control menu & safe .إيقاف", async () => {
  const { dir } = setupDB();
  try {
    const conn = makeConn();
    const bot = { config: { owners: [{ jid: OWNER }] }, stop() { throw new Error("BOT MUST NOT STOP ON FEATURE DISABLE!"); }, getAllCommands: () => [] };

    // لوحة التحكم تعرض الأقسام المنظمة بما فيها قسم الحماية بالترتيب المطلوب (1..5)
    const mMenu = makeMsg({ isAdmin: true, chat: GRP_REC });
    await settingsHandler(mMenu, { conn, bot, command: "تحكم", text: "" });
    const panelText = conn.sent[0].payload.text;
    assert.equal(CONTROL_SECTIONS.length, 11);
    assert.match(panelText, /لوحة التحكم/u);
    assert.match(panelText, /1\. 👑 وضع الأدمن والصلاحيات/u);
    assert.match(panelText, /3\. 🛡️ الحماية/u);
    assert.match(panelText, /1\. 🔴 \*مضاد الشتائم\*/u);
    assert.match(panelText, /2\. 🔴 \*مضاد الروابط\*/u);
    assert.match(panelText, /3\. 🔴 \*مضاد السبام\*/u);
    assert.match(panelText, /4\. 🔴 \*مضاد البوتات\*/u);
    assert.match(panelText, /5\. 🟢 \*نظام التحذيرات\*/u);
    assert.match(panelText, /4\. 🔰 إدارة المشرفين المعتمدين/u);
    assert.match(panelText, /6\. 🎴 نظام الشخصيات والتطوير/u);
    assert.match(panelText, /11\. 📊 الإحصائيات وسجل الأحداث/u);

    // حارس الميزات لا يحجب أوامر تفعيل الاستقبال حتى عندما يكون الاستقبال متوقفاً!
    assert.equal(isFeatureEnabled("reception", { chatId: GRP_REC, isGroup: true }), false);
    for (const cmdText of [".تفعيل الاستقبال", ".تشغيل_الاستقبال", ".تفعيل_الاستقبال", ".إيقاف الاستقبال", ".ايقاف_الاستقبال", ".تعطيل_الاستقبال"]) {
      const mGate = makeMsg({ isAdmin: true, chat: GRP_REC, body: cmdText });
      assert.equal(await featureGate(mGate), false, `featureGate must NOT block ${cmdText}`);
    }

    // الأمر الرسمي .تفعيل الاستقبال
    const m1 = makeMsg({ isAdmin: true, chat: GRP_REC });
    await settingsHandler(m1, { conn, bot, command: "تفعيل", text: "الاستقبال", args: ["الاستقبال"] });
    assert.equal(isFeatureEnabled("reception", { chatId: GRP_REC, isGroup: true }), true);

    // الأمر الرسمي .إيقاف الاستقبال (حتى لو مرّ عبر stopHandler لن يوقف البوت بل يوقف الميزة!)
    const m2 = makeMsg({ isAdmin: true, chat: GRP_REC });
    await stopHandler(m2, { conn, bot, command: "ايقاف", text: "الاستقبال", args: ["الاستقبال"] });
    assert.equal(isFeatureEnabled("reception", { chatId: GRP_REC, isGroup: true }), false);

    // رسالة التوقف تطابق تصميم MUSASHI المطلوب
    const disabledBox = formatFeatureDisabledMessage("reception");
    assert.match(disabledBox, /MUSASHI BOT/u);
    assert.match(disabledBox, /ميزة الاستقبال متوقفة هنا/u);
    assert.match(disabledBox, /\.تفعيل الاستقبال/u);

    // اختبار جميع الأسماء البديلة للاستقبال
    await receptionHandler(makeMsg({ isAdmin: true, chat: GRP_REC }), { conn, bot, command: "تشغيل_الاستقبال", text: "" });
    assert.equal(isFeatureEnabled("reception", { chatId: GRP_REC, isGroup: true }), true);

    await receptionHandler(makeMsg({ isAdmin: true, chat: GRP_REC }), { conn, bot, command: "ايقاف_الاستقبال", text: "" });
    assert.equal(isFeatureEnabled("reception", { chatId: GRP_REC, isGroup: true }), false);

    await settingsHandler(makeMsg({ isAdmin: true, chat: GRP_REC }), { conn, bot, command: "تفعيل_الاستقبال", text: "" });
    assert.equal(isFeatureEnabled("reception", { chatId: GRP_REC, isGroup: true }), true);

    await settingsHandler(makeMsg({ isAdmin: true, chat: GRP_REC }), { conn, bot, command: "تعطيل_الاستقبال", text: "" });
    assert.equal(isFeatureEnabled("reception", { chatId: GRP_REC, isGroup: true }), false);

    // الرد برقم على رسالة لوحة التحكم يبدّل حالة الميزة فعلياً
    const sentMenuId = Object.keys(global.menus)[0];
    assert.ok(sentMenuId, "control menu ID must be stored in global.menus");
    const replyToggle = makeMsg({ isAdmin: true, chat: GRP_REC, body: "1", text: "1", quoted: { id: sentMenuId } });
    const handled = await settingsHandler.before(replyToggle, { conn, bot });
    assert.equal(handled, true);
    assert.equal(isFeatureEnabled("admin_only", { chatId: GRP_REC, isGroup: true }), true);
  } finally {
    teardownDB(dir);
  }
});

test("3, 4, 5, 6 & 7) Trusted admins CRUD, duplicate block, unregistered detection, unauthorized promotion & protected accounts", async () => {
  const { dir } = setupDB();
  try {
    const bot = { config: { owners: [{ jid: OWNER }] } };
    const participants = [
      { id: BOT_JID, admin: "admin" },
      { id: OWNER, admin: "admin" },
      { id: DEVELOPER.jid, admin: "admin" },
      { id: CREATOR, admin: "superadmin" },
      { id: ADMIN_A, admin: "admin" },
      { id: ADMIN_UNREG, admin: "admin" },
      { id: MEMBER },
    ];
    const conn = makeConn({ participants, groupName: "المجموعة الرئيسية" });

    // 3) تسجيل مشرف جديد وحفظ المضيف والتاريخ والوقت
    const mReg = makeMsg({ isOwner: true, sender: OWNER, chat: GRP_PRI, mentionedJid: [ADMIN_A], pushName: "المالك" });
    await trustedAdminsHandler(mReg, { conn, bot, command: "تسجيل_مشرف", args: [] });
    assert.equal(listTrustedAdmins(GRP_PRI).length, 1);
    const saved = listTrustedAdmins(GRP_PRI)[0];
    assert.equal(saved.jid, ADMIN_A);
    assert.equal(saved.addedBy, OWNER);
    assert.ok(saved.addedAt > 0);

    // 4) محاولة تسجيل نفس المشرف مرتين تُرفض
    const dup = registerTrustedAdmin(GRP_PRI, { targetJid: ADMIN_A, addedBy: OWNER });
    assert.equal(dup.ok, false);
    assert.equal(dup.duplicate, true);
    assert.equal(listTrustedAdmins(GRP_PRI).length, 1);

    // التحقق من حالة التسجيل وعرض القائمة
    assert.equal(getTrustedAdminStatus(GRP_PRI, ADMIN_A, { bot, conn }).status, "registered");
    assert.equal(getTrustedAdminStatus(GRP_PRI, OWNER, { bot, conn }).status, "protected");
    assert.equal(getTrustedAdminStatus(GRP_PRI, DEVELOPER.jid, { bot, conn }).status, "protected");
    assert.equal(getTrustedAdminStatus(GRP_PRI, ADMIN_UNREG, { bot, conn }).status, "unregistered");

    const mList = makeMsg({ isAdmin: true, sender: ADMIN_A, chat: GRP_PRI });
    await trustedAdminsHandler(mList, { conn, bot, command: "قائمة_المشرفين", args: [] });
    assert.match(conn.sent.at(-1).payload.text, /أُضيف بواسطة/u);

    // 5) اكتشاف المشرف غير المسجل وإبلاغ المالك وسحبه (دون سحب المالك أو المطور أو المنشئ superadmin!)
    setFeatureEnabled("admin_guard", true, { chatId: GRP_PRI, isGroup: true });
    const scan = await scanAndEnforceUnregisteredAdmins({ sock: conn, bot }, GRP_PRI, { autoDemote: true, notifyOwnerFlag: true });
    assert.equal(scan.ok, true);
    assert.equal(scan.demoted.some((x) => x.jid === ADMIN_UNREG), true);
    assert.equal(scan.demoted.some((x) => x.jid === OWNER || x.jid === DEVELOPER.jid || x.jid === CREATOR || x.jid === ADMIN_A), false);
    assert.equal(scan.skipped.some((x) => x.jid === CREATOR && x.isCreator), true);
    assert.equal(scan.ownerNotified, true);
    assert.ok(conn.updates.some((u) => u.action === "demote" && u.targets.includes(ADMIN_UNREG)));

    // 6) اكتشاف ترقية مشرف غير معتمد وإبلاغ المالك باسم المرقّي والمرقّى وسحب الإشراف
    conn.sent.length = 0;
    conn.updates.length = 0;
    await handleGroupEvent(
      { sock: conn, bot, config: { info: {} } },
      { chat: GRP_PRI, id: GRP_PRI, participants: [MEMBER], author: ADMIN_A, subject: "المجموعة الرئيسية" },
      "promote"
    );
    assert.ok(conn.updates.some((u) => u.action === "demote" && u.targets.includes(MEMBER)));
    const ownerAlert = conn.sent.find((s) => s.chat === OWNER)?.payload?.text || "";
    assert.match(ownerAlert, /ترقية إشراف غير معتمدة/u);
    assert.match(ownerAlert, new RegExp(ADMIN_A.split("@")[0]));
    assert.match(ownerAlert, new RegExp(MEMBER.split("@")[0]));

    // 7) منع المشرف غير المسجل من تنفيذ أوامر الإدارة عند تفعيل التقييد/الحماية
    setFeatureEnabled("strict_trusted_admins", true, { chatId: GRP_PRI, isGroup: true });
    const unregCmd = makeMsg({ isAdmin: true, sender: ADMIN_UNREG, chat: GRP_PRI, body: ".طرد @x" });
    const blocked = await adminProtectionHook(unregCmd, { conn, bot });
    assert.equal(blocked, true);
    assert.match(unregCmd.replies.join("\n"), /غير مسجّل ضمن قائمة \*المشرفين المعتمدين\*/u);

    // المالك والمشرف المسجل يمرّان دون منع
    const trustedCmd = makeMsg({ isAdmin: true, sender: ADMIN_A, chat: GRP_PRI, body: ".قفل" });
    assert.equal(await adminProtectionHook(trustedCmd, { conn, bot }), false);

    // لا يمكن حذف المالك أو المطور، بينما حذف ADMIN_A ينجح
    const cantDelOwner = removeTrustedAdmin(GRP_PRI, OWNER, { actorJid: OWNER, bot, conn });
    assert.equal(cantDelOwner.ok, false);
    assert.equal(cantDelOwner.protected, true);

    const delOk = removeTrustedAdmin(GRP_PRI, ADMIN_A, { actorJid: OWNER, bot, conn });
    assert.equal(delOk.ok, true);
    assert.equal(listTrustedAdmins(GRP_PRI).length, 0);
  } finally {
    teardownDB(dir);
  }
});

test("8) Three independent groups: isolated settings, dynamic ID changes, character lock & primary reception check", async () => {
  const { dir } = setupDB();
  try {
    const conn = makeConn();
    const bot = { config: { owners: [{ jid: OWNER }] } };

    // تعيين المجموعات الثلاث بدون تعديل كود
    await groupRolesHandler(makeMsg({ isOwner: true, sender: OWNER, chat: GRP_REC }), { conn, bot, command: "تعيين_مجموعة_الاستقبال", text: "" });
    await groupRolesHandler(makeMsg({ isOwner: true, sender: OWNER, chat: GRP_PRI }), { conn, bot, command: "تعيين_المجموعة_الرئيسية", text: "" });
    await groupRolesHandler(makeMsg({ isOwner: true, sender: OWNER, chat: GRP_CHR }), { conn, bot, command: "تعيين_مجموعة_الشخصيات", text: "" });

    const cfg = getConfiguredGroups();
    assert.equal(cfg.reception, GRP_REC);
    assert.equal(cfg.primary, GRP_PRI);
    assert.equal(cfg.characters, GRP_CHR);

    // استقلال الإعدادات تماماً بين المجموعات الثلاث
    setFeatureEnabled("gacha", true, { chatId: GRP_CHR, isGroup: true });
    setFeatureEnabled("gacha", false, { chatId: GRP_PRI, isGroup: true });
    assert.equal(isFeatureEnabled("gacha", { chatId: GRP_CHR, isGroup: true }), true);
    assert.equal(isFeatureEnabled("gacha", { chatId: GRP_PRI, isGroup: true }), false);

    setFeatureEnabled("welcome", true, { chatId: GRP_PRI, isGroup: true });
    setFeatureEnabled("welcome", false, { chatId: GRP_CHR, isGroup: true });
    assert.equal(isFeatureEnabled("welcome", { chatId: GRP_PRI, isGroup: true }), true);
    assert.equal(isFeatureEnabled("welcome", { chatId: GRP_CHR, isGroup: true }), false);

    setFeatureEnabled("reception", false, { chatId: GRP_REC, isGroup: true });
    assert.equal(isFeatureEnabled("gacha", { chatId: GRP_CHR, isGroup: true }), true);

    // التحقق من المجموعة قبل التنفيذ عند تفعيل قفل عالم الشخصيات
    setStrictCharactersGroup(true);
    setFeatureEnabled("gacha", true, { chatId: GRP_PRI, isGroup: true });
    const mWrongGroup = makeMsg({ chat: GRP_PRI, sender: MEMBER, body: ".سحب شخصية" });
    assert.equal(await featureGate(mWrongGroup), true);
    assert.match(mWrongGroup.replies.at(-1), /عالم الشخصيات/u);

    const mRightGroup = makeMsg({ chat: GRP_CHR, sender: MEMBER, body: ".سحب شخصية" });
    assert.equal(await featureGate(mRightGroup), false);

    // طلب انضمام للمجموعة الرئيسية يُرفض لمن لم يكمل الاستقبال ويُقبل للمسجّل
    const rejected = await handleReceptionJoinRequest(
      { sock: conn },
      { id: GRP_PRI, action: "created", method: "invite_link", participant: MEMBER }
    );
    assert.equal(rejected, false);
    assert.ok(conn.joinUpdates.some((u) => u.action === "reject" && u.targets.includes(MEMBER)));

    // بعد إكمال التسجيل في الاستقبال المرتبط يُقبل الطلب
    global.db.groups[GRP_PRI].linkedReceptionMembers = { [MEMBER]: { userJid: MEMBER, nickname: "ياماتو" } };
    const approved = await handleReceptionJoinRequest(
      { sock: conn },
      { id: GRP_PRI, action: "created", method: "invite_link", participant: MEMBER }
    );
    assert.equal(approved, true);
    assert.ok(conn.joinUpdates.some((u) => u.action === "approve" && u.targets.includes(MEMBER)));
  } finally {
    teardownDB(dir);
  }
});

test("9, 10 & 11) Characters fair duplicate handling, materials, evolution, SPD, dashboard, rankings, duels & restart persistence", async () => {
  const { dir, dbPath } = setupDB();
  try {
    const conn = makeConn();
    const bot = { config: { owners: [{ jid: OWNER }] } };
    global.db.users[MEMBER].cookies = 5000;
    global.db.users[ADMIN_A].cookies = 5000;

    const t0 = 1_750_000_000_000;
    // سحب شخصية أولى + تكرار متعمد لاختبار آلية التعامل العادل مع النسخ المكررة
    const p1 = await pullCharacter(MEMBER, { tier: "برونزي", now: t0, forceCharId: "tanjiro" });
    assert.equal(p1.ok, true);
    assert.equal(p1.isNew, true);
    assert.ok(p1.stats.spd > 0);
    assert.equal(p1.stats.evolution.stage, 1);

    const pDup = await pullCharacter(MEMBER, { tier: "برونزي", now: t0 + 20_000, forceCharId: "tanjiro" });
    assert.equal(pDup.ok, true);
    assert.equal(pDup.isDuplicate, true);
    assert.equal(pDup.duplicateReward.awakening, 1);
    assert.ok(pDup.duplicateReward.refundCookies > 0);
    assert.ok(pDup.duplicateReward.materials.essence >= 2);
    assert.equal(global.db.users[MEMBER].gacha.characters.length, 1); // لا تكرار عشوائي يملأ الحقيبة!

    // جمع المواد اليومي + منع التكرار
    const g1 = await gatherDailyMaterials(MEMBER, { now: t0 });
    assert.equal(g1.ok, true);
    const g2 = await gatherDailyMaterials(MEMBER, { now: t0 + 1000 });
    assert.equal(g2.ok, false);
    assert.equal(g2.cooldown, true);

    // تدريب وتطوير الشخصية مع ارتفاع السرعة والانتقال لمرحلة تطور جديدة عند Lv.5
    const tr = await trainCharacter(MEMBER, "1", { now: t0 });
    assert.equal(tr.ok, true);
    const beforeUpStats = tr.stats;
    const up = await upgradeCharacter(MEMBER, "1");
    assert.equal(up.ok, true);
    assert.ok(up.stats.power > beforeUpStats.power);
    assert.ok(up.stats.spd >= beforeUpStats.spd);
    assert.equal(up.usedMaterials.essence, 1);

    // تطوير حتى Lv.5 للتحقق من التطور إلى المرحلة 2 (محارب متيقظ)
    while (global.db.users[MEMBER].gacha.characters[0].level < 5) {
      const r = await upgradeCharacter(MEMBER, "1");
      assert.equal(r.ok, true);
    }
    const dash = getPlayerDashboard(MEMBER);
    assert.equal(dash.favorite.evolution.stage, 2);
    assert.equal(dash.leaderboardRank, 1);
    assert.ok(getTopPlayers(5).length >= 1);
    assert.ok(getTopCharacters(5).length >= 1);

    // أوامر لوحة اللاعب ومعلومات الشخصية والحقيبة عبر Handlers
    await gachaHandler(makeMsg({ chat: GRP_CHR, sender: MEMBER }), { conn, bot, command: "لوحة_اللاعب", text: "" });
    assert.match(conn.sent.at(-1).payload.text, /لوحة اللاعب/u);

    const mBag = makeMsg({ chat: GRP_CHR, sender: MEMBER });
    await shopHandler(mBag, { conn, bot, command: "الحقيبة", text: "" });
    assert.match(mBag.replies.at(-1), /مواد تطوير الشخصيات/u);

    // 10) المبارزات والمكافآت ومنح جوهر التطوير
    const essBeforeDuel = getUserMaterials(MEMBER).essence;
    const ch = createDuelChallenge({ chatId: GRP_CHR, challengerJid: MEMBER, targetJid: ADMIN_A, now: t0 });
    assert.equal(ch.ok, true);
    assert.equal((await acceptDuel(ADMIN_A, { now: t0 + 100 })).ok, true);
    let finished = null;
    for (let i = 0; i < 40 && !finished; i++) {
      const turnActor = i % 2 === 0 ? MEMBER : ADMIN_A;
      const res = await performDuelAction(turnActor, "attack", { now: t0 + 200 + i * 10 });
      if (res.finished) finished = res;
    }
    assert.ok(finished && finished.finished);
    if (finished.winner.jid === MEMBER) {
      assert.equal(getUserMaterials(MEMBER).essence, essBeforeDuel + 1);
    }

    // 11) حفظ البيانات بعد إعادة تشغيل البوت (UltraDB reload)
    setFeatureEnabled("reception", true, { chatId: GRP_REC, isGroup: true });
    setFeatureEnabled("gacha", false, { chatId: GRP_PRI, isGroup: true });
    registerTrustedAdmin(GRP_PRI, { targetJid: ADMIN_A, addedBy: OWNER });
    setGroupRole("characters", GRP_CHR, { applyDefaults: false, setBy: OWNER });
    global.db.flushSync();

    // محاكاة إعادة تشغيل كاملة بإنشاء UltraDB جديدة من القرص
    global.db = new UltraDB(dbPath);
    assert.equal(isFeatureEnabled("reception", { chatId: GRP_REC, isGroup: true }), true);
    assert.equal(isFeatureEnabled("gacha", { chatId: GRP_PRI, isGroup: true }), false);
    assert.equal(listTrustedAdmins(GRP_PRI).length, 1);
    assert.equal(listTrustedAdmins(GRP_PRI)[0].jid, ADMIN_A);
    assert.equal(getConfiguredGroups().characters, GRP_CHR);
    assert.equal(global.db.users[MEMBER].gacha.characters[0].level, 5);
    assert.equal(global.db.users[MEMBER].gacha.characters[0].awakening, 1);
  } finally {
    teardownDB(dir);
  }
});

test("12) Permission-aware .اوامر (hides unauthorized admin/owner commands), .مساعدة resolves multi-word/toggle commands & never suggests nonexistent commands", async () => {
  const { dir } = setupDB();
  try {
    const conn = makeConn();
    const loadedModules = [
      settingsHandler,
      receptionHandler,
      trustedAdminsHandler,
      groupRolesHandler,
      welcomeRulesHandler,
      antiBotHandler,
      gachaHandler,
      shopHandler,
      stopHandler,
    ];
    const bot = { config: { owners: [{ jid: OWNER }] }, getAllCommands: () => loadedModules };

    // 1) عضو عادي: يرى فقط الأوامر المصرح بها (.قوانين) وتُخفى أوامر المشرفين والمالك
    await menuHandler(makeMsg({ chat: GRP_CHR, sender: MEMBER, isAdmin: false }), { conn, bot, command: "اوامر", text: "11" });
    const memberAdminMenu = conn.sent.map((s) => s.payload.text || s.payload.caption || "").join("\n");
    assert.match(memberAdminMenu, /القوانين/u);
    assert.doesNotMatch(memberAdminMenu, /تسجيل_مشرف/u);
    assert.doesNotMatch(memberAdminMenu, /تحكم/u);
    assert.doesNotMatch(memberAdminMenu, /اضافة_قانون/u);
    assert.doesNotMatch(memberAdminMenu, /حالة_مضاد_البوتات/u);

    const mOwnerCatMember = makeMsg({ chat: GRP_CHR, sender: MEMBER, isAdmin: false });
    await menuHandler(mOwnerCatMember, { conn, bot, command: "اوامر", text: "21" });
    assert.match(mOwnerCatMember.replies.at(-1), /للمالك فقط/u);

    // 2) مشرف مجموعة: يرى أوامر الإدارة والقوانين والتحكم ولكن لا يرى أوامر المالك
    conn.sent.length = 0;
    await menuHandler(makeMsg({ chat: GRP_CHR, sender: ADMIN_A, isAdmin: true }), { conn, bot, command: "اوامر", text: "11" });
    const adminMenu = conn.sent.map((s) => s.payload.text || s.payload.caption || "").join("\n");
    assert.match(adminMenu, /تسجيل_مشرف/u);
    assert.match(adminMenu, /قائمة_المشرفين/u);
    assert.match(adminMenu, /سجل_المشرفين/u);
    assert.match(adminMenu, /تحكم/u);
    assert.match(adminMenu, /اضافة_قانون/u);
    assert.match(adminMenu, /قائمة_القوانين/u);
    assert.match(adminMenu, /حالة_مضاد_البوتات/u);

    const mOwnerCatAdmin = makeMsg({ chat: GRP_CHR, sender: ADMIN_A, isAdmin: true });
    await menuHandler(mOwnerCatAdmin, { conn, bot, command: "اوامر", text: "21" });
    assert.match(mOwnerCatAdmin.replies.at(-1), /للمالك فقط/u);

    // 3) المالك: يرى أوامر المالك في القسم 21
    conn.sent.length = 0;
    await menuHandler(makeMsg({ chat: GRP_CHR, sender: OWNER, isOwner: true, isAdmin: true }), { conn, bot, command: "اوامر", text: "21" });
    const ownerMenu = conn.sent.map((s) => s.payload.text || s.payload.caption || "").join("\n");
    assert.match(ownerMenu, /ايقاف/u);

    conn.sent.length = 0;
    await menuHandler(makeMsg({ chat: GRP_CHR }), { conn, bot, command: "اوامر", text: "15" });
    const charMenu = conn.sent.map((s) => s.payload.text || s.payload.caption || "").join("\n");
    assert.match(charMenu, /سحب_شخصية/u);
    assert.match(charMenu, /معلومات_شخصية/u);
    assert.match(charMenu, /لوحة_اللاعب/u);
    assert.match(charMenu, /ترتيب_اللاعبين/u);

    // .مساعدة للأوامر متعددة الكلمات والتفعيل
    const mHelp1 = makeMsg({ chat: GRP_CHR });
    await helpHandler(mHelp1, { conn, bot, command: "مساعدة", args: ["تفعيل", "الاستقبال"] });
    assert.match(mHelp1.replies.at(-1), /\.تفعيل الاستقبال/u);

    const mHelp2 = makeMsg({ chat: GRP_CHR });
    await helpHandler(mHelp2, { conn, bot, command: "مساعدة", args: ["تسجيل", "مشرف"] });
    assert.match(mHelp2.replies.at(-1), /المشرفين المعتمدين/u);

    // عدم اقتراح أمر وهمي غير مسجّل في bot.getAllCommands()
    const mUnknown = makeMsg({ chat: GRP_CHR });
    await helpHandler(mUnknown, { conn, bot, command: "مساعدة", args: ["امر_وهمي_تماما_xyz"] });
    assert.match(mUnknown.replies.at(-1), /أمر غير موجود/u);
    assert.doesNotMatch(mUnknown.replies.at(-1), /هل تقصد/u);

    // التأكد من استخراج الأوامر متعددة الكلمات بشكل صحيح
    const parsed = parseFlexibleCommand(".تسجيل مشرف @user");
    const cands = extractCommandCandidates(parsed);
    assert.equal(cands.some((c) => c.command === "تسجيل_مشرف" && c.args[0] === "@user"), true);
  } finally {
    teardownDB(dir);
  }
});

test("13) Anti-Bot system: toggles, status, review mode (no auto-kick on suspicion), whitelist, exemptions, confirmed block & restart persistence", async () => {
  const { dir, dbPath } = setupDB();
  try {
    const SUSPECT = "968900000088@s.whatsapp.net";
    const CONFIRMED_BOT = "968900000099@s.whatsapp.net";
    const WHITELISTED_BOT = "968900000077@s.whatsapp.net";
    const conn = makeConn({
      participants: [
        { id: BOT_JID, admin: "admin" },
        { id: OWNER, admin: "admin" },
        { id: ADMIN_A, admin: "admin" },
        { id: SUSPECT },
      ],
      groupName: "المجموعة الرئيسية",
    });
    const bot = {
      config: { owners: [{ jid: OWNER }] },
      getAllCommands: () => [settingsHandler, antiBotHandler],
    };

    // 1) تفعيل / إيقاف / حالة مضاد البوتات + عدم حجبها بواسطة featureGate
    for (const phrase of [".تفعيل مضاد البوتات", ".إيقاف مضاد البوتات", ".حالة مضاد البوتات"]) {
      assert.equal(await featureGate(makeMsg({ isAdmin: true, chat: GRP_PRI, body: phrase })), false);
    }

    await settingsHandler(makeMsg({ isAdmin: true, chat: GRP_PRI }), { conn, bot, command: "تفعيل", text: "مضاد البوتات", args: ["مضاد", "البوتات"] });
    assert.equal(isFeatureEnabled("antibot", { chatId: GRP_PRI, isGroup: true }), true);

    const mStatus = makeMsg({ isAdmin: true, chat: GRP_PRI });
    await antiBotHandler(mStatus, { conn, bot, command: "حالة_مضاد_البوتات", args: [] });
    assert.match(mStatus.replies.at(-1), /حالة مضاد البوتات/u);
    assert.match(mStatus.replies.at(-1), /🟢 مفعّل/u);
    assert.match(mStatus.replies.at(-1), /وضع المراجعة قبل الطرد/u);

    // 2) الاسم وحده لا يُعتبر مؤشراً (حساب عادي بدون مؤشرات تقنية = none)
    const normalCheck = inspectAccountIndicators(GRP_PRI, MEMBER, { messageId: "3A1234567890ABCDEF" });
    assert.equal(normalCheck.confidence, "none");

    // 3) رصد مؤشر تقني مشبوه (معرّف BAE*) في رسالة عضو -> وضع المراجعة، لا يطرد تلقائياً، يسجل ويبلّغ المالك!
    const susMsg = makeMsg({
      chat: GRP_PRI,
      sender: SUSPECT,
      isAdmin: false,
      key: { id: "BAE59F12345678", participant: SUSPECT },
      text: "مرحبا",
    });
    const hookRes = await noBotsHook(susMsg, { conn, bot });
    assert.equal(hookRes, false);
    assert.equal(conn.updates.some((u) => u.action === "remove"), false, "Must NOT auto-kick on mere suspicion");
    const ownerAlert = conn.sent.find((s) => s.chat === OWNER)?.payload?.text || "";
    assert.match(ownerAlert, /مضاد البوتات/u);
    assert.match(ownerAlert, /لم يُنفّذ أي طرد تلقائي/u);

    const stAfter = getAntiBotStatus(GRP_PRI);
    assert.equal(stAfter.pendingReviewsCount, 1);
    assert.equal(stAfter.suspiciousEventsCount, 1);

    // مراجعة القائمة عبر .مراجعة_البوتات
    await antiBotHandler(makeMsg({ isAdmin: true, chat: GRP_PRI }), { conn, bot, command: "مراجعة_البوتات", args: [] });
    assert.match(conn.sent.at(-1).payload.text, /قائمة مراجعة مضاد البوتات/u);

    // 4) قائمة الاستثناءات + عدم استهداف البوت أو الإدارة المعتمدة أو المالك
    registerTrustedAdmin(GRP_PRI, { targetJid: ADMIN_A, addedBy: OWNER });
    const wlRes = addAntiBotWhitelist(GRP_PRI, WHITELISTED_BOT);
    assert.equal(wlRes.ok, true);

    for (const protectedTarget of [BOT_JID, OWNER, DEVELOPER.jid, ADMIN_A, WHITELISTED_BOT]) {
      const kickTry = makeMsg({ isAdmin: true, chat: GRP_PRI, mentionedJid: [protectedTarget] });
      await antiBotHandler(kickTry, { conn, bot, command: "اعتماد_طرد_بوت", args: [] });
      assert.match(kickTry.replies.at(-1), /لا يمكن استهداف/u);
    }
    assert.equal(conn.updates.length, 0);

    // 5) طلب انضمام من حساب آلي محظور مؤكد -> يُرفض تلقائياً ويسجّل ويبلّغ المالك
    global.db.groups[GRP_PRI].blockedBotJids = [CONFIRMED_BOT];
    const reqRes = await handleAntiBotJoinRequest({ sock: conn, bot }, { groupJid: GRP_PRI, candidates: [CONFIRMED_BOT] });
    assert.equal(reqRes.blocked, true);
    assert.equal(reqRes.rejected, true);
    assert.ok(conn.joinUpdates.some((u) => u.action === "reject" && u.targets.includes(CONFIRMED_BOT)));

    // 6) تكرار محاولات الانضمام المشبوهة يسجل للمراجعة دون طرد تلقائي
    const burstUser = "968900000066@s.whatsapp.net";
    const tNow = 1_760_000_000_000;
    await handleAntiBotGroupJoin({ sock: conn, bot }, { chat: GRP_PRI, participants: [burstUser] }, { now: tNow });
    await handleAntiBotGroupJoin({ sock: conn, bot }, { chat: GRP_PRI, participants: [burstUser] }, { now: tNow + 10_000 });
    const burst3 = await handleAntiBotGroupJoin({ sock: conn, bot }, { chat: GRP_PRI, participants: [burstUser] }, { now: tNow + 20_000 });
    assert.equal(burst3.flagged.length, 1);
    assert.equal(burst3.flagged[0].removed, false);

    // 7) ظهور أوامر مضاد البوتات في .اوامر للمشرف واستمرار الحالة والبيانات بعد إعادة التشغيل
    conn.sent.length = 0;
    await menuHandler(makeMsg({ chat: GRP_PRI, sender: ADMIN_A, isAdmin: true }), { conn, bot, command: "اوامر", text: "11" });
    const menuTxt = conn.sent.map((s) => s.payload.text || s.payload.caption || "").join("\n");
    assert.match(menuTxt, /حالة_مضاد_البوتات/u);
    assert.match(menuTxt, /مراجعة_البوتات/u);

    global.db.flushSync();
    global.db = new UltraDB(dbPath);
    assert.equal(isFeatureEnabled("antibot", { chatId: GRP_PRI, isGroup: true }), true);
    const reloadedStatus = getAntiBotStatus(GRP_PRI);
    assert.equal(reloadedStatus.enabled, true);
    assert.equal(reloadedStatus.whitelistCount, 1);
    assert.ok(reloadedStatus.suspiciousEventsCount >= 2);
    assert.ok(reloadedStatus.pendingReviewsCount >= 1);

    // إيقاف مضاد البوتات والتحقق من حفظ الإيقاف
    await stopHandler(makeMsg({ isAdmin: true, chat: GRP_PRI }), { conn, bot, command: "ايقاف", text: "مضاد البوتات", args: ["مضاد", "البوتات"] });
    assert.equal(isFeatureEnabled("antibot", { chatId: GRP_PRI, isGroup: true }), false);
    global.db = new UltraDB(dbPath);
    assert.equal(isFeatureEnabled("antibot", { chatId: GRP_PRI, isGroup: true }), false);
  } finally {
    teardownDB(dir);
  }
});

test("14) Rules & Invite Links system: numbered CRUD, invite link attachment, send to member, independent toggle, per-group isolation & UltraDB persistence", async () => {
  const { dir, dbPath } = setupDB();
  try {
    const conn = makeConn({ groupName: "المجموعة الرئيسية" });
    const bot = { config: { owners: [{ jid: OWNER }] } };

    // 1) إضافة قوانين مرقّمة للمجموعة الرئيسية
    const add1 = makeMsg({ isAdmin: true, chat: GRP_PRI });
    await welcomeRulesHandler(add1, { conn, bot, command: "اضف_قانون", text: "الاحترام المتبادل بين جميع الأعضاء", args: ["الاحترام", "المتبادل", "بين", "جميع", "الأعضاء"] });
    assert.match(add1.replies.at(-1), /تم إضافة القانون رقم \*1\*/u);

    const add2 = makeMsg({ isAdmin: true, chat: GRP_PRI });
    await welcomeRulesHandler(add2, { conn, bot, command: "اضف_قانون", text: "يُمنع إرسال الروابط العشوائية", args: ["يُمنع", "إرسال", "الروابط", "العشوائية"] });
    assert.match(add2.replies.at(-1), /تم إضافة القانون رقم \*2\*/u);

    const add3 = makeMsg({ isAdmin: true, chat: GRP_PRI });
    await welcomeRulesHandler(add3, { conn, bot, command: "اضف_قانون", text: "الالتزام بنظام الألقاب في الاستقبال", args: ["الالتزام", "بنظام", "الألقاب", "في", "الاستقبال"] });
    assert.match(add3.replies.at(-1), /تم إضافة القانون رقم \*3\*/u);

    // 2) تعديل القانون رقم 2 وحذف القانون رقم 1 مع إعادة الترقيم التلقائي
    const ed2 = makeMsg({ isAdmin: true, chat: GRP_PRI });
    await welcomeRulesHandler(ed2, { conn, bot, command: "تعديل_قانون", text: "2 يُمنع نشر الروابط الإعلانية بدون إذن", args: ["2", "يُمنع", "نشر", "الروابط", "الإعلانية", "بدون", "إذن"] });
    assert.match(ed2.replies.at(-1), /تم تعديل القانون رقم \*2\*/u);

    const del1 = makeMsg({ isAdmin: true, chat: GRP_PRI });
    await welcomeRulesHandler(del1, { conn, bot, command: "حذف_قانون", text: "1", args: ["1"] });
    assert.match(del1.replies.at(-1), /تم حذف القانون رقم \*1\*/u);
    assert.equal(getGroupRules(GRP_PRI).items.length, 2);
    assert.equal(getGroupRules(GRP_PRI).items[0].text, "يُمنع نشر الروابط الإعلانية بدون إذن");

    // 3) إرفاق رابط دعوة المجموعة ورفض الروابط غير الصالحة
    const badLink = makeMsg({ isAdmin: true, chat: GRP_PRI });
    await welcomeRulesHandler(badLink, { conn, bot, command: "رابط_القوانين", text: "https://example.com/fake", args: ["https://example.com/fake"] });
    assert.match(badLink.replies.at(-1), /رابط دعوة واتساب صالحاً/u);

    const goodLink = "https://chat.whatsapp.com/MusashiRulesInvite9999";
    const okLink = makeMsg({ isAdmin: true, chat: GRP_PRI });
    await welcomeRulesHandler(okLink, { conn, bot, command: "رابط_القوانين", text: goodLink, args: [goodLink] });
    assert.match(okLink.replies.at(-1), /تم حفظ رابط دعوة المجموعة/u);

    // 4) عرض القوانين بشكل منظم مع رابط الدعوة وإرسالها لعضو محدد
    const showM = makeMsg({ isAdmin: false, chat: GRP_PRI, sender: MEMBER });
    await welcomeRulesHandler(showM, { conn, bot, command: "قوانين", text: "", args: [] });
    assert.match(showM.replies.at(-1), /قوانين المجموعة/u);
    assert.match(showM.replies.at(-1), /1️⃣/u);
    assert.match(showM.replies.at(-1), new RegExp(goodLink.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")));

    conn.sent.length = 0;
    const sendM = makeMsg({ isAdmin: true, chat: GRP_PRI, mentionedJid: [MEMBER] });
    await welcomeRulesHandler(sendM, { conn, bot, command: "ارسال_القوانين", text: "", args: [] });
    const sentGroupCard = conn.sent.find((s) => s.chat === GRP_PRI);
    const sentDmCard = conn.sent.find((s) => s.chat === MEMBER);
    assert.ok(sentGroupCard && sentGroupCard.payload.mentions.includes(MEMBER));
    assert.match(sentGroupCard.payload.text, /1️⃣/u);
    assert.match(sentGroupCard.payload.text, new RegExp(goodLink.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")));
    assert.ok(sentDmCard && /1️⃣/u.test(sentDmCard.payload.text));

    // 5) استقلالية القوانين بين المجموعات: GRP_CHR لا تحمل قوانين GRP_PRI
    assert.equal(getGroupRules(GRP_CHR).items.length, 0);

    // 6) إيقاف وتفعيل نظام القوانين بشكل مستقل عبر .إيقاف القوانين بدون إيقاف البوت!
    let exitCalled = false;
    const origExit = process.exit;
    process.exit = () => { exitCalled = true; };
    try {
      await stopHandler(makeMsg({ isAdmin: true, chat: GRP_PRI }), { conn, bot, command: "ايقاف", text: "القوانين", args: ["القوانين"] });
    } finally {
      process.exit = origExit;
    }
    assert.equal(exitCalled, false, ".إيقاف القوانين must NEVER stop the bot");
    assert.equal(isFeatureEnabled("rules", { chatId: GRP_PRI, isGroup: true }), false);
    assert.equal(isFeatureEnabled("rules", { chatId: GRP_CHR, isGroup: true }), true);

    // عند الإيقاف: .قوانين محجوب ولكن .اضف_قانون و .تفعيل القوانين غير محجوبين
    const blockedGate = await featureGate(makeMsg({ chat: GRP_PRI, sender: MEMBER, body: ".قوانين" }));
    assert.equal(blockedGate, true);
    assert.equal(await featureGate(makeMsg({ chat: GRP_PRI, isAdmin: true, body: ".اضف_قانون قانون احتياطي" })), false);
    assert.equal(await featureGate(makeMsg({ chat: GRP_PRI, isAdmin: true, body: ".تفعيل القوانين" })), false);

    // إعادة التفعيل واستمرار البيانات بعد إعادة تشغيل UltraDB
    await settingsHandler(makeMsg({ isAdmin: true, chat: GRP_PRI }), { conn, bot, command: "تفعيل", text: "القوانين", args: ["القوانين"] });
    assert.equal(isFeatureEnabled("rules", { chatId: GRP_PRI, isGroup: true }), true);

    global.db.flushSync();
    global.db = new UltraDB(dbPath);
    const reloaded = getGroupRules(GRP_PRI);
    assert.equal(reloaded.items.length, 2);
    assert.equal(reloaded.inviteLink, goodLink);
    assert.equal(reloaded.enabled, true);
  } finally {
    teardownDB(dir);
  }
});

test("15) Anti-Bot human verification (pass/fail/timeout/exemptions/3-group isolation), Dual Owner+Developer alerts, Trusted Admins .سجل_المشرفين & subtitle.js fix", async () => {
  const { dir } = setupDB();
  try {
    const HUMAN_NEW = "968900000101@s.whatsapp.net";
    const BOT_FAIL = "968900000102@s.whatsapp.net";
    const BOT_TIMEOUT = "968900000103@s.whatsapp.net";
    const conn = makeConn({
      participants: [
        { id: BOT_JID, admin: "admin" },
        { id: OWNER, admin: "admin" },
        { id: ADMIN_A, admin: "admin" },
        { id: ADMIN_UNREG, admin: "admin" },
        { id: HUMAN_NEW },
        { id: BOT_FAIL },
        { id: BOT_TIMEOUT },
      ],
      groupName: "مجموعة الاستقبال",
    });
    const bot = { config: { owners: [{ jid: OWNER }] } };

    // 1) تفعيل مضاد البوتات + التحقق البشري في GRP_REC فقط (استقلال تام عن GRP_PRI و GRP_CHR)
    setFeatureEnabled("antibot", true, { chatId: GRP_REC, isGroup: true });
    setFeatureEnabled("antibot_verify", true, { chatId: GRP_REC, isGroup: true });
    assert.equal(isFeatureEnabled("antibot_verify", { chatId: GRP_REC, isGroup: true }), true);
    assert.equal(isFeatureEnabled("antibot_verify", { chatId: GRP_PRI, isGroup: true }), false);
    assert.equal(isFeatureEnabled("antibot_verify", { chatId: GRP_CHR, isGroup: true }), false);

    // 2) عضو بشري حقيقي يدخل -> يتلقى سؤال تحقق ويجيب بأرقام عربية صحيحة -> يُقبل دون طرد
    const chHuman = await startAntiBotVerification({ sock: conn, bot }, GRP_REC, HUMAN_NEW, { a: 4, b: 5, now: 1_760_000_000_000 });
    assert.equal(chHuman.ok, true);
    assert.equal(chHuman.challenge.expectedAnswer, "9");

    const humanReply = makeMsg({ chat: GRP_REC, sender: HUMAN_NEW, body: "٩" });
    const passRes = await handleAntiBotVerificationMessage(humanReply, { conn, bot, now: 1_760_000_005_000 });
    assert.equal(passRes.handled, true);
    assert.equal(passRes.passed, true);
    assert.match(humanReply.replies.at(-1), /تم التحقق من هويتك بنجاح/u);
    assert.equal(conn.updates.length, 0);

    // 3) حساب يحاول تجاوز التحقق بأمر أو إجابات خاطئة 3 مرات -> يُمنع التجاوز ويُطرد بعد الفشل ويُبلّغ المالك + المطور معاً
    await startAntiBotVerification({ sock: conn, bot }, GRP_REC, BOT_FAIL, { a: 3, b: 6, now: 1_760_000_010_000 });
    conn.sent.length = 0;

    // محاولة تجاوز بإرسال أمر .اوامر بدلاً من الحل -> noBotsHook يعترضها (true)!
    const bypass1 = makeMsg({ chat: GRP_REC, sender: BOT_FAIL, body: ".اوامر" });
    assert.equal(await noBotsHook(bypass1, { conn, bot }), true);
    const wrong2 = makeMsg({ chat: GRP_REC, sender: BOT_FAIL, body: "99" });
    assert.equal(await noBotsHook(wrong2, { conn, bot }), true);
    const wrong3 = makeMsg({ chat: GRP_REC, sender: BOT_FAIL, body: "0" });
    assert.equal(await noBotsHook(wrong3, { conn, bot }), true);

    assert.ok(conn.updates.some((u) => u.action === "remove" && u.targets.includes(BOT_FAIL)));
    // تنبيه مزدوج للمالك والمطور
    assert.ok(conn.sent.some((s) => s.chat === OWNER && /فشل التحقق البشري/u.test(s.payload?.text || "")));
    assert.ok(conn.sent.some((s) => s.chat === DEVELOPER.jid && /فشل التحقق البشري/u.test(s.payload?.text || "")));

    // 4) انتهاء مهلة التحقق بدون رد -> sweepExpiredBotVerifications يطرد ويبلّغ المالك والمطور
    const tStart = 1_760_000_020_000;
    await startAntiBotVerification({ sock: conn, bot }, GRP_REC, BOT_TIMEOUT, { a: 2, b: 2, now: tStart });
    conn.sent.length = 0;
    const swept = await sweepExpiredBotVerifications({ sock: conn, bot }, { now: tStart + 4 * 60_000 });
    assert.equal(swept.length, 1);
    assert.equal(swept[0].removed, true);
    assert.ok(conn.updates.some((u) => u.action === "remove" && u.targets.includes(BOT_TIMEOUT)));
    assert.ok(conn.sent.some((s) => s.chat === OWNER));
    assert.ok(conn.sent.some((s) => s.chat === DEVELOPER.jid));

    // 5) الحسابات المحمية (المالك/المطور/البوت/المشرف المعتمد) لا يُفتح لها تحدي تحقق أبداً
    registerTrustedAdmin(GRP_REC, { targetJid: ADMIN_A, addedBy: OWNER });
    for (const safeJid of [OWNER, DEVELOPER.jid, BOT_JID, ADMIN_A]) {
      const ex = await startAntiBotVerification({ sock: conn, bot }, GRP_REC, safeJid);
      assert.equal(ex.ok, false);
      assert.equal(ex.exempt, true);
    }

    // 6) سجل المشرفين المعتمدين (.سجل_المشرفين) + إبلاغ المالك والمطور معاً عند الترقية غير المعتمدة
    conn.sent.length = 0;
    setFeatureEnabled("admin_guard", true, { chatId: GRP_REC, isGroup: true });
    await handleUnauthorizedPromotion({ sock: conn, bot }, { chat: GRP_REC, author: ADMIN_A, participants: [ADMIN_UNREG] });
    assert.ok(conn.sent.some((s) => s.chat === OWNER && /ترقية إشراف غير معتمدة/u.test(s.payload?.text || "")));
    assert.ok(conn.sent.some((s) => s.chat === DEVELOPER.jid && /ترقية إشراف غير معتمدة/u.test(s.payload?.text || "")));

    const logs = getTrustedAdminLogs(GRP_REC, 10);
    assert.ok(logs.length >= 2);
    conn.sent.length = 0;
    await trustedAdminsHandler(makeMsg({ isAdmin: true, chat: GRP_REC }), { conn, bot, command: "سجل_المشرفين", text: "", args: [] });
    assert.match(conn.sent.at(-1).payload.text, /سجل المشرفين المعتمدين/u);

    // 7) التحقق من عمل modules/movies/subtitle.js بعد إصلاح استيراد lib/llm.js و lib/ffmpeg-resolver.js
    const subMsg = makeMsg({ chat: GRP_PRI, sender: MEMBER });
    await subtitleHandler(subMsg, { conn, bot, text: "" });
    assert.match(subMsg.replies.at(-1), /ترجمة وتفريغ الفيديو/u);
  } finally {
    teardownDB(dir);
  }
});

test("16) Rules + Invite Links Full System: 3-group strict isolation, invite template customization & reordering, missing-rules owner alert (no bare link / no fake rules), retry dedup, control toggle, permissions & UltraDB reload", async () => {
  const { dir, dbPath } = setupDB();
  try {
    const GRP_EMPTY = "120363100000000099@g.us";
    const conn = makeConn({ groupName: "مجموعة الاختبار" });
    const bot = { config: { owners: [{ jid: OWNER }] } };

    // 1) تعيين المجموعات الثلاث المستقلة وربط روابطها وقوانينها الخاصة بكل مجموعة فقط
    setGroupRole("reception", GRP_REC, { applyDefaults: true, setBy: OWNER });
    setGroupRole("primary", GRP_PRI, { applyDefaults: true, setBy: OWNER });
    setGroupRole("characters", GRP_CHR, { applyDefaults: true, setBy: OWNER });

    const LINK_REC = "https://chat.whatsapp.com/MusashiReceptionLink111";
    const LINK_PRI = "https://chat.whatsapp.com/MusashiPrimaryLink222";
    const LINK_CHR = "https://chat.whatsapp.com/MusashiCharactersLink333";
    const LINK_EMPTY = "https://chat.whatsapp.com/MusashiEmptyGroupLink999";

    // ربط روابط الدعوة عبر .تعيين_رابط_المجموعة لكل مجموعة
    await receptionHandler(makeMsg({ isOwner: true, isAdmin: true, chat: GRP_REC, sender: OWNER }), { conn, bot, command: "تعيين_رابط_المجموعة", text: LINK_REC });
    await receptionHandler(makeMsg({ isOwner: true, isAdmin: true, chat: GRP_PRI, sender: OWNER }), { conn, bot, command: "تعيين_رابط_المجموعة", text: LINK_PRI });
    await receptionHandler(makeMsg({ isOwner: true, isAdmin: true, chat: GRP_CHR, sender: OWNER }), { conn, bot, command: "تعيين_رابط_المجموعة", text: LINK_CHR });
    await receptionHandler(makeMsg({ isOwner: true, isAdmin: true, chat: GRP_EMPTY, sender: OWNER }), { conn, bot, command: "تعيين_رابط_المجموعة", text: LINK_EMPTY });

    // إضافة قوانين مميّزة ومستقلة لكل مجموعة
    await welcomeRulesHandler(makeMsg({ isAdmin: true, chat: GRP_REC, sender: OWNER, isOwner: true }), { conn, bot, command: "اضافة_قانون", text: "قانون الاستقبال: التزم باختيار لقب أنمي فريد" });
    await welcomeRulesHandler(makeMsg({ isAdmin: true, chat: GRP_PRI, sender: OWNER, isOwner: true }), { conn, bot, command: "اضافة_قانون", text: "قانون الرئيسية 1: احترام جميع الأعضاء" });
    await welcomeRulesHandler(makeMsg({ isAdmin: true, chat: GRP_PRI, sender: OWNER, isOwner: true }), { conn, bot, command: "اضافة_قانون", text: "قانون الرئيسية 2: يمنع السب والشتم والإهانة" });
    await welcomeRulesHandler(makeMsg({ isAdmin: true, chat: GRP_CHR, sender: OWNER, isOwner: true }), { conn, bot, command: "اضافة_قانون", text: "قانون الشخصيات أ: يمنع الغش في السحب" });
    await welcomeRulesHandler(makeMsg({ isAdmin: true, chat: GRP_CHR, sender: OWNER, isOwner: true }), { conn, bot, command: "اضافة_قانون", text: "قانون الشخصيات ب: التزم بأدب المبارزات" });
    await welcomeRulesHandler(makeMsg({ isAdmin: true, chat: GRP_CHR, sender: OWNER, isOwner: true }), { conn, bot, command: "اضافة_قانون", text: "قانون الشخصيات ج: يمنع التبادل الوهمي" });

    // 2) التحقق من العزل الصارم: رابط الرئيسية يرفق قوانين الرئيسية فقط (لا الشخصيات ولا الاستقبال!)
    conn.sent.length = 0;
    await welcomeRulesHandler(makeMsg({ chat: GRP_REC, sender: MEMBER, key: { id: "msg-pri-1" } }), { conn, bot, command: "رابط_الرئيسية", text: "" });
    const priCard = conn.sent.at(-1)?.payload?.text || "";
    assert.match(priCard, /╭━━━ 🔱 MUSASHI BOT 🔱 ━━━╮/u);
    assert.match(priCard, /1️⃣ قانون الرئيسية 1: احترام جميع الأعضاء/u);
    assert.match(priCard, /2️⃣ قانون الرئيسية 2: يمنع السب والشتم والإهانة/u);
    assert.match(priCard, new RegExp(LINK_PRI.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")));
    assert.doesNotMatch(priCard, /قانون الشخصيات/u);
    assert.doesNotMatch(priCard, /قانون الاستقبال/u);

    // رابط الشخصيات عبر .لينك الشخصيات يرفق قوانين الشخصيات فقط!
    conn.sent.length = 0;
    await linkHandler(makeMsg({ isAdmin: true, chat: GRP_PRI, sender: ADMIN_A, key: { id: "msg-chr-1" } }), { conn, bot, text: "الشخصيات", args: ["الشخصيات"] });
    const chrCard = conn.sent.at(-1)?.payload?.text || "";
    assert.match(chrCard, /قانون الشخصيات أ/u);
    assert.match(chrCard, new RegExp(LINK_CHR.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")));
    assert.doesNotMatch(chrCard, /قانون الرئيسية/u);
    assert.doesNotMatch(chrCard, /قانون الاستقبال/u);

    // رابط الاستقبال يرفق قوانين الاستقبال فقط!
    conn.sent.length = 0;
    await welcomeRulesHandler(makeMsg({ chat: GRP_PRI, sender: MEMBER, key: { id: "msg-rec-1" } }), { conn, bot, command: "رابط_الاستقبال", text: "" });
    const recCard = conn.sent.at(-1)?.payload?.text || "";
    assert.match(recCard, /قانون الاستقبال/u);
    assert.match(recCard, new RegExp(LINK_REC.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")));
    assert.doesNotMatch(recCard, /قانون الرئيسية/u);
    assert.doesNotMatch(recCard, /قانون الشخصيات/u);

    // 3) تخصيص رسالة الدعوة (العنوان + المقدمة + التحذير الختامي) + إعادة ترتيب القوانين + .قائمة القوانين
    await welcomeRulesHandler(makeMsg({ isAdmin: true, chat: GRP_CHR, sender: OWNER, isOwner: true }), { conn, bot, command: "تعيين_عنوان_الدعوة", text: "⚔️ مرحباً بك في ساحة الشخصيات!" });
    await welcomeRulesHandler(makeMsg({ isAdmin: true, chat: GRP_CHR, sender: OWNER, isOwner: true }), { conn, bot, command: "تعيين_مقدمة_الدعوة", text: "اقرأ شروط عالم الشخصيات بعناية:" });
    await welcomeRulesHandler(makeMsg({ isAdmin: true, chat: GRP_CHR, sender: OWNER, isOwner: true }), { conn, bot, command: "تعيين_تحذير_الدعوة", text: "⚠️ مخالفة شروط المبارزات تعني الحظر." });
    await welcomeRulesHandler(makeMsg({ isAdmin: true, chat: GRP_CHR, sender: OWNER, isOwner: true }), { conn, bot, command: "ترتيب_قانون", text: "3 1" });

    const listMsg = makeMsg({ isAdmin: true, chat: GRP_CHR, sender: OWNER, isOwner: true });
    await welcomeRulesHandler(listMsg, { conn, bot, command: "قائمة_القوانين", text: "" });
    assert.match(listMsg.replies.at(-1), /1️⃣ قانون الشخصيات ج: يمنع التبادل الوهمي/u);
    assert.match(listMsg.replies.at(-1), /2️⃣ قانون الشخصيات أ/u);

    conn.sent.length = 0;
    await welcomeRulesHandler(makeMsg({ chat: GRP_CHR, sender: MEMBER, key: { id: "msg-chr-custom" } }), { conn, bot, command: "رابط_الدعوة", text: "" });
    const customCard = conn.sent.at(-1)?.payload?.text || "";
    assert.match(customCard, /⚔️ مرحباً بك في ساحة الشخصيات!/u);
    assert.match(customCard, /اقرأ شروط عالم الشخصيات بعناية:/u);
    assert.match(customCard, /1️⃣ قانون الشخصيات ج: يمنع التبادل الوهمي/u);
    assert.match(customCard, /⚠️ مخالفة شروط المبارزات تعني الحظر\./u);

    // 4) مجموعة بدون قوانين مسجّلة وميزة إرفاق القوانين مفعّلة -> لا يرسل الرابط وحده ولا يخترع قوانين وهمية، بل ينبّه المالك!
    conn.sent.length = 0;
    const emptyReq = makeMsg({ isAdmin: true, chat: GRP_EMPTY, sender: ADMIN_A, key: { id: "msg-empty-1" } });
    await receptionHandler(emptyReq, { conn, bot, command: "رابط_المجموعة", text: "" });
    // يجب ألا يُرسل الرابط منفرداً في المجموعة
    assert.equal(conn.sent.some((s) => s.chat === GRP_EMPTY && (s.payload?.text || "").includes(LINK_EMPTY)), false, "Must NOT send bare link when rules_with_invite is ON and no rules exist");
    // ويجب أن يتلقى المالك تنبيهاً
    assert.ok(conn.sent.some((s) => s.chat === OWNER && /لا توجد قوانين مسجّلة/u.test(s.payload?.text || "")));
    assert.match(emptyReq.replies.at(-1), /لا توجد قوانين مسجّلة/u);

    // كذلك في تدفق إتمام الاستقبال إذا كانت المجموعة المستهدفة بدون أي قوانين -> لا يرسل رابطاً منفرداً وينبّه المالك!
    clearRulesRuntimeState();
    conn.sent.length = 0;
    global.db.groups[GRP_EMPTY].features = { reception: true, rules_with_invite: true };
    global.db.groups[GRP_EMPTY].receptionPending = {
      [MEMBER]: { userJid: MEMBER, participantJids: [MEMBER], receptionGroupJid: GRP_EMPTY, step: "inviter", nickname: "Zoro", startedAt: Date.now() },
    };
    const recNoRulesOut = await handleReceptionMessage({
      isGroup: true,
      chat: GRP_EMPTY,
      sender: MEMBER,
      body: "لا أعلم",
      key: { participant: MEMBER },
      sock: conn,
      bot,
    });
    assert.match(recNoRulesOut, /لم تُسجّل قوانين المجموعة بعد/u);
    assert.equal(conn.sent.some((s) => s.chat === MEMBER && (s.payload?.text || "").includes(LINK_EMPTY)), false);
    assert.ok(conn.sent.some((s) => s.chat === OWNER && /لا توجد قوانين مسجّلة/u.test(s.payload?.text || "")));

    // 5) إيقاف ميزة إرفاق القوانين مع الرابط من قائمة التحكم -> يظهر في .تحكم قسم 5 ويسمح بإرسال الرابط وحده عند الإيقاف
    conn.sent.length = 0;
    await settingsHandler(makeMsg({ isAdmin: true, chat: GRP_EMPTY, sender: ADMIN_A }), { conn, bot, command: "تحكم", text: "قسم 5", args: ["قسم", "5"] });
    const sec5Text = conn.sent.at(-1)?.payload?.text || "";
    assert.match(sec5Text, /إرفاق القوانين مع الرابط/u);

    await stopHandler(makeMsg({ isAdmin: true, chat: GRP_EMPTY, sender: ADMIN_A }), { conn, bot, command: "ايقاف", text: "إرفاق القوانين مع الرابط", args: ["إرفاق", "القوانين", "مع", "الرابط"] });
    assert.equal(isFeatureEnabled("rules_with_invite", { chatId: GRP_EMPTY, isGroup: true }), false);
    assert.equal(isFeatureEnabled("rules_with_invite", { chatId: GRP_PRI, isGroup: true }), true);

    conn.sent.length = 0;
    await receptionHandler(makeMsg({ isAdmin: true, chat: GRP_EMPTY, sender: ADMIN_A, key: { id: "msg-empty-off" } }), { conn, bot, command: "رابط_المجموعة", text: "" });
    assert.ok(conn.sent.some((s) => s.chat === GRP_EMPTY && (s.payload?.text || "").includes(LINK_EMPTY)));

    // 6) منع تكرار الرسالة عند إعادة المحاولة (Deduplication)
    conn.sent.length = 0;
    const d1 = await sendGroupInviteWithRules({ conn, bot, recipientChat: MEMBER, targetGroupJid: GRP_PRI, inviteLink: LINK_PRI, dedupKey: "retry-key-42" });
    const d2 = await sendGroupInviteWithRules({ conn, bot, recipientChat: MEMBER, targetGroupJid: GRP_PRI, inviteLink: LINK_PRI, dedupKey: "retry-key-42" });
    assert.equal(d1.ok, true);
    assert.equal(d1.deduplicated, false);
    assert.equal(d2.ok, true);
    assert.equal(d2.deduplicated, true);
    assert.equal(conn.sent.filter((s) => s.chat === MEMBER).length, 1);

    // 7) التحقق الصارم من الصلاحيات (عضو عادي + مشرف غير معتمد مع strict_trusted_admins)
    const memberTry = makeMsg({ isAdmin: false, chat: GRP_PRI, sender: MEMBER });
    await welcomeRulesHandler(memberTry, { conn, bot, command: "اضافة_قانون", text: "محاولة عضو غير مصرح" });
    assert.match(memberTry.replies.at(-1), /للمالك والمشرفين المصرح لهم فقط/u);

    setFeatureEnabled("strict_trusted_admins", true, { chatId: GRP_PRI, isGroup: true });
    registerTrustedAdmin(GRP_PRI, { targetJid: ADMIN_A, addedBy: OWNER });
    const unregAdminTry = makeMsg({ isAdmin: true, chat: GRP_PRI, sender: ADMIN_UNREG });
    await welcomeRulesHandler(unregAdminTry, { conn, bot, command: "اضافة_قانون", text: "محاولة مشرف غير معتمد" });
    assert.match(unregAdminTry.replies.at(-1), /مشرفاً معتمداً/u);

    const trustedAdminTry = makeMsg({ isAdmin: true, chat: GRP_PRI, sender: ADMIN_A });
    await welcomeRulesHandler(trustedAdminTry, { conn, bot, command: "اضافة_قانون", text: "قانون أضافه مشرف معتمد بنجاح" });
    assert.match(trustedAdminTry.replies.at(-1), /تم إضافة القانون رقم \*3\*/u);

    // 8) تحليل الأوامر متعددة الكلمات المطلوبة بالمسافات
    for (const [phrase, expectedCmd] of [
      [".إضافة قانون احترام الأعضاء", "اضافه_قانون"],
      [".حذف قانون 2", "حذف_قانون"],
      [".تعديل قانون 1 نص جديد", "تعديل_قانون"],
      [".قائمة القوانين", "قائمه_القوانين"],
      [".إرسال القوانين", "ارسال_القوانين"],
      [".تعيين رابط المجموعة https://chat.whatsapp.com/Test12345678", "تعيين_رابط_المجموعه"],
    ]) {
      const cands = extractCommandCandidates(parseFlexibleCommand(phrase));
      assert.equal(cands.some((c) => c.command === expectedCmd), true, `Expected ${phrase} -> ${expectedCmd}`);
    }

    // 9) حفظ القوانين والقالب والروابط وحالة التفعيل بعد إعادة تشغيل البوت (UltraDB reload)
    global.db.flushSync();
    global.db = new UltraDB(dbPath);
    assert.equal(getGroupRules(GRP_PRI).items.length, 3);
    assert.equal(getGroupRules(GRP_CHR).items[0].text, "قانون الشخصيات ج: يمنع التبادل الوهمي");
    assert.equal(getInviteTemplate(GRP_CHR).title, "⚔️ مرحباً بك في ساحة الشخصيات!");
    assert.equal(getInviteTemplate(GRP_CHR).intro, "اقرأ شروط عالم الشخصيات بعناية:");
    assert.equal(getInviteTemplate(GRP_CHR).footerWarning, "⚠️ مخالفة شروط المبارزات تعني الحظر.");
    assert.equal(getGroupRules(GRP_REC).inviteLink, LINK_REC);
    assert.equal(isFeatureEnabled("rules_with_invite", { chatId: GRP_EMPTY, isGroup: true }), false);
    assert.equal(isFeatureEnabled("rules_with_invite", { chatId: GRP_PRI, isGroup: true }), true);
  } finally {
    teardownDB(dir);
  }
});

test("17) Management Group isolation, full promoter identity in triple alert (Owner+Developer+Management), continuous admin sweeper, universal Owner/Developer/Bot protection & strict non-admin blocking", async () => {
  const { dir, dbPath } = setupDB();
  try {
    const GRP_MGT = "120363100000000004@g.us";
    const LINK_MGT = "https://chat.whatsapp.com/MusashiManagementLink444";
    const conn = makeConn({
      participants: [
        { id: BOT_JID, admin: "admin" },
        { id: OWNER, admin: "admin" },
        { id: CREATOR, admin: "superadmin" },
        { id: ADMIN_A, admin: "admin" },
        { id: ADMIN_UNREG, admin: "admin" },
        { id: DEVELOPER.jid },
        { id: MEMBER },
      ],
      groupName: "المجموعة الرئيسية",
    });
    const bot = { config: { owners: [{ jid: OWNER }] } };

    // 1) تعيين مجموعة الإدارة باستقلالية كاملة عن الاستقبال والرئيسية والشخصيات
    setGroupRole("reception", GRP_REC, { applyDefaults: true, setBy: OWNER });
    setGroupRole("primary", GRP_PRI, { applyDefaults: true, setBy: OWNER });
    setGroupRole("characters", GRP_CHR, { applyDefaults: true, setBy: OWNER });
    const mgtRes = makeMsg({ isOwner: true, isAdmin: true, chat: GRP_MGT, sender: OWNER });
    await groupRolesHandler(mgtRes, { conn, bot, command: "تعيين_مجموعة_الادارة", text: "" });
    assert.match(mgtRes.replies.at(-1), /مجموعة الإدارة/u);
    assert.equal(getConfiguredGroups().management, GRP_MGT);
    assert.equal(isFeatureEnabled("admin_guard", { chatId: GRP_MGT, isGroup: true }), true);
    assert.equal(isFeatureEnabled("antibot", { chatId: GRP_MGT, isGroup: true }), true);
    assert.equal(isFeatureEnabled("admin_only", { chatId: GRP_MGT, isGroup: true }), true);
    assert.equal(isFeatureEnabled("reception", { chatId: GRP_MGT, isGroup: true }), false);
    assert.equal(isFeatureEnabled("reception", { chatId: GRP_REC, isGroup: true }), true);
    assert.equal(isFeatureEnabled("gacha", { chatId: GRP_CHR, isGroup: true }), true);

    // عرض جميع المجموعات المستقلة في .اعدادات المجموعات + رابط مجموعة الإدارة بقوانينها فقط
    const cfgView = makeMsg({ isOwner: true, isAdmin: true, chat: GRP_MGT, sender: OWNER });
    await groupRolesHandler(cfgView, { conn, bot, command: "اعدادات_المجموعات", text: "" });
    assert.match(cfgView.replies.at(-1), /مجموعة الإدارة/u);
    assert.match(cfgView.replies.at(-1), /مجموعة الاستقبال/u);
    assert.match(cfgView.replies.at(-1), /المجموعة الرئيسية/u);
    assert.match(cfgView.replies.at(-1), /مجموعة الشخصيات/u);

    await welcomeRulesHandler(makeMsg({ isOwner: true, isAdmin: true, chat: GRP_MGT, sender: OWNER }), { conn, bot, command: "اضافة_قانون", text: "قانون الإدارة: سرية التقارير الأمنية واجبة" });
    await welcomeRulesHandler(makeMsg({ isOwner: true, isAdmin: true, chat: GRP_MGT, sender: OWNER }), { conn, bot, command: "رابط_القوانين", text: LINK_MGT });
    conn.sent.length = 0;
    await welcomeRulesHandler(makeMsg({ isOwner: true, isAdmin: true, chat: GRP_PRI, sender: OWNER, key: { id: "mgt-link-1" } }), { conn, bot, command: "رابط_الادارة", text: "" });
    assert.match(conn.sent.at(-1).payload.text, /قانون الإدارة/u);
    assert.match(conn.sent.at(-1).payload.text, new RegExp(LINK_MGT.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")));

    // 2) ترقية غير معتمدة -> سحب الإشراف + تسجيل كامل بيانات المرقّي + تنبيه ثلاثي (المالك + المطور + مجموعة الإدارة)
    global.db.users[ADMIN_A] = { name: "أحمد المشرف" };
    registerTrustedAdmin(GRP_PRI, { targetJid: ADMIN_A, addedBy: OWNER });
    setFeatureEnabled("admin_guard", true, { chatId: GRP_PRI, isGroup: true });
    conn.sent.length = 0;
    conn.updates.length = 0;

    const promoRes = await handleUnauthorizedPromotion({ sock: conn, bot }, {
      chat: GRP_PRI,
      author: ADMIN_A,
      participants: [ADMIN_UNREG],
      subject: "المجموعة الرئيسية",
    });
    assert.equal(promoRes.handled, true);
    assert.equal(promoRes.actions[0].demoted, true);
    assert.equal(promoRes.actions[0].promoterInfo.name, "أحمد المشرف");
    assert.ok(conn.updates.some((u) => u.action === "demote" && u.targets.includes(ADMIN_UNREG)));

    for (const alertDest of [OWNER, DEVELOPER.jid, GRP_MGT]) {
      const alertMsg = conn.sent.find((s) => s.chat === alertDest)?.payload?.text || "";
      assert.match(alertMsg, /ترقية إشراف غير معتمدة/u, `Alert missing for ${alertDest}`);
      assert.match(alertMsg, /أحمد المشرف/u, `Promoter name missing in alert for ${alertDest}`);
      assert.match(alertMsg, new RegExp(ADMIN_A.split("@")[0]), `Promoter phone missing in alert for ${alertDest}`);
    }
    const latestLog = getTrustedAdminLogs(GRP_PRI, 5)[0];
    assert.equal(latestLog.actorName, "أحمد المشرف");
    assert.equal(latestLog.actor, ADMIN_A);

    // 3) الكناس الدوري للمشرفين غير المعتمدين يضمن عدم بقاء أي مشرف غير مسجّل (مع استقلال قوائم كل مجموعة)
    conn.updates.length = 0;
    const sweepRes = await sweepUnregisteredAdminsAcrossGroups({ sock: conn, bot });
    assert.ok(sweepRes.some((r) => r.chatId === GRP_PRI && r.demoted.some((d) => d.jid === ADMIN_UNREG)));
    // في GRP_PRI (حيث ADMIN_A مسجّل كمعتمد): لا يُلمس ADMIN_A ولا الحسابات المحمية أبداً
    assert.equal(conn.updates.some((u) => u.chat === GRP_PRI && (u.targets.includes(ADMIN_A) || u.targets.includes(OWNER) || u.targets.includes(BOT_JID) || u.targets.includes(CREATOR))), false);
    // في جميع المجموعات (بما فيها GRP_MGT): لا يُلمس المالك ولا البوت ولا المنشئ أبداً
    assert.equal(conn.updates.some((u) => u.targets.includes(OWNER) || u.targets.includes(BOT_JID) || u.targets.includes(CREATOR)), false);

    // 4) حماية شاملة للمالك والمطور والبوت عبر الطرد والخفض والكتم والحذف ومضاد الروابط ونظام التحذيرات
    for (const protectedUser of [OWNER, DEVELOPER.jid, BOT_JID]) {
      for (const cmd of ["طرد", "خفض"]) {
        const mAct = makeMsg({ isAdmin: true, chat: GRP_PRI, sender: ADMIN_A, mentionedJid: [protectedUser] });
        await controlHandler(mAct, { conn, bot, command: cmd, text: "" });
        assert.match(mAct.replies.at(-1), /لا يمكن (طرد|تخفيض)/u);
      }
      const mMute = makeMsg({ isAdmin: true, chat: GRP_PRI, sender: ADMIN_A, mentionedJid: [protectedUser] });
      await muteHandler(mMute, { conn, bot, command: "كتم" });
      assert.match(mMute.replies.at(-1), /لا يمكن كتم المالك أو المطور أو البوت/u);
    }

    // منع غير المالك من حذف رسالة المطور/المالك، ومنع .رفع لشخص غير معتمد أثناء تفعيل admin_guard
    const delDev = makeMsg({ isAdmin: true, isOwner: false, chat: GRP_PRI, sender: ADMIN_A, quoted: { sender: DEVELOPER.jid, key: { id: "dev-msg-1" } } });
    await deleteHandler(delDev, { conn, bot });
    assert.match(delDev.replies.at(-1), /لا يمكن حذف رسائل المالك أو المطور/u);

    const promoteUnreg = makeMsg({ isAdmin: true, isOwner: false, chat: GRP_PRI, sender: ADMIN_A, mentionedJid: [MEMBER] });
    await controlHandler(promoteUnreg, { conn, bot, command: "رفع", text: "" });
    assert.match(promoteUnreg.replies.at(-1), /المشرفين المعتمدين/u);

    // مضاد الروابط ونظام التحذيرات يعفيان المطور تلقائياً حتى لو لم يكن مشرفاً
    setFeatureEnabled("antilink", true, { chatId: GRP_PRI, isGroup: true });
    const devLinkMsg = makeMsg({ isAdmin: false, isOwner: false, chat: GRP_PRI, sender: DEVELOPER.jid, text: "https://example.com" });
    assert.equal(await antiLinkHook(devLinkMsg, { conn, bot }), false);
    const devWarn = await applyViolation(conn, devLinkMsg, { reasonLabel: "اختبار", violationType: "antilink" });
    assert.equal(devWarn.exempt, true);

    // 5) منع الأعضاء العاديين من تنفيذ أوامر المشرفين عبر كل طبقة (control / mute / delete / admin-protection)
    for (const [fn, opts] of [
      [controlHandler, { command: "طرد", text: "" }],
      [muteHandler, { command: "كتم" }],
      [deleteHandler, {}],
    ]) {
      const mMem = makeMsg({ isAdmin: false, isOwner: false, chat: GRP_PRI, sender: MEMBER, mentionedJid: [ADMIN_UNREG], quoted: { sender: ADMIN_UNREG } });
      await fn(mMem, { conn, bot, ...opts });
      assert.match(mMem.replies.at(-1), /لمشرفي المجموعة والمالك فقط/u);
    }
    const mHookMem = makeMsg({ isAdmin: false, isOwner: false, chat: GRP_PRI, sender: MEMBER, body: ".قفل" });
    assert.equal(await adminProtectionHook(mHookMem, { conn, bot }), true);
    assert.match(mHookMem.replies.at(-1), /للمشرفين المعتمدين والمالك فقط/u);

    // 6) استمرار بيانات مجموعة الإدارة وسجل بيانات المرقّي بعد إعادة تشغيل UltraDB
    global.db.flushSync();
    global.db = new UltraDB(dbPath);
    assert.equal(getConfiguredGroups().management, GRP_MGT);
    assert.equal(isFeatureEnabled("admin_guard", { chatId: GRP_MGT, isGroup: true }), true);
    assert.equal(getTrustedAdminLogs(GRP_PRI, 5)[0].actorName, "أحمد المشرف");
  } finally {
    teardownDB(dir);
  }
});

test("18) Multi-Management Groups (add/list/alert-filter/numbered-invite/remove) + Full Sub-Bot Isolation by subId (features, hooks, rules, trusted admins, multi-management alerts, unscoped fail-closed & UltraDB persistence)", async () => {
  const { dir, dbPath } = setupDB();
  try {
    const GRP_MGT_1 = "120363100000000041@g.us";
    const GRP_MGT_2 = "120363100000000042@g.us";
    const GRP_SHARED = "120363100000000050@g.us";
    const SUB1_MGT = "120363100000000061@g.us";
    const SUB2_MGT = "120363100000000062@g.us";
    const SUB1_OWNER = "967711111111@s.whatsapp.net";
    const SUB2_OWNER = "967722222222@s.whatsapp.net";
    const SUB1_ADMIN = "967711111112@s.whatsapp.net";
    const SUB2_ADMIN = "967722222223@s.whatsapp.net";

    const LINK_MGT_1 = "https://chat.whatsapp.com/MusashiMgmtGroupOne111";
    const LINK_MGT_2 = "https://chat.whatsapp.com/MusashiMgmtGroupTwo222";
    const LINK_EMPTY_TEST = "https://chat.whatsapp.com/MusashiNoRulesCheck999";

    const mainBot = { config: { owners: [{ jid: OWNER }] } };
    const sub1 = { isSubBot: true, id: "sub111", subId: "sub111", ownerJid: SUB1_OWNER };
    const sub2 = { isSubBot: true, id: "sub222", subId: "sub222", ownerJid: SUB2_OWNER };
    const unscopedSub = { isSubBot: true };

    global.db.subConfigs.sub111 = { ownerJid: SUB1_OWNER, ownerPhone: "967711111111", ownerName: "مالك الفرعي 1" };
    global.db.subConfigs.sub222 = { ownerJid: SUB2_OWNER, ownerPhone: "967722222222", ownerName: "مالك الفرعي 2" };

    const conn = makeConn({
      participants: [
        { id: BOT_JID, admin: "admin" },
        { id: OWNER, admin: "admin" },
        { id: SUB1_OWNER, admin: "admin" },
        { id: SUB2_OWNER, admin: "admin" },
        { id: ADMIN_A, admin: "admin" },
        { id: ADMIN_UNREG, admin: "admin" },
        { id: MEMBER },
      ],
      groupName: "مجموعة الاختبار المشتركة",
    });

    // ═══ الجزء الأول: تعدد مجموعات الإدارة على البوت الرئيسي ═══
    const add1 = makeMsg({ isOwner: true, isAdmin: true, chat: GRP_MGT_1, sender: OWNER });
    await groupRolesHandler(add1, { conn, bot: mainBot, command: "اضافة_مجموعة_ادارة", text: "" });
    assert.match(add1.replies.at(-1), /تمت إضافة مجموعة إدارة/u);

    const add2 = makeMsg({ isOwner: true, isAdmin: true, chat: GRP_MGT_2, sender: OWNER });
    await groupRolesHandler(add2, { conn, bot: mainBot, command: "اضافة_مجموعة_ادارة", text: "" });
    assert.match(add2.replies.at(-1), /الإجمالي: \*2\*/u);

    assert.equal(listManagementGroups(mainBot).length, 2);
    assert.equal(getConfiguredGroups(mainBot).management, GRP_MGT_1);

    const listView = makeMsg({ isOwner: true, isAdmin: true, chat: GRP_MGT_1, sender: OWNER });
    await groupRolesHandler(listView, { conn, bot: mainBot, command: "مجموعات_الادارة", text: "" });
    assert.match(listView.replies.at(-1), new RegExp(GRP_MGT_1.replace(".", "\\.")));
    assert.match(listView.replies.at(-1), new RegExp(GRP_MGT_2.replace(".", "\\.")));

    // ترقية غير معتمدة -> تستقبلها مجموعتا الإدارة معاً + المالك + المطور
    setFeatureEnabled("admin_guard", true, { chatId: GRP_PRI, isGroup: true, bot: mainBot });
    registerTrustedAdmin(GRP_PRI, { targetJid: ADMIN_A, addedBy: OWNER, scope: mainBot });
    conn.sent.length = 0;
    await handleUnauthorizedPromotion({ sock: conn, bot: mainBot }, {
      chat: GRP_PRI,
      author: ADMIN_A,
      participants: [ADMIN_UNREG],
      subject: "المجموعة الرئيسية",
    });
    for (const dest of [OWNER, DEVELOPER.jid, GRP_MGT_1, GRP_MGT_2]) {
      assert.ok(conn.sent.some((s) => s.chat === dest && /ترقية إشراف غير معتمدة/u.test(s.payload?.text || "")), `Expected trustedAdmins alert in ${dest}`);
    }

    // تخصيص تنبيهات GRP_MGT_2 لتستقبل «البوتات» فقط (.تنبيهات الادارة البوتات)
    const filterMsg = makeMsg({ isOwner: true, isAdmin: true, chat: GRP_MGT_2, sender: OWNER });
    await groupRolesHandler(filterMsg, { conn, bot: mainBot, command: "تنبيهات_الادارة", text: "البوتات" });
    assert.match(filterMsg.replies.at(-1), /الإشراف 🔴 · البوتات 🟢 · القوانين 🔴/u);

    // 1) تنبيه إشراف جديد -> يصل لـ GRP_MGT_1 ولا يصل لـ GRP_MGT_2!
    conn.sent.length = 0;
    await handleUnauthorizedPromotion({ sock: conn, bot: mainBot }, {
      chat: GRP_PRI,
      author: ADMIN_A,
      participants: [ADMIN_UNREG],
      subject: "المجموعة الرئيسية",
    });
    assert.equal(conn.sent.some((s) => s.chat === GRP_MGT_1 && /ترقية إشراف غير معتمدة/u.test(s.payload?.text || "")), true);
    assert.equal(conn.sent.some((s) => s.chat === GRP_MGT_2 && /ترقية إشراف غير معتمدة/u.test(s.payload?.text || "")), false);

    // 2) تنبيه نقص القوانين -> يصل لـ GRP_MGT_1 ولا يصل لـ GRP_MGT_2!
    clearRulesRuntimeState();
    conn.sent.length = 0;
    await sendGroupInviteWithRules({ conn, bot: mainBot, recipientChat: GRP_PRI, targetGroupJid: GRP_SHARED, inviteLink: LINK_EMPTY_TEST, dedupKey: "mgt-missing-rules-1" });
    assert.equal(conn.sent.some((s) => s.chat === GRP_MGT_1 && /لا توجد قوانين مسجّلة/u.test(s.payload?.text || "")), true);
    assert.equal(conn.sent.some((s) => s.chat === GRP_MGT_2 && /لا توجد قوانين مسجّلة/u.test(s.payload?.text || "")), false);

    // 3) تنبيه مضاد البوتات -> يصل لكلا المجموعتين GRP_MGT_1 و GRP_MGT_2!
    clearAntiBotRuntimeTrackers();
    setFeatureEnabled("antibot", true, { chatId: GRP_PRI, isGroup: true, bot: mainBot });
    conn.sent.length = 0;
    await handleAntiBotGroupJoin({ sock: conn, bot: mainBot }, {
      chat: GRP_PRI,
      participants: [MEMBER],
      now: 1_760_100_000_000,
    });
    await handleAntiBotGroupJoin({ sock: conn, bot: mainBot }, {
      chat: GRP_PRI,
      participants: [MEMBER],
      now: 1_760_100_005_000,
    });
    await handleAntiBotGroupJoin({ sock: conn, bot: mainBot }, {
      chat: GRP_PRI,
      participants: [MEMBER],
      now: 1_760_100_010_000,
    });
    assert.equal(conn.sent.some((s) => s.chat === GRP_MGT_1 && /مضاد البوتات/u.test(s.payload?.text || "")), true);
    assert.equal(conn.sent.some((s) => s.chat === GRP_MGT_2 && /مضاد البوتات/u.test(s.payload?.text || "")), true);

    // قوانين وروابط مستقلة لكل مجموعة إدارة + أمر .رابط الادارة 2
    await welcomeRulesHandler(makeMsg({ isOwner: true, isAdmin: true, chat: GRP_MGT_1, sender: OWNER }), { conn, bot: mainBot, command: "اضافة_قانون", text: "قانون الإدارة الأولى: متابعة الاستقبال" });
    await welcomeRulesHandler(makeMsg({ isOwner: true, isAdmin: true, chat: GRP_MGT_1, sender: OWNER }), { conn, bot: mainBot, command: "رابط_القوانين", text: LINK_MGT_1 });
    await welcomeRulesHandler(makeMsg({ isOwner: true, isAdmin: true, chat: GRP_MGT_2, sender: OWNER }), { conn, bot: mainBot, command: "اضافة_قانون", text: "قانون الإدارة الثانية: مراقبة مضاد البوتات" });
    await welcomeRulesHandler(makeMsg({ isOwner: true, isAdmin: true, chat: GRP_MGT_2, sender: OWNER }), { conn, bot: mainBot, command: "رابط_القوانين", text: LINK_MGT_2 });

    conn.sent.length = 0;
    await welcomeRulesHandler(makeMsg({ isOwner: true, isAdmin: true, chat: GRP_PRI, sender: OWNER, key: { id: "mgt-link-2" } }), { conn, bot: mainBot, command: "رابط_الادارة", text: "2" });
    const mgt2Card = conn.sent.at(-1)?.payload?.text || "";
    assert.match(mgt2Card, /قانون الإدارة الثانية/u);
    assert.match(mgt2Card, new RegExp(LINK_MGT_2.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")));
    assert.doesNotMatch(mgt2Card, /قانون الإدارة الأولى/u);

    // حذف مجموعة الإدارة الأولى -> تصبح الثانية هي الأساسية دون حذف قوانين الأولى
    const rm1 = makeMsg({ isOwner: true, isAdmin: true, chat: GRP_MGT_1, sender: OWNER });
    await groupRolesHandler(rm1, { conn, bot: mainBot, command: "حذف_مجموعة_ادارة", text: "" });
    assert.match(rm1.replies.at(-1), /مجموعات الإدارة المتبقية: \*1\*/u);
    assert.equal(getConfiguredGroups(mainBot).management, GRP_MGT_2);
    assert.equal(getGroupRules(GRP_MGT_1, mainBot).items.length, 1);

    // ═══ الجزء الثاني: العزل الكامل لكل Sub-Bot برقم subId (حتى داخل نفس المجموعة GRP_SHARED!) ═══
    // تفعيل ميزات مختلفة تماماً على Main و SUB_1 و SUB_2 لنفس المعرّف GRP_SHARED
    await settingsHandler(makeMsg({ isAdmin: true, isOwner: true, chat: GRP_SHARED, sender: OWNER }), { conn, bot: mainBot, command: "ايقاف", text: "مضاد الروابط" });
    await settingsHandler(makeMsg({ isAdmin: true, isOwner: true, chat: GRP_SHARED, sender: SUB1_OWNER }), { conn, bot: sub1, command: "تفعيل", text: "مضاد الروابط" });
    await settingsHandler(makeMsg({ isAdmin: true, isOwner: true, chat: GRP_SHARED, sender: SUB2_OWNER }), { conn, bot: sub2, command: "ايقاف", text: "مضاد الروابط" });

    assert.equal(isFeatureEnabled("antilink", { chatId: GRP_SHARED, isGroup: true, bot: mainBot }), false);
    assert.equal(isFeatureEnabled("antilink", { chatId: GRP_SHARED, isGroup: true, bot: sub1 }), true);
    assert.equal(isFeatureEnabled("antilink", { chatId: GRP_SHARED, isGroup: true, bot: sub2 }), false);
    // البوت الفرعي المجهول (بدون subId) يبقى محجوباً (fail-closed)
    assert.equal(isFeatureEnabled("antilink", { chatId: GRP_SHARED, isGroup: true, bot: unscopedSub }), false);

    // خطاف مضاد الروابط يحذف المخالفة فقط على sub1 ولا يتأثر به mainBot أو sub2 أو unscopedSub!
    conn.sent.length = 0;
    const linkMsg1 = makeMsg({ isAdmin: false, isOwner: false, chat: GRP_SHARED, sender: MEMBER, text: "https://spam-example.com", key: { id: "sub-link-1" } });
    assert.equal(await antiLinkHook(linkMsg1, { conn, bot: mainBot }), false);
    assert.equal(await antiLinkHook(linkMsg1, { conn, bot: sub2 }), false);
    assert.equal(await antiLinkHook(linkMsg1, { conn, bot: unscopedSub }), false);
    assert.equal(await antiLinkHook(linkMsg1, { conn, bot: sub1 }), true);

    // قوانين مستقلة تماماً لكل بوت داخل نفس المجموعة GRP_SHARED
    await welcomeRulesHandler(makeMsg({ isAdmin: true, isOwner: true, chat: GRP_SHARED, sender: OWNER }), { conn, bot: mainBot, command: "اضافة_قانون", text: "قانون البوت الرئيسي فقط" });
    await welcomeRulesHandler(makeMsg({ isAdmin: true, isOwner: true, chat: GRP_SHARED, sender: SUB1_OWNER }), { conn, bot: sub1, command: "اضافة_قانون", text: "قانون البوت الفرعي الأول فقط" });
    await welcomeRulesHandler(makeMsg({ isAdmin: true, isOwner: true, chat: GRP_SHARED, sender: SUB2_OWNER }), { conn, bot: sub2, command: "اضافة_قانون", text: "قانون البوت الفرعي الثاني فقط" });

    assert.equal(getGroupRules(GRP_SHARED, mainBot).items[0].text, "قانون البوت الرئيسي فقط");
    assert.equal(getGroupRules(GRP_SHARED, sub1).items[0].text, "قانون البوت الفرعي الأول فقط");
    assert.equal(getGroupRules(GRP_SHARED, sub2).items[0].text, "قانون البوت الفرعي الثاني فقط");

    // مشرفون معتمدون + مجموعات إدارة معزولة لكل بوت فرعي
    await groupRolesHandler(makeMsg({ isAdmin: true, isOwner: true, chat: SUB1_MGT, sender: SUB1_OWNER }), { conn, bot: sub1, command: "اضافة_مجموعة_ادارة", text: "" });
    await groupRolesHandler(makeMsg({ isAdmin: true, isOwner: true, chat: SUB2_MGT, sender: SUB2_OWNER }), { conn, bot: sub2, command: "اضافة_مجموعة_ادارة", text: "" });

    assert.deepEqual(listManagementGroups(sub1).map((e) => e.chatId), [SUB1_MGT]);
    assert.deepEqual(listManagementGroups(sub2).map((e) => e.chatId), [SUB2_MGT]);
    assert.deepEqual(listManagementGroups(mainBot).map((e) => e.chatId), [GRP_MGT_2]);

    await trustedAdminsHandler(makeMsg({ isAdmin: true, isOwner: true, chat: GRP_SHARED, sender: SUB1_OWNER, mentionedJid: [SUB1_ADMIN] }), { conn, bot: sub1, command: "تسجيل_مشرف", args: [] });
    await trustedAdminsHandler(makeMsg({ isAdmin: true, isOwner: true, chat: GRP_SHARED, sender: SUB2_OWNER, mentionedJid: [SUB2_ADMIN] }), { conn, bot: sub2, command: "تسجيل_مشرف", args: [] });

    assert.deepEqual(listTrustedAdmins(GRP_SHARED, sub1).map((a) => a.jid), [SUB1_ADMIN]);
    assert.deepEqual(listTrustedAdmins(GRP_SHARED, sub2).map((a) => a.jid), [SUB2_ADMIN]);
    assert.equal(listTrustedAdmins(GRP_SHARED, mainBot).length, 0);

    // ترقية غير معتمدة في SUB_1 -> ترسل التنبيه فقط لمالك SUB_1 ومجموعة إدارة SUB_1 (لا مالك الرئيسي، لا المطور، لا SUB_2!)
    setFeatureEnabled("admin_guard", true, { chatId: GRP_SHARED, isGroup: true, bot: sub1 });
    conn.sent.length = 0;
    await handleUnauthorizedPromotion({ sock: conn, bot: sub1 }, {
      chat: GRP_SHARED,
      author: SUB1_ADMIN,
      participants: [ADMIN_UNREG],
      subject: "مجموعة الفرعي 1",
    });
    assert.equal(conn.sent.some((s) => s.chat === SUB1_OWNER && /ترقية إشراف غير معتمدة/u.test(s.payload?.text || "")), true, "SUB1 owner must receive alert");
    assert.equal(conn.sent.some((s) => s.chat === SUB1_MGT && /ترقية إشراف غير معتمدة/u.test(s.payload?.text || "")), true, "SUB1 management group must receive alert");
    assert.equal(conn.sent.some((s) => s.chat === OWNER), false, "Main bot owner must NOT receive SUB1 alerts");
    assert.equal(conn.sent.some((s) => s.chat === DEVELOPER.jid), false, "Main developer must NOT receive SUB1 alerts");
    assert.equal(conn.sent.some((s) => s.chat === SUB2_OWNER || s.chat === SUB2_MGT || s.chat === GRP_MGT_2), false, "Other bots/management groups must NOT receive SUB1 alerts");

    // ═══ الجزء الثالث: الحفظ الدائم بعد إعادة تشغيل UltraDB ═══
    global.db.flushSync();
    global.db = new UltraDB(dbPath);
    assert.deepEqual(listManagementGroups(mainBot).map((e) => e.chatId), [GRP_MGT_2]);
    assert.equal(listManagementGroups(mainBot)[0].alerts.antiBot, true);
    assert.equal(listManagementGroups(mainBot)[0].alerts.trustedAdmins, false);
    assert.deepEqual(listManagementGroups(sub1).map((e) => e.chatId), [SUB1_MGT]);
    assert.deepEqual(listManagementGroups(sub2).map((e) => e.chatId), [SUB2_MGT]);
    assert.equal(isFeatureEnabled("antilink", { chatId: GRP_SHARED, isGroup: true, bot: sub1 }), true);
    assert.equal(isFeatureEnabled("antilink", { chatId: GRP_SHARED, isGroup: true, bot: sub2 }), false);
    assert.equal(getGroupRules(GRP_SHARED, sub1).items[0].text, "قانون البوت الفرعي الأول فقط");
    assert.equal(getGroupRules(GRP_SHARED, sub2).items[0].text, "قانون البوت الفرعي الثاني فقط");
    assert.deepEqual(listTrustedAdmins(GRP_SHARED, sub1).map((a) => a.jid), [SUB1_ADMIN]);
    assert.deepEqual(listTrustedAdmins(GRP_SHARED, sub2).map((a) => a.jid), [SUB2_ADMIN]);
  } finally {
    teardownDB(dir);
  }
});

test("19) Famous-Game RPG Gacha & Weapons Overhaul: Featured 50/50 + Guarantee + Hard Pity + 10x Multi-Pull + C1-C6 Constellations + Team Resonance + Artifacts 2pc/4pc + Weapon Banner 75/25 & Epitomized Path + Refinement R1-R5 + Signature Synergy + Reactions & Ultimate Burst", async () => {
  const { dir, dbPath } = setupDB();
  try {
    const conn = makeConn();
    const bot = { config: { owners: [{ jid: OWNER }] } };
    const t0 = Date.now() - 500_000;

    // منح اللاعب مستوى ساموراي Lv.5 ورصيد كوكيز كافٍ لتجربة كل الأنظمة
    global.db.users[MEMBER] = { xp: 1500, level: 5, cookies: 120_000, samurai: { registered: true, wins: 0, losses: 0 } };
    global.db.users[ADMIN_A] = { xp: 1500, level: 5, cookies: 50_000, samurai: { registered: true, wins: 0, losses: 0 } };

    // 1) البنر المميز + Hard Pity (30) + خسارة 50/50 تفعّل الضمان 100% + سجل السحبات + غبار النجوم
    const banner = getCurrentFeaturedBanner(t0);
    assert.ok(banner.featuredChar?.id);
    // ضبط عداد الرحمة على 29 لتفعيل Hard Pity في السحبة 30 مع خسارة 50/50
    await pullCharacter(MEMBER, { tier: "برونزي", now: t0, forceCharId: "yuji" });
    global.db.users[MEMBER].gacha.pityCounter = 29;
    const lost5050 = await pullCharacter(MEMBER, { tier: "مميز", now: t0 + 20_000, force5050Outcome: false });
    assert.equal(lost5050.ok, true);
    assert.equal(lost5050.hitHardPity, true);
    assert.equal(lost5050.bannerResult, "lost_5050_guaranteed_next");
    assert.equal(lost5050.guaranteedFeatured, true);
    assert.equal(lost5050.pityCounter, 0);
    assert.ok(lost5050.totalStarDust > 0);
    assert.ok(getPullHistory(MEMBER, 10).length >= 2);

    // السحبة المضمونة التالية عند Hard Pity -> 100% الشخصية المميزة في البنر!
    global.db.users[MEMBER].gacha.pityCounter = 29;
    const guaranteedWin = await pullCharacter(MEMBER, { tier: "مميز", now: t0 + 40_000 });
    assert.equal(guaranteedWin.ok, true);
    assert.equal(guaranteedWin.bannerResult, "guaranteed_featured");
    assert.equal(guaranteedWin.character.id, banner.featuredChar.id);
    assert.equal(guaranteedWin.guaranteedFeatured, false);

    // 2) السحب العشري (10x Multi-Pull) بخصم 10% + ضمان ملحمي+
    const balBefore10 = global.db.users[MEMBER].cookies;
    const multi = await pullMultiCharacters(MEMBER, { tier: "مميز", now: t0 + 60_000 });
    assert.equal(multi.ok, true);
    assert.equal(multi.pullsCount, 10);
    assert.equal(multi.totalCost, Math.round(3000 * 10 * 0.9)); // 27,000 (خصم 10%)
    assert.ok(multi.results.some((r) => ["ملحمية", "أسطورية", "سرية"].includes(r.stats.rarity)));
    assert.equal(balBefore10 - multi.totalCost + multi.totalRefund, multi.remainingCookies);

    // 3) نظام الأبراج الستة (Constellations C1–C6)
    const g1 = await pullCharacter(MEMBER, { tier: "مميز", now: t0 + 80_000, forceCharId: "gojo" });
    const c0Power = g1.stats.power;
    const g2 = await pullCharacter(MEMBER, { tier: "مميز", now: t0 + 100_000, forceCharId: "gojo" });
    assert.equal(g2.isDuplicate, true);
    assert.equal(g2.stats.awakening, g1.stats.awakening + 1);
    assert.ok(g2.stats.power > c0Power);
    assert.ok(g2.duplicateReward.constellationUnlocked || g2.duplicateReward.maxAwakened);

    const constMsg = makeMsg({ chat: GRP_CHR, sender: MEMBER });
    await gachaHandler(constMsg, { conn, bot, command: "الابراج", text: String(g2.index) });
    assert.match(constMsg.replies.at(-1), /C1 — شرارة اليقظة/u);

    // 4) نظام الفريق القتالي (3 شخصيات) + التناغم العنصري
    const n1 = await pullCharacter(MEMBER, { tier: "مميز", now: t0 + 120_000, forceCharId: "sukuna" });
    const n2 = await pullCharacter(MEMBER, { tier: "مميز", now: t0 + 140_000, forceCharId: "rengoku" });
    const teamRes = setPlayerTeam(MEMBER, [String(g2.index), String(n1.index), String(n2.index)]);
    assert.equal(teamRes.ok, true);
    assert.equal(teamRes.team.members.length, 3);
    // sukuna (نار) + rengoku (نار) -> تناغم النار المزدوج (+15% ATK)!
    assert.equal(teamRes.team.resonance?.key, "نار");
    assert.ok(teamRes.team.supportBonuses.atk > 0);

    const teamView = makeMsg({ chat: GRP_CHR, sender: MEMBER });
    await gachaHandler(teamView, { conn, bot, command: "فريقي", text: "" });
    assert.match(teamView.replies.at(-1), /لهب الشغف/u);

    // 5) نظام الزنزانة والقطع الأثرية (Artifacts 2pc/4pc + تطوير +4 + تفكيك + استبدال غبار النجوم)
    const dng = await exploreArtifactDungeon(MEMBER, { now: t0, forcedRarity: "أسطورية" });
    assert.equal(dng.ok, true);
    assert.ok(dng.dropped.length >= 1);
    const dngCd = await exploreArtifactDungeon(MEMBER, { now: t0 + 5_000 });
    assert.equal(dngCd.ok, false);
    assert.equal(dngCd.cooldown, true);

    // تجهيز 4 قطع من طقم "shogun_flame" لتفعيل مكافأتين (2pc + 4pc)
    global.db.users[MEMBER].gacha.artifacts = [
      { uid: "a1", slot: "crown",  setKey: "shogun_flame", rarity: "أسطورية", level: 0, mainStat: "critRate", subStats: [{ type: "atkPct", value: 0.04 }] },
      { uid: "a2", slot: "armor",  setKey: "shogun_flame", rarity: "أسطورية", level: 0, mainStat: "hpPct",    subStats: [{ type: "defPct", value: 0.05 }] },
      { uid: "a3", slot: "ring",   setKey: "shogun_flame", rarity: "أسطورية", level: 0, mainStat: "atkPct",   subStats: [{ type: "critDmg", value: 0.08 }] },
      { uid: "a4", slot: "amulet", setKey: "shogun_flame", rarity: "أسطورية", level: 0, mainStat: "spd",      subStats: [{ type: "critRate", value: 0.03 }] },
      { uid: "a5", slot: "crown",  setKey: "thunderflash", rarity: "ملحمية",  level: 0, mainStat: "critDmg",  subStats: [{ type: "spd", value: 2 }] },
    ];
    for (const s of ["1", "2", "3", "4"]) assert.equal(equipArtifact(MEMBER, s).ok, true);
    const artSum = getEquippedArtifactsSummary(MEMBER);
    assert.equal(artSum.equippedCount, 4);
    assert.equal(artSum.activeSets.length, 2); // 2pc (+15% ATK) + 4pc (+25% skillDmg)!
    assert.ok(artSum.bonuses.skillDmg >= 0.25);

    // تطوير الأثر حتى +4 يرفع خاصية فرعية
    let upArt = null;
    for (let k = 0; k < 4; k++) upArt = await upgradeArtifact(MEMBER, "1");
    assert.equal(upArt.ok, true);
    assert.equal(upArt.artifact.level, 4);
    assert.ok(upArt.substatUpgraded);

    // منع تفكيك قطعة مجهّزة، والسماح بتفكيك القطعة رقم 5 غير المجهّزة
    assert.equal(salvageArtifact(MEMBER, "1").ok, false);
    const salv = salvageArtifact(MEMBER, "5");
    assert.equal(salv.ok, true);
    assert.ok(salv.essenceGain >= 2 && salv.dustGain > 0);

    // متجر غبار النجوم: استبدال 120 غبار نجوم بصندوق أثر أسطوري 5★
    global.db.users[MEMBER].gacha.starDust = 300;
    const exDust = await exchangeStarDust(MEMBER, "4", { now: t0 + 150_000 });
    assert.equal(exDust.ok, true);
    assert.equal(exDust.remainingDust, 180);

    // 6) بنر سحب الأسلحة (75/25 + المسار المصيري 2/2 Fate Points + الصقل R1→R5 + توافق سلاح التوقيع)
    const wBanner = getCurrentWeaponBanner(t0);
    const pathSet = setEpitomizedPath(MEMBER, "1", t0);
    assert.equal(pathSet.ok, true);
    assert.equal(pathSet.chartedWeapon.id, wBanner.featuredWeapons[0].id);

    // عند بلوغ 2/2 Fate Points وHard Pity -> السلاح المحدد مضمون 100%!
    global.db.users[MEMBER].weaponGacha.fatePoints = 2;
    global.db.users[MEMBER].weaponGacha.pityCounter = 19;
    const wGuaranteed = await pullWeapon(MEMBER, { now: t0 + 160_000 });
    assert.equal(wGuaranteed.ok, true);
    assert.equal(wGuaranteed.pathResult, "epitomized_guaranteed");
    assert.equal(wGuaranteed.weapon.id, wBanner.featuredWeapons[0].id);
    assert.equal(wGuaranteed.fatePoints, 0);

    // سحب نفس السلاح مرة ثانية -> صقل تلقائي R1 → R2!
    const wAutoRef = await pullWeapon(MEMBER, { now: t0 + 180_000, forceWeaponId: "infinity_orb" });
    assert.equal(wAutoRef.ok, true);
    const wAutoRef2 = await pullWeapon(MEMBER, { now: t0 + 200_000, forceWeaponId: "infinity_orb" });
    assert.equal(wAutoRef2.ok, true);
    assert.equal(wAutoRef2.autoRefined, true);
    assert.ok(wAutoRef2.weapon.refinement >= 2);
    assert.ok(wAutoRef2.weapon.refineMult >= 1.25);

    // صقل يدوي لسلاحي متجر متطابقين (R1 + R1 → R2)
    const b1 = await buyWeapon(MEMBER, "2");
    const b2 = await buyWeapon(MEMBER, "2");
    assert.equal(b1.ok && b2.ok, true);
    const manualRef = await refineWeapon(MEMBER, String(b1.slot), String(b2.slot));
    assert.equal(manualRef.ok, true);
    assert.equal(manualRef.weapon.refinement, 2);

    // توافق سلاح التوقيع (غوجو + جوهرة اللانهاية البنفسجية!)
    const inv = getWeaponsInventory(MEMBER);
    const orbSlot = inv.weapons.find((w) => w.id === "infinity_orb");
    assert.ok(orbSlot);
    equipWeapon(MEMBER, String(orbSlot.slot));
    const syn = checkSignatureSynergy(g2.stats, orbSlot);
    assert.equal(syn.matched, true);
    const fighter = buildCombatProfile(MEMBER, "البطل");
    assert.equal(fighter.signatureMatched, true);
    assert.equal(fighter.activeSetsCount, 2);
    assert.match(fighter.resonanceName || "", /لهب الشغف/u);

    // 7) التفاعلات العنصرية والانفجار القاضي (.انفجار / Ultimate Burst) في المبارزات
    assert.equal(resolveElementalReaction("نار", "ماء")?.key, "vaporize");
    assert.equal(resolveElementalReaction("نور", "ظل")?.key, "eclipse");
    assert.equal(resolveElementalReaction("نار", "برق")?.key, "overload");

    const ch = createDuelChallenge({ chatId: GRP_CHR, challengerJid: MEMBER, targetJid: ADMIN_A, now: t0 + 220_000 });
    assert.equal(ch.ok, true);
    const acc = await acceptDuel(ADMIN_A, { now: t0 + 221_000 });
    assert.equal(acc.ok, true);
    // رفض .انفجار قبل 100% طاقة، وقبوله عند 100% طاقة
    const burstEarly = await performDuelAction(MEMBER, "burst", { now: t0 + 222_000 });
    assert.equal(burstEarly.ok, false);
    acc.duel.p1.energy = 100;
    acc.duel.p2.hp = 9999; // كي لا ينتهي فوراً ونفحص تصفير الطاقة
    const burstOk = await performDuelAction(MEMBER, "burst", { now: t0 + 223_000 });
    assert.equal(burstOk.ok, true);
    assert.match(burstOk.summary, /انفجار قاضٍ/u);
    assert.equal(acc.duel.p1.energy, 0);
    clearAllDuels();

    // عرض أوامر الواجهة (.بنر · .الرحمة · .بنر_الاسلحة · .سلاح)
    const mBanner = makeMsg({ chat: GRP_CHR, sender: MEMBER });
    await gachaHandler(mBanner, { conn, bot, command: "بنر", text: "" });
    assert.match(mBanner.replies.at(-1), /البنر المميز الأسبوعي/u);
    const mWpnBanner = makeMsg({ chat: GRP_CHR, sender: MEMBER });
    await duelsHandler(mWpnBanner, { conn, bot, command: "بنر_الاسلحة", text: "" });
    assert.match(mWpnBanner.replies.at(-1), /المسار المصيري/u);

    // 8) الحفظ الدائم في UltraDB بعد إعادة التشغيل
    const dustBeforeReload = getPityStatus(MEMBER).starDust;
    assert.ok(dustBeforeReload > 180, "Weapon 5★ pulls should also award StarDust");
    global.db.flushSync();
    global.db = new UltraDB(dbPath);
    assert.equal(getPlayerTeam(MEMBER).members.length, 3);
    assert.equal(getEquippedArtifactsSummary(MEMBER).activeSets.length, 2);
    assert.equal(getPityStatus(MEMBER).starDust, dustBeforeReload);
    assert.equal(getWeaponBannerStatus(MEMBER, t0).chartedWeapon.id, wBanner.featuredWeapons[0].id);
    assert.ok(getWeaponsInventory(MEMBER).weapons.find((w) => w.id === "infinity_orb")?.refinement >= 2);
  } finally {
    clearAllDuels();
    teardownDB(dir);
  }
});

test("20) Official Musashi Videos Library: all 4 uploaded MP4s discovered in assets/musashi + .فيديوهات_موساشي / .فيديو_موساشي / .انترو playback", async () => {
  const { dir } = setupDB();
  try {
    const videos = getMusashiVideos();
    const names = videos.map((v) => path.basename(v));
    assert.ok(videos.length >= 6, `Expected at least 6 videos, got ${videos.length}`);
    for (const expected of ["musashi_porch.mp4", "musashi_intro.mp4", "musashi_typography.mp4", "musashi_banner.mp4"]) {
      assert.ok(names.includes(expected), `Missing uploaded video: ${expected}`);
    }
    assert.ok(getMusashiVideoByIndex(1));

    const conn = makeConn();
    const bot = { config: { owners: [{ jid: OWNER }] } };

    const listMsg = makeMsg({ chat: GRP_PRI, sender: MEMBER });
    await musashiVideosHandler(listMsg, { conn, bot, command: "فيديوهات_موساشي", text: "" });
    assert.match(listMsg.replies.at(-1), /مكتبة فيديوهات موساشي/u);
    assert.match(listMsg.replies.at(-1), /musashi_intro\.mp4/u);
    assert.match(listMsg.replies.at(-1), /musashi_porch\.mp4/u);

    conn.sent.length = 0;
    await musashiVideosHandler(makeMsg({ chat: GRP_PRI, sender: MEMBER }), { conn, bot, command: "فيديو_موساشي", text: "2" });
    const sentVid = conn.sent.at(-1)?.payload;
    assert.ok(Buffer.isBuffer(sentVid?.video) && sentVid.video.length > 100_000);
    assert.equal(sentVid.mimetype, "video/mp4");
  } finally {
    teardownDB(dir);
  }
});
