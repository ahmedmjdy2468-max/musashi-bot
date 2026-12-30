/**
 * 🎴 MUSASHI BOT · modules/gacha/gachaPortal.js
 * بوابة الغاتشا التفاعلية (نمط الألعاب) بحقوق AHMED MAGDI:
 * - .غاتشا       → بطاقة البوابة التفاعلية (أزرار + رابط غاتشا الويب المُتحرّكة)
 * - .سحب_مجاني   → سحبة يومية مجانية من البانر المميز (كل 24 ساعة)
 * - .حدث         → بطاقة الحدث الحالي (بانر الشخصيات + بانر الأسلحة + الوقت المتبقي)
 * مستقل تماماً عن أوامر السحب الحالية — لا تداخل مع أي نظام آخر.
 */
import { IDENTITY } from "../../core/theme.js";
import { checkGroupScopeForFeature } from "../../core/groupRoles.js";
import { normalizeArabic } from "../../core/normalizeArabic.js";
import { MENU_BORDER, circled, creditLine } from "../../core/menuStyle.js";
import { openWebviewButton, quickReplyButton, sendInteractiveCard, webCtaFallback } from "../../lib/interactive.js";
import { gameLink } from "../../lib/gamesWeb.js";
import {
  GACHA_TIERS,
  LEGEND_PITY_HARD,
  getCurrentFeaturedBanner,
  pullCharacter,
  getPityStatus,
} from "../../core/gacha.js";
import { getCurrentWeaponBanner } from "../../core/duels.js";
import { ensureUserRecord } from "../../core/samurai.js";
import { recordQuestProgress } from "../../core/quests.js";
import { buildSectionHtml, sendHtmlAppMessage } from "../../lib/htmlApp.js";

const FREE_PULL_COOLDOWN_MS = 24 * 60 * 60 * 1000;

const RARITY_ICONS = {
  عادية: "⚪",
  نادرة: "🔵",
  ملحمية: "🟣",
  أسطورية: "🟡",
  سرية: "🔴",
};

function formatRemaining(ms) {
  const total = Math.max(0, Math.ceil(ms / 1000));
  const days = Math.floor(total / 86400);
  const hours = Math.floor((total % 86400) / 3600);
  const mins = Math.ceil((total % 3600) / 60);
  if (days > 0) return `${days} يوم و ${hours} ساعة`;
  if (hours > 0) return `${hours} ساعة و ${mins} دقيقة`;
  return `${mins} دقيقة`;
}

function pityBar(value, max) {
  const fill = Math.round((Math.min(value, max) / max) * 10);
  return `${"🟨".repeat(fill)}${"⬜".repeat(10 - fill)}`;
}

function portalBody({ banner, pity, cookies, webUrl }) {
  const epics = banner.featuredEpics.map((c) => `${RARITY_ICONS[c.rarity] || "🔵"} ${c.name}`).join(" · ");
  const softHint = pity.inSoftPity ? "🔥 *أنت داخل القدر الناعم!*" : `القدر الناعم يبدأ عند ${pity.legendSoftPity}`;
  return [
    MENU_BORDER,
    `┃⌯🎴︙ 〘 بـوابـة الـغاتـشا الـتـفاعـلـيـة 〙`,
    MENU_BORDER,
    `> *${circled(1)} ➥/سحب_مجاني* — سـحبتك اليومية المجانية`,
    `> *${circled(2)} ➥/سحب مميز* — سحبة فردية من البانر`,
    `> *${circled(3)} ➥/سحب_عشري مميز* — ×10 بخصم 10%`,
    `> *${circled(4)} ➥/بنر* — تفاصيل البوابات والنسب`,
    `> *${circled(5)} ➥/القدر* — عداد القدر — SHUKUMEI (宿命) والضمان`,
    "",
    `🌌 *البانر الحالي:* ${banner.title}`,
    `👑 *الشخصية المميزة:* ${banner.featuredChar.name} (${banner.featuredChar.anime})`,
    `🎯 *معزّزات 4★:* ${epics}`,
    `⚖️ *50/50:* ${pity.guaranteedFeatured ? "مضمون ✅" : "50/50 🎲"}${pity.radianceReady ? " · ✨ إشعاع القدر جاهز!" : ""}`,
    `🎮 *القدر 5★:* ${pity.legendPity}/${LEGEND_PITY_HARD} ${pityBar(pity.legendPity, LEGEND_PITY_HARD)}`,
    `🪙 *مونك:* ${cookies} · ✨ *غبار النجوم:* ${pity.starDust}`,
    `💡 ${softHint}`,
    "",
    `🎴 *افتح الغاتشا المتحركة (سحب ×1 و×10 بأنيميشن ووميض نادر):* اضغط الزر بالأسفل${webUrl ? "" : " — الخدمة غير مهيأة حالياً"}`,
    MENU_BORDER,
    `> *${IDENTITY.signature}*`,
    `> ${creditLine()}`,
  ].join("\n");
}

