/**
 * 🔱 MUSASHI BOT · modules/subs/sub_owner.js
 * أوامر صاحب البوت الفرعي — تُمنح تلقائيًا لمن ينصّب نسخته عبر .تنصيب.
 * كل الأوامر تعمل على نسخة البوت الفرعي فقط وتُحفظ في global.db.subConfigs[رقم_البوت].
 */
import { isInstanceOwner, resolveInstanceOwner } from "../../core/config.js";
import { setFeatureEnabled } from "../../core/features.js";
import { getScopedGroup } from "../../core/botScope.js";
import { IDENTITY } from "../../core/theme.js";
import { creditLine } from "../../core/menuStyle.js";

export const SUB_OWNER_BORDER = "❖━═━━━═╊⊰❄️⊱╉═━━━═━❖";

const SUB_OWNER_COMMANDS = [
  ["خاص", "جعل البوت خاص لصاحب البوت وباستثناء الأصدقاء"],
  ["عام", "جعل البوت متاح للكل إلا المحظورين"],
  ["بلوك", "حظر الشخص من استخدام البوت نهائيًا"],
  ["فك_حظر", "يشيل الحظر عن الرقم"],
  ["اطفاء", "يوقف البوت في الجروب"],
  ["اصحي", "يشغّل البوت تاني في الجروب"],
  ["صديق", "يضيف رقم يقدر يستخدم البوت في أي وضع"],
  ["ازاله_صديق", "يشيل الصديق"],
  ["اصدقاء", "يعرض قائمة الأصدقاء"],
  ["المحظورين", "يعرض قائمة المحظورين"],
  ["منع_خاص", "يقفل الخاص لغير المالك والأصدقاء"],
  ["فك_خاص", "يفتح الخاص تاني"],
  ["تشغيل_ادمن", "يرد البوت على المالك والمشرفين والأصدقاء فقط"],
  ["تعطيل_ادمن", "يلغي وضع الأدمن"],
  ["حالة", "يعرض حالة البوت"],
];

export function buildSubOwnerMenuText() {
  const body = SUB_OWNER_COMMANDS.map(
    ([cmd, desc]) => ` *┇.${cmd}*\n> ${desc}`
  ).join("\n");
  return [
    `*${SUB_OWNER_BORDER}*`,
    "`اوامــر صــاحـب الـبـوت الــفـرعـي`☆",
    "",
    body,
    `*${SUB_OWNER_BORDER}*`,
    `> *${IDENTITY.officialBotName || "MUSASHI BOT"}*`,
    `> *${creditLine()}*`,
  ].join("\n");
}

function phoneOf(jid) {
  return String(jid || "").split("@")[0].split(":")[0].replace(/\D/g, "");
}

function hasSubOwnerAccess(m, { bot, conn }) {
  return Boolean(m?.isOwner || isInstanceOwner(m?.sender, { bot, conn }));
}

async function resolveTarget(m, text) {
  let target = m.mentionedJid?.[0] || m.quoted?.sender;
  if (!target && text?.includes("@")) {
    const digits = String(text).replace(/\D/g, "");
    if (digits.length >= 7) target = `${digits}@s.whatsapp.net`;
  }
  if (!target && !text?.includes("@")) {
    const digits = String(text || "").replace(/\D/g, "");
    if (digits.length >= 7) target = `${digits}@s.whatsapp.net`;
  }
  if (target && typeof m.lid2jid === "function") {
    try { target = await m.lid2jid(target); } catch {}
  }
  return target || null;
}

function getSubCfg(instance) {
  if (!global.db.subConfigs) global.db.subConfigs = {};
  const key = instance.instanceId;
  global.db.subConfigs[key] = global.db.subConfigs[key] || {};
  return global.db.subConfigs[key];
}

function getFriends(instance) {
  const cfg = getSubCfg(instance);
  if (!Array.isArray(cfg.friends)) cfg.friends = [];
  return cfg.friends;
}

