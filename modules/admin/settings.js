/**
 * 🔱 MUSASHI BOT · modules/admin/settings.js
 * لوحة التحكم المنظمة بـ 14 قسماً + محرك التفعيل والإيقاف الموحّد لجميع ميزات المجموعة والبوت.
 * - يدعم الأوامر الرسمية: .تفعيل <الميزة> · .إيقاف <الميزة> · .تحكم · .تحكم قسم <رقم>
 * - يدعم جميع الأسماء البديلة والقديمة (.تشغيل ... · .تعطيل ... · .تفعيل_الاستقبال · .تشغيل_الاستقبال · .ايقاف_الاستقبال ...)
 * - يدعم الرد برقم الميزة مباشرة على رسالة لوحة التحكم لتبديل حالتها فوراً مع الحفظ في UltraDB.
 */
import { isInstanceOwner, isDeveloper } from "../../core/config.js";
import { getScopedGroup, isUnscopedSubBot, resolveBotScope } from "../../core/botScope.js";
import {
  CONTROL_SECTIONS,
  FEATURE_REGISTRY,
  getFeatureMeta,
  isFeatureEnabled,
  parseFeatureToggleIntent,
  resolveFeature,
  setFeatureEnabled,
} from "../../core/features.js";
import { normalizeArabic, normalizeCommandKey } from "../../core/normalizeArabic.js";
import { IDENTITY, getThemeImage, createAdReplyContext } from "../../core/theme.js";
import { listTrustedAdmins } from "../../core/trustedAdmins.js";
import { getGroupRole, GROUP_ROLES } from "../../core/groupRoles.js";

const PAGE_SIZE = 8;
const NUMERALS = new Map([..."٠١٢٣٤٥٦٧٨٩۰۱۲۳۴۵۶۷۸۹"].map((digit, i) => [digit, String(i % 10)]));
const DISABLE_VERBS = new Set(["تعطيل", "ايقاف", "ايقاف_ميزه", "تعطيل_ميزه"].map(normalizeCommandKey));
const MENU_TTL_MS = 30 * 60 * 1000;

function arabicInteger(value) {
  const ascii = String(value || "").replace(/[٠-٩۰-۹]/g, (digit) => NUMERALS.get(digit) || digit).trim();
  return /^\d+$/.test(ascii) ? Number(ascii) : NaN;
}

function isOwner(m, ctx) {
  if (resolveBotScope(ctx?.bot).isSubBot) {
    return Boolean(m?.isOwner || isInstanceOwner(m?.sender, { bot: ctx?.bot, conn: ctx?.conn }));
  }
  return Boolean(m?.isOwner || isInstanceOwner(m?.sender, { bot: ctx?.bot, conn: ctx?.conn }) || isDeveloper(m?.sender));
}

function canManage(feature, m, owner) {
  if (feature.scope === "global") return owner;
  return Boolean(m?.isGroup && (m?.isAdmin || owner));
}

function featureList(m, owner) {
  return FEATURE_REGISTRY.filter((feature) => feature.scope === "group" || owner);
}

function accessReason(feature, m, owner) {
  if (feature.scope === "global") return "يستطيع مالك البوت فقط تغييرها";
  if (!m?.isGroup) return "تُدار من داخل المجموعة";
  return owner ? "متاحة لمالك البوت" : "تحتاج إلى صلاحية مشرف المجموعة";
}