function formatFreePullResult(res, remainingMs) {
  const s = res.stats;
  const bannerBadge = res.bannerResult === "guaranteed_featured"
    ? "👑 ضمان مؤكد — الشخصية المميزة!"
    : res.bannerResult === "won_5050"
      ? "🎉 فزت بـ 50/50!"
      : res.bannerResult === "capturing_radiance"
        ? "✨ إشعاع القدر أنقذ سحبتك!"
        : res.bannerResult === "lost_5050_guaranteed_next"
          ? "🛡️ خسرت 50/50 — الضمان مفعل للقادمة!"
          : null;
  return [
    MENU_BORDER,
    `┃⌯🎁︙ 〘 السـحبـة الـيومـيـة الـمـجـانـيـة 〙`,
    MENU_BORDER,
    `> ${s.rarityMeta.badge} ${s.rarityMeta.stars}`,
    `> 🧝 *الاسم:* ${s.name}`,
    `> 📺 *الأنمي:* ${s.anime} · 🔮 *العنصر:* ${s.element}`,
    `> ⚡ *القوة:* ${s.power} · ${res.isNew ? "🆕 جديدة!" : `♻️ برج ${s.constellationLevel}`}`,
    ...(res.isDuplicate && res.duplicateReward
      ? [`> ♻️ استرداد مون: +${res.duplicateReward.refundCookies} · ✨ غبار: +${res.starDustGained}`]
      : [`> ✨ غبار النجوم: +${res.starDustGained}`]),
    ...(bannerBadge ? [`> ${bannerBadge}`] : []),
    ...(res.hitHardPity ? [`> 🔥 تم تفعيل القدر الأقصى (Hard Pity)!`] : res.hitSoftPity ? [`> ✨ القدر الناعم!`] : []),
    `> 🎮 *القدر 5★ الآن:* ${res.pityCounter}/${LEGEND_PITY_HARD}`,
    `> 🪙 رصيدك: ${res.remainingCookies} · ✨ غبارك: ${res.totalStarDust}`,
    "",
    `⏳ *سحبتك المجانية القادمة بعد:* ${formatRemaining(remainingMs)}`,
    MENU_BORDER,
    `> *${IDENTITY.signature}*`,
    `> ${creditLine()}`,
  ].join("\n");
}

