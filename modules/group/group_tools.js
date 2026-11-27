/**
 * 🔱 MUSASHI BOT · modules/group/group_tools.js
 * أوامر إدارة المجموعة المتقدمة: الملاحظات · الردود التلقائية · الاستطلاعات · الكلمات الممنوعة · جدولة الرسائل · منشن المشرفين
 */
import { IDENTITY } from "../../core/theme.js";
import { normalizeArabic } from "../../core/normalizeArabic.js";
import { assertFeatureOrReply } from "../../core/features.js";
import {
  saveGroupNote,
  getGroupNote,
  listGroupNotes,
  deleteGroupNote,
  addGroupAutoReply,
  listGroupAutoReplies,
  deleteGroupAutoReply,
  createGroupPoll,
  voteInGroupPoll,
  getGroupPollResults,
  closeGroupPoll,
  addCustomBadWord,
  removeCustomBadWord,
  listCustomBadWords,
  setCustomBadWordLevel,
  BADWORD_LEVELS,
  createScheduledMessage,
  listScheduledMessages,
  deleteScheduledMessage,
} from "../../core/groupTools.js";

function renderPollCard(results) {
  const { poll, totalVotes, breakdown } = results;
  const rows = breakdown.map((b) => {
    const blocks = Math.round(b.pct / 10);
    const bar = `${"🟪".repeat(blocks)}${"⬜".repeat(10 - blocks)}`;
    return `┃ *${b.index}.* ${b.label}\n┃    ${bar} *${b.pct}%* (${b.count})`;
  });
  return [
    `╭─┈─┈─⟞ 📊 ${poll.closed ? "نتيجة الاستطلاع النهائية" : "استطلاع المجموعة"} ⟝─┈─┈─╮`,
    `┃ ❓ *${poll.question}*`,
    `┃`,
    ...rows,
    `┃`,
    `┃ 🗳️ إجمالي الأصوات: *${totalVotes}*`,
    `╰─┈─┈─⟞ ⚔️ ⟝─┈─┈─╯`,
    poll.closed ? `🔒 الاستطلاع مغلق.` : `📌 للتصويت اكتب: *.تصويت_استطلاع <رقم الخيار>*`,
    `> *${IDENTITY.signature}*`,
  ].join("\n");
}

