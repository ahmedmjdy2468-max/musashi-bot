/**
 * 🎁 MUSASHI BOT · modules/owner/gift_codes.js
 * أوامر المطور لنظام أكواد الجوائز (RPG Overhaul — إضافي بالكامل):
 *   .هدية <نوع:قيمة> [استخدامات:N]         → كود جائزة عام سريع
 *   .انشاء_كود <الكود> <جائزة>+ [خيارات]   → إنشاء كود كامل
 *   .الغاء_كود <الكود>                      → إلغاء كود
 *   .اكواد_الجوائز                          → قائمة الأكواد
 *   .سجل_الجوائز <الكود>                    → سجل الاستبدالات
 *   .توزيع_شخصية <id|ندرة:X>                → منح مباشر (رد على رسالة/منشن)
 *   .توزيع_سلاح <id>                        → منح مباشر
 *   .توزيع_اموال <مبلغ> [الكل]              → منح مباشر (أو للمجموعة كلها)
 *   .مطورين_اضافة / .مطورين_حذف / .المطورين → إدارة قائمة المطورين (المالك فقط)
 * الصلاحيات من جهة الخادم فقط: isGameDeveloper (مالك أساسي OR قائمة db.developers).
 */

import { MENU_BORDER, creditLine } from "../../core/menuStyle.js";
import { isGameDeveloper, getDevelopersList, addDeveloper, removeDeveloper } from "../../core/devauthority.js";
import { isDevOwnerJid } from "../../core/devpanel.js";
import {
  createGiftCode,
  cancelGiftCode,
  listGiftCodes,
  getGiftCode,
  getGiftCodeRedemptions,
  generateGiftCodeString,
  describeReward,
} from "../../core/giftCodes.js";
import { redeemGiftCode } from "../../core/giftCodes.js";
import { earnCookies } from "../../core/economy.js";
import { withLock } from "../../core/locks.js";
import { pullCharacter, CHARACTER_POOL } from "../../core/gacha.js";
import { pullWeapon } from "../../core/duels.js";

const HOUR_MS = 3_600_000;

/** تحليل مواصفة الجائزة: "شخصية:gojo" · "ندرة:أسطورية" · "سلاح:enma_katana" · "اموال:5000" · "تذاكر:10" · "غبار:100" · "مواد:5,3,1" */
function parseRewardSpec(spec) {
  const raw = String(spec || "").trim();
  if (!raw) return null;
  const [key, ...rest] = raw.split(":");
  const val = rest.join(":").trim();
  const k = key.trim();
  switch (k) {
    case "شخصية":
    case "شخصيه":
      if (!val) return null;
      if (CHARACTER_POOL.some((c) => c.id === val)) return { kind: "character", characterId: val };
      return null;
    case "ندرة":
      if (!val) return null;
      return { kind: "character", rarity: val, count: 1 };
    case "سلاح":
      if (!val) return null;
      return { kind: "weapon", weaponId: val };
    case "اسلحه_ندرة":
    case "أسلحة_ندرة":
      if (!val) return null;
      return { kind: "weapon", rarity: val };
    case "اموال":
    case "أموال":
    case "كوكيز": {
      const amount = Math.floor(Number(val) || 0);
      return amount > 0 ? { kind: "cookies", amount } : null;
    }
    case "تذاكر": {
      const amount = Math.floor(Number(val) || 0);
      return amount > 0 ? { kind: "tickets", amount } : null;
    }
    case "غبار": {
      const amount = Math.floor(Number(val) || 0);
      return amount > 0 ? { kind: "stardust", amount } : null;
    }
    case "مواد": {
      const [essence, spiritStone, dragonCore] = val.split(",").map((v) => Math.floor(Number(v.trim()) || 0));
      return essence || spiritStone || dragonCore ? { kind: "materials", essence, spiritStone, dragonCore } : null;
    }
    default:
      return null;
  }
}

/** تحليل جوائز متعددة: "اموال:5000 + تذاكر:5" */
function parseRewardChain(text) {
  const specs = String(text || "").split("+").map((s) => s.trim()).filter(Boolean);
  const rewards = [];
  for (const s of specs) {
    const r = parseRewardSpec(s);
    if (!r) return { error: `❌ مواصفة جائزة غير مفهومة: *${s}*` };
    rewards.push(r);
  }
  if (!rewards.length) return { error: "❌ حدد الجائزة. أمثلة:\n• *شخصية:gojo*\n• *ندرة:أسطورية*\n• *سلاح:enma_katana*\n• *اموال:5000*\n• *تذاكر:10*\n• *مواد:5,3,1*\n• مجموعة: *اموال:2000 + تذاكر:5*" };
  return { reward: rewards.length === 1 ? rewards[0] : { kind: "bundle", bundle: rewards } };
}

