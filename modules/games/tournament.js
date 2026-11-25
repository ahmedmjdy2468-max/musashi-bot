/**
 * 🔱 MUSASHI BOT · modules/games/tournament.js
 * أوامر بطولة المجموعة (.بطولة انشاء | انضمام | بدء | فوز @عضو | حالة | الغاء)
 */
import { IDENTITY } from "../../core/theme.js";
import { normalizeArabic } from "../../core/normalizeArabic.js";
import { formatRewardBadges } from "../../core/samurai.js";
import {
  getActiveTournament,
  createTournament,
  joinTournament,
  startTournament,
  recordTournamentMatchWin,
  cancelTournament,
} from "../../core/tournaments.js";

function renderBracket(t) {
  const matchLines = (t.matches || []).map((mt, i) => {
    const p1 = `@${mt.p1.split("@")[0]}`;
    const p2 = mt.p2 ? `@${mt.p2.split("@")[0]}` : "تأهل تلقائي";
    const status = mt.winner ? `✅ الفائز: @${mt.winner.split("@")[0]}` : "⏳ جارية";
    return `┃ *${i + 1}.* ${p1} ⚔️ ${p2} — ${status}`;
  });
  const mentions = [...new Set((t.matches || []).flatMap((mt) => [mt.p1, mt.p2, mt.winner]).filter(Boolean))];
  return {
    text: [
      `╭─┈─┈─⟞ 🏆 ${t.title} — الجولة ${t.round} ⟝─┈─┈─╮`,
      ...matchLines,
      `╰─┈─┈─⟞ ⚔️ ⟝─┈─┈─╯`,
      `> لتسجيل فائز مباراة (المشرف/المنشئ): *.بطولة فوز @الفائز*`,
    ].join("\n"),
    mentions,
  };
}

