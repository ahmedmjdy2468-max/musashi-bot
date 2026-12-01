/**
 * ⛩️ MUSASHI BOT · modules/samurai/samuraiV2.js
 * تطوير قسم الساموراي والعشائر (نمط Toki بحقوق AHMED MAGDI):
 * - .تدريب          → جلسة تدريب يومية للساموراي (كل ساعتين) بـ XP وكوكيز
 * - .تبرع_عشيرة <مبلغ> → تبرع بالكوكيز لخزنة عشيرتك (نقاط + مكافأة ولاء)
 * - .ترقية_عشيرة     → قائد العشيرة فقط: ترقية مستوى العشيرة من الخزنة (رفع مكافأة الحرب)
 * - .شاراتي          → عرض كل شارات/إنجازات الساموراي (المفتوحة والمغلقة)
 * - .سجل_الحرب       → سجل آخر معارك عشيرتك ونقاطها
 * مستقل تماماً عن أوامر العشائر الحالية — لا تداخل مع أي نظام آخر.
 */
import { IDENTITY } from "../../core/theme.js";
import { checkGroupScopeForFeature } from "../../core/groupRoles.js";
import { normalizeArabic } from "../../core/normalizeArabic.js";
import { MENU_BORDER, circled, creditLine } from "../../core/menuStyle.js";
import {
  ACHIEVEMENTS,
  ensureUserRecord,
  getUserClan,
  grantReward,
  syncUserRank,
} from "../../core/samurai.js";

const TRAIN_COOLDOWN_MS = 2 * 60 * 60 * 1000;
const CLAN_MAX_LEVEL = 5;
const CLAN_UPGRADE_BASE_COST = 5000;
const MIN_DONATION = 50;

const TRAIN_SCENARIOS = [
  { icon: "🗡️", text: "قطعت خصلة شعر معلّقة في الهواء دون أن تُخطئ — إتقان مطلق" },
  { icon: "🌊", text: "تمرّنت على شلال جليدي حتى وُازن نفسك ضد التيار" },
  { icon: "🪵", text: "قطعت جذع بلوط ضخم بضربة واحدة نظيفة" },
  { icon: "🏹", text: "تفاديت وابل سهام ترابية بلمسة توجي القاتلة" },
  { icon: "🗻", text: "صعدت قمة جبل تحت العاصفة ودفعت عنك ثلاثة هاربين" },
  { icon: "🥷", text: "أعدت تركيز طاقتك بأسرار الكاتانا ووصلت لتركيز أعمق" },
  { icon: "🔥", text: "أشعلت موقد التدريب بروح الساموراي وخرجت أقوى" },
  { icon: "🌙", text: "درّبت تحت قمر الساموراي حتى اتحدت أنفاسك مع النصل" },
];

function formatRemaining(ms) {
  const total = Math.max(0, Math.ceil(ms / 60000));
  const hours = Math.floor(total / 60);
  const mins = total % 60;
  if (hours > 0) return `${hours} ساعة و ${mins} دقيقة`;
  return `${mins} دقيقة`;
}

function xpBar(xp, maxXp) {
  const fill = Math.round((Math.min(xp, maxXp) / Math.max(1, maxXp)) * 10);
  return `${"🟩".repeat(fill)}${"⬜".repeat(10 - fill)}`;
}

function usageBox(title, rows) {
  return [
    MENU_BORDER,
    `┃⌯⛩️︙ 〘 ${title} 〙`,
    MENU_BORDER,
    ...rows,
    MENU_BORDER,
    `> *${IDENTITY.signature}*`,
    `> ${creditLine()}`,
  ].join("\n");
}