function resolveTargetJid(m) {
  return m.mentionedJid?.[0] || m.quoted?.sender || null;
}

function devGate(m) {
  if (!isGameDeveloper(m.sender)) {
    return "🔒 هذا الأمر لمطوّري البوت فقط (التحقق من جهة الخادم).";
  }
  return null;
}

const handler = async (m, { conn, text = "", command }) => {
  const gate = devGate(m);
  if (gate) return m.reply(gate);

  const args = String(text || "").trim();
  const parts = args.split(/\s+/).filter(Boolean);
  const cmd = String(command || "").trim();

  /* ─── .هدية — كود جائزة عام سريع ─── */
  if (cmd === "هدية") {
    const parsed = parseRewardChain(args.replace(/استخدامات:\d+/gi, "").trim());
    if (parsed.error) return m.reply(parsed.error);
    const usesMatch = args.match(/استخدامات:(\d+)/i);
    const code = generateGiftCodeString();
    const res = await createGiftCode({
      code,
      reward: parsed.reward,
      maxUses: usesMatch ? Math.max(1, Number(usesMatch[1])) : 1,
      all: true,
      createdBy: m.sender,
    });
    if (!res.ok) return m.reply(res.error);
    return m.reply(
      [
        MENU_BORDER,
        "┃🎁 〘 كود هدية جاهز 〙",
        MENU_BORDER,
        `> 🎫 الكود: *${code}*`,
        `> 🎁 الجائزة: ${res.info.rewardDesc}`,
        `> 📊 الاستخدامات: ${res.info.maxUses} · النطاق: عام`,
        "> انشر الكود في المجموعات ليستخدمه اللاعبون عبر:",
        "> *.استخدام_كود " + code + "*",
        MENU_BORDER,
        `> *${creditLine()}*`,
      ].join("\n")
    );
  }

  /* ─── .انشاء_كود <الكود> <جائزة>+ [استخدامات:N] [مستوى:N] [لمدة:Nس] [خاص|مجموعة] ─── */
  if (cmd === "انشاء_كود" || cmd === "إنشاء_كود") {
    if (!parts.length) {
      return m.reply(
        [
          MENU_BORDER,
          "┃🛠️ 〘 إنشاء كود جوائز 〙",
          MENU_BORDER,
          "> *.انشاء_كود <الكود> <جائزة>+ [خيارات]*",
          "> الجوائز: *شخصية:<معرّف>* · *ندرة:<ندرة>* · *سلاح:<معرّف>* · *اموال:<مبلغ>* · *تذاكر:<عدد>* · *غبار:<عدد>* · *مواد:<جوهر,حجر,نواة>*",
          "> اجمع جوائز بعلامة *+*",
          "> الخيارات: *استخدامات:N* · *مستوى:N* · *لمدة:Nس* (ساعات) · *خاص* (رد على رسالة المستخدم) · *مجموعة* (هذه المجموعة فقط)",
          "> مثال: *.انشاء_كود MUSASHI-GIFT-2026 شخصية:gojo + اموال:5000 استخدامات:100 مستوى:5 لمدة:48س*",
          MENU_BORDER,
          `> *${creditLine()}*`,
        ].join("\n")
      );
    }
    const code = parts[0];
    const durMatch = args.match(/لمدة:(\d+)\s*س/);
    const usesMatch = args.match(/استخدامات:(\d+)/i);
    const lvlMatch = args.match(/مستوى:(\d+)/);
    const isPrivate = /(^|\s)خاص(\s|$)/.test(args);
    const isChatScoped = /(^|\s)مجموعة(\s|$)/.test(args);
    // نص الجوائز: بعد الكود، مع إزالة الخيارات
    let rewardText = parts.slice(1).join(" ")
      .replace(/استخدامات:\d+/gi, "")
      .replace(/مستوى:\d+/g, "")
      .replace(/لمدة:\d+\s*س/g, "")
      .replace(/(^|\s)خاص(\s|$)/g, " ")
      .replace(/(^|\s)مجموعة(\s|$)/g, " ")
      .trim();
    const parsed = parseRewardChain(rewardText);
    if (parsed.error) return m.reply(parsed.error);
    const res = await createGiftCode({
      code,
      reward: parsed.reward,
      maxUses: usesMatch ? Number(usesMatch[1]) : 1,
      minLevel: lvlMatch ? Number(lvlMatch[1]) : 0,
      endsAt: durMatch ? Date.now() + Number(durMatch[1]) * HOUR_MS : 0,
      singleUser: isPrivate ? resolveTargetJid(m) : null,
      chatScope: isChatScoped ? m.chat : null,
      createdBy: m.sender,
    });
    if (!res.ok && /مخصص لمستخدم آخر|singleUser/i.test(res.error || "") === false && isPrivate && !resolveTargetJid(m)) {
      return m.reply("❌ خيار *خاص* يتطلب الرد على رسالة المستخدم المستهدف أو منشنه.");
    }
    if (!res.ok) return m.reply(res.error);
    return m.reply(
      [
        MENU_BORDER,
        "┃✅ 〘 تم إنشاء الكود 〙",
        MENU_BORDER,
        `> 🎫 الكود: *${res.code}*`,
        `> 🎁 الجائزة: ${res.info.rewardDesc}`,
        `> 📊 الاستخدامات: ${res.info.maxUses}${res.info.minLevel ? ` · المستوى الأدنى: ${res.info.minLevel}` : ""}${res.info.endsAt ? ` · ينتهي بعد ${Math.round((res.info.endsAt - Date.now()) / HOUR_MS)} ساعة` : ""}`,
        `> 🎯 النطاق: ${res.info.singleUser ? "مستخدم واحد" : res.info.chatScope ? "مجموعة محددة" : "عام"}`,
        "> للاستبدال: *.استخدام_كود " + res.code + "*",
        MENU_BORDER,
        `> *${creditLine()}*`,
      ].join("\n")
    );
  }

  /* ─── .الغاء_كود <الكود> ─── */
  if (cmd === "الغاء_كود" || cmd === "إلغاء_كود") {
    if (!parts[0]) return m.reply("اكتب الكود: *.الغاء_كود MUSASHI-GIFT-2026*");
    const res = await cancelGiftCode(parts[0], m.sender);
    if (!res.ok) return m.reply(res.error);
    return m.reply(`⛔ تم إلغاء الكود *${res.code}* (استُخدم ${res.uses}/${res.maxUses} مرة).`);
  }

  /* ─── .اكواد_الجوائز ─── */
  if (cmd === "اكواد_الجوائز" || cmd === "أكواد_الجوائز") {
    const list = listGiftCodes({ includeCancelled: true, limit: 15 });
    if (!list.length) return m.reply("📭 لا توجد أكواد جوائز بعد. أنشئ واحداً عبر *.انشاء_كود*.");
    const lines = list.map((c) =>
      `> ${c.cancelled ? "⛔" : "🎫"} *${c.code}*\n>    ${c.rewardDesc}\n>    ${c.used}/${c.maxUses} · ${c.scope}${c.minLevel ? ` · Lv.${c.minLevel}+` : ""}`
    );
    return m.reply([MENU_BORDER, "┃🎁19 〘 أكواد الجوائز 〙", MENU_BORDER, ...lines, MENU_BORDER, `> *${creditLine()}*`].join("\n"));
  }

  /* ─── .سجل_الجوائز <الكود> ─── */
  if (cmd === "سجل_الجوائز") {
    if (!parts[0]) return m.reply("اكتب الكود: *.سجل_الجوائز MUSASHI-GIFT-2026*");
    const info = getGiftCode(parts[0]);
    if (!info) return m.reply(`❌ لا يوجد كود باسم *${parts[0]}*.`);
    const log = getGiftCodeRedemptions(parts[0], 10);
    const lines = log.length
      ? log.map((u, i) => `> ${i + 1}. @${u.jid.split("@")[0]} — ${u.summary} (${new Date(u.at).toLocaleString("ar")})`)
      : ["> 📭 لم يُستبدل بعد"];
    return m.reply(
      [MENU_BORDER, `┃📜 〘 سجل ${info.code} 〙`, MENU_BORDER, `> 🎁 ${info.rewardDesc}`, `> 📊 ${info.usedBy.length}/${info.maxUses}${info.cancelled ? " · ⛔ ملغى" : ""}`, "", ...lines, MENU_BORDER, `> *${creditLine()}*`].join("\n"),
      { mentions: log.map((u) => u.jid) }
    );
  }

  /* ─── .توزيع_شخصية <id|ندرة:X> ─── */
  if (cmd === "توزيع_شخصية") {
    const target = resolveTargetJid(m);
    if (!target) return m.reply("رد على رسالة المستخدم أو منشنه ثم اكتب: *.توزيع_شخصية <معرّف|ندرة:X>*");
    const spec = parseRewardSpec(parts[0] || "");
    if (!spec || (spec.kind !== "character")) {
      return m.reply("❌ حدد الشخصية: *شخصية:<معرّف>* (مثال: شخصية:gojo) أو *ندرة:<ندرة>* (مثال: ندرة:أسطورية)");
    }
    const item = spec.characterId ? spec : { ...spec, characterId: null };
    const res = await withLock(`giftcode:dist:${target}`, async () => {
      // إعادة استخدام محرك الجوائز عبر كود داخلي مؤقت
      const code = `DIST-${Date.now().toString(36).toUpperCase()}`;
      const created = await createGiftCode({ code, reward: spec, maxUses: 1, singleUser: target, createdBy: m.sender });
      if (!created.ok) return created;
      const redeemed = await redeemGiftCode(target, code);
      await cancelGiftCode(code, m.sender);
      return redeemed;
    });
    if (res.locked) return m.reply("⏳ جاري تنفيذ عملية توزيع أخرى، انتظر لحظة.");
    if (!res.ok) return m.reply(res.error || "تعذّر التوزيع.");
    return m.reply(`✅ تم توزيع الجائزة على @${target.split("@")[0]}:\n🎁 ${res.rewardDesc}\n${res.summary || ""}`, { mentions: [target] });
  }

  /* ─── .توزيع_سلاح <id> ─── */
  if (cmd === "توزيع_سلاح") {
    const target = resolveTargetJid(m);
    if (!target) return m.reply("رد على رسالة المستخدم أو منشنه ثم اكتب: *.توزيع_سلاح <معرّف السلاح>*");
    const spec = parseRewardSpec(parts[0] || "");
    if (!spec || spec.kind !== "weapon") {
      return m.reply("❌ حدد السلاح: *سلاح:<معرّف>* (مثال: سلاح:enma_katana)");
    }
    const res = await withLock(`giftcode:dist:${target}`, async () => {
      const code = `DIST-${Date.now().toString(36).toUpperCase()}`;
      const created = await createGiftCode({ code, reward: spec, maxUses: 1, singleUser: target, createdBy: m.sender });
      if (!created.ok) return created;
      const redeemed = await redeemGiftCode(target, code);
      await cancelGiftCode(code, m.sender);
      return redeemed;
    });
    if (res.locked) return m.reply("⏳ جاري تنفيذ عملية توزيع أخرى، انتظر لحظة.");
    if (!res.ok) return m.reply(res.error || "تعذّر التوزيع.");
    return m.reply(`✅ تم توزيع الجائزة على @${target.split("@")[0]}:\n🎁 ${res.rewardDesc}\n${res.summary || ""}`, { mentions: [target] });
  }

  /* ─── .توزيع_اموال <مبلغ> [الكل] ─── */
  if (cmd === "توزيع_اموال" || cmd === "توزيع_أموال") {
    const amount = Math.floor(Number(parts[0]) || 0);
    if (amount <= 0 || amount > 1_000_000) return m.reply("❌ حدد مبلغاً صحيحاً (1 - 1,000,000): *.توزيع_اموال 5000*");
    const toAll = /(^|\s)الكل(\s|$)/.test(args);
    if (toAll) {
      const chatJid = m.chat;
      if (!String(chatJid).endsWith("@g.us")) return m.reply("❌ خيار *الكل* يعمل داخل المجموعات فقط.");
      const groupMeta = conn?.groupMetadata ? await conn.groupMetadata(chatJid).catch(() => null) : null;
      const participants = groupMeta?.participants?.map((p) => p.id || p.jid).filter(Boolean) || [];
      if (!participants.length) return m.reply("❌ تعذّر جلب أعضاء المجموعة.");
      const results = await withLock(`giftcode:dist:all:${chatJid}`, async () => {
        const out = [];
        for (const jid of participants) {
          out.push({ jid, ...(await earnCookies(jid, amount, { type: "dev_distribute", note: `توزيع مطور في ${chatJid}` })) });
        }
        return out;
      });
      if (results.locked) return m.reply("⏳ جاري تنفيذ عملية توزيع أخرى، انتظر لحظة.");
      const okCount = results.filter((r) => r.ok).length;
      return m.reply(`✅ تم توزيع *${amount}* كوكيز على *${okCount}* عضو في المجموعة. 🍪`);
    }
    const target = resolveTargetJid(m);
    if (!target) return m.reply("رد على رسالة المستخدم أو منشنه (أو اكتب *الكل* لتوزيع المجموعة): *.توزيع_اموال <مبلغ>*");
    const res = await withLock(`giftcode:dist:${target}`, async () =>
      earnCookies(target, amount, { type: "dev_distribute", note: "منح مباشر من المطور" })
    );
    if (res.locked) return m.reply("⏳ جاري تنفيذ عملية توزيع أخرى، انتظر لحظة.");
    if (!res.ok) return m.reply(res.error || "تعذّر التوزيع.");
    return m.reply(`✅ تم إرسال *${amount}* كوكيز إلى @${target.split("@")[0]} 🍪`, { mentions: [target] });
  }

  /* ─── إدارة قائمة المطورين (المالك الأساسي فقط) ─── */
  if (cmd === "المطورين") {
    const list = getDevelopersList();
    return m.reply(
      [
        MENU_BORDER,
        "┃🛡️ 〘 مطورو اللعبة 〙",
        MENU_BORDER,
        list.length ? list.map((j, i) => `> ${i + 1}. @${j.split("@")[0]}`).join("\n") : "> 📭 لا يوجد مطورون مضافون (المالك الأساسي مصرّح دائماً)",
        MENU_BORDER,
        `> *${creditLine()}*`,
      ].join("\n"),
      { mentions: list }
    );
  }
  if (cmd === "مطورين_اضافة" || cmd === "مطورين_إضافة") {
    if (!isGameDeveloper(m.sender)) return m.reply("🔒 للمالك فقط.");
    if (!isDevOwnerOnly(m)) return m.reply("🔒 إدارة قائمة المطورين للمالك الأساسي فقط.");
    const target = resolveTargetJid(m);
    if (!target) return m.reply("رد على رسالة المستخدم أو منشنه: *.مطورين_اضافة*");
    const res = addDeveloper(target);
    if (!res.ok) return m.reply(res.error);
    return m.reply(`✅ تمت إضافة @${target.split("@")[0]} إلى مطوري اللعبة.`, { mentions: [target] });
  }
  if (cmd === "مطورين_حذف") {
    if (!isDevOwnerOnly(m)) return m.reply("🔒 إدارة قائمة المطورين للمالك الأساسي فقط.");
    const target = resolveTargetJid(m);
    if (!target) return m.reply("رد على رسالة المستخدم أو منشنه: *.مطورين_حذف*");
    const res = removeDeveloper(target);
    if (!res.ok) return m.reply(res.error);
    return m.reply(`✅ تمت إزالة @${target.split("@")[0]} من مطوري اللعبة.`, { mentions: [target] });
  }

  return m.reply("❓ أمر غير معروف في لوحة الجوائز. اكتب *.انشاء_كود* بدون خيارات لعرض الدليل.");
};