function eventCard({ charBanner, weaponBanner, pity, remainingMs }) {
  const epics = charBanner.featuredEpics.map((c) => `${RARITY_ICONS[c.rarity] || "🔵"} ${c.name}`).join(" · ");
  const weapons = weaponBanner.featuredWeapons
    .map((w, i) => `${circled(i + 1)} ${w.rarityMeta?.badge || "🟡"} ${w.name} — 💥+${w.baseAtk} · ${w.passiveName}`)
    .join("\n");
  return [
    MENU_BORDER,
    `┃⌯🎊︙ 〘 الـحـدث الـحـالـي 〙`,
    MENU_BORDER,
    `🌌 *بانر الشخصيات:* ${charBanner.title}`,
    `> ${charBanner.desc}`,
    `> 👑 المميزة: *${charBanner.featuredChar.name}* · ${charBanner.featuredChar.element} · ${charBanner.featuredChar.skill}`,
    `> 🎯 المعزّزات: ${epics}`,
    "",
    `⚔️ *بانر الأسلحة:* ${weaponBanner.title}`,
    weapons,
    "",
    `📊 *حالتك:* القدر — SHUKUMEI 5★ ${pity.legendPity}/${LEGEND_PITY_HARD} · 50/50: ${pity.guaranteedFeatured ? "مضمون ✅" : "🎲"}${pity.radianceReady ? " · ✨ إشعاع القدر!" : ""}`,
    `⏳ *يتجدد الحدث الأسبوعي بعد:* ${formatRemaining(remainingMs)}`,
    "",
    `💡 أوامر السحب: *.سحب مميز* · *.سحب_عشري مميز* · *.سحب_سلاح* · *.سحب_مجاني*`,
    MENU_BORDER,
    `> *${IDENTITY.signature}*`,
    `> ${creditLine()}`,
  ].join("\n");
}

