/**
 * 🔱 MUSASHI BOT · modules/samurai/samurai.js
 * أوامر نظام الساموراي والعشائر والإنجازات وحرب العشائر.
 */
import { IDENTITY, getThemeImage, createAdReplyContext } from "../../core/theme.js";
import { isInstanceOwner, isDeveloper } from "../../core/config.js";
import { assertFeatureOrReply } from "../../core/features.js";
import { normalizeArabic } from "../../core/normalizeArabic.js";
import { renderProfileCard, renderLeaderboardCard } from "../../core/design/cards.js";
import { getGroupNickname } from "../../core/groupNicknames.js";
import {
  SAMURAI_RANKS,
  ACHIEVEMENTS,
  CLAN_CREATE_COST,
  CLAN_MIN_LEVEL,
  CLAN_MIN_WINS,
  registerSamurai,
  createClan,
  joinClan,
  leaveClan,
  getUserClan,
  listClans,
  competeClanWar,
  getSamuraiRankings,
  getSamuraiProfile,
} from "../../core/samurai.js";
import { recordQuestProgress } from "../../core/quests.js";

function formatDate(ts) {
  if (!ts) return "اليوم";
  try {
    return new Date(ts).toLocaleDateString("ar-EG", { year: "numeric", month: "2-digit", day: "2-digit" });
  } catch {
    return new Date(ts).toISOString().slice(0, 10);
  }
}

