/**
 * 🔱 MUSASHI BOT · modules/gacha/gacha.js
 * أوامر عالم الشخصيات والتطوير والمنافسة (نظام AAA مستلهم من Genshin Impact · Honkai: Star Rail · Solo Leveling):
 * - البنر المميز الأسبوعي (.بنر) + السحب الفردي (.سحب) + السحب العشري (.سحب_عشري بخصم 10%)
 * - نظام القدر — SHUKUMEI (宿命): عداد القدر والضمان 50/50 (.القدر، و.الرحمة اسم بديل قديم متوافق) + سجل السحبات (.سجل_السحب) + متجر غبار النجوم (.متجر_النجوم / .استبدال_النجوم)
 * - الأبراج الستة C1–C6 (.الابراج) + الفريق القتالي والتناغم العنصري (.فريقي / .تشكيل_فريق)
 * - زنزانة القطع الأثرية (.زنزانة / .اثاري / .تجهيز_اثر / .تطوير_اثر / .فك_اثر)
 * - جميع الأوامر السابقة: شخصياتي · معلومات_شخصية · تفضيل_شخصية · تطوير_شخصية · تدريب_شخصية · جمع_مواد · بيع · تبادل · لوحة_اللاعب · الترتيب.
 */
import { IDENTITY } from "../../core/theme.js";
import { checkGroupScopeForFeature } from "../../core/groupRoles.js";
import { normalizeArabic, normalizeCommandKey } from "../../core/normalizeArabic.js";
import { renderGachaCard } from "../../core/design/cards.js";
import {
  GACHA_TIERS,
  UPGRADE_MATERIALS,
  CONSTELLATION_BONUSES,
  STARDUST_SHOP,
  LEGEND_PITY_HARD,
  LEGEND_PITY_SOFT,
  EPIC_PITY_HARD,
  getCurrentFeaturedBanner,
  pullCharacter,
  pullMultiCharacters,
  getPityStatus,
  getPullHistory,
  setPlayerTeam,
  getPlayerTeam,
  exploreArtifactDungeon,
  getUserArtifacts,
  equipArtifact,
  upgradeArtifact,
  salvageArtifact,
  exchangeStarDust,
  getCollection,
  getCharacterDetails,
  setFavoriteCharacter,
  upgradeCharacter,
  trainCharacter,
  gatherDailyMaterials,
  getUserMaterials,
  sellCharacter,
  proposeTrade,
  acceptTrade,
  rejectTrade,
  getPlayerDashboard,
  getTopPlayers,
  getTopCharacters,
} from "../../core/gacha.js";
import { recordQuestProgress } from "../../core/quests.js";
import { quickReplyButton, openWebviewButton, sendInteractiveCard } from "../../lib/interactive.js";
import { gameLink } from "../../lib/gamesWeb.js";
import { sendWebLinkCard } from "../../lib/webLinkCards.js";

function formatBannersMessage() {
  const banner = getCurrentFeaturedBanner();
  const blocks = Object.values(GACHA_TIERS).map((t) => {
    const rates = Object.entries(t.weights)
      .map(([r, w]) => `${r} ${w}%`)
      .join(" · ");
    const multiCost = Math.round(t.cost * 10 * 0.9);
    return [
      `┃ *${t.label}*`,
      `┃   🍪 فردي: *${t.cost}* · عشري (×10 بخصم 10%): *${multiCost}*${t.minLevel > 0 ? ` · 🔒 *Lv.${t.minLevel}+*` : ""}`,
      `┃   🎲 النسب: ${rates}`,
      `┃   📌 الأوامر: *.سحب ${t.key}* · *.سحب_عشري ${t.key}*`,
    ].join("\n");
  });
  return [
    `╭─━─┈─┈─⟞ 🎴 بوابات استدعاء الشخصيات ⟝─┈─┈─━─╮`,
    `┃ 🌟 *البنر الأسبوعي الآن:* ${banner.title}`,
    `┃ 👑 الشخصية المميزة: *${banner.featuredChar.name}* (50/50 + ضمان مؤكد)`,
    `┃ 🛡️ نظام القدر — SHUKUMEI (宿命): ملحمي+ كل *${EPIC_PITY_HARD}* · قدر ناعم *${LEGEND_PITY_SOFT}* · مضمون 5★ عند *${LEGEND_PITY_HARD}*`,
    `┃`,
    ...blocks,
    `╰─━─┈─┈─⟞ ⚔️ ⟝─┈─┈─━─╯`,
    `💡 النسخ المكررة تفتح *الأبراج (C1→C6)* + خبرة + مواد + غبار نجوم + استرداد كوكيز!`,
    `📌 عرض البنر والقدر: *.بنر* · *.القدر* · *.سجل_السحب* · *.متجر_النجوم*`,
    `> *${IDENTITY.signature}*`,
  ].join("\n");
}

function formatBannerResultBadge(bannerResult) {
  if (bannerResult === "guaranteed_featured") return "👑 *ضمان مؤكد 100% — الشخصية المميزة!*";
  if (bannerResult === "won_5050") return "🎉 *فزت بـ 50/50 — الشخصية المميزة!*";
  if (bannerResult === "capturing_radiance") return "✨ *إشعاع القدر (Capturing Radiance) أنقذ سحبتك ومنحك الشخصية المميزة!*";
  if (bannerResult === "lost_5050_guaranteed_next") return "🛡️ *خسرت 50/50 — لكن تم تفعيل الضمان المؤكد 100% لشخصيتك الـ 5★ القادمة!*";
  if (bannerResult === "rateup_epic") return "🟣 *شخصية 4★+ معزّزة من البنر!*";
  return null;
}

function formatCharacterCardCaption(s, { extraLines = [] } = {}) {
  const constTag = s.awakening > 0 ? ` · 🌟 برج *${s.constellationLevel}*` : " · C0";
  const roleLabel = s.roleMeta ? `${s.roleMeta.icon} ${s.roleMeta.label}` : "⚔️ مهاجم";
  return [
    `╭─━─┈─┈─⟞ 🎴 بطاقة الشخصية ⟝─┈─┈─━─╮`,
    `┃ ${s.rarityMeta.badge} (${s.rarityMeta.starTier}) ${s.rarityMeta.stars}${constTag}`,
    `┃ 🧬 الاسم: *${s.name}*`,
    `┃ 📺 الأنمي: ${s.anime} · ${roleLabel}`,
    `┃ 🔮 العنصر: *${s.element}* · المستوى: *Lv.${s.level}*`,
    `┃ 🌀 التطور: *${s.evolution.name}* (المرحلة ${s.evolution.stage}/5)`,
    `┃ ⚡ القوة الإجمالية: *${s.power}*`,
    `┃ ❤️ صحة: ${s.hp} | ⚔️ هجوم: ${s.atk} | 🛡️ دفاع: ${s.def} | 💨 سرعة: ${s.spd}`,
    `┃ 🎯 حرجة: *${Math.round((s.critRate || 0.12) * 100)}%* · ضرر الحرجة: *${Math.round((s.critDmg || 1.5) * 100)}%*`,
    `┃ 🌟 المهارة: *${s.skill}*`,
    `┃ 📖 ${s.bio}`,
    ...extraLines,
    `╰─━─┈─┈─⟞ ⚔️ ⟝─┈─┈─━─╯`,
  ].join("\n");
}