const handler = async (m, { conn, bot, command, text = "" }) => {
  const scopeCheck = checkGroupScopeForFeature("gacha", m, bot);
  if (!scopeCheck.allowed) return m.reply(scopeCheck.message);

  const cmd = normalizeArabic(String(command || ""));
  const now = Date.now();
  const pushName = m.pushName || m.sender.split("@")[0];

  // 0) .غاتشا — البوابة التفاعلية
  if (cmd === normalizeArabic("غاتشا") || cmd === normalizeArabic("بوابة_الغاتشا")) {
    const banner = getCurrentFeaturedBanner(now);
    const pity = getPityStatus(m.sender, now);
    const cookies = Number(global.db?.users?.[m.sender]?.cookies || 0);
    const webUrl = gameLink("gacha", m.chat, m.sender, pushName);
    const body = portalBody({ banner, pity, cookies, webUrl });
    const isGroup = String(m.chat || "").endsWith("@g.us");
    const targetJid = isGroup ? m.sender : m.chat;
    const htmlOk = await sendHtmlAppMessage(m, conn, {
      jid: targetJid, title: "بوابة غاتشا MUSASHI", label: "🎴 اضغط لفتح الغاتشا",
      html: buildSectionHtml({
        icon: "🎴", title: "بوابة الغاتشا", subtitle: banner.title,
        stats: [
          { label: "🪙 مونك", value: cookies },
          { label: "✨ غبار النجوم", value: pity.starDust },
          { label: "🎮 القدر 5★", value: `${pity.legendPity}/${LEGEND_PITY_HARD}` },
          { label: "⚖️ 50/50", value: pity.guaranteedFeatured ? "مضمون ✅" : "50/50 🎲" },
        ],
        sections: [
          { title: "🌌 البانر الحالي", lines: [
            `👑 الشخصية المميزة: ${banner.featuredChar.name} (${banner.featuredChar.anime})`,
            `🎯 معزّزات 4★: ${banner.featuredEpics.map((c) => c.name).join(" · ")}`,
            pity.inSoftPity ? "🔥 أنت داخل القدر الناعم!" : `القدر الناعم يبدأ عند ${pity.legendSoftPity}`,
          ] },
        ],
        commands: [
          { cmd: ".سحب_مجاني", label: "سحبة يومية" }, { cmd: ".سحب مميز", label: "سحبة فردية" },
          { cmd: ".سحب_عشري مميز", label: "×10 خصم 10%" }, { cmd: ".بنر", label: "البانر" },
          { cmd: ".القدر", label: "عداد القدر" }, { cmd: ".حدث", label: "الحدث الحالي" },
        ],
      }),
    });
    if (htmlOk) {
      if (isGroup) return m.reply("📨 أرسلت لك الغاتشا في الخاص — افتحها من هناك 🎴");
      return;
    }
    try {
      await sendInteractiveCard(
        conn,
        targetJid,
        {
          title: "🎴 بوابة الغاتشا",
          body,
          fallbackBody: webUrl ? webCtaFallback(body, ".غاتشا") : body,
          footer: IDENTITY.signature,
          buttons: [
            quickReplyButton("🎁 سحب_مجاني", ".سحب_مجاني"),
            quickReplyButton("📜 البانر", ".بنر"),
            ...(webUrl ? [openWebviewButton("🎴 افتح الغاتشا المتحركة", webUrl)] : []),
          ],
        },
        isGroup ? null : m
      );
    } catch {
      const fallbackBody = webUrl ? webCtaFallback(body, ".غاتشا") : body;
      if (!isGroup) return m.reply(fallbackBody);
      await conn.sendMessage(m.sender, { text: fallbackBody }).catch(() => {});
    }
    if (isGroup) return m.reply("📨 أرسلت لك رابط الغاتشا في الخاص — افتحه من هناك 🎴");
    return;
  }

  // 1) .سحب_مجاني — السحبة اليومية المجانية
  if (cmd === normalizeArabic("سحب_مجاني") || cmd === normalizeArabic("سحبه_مجانيه")) {
    const user = ensureUserRecord(m.sender);
    if (!user) return m.reply("❌ تعذّر تحديد حسابك.");
    user.gachaPortal ??= {};
    const last = Number(user.gachaPortal.lastFreePullAt || 0);
    const remainingMs = last + FREE_PULL_COOLDOWN_MS - now;
    if (remainingMs > 0) {
      return m.reply(
        [
          MENU_BORDER,
          `┃⌯⏳︙ 〘 سـحبـة مـجـانـيـة 〙`,
          MENU_BORDER,
          `> لقد استلمت سحبتك المجانية اليوم بالفعل!`,
          `> ⏳ *القادمة بعد:* ${formatRemaining(remainingMs)}`,
          `> 💡 أو استمر بالسحب العادي: *.سحب مميز* · *.سحب_عشري مميز*`,
          MENU_BORDER,
          `> *${IDENTITY.signature}*`,
          `> ${creditLine()}`,
        ].join("\n")
      );
    }
    const res = await pullCharacter(m.sender, { tier: "مميز", free: true, now });
    if (!res.ok) return m.reply(res.error);
    user.gachaPortal.lastFreePullAt = now;
    global.db?.touch?.();
    recordQuestProgress(m.sender, "gacha_pull", 1);
    return m.reply(formatFreePullResult(res, FREE_PULL_COOLDOWN_MS));
  }

  // 2) .حدث — بطاقة الحدث الحالي
  if (cmd === normalizeArabic("حدث")) {
    const charBanner = getCurrentFeaturedBanner(now);
    const weaponBanner = getCurrentWeaponBanner(now);
    const pity = getPityStatus(m.sender, now);
    const weekIndex = Math.floor(now / (7 * 24 * 60 * 60 * 1000));
    const remainingMs = (weekIndex + 1) * 7 * 24 * 60 * 60 * 1000 - now;
    return m.reply(eventCard({ charBanner, weaponBanner, pity, remainingMs }));
  }

  return m.reply(
    [
      MENU_BORDER,
      `┃⌯🎴︙ 〘 بـوابـة الـغاتـشا 〙`,
      MENU_BORDER,
      `> الأوامر: *.غاتشا* (البوابة) · *.سحب_مجاني* (يومية) · *.حدث* (الحدث الحالي)`,
      MENU_BORDER,
      `> *${IDENTITY.signature}*`,
      `> ${creditLine()}`,
    ].join("\n")
  );
};

handler.command = ["غاتشا", "سحب_مجاني", "حدث"];
handler.aliases = ["gacha", "بوابة_الغاتشا", "سحبه_مجانيه"];
handler.usage = ["غاتشا", "سحب_مجاني", "حدث"];
handler.category = "gacha";
handler.description = "بوابة الغاتشا التفاعلية: بطاقة البوابة بالأزرار، سحبة يومية مجانية من البانر المميز، وبطاقة الحدث الحالي.";
handler.register = true;

export default handler;