function isDevOwnerOnly(m) {
  // المالك الأساسي فقط (isGameDeveloper يشمل المطورين المضافين — هنا نريد المالك وحده)
  return isDevOwnerJid(m.sender);
}

handler.command = [
  "هدية",
  "انشاء_كود",
  "إنشاء_كود",
  "الغاء_كود",
  "إلغاء_كود",
  "اكواد_الجوائز",
  "أكواد_الجوائز",
  "سجل_الجوائز",
  "توزيع_شخصية",
  "توزيع_سلاح",
  "توزيع_اموال",
  "توزيع_أموال",
  "المطورين",
  "مطورين_اضافة",
  "مطورين_إضافة",
  "مطورين_حذف",
];
handler.usage = [".هدية <جائزة>", ".انشاء_كود <الكود> <جائزة>+ [خيارات]", ".الغاء_كود <الكود>", ".اكواد_الجوائز", ".سجل_الجوائز <الكود>", ".توزيع_شخصية <id|ندرة:X>", ".توزيع_سلاح <id>", ".توزيع_اموال <مبلغ> [الكل]", ".المطورين"];
handler.category = "owner";
handler.owner = true;
handler.register = true;
handler.desc = "لوحة مطوري الجوائز: إنشاء وإلغاء أكواد الجوائز، سجل الاستبدال، توزيع شخصيات وأسلحة وأموال مباشرة، وإدارة قائمة المطورين — بصلاحيات من جهة الخادم.";
export default handler;
