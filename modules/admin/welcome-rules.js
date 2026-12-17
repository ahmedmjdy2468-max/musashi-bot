/**
 * 🔱 MUSASHI BOT · modules/admin/welcome-rules.js
 * نظام قوانين المجموعات المستقلة وإرسالها مع روابط الدعوة وتخصيص رسالة الدعوة والترحيب:
 * - .القوانين / .قوانين [الاستقبال|الرئيسية|الشخصيات]
 * - .قائمة القوانين [الاستقبال|الرئيسية|الشخصيات]
 * - .إضافة قانون [دور] <نص القانون>
 * - .تعديل قانون [دور] <رقم> <النص الجديد>
 * - .حذف قانون [دور] <رقم>
 * - .ترتيب قانون [دور] <من> <إلى>
 * - .إرسال القوانين [@عضو | الاستقبال | الرئيسية | الشخصيات]
 * - .رابط الدعوة / .رابط الاستقبال / .رابط الرئيسية / .رابط الشخصيات
 * - .تعيين عنوان الدعوة / .تعيين مقدمة الدعوة / .تعيين تحذير الدعوة / .اعادة قالب الدعوة
 * - .رابط_القوانين / .مسح_رابط_القوانين / .تعيين_قوانين / .حذف_قوانين / .تعيين_ترحيب / .حذف_ترحيب
 * - .قوانين في الخاص (أو .قوانين قانوني) → بطاقة الصفحات القانونية
 *   (خصوصية/شروط/حقوق) من modules/system/legal.js، وفي المجموعة تُرفق
 *   البطاقة بعد قوانين المجموعة دون تغييرها؛ .القوانين وحدها بلا بطاقة.
 */
import { normalizeCommandKey } from "../../core/normalizeArabic.js";
import { sendLegalCard } from "../system/legal.js";
import { getScopedGroup, isUnscopedSubBot } from "../../core/botScope.js";
import {
  addGroupRule,
  editGroupRule,
  deleteGroupRule,
  reorderGroupRule,
  setFullGroupRules,
  clearGroupRules,
  setRulesInviteLink,
  clearRulesInviteLink,
  resolveEffectiveRulesLink,
  resolveRulesTargetGroup,
  extractOptionalRolePrefix,
  checkRulesAdminPermission,
  updateInviteTemplate,
  resetInviteTemplate,
  formatRulesNumberedList,
  formatGroupRulesMessage,
  sendGroupInviteWithRules,
  notifyOwnerMissingRules,
  getGroupRules,
  formatRuleNumberEmoji,
} from "../../core/rules.js";

const WELCOME_LIMIT = 1200;

function parseManagementIndex(raw) {
  const firstToken = String(raw || "").trim().split(/\s+/)[0] || "";
  if (!/^[0-9٠-٩]+$/u.test(firstToken)) return 1;
  const ascii = firstToken.replace(/[٠-٩]/g, (d) => String("٠١٢٣٤٥٦٧٨٩".indexOf(d)));
  return Math.max(1, Number(ascii) || 1);
}

async function getGroupSubject(conn, chatId, fallback = "") {
  if (fallback) return fallback;
  if (typeof conn?.groupMetadata === "function") {
    try {
      const meta = await conn.groupMetadata(chatId);
      if (meta?.subject) return meta.subject;
    } catch {}
  }
  return "";
}

const LEGAL_ARGS = new Set(["قانوني", "الخصوصيه", "خصوصيه", "الشروط", "شروط", "الحقوق", "حقوق"]);