const handler = async (m, { conn, command, text = "" }) => {
  if (!m.isGroup) return m.reply("👥 هذا الأمر يعمل داخل المجموعات فقط.");
  const cmd = normalizeArabic(command || "");
  const arg = String(text || "").trim();
  const isAdmin = Boolean(m.isAdmin || m.isOwner);

  // ── 1) ملاحظات المجموعة ──
  if (cmd === normalizeArabic("حفظ_ملاحظة")) {
    if (!isAdmin) return m.reply("🛡️ حفظ الملاحظات متاح لمشرفي المجموعة فقط.");
    const [name, ...rest] = arg.split("|");
    const content = rest.join("|").trim() || m.quoted?.text || "";
    const res = saveGroupNote(m.chat, name, content, m.sender);
    if (!res.ok) return m.reply(`❌ ${res.error}`);
    return m.reply(`✅ تم حفظ الملاحظة *${res.note.name}*.\n📌 لعرضها: *.ملاحظة ${res.note.name}*`);
  }

  if (cmd === normalizeArabic("ملاحظة")) {
    if (!arg) return m.reply("📝 اكتب اسم الملاحظة لعرضها، أو *.الملاحظات* لعرض القائمة.");
    const note = getGroupNote(m.chat, arg);
    if (!note) return m.reply(`❌ لا توجد ملاحظة باسم *${arg}*. اعرض الكل عبر *.الملاحظات*.`);
    return m.reply(`📝 *ملاحظة: ${note.name}*\n\n${note.content}\n\n> *${IDENTITY.signature}*`);
  }

  if (cmd === normalizeArabic("الملاحظات")) {
    const notes = listGroupNotes(m.chat);
    if (!notes.length) return m.reply("📭 لا توجد ملاحظات محفوظة في هذه المجموعة. يحفظ المشرف ملاحظة بـ *.حفظ_ملاحظة اسم | محتوى*.");
    const lines = notes.map((n, i) => `┃ *${i + 1}.* ${n.name}`);
    return m.reply([
      `╭─┈─┈─⟞ 📝 ملاحظات المجموعة (${notes.length}) ⟝─┈─┈─╮`,
      ...lines,
      `╰─┈─┈─⟞ ⚔️ ⟝─┈─┈─╯`,
      `> لعرض أي ملاحظة: *.ملاحظة <الاسم>*`,
    ].join("\n"));
  }

  if (cmd === normalizeArabic("حذف_ملاحظة")) {
    if (!isAdmin) return m.reply("🛡️ حذف الملاحظات متاح لمشرفي المجموعة فقط.");
    const res = deleteGroupNote(m.chat, arg);
    if (!res.ok) return m.reply(`❌ ${res.error}`);
    return m.reply(`🗑️ تم حذف الملاحظة *${res.removed.name}*.`);
  }

  // ── 2) الردود التلقائية للمجموعة ──
  if (cmd === normalizeArabic("اضف_رد")) {
    if (!isAdmin) return m.reply("🛡️ إضافة الردود التلقائية متاح لمشرفي المجموعة فقط.");
    const [trigger, ...rest] = arg.split("|");
    const response = rest.join("|").trim() || m.quoted?.text || "";
    const res = addGroupAutoReply(m.chat, trigger, response, m.sender);
    if (!res.ok) return m.reply(`❌ ${res.error}`);
    return m.reply(`✅ تم حفظ الرد التلقائي للكلمة *${res.entry.trigger}*.\n> تأكد من تفعيل ميزة الردود التلقائية عبر *.تفعيل الردود التلقائية*.`);
  }

  if (cmd === normalizeArabic("الردود")) {
    const list = listGroupAutoReplies(m.chat);
    if (!list.length) return m.reply("📭 لا توجد ردود تلقائية مضافة في هذه المجموعة بعد.");
    const lines = list.map((r, i) => `┃ *${i + 1}.* \`${r.trigger}\` ← ${r.response.slice(0, 45)}`);
    return m.reply([
      `╭─┈─┈─⟞ 💬 الردود التلقائية (${list.length}) ⟝─┈─┈─╮`,
      ...lines,
      `╰─┈─┈─⟞ ⚔️ ⟝─┈─┈─╯`,
    ].join("\n"));
  }

  if (cmd === normalizeArabic("حذف_رد")) {
    if (!isAdmin) return m.reply("🛡️ حذف الردود التلقائية متاح لمشرفي المجموعة فقط.");
    const res = deleteGroupAutoReply(m.chat, arg);
    if (!res.ok) return m.reply(`❌ ${res.error}`);
    return m.reply(`🗑️ تم حذف الرد التلقائي للكلمة *${res.removed.trigger}*.`);
  }

  // ── 3) الاستطلاعات والتصويت ──
  if (cmd === normalizeArabic("استطلاع")) {
    const gate = assertFeatureOrReply("polls", m);
    if (gate !== true) return m.reply(gate);
    const parts = arg.split("|").map((s) => s.trim()).filter(Boolean);
    const [question, ...options] = parts;
    const res = createGroupPoll(m.chat, m.sender, question, options);
    if (!res.ok) return m.reply(`❌ ${res.error}`);
    return m.reply(renderPollCard(getGroupPollResults(m.chat)));
  }

  if (cmd === normalizeArabic("تصويت_استطلاع")) {
    const gate = assertFeatureOrReply("polls", m);
    if (gate !== true) return m.reply(gate);
    const res = voteInGroupPoll(m.chat, m.sender, arg);
    if (!res.ok) return m.reply(`❌ ${res.error}`);
    return m.reply(`✅ تم ${res.changed ? "تحديث" : "تسجيل"} صوتك للخيار *${res.optionIndex + 1}. ${res.optionLabel}*.\n> لعرض النتائج: *.نتيجة_استطلاع*`);
  }

  if (cmd === normalizeArabic("نتيجة_استطلاع")) {
    const results = getGroupPollResults(m.chat);
    if (!results) return m.reply("📭 لا يوجد استطلاع في المجموعة حالياً.");
    return m.reply(renderPollCard(results));
  }

  if (cmd === normalizeArabic("اغلاق_استطلاع")) {
    const existing = getGroupPollResults(m.chat);
    if (!existing) return m.reply("📭 لا يوجد استطلاع نشط.");
    if (!isAdmin && existing.poll.creator !== m.sender) {
      return m.reply("🛡️ إغلاق الاستطلاع متاح لمنشئه أو مشرفي المجموعة فقط.");
    }
    const res = closeGroupPoll(m.chat);
    if (!res.ok) return m.reply(`❌ ${res.error}`);
    return m.reply(renderPollCard(res.results));
  }

  // ── 4) الكلمات الممنوعة المخصصة (متصلة مباشرة بـ anti-insult.js) ──
  if (cmd === normalizeArabic("اضف_كلمة_ممنوعة")) {
    if (!isAdmin) return m.reply("🛡️ إدارة الكلمات الممنوعة متاح لمشرفي المجموعة فقط.");
    const parts = arg.split(/\s+/).filter(Boolean);
    const last = parts.at(-1);
    let level = "شديد";
    let word = arg;
    if (parts.length >= 2 && BADWORD_LEVELS[last]) {
      level = last;
      word = parts.slice(0, -1).join(" ");
    }
    const res = addCustomBadWord(m.chat, word, level);
    if (!res.ok) return m.reply(`❌ ${res.error}`);
    return m.reply(`🛡️ تمت إضافة الكلمة الممنوعة بنجاح (إجمالي القائمة المخصصة: *${res.total}*).\n> المستوى: *${BADWORD_LEVELS[res.level].label}*`);
  }

  if (cmd === normalizeArabic("مستوى_كلمة_ممنوعة")) {
    if (!isAdmin) return m.reply("🛡️ إدارة الكلمات الممنوعة متاح لمشرفي المجموعة فقط.");
    const parts = arg.split(/\s+/).filter(Boolean);
    if (parts.length < 2) {
      return m.reply(`⚠️ الصيغة: *.مستوى_كلمة_ممنوعة <كلمة> <${Object.keys(BADWORD_LEVELS).join("|")}>*`);
    }
    const res = setCustomBadWordLevel(m.chat, parts.slice(0, -1).join(" "), parts.at(-1));
    if (!res.ok) return m.reply(`❌ ${res.error}`);
    return m.reply(`✅ تم تعيين مستوى الكلمة *${res.word}* إلى: *${BADWORD_LEVELS[res.level].label}*.`);
  }

  if (cmd === normalizeArabic("حذف_كلمة_ممنوعة")) {
    if (!isAdmin) return m.reply("🛡️ إدارة الكلمات الممنوعة متاح لمشرفي المجموعة فقط.");
    const res = removeCustomBadWord(m.chat, arg);
    if (!res.ok) return m.reply(`❌ ${res.error}`);
    return m.reply(`🗑️ تمت إزالة الكلمة من قائمة الممنوعات (المتبقي: *${res.remaining}*).`);
  }

  if (cmd === normalizeArabic("الكلمات_الممنوعة")) {
    if (!isAdmin) return m.reply("🛡️ عرض قائمة الكلمات الممنوعة المخصصة متاح للمشرفين فقط.");
    const list = listCustomBadWords(m.chat);
    if (!list.length) return m.reply("📭 لا توجد كلمات ممنوعة مخصصة في هذه المجموعة بعد. أضف كلمة عبر *.اضف_كلمة_ممنوعة <كلمة>*.");
    return m.reply(
      `🛡️ *الكلمات الممنوعة المخصصة (${list.length}):*\n` +
      list.map((e, i) => `${i + 1}. \`${e.word}\` — *${e.level}*`).join("\n") +
      `\n> لتغيير مستوى كلمة: *.مستوى_كلمة_ممنوعة <كلمة> <خفيف|متوسط|شديد>*`
    );
  }

  // ── 5) جدولة رسائل المجموعة ──
  if (cmd === normalizeArabic("جدولة_رسالة")) {
    if (!isAdmin) return m.reply("🛡️ جدولة رسائل المجموعة متاحة لمشرفي المجموعة فقط.");
    const [dur, ...rest] = arg.split("|");
    const body = rest.join("|").trim();
    const res = createScheduledMessage(m.chat, m.sender, dur, body, conn);
    if (!res.ok) return m.reply(`❌ ${res.error}`);
    return m.reply(`⏰ تم جدولة الرسالة بعد *${res.record.label}* بنجاح (محفوظة وتعمل حتى بعد إعادة التشغيل).`);
  }

  if (cmd === normalizeArabic("الرسائل_المجدولة")) {
    if (!isAdmin) return m.reply("🛡️ عرض الرسائل المجدولة متاح لمشرفي المجموعة فقط.");
    const items = listScheduledMessages(m.chat);
    if (!items.length) return m.reply("📭 لا توجد رسائل مجدولة لهذه المجموعة حالياً.");
    const lines = items.map((r, i) => {
      const mins = Math.max(1, Math.ceil((r.sendAt - Date.now()) / 60000));
      return `┃ *${i + 1}.* بعد ~${mins}د — ${r.text.slice(0, 50)}`;
    });
    return m.reply([
      `╭─┈─┈─⟞ ⏰ الرسائل المجدولة (${items.length}) ⟝─┈─┈─╮`,
      ...lines,
      `╰─┈─┈─⟞ ⚔️ ⟝─┈─┈─╯`,
      `> للحذف: *.حذف_جدولة <رقم>*`,
    ].join("\n"));
  }

  if (cmd === normalizeArabic("حذف_جدولة")) {
    if (!isAdmin) return m.reply("🛡️ حذف الرسائل المجدولة متاح لمشرفي المجموعة فقط.");
    const res = deleteScheduledMessage(m.chat, arg);
    if (!res.ok) return m.reply(`❌ ${res.error}`);
    return m.reply("🗑️ تم إلغاء الرسالة المجدولة بنجاح.");
  }

  // ── 6) منشن المشرفين فقط (مستلهم من Senku XMD tagadmin) ──
  if (cmd === normalizeArabic("منشن_مشرفين")) {
    try {
      const meta = await conn.groupMetadata(m.chat);
      const admins = (meta?.participants || []).filter((p) => p.admin).map((p) => p.id);
      if (!admins.length) return m.reply("📭 لم يتم العثور على مشرفين في هذه المجموعة.");
      const note = arg ? `📢 *الرسالة:* ${arg}\n\n` : "";
      const list = admins.map((a, i) => `┃ ${i + 1}. 👑 @${a.split("@")[0]}`).join("\n");
      return await conn.sendMessage(
        m.chat,
        {
          text: `${note}╭─┈─┈─⟞ 👑 مشرفو المجموعة (${admins.length}) ⟝─┈─┈─╮\n${list}\n╰─┈─┈─⟞ ⚔️ ⟝─┈─┈─╯`,
          mentions: admins,
        },
        { quoted: m }
      );
    } catch {
      return m.reply("❌ تعذّر جلب قائمة مشرفي المجموعة.");
    }
  }
};