const handler = async (m, { conn, bot, args = [], text = "", command }) => {
  const instance = resolveInstanceOwner({ bot, conn });
  if (!hasSubOwnerAccess(m, { bot, conn })) {
    return m.reply("👑 هذا الأمر خاص بصاحب البوت الفرعي فقط.");
  }

  const subCfg = getSubCfg(instance);
  const friends = getFriends(instance);
  const target = await resolveTarget(m, text);

  switch (command) {
    case "خاص":
    case "عام": {
      const mode = command === "خاص" ? "private" : "public";
      if (instance.isSubBot) {
        subCfg.mode = mode;
      } else {
        global.db.ownerOnly = mode === "private";
        global.db.settings ||= {};
        global.db.settings.mode = mode;
      }
      return m.reply(
        mode === "private"
          ? "🔒 *تم تفعيل الوضع الخاص بنجاح*\n> البوت يستجيب لصاحب النسخة والأصدقاء فقط."
          : "🔓 *تم تفعيل الوضع العام بنجاح*\n> يمكن لجميع المستخدمين التفاعل مع البوت ما عدا المحظورين."
      );
    }

    case "المحظورين": {
      const banned = instance.isSubBot
        ? (Array.isArray(subCfg.blockedJids) ? subCfg.blockedJids : []).slice()
        : Object.entries(global.db?.users || {})
            .filter(([, u]) => u?.banned)
            .map(([jid]) => jid);
      if (!banned.length) return m.reply("✅ لا يوجد أي محظور حاليًا.");
      const lines = banned.slice(0, 50).map((jid, i) => `*${i + 1}.* @${phoneOf(jid)}`);
      return m.reply(
        [
          `${SUB_OWNER_BORDER}`,
          `🚫 *قائمة المحظورين (${banned.length})*`,
          `${SUB_OWNER_BORDER}`,
          ...lines,
          banned.length > 50 ? `_…و ${banned.length - 50} آخرين_` : null,
          `${SUB_OWNER_BORDER}`,
          `> *${creditLine()}*`,
        ].filter(Boolean).join("\n")
      );
    }

    case "صديق":
    case "ازاله_صديق": {
      if (!target) {
        return m.reply(`💡 منشن الشخص أو أرسل رقمه.\nمثال: *.${command} @${phoneOf(m.sender)}*`);
      }
      const digits = phoneOf(target);
      const stored = `${digits}@s.whatsapp.net`;
      const exists = friends.some((f) => phoneOf(f) === digits);
      if (command === "صديق") {
        if (exists) return m.reply(`⚠️ @${digits} موجود مسبقًا في قائمة الأصدقاء.`);
        friends.push(stored);
        global.db?.touch?.();
        return m.reply(`🤝 تمت إضافة @${digits} إلى قائمة الأصدقاء — يستطيع استخدام البوت في أي وضع.`);
      }
      if (!exists) return m.reply(`❌ @${digits} ليس في قائمة الأصدقاء.`);
      global.db.subConfigs[instance.instanceId].friends = friends.filter((f) => phoneOf(f) !== digits);
      global.db?.touch?.();
      return m.reply(`🗑️ تمت إزالة @${digits} من قائمة الأصدقاء.`);
    }

    case "اصدقاء": {
      if (!friends.length) return m.reply("🤝 قائمة الأصدقاء فارغة. أضف صديقًا بأمر *.صديق @شخص*");
      const lines = friends.slice(0, 50).map((f, i) => `*${i + 1}.* @${phoneOf(f)}`);
      return m.reply(
        [
          `${SUB_OWNER_BORDER}`,
          `🤝 *قائمة الأصدقاء (${friends.length})*`,
          `${SUB_OWNER_BORDER}`,
          ...lines,
          `${SUB_OWNER_BORDER}`,
          `> *${creditLine()}*`,
        ].join("\n")
      );
    }

    case "اطفاء":
    case "اصحي": {
      if (!m.isGroup) return m.reply("👥 هذا الأمر يعمل داخل المجموعات فقط.");
      const group = getScopedGroup(m.chat, bot, { create: true }) || {};
      group.subBotOff = command === "اطفاء";
      global.db?.touch?.();
      return m.reply(
        command === "اطفاء"
          ? "😴 *تم إيقاف البوت في هذه المجموعة*\n> لإعادة تشغيله أرسل *.اصحي*"
          : "⚡ *تم تشغيل البوت من جديد في هذه المجموعة*"
      );
    }

    case "منع_خاص":
    case "فك_خاص": {
      if (!instance.isSubBot) return m.reply("🎪 هذا الأمر مخصص للبوتات الفرعية فقط.");
      subCfg.blockPrivate = command === "منع_خاص";
      global.db?.touch?.();
      return m.reply(
        command === "منع_خاص"
          ? "🔒 *تم قفل الخاص*\n> البوت لن يرد في الخاص إلا لصاحب النسخة والأصدقاء."
          : "🔓 *تم فتح الخاص من جديد للجميع*"
      );
    }

    case "تشغيل_ادمن":
    case "تعطيل_ادمن": {
      if (!m.isGroup) return m.reply("👥 هذا الأمر يعمل داخل المجموعات فقط.");
      const enable = command === "تشغيل_ادمن";
      setFeatureEnabled("admin_only", enable, { chatId: m.chat, isGroup: true, bot });
      return m.reply(
        enable
          ? "🛡️ *تم تفعيل وضع الأدمن*\n> البوت يرد على صاحب النسخة والمشرفين والأصدقاء فقط."
          : "✅ *تم إلغاء وضع الأدمن*\n> البوت يرد على الجميع من جديد."
      );
    }

    default:
      return m.reply("❓ أمر غير معروف.");
  }
};

handler.command = [
  "خاص",
  "عام",
  "اطفاء",
  "اصحي",
  "صديق",
  "ازاله_صديق",
  "اصدقاء",
  "المحظورين",
  "منع_خاص",
  "فك_خاص",
  "تشغيل_ادمن",
  "تعطيل_ادمن",
];
handler.usage = SUB_OWNER_COMMANDS.filter(([cmd]) => !["حالة", "بلوك", "فك_حظر"].includes(cmd)).map(([cmd]) => cmd);
handler.category = "sub";
handler.desc = "أوامر صاحب البوت الفرعي: الوضع، الحظر، الأصدقاء، إيقاف التشغيل، ووضع الأدمن";

export default handler;