const handler = async (m, { conn, bot, command, text = "", args = [] }) => {
  const scopeCheck = checkGroupScopeForFeature("gacha", m, bot);
  if (!scopeCheck.allowed) return m.reply(scopeCheck.message);

  const cmd = normalizeCommandKey(command || "");
  const arg = String(text || "").trim();
  const pushName = m.pushName || m.sender.split("@")[0];
  const isGroupChat = String(m.chat || "").endsWith("@g.us");

  // 0) .بوابات_السحب
  if (
    cmd === "بوابات_السحب" ||
    (["سحب", "سحب_شخصيه"].includes(cmd) && ["قائمه", "اسعار", "بوابات", "عرض", "مساعده"].includes(normalizeArabic(arg)))
  ) {
    return m.reply(formatBannersMessage());
  }

  // 0.5) .بنر / .البنر — عرض البنر المميز الأسبوعي وحالة 50/50
  if (cmd === "بنر" || cmd === "البنر") {
    const st = getPityStatus(m.sender);
    const b = st.banner;
    const fc = b.featuredChar;
    const epicNames = b.featuredEpics.map((c) => `• ${c.name} (${c.element})`).join("\n┃   ");
    return m.reply([
      `╭─━─┈─┈─⟞ 🌟 البنر المميز الأسبوعي ⟝─┈─┈─━─╮`,
      `┃ 🎴 *${b.title}*`,
      `┃ ${b.desc}`,
      `┃`,
      `┃ 👑 *الشخصية المميزة (5★ Rate-Up):*`,
      `┃   ${fc.name} — ${fc.anime} (${fc.element} · ${fc.skill})`,
      `┃ 🟣 *شخصيات 4★+ المعزّزة:*`,
      `┃   ${epicNames}`,
      `┃`,
      `┃ 📊 *حالتك على البنر:*`,
      `┃   • عداد القدر (宿命) 5★: *${st.legendPity}/${st.legendHardPity}*${st.inSoftPity ? " 🔥 (القدر الناعم نشط!)" : ""}`,
      `┃   • عداد 4★+: *${st.epicPity}/${st.epicHardPity}*`,
      `┃   • حالة 50/50: *${st.guaranteedFeatured ? "✅ مضمون 100% الشخصية المميزة القادمة!" : "🎲 50/50 (إن خسرت تضمن القادمة 100%)"}*`,
      ...(st.radianceReady ? [`┃   • ✨ *إشعاع القدر جاهز لمساعدتك!*`] : []),
      `┃   • ✨ غبار النجوم: *${st.starDust}*`,
      `╰─━─┈─┈─⟞ ⚔️ ⟝─┈─┈─━─╯`,
      `📌 سحب فردي (3000): *.سحب مميز* · عشري بخصم 10% (27000): *.سحب_عشري مميز*`,
      `📌 بنر الأسلحة (75/25 + المسار المصيري): *.بنر_الاسلحة*`,
    ].join("\n"));
  }

  // 0.6) .القدر (SHUKUMEI — الاسم الرسمي، و.الرحمة اسم بديل قديم متوافق) / .حالة_السحب
  if (cmd === "القدر" || cmd === "قدر" || cmd === "الرحمه" || cmd === "حاله_السحب") {
    const st = getPityStatus(m.sender);
    const barFill = Math.round((st.legendPity / st.legendHardPity) * 10);
    const bar = `${"🟨".repeat(Math.min(10, barFill))}${"⬛".repeat(Math.max(0, 10 - barFill))}`;
    return m.reply([
      `╭─━─┈─┈─⟞ 🎲 عداد القدر — SHUKUMEI (宿命) وحالة السحب ⟝─┈─┈─━─╮`,
      `┃ 📊 إجمالي سحباتك: *${st.totalPulls}*`,
      `┃ 🟡 القدر 5★ (الأسطورية/السرية): *${st.legendPity}/${st.legendHardPity}*`,
      `┃    ${bar}`,
      `┃    ${st.inSoftPity ? "🔥 *أنت الآن داخل القدر الناعم (Soft Pity)! فرصتك ترتفع كل سحبة!*" : `📌 القدر الناعم يبدأ عند ${st.legendSoftPity} والمضمون عند ${st.legendHardPity}`}`,
      `┃ 🟣 القدر 4★+ (الملحمي): *${st.epicPity}/${st.epicHardPity}*`,
      `┃ ⚖️ حالة البنر المميز: *${st.guaranteedFeatured ? "✅ مضمون 100% المميزة" : "🎲 50/50"}*`,
      `┃ ✨ رصيد غبار النجوم: *${st.starDust}* (*.متجر_النجوم*)`,
      `╰─━─┈─┈─⟞ ⚔️ ⟝─┈─┈─━─╯`,
    ].join("\n"));
  }

  // 0.7) .سجل_السحب (Wish History)
  if (cmd === "سجل_السحب") {
    const hist = getPullHistory(m.sender, 15);
    if (!hist.length) return m.reply("📭 لا يوجد سجل سحبات بعد! ابدأ بـ *.سحب مميز* أو *.سحب برونزي*.");
    const lines = hist.map((h, i) => {
      const icon = h.rarity === "سرية" ? "🔴" : h.rarity === "أسطورية" ? "🟡" : h.rarity === "ملحمية" ? "🟣" : h.rarity === "نادرة" ? "🔵" : "⚪";
      return `┃ *${i + 1}.* ${icon} *${h.name}* (${h.rarity}) — بوابة ${h.tier}${h.isDuplicate ? " ♻️" : " 🆕"}`;
    });
    return m.reply([
      `╭─━─┈─┈─⟞ 📜 سجل آخر ${hist.length} سحبات (Wish History) ⟝─┈─┈─━─╮`,
      ...lines,
      `╰─━─┈─┈─⟞ ⚔️ ⟝─┈─┈─━─╯`,
    ].join("\n"));
  }

  // 0.8) .سحب_عشري / .سحب10 (10x Multi-Pull)
  if (cmd === "سحب_عشري" || cmd === "سحب10") {
    const tierArg = arg || "مميز";
    const res = await pullMultiCharacters(m.sender, { tier: tierArg });
    if (!res.ok) return m.reply(res.error);

    recordQuestProgress(m.sender, "gacha_pull", res.pullsCount);
    const listLines = res.results.map((r, i) => {
      const s = r.stats;
      const tag = r.isDuplicate ? `♻️ برج ${s.constellationLevel}` : "🆕 جديد";
      const pityMark = r.hitHardPity ? " [Hard Pity!]" : r.hitSoftPity ? " [Soft Pity!]" : "";
      return `┃ *${i + 1}.* ${s.rarityMeta.badge} *${s.name}* (${s.element}) — ${tag}${pityMark}`;
    });

    const best = res.bestRoll;
    const bannerBadge = formatBannerResultBadge(best?.bannerResult);
    const caption = [
      `╭─━─┈─┈─⟞ 🌠 نتائج السحب العشري (×${res.pullsCount}) ⟝─┈─┈─━─╮`,
      `┃ 🎴 البوابة: *${res.tier.label}*`,
      ...(bannerBadge ? [`┃ ${bannerBadge}`] : []),
      `┃`,
      ...listLines,
      `┃`,
      `┃ 🍪 التكلفة (خصم 10%): *${res.totalCost}*${res.totalRefund ? ` · استرداد مكررات: *+${res.totalRefund}*` : ""}`,
      `┃ ✨ غبار نجوم مكتسب: *+${res.totalDustGained}* (الإجمالي: *${res.totalStarDust}*)`,
      `┃ 🎲 القدر — SHUKUMEI الآن: *${res.pityCounter}/${LEGEND_PITY_HARD}* · 50/50: *${res.guaranteedFeatured ? "مضمون ✅" : "50/50"}*`,
      `┃ 🍪 رصيدك المتبقي: *${res.remainingCookies}*`,
      `╰─━─┈─┈─⟞ ⚔️ ⟝─┈─┈─━─╯`,
    ].join("\n");

    const png = best
      ? await renderGachaCard({
          name: best.stats.name,
          anime: best.stats.anime,
          rarity: best.stats.rarity,
          rarityColor: best.stats.rarityMeta.color,
          stars: best.stats.rarityMeta.stars,
          element: best.stats.element,
          level: best.stats.level,
          power: best.stats.power,
          hp: best.stats.hp,
          atk: best.stats.atk,
          def: best.stats.def,
          skill: best.stats.skill,
          bio: best.stats.bio,
          ownerName: pushName,
          isNew: best.isNew,
        }).catch(() => null)
      : null;

    if (png) return conn.sendMessage(m.chat, { image: png, caption }, { quoted: m });
    return m.reply(caption);
  }

  // 1) .سحب / .سحب شخصية [برونزي|فضي|مميز|ذهبي|اسطوري]
  if (cmd === "سحب" || cmd === "سحب_شخصيه") {
    // 🎫 خيار جديد (RPG Overhaul): .سحب تذكرة <بوابة> — السحب بتذكرة تتجاوز الكلفة لا الكولداون.
    const argNormPull = normalizeArabic(arg || "");
    const wantsTicketPull = argNormPull.startsWith("تذكره") || argNormPull.includes("تذكره ") || argNormPull === "تذكره";
    const ticketTier = wantsTicketPull
      ? normalizeArabic(String(arg || "").trim().replace(/تذكرة|تذكره/g, "").trim())
      : "";
    const res = await pullCharacter(m.sender, {
      tier: (wantsTicketPull ? ticketTier : arg) || "برونزي",
      useTicket: wantsTicketPull,
    });
    if (!res.ok) return m.reply(res.error);

    recordQuestProgress(m.sender, "gacha_pull", 1);
    const s = res.stats;
    const bannerBadge = formatBannerResultBadge(res.bannerResult);
    const extraLines = [
      ...(bannerBadge ? [`┃ ${bannerBadge}`] : []),
      ...(res.hitHardPity ? [`┃ 🔥 *تم تفعيل القدر الأقصى (Hard Pity)!*`] : res.hitSoftPity ? [`┃ ✨ *تم تفعيل القدر الناعم (Soft Pity)!*`] : []),
      `┃ 🔢 رقمها في مجموعتك: *#${res.index}* · ✨ غبار نجوم: *+${res.starDustGained}*`,
      `┃ 🍪 التكلفة: *${res.cost}* · المتبقي: *${res.remainingCookies}*`,
      ...(res.usedTicket ? [`┃ 🎫 استُخدمت تذكرة سحب · رصيد التذاكر: *${res.remainingTickets}*`] : []),
      ...(res.tier.pityEligible ? [`┃ 🎲 القدر: *${res.pityCounter}/${LEGEND_PITY_HARD}* · 50/50: *${res.guaranteedFeatured ? "مضمون ✅" : "50/50"}*`] : []),
    ];

    if (res.isDuplicate && res.duplicateReward) {
      const d = res.duplicateReward;
      extraLines.push(
        `┃ ♻️ *تحويل نسخة مكررة عادلة (برج ${d.constellationCode}):*`,
        ...(d.constellationUnlocked ? [`┃    • 🌟 فتح *${d.constellationUnlocked.code} — ${d.constellationUnlocked.title}*: ${d.constellationUnlocked.desc}`] : [`┃    • ✨ وصلت لأقصى برج (C6)!`]),
        `┃    • خبرة: +${d.xpGained} XP · مواد: +${d.materials.essence} جوهر${d.materials.spiritStone ? ` +${d.materials.spiritStone} حجر روح` : ""}${d.materials.dragonCore ? ` +${d.materials.dragonCore} نواة تنين` : ""}`,
        `┃    • استرداد كوكيز: +${d.refundCookies}`
      );
    }

    const caption = formatCharacterCardCaption(s, { extraLines }) + `\n> لبوابات السحب: *.بوابات_السحب* · السحب العشري: *.سحب_عشري* · *${IDENTITY.signature}*`;

    const png = await renderGachaCard({
      name: s.name,
      anime: s.anime,
      rarity: s.rarity,
      rarityColor: s.rarityMeta.color,
      stars: s.rarityMeta.stars,
      element: s.element,
      level: s.level,
      power: s.power,
      hp: s.hp,
      atk: s.atk,
      def: s.def,
      skill: s.skill,
      bio: s.bio,
      ownerName: pushName,
      isNew: res.isNew,
    }).catch(() => null);

    if (png) {
      return conn.sendMessage(m.chat, { image: png, caption }, { quoted: m });
    }
    return m.reply(caption);
  }

  // 1.5) .الابراج / .برج_الشخصية <رقم> — عرض الأبراج الستة C1–C6
  if (cmd === "الابراج" || cmd === "برج_الشخصيه") {
    const res = getCharacterDetails(m.sender, arg || "1");
    if (!res.ok) return m.reply(res.error);
    const s = res.stats;
    const nodes = CONSTELLATION_BONUSES.map((n) => {
      const open = s.awakening >= n.level;
      return `┃ ${open ? "🌟" : "🔒"} *${n.code} — ${n.title}* (${open ? "مفتوح" : "مغلق"})\n┃    ↳ ${n.desc}`;
    });
    return m.reply([
      `╭─━─┈─┈─⟞ 🌌 أبراج ${s.name} (${s.constellationLevel}/C6) ⟝─┈─┈─━─╮`,
      ...nodes,
      `╰─━─┈─┈─⟞ ⚔️ ⟝─┈─┈─━─╯`,
      `💡 كل نسخة مكررة تسحبها من هذه الشخصية تفتح البرج التالي تلقائياً!`,
    ].join("\n"));
  }

  // 1.6) .فريقي / .تشكيل_فريق <رقم1> [رقم2] [رقم3] — الفريق القتالي والتناغم العنصري
  if (cmd === "تشكيل_فريق") {
    const parts = arg.split(/[\s,،]+/).filter(Boolean);
    const res = setPlayerTeam(m.sender, parts);
    if (!res.ok) return m.reply(res.error);
    const t = res.team;
    const lines = t.members.map(
      (c, i) => `┃ *${i === 0 ? "👑 القائد" : `🛡️ داعم ${i}`}*: ${c.name} (${c.element} · ${c.constellationLevel} · ⚡ ${c.power})`
    );
    return m.reply([
      `╭─━─┈─┈─⟞ ⚔️ تم تشكيل فريقك القتالي! ⟝─┈─┈─━─╮`,
      ...lines,
      `┃`,
      `┃ 🔮 *التناغم العنصري:* ${t.resonance ? `${t.resonance.icon} *${t.resonance.name}*\n┃    ↳ ${t.resonance.desc}` : "⚪ أضف شخصيتين من نفس العنصر أو 3 عناصر مختلفة لتفعيل التناغم!"}`,
      `┃ 🤝 *مكافأة دعم الفريق:* +${t.supportBonuses.hp} HP · +${t.supportBonuses.atk} ATK · +${t.supportBonuses.def} DEF`,
      `╰─━─┈─┈─⟞ ⚔️ ⟝─┈─┈─━─╯`,
    ].join("\n"));
  }

  if (cmd === "فريقي") {
    const t = getPlayerTeam(m.sender);
    if (!t.members.length) {
      return m.reply("🎴 لا تملك فريقاً بعد! اسحب شخصيات عبر *.سحب شخصية* ثم شكّل فريقك عبر *.تشكيل_فريق 1 2 3*.");
    }
    const lines = t.members.map(
      (c, i) => `┃ *${i === 0 ? "👑 القائد" : `🛡️ داعم ${i}`}*: ${c.rarityMeta.badge} *${c.name}* (${c.element} · Lv.${c.level} ${c.constellationLevel} · ⚡ ${c.power})`
    );
    return m.reply([
      `╭─━─┈─┈─⟞ 🛡️ فريقك القتالي (${t.members.length}/3) ⟝─┈─┈─━─╮`,
      ...lines,
      `┃`,
      `┃ ⚡ إجمالي قوة الفريق: *${t.totalTeamPower}*`,
      `┃ 🔮 التناغم العنصري: ${t.resonance ? `${t.resonance.icon} *${t.resonance.name}* (${t.resonance.desc})` : "⚪ غير مفعّل"}`,
      `┃ 🤝 دعم الفريق للقائد: +${t.supportBonuses.hp} HP | +${t.supportBonuses.atk} ATK | +${t.supportBonuses.def} DEF`,
      `╰─━─┈─┈─⟞ ⚔️ ⟝─┈─┈─━─╯`,
      `📌 لتغيير التشكيلة: *.تشكيل_فريق <رقم1> <رقم2> <رقم3>*`,
    ].join("\n"));
  }

  // 1.7) نظام القطع الأثرية والزنزانة (.زنزانة / .اثاري / .تجهيز_اثر / .تطوير_اثر / .فك_اثر)
  if (cmd === "زنزانه" || cmd === "استكشاف_اثار") {
    const res = await exploreArtifactDungeon(m.sender);
    if (!res.ok) return m.reply(res.error);
    const dropLines = res.dropped.map((a) => {
      const subs = a.formattedSubs.map((s) => s.label).join(" · ");
      return [
        `┃ ${a.rarMeta.badge} ${a.slotMeta.icon} *${a.slotMeta.name}* — ${a.setMeta.icon} *${a.setMeta.name}*`,
        `┃    • الرئيسي: *${a.mainLabel}*${subs ? `\n┃    • الفرعي: ${subs}` : ""}`,
      ].join("\n");
    });
    return m.reply([
      `╭─━─┈─┈─⟞ 🏛️ غنيمة زنزانة الآثار! ⟝─┈─┈─━─╮`,
      ...dropLines,
      `┃ 🔮 جوهر تطوير إضافي: *+${res.essenceDrop}*`,
      `╰─━─┈─┈─⟞ ⚔️ ⟝─┈─┈─━─╯`,
      `📌 اعرض آثارك: *.اثاري* · جهّزها: *.تجهيز_اثر <رقم>* · طوّرها: *.تطوير_اثر <رقم>*`,
    ].join("\n"));
  }

  if (cmd === "اثاري") {
    const data = getUserArtifacts(m.sender);
    if (!data.artifacts.length) {
      return m.reply("🏛️ لا تملك قطعاً أثرية بعد!\nاستكشف الزنزانة كل ساعتين بالأمر *.زنزانة* للحصول على أطقم آثار قتالية قوية.");
    }
    const lines = data.artifacts.slice(0, 15).map(
      (a) =>
        `┃ *${a.index}.* ${a.equipped ? "✅ " : ""}${a.rarMeta.badge} ${a.slotMeta.icon} ${a.setMeta.icon}*${a.setMeta.name}* (+${a.level}) — ${a.mainLabel}`
    );
    const setLines = data.summary.activeSets.length
      ? data.summary.activeSets.map((s) => `┃   ${s.icon} *${s.name}* (${s.pieces} قطع): ${s.desc}`)
      : ["┃   ⚪ جهّز قطعتين أو 4 قطع من نفس الطقم لتفعيل مكافأة الطقم!"];
    return m.reply([
      `╭─━─┈─┈─⟞ 👑 قطعك الأثرية (${data.artifacts.length}) ⟝─┈─┈─━─╮`,
      ...lines,
      `┃`,
      `┃ ✨ *مكافآت الأطقم المفعّلة:*`,
      ...setLines,
      `╰─━─┈─┈─⟞ ⚔️ ⟝─┈─┈─━─╯`,
      `📌 تجهيز: *.تجهيز_اثر <رقم>* · تطوير: *.تطوير_اثر <رقم>* · تفكيك: *.فك_اثر <رقم>* · استكشاف: *.زنزانة*`,
    ].join("\n"));
  }

  if (cmd === "تجهيز_اثر") {
    if (!arg) return m.reply("👑 اكتب رقم القطعة الأثرية من *.اثاري*. مثال: *.تجهيز_اثر 1*");
    const res = equipArtifact(m.sender, arg);
    if (!res.ok) return m.reply(res.error);
    const a = res.artifact;
    const active = res.summary.activeSets.map((s) => `${s.icon} ${s.name} (${s.pieces} قطع: ${s.desc})`).join("\n┃ ");
    return m.reply([
      `✅ تم تجهيز *${a.slotMeta.icon} ${a.slotMeta.name}* من *${a.setMeta.icon} ${a.setMeta.name}* (+${a.level})!`,
      `┃ 📊 ${a.mainLabel}`,
      ...(active ? [`┃ ✨ *أطقم مفعّلة الآن:*\n┃ ${active}`] : []),
    ].join("\n"));
  }

  if (cmd === "تطوير_اثر") {
    if (!arg) return m.reply("⬆️ اكتب رقم القطعة الأثرية من *.اثاري*. مثال: *.تطوير_اثر 1*");
    const res = await upgradeArtifact(m.sender, arg);
    if (!res.ok) return m.reply(res.error);
    const a = res.artifact;
    return m.reply([
      `🔥 *تم تطوير القطعة الأثرية إلى +${a.level}!*`,
      `┃ ${a.slotMeta.icon} ${a.setMeta.icon} *${a.setMeta.name}* (${a.rarMeta.badge})`,
      `┃ 📊 الرئيسي الآن: *${a.mainLabel}*`,
      ...(res.substatUpgraded ? [`┃ 🌟 *مكافأة +${a.level}:* ارتفعت خاصية *${res.substatUpgraded}* الفرعية!`] : []),
      ...(res.usedEssence ? [`┃ 🔮 استُخدم 1 جوهر تطوير (خصم 30%)`] : []),
      `┃ 🍪 التكلفة: ${res.cost} · المتبقي: *${res.remainingCookies}*`,
    ].join("\n"));
  }

  if (cmd === "فك_اثر") {
    if (!arg) return m.reply("♻️ اكتب رقم القطعة الأثرية غير المجهّزة لتفكيكها: *.فك_اثر 2*");
    const res = salvageArtifact(m.sender, arg);
    if (!res.ok) return m.reply(res.error);
    return m.reply(
      `♻️ تم تفكيك *${res.salvaged.slotMeta.name} (${res.salvaged.setMeta.name})*!\n🔮 حصلت على *+${res.essenceGain} جوهر تطوير* و *+${res.dustGain} غبار نجوم ✨*.`
    );
  }

  // 1.8) متجر غبار النجوم (.متجر_النجوم / .استبدال_النجوم)
  if (cmd === "متجر_النجوم") {
    const st = getPityStatus(m.sender);
    const rows = STARDUST_SHOP.map((i) => `┃ *${i.index}.* ${i.name}\n┃    ✨ السعر: *${i.cost}* غبار نجوم — ${i.desc}`);
    return m.reply([
      `╭─━─┈─┈─⟞ ✨ متجر غبار النجوم (StarDust) ⟝─┈─┈─━─╮`,
      `┃ ✨ رصيدك الحالي: *${st.starDust}* غبار نجوم`,
      `┃`,
      ...rows,
      `╰─━─┈─┈─⟞ ⚔️ ⟝─┈─┈─━─╯`,
      `📌 للاستبدال: *.استبدال_النجوم <رقم>* (مثال: *.استبدال_النجوم 4*)`,
    ].join("\n"));
  }

  if (cmd === "استبدال_النجوم") {
    if (!arg) return m.reply("✨ اكتب رقم العنصر من *.متجر_النجوم*. مثال: *.استبدال_النجوم 1*");
    const res = await exchangeStarDust(m.sender, arg);
    if (!res.ok) return m.reply(res.error);
    if (res.pullResult) {
      const s = res.pullResult.stats;
      return m.reply(
        `🌟 *تم الاستبدال بنجاح!* حصلت من البنر المميز على: ${s.rarityMeta.badge} *${s.name}* (⚡ ${s.power})!\n✨ غبار النجوم المتبقي: *${res.remainingDust}*`
      );
    }
    return m.reply(`✅ *تم الاستبدال بنجاح!*\n${res.rewardText}\n✨ غبار النجوم المتبقي: *${res.remainingDust}*`);
  }

  // 2) .معلومات_شخصية / .معلومات شخصية <رقم أو اسم>
  if (cmd === "معلومات_شخصيه") {
    const sel = arg || "1";
    const res = getCharacterDetails(m.sender, sel);
    if (!res.ok) return m.reply(res.error);
    const s = res.stats;
    const extraLines = [
      `┃ 🔢 الرقم: *#${res.index}*${res.isFavorite ? " ⭐ (المفضلة)" : ""}`,
      `┃ 📈 خبرة الشخصية: ${s.charXp}/${s.nextCharXp} XP`,
      ...(s.upgradeCost > 0 ? [`┃ ⬆️ تكلفة التطوير التالي: *${s.upgradeCost}* كوكيز (تخفيض 25% مع جوهر التطوير)`] : [`┃ ✨ وصلت للحد الأقصى (Lv.20)!`]),
      `┃ 🌌 الأبراج: *.الابراج ${res.index}*`,
    ];
    const caption = formatCharacterCardCaption(s, { extraLines });
    const png = await renderGachaCard({
      name: s.name, anime: s.anime, rarity: s.rarity, rarityColor: s.rarityMeta.color,
      stars: s.rarityMeta.stars, element: s.element, level: s.level, power: s.power,
      hp: s.hp, atk: s.atk, def: s.def, skill: s.skill, bio: s.bio, ownerName: pushName, isNew: false,
    }).catch(() => null);
    if (png) return conn.sendMessage(m.chat, { image: png, caption }, { quoted: m });
    return m.reply(caption);
  }

  // 3) .شخصياتي
  if (cmd === "شخصياتي") {
    const target = m.mentionedJid?.[0] || m.quoted?.sender || m.sender;
    const col = getCollection(target);
    if (!col.characters.length) {
      return m.reply(
        target === m.sender
          ? `🎴 لا تملك أي شخصيات أنمي بعد!\nابدأ السحب عبر *.سحب شخصية* (500 كوكيز) أو اعرض البنر المميز عبر *.بنر*.`
          : "🎴 هذا العضو لا يملك أي شخصيات أنمي بعد."
      );
    }

    // 🔍 خيارات جديدة (RPG Overhaul — إضافية): .شخصياتي قوة | .شخصياتي <ندرة> | .شخصياتي <أنمي|بحث> [صفحة]
    const arabicDigitsMap = "٠١٢٣٤٥٦٧٨٩";
    const argWords = normalizeArabic(arg).split(/\s+/).filter(Boolean);
    const wantsSortPower = argWords.includes("قوه") || argWords.includes("قوة");
    const pageArgMatch = arg.match(/[\u0660-\u0669\d]+/);
    const pageArg = (pageArgMatch ? Number(pageArgMatch[0].replace(/[\u0660-\u0669]/g, (d) => String(arabicDigitsMap.indexOf(d)))) : 0) || 1;
    const filterWord = argWords
      .filter((w) => !["قوه", "قوة"].includes(w) && !(pageArgMatch && w === normalizeArabic(pageArgMatch[0])))
      .join(" ");
    let shown = col.characters;
    let filterNote = "";
    if (filterWord) {
      const before = shown.length;
      shown = shown.filter((c) => {
        const rarNorm = normalizeArabic(c.rarityMeta?.key || "");
        const animeNorm = normalizeArabic(c.anime || "");
        const nameNorm = normalizeArabic(c.name || "");
        return rarNorm.includes(filterWord) || animeNorm.includes(filterWord) || nameNorm.includes(filterWord);
      });
      if (shown.length !== before) {
        filterNote = `\n🔍 تصفية: «${arg.trim()}» — نتائج: *${shown.length}* شخصية`;
      }
    }
    if (wantsSortPower) shown = [...shown].sort((a, b) => (b.power || 0) - (a.power || 0));
    if (!shown.length) return m.reply(`🔍 لا توجد نتائج مطابقة لـ «${arg.trim()}» في مجموعتك. جرب: *.شخصياتي* لعرض الكل.`);
    const pageSize = 12;
    const totalPages = Math.max(1, Math.ceil(shown.length / pageSize));
    const page = Math.max(1, Math.min(totalPages, pageArg));
    const slice = shown.slice((page - 1) * pageSize, page * pageSize);

    const lines = slice.map(
      (c) =>
        `*${c.index}.* ${c.isFavorite ? "⭐ " : ""}${c.isReceptionStarter ? "🎭 " : ""}${c.rarityMeta.badge} *${c.name}* (Lv.${c.level} ${c.constellationLevel}) — ⚡ ${c.power} | 💨 ${c.spd}`
    );

    const collectionText = [
      `🎴 *شخصيات الأنمي* — @${target.split("@")[0]} (${col.characters.length} شخصية)`,
      `📄 الصفحة *${page}/${totalPages}* · السحبات: ${col.totalPulls} · 🎲 القدر: ${col.pityCounter}/${LEGEND_PITY_HARD} · ✨ النجوم: ${col.starDust} · 🎫 التذاكر: ${col.pullTickets || 0}${filterNote}${wantsSortPower ? "\n⚡ مرتبة حسب القوة (الأقوى أولاً)" : ""}`,
      ``,
      ...lines,
      ``,
      `> • التفاصيل والأبراج: *.معلومات شخصية <رقم>* · *.الابراج <رقم>*`,
      `> • خيارات العرض: *.شخصياتي قوة* (الأقوى أولاً) · *.شخصياتي أسطورية* (تصفية ندرة/أنمي/اسم) · *.شخصياتي قوة 2*`,
      `> • الفريق والآثار: *.فريقي* · *.تشكيل_فريق 1 2 3* · *.اثاري* · *.زنزانة*`,
      `> • التطوير: *.تطوير شخصية <رقم>* · *.تدريب شخصية <رقم>* · *.لوحة اللاعب*`,
    ].join("\n");

    if (!isGroupChat) {
      const webUrl = gameLink("gacha", m.chat, target, pushName);
      const buttons = [
        ...(webUrl ? [openWebviewButton("🏯 مجموعتي المتحركة", webUrl)] : []),
        quickReplyButton("🎁 سحب_مجاني", ".سحب_مجاني"),
        quickReplyButton("📜 البانر", ".بانر"),
      ];
      try {
        await sendInteractiveCard(
          conn,
          m.chat,
          { title: "🎴 شخصيات الأنمي", body: collectionText, footer: IDENTITY.signature, buttons },
          m
        );
        if (webUrl) void sendWebLinkCard(conn, m.chat, "gacha", webUrl, { quoted: m }).catch(() => {});
        return;
      } catch {}
    }

    return conn.sendMessage(
      m.chat,
      {
        text: collectionText,
        mentions: [target],
      },
      { quoted: m }
    );
  }

  // 4) .تفضيل_شخصية
  if (cmd === "تفضيل_شخصيه") {
    if (!arg) return m.reply("⭐ اكتب رقم الشخصية من *.شخصياتي*. مثال: *.تفضيل_شخصية 1*");
    const res = setFavoriteCharacter(m.sender, arg);
    if (!res.ok) return m.reply(`❌ ${res.error}`);
    return m.reply(`⭐ تم تعيين *${res.stats.name}* (Lv.${res.stats.level} ${res.stats.constellationLevel}) كقائد فريقك وشخصيتك المفضلة!`);
  }

  // 5) .تطوير_شخصية / .تطوير شخصية
  if (cmd === "تطوير_شخصيه") {
    if (!arg) return m.reply("⬆️ اكتب رقم الشخصية التي تريد تطويرها من *.شخصياتي*. مثال: *.تطوير شخصية 1*");
    const res = await upgradeCharacter(m.sender, arg);
    if (!res.ok) return m.reply(res.error);
    const s = res.stats;
    return m.reply([
      `╭─━─┈─┈─⟞ ⬆️ تم تطوير الشخصية ⟝─┈─┈─━─╮`,
      `┃ 🧬 *${s.name}* → *Lv.${s.level}* (${s.constellationLevel})`,
      `┃ 🌀 التطور: *${s.evolution.name}*${res.evolved ? " 🎉 (مرحلة جديدة!)" : ""}`,
      `┃ ⚡ القوة: *${s.power}* (HP ${s.hp} | ATK ${s.atk} | DEF ${s.def} | SPD ${s.spd})`,
      ...(res.usedMaterials?.essence ? [`┃ 🔮 استُخدم 1 جوهر تطوير (خصم 25% كوكيز)`] : []),
      `┃ 🍪 التكلفة: ${res.cost} · المتبقي: *${res.remainingCookies}*`,
      `╰─━─┈─┈─⟞ ⚔️ ⟝─┈─┈─━─╯`,
    ].join("\n"));
  }

  // 6) .تدريب_شخصية / .تدريب شخصية
  if (cmd === "تدريب_شخصيه") {
    const res = await trainCharacter(m.sender, arg || "1");
    if (!res.ok) return m.reply(res.error);
    const s = res.stats;
    return m.reply([
      `🥋 *اكتمل تدريب ${s.name}!*`,
      `┃ ⭐ الخبرة المكتسبة: *+${res.xpGain} XP* (${s.charXp}/${s.nextCharXp})`,
      ...(res.levelsGained > 0 ? [`┃ 🎉 ارتفع مستواها إلى *Lv.${s.level}*!`] : []),
      ...(res.evolved ? [`┃ ✨ تطورت إلى مرحلة: *${s.evolution.name}*!`] : []),
      ...(res.essenceDrop ? [`┃ 🔮 حصلت على *+${res.essenceDrop} جوهر تطوير*!`] : []),
      `┃ ⚡ القوة الحالية: *${s.power}*`,
    ].join("\n"));
  }

  // 7) .جمع_مواد / .مواد_التطوير
  if (cmd === "جمع_مواد") {
    const res = await gatherDailyMaterials(m.sender);
    if (!res.ok) return m.reply(res.error);
    const g = res.gained;
    const mat = res.materials;
    return m.reply([
      `╭─━─┈─┈─⟞ 🔮 جمع مواد التطوير اليومي ⟝─┈─┈─━─╮`,
      `┃ حصلت اليوم على:`,
      `┃ • ${UPGRADE_MATERIALS.essence.icon} جوهر التطوير: *+${g.essence}* (الإجمالي: ${mat.essence})`,
      ...(g.spiritStone ? [`┃ • ${UPGRADE_MATERIALS.spiritStone.icon} حجر الروح: *+${g.spiritStone}* (الإجمالي: ${mat.spiritStone})`] : []),
      ...(g.dragonCore ? [`┃ • ${UPGRADE_MATERIALS.dragonCore.icon} نواة التنين: *+${g.dragonCore}* (الإجمالي: ${mat.dragonCore})`] : []),
      `╰─━─┈─┈─⟞ ⚔️ ⟝─┈─┈─━─╯`,
    ].join("\n"));
  }

  if (cmd === "مواد_التطوير") {
    const mat = getUserMaterials(m.sender);
    return m.reply([
      `╭─━─┈─┈─⟞ 🎒 مواد تطوير الشخصيات ⟝─┈─┈─━─╮`,
      `┃ ${UPGRADE_MATERIALS.essence.icon} جوهر التطوير: *${mat.essence}*`,
      `┃ ${UPGRADE_MATERIALS.spiritStone.icon} حجر الروح: *${mat.spiritStone}*`,
      `┃ ${UPGRADE_MATERIALS.dragonCore.icon} نواة التنين: *${mat.dragonCore}*`,
      `╰─━─┈─┈─⟞ ⚔️ ⟝─┈─┈─━─╯`,
      `💡 للجمع اليومي: *.جمع_مواد* · الزنزانة: *.زنزانة* · المتجر: *.المتجر*`,
    ].join("\n"));
  }

  // 8) .لوحة_اللاعب / .لوحة اللاعب
  if (cmd === "لوحه_اللاعب") {
    const target = m.mentionedJid?.[0] || m.quoted?.sender || m.sender;
    const d = getPlayerDashboard(target);
    if (!d) return m.reply("❌ تعذّر تحميل لوحة اللاعب.");
    const topLines = d.topCharacters.length
      ? d.topCharacters.map((c, i) => `┃   ${i + 1}. ${c.name} (Lv.${c.level} ${c.constellationLevel} · ⚡ ${c.power})`)
      : ["┃   لا توجد شخصيات بعد — ابدأ بـ *.سحب شخصية*"];

    return conn.sendMessage(
      m.chat,
      {
        text: [
          `╭─━─┈─┈─⟞ 🔱 لوحة اللاعب ⟝─┈─┈─━─╮`,
          `┃ 👤 اللاعب: @${target.split("@")[0]}`,
          `┃ ⛩️ الرتبة: *${d.rankName}* (Lv.${d.level} · ${d.xp} XP)`,
          `┃ 🏆 الترتيب العام: *${d.leaderboardRank ? `#${d.leaderboardRank} من ${d.leaderboardTotal}` : "غير مصنّف"}*`,
          `┃ 🍪 الكوكيز: *${d.cookies}* · ✨ غبار النجوم: *${d.starDust}* · 🎒 الحقيبة: *${d.bagItemsCount}*`,
          `┃ 🎴 الشخصيات: *${d.charactersCount}* · إجمالي القوة: *${d.totalPower}*`,
          `┃ 🎲 القدر: *${d.pityCounter}/${LEGEND_PITY_HARD}* · 50/50: *${d.guaranteedFeatured ? "مضمون ✅" : "50/50"}*`,
          `┃ 🛡️ الفريق: *${d.team.members.length}/3*${d.team.resonance ? ` (${d.team.resonance.icon} ${d.team.resonance.name})` : ""}`,
          `┃ 👑 الآثار المجهّزة: *${d.artifactSummary.equippedCount}/4* (أطقم مفعّلة: ${d.artifactSummary.activeSets.length})`,
          `┃ ⚔️ المبارزات: *${d.wins}* فوز / ${d.losses} خسارة · 🏅 الإنجازات: *${d.achievementsCount}*`,
          `┃ 🔮 المواد: جوهر ${d.materials.essence} · حجر روح ${d.materials.spiritStone} · نواة تنين ${d.materials.dragonCore}`,
          `┃`,
          `┃ 🌟 *أقوى شخصياتك:*`,
          ...topLines,
          `╰─━─┈─┈─⟞ ⚔️ ⟝─┈─┈─━─╯`,
          `> *${IDENTITY.signature}*`,
        ].join("\n"),
        mentions: [target],
      },
      { quoted: m }
    );
  }

  // 9) .ترتيب_اللاعبين / .ترتيب اللاعبين
  if (cmd === "ترتيب_اللاعبين") {
    const top = getTopPlayers(10);
    if (!top.length) return m.reply("🏆 لا يوجد لاعبون مصنّفون بعد. ابدأ بـ *.سحب شخصية* أو *.مبارزة*!");
    const medals = ["🥇", "🥈", "🥉"];
    const lines = top.map(
      (p, i) => `┃ ${medals[i] || `${i + 1}.`} @${p.jid.split("@")[0]} — ⚡ *${p.score}* (${p.charsCount} شخصية · ${p.wins} فوز)`
    );
    return conn.sendMessage(
      m.chat,
      {
        text: [
          `╭─━─┈─┈─⟞ 🏆 ترتيب أقوى اللاعبين ⟝─┈─┈─━─╮`,
          ...lines,
          `╰─━─┈─┈─⟞ ⚔️ ⟝─┈─┈─━─╯`,
        ].join("\n"),
        mentions: top.map((p) => p.jid),
      },
      { quoted: m }
    );
  }

  // 10) .ترتيب_الشخصيات / .ترتيب الشخصيات
  if (cmd === "ترتيب_الشخصيات") {
    const top = getTopCharacters(10);
    if (!top.length) return m.reply("🎴 لا توجد شخصيات مسجّلة في الترتيب بعد.");
    const medals = ["🥇", "🥈", "🥉"];
    const lines = top.map(
      (c, i) => `┃ ${medals[i] || `${i + 1}.`} *${c.name}* (Lv.${c.level} ${c.constellationLevel}) — ⚡ *${c.power}* · المالك: @${c.ownerJid.split("@")[0]}`
    );
    return conn.sendMessage(
      m.chat,
      {
        text: [
          `╭─━─┈─┈─⟞ 🎴 ترتيب أقوى الشخصيات ⟝─┈─┈─━─╮`,
          ...lines,
          `╰─━─┈─┈─⟞ ⚔️ ⟝─┈─┈─━─╯`,
        ].join("\n"),
        mentions: [...new Set(top.map((c) => c.ownerJid))],
      },
      { quoted: m }
    );
  }

  // 11) .بيع_شخصية
  if (cmd === "بيع_شخصيه") {
    if (!arg) return m.reply("💰 اكتب رقم الشخصية التي تريد بيعها من *.شخصياتي*. مثال: *.بيع_شخصية 2*");
    const res = await sellCharacter(m.sender, arg);
    if (!res.ok) return m.reply(res.error);
    return m.reply(
      `💰 تم بيع *${res.sold.name}* (${res.sold.rarity}) مقابل *+${res.gainedCookies}* كوكيز!\n🍪 رصيدك الحالي: *${res.balance}* كوكيز.`
    );
  }

  // 12) .تبادل / .قبول_تبادل / .رفض_تبادل
  if (cmd === "تبادل") {
    const target = m.mentionedJid?.[0] || m.quoted?.sender;
    const nums = arg.replace(/@\d+/g, "").trim().split(/\s+/).filter(Boolean);
    const offerSel = nums[0];
    const reqSel = nums[1];
    if (!target || !offerSel || !reqSel) {
      return m.reply(
        `🤝 *طلب تبادل شخصيات أنمي (بموافقة الطرفين)*\nالاستخدام:\n*.تبادل @عضو <رقم_شخصيتك> <رقم_شخصيته>*\nمثال: *.تبادل @أحمد 1 3*`
      );
    }
    const res = proposeTrade({
      fromJid: m.sender,
      toJid: target,
      chatId: m.chat,
      offerSelector: offerSel,
      requestSelector: reqSel,
    });
    if (!res.ok) return m.reply(`❌ ${res.error}`);
    const t = res.trade;
    return conn.sendMessage(
      m.chat,
      {
        text: [
          `🤝 *عرض تبادل شخصيات أنمي!*`,
          `╭─┈─┈─⟞ رقم العرض: ${t.id} ⟝─┈─┈─╮`,
          `┃ 📤 @${t.fromJid.split("@")[0]} يعرض:`,
          `┃    • *${t.fromCharName}* (${t.fromCharRarity} · Lv.${t.fromCharLevel})`,
          `┃ 📥 مقابل شخصية @${t.toJid.split("@")[0]}:`,
          `┃    • *${t.toCharName}* (${t.toCharRarity} · Lv.${t.toCharLevel})`,
          `╰─┈─┈─⟞ ⏳ صالح لـ 5 دقائق ⟝─┈─┈─╯`,
          `✅ للقبول يكتب @${t.toJid.split("@")[0]}: *.قبول_تبادل*`,
          `❌ للرفض أو الإلغاء: *.رفض_تبادل*`,
        ].join("\n"),
        mentions: [t.fromJid, t.toJid],
      },
      { quoted: m }
    );
  }

  if (cmd === "قبول_تبادل") {
    const res = await acceptTrade(m.sender, args[0] || null);
    if (!res.ok) return m.reply(res.error);
    const t = res.trade;
    return conn.sendMessage(
      m.chat,
      {
        text: [
          `✅ *اكتمل التبادل بنجاح بموافقة الطرفين!*`,
          `• حصل @${t.fromJid.split("@")[0]} على *${res.toChar.name}*`,
          `• حصل @${t.toJid.split("@")[0]} على *${res.fromChar.name}*`,
        ].join("\n"),
        mentions: [t.fromJid, t.toJid],
      },
      { quoted: m }
    );
  }

  if (cmd === "رفض_تبادل") {
    const res = rejectTrade(m.sender, args[0] || null);
    if (!res.ok) return m.reply(res.error);
    return m.reply(`❌ تم إلغاء/رفض عرض التبادل (${res.trade.id}) وفك حجز الشخصيات.`);
  }
};