handler.command = [
  "حفظ_ملاحظة", "ملاحظة", "الملاحظات", "حذف_ملاحظة",
  "اضف_رد", "الردود", "حذف_رد",
  "استطلاع", "تصويت_استطلاع", "نتيجة_استطلاع", "اغلاق_استطلاع",
  "اضف_كلمة_ممنوعة", "حذف_كلمة_ممنوعة", "الكلمات_الممنوعة", "مستوى_كلمة_ممنوعة",
  "جدولة_رسالة", "الرسائل_المجدولة", "حذف_جدولة",
  "منشن_مشرفين",
];
handler.usage = [
  "حفظ_ملاحظة <اسم> | <محتوى>",
  "ملاحظة <اسم>",
  "الملاحظات",
  "حذف_ملاحظة <اسم>",
  "اضف_رد <كلمة> | <الرد>",
  "الردود",
  "حذف_رد <كلمة>",
  "استطلاع <سؤال> | <خيار1> | <خيار2>",
  "تصويت_استطلاع <رقم>",
  "نتيجة_استطلاع",
  "اغلاق_استطلاع",
  "اضف_كلمة_ممنوعة <كلمة> [خفيف|متوسط|شديد]",
  "حذف_كلمة_ممنوعة <كلمة>",
  "الكلمات_الممنوعة",
  "مستوى_كلمة_ممنوعة <كلمة> <خفيف|متوسط|شديد>",
  "جدولة_رسالة <مدة> | <الرسالة>",
  "الرسائل_المجدولة",
  "حذف_جدولة <رقم>",
  "منشن_مشرفين [رسالة]",
];
handler.category = "group";
handler.group = true;
handler.desc = "أدوات إدارة المجموعة: الملاحظات، الردود التلقائية، الاستطلاعات، الكلمات الممنوعة، الجدولة، ومنشن المشرفين";
export default handler;