const handler = async (m, { conn, bot, command, text = "" }) => {
  const gate = assertFeatureOrReply("samurai", m);
  if (gate !== true) return m.reply(gate);

  const cmd = normalizeArabic(command || "");
  const arg = String(text || "").trim();
  const pushName = m.pushName || m.sender.split("@")[0];
  const img = getThemeImage(bot);

  // 1) .ساموراي / .ساموري — تسجيل وعرض بطاقة الساموراي
  if ([normalizeArabic("ساموراي"), normalizeArabic("ساموري")].includes(cmd)) {
    const reg = await registerSamurai(m.sender, pushName);
    if (!reg.ok) return m.reply(`❌ ${reg.error}`);
    recordQuestProgress(m.sender, "login", 1);

    const sam = getSamuraiProfile(m.sender);
    const nick = m.isGroup ? getGroupNickname(m.chat, m.sender)?.nickname || "" : "";
    const regDate = formatDate(sam.registeredAt);
    let avatar = null;
    try {
      avatar = await conn.profilePictureUrl?.(m.sender, "image");
    } catch {}

    const headerNotice = reg.alreadyRegistered
      ? "⚔️ *بطاقة الساموراي الخاصة بك*"
      : `🎉 *تم تسجيلك رسمياً في نظام الساموراي!*\n🎁 مكافأة القسم: *+${reg.bonusXp} XP* و *+${reg.bonusCookies} كوكيز*`;

    const caption = [
      headerNotice,
      ``,
      `╭─┈─┈─⟞ ⛩️ سجل الساموراي ⟝─┈─┈─╮`,
      `┃ 👤 المحارب: *${pushName}*`,
      `┃ 🏅 الرتبة: *${sam.rankName}* (Lv.${sam.level})`,
      `┃ ⭐ الخبرة: *${sam.xp}* / ${sam.nextXp} XP`,
      `┃ 🍪 الكوكيز: *${sam.cookies}*`,
      `┃ 🏯 العشيرة: *${sam.clanName}*`,
      `┃ 🎴 الشخصية المفضلة: *${sam.favoriteCharacter}*`,
      `┃ ⚔️ المبارزات: *${sam.wins}* فوز / ${sam.losses} خسارة`,
      `┃ 🏆 الإنجازات: *${sam.achievementsCount}/${Object.keys(ACHIEVEMENTS).length}*`,
      `┃ 📆 تاريخ التسجيل: ${regDate}`,
      `╰─┈─┈─⟞ ⚔️ ⟝─┈─┈─╯`,
      `> *${IDENTITY.signature}*`,
    ].join("\n");

    const png = await renderProfileCard({
      name: pushName,
      rank: sam.rankName,
      level: sam.level,
      xp: sam.xp,
      nextXp: sam.nextXp,
      cookies: sam.cookies,
      nickname: nick || pushName,
      status: "محارب الساموراي",
      avatar: avatar || img,
      clanName: sam.clanName,
      favoriteCharacter: sam.favoriteCharacter,
      wins: sam.wins,
      achievementsCount: sam.achievementsCount,
      registeredDate: regDate,
    }).catch(() => null);

    if (png) {
      return conn.sendMessage(
        m.chat,
        { image: png, caption, contextInfo: createAdReplyContext(m.sender, { bot, img }) },
        { quoted: m }
      );
    }
    return m.reply(caption);
  }

  // 2) .انشاء_عشيرة <اسم>
  if (cmd === normalizeArabic("انشاء_عشيرة")) {
    const isOwnerUser = Boolean(
      m.isOwner || isInstanceOwner(m.sender, { bot, conn }) || isDeveloper(m.sender)
    );
    if (!arg) {
      return m.reply([
        `🏯 *تأسيس عشيرة ساموراي (للمحاربين النخبة فقط)*`,
        `الاستخدام: *.انشاء_عشيرة <اسم العشيرة>*`,
        ``,
        `📌 *شروط التأسيس:*`,
        `• المستوى: *Lv.${CLAN_MIN_LEVEL}* فأعلى`,
        `• انتصارات المبارزات: *${CLAN_MIN_WINS}* انتصارات على الأقل`,
        `• التكلفة: *${CLAN_CREATE_COST}* كوكيز`,
        `• فاصل 7 أيام بين تأسيس عشيرة وأخرى`,
        ``,
        `💡 يمكنك الانضمام لعشيرة قائمة مجاناً عبر *.العشائر* ثم *.انضمام_عشيرة <الاسم>*.`,
      ].join("\n"));
    }
    const res = await createClan(m.sender, arg, { isOwner: isOwnerUser });
    if (!res.ok) return m.reply(res.error);
    return conn.sendMessage(
      m.chat,
      {
        text: [
          `🏯 *تم تأسيس عشيرة الساموراي بنجاح!*`,
          `┃ 🚩 الاسم: *${res.clan.name}*`,
          `┃ 👑 القائد: @${m.sender.split("@")[0]}`,
          `┃ 🍪 الرصيد المتبقي: *${res.remainingCookies}* كوكيز`,
          `> يمكن لبقية الأعضاء الانضمام عبر: *.انضمام_عشيرة ${res.clan.name}*`,
        ].join("\n"),
        mentions: [m.sender],
      },
      { quoted: m }
    );
  }

  // 3) .انضمام_عشيرة <اسم>
  if (cmd === normalizeArabic("انضمام_عشيرة")) {
    if (!arg) return m.reply("🚩 اكتب اسم العشيرة التي تريد الانضمام إليها.\nمثال: *.انضمام_عشيرة عشيرة الفجر* · لعرض العشائر: *.العشائر*");
    const res = await joinClan(m.sender, arg);
    if (!res.ok) return m.reply(`❌ ${res.error}`);
    return m.reply(`🚩 أهلاً بك في عشيرة *${res.clan.name}*! عدد الأعضاء الآن: *${res.clan.members.length}*.\n> شارك في منافسات عشيرتك عبر *.حرب_العشائر*`);
  }

  // 4) .مغادرة_عشيرة
  if (cmd === normalizeArabic("مغادرة_عشيرة")) {
    const res = await leaveClan(m.sender);
    if (!res.ok) return m.reply(`❌ ${res.error}`);
    let extra = "";
    if (res.disbanded) extra = "\n⚠️ تم حلّ العشيرة لعدم بقاء أي أعضاء فيها.";
    else if (res.newLeader) extra = `\n👑 تم نقل القيادة تلقائياً إلى @${res.newLeader.split("@")[0]}.`;
    return conn.sendMessage(
      m.chat,
      {
        text: `✅ غادرت عشيرة *${res.clanName}* بنجاح.${extra}`,
        mentions: res.newLeader ? [res.newLeader] : [],
      },
      { quoted: m }
    );
  }

  // 5) .عشيرتي
  if (cmd === normalizeArabic("عشيرتي")) {
    const clan = getUserClan(m.sender);
    if (!clan) {
      return m.reply("🏯 لست منضماً لأي عشيرة حالياً.\n• لعرض العشائر: *.العشائر*\n• للانضمام: *.انضمام_عشيرة <الاسم>*\n• لتأسيس عشيرة: *.انشاء_عشيرة <الاسم>*");
    }
    const membersList = (clan.members || [])
      .slice(0, 15)
      .map((jid, i) => `${i + 1}. @${jid.split("@")[0]}${jid === clan.leader ? " 👑" : ""}`)
      .join("\n");
    return conn.sendMessage(
      m.chat,
      {
        text: [
          `╭─┈─┈─⟞ 🏯 عشيرة ${clan.name} ⟝─┈─┈─╮`,
          `┃ 👑 القائد: @${clan.leader.split("@")[0]}`,
          `┃ 👥 الأعضاء: *${clan.members.length}*`,
          `┃ 🏆 نقاط المنافسة: *${clan.points || 0}*`,
          `┃ ⭐ خبرة العشيرة: *${clan.xp || 0} XP*`,
          `┃ ⚔️ المعارك المنجزة: *${clan.wars || 0}*`,
          `╰─┈─┈─⟞ الأعضاء ⟝─┈─┈─╯`,
          membersList,
          ``,
          `> قاتل لرفع ترتيب عشيرتك بالأمر: *.حرب_العشائر*`,
        ].join("\n"),
        mentions: clan.members.slice(0, 15),
      },
      { quoted: m }
    );
  }

  // 6) .العشائر — لوحة ترتيب العشائر
  if (cmd === normalizeArabic("العشائر")) {
    const clans = listClans();
    if (!clans.length) {
      return m.reply(`🏯 لا توجد عشائر بعد! كن أول مؤسس عبر *.انشاء_عشيرة <اسم>* (التكلفة ${CLAN_CREATE_COST} كوكيز).`);
    }
    const top = clans.slice(0, 10);
    const lines = top.map(
      (c, i) => `*${i + 1}.* 🏯 *${c.name}* — 🏆 ${c.points || 0} نقطة | ⭐ ${c.xp || 0} XP | 👥 ${c.members?.length || 0}`
    );
    const caption = `🏆 *لوحة ترتيب عشائر الساموراي*\n\n${lines.join("\n")}\n\n> للانضمام: *.انضمام_عشيرة <الاسم>*\n> *${IDENTITY.signature}*`;
    const png = await renderLeaderboardCard({
      title: "ترتيب عشائر الساموراي",
      subtitle: "أقوى العشائر نقاطاً وخبرة في MUSASHI BOT",
      entries: top.slice(0, 5).map((c, i) => ({
        rank: i + 1,
        name: c.name,
        score: `${c.points || 0} نقطة`,
      })),
    }).catch(() => null);

    if (png) {
      return conn.sendMessage(m.chat, { image: png, caption }, { quoted: m });
    }
    return m.reply(caption);
  }

  // 7) .حرب_العشائر
  if (cmd === normalizeArabic("حرب_العشائر")) {
    const res = await competeClanWar(m.sender);
    if (!res.ok) return m.reply(res.error);
    recordQuestProgress(m.sender, "clan_war", 1);
    return m.reply([
      `⚔️ *منافسة وحرب العشائر!*`,
      `╭─┈─┈─⟞ 🏯 ${res.clan.name} ⟝─┈─┈─╮`,
      `┃ 🔥 نقاط أُضيفت لعشيرتك: *+${res.pointsGained}*`,
      `┃ 🏆 إجمالي نقاط العشيرة: *${res.clan.points}*`,
      `┃ ⭐ مكافأتك: *+${res.xpAdded} XP* و *+${res.cookiesAdded} كوكيز*`,
      ...(res.leveledUp ? [`┃ 🎉 *ترقية!* رتبتك الآن: *${res.rank.name}*`] : []),
      `╰─┈─┈─⟞ ⚔️ ⟝─┈─┈─╯`,
      `> *${IDENTITY.signature}*`,
    ].join("\n"));
  }

  // 8) .رتبة_الساموراي
  if (cmd === normalizeArabic("رتبة_الساموراي")) {
    const sam = getSamuraiProfile(m.sender);
    const ladder = SAMURAI_RANKS.map((r) => {
      const mark = r.level === sam.level ? " 👈 *رتبتك الحالية*" : r.level < sam.level ? " ✅" : "";
      return `${r.level}. ${r.name} (${r.min} XP)${mark}`;
    }).join("\n");
    return m.reply(`⛩️ *سُلّم رتب الساموراي*\n\n${ladder}\n\n> خبرتك الحالية: *${sam.xp} XP*`);
  }

  // 9) .انجازاتي
  if (cmd === normalizeArabic("انجازاتي")) {
    const sam = getSamuraiProfile(m.sender);
    const owned = new Set(sam.achievements);
    const lines = Object.entries(ACHIEVEMENTS).map(([key, a]) => {
      const done = owned.has(key);
      return `${done ? "✅" : "🔒"} ${a.icon} *${a.title}*\n   > ${a.desc}`;
    });
    return m.reply(
      `🏆 *سجل إنجازاتك (${owned.size}/${Object.keys(ACHIEVEMENTS).length})*\n\n${lines.join("\n")}\n\n> *${IDENTITY.signature}*`
    );
  }

  // 10) .ترتيب_الساموراي
  if (cmd === normalizeArabic("ترتيب_الساموراي")) {
    const top = getSamuraiRankings(10);
    if (!top.length) return m.reply("📊 لا يوجد محاربون مسجلون بعد — ابدأ بالأمر *.ساموراي*!");
    const lines = top.map(
      (u, i) => `*${i + 1}.* @${u.jid.split("@")[0]} — ${u.rankName} | ⭐ ${u.xp} XP${u.clanName ? ` | 🏯 ${u.clanName}` : ""}`
    );
    const caption = `🏆 *لوحة ترتيب محاربي الساموراي*\n\n${lines.join("\n")}\n\n> *${IDENTITY.signature}*`;
    const png = await renderLeaderboardCard({
      title: "لوحة شرف الساموراي",
      subtitle: "أعلى المحاربين خبرةً ورتبةً في البوت",
      entries: top.slice(0, 5).map((u, i) => ({
        rank: i + 1,
        name: u.name,
        score: `${u.xp} XP`,
      })),
    }).catch(() => null);

    if (png) {
      return conn.sendMessage(
        m.chat,
        { image: png, caption, mentions: top.map((u) => u.jid) },
        { quoted: m }
      );
    }
    return conn.sendMessage(
      m.chat,
      { text: caption, mentions: top.map((u) => u.jid) },
      { quoted: m }
    );
  }
};

handler.command = [
  "ساموراي",
  "ساموري",
  "عشيرتي",
  "انشاء_عشيرة",
  "انضمام_عشيرة",
  "مغادرة_عشيرة",
  "العشائر",
  "حرب_العشائر",
  "رتبة_الساموراي",
  "انجازاتي",
  "ترتيب_الساموراي",
];
handler.usage = [
  "ساموراي",
  "عشيرتي",
  "انشاء_عشيرة <اسم>",
  "انضمام_عشيرة <اسم>",
  "مغادرة_عشيرة",
  "العشائر",
  "حرب_العشائر",
  "رتبة_الساموراي",
  "انجازاتي",
  "ترتيب_الساموراي",
];
handler.category = "samurai";
handler.desc = "نظام الساموراي والعشائر: التسجيل، إنشاء العشائر، حرب العشائر، الرتب، الإنجازات، ولوحة الترتيب";

export default handler;