function buildSectionBlock(section, items, m, owner, indexMap, bot = null) {
  const lines = [`*${section.id}. ${section.icon} ${section.title}*`];
  items.forEach((feature, localIdx) => {
    const num = indexMap.get(feature.key);
    const enabled = isFeatureEnabled(feature.key, { chatId: m?.chat, isGroup: Boolean(m?.isGroup), bot });
    const statusText = enabled ? "🟢 مفعّلة" : "🔴 متوقفة";
    const lockNote = canManage(feature, m, owner) ? "" : " 🔒";
    if (section.key === "protection" && localIdx < 5) {
      lines.push(`   ${localIdx + 1}. ${enabled ? "🟢" : "🔴"} *${feature.label}* (${statusText}) [رقم ${num}]${lockNote}`);
    } else {
      lines.push(`   ${num}. ${enabled ? "🟢" : "🔴"} *${feature.label}* (${statusText})${lockNote}`);
    }
    lines.push(`      ↳ ${feature.description}`);
  });
  if (section.key === "protection" && m?.isGroup) {
    lines.push(`      🤖 أوامر مضاد البوتات: *.تفعيل مضاد البوتات* · *.إيقاف مضاد البوتات* · *.حالة مضاد البوتات*`);
  }
  if (section.key === "trusted_adm" && m?.isGroup) {
    const count = listTrustedAdmins(m.chat, bot).length;
    lines.push(`      👥 المشرفون المعتمدون المسجلون: *${count}* · *.تسجيل مشرف* · *.قائمة المشرفين*`);
  }
  if (section.key === "analytics" && m?.isGroup) {
    lines.push(`      📜 استعراض سريع: *.احصائيات* · *.سجل_الحماية*`);
  }
  return lines.join("\n");
}

function buildList(m, bot, features, owner, sectionFilter = null) {
  const indexMap = new Map(features.map((f, idx) => [f.key, idx + 1]));
  const roleKey = m?.isGroup ? getGroupRole(m.chat, bot) : null;
  const roleLabel = roleKey && GROUP_ROLES[roleKey] ? `${GROUP_ROLES[roleKey].icon} ${GROUP_ROLES[roleKey].name}` : "مجموعة عامة مستقلة";

  const sectionsToRender = sectionFilter
    ? CONTROL_SECTIONS.filter((s) => s.id === sectionFilter)
    : CONTROL_SECTIONS;

  const headerTitle = sectionFilter && sectionsToRender[0]
    ? `لوحة التحكم · القسم ${sectionsToRender[0].id}: ${sectionsToRender[0].title}`
    : `${IDENTITY.botName} · لوحة التحكم`;

  const lines = [
    `╭─━─┈─┈─⟞ 🔱 ${headerTitle} ⟝─┈─┈─━─╮`,
    `┃ ${m?.isGroup ? `📍 إعدادات هذه المجموعة (${roleLabel})` : "📋 وضع القراءة — إدارة الميزات من داخل المجموعة"}`,
    `╰─━─┈─┈─⟞ 🟣 ⟝─┈─┈─━─╯`,
    ``,
  ];

  for (const section of sectionsToRender) {
    const items = features.filter((f) => f.sectionId === section.id);
    if (!items.length) continue;
    lines.push(buildSectionBlock(section, items, m, owner, indexMap, bot));
    lines.push("");
  }

  lines.push(
    `╭─━─┈─┈─⟞ ⚙️ أوامر التحكم السريع ⟝─┈─┈─━─╮`,
    `┃ • تشغيل ميزة: *.تفعيل <الاسم أو الرقم>*`,
    `┃ • إيقاف ميزة: *.إيقاف <الاسم أو الرقم>* أو *.تعطيل <الاسم>*`,
    `┃ • عرض قسم محدد: *.تحكم قسم <1-${CONTROL_SECTIONS.length}>*`,
    `┃ • تبديل فوري: ردّ برقم الميزة على هذه الرسالة`,
    `┃ • الكل: *.تفعيل الكل* أو *.إيقاف الكل*`,
    `╰─━─┈─┈─⟞ ⚔️ ⟝─┈─┈─━─╯`,
    `> *${IDENTITY.signature}*`
  );
  return lines.join("\n");
}

function pickerButtons(m, features, page, bot = null) {
  const pages = Math.max(1, Math.ceil(features.length / PAGE_SIZE));
  const current = Math.min(Math.max(1, page), pages);
  const visible = features.slice((current - 1) * PAGE_SIZE, current * PAGE_SIZE);
  const rows = visible.map((feature) => {
    const enabled = isFeatureEnabled(feature.key, { chatId: m.chat, isGroup: Boolean(m.isGroup), bot });
    return {
      title: `${enabled ? "🟢" : "🔴"} ${feature.label}`.slice(0, 24),
      description: `${enabled ? "مفعّلة — اضغط للإيقاف" : "متوقفة — اضغط للتشغيل"}`.slice(0, 72),
      id: `${enabled ? ".إيقاف" : ".تفعيل"} ${feature.label}`,
    };
  });
  const buttons = [{
    name: "single_select",
    params: { title: `⚙️ التحكم ${current}/${pages}`, sections: [{ title: "اختر ميزة لتبديل حالتها", rows }] },
  }];
  if (current < pages) buttons.push({ name: "quick_reply", params: { display_text: "التالي ➡️", id: `.تحكم صفحة ${current + 1}` } });
  if (current > 1) buttons.push({ name: "quick_reply", params: { display_text: "⬅️ السابق", id: `.تحكم صفحة ${current - 1}` } });
  return buttons;
}