const handler = async (m, { bot, command, text = "" }) => {
  const scopeCheck = checkGroupScopeForFeature("samurai", m, bot);
  if (!scopeCheck.allowed) return m.reply(scopeCheck.message);

  const cmd = normalizeArabic(String(command || ""));
  const now = Date.now();
  const pushName = m.pushName || m.sender.split("@")[0];

  // 0) .تدريب — جلسة تدريب الساموراي
  if (cmd === normalizeArabic("تدريب")) {
    const user = ensureUserRecord(m.sender, pushName);
    if (!user) return m.reply("❌ تعذّر تحديد حسابك.");
    if (!user.samurai.registered) {
      return m.reply("⛩️ سجّل أولاً في الساموراي: *.ساموراي*");
    }
    const last = Number(user.samurai.lastTrainAt || 0);
    const remainingMs = last + TRAIN_COOLDOWN_MS - now;
    if (remainingMs > 0) {
      return m.reply(
        usageBox("جـلـسـة الـتـدريـب", [
          `> 💤 استهلكت جلسة تدريبك مؤخراً — العضلات تحتاج راحة!`,
          `> ⏳ *التدريب القادم بعد:* ${formatRemaining(remainingMs)}`,
          `> 💡 في هذه الأثناء: *.حرب_العشائر* · *.مبارزة @عضو* · *.مهامي*`,
        ])
      );
    }
    const scenario = TRAIN_SCENARIOS[Math.floor(Math.random() * TRAIN_SCENARIOS.length)];
    const xp = 90 + Math.floor(Math.random() * 70);
    const cookies = 25 + Math.floor(Math.random() * 50);
    user.samurai.lastTrainAt = now;
    const grant = grantReward(m.sender, {
      xp,
      cookies,
      source: "training",
      eventId: `train:${m.sender}:${now}`,
      now,
    });
    const rank = grant.rank || syncUserRank(user);
    return m.reply(
      usageBox("جـلـسـة الـتـدريـب", [
        `> ${scenario.icon} ${scenario.text}`,
        "",
        `> 🎁 *المكافآت:* +${grant.xpAdded} XP · +${grant.cookiesAdded} 🍪${formatRewardBadgesSafe(grant)}`,
        `> ⛩️ *الرتبة:* ${rank.title} · المستوى *Lv.${rank.level}*`,
        `> 📊 ${xpBar(Number(rank.xp || 0), Number(rank.nextLevelXp || rank.level * 500 || 500))}`,
        `> ⏳ الجلسة القادمة بعد ساعتين`,
      ])
    );
  }

  // 1) .تبرع_عشيرة <مبلغ>
  if (cmd === normalizeArabic("تبرع_عشيرة") || cmd === normalizeArabic("تبرع")) {
    const clan = getUserClan(m.sender);
    if (!clan) {
      return m.reply("🏯 لست منضمّاً لعشيرة! انضم عبر *.انضمام_عشيرة* أو أسّس واحدة عبر *.انشاء_عشيرة*.");
    }
    const amount = Math.floor(Number(String(text || "").replace(/[^\d]/g, "")));
    if (!amount || amount < MIN_DONATION) {
      return m.reply(
        usageBox("تـبـريـع لـلـعـشـيـرة", [
          `> ✍️ *الاستخدام:* .تبرع_عشيرة <المبلغ>`,
          `> 💰 الحد الأدنى: *${MIN_DONATION}* كوكيز`,
          `> 📊 خزنة *${clan.name}* الحالية: *${Number(clan.treasury || 0)}* 🍪`,
          `> 💡 كل تبرع يرفع نقاط العشيرة في حرب العشائر!`,
        ])
      );
    }
    const user = ensureUserRecord(m.sender, pushName);
    if (!user) return m.reply("❌ تعذّر تحديد حسابك.");
    const balance = Number(user.cookies || 0);
    if (balance < amount) {
      return m.reply(`🍪 رصيدك غير كافٍ! رصيدك: *${balance}* كوكيز · المطلوب: *${amount}*.`);
    }
    user.cookies = balance - amount;
    clan.treasury = (Number(clan.treasury) || 0) + amount;
    clan.points = (Number(clan.points) || 0) + Math.floor(amount / 100);
    clan.topDonor ??= { jid: null, name: "", total: 0 };
    if (amount > Number(clan.topDonor.total || 0)) {
      clan.topDonor = { jid: m.sender, name: pushName, total: amount };
    }
    const grant = grantReward(m.sender, {
      xp: Math.min(150, Math.floor(amount / 40)),
      cookies: 0,
      source: "clan_donation",
      eventId: `donate:${m.sender}:${now}`,
      now,
    });
    global.db?.touch?.();
    return m.reply(
      usageBox("تـم الـتـبـريـع!", [
        `> 🏯 *العشيرة:* ${clan.name}`,
        `> 💰 *تبرعك:* ${amount} 🍪`,
        `> 🏦 *الخزنة الآن:* ${Number(clan.treasury)} 🍪`,
        `> 📈 *نقاط العشيرة:* ${Number(clan.points)} (+${Math.floor(amount / 100)})`,
        `> 🎁 *مكافأة الولاء:* +${grant.xpAdded} XP${formatRewardBadgesSafe(grant)}`,
        `> 👑 *أكبر متبرع:* ${clan.topDonor.name} (${clan.topDonor.total} 🍪)`,
      ])
    );
  }

  // 2) .ترقية_عشيرة — قائد العشيرة فقط
  if (cmd === normalizeArabic("ترقية_عشيرة")) {
    const clan = getUserClan(m.sender);
    if (!clan) {
      return m.reply("🏯 لست منضمّاً لعشيرة! انضم عبر *.انضمام_عشيرة* أولاً.");
    }
    if (clan.leader !== m.sender) {
      return m.reply(`👑 الترقية لقائد العشيرة فقط — القائد الحالي: @${String(clan.leader || "").split("@")[0]}`, { mentions: [clan.leader].filter(Boolean) });
    }
    clan.level = Math.max(1, Number(clan.level || 1));
    if (clan.level >= CLAN_MAX_LEVEL) {
      return m.reply(`🏆 عشيرة *${clan.name}* وصلت للحد الأقصى (مستوى ${CLAN_MAX_LEVEL})!`);
    }
    const cost = clan.level * CLAN_UPGRADE_BASE_COST;
    clan.treasury ??= 0;
    if (Number(clan.treasury) < cost) {
      return m.reply(
        usageBox("تـرقـيـة الـعـشـيـرة", [
          `> 🏯 *العشيرة:* ${clan.name} · المستوى *${clan.level}/${CLAN_MAX_LEVEL}*`,
          `> 💰 *تكلفة الترقية:* ${cost} 🍪 من الخزنة`,
          `> 🏦 *الخزنة الآن:* ${Number(clan.treasury)} 🍪`,
          `> 💡 نوّع الخزنة: *.تبرع_عشيرة <المبلغ>*`,
        ])
      );
    }
    clan.treasury = Number(clan.treasury) - cost;
    clan.level += 1;
    global.db?.touch?.();
    return m.reply(
      usageBox("تـم تـرقـيـة الـعـشـيـرة!", [
        `> 🏯 *العشيرة:* ${clan.name}`,
        `> 🆙 *المستوى الجديد:* ${clan.level}/${CLAN_MAX_LEVEL}`,
        `> 🔥 *مكافأة حرب العشائر:* +${(clan.level - 1) * 3} نقطة إضافية لكل مشارك`,
        `> 💸 *انخفاض الخزنة:* -${cost} 🍪 (المتبقي: ${Number(clan.treasury)})`,
      ])
    );
  }

  // 3) .شاراتي — شارات وإنجازات الساموراي
  if (cmd === normalizeArabic("شاراتي")) {
    const user = ensureUserRecord(m.sender, pushName);
    if (!user) return m.reply("❌ تعذّر تحديد حسابك.");
    const unlocked = Array.isArray(user.samurai?.achievements) ? user.samurai.achievements : [];
    const rows = Object.entries(ACHIEVEMENTS).map(([key, a], i) => {
      const open = unlocked.includes(key);
      return `> *${circled(i + 1)} ➥/${open ? "✅" : "🔒"} ${a.icon} ${open ? a.title : "شارة مقفلة"}*${open ? "" : `\n>    ⤳ ${a.desc}`}`;
    });
    return m.reply(
      usageBox("شـارات الـسـامـوراي", [
        ...rows,
        "",
        `> 🏅 *مفتوحة:* ${unlocked.length}/${Object.keys(ACHIEVEMENTS).length}`,
        `> 💡 افتح الشارات بالمهام والمبارزات وحرب العشائر والألعاب!`,
      ])
    );
  }

  // 4) .سجل_الحرب — سجل معارك عشيرتك
  if (cmd === normalizeArabic("سجل_الحرب")) {
    const clan = getUserClan(m.sender);
    if (!clan) {
      return m.reply("🏯 لست منضمّاً لعشيرة! انضم عبر *.انضمام_عشيرة* أولاً.");
    }
    const history = Array.isArray(clan.warHistory) ? [...clan.warHistory].reverse().slice(0, 10) : [];
    if (!history.length) {
      return m.reply(
        usageBox("سـجـل حـرب الـعـشـيـرة", [
          `> 🏯 *العشيرة:* ${clan.name} · نقاط *${Number(clan.points)}* · معارك *${Number(clan.wars)}*`,
          `> 📜 لا يوجد سجل معارك بعد — كن أول من يقاتل!`,
          `> ⚔️ ابدأ: *.حرب_العشائر*`,
        ])
      );
    }
    const rows = history.map((h, i) => {
      const when = new Date(Number(h.at || 0));
      const date = `${when.getDate()}/${when.getMonth() + 1}`;
      return `> *${circled(i + 1)} ➥/${h.icon || "⚔️"} ${date}* — ${h.byName || "ساموراي"} +${Number(h.pointsGained || 0)} نقطة`;
    });
    return m.reply(
      usageBox("سـجـل حـرب الـعـشـيـرة", [
        `> 🏯 *العشيرة:* ${clan.name} · المستوى *${Number(clan.level || 1)}*`,
        `> 📈 *النقاط:* ${Number(clan.points)} · ⚔️ *المعارك:* ${Number(clan.wars)} · 🏦 الخزنة: ${Number(clan.treasury || 0)} 🍪`,
        "",
        ...rows,
      ])
    );
  }

  return m.reply(
    usageBox("الـسـامـوراي الـمـطـور", [
      `> *${circled(1)} ➥/تدريب* — جلسة تدريب كل ساعتين`,
      `> *${circled(2)} ➥/تبرع_عشيرة <مبلغ>* — املأ خزنة عشيرتك`,
      `> *${circled(3)} ➥/ترقية_عشيرة* — قائد فقط: رفع مستوى العشيرة`,
      `> *${circled(4)} ➥/شاراتي* — شاراتك وإنجازاتك`,
      `> *${circled(5)} ➥/سجل_الحرب* — سجل معارك عشيرتك`,
    ])
  );
};

function formatRewardBadgesSafe(grant) {
  if (!grant) return "";
  const parts = [];
  if (grant.leveledUp) parts.push(" · 🆙 رفعة مستوى!");
  if (grant.capped) parts.push(" · 📛 (الحد اليومي)");
  return parts.join("");
}

handler.command = ["تدريب", "تبرع_عشيرة", "ترقية_عشيرة", "شاراتي", "سجل_الحرب"];
handler.aliases = ["تبرع"];
handler.usage = ["تدريب", "تبرع_عشيرة <مبلغ>", "ترقية_عشيرة", "شاراتي", "سجل_الحرب"];
handler.category = "samurai";
handler.description = "الساموراي المطوّر: تدريب لرفع الرتبة، خزنة وتبرعات العشيرة، ترقية مستوى العشيرة، الشارات، وسجل الحرب.";
handler.register = true;

export default handler;