const handler = async (m, { conn, bot, command, text = "", args = [] }) => {
  const cmd = normalizeCommandKey(command || "");
  const raw = String(text || args.join(" ") || "").trim();

  // 0) البطاقة القانونية (خصوصية/شروط/حقوق): .قوانين في الخاص بلا وسيط،
  // أو .قوانين قانوني في أي سياق — لا بيانات مجموعة فيها، فتعمل حتى للبوت الفرعي.
  if (cmd === "قوانين" && (LEGAL_ARGS.has(normalizeCommandKey(raw)) || (!m.isGroup && !raw))) {
    return sendLegalCard(conn, m);
  }

  if (isUnscopedSubBot(bot)) {
    return m.reply("⛔ تعذّر تحديد هوية البوت الفرعي المعزول لإدارة القوانين.");
  }

  const perm = checkRulesAdminPermission(m, { bot, conn });
  const isAuthorized = Boolean(perm.allowed);

  // التحقق من سياق المجموعة (يُسمح للمالك في الخاص فقط إذا حدّد دور مجموعة مثل: الرئيسية/الشخصيات/الاستقبال/الإدارة)
  const rolePrefixInfo = extractOptionalRolePrefix(raw, m.chat, { scope: bot });
  if (!m.isGroup) {
    if (!m.isOwner || !rolePrefixInfo.explicitRole) {
      return m.reply("🛡️ نفّذ هذا الأمر داخل المجموعة، أو حدّد دور المجموعة للمالك (مثال: *.قائمة القوانين الرئيسية*).");
    }
  }

  // 1) أوامر إرسال رابط دعوة المجموعة مرفقاً بقوانينها المستقلة فقط
  const roleLinkCmdMap = {
    رابط_الاستقبال: "reception",
    رابط_الرئيسيه: "primary",
    رابط_الشخصيات: "characters",
    رابط_الاداره: "management",
  };
  if (roleLinkCmdMap[cmd] || cmd === "رابط_الدعوه" || cmd === "دعوه_المجموعه") {
    let targetInfo;
    if (roleLinkCmdMap[cmd]) {
      const managementIndex = roleLinkCmdMap[cmd] === "management" ? parseManagementIndex(raw) : 1;
      targetInfo = resolveRulesTargetGroup(m.chat, roleLinkCmdMap[cmd], { scope: bot, managementIndex });
    } else if (raw) {
      targetInfo = extractOptionalRolePrefix(raw, m.chat, { scope: bot });
    } else {
      targetInfo = resolveRulesTargetGroup(m.chat, "", { scope: bot });
    }

    if (!targetInfo.ok) return m.reply(targetInfo.error);

    const targetMember = m.mentionedJid?.[0] || m.quoted?.sender || null;
    const recipientChat = m.chat;
    const groupName = await getGroupSubject(conn, targetInfo.chatId, targetInfo.roleName);
    const dedupKey = `cmd:${cmd}:${m.key?.id || targetInfo.chatId}:${targetMember || "group"}`;

    const res = await sendGroupInviteWithRules({
      conn,
      bot,
      recipientChat,
      targetGroupJid: targetInfo.chatId,
      groupName,
      quoted: m,
      mentions: targetMember ? [targetMember] : [],
      dedupKey,
      requestedBy: m.sender,
    });

    if (!res.ok) {
      return m.reply(res.noticeText || res.error || "❌ تعذّر إرسال رابط الدعوة حالياً.");
    }
    return;
  }

  // 2) عرض القوانين (.قوانين / .القوانين) أو قائمة القوانين المرقّمة (.قائمة القوانين)
  if (cmd === "قوانين" || cmd === "القوانين" || cmd === "قائمه_القوانين") {
    const targetInfo = raw
      ? extractOptionalRolePrefix(raw, m.chat, { scope: bot })
      : resolveRulesTargetGroup(m.chat, "", { scope: bot });
    if (!targetInfo.ok) return m.reply(targetInfo.error);

    const groupName = await getGroupSubject(conn, targetInfo.chatId, targetInfo.roleName);
    if (cmd === "قائمه_القوانين") {
      const listed = formatRulesNumberedList(targetInfo.chatId, { groupName, scope: bot });
      return m.reply(listed.text);
    }

    const link = await resolveEffectiveRulesLink(targetInfo.chatId, conn, { scope: bot });
    const formatted = formatGroupRulesMessage(targetInfo.chatId, { groupName, inviteLink: link, scope: bot });
    await m.reply(formatted.text);
    // .قوانين (لا .القوانين) يُرفق بطاقة الصفحات القانونية بعد قوانين المجموعة كما هي.
    if (cmd === "قوانين") await sendLegalCard(conn, m);
    return;
  }

  // 3) إرسال القوانين إلى المجموعة أو إلى عضو محدد (.إرسال القوانين)
  if (cmd === "ارسال_القوانين") {
    if (!isAuthorized) {
      return m.reply(
        perm.reason === "unregistered_admin"
          ? "🛡️ لا يمكنك إرسال أو إدارة القوانين لأنك غير مسجّل في قائمة المشرفين المعتمدين."
          : "🛡️ إرسال القوانين متاح للمالك والمشرفين المصرح لهم فقط."
      );
    }

    const targetMember = m.mentionedJid?.[0] || m.quoted?.sender || null;
    const targetInfo =
      raw && !raw.startsWith("@")
        ? extractOptionalRolePrefix(raw, m.chat, { scope: bot })
        : resolveRulesTargetGroup(m.chat, "", { scope: bot });
    if (!targetInfo.ok) return m.reply(targetInfo.error);

    const targetChatId = targetInfo.chatId;
    const groupName = await getGroupSubject(conn, targetChatId, targetInfo.roleName);
    const rulesData = getGroupRules(targetChatId, bot);

    if (!rulesData.items.length) {
      await notifyOwnerMissingRules(conn, bot, targetChatId, {
        groupName,
        requestedBy: m.sender,
      });
      return m.reply(
        "⚠️ لا توجد قوانين مسجّلة لهذه المجموعة بعد.\n📩 تم إرسال تنبيه إلى المالك لإضافة القوانين أولاً عبر *.إضافة قانون <نص القانون>*."
      );
    }

    const link = await resolveEffectiveRulesLink(targetChatId, conn, { scope: bot });
    if (rulesData.attachWithInvite && link) {
      const sendRes = await sendGroupInviteWithRules({
        conn,
        bot,
        recipientChat: m.chat,
        targetGroupJid: targetChatId,
        inviteLink: link,
        groupName,
        quoted: m,
        mentions: targetMember ? [targetMember] : [],
        dedupKey: `send_rules:${m.key?.id || Date.now()}:${targetMember || "group"}`,
        requestedBy: m.sender,
      });
      if (!sendRes.ok) return m.reply(sendRes.noticeText || sendRes.error);
      if (targetMember && typeof conn?.sendMessage === "function") {
        await conn.sendMessage(targetMember, { text: sendRes.privateText || sendRes.text }).catch(() => {});
      }
      return;
    }

    const formatted = formatGroupRulesMessage(targetChatId, { groupName, inviteLink: link, scope: bot });
    if (!formatted.ok) return m.reply(formatted.text);

    if (targetMember) {
      const header = `📌 @${String(targetMember).split("@")[0]} يرجى قراءة والالتزام بقوانين المجموعة:\n\n`;
      let dmSent = false;
      if (typeof conn?.sendMessage === "function") {
        try {
          await conn.sendMessage(targetMember, { text: formatted.text });
          dmSent = true;
        } catch {}
        await conn.sendMessage(
          m.chat,
          {
            text: header + formatted.text + (dmSent ? "\n\n📩 تم إرسال نسخة أيضاً في الخاص." : ""),
            mentions: [targetMember],
          },
          { quoted: m }
        );
        return;
      }
      return m.reply(header + formatted.text);
    }

    if (typeof conn?.sendMessage === "function") {
      return conn.sendMessage(m.chat, { text: formatted.text }, { quoted: m });
    }
    return m.reply(formatted.text);
  }

  // ── التحقق الصارم من الصلاحيات لجميع أوامر الإضافة والتعديل والحذف والتخصيص ──
  if (!isAuthorized) {
    return m.reply(
      perm.reason === "unregistered_admin"
        ? "🛡️ تم رفض الطلب: تعديل القوانين وإعدادات الدعوة يتطلب أن تكون مشرفاً معتمداً أو مالك البوت."
        : "🛡️ هذا الإعداد متاح للمالك والمشرفين المصرح لهم فقط."
    );
  }

  // إذا استهدف مستخدم غير مالك مجموعة أخرى بدورها من خارجها -> للمالك فقط
  if (rolePrefixInfo.explicitRole && rolePrefixInfo.chatId !== m.chat && !m.isOwner) {
    return m.reply("👑 تعديل قوانين مجموعة أخرى عن بُعد متاح لمالك البوت فقط. نفّذ الأمر داخل المجموعة نفسها.");
  }
  if (!rolePrefixInfo.ok) return m.reply(rolePrefixInfo.error);

  const targetChatId = rolePrefixInfo.chatId;
  const effectiveRaw = rolePrefixInfo.rest;
  const scopeNote = rolePrefixInfo.roleName ? ` (${rolePrefixInfo.roleName})` : "";
  const groupSettings = getScopedGroup(targetChatId, bot, { create: true }) || {};

  // 4) إضافة قانون جديد مرقّم (.إضافة قانون / .اضف_قانون)
  if (cmd === "اضف_قانون" || cmd === "اضافه_قانون") {
    if (!effectiveRaw) {
      return m.reply("📌 اكتب نص القانون بعد الأمر:\n*.إضافة قانون احترام جميع الأعضاء.*");
    }
    const res = addGroupRule(targetChatId, effectiveRaw, { addedBy: m.sender, scope: bot });
    if (!res.ok) return m.reply(`❌ ${res.error}`);
    return m.reply(
      `✅ تم إضافة القانون رقم *${res.number}*${scopeNote}:\n┃ ${formatRuleNumberEmoji(res.number)} ${res.rule.text}\n📊 إجمالي القوانين: *${res.total}*`
    );
  }

  // 5) تعديل قانون برقمه (.تعديل قانون <رقم> <النص الجديد>)
  if (cmd === "تعديل_قانون") {
    const parts = effectiveRaw.split(/\s+/);
    const num = parts.shift();
    const newText = parts.join(" ").trim();
    if (!num || !newText) {
      return m.reply("📌 الاستخدام: *.تعديل قانون <رقم> <النص الجديد>*\nمثال: *.تعديل قانون 1 يمنع إرسال الروابط دون إذن.*");
    }
    const res = editGroupRule(targetChatId, num, newText, { updatedBy: m.sender, scope: bot });
    if (!res.ok) return m.reply(res.error);
    return m.reply(
      `✅ تم تعديل القانون رقم *${res.number}*${scopeNote} بنجاح:\n┃ ${formatRuleNumberEmoji(res.number)} ${res.newText}`
    );
  }

  // 6) حذف قانون برقمه وإعادة الترقيم (.حذف قانون <رقم>)
  if (cmd === "حذف_قانون") {
    if (!effectiveRaw) return m.reply("📌 اكتب رقم القانون المراد حذفه:\n*.حذف قانون 2*");
    const res = deleteGroupRule(targetChatId, effectiveRaw, { scope: bot });
    if (!res.ok) return m.reply(res.error);
    return m.reply(
      `🗑️ تم حذف القانون رقم *${res.number}*${scopeNote} («${res.removed.text}») وإعادة الترقيم.\n📊 القوانين المتبقية: *${res.remaining}*`
    );
  }

  // 7) تعديل ترتيب القوانين (.ترتيب قانون <من> <إلى>)
  if (cmd === "ترتيب_قانون" || cmd === "نقل_قانون") {
    const [fromNum, toNum] = effectiveRaw.split(/\s+/);
    if (!fromNum || !toNum) {
      return m.reply("📌 الاستخدام: *.ترتيب قانون <الرقم الحالي> <الترتيب الجديد>*\nمثال: *.ترتيب قانون 3 1*");
    }
    const res = reorderGroupRule(targetChatId, fromNum, toNum, { scope: bot });
    if (!res.ok) return m.reply(res.error);
    return m.reply(
      `🔀 تم نقل القانون («${res.rule.text}») من الترتيب *${res.from}* إلى الترتيب *${res.to}*${scopeNote}.`
    );
  }

  // 8) تخصيص رسالة الدعوة: العنوان، المقدمة، التحذير الختامي، واستعادة الافتراضي
  if (cmd === "تعيين_عنوان_الدعوه" || cmd === "تعديل_عنوان_الدعوه") {
    if (!effectiveRaw) return m.reply("📌 اكتب العنوان الجديد بعد الأمر:\n*.تعيين عنوان الدعوة 📜 أهلاً بك في عالم موساشي!*");
    const res = updateInviteTemplate(targetChatId, { title: effectiveRaw }, { scope: bot });
    if (!res.ok) return m.reply(`❌ ${res.error}`);
    return m.reply(`✅ تم تحديث عنوان رسالة الدعوة${scopeNote}:\n┃ ${res.template.title}`);
  }

  if (cmd === "تعيين_مقدمه_الدعوه" || cmd === "تعديل_مقدمه_الدعوه") {
    if (!effectiveRaw) return m.reply("📌 اكتب مقدمة الدعوة بعد الأمر:\n*.تعيين مقدمة الدعوة قبل الانضمام، يرجى قراءة القوانين:*");
    const res = updateInviteTemplate(targetChatId, { intro: effectiveRaw }, { scope: bot });
    if (!res.ok) return m.reply(`❌ ${res.error}`);
    return m.reply(`✅ تم تحديث مقدمة رسالة الدعوة${scopeNote}:\n┃ ${res.template.intro}`);
  }

  if (cmd === "تعيين_تحذير_الدعوه" || cmd === "تعديل_تحذير_الدعوه") {
    if (!effectiveRaw) return m.reply("📌 اكتب التحذير الختامي بعد الأمر:\n*.تعيين تحذير الدعوة ⚠️ دخولك للمجموعة يعني التزامك بالقوانين.*");
    const res = updateInviteTemplate(targetChatId, { footerWarning: effectiveRaw }, { scope: bot });
    if (!res.ok) return m.reply(`❌ ${res.error}`);
    return m.reply(`✅ تم تحديث التحذير الختامي لرسالة الدعوة${scopeNote}:\n┃ ${res.template.footerWarning}`);
  }

  if (cmd === "اعاده_قالب_الدعوه") {
    resetInviteTemplate(targetChatId, { scope: bot });
    return m.reply(`✅ تمت استعادة قالب رسالة الدعوة الافتراضي${scopeNote}.`);
  }

  // 9) ربط أو مسح رابط دعوة المجموعة بالقوانين
  if (cmd === "رابط_القوانين") {
    if (!effectiveRaw) return m.reply("🔗 أرسل رابط دعوة المجموعة بعد الأمر:\n*.رابط_القوانين https://chat.whatsapp.com/...*");
    const res = setRulesInviteLink(targetChatId, effectiveRaw, { scope: bot });
    if (!res.ok) return m.reply(res.error);
    return m.reply(`✅ تم حفظ رابط دعوة المجموعة${scopeNote} وإرفاقه تلقائياً مع القوانين.\n🔗 ${res.link}`);
  }

  if (cmd === "مسح_رابط_القوانين") {
    clearRulesInviteLink(targetChatId, { scope: bot });
    return m.reply(`✅ تم مسح رابط الدعوة المخصص للقوانين${scopeNote}.`);
  }

  // 10) تعيين/حذف القوانين بالكامل (توافق تام مع الأوامر القديمة)
  if (cmd === "تعيين_قوانين") {
    if (!effectiveRaw) return m.reply("اكتب القوانين بعد الأمر: .تعيين_قوانين الاحترام مطلوب");
    const res = setFullGroupRules(targetChatId, effectiveRaw, { updatedBy: m.sender, scope: bot });
    if (!res.ok) return m.reply(res.error);
    return m.reply(`✅ تم حفظ *${res.count}* قانون/قوانين للمجموعة${scopeNote}، وستظهر منظمة في *.القوانين* ومع روابط الدعوة.`);
  }

  if (cmd === "حذف_قوانين") {
    clearGroupRules(targetChatId, { scope: bot });
    return m.reply(`✅ تم حذف جميع قوانين المجموعة${scopeNote}.`);
  }

  // 11) تخصيص وحذف رسالة الترحيب
  if (cmd === "تعيين_ترحيب" || cmd === "ترحيب") {
    if (!effectiveRaw) {
      return m.reply(
        "اكتب رسالة الترحيب بعد الأمر.\nالمتغيرات: {name} لذكر العضو، {group} لاسم المجموعة، {rules} لإدراج القوانين."
      );
    }
    if (effectiveRaw.length > WELCOME_LIMIT) {
      return m.reply(`رسالة الترحيب طويلة جداً. الحد الأقصى ${WELCOME_LIMIT} حرفاً.`);
    }
    groupSettings.welcomeMessage = effectiveRaw;
    global.db.flushSync?.();
    return m.reply(`✅ تم حفظ رسالة الترحيب${scopeNote}. المتغيرات المتاحة: {name} و{group} و{rules}.`);
  }

  if (cmd === "حذف_ترحيب") {
    delete groupSettings.welcomeMessage;
    global.db.flushSync?.();
    return m.reply(`✅ تمت استعادة رسالة الترحيب الافتراضية${scopeNote}.`);
  }
};