function rememberFeatureMenu(sent, m, features) {
  global.menus ||= {};
  const id = sent?.key?.id || `features-${Date.now()}-${String(m?.sender || "").slice(-8)}`;
  global.menus[id] = {
    kind: "features",
    featureKeys: features.map((feature) => feature.key),
    chatId: m?.chat,
    sender: m?.sender,
    time: Date.now(),
    command: "تفعيل",
  };
  // تنظيف القوائم المنتهية لحماية الذاكرة
  const now = Date.now();
  for (const [k, v] of Object.entries(global.menus)) {
    if (v?.time && now - v.time > MENU_TTL_MS) delete global.menus[k];
  }
}

async function showFeatureList(m, ctx, features, owner, page = 1, sectionFilter = null) {
  const { conn, bot } = ctx;
  const caption = buildList(m, bot, features, owner, sectionFilter);
  const img = getThemeImage(bot);
  let sent = null;
  let usedButtons = false;

  // في حالة عرض قسم واحد أو نص متوسط يمكن إرفاق الأزرار؛ وإلا نرسل النص النظيف المضمون (✓✓)
  if (caption.length <= 2400 && typeof conn?.sendButtonNormal === "function") {
    try {
      sent = await conn.sendButtonNormal(m.chat, {
        media: { url: img },
        mediaType: "image",
        caption,
        buttons: pickerButtons(m, features, page, bot),
        mentions: [m?.sender].filter(Boolean),
      }, m);
      usedButtons = true;
    } catch (error) {
      console.error("[MUSASHI] تعذّر إرفاق قائمة التحكم:", error?.message || error);
    }
  }
  if (!usedButtons) {
    sent = await conn.sendMessage(m.chat, {
      text: caption,
      contextInfo: createAdReplyContext(m?.sender, { bot, img }),
    }, { quoted: m });
  }
  rememberFeatureMenu(sent, m, features);
}

function findFeature(raw, features) {
  const numeric = arabicInteger(raw);
  if (!Number.isNaN(numeric)) return features[numeric - 1] || null;
  const resolved = resolveFeature(raw);
  return resolved && features.some((feature) => feature.key === resolved.key) ? resolved : null;
}

async function setFeature(m, ctx, feature, enabled) {
  if (isUnscopedSubBot(ctx?.bot)) {
    return m.reply("⛔ تعذّر تحديد هوية البوت الفرعي المعزول لتعديل الميزات.");
  }
  const owner = isOwner(m, ctx);
  if (!canManage(feature, m, owner)) {
    return m.reply(`🛡️ لا تملك صلاحية التغيير؛ ${accessReason(feature, m, owner)}.`);
  }
  if (feature.key === "install_sub" && ctx?.bot?.isSubBot) {
    return m.reply("⛔ إعداد تنصيب البوتات الفرعية متاح من النسخة الرئيسية فقط.");
  }
  const result = setFeatureEnabled(feature.key, enabled, { chatId: m.chat, isGroup: Boolean(m.isGroup), bot: ctx?.bot });
  if (!result.ok) {
    return m.reply([
      `╭─━─┈─┈─⟞ ❌ خطأ ⟝─┈─┈─━─╮`,
      `┃ ${result.error}`,
      `╰─━─┈─┈─⟞ ⚔️ ⟝─┈─┈─━─╯`,
    ].join("\n"));
  }
  const oppositeCmd = enabled ? `.إيقاف ${feature.label}` : `.تفعيل ${feature.label}`;
  return m.reply([
    `╭─━─┈─┈─⟞ 🔱 ${IDENTITY.botName} ⟝─┈─┈─━─╮`,
    `┃ ${enabled ? "🟢" : "🔴"} ${enabled ? "تم تفعيل" : "تم إيقاف"} *${feature.label}* بنجاح.`,
    `┃ 📌 الحالة الآن: *${enabled ? "مفعّلة" : "متوقفة"}* (محفوظة لهذه المجموعة)`,
    `┃ 💡 للتبديل: \`${oppositeCmd}\``,
    `╰─━─┈─┈─⟞ ⚔️ ⟝─┈─┈─━─╯`,
  ].join("\n"));
}