const handler = async (m, { conn, args = [] }) => {
  if (!m.isGroup) return m.reply("🏆 نظام البطولات يعمل داخل المجموعات فقط.");
  const sub = normalizeArabic(args[0] || "");
  const rest = args.slice(1).join(" ").trim();
  const isAdmin = Boolean(m.isAdmin || m.isOwner);

  if (!sub || sub === normalizeArabic("حالة")) {
    const t = getActiveTournament(m.chat);
    if (!t) {
      return m.reply([
        `╭─┈─┈─⟞ 🏆 نظام بطولات المجموعة ⟝─┈─┈─╮`,
        `┃ • *.بطولة انشاء <الاسم>* — فتح بطولة جديدة`,
        `┃ • *.بطولة انضمام* — التسجيل في البطولة`,
        `┃ • *.بطولة بدء* — قرعة المواجهات وبدء الجولة`,
        `┃ • *.بطولة فوز @عضو* — تسجيل فائز مباراة (للمشرف)`,
        `┃ • *.بطولة الغاء* — إلغاء البطولة`,
        `╰─┈─┈─⟞ ⚔️ ⟝─┈─┈─╯`,
      ].join("\n"));
    }
    if (t.status === "open") {
      return conn.sendMessage(
        m.chat,
        {
          text: `🏆 *${t.title}* (باب التسجيل مفتوح)\n👥 المسجلون (${t.players.length}): ${t.players.map((p) => `@${p.split("@")[0]}`).join(" · ")}\n> للانضمام: *.بطولة انضمام* · للبدء: *.بطولة بدء*`,
          mentions: t.players,
        },
        { quoted: m }
      );
    }
    if (t.status === "running") {
      const b = renderBracket(t);
      return conn.sendMessage(m.chat, b, { quoted: m });
    }
    return conn.sendMessage(
      m.chat,
      {
        text: `🥇 انتهت بطولة *${t.title}* بتتويج البطل @${t.champion.split("@")[0]}!`,
        mentions: [t.champion],
      },
      { quoted: m }
    );
  }

  if (sub === normalizeArabic("انشاء")) {
    const res = createTournament(m.chat, m.sender, rest || "بطولة دوجو موساشي");
    if (!res.ok) return m.reply(res.error);
    return m.reply(`🏆 تم فتح بطولة *${res.tournament.title}*!\n📥 على الأعضاء كتابة *.بطولة انضمام* ثم *.بطولة بدء* لبدء المواجهات.`);
  }

  if (sub === normalizeArabic("انضمام")) {
    const res = joinTournament(m.chat, m.sender);
    if (!res.ok) return m.reply(res.error);
    return m.reply(`✅ تم تسجيلك في بطولة *${res.tournament.title}*! عدد المشاركين الآن: *${res.tournament.players.length}*.`);
  }

  if (sub === normalizeArabic("بدء") || sub === normalizeArabic("ابدا")) {
    const cur = getActiveTournament(m.chat);
    if (cur && cur.creator !== m.sender && !isAdmin) {
      return m.reply("🛡️ بدء البطولة متاح لمنشئها أو مشرفي المجموعة فقط.");
    }
    const res = startTournament(m.chat);
    if (!res.ok) return m.reply(res.error);
    const b = renderBracket(res.tournament);
    return conn.sendMessage(m.chat, b, { quoted: m });
  }

  if (sub === normalizeArabic("فوز")) {
    const cur = getActiveTournament(m.chat);
    if (!cur) return m.reply("❌ لا توجد بطولة نشطة.");
    if (cur.creator !== m.sender && !isAdmin) {
      return m.reply("🛡️ تسجيل نتائج البطولة متاح لمنشئ البطولة أو مشرفي المجموعة فقط.");
    }
    const target = m.mentionedJid?.[0] || m.quoted?.sender;
    if (!target) return m.reply("🎯 منشن الفائز بالمباراة: *.بطولة فوز @عضو*");
    const res = recordTournamentMatchWin(m.chat, target);
    if (!res.ok) return m.reply(res.error);

    if (res.finished) {
      return conn.sendMessage(
        m.chat,
        {
          text: [
            `╭─┈─┈─⟞ 🥇 بطل ${res.tournament.title}! ⟝─┈─┈─╮`,
            `┃ 👑 البطل المتوّج: @${res.champion.split("@")[0]}`,
            `┃ 🎁 الجائزة: +${res.champGrant.xpAdded} XP · 🍪 +${res.champGrant.cookiesAdded} كوكيز${formatRewardBadges(res.champGrant)}`,
            `┃ 🏅 تم فتح إنجاز *بطل الدوجو 🥇*!`,
            `╰─┈─┈─⟞ ⚔️ ⟝─┈─┈─╯`,
            `> *${IDENTITY.signature}*`,
          ].join("\n"),
          mentions: [res.champion],
        },
        { quoted: m }
      );
    }

    if (res.advanced) {
      const b = renderBracket(res.tournament);
      return conn.sendMessage(m.chat, { text: `🔥 *تقدمت البطولة للجولة ${res.tournament.round}!*\n\n${b.text}`, mentions: b.mentions }, { quoted: m });
    }

    return conn.sendMessage(
      m.chat,
      { text: `✅ تم تسجيل فوز @${target.split("@")[0]} في مباراته! اعرض الباقي عبر *.بطولة حالة*.`, mentions: [target] },
      { quoted: m }
    );
  }

  if (sub === normalizeArabic("الغاء") || sub === normalizeArabic("حذف")) {
    const cur = getActiveTournament(m.chat);
    if (cur && cur.creator !== m.sender && !isAdmin) {
      return m.reply("🛡️ إلغاء البطولة متاح لمنشئها أو مشرفي المجموعة فقط.");
    }
    const res = cancelTournament(m.chat);
    if (!res.ok) return m.reply(res.error);
    return m.reply("🗑️ تم إلغاء البطولة.");
  }

  return m.reply("💡 استخدم: *.بطولة انشاء | انضمام | بدء | فوز @عضو | حالة | الغاء*");
};

handler.command = ["بطولة"];
handler.usage = ["بطولة [انشاء|انضمام|بدء|فوز|حالة|الغاء]"];
handler.category = "games";
handler.group = true;
handler.desc = "نظام بطولات المجموعة المنظمة المحفوظ في قاعدة البيانات مع جوائز وإنجاز بطل الدوجو";
export default handler;