handler.command = [
  "قوانين",
  "القوانين",
  "قائمة_القوانين",
  "اضف_قانون",
  "اضافة_قانون",
  "تعديل_قانون",
  "حذف_قانون",
  "ترتيب_قانون",
  "نقل_قانون",
  "ارسال_القوانين",
  "رابط_الدعوة",
  "دعوة_المجموعة",
  "رابط_الاستقبال",
  "رابط_الرئيسية",
  "رابط_الادارة",
  "رابط_الشخصيات",
  "تعيين_عنوان_الدعوة",
  "تعديل_عنوان_الدعوة",
  "تعيين_مقدمة_الدعوة",
  "تعديل_مقدمة_الدعوة",
  "تعيين_تحذير_الدعوة",
  "تعديل_تحذير_الدعوة",
  "اعادة_قالب_الدعوة",
  "تعيين_قوانين",
  "حذف_قوانين",
  "رابط_القوانين",
  "مسح_رابط_القوانين",
  "تعيين_ترحيب",
  "ترحيب",
  "حذف_ترحيب",
];
handler.usage = [
  "قوانين",
  "القوانين",
  "قائمة_القوانين",
  "اضافة_قانون <نص القانون>",
  "تعديل_قانون <رقم> <النص الجديد>",
  "حذف_قانون <رقم>",
  "ترتيب_قانون <من> <إلى>",
  "ارسال_القوانين",
  "رابط_الدعوة",
  "رابط_الاستقبال",
  "رابط_الرئيسية",
  "رابط_الادارة",
  "رابط_الشخصيات",
  "تعيين_عنوان_الدعوة <النص>",
  "تعيين_مقدمة_الدعوة <النص>",
  "تعيين_تحذير_الدعوة <النص>",
  "اعادة_قالب_الدعوة",
  "رابط_القوانين <رابط واتساب>",
  "مسح_رابط_القوانين",
  "تعيين_قوانين <النص>",
  "حذف_قوانين",
  "تعيين_ترحيب <النص>",
  "ترحيب <النص>",
  "حذف_ترحيب",
];
handler.category = "admin";
handler.adminUsage = [
  "قائمة_القوانين",
  "اضافة_قانون",
  "تعديل_قانون",
  "حذف_قانون",
  "ترتيب_قانون",
  "ارسال_القوانين",
  "تعيين_عنوان_الدعوة",
  "تعيين_مقدمة_الدعوة",
  "تعيين_تحذير_الدعوة",
  "اعادة_قالب_الدعوة",
  "رابط_القوانين",
  "مسح_رابط_القوانين",
  "تعيين_قوانين",
  "حذف_قوانين",
  "تعيين_ترحيب",
  "ترحيب",
  "حذف_ترحيب",
];
handler.desc = "نظام قوانين المجموعات المستقلة وإرفاقها تلقائياً مع روابط الدعوة وتخصيص رسالة الدعوة والترحيب؛ و.قوانين في الخاص يرسل بطاقة الصفحات القانونية (خصوصية/شروط/حقوق) وفي المجموعة يرفقها بعد قوانين المجموعة";

export default handler;