async function handleLegacyAction(m, ctx, action, tail) {
  if (action === "حظر_بوت" || action === "الغاء_حظر_بوت") {
    if (!m.isGroup) return m.reply("هذا الإعداد متاح داخل المجموعات فقط.");
    if (!(m.isAdmin || isOwner(m, ctx))) return m.reply("هذا الأمر للمشرفين فقط.");
    const number = String(tail || "").replace(/\D/g, "");
    if (number.length < 7 || number.length > 15) return m.reply(`طريقة الاستخدام: .تفعيل ${action} 9677XXXXXXX`);
    const group = getScopedGroup(m.chat, ctx?.bot, { create: true }) || {};
    group.blockedBotJids ||= [];
    if (action === "حظر_بوت") {
      if (!group.blockedBotJids.some((jid) => String(jid).split("@")[0].replace(/\D/g, "") === number)) {
        group.blockedBotJids.push(`${number}@s.whatsapp.net`);
      }
      setFeatureEnabled("antibot", true, { chatId: m.chat, isGroup: true, bot: ctx?.bot });
      return m.reply(`✅ أُضيف الرقم ${number} إلى قائمة الحظر وشُغّل مضاد البوتات. سيظهر في الفحص، ولا يُطرد إلا بعد التأكيد.`);
    }
    group.blockedBotJids = group.blockedBotJids.filter((jid) => String(jid).split("@")[0].replace(/\D/g, "") !== number);
    global.db?.flushSync?.();
    return m.reply(`✅ أُزيل الرقم ${number} من قائمة الحظر.`);
  }

  if (action === "مطور_فقط" || action === "مطور_عام") {
    if (resolveBotScope(ctx?.bot).isSubBot) return m.reply("⛔ وضع المالك العام متاح في النسخة الرئيسية فقط.");
    if (!isOwner(m, ctx)) return m.reply("هذا الإعداد لمالك البوت فقط.");
    const privateMode = action === "مطور_فقط";
    global.db.ownerOnly = privateMode;
    global.db.settings ||= {};
    global.db.settings.mode = privateMode ? "private" : "public";
    global.db?.flushSync?.();
    return m.reply(privateMode ? "✅ فُعّل وضع المالك فقط." : "✅ عاد البوت إلى الوضع العام.");
  }

  if (action === "ايقاف_خاص" || action === "تشغيل_خاص") {
    if (resolveBotScope(ctx?.bot).isSubBot) return m.reply("⛔ إعداد الخاص العام متاح في النسخة الرئيسية فقط.");
    if (!isOwner(m, ctx)) return m.reply("هذا الإعداد لمالك البوت فقط.");
    global.db.dev = action === "ايقاف_خاص";
    global.db?.flushSync?.();
    return m.reply(global.db.dev ? "✅ أُوقف الخاص للمستخدمين العاديين." : "✅ فُعّل الخاص للمستخدمين.");
  }
  return null;
}