handler.command = [
  "سحب",
  "سحب_شخصية",
  "سحب_عشري",
  "سحب10",
  "بوابات_السحب",
  "بنر",
  "البنر",
  "القدر",
  "قدر",
  "الرحمة",
  "حالة_السحب",
  "سجل_السحب",
  "شخصياتي",
  "معلومات_شخصية",
  "الابراج",
  "برج_الشخصية",
  "فريقي",
  "تشكيل_فريق",
  "زنزانة",
  "استكشاف_اثار",
  "اثاري",
  "تجهيز_اثر",
  "تطوير_اثر",
  "فك_اثر",
  "متجر_النجوم",
  "استبدال_النجوم",
  "تفضيل_شخصية",
  "تطوير_شخصية",
  "تدريب_شخصية",
  "جمع_مواد",
  "مواد_التطوير",
  "بيع_شخصية",
  "تبادل",
  "قبول_تبادل",
  "رفض_تبادل",
  "لوحة_اللاعب",
  "ترتيب_اللاعبين",
  "ترتيب_الشخصيات",
];
handler.usage = [
  "سحب_شخصية [برونزي|فضي|مميز|ذهبي|اسطوري]",
  "سحب_عشري [مميز|ذهبي|فضي|برونزي]",
  "بنر",
  "القدر",
  "سجل_السحب",
  "بوابات_السحب",
  "شخصياتي [صفحة]",
  "معلومات_شخصية <رقم>",
  "الابراج <رقم>",
  "فريقي",
  "تشكيل_فريق <رقم1> [رقم2] [رقم3]",
  "زنزانة",
  "اثاري",
  "تجهيز_اثر <رقم>",
  "تطوير_اثر <رقم>",
  "فك_اثر <رقم>",
  "متجر_النجوم",
  "استبدال_النجوم <رقم>",
  "تطوير_شخصية <رقم>",
  "تدريب_شخصية <رقم>",
  "جمع_مواد",
  "مواد_التطوير",
  "تفضيل_شخصية <رقم>",
  "بيع_شخصية <رقم>",
  "تبادل @عضو <رقمك> <رقمه>",
  "قبول_تبادل",
  "رفض_تبادل",
  "لوحة_اللاعب",
  "ترتيب_اللاعبين",
  "ترتيب_الشخصيات",
];
handler.category = "gacha";
handler.desc = "عالم شخصيات الأنمي (نظام ألعاب عالمي): بنر 50/50، القدر — SHUKUMEI (宿命) ناعم وأقصى، سحب عشري، أبراج C1-C6، فريق وتناغم عنصري، آثار وزنزانة، وغبار النجوم";

export default handler;