const handler = async (m, ctx = {}) => {
  if (isUnscopedSubBot(ctx?.bot)) {
    return m.reply("⛔ تعذّر تحديد هوية البوت الفرعي المعزول لإدارة لوحة التحكم.");
  }
  const rawCommand = String(ctx.command || "تفعيل");
  const command = normalizeCommandKey(rawCommand);
  const owner = isOwner(m, ctx);
  const features = featureList(m, owner);
  const raw = String(ctx.text || ctx.args?.join(" ") || "").trim();
  const normalizedRaw = normalizeArabic(raw);

  // 1) معالجة أوامر التبديل الموحّدة ذات الكلمة الواحدة مثل .تفعيل_الاستقبال / .إيقاف_الاستقبال / .تشغيل_الادمن / .ايقاف_مضاد_الروابط
  const directIntent = parseFeatureToggleIntent(command, raw);
  if (directIntent && directIntent.feature && features.some((f) => f.key === directIntent.feature.key)) {
    return setFeature(m, ctx, directIntent.feature, directIntent.enabled);
  }

  // 2) عرض لوحة التحكم الكاملة (بدون معاملات)
  if (!raw || ["لوحه", "قائمه", "عرض"].includes(normalizedRaw)) {
    const page = Math.max(1, arabicInteger(ctx.args?.[1]) || 1);
    return showFeatureList(m, ctx, features, owner, page, null);
  }

  const [first = "", ...rest] = raw.split(/\s+/);
  const normalizedFirst = normalizeCommandKey(first);

  // 3) عرض قسم محدد: .تحكم قسم 2 أو .تفعيل قسم 2
  if (normalizedFirst === "قسم") {
    const secId = arabicInteger(rest[0]);
    if (Number.isNaN(secId) || !CONTROL_SECTIONS.some((s) => s.id === secId)) {
      return m.reply(`❌ رقم القسم غير صحيح. الأقسام المتاحة من *1* إلى *${CONTROL_SECTIONS.length}*.`);
    }
    return showFeatureList(m, ctx, features, owner, 1, secId);
  }

  // 4) تنقّل الصفحات: .تحكم صفحة 2
  if (normalizedFirst === "قائمه" || normalizedFirst === "صفحه") {
    return showFeatureList(m, ctx, features, owner, Math.max(1, arabicInteger(rest[0]) || 1), null);
  }

  // 5) أوامر legacy الفرعية داخل .تفعيل (مثل .تفعيل تشغيل_مضاد_الروابط أو .تفعيل حظر_بوت ...)
  const nestedIntent = parseFeatureToggleIntent(normalizedFirst, rest.join(" "));
  if (nestedIntent && nestedIntent.feature && features.some((f) => f.key === nestedIntent.feature.key)) {
    return setFeature(m, ctx, nestedIntent.feature, nestedIntent.enabled);
  }

  const legacyResult = await handleLegacyAction(m, ctx, normalizedFirst, rest.join(" "));
  if (legacyResult !== null) return legacyResult;

  // 6) تفعيل / إيقاف الكل
  if (normalizedRaw === "الكل" || normalizedRaw === "كل") {
    const enabled = !DISABLE_VERBS.has(command);
    const eligible = features.filter((feature) => canManage(feature, m, owner));
    if (!eligible.length) return m.reply("🛡️ لا توجد ميزات يمكنك تغييرها هنا.");
    for (const feature of eligible) {
      if (feature.key === "install_sub" && ctx?.bot?.isSubBot) continue;
      setFeatureEnabled(feature.key, enabled, { chatId: m.chat, isGroup: Boolean(m.isGroup), bot: ctx?.bot });
    }
    return m.reply(`${enabled ? "🟢" : "🔴"} ${enabled ? "شُغّلت" : "أُوقفت"} *${eligible.length}* ميزة متاحة لك في هذه المجموعة.`);
  }

  // 7) تفعيل / إيقاف بالاسم أو بالرقم
  const feature = findFeature(raw, features);
  if (feature) {
    const enabled = !DISABLE_VERBS.has(command);
    return setFeature(m, ctx, feature, enabled);
  }

  return m.reply(
    `❓ لم أتعرف على الميزة *${raw}*.\n• لعرض لوحة التحكم: *.تحكم* أو *.تفعيل*\n• لعرض قسم محدد: *.تحكم قسم 1*`
  );
};

// تفعيل الرد برقم الميزة مباشرة على رسالة لوحة التحكم
handler.before = async (m, ctx = {}) => {
  if (isUnscopedSubBot(ctx?.bot)) return false;
  if (!m?.isGroup || !m?.quoted?.id) return false;
  const menu = global.menus?.[m.quoted.id];
  if (!menu || menu.kind !== "features" || menu.chatId !== m.chat) return false;
  if (Date.now() - Number(menu.time || 0) > MENU_TTL_MS) {
    delete global.menus[m.quoted.id];
    return false;
  }

  const body = String(m.body || m.text || "").trim();
  const num = arabicInteger(body);
  if (Number.isNaN(num) || num < 1 || num > menu.featureKeys.length) return false;

  const featureKey = menu.featureKeys[num - 1];
  const feature = getFeatureMeta(featureKey);
  if (!feature) return false;

  const current = isFeatureEnabled(feature.key, { chatId: m.chat, isGroup: true, bot: ctx?.bot });
  await setFeature(m, ctx, feature, !current);
  return true;
};

handler.usage = [
  "تحكم",
  "تفعيل <الميزة أو الرقم>",
  "تعطيل <الميزة أو الرقم>",
  "تشغيل <الميزة>",
];
handler.example = ".تفعيل الاستقبال";
handler.category = "settings";
handler.menuRole = "admin";
handler.desc = "لوحة التحكم المنظمة (14 قسماً) لتشغيل وإيقاف جميع ميزات المجموعة بشكل مستقل ودائم.";
handler.command = [
  "تفعيل", "التفعيل", "تحكم", "الميزات", "ميزات",
  "لوحة_الميزات", "لوحة_التحكم", "قائمة_التحكم", "تحكم_المجموعة",
  "تفعيل_ميزة", "تشغيل_ميزة", "ايقاف_ميزة", "إيقاف_ميزة", "تعطيل_ميزة",
  "تعطيل", "تشغيل",
  // أسماء بديلة متوافقة تماماً مع النظام الموحّد:
  "تفعيل_الاستقبال", "تعطيل_الاستقبال",
  "تشغيل_الادمن", "ايقاف_الادمن", "تفعيل_الادمن", "تعطيل_الادمن",
  "تشغيل_وضع_الادمن", "ايقاف_وضع_الادمن", "تفعيل_وضع_الادمن", "تعطيل_وضع_الادمن",
  "تشغيل_الترحيب", "ايقاف_الترحيب", "تفعيل_الترحيب", "تعطيل_الترحيب",
  "تشغيل_المغادرة", "ايقاف_المغادرة", "تفعيل_المغادرة", "تعطيل_المغادرة",
  "تشغيل_مضاد_الروابط", "ايقاف_مضاد_الروابط",
  "تشغيل_مضاد_الشتائم", "ايقاف_مضاد_الشتائم",
  "تشغيل_مضاد_الازعاج", "ايقاف_مضاد_الازعاج",
  "تشغيل_مضاد_السبام", "ايقاف_مضاد_السبام", "تفعيل_السبام", "تعطيل_السبام",
  "تشغيل_مضاد_البوتات", "ايقاف_مضاد_البوتات", "تفعيل_مضاد_البوتات", "تعطيل_مضاد_البوتات",
  "تشغيل_تحقق_البوتات", "ايقاف_تحقق_البوتات",
  "تفعيل_القوانين", "تعطيل_القوانين", "تشغيل_القوانين", "ايقاف_القوانين",
  "تفعيل_قوانين_الرابط", "تعطيل_قوانين_الرابط", "تشغيل_قوانين_الرابط", "ايقاف_قوانين_الرابط",
  "تفعيل_ارفاق_القوانين", "ايقاف_ارفاق_القوانين",
  "تشغيل_مضاد_المنشن", "ايقاف_مضاد_المنشن",
  "تشغيل_مضاد_التخريب", "ايقاف_مضاد_التخريب",
  "تشغيل_مضاد_الوسائط", "ايقاف_مضاد_الوسائط",
  "تشغيل_مضاد_الاقتحام", "ايقاف_مضاد_الاقتحام",
  "تشغيل_مضاد_الكونتاكت", "ايقاف_مضاد_الكونتاكت",
  "تشغيل_حماية_الاشراف", "ايقاف_حماية_الاشراف", "تفعيل_حماية_الاشراف", "تعطيل_حماية_الاشراف",
  "تشغيل_تقييد_المشرفين", "ايقاف_تقييد_المشرفين",
  "تشغيل_التحذيرات", "ايقاف_التحذيرات",
  "تشغيل_الشخصيات", "ايقاف_الشخصيات",
  "تشغيل_الاحصائيات", "ايقاف_الاحصائيات",
  "تشغيل_الفرعي", "ايقاف_الفرعي", "تشغيل_التنصيب", "ايقاف_التنصيب",
];

export { canManage, featureList, setFeature };
export default handler;
