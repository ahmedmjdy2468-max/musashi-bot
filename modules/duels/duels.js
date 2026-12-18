/**
 * 🔱 MUSASHI BOT · modules/duels/duels.js
 * أوامر نظام المبارزات التكتيكية (CRIT + تفاعلات عنصرية + انفجار قاضٍ) + متجر وبنر سحب الأسلحة (75/25 + المسار المصيري + الصقل R1→R5).
 */
import { IDENTITY } from "../../core/theme.js";
import { checkGroupScopeForFeature } from "../../core/groupRoles.js";
import { normalizeArabic } from "../../core/normalizeArabic.js";
import { renderLeaderboardCard } from "../../core/design/cards.js";
import { getBalance } from "../../lib/economy/currency.js";
import {
  WEAPON_CATALOG,
  WEAPON_PULL_COST,
  WEAPON_HARD_PITY,
  MAX_FATE_POINTS,
  getWeaponInfo,
  getWeaponsInventory,
  getWeaponBannerStatus,
  setEpitomizedPath,
  pullWeapon,
  pullMultiWeapons,
  refineWeapon,
  checkSignatureSynergy,
  buyWeapon,
  sellWeapon,
  equipWeapon,
  upgradeWeapon,
  createDuelChallenge,
  acceptDuel,
  rejectDuel,
  performDuelAction,
  getDuelHistory,
  getDuelLeaderboard,
} from "../../core/duels.js";
import { getFavoriteOrBestCharacter } from "../../core/gacha.js";
import { recordQuestProgress } from "../../core/quests.js";

function hpBar(hp, maxHp) {
  const ratio = maxHp > 0 ? Math.max(0, Math.min(1, hp / maxHp)) : 0;
  const filled = Math.round(ratio * 10);
  return `${"🟩".repeat(filled)}${"⬛".repeat(10 - filled)} ${hp}/${maxHp}`;
}

function formatBattleBoard(duel, lastLine = "") {
  const { p1, p2 } = duel;
  const active = duel.turnJid === p1.jid ? p1 : p2;
  const burstHint = Number(active.energy || 0) >= 100 ? " · *☄️ .انفجار (جاهز!)*" : "";
  return [
    ...(lastLine ? [lastLine, ""] : []),
    `╭─┈─┈─⟞ ⚔️ ساحة المبارزة · الجولة ${duel.round} ⟝─┈─┈─╮`,
    `┃ 🔴 @${p1.jid.split("@")[0]} · ${p1.charName}${p1.signatureMatched ? " ✨" : ""}`,
    `┃    HP: ${hpBar(p1.hp, p1.maxHp)} | ⚡ ${p1.energy || 0}%`,
    `┃    ATK ${p1.atk} | DEF ${p1.def} | 🎯 ${Math.round((p1.critRate || 0.12) * 100)}%${p1.elementAura ? ` | هالة: ${p1.elementAura}` : ""}`,
    `┃ 🔵 @${p2.jid.split("@")[0]} · ${p2.charName}${p2.signatureMatched ? " ✨" : ""}`,
    `┃    HP: ${hpBar(p2.hp, p2.maxHp)} | ⚡ ${p2.energy || 0}%`,
    `┃    ATK ${p2.atk} | DEF ${p2.def} | 🎯 ${Math.round((p2.critRate || 0.12) * 100)}%${p2.elementAura ? ` | هالة: ${p2.elementAura}` : ""}`,
    `╰─┈─┈─⟞ الدور الآن ⟝─┈─┈─╯`,
    `🎯 دور: @${duel.turnJid.split("@")[0]}`,
    `الأوامر: *.هجوم* · *.دفاع* · *.مهارة*${burstHint} · *.رفض_مبارزة* (انسحاب)`,
  ].join("\n");
}

const handler = async (m, { conn, bot, command, text = "" }) => {
  const scopeCheck = checkGroupScopeForFeature("duels", m, bot);
  if (!scopeCheck.allowed) return m.reply(scopeCheck.message);

  const cmd = normalizeArabic(command || "");
  const arg = String(text || "").trim();
  const pushName = m.pushName || m.sender.split("@")[0];

  // 0) .بنر_الاسلحة — عرض بنر الأسلحة الأسبوعي (75/25 + المسار المصيري)
  if (cmd === normalizeArabic("بنر_الاسلحة")) {
    const st = getWeaponBannerStatus(m.sender);
    const featLines = st.banner.featuredWeapons.map(
      (w, i) => `┃ *${i + 1}.* ${w.name} (${w.rarityMeta.badge})\n┃    💥 +${w.baseAtk} ATK · 🛡️ +${w.baseDef} DEF · 🌟 ${w.passiveName}`
    );
    return m.reply([
      `╭─━─┈─┈─⟞ ⚔️ بنر استدعاء الأسلحة (75/25) ⟝─┈─┈─━─╮`,
      `┃ 🔱 *${st.banner.title}*`,
      `┃`,
      `┃ 🟡 *أسلحة التوقيع المميزة (5★ Rate-Up 75/25):*`,
      ...featLines,
      `┃`,
      `┃ 🎲 *حالتك على بنر الأسلحة:*`,
      `┃   • القدر 5★: *${st.pityCounter}/${st.hardPity}*${st.inSoftPity ? " 🔥 (قدر ناعم!)" : ""}`,
      `┃   • 🎯 المسار المصيري: ${st.chartedWeapon ? `*${st.chartedWeapon.name}* (*${st.fatePoints}/${st.maxFatePoints}* نقاط مصير)` : "غير محدد (*.مسار_السلاح 1* أو *2*)"}`,
      `┃   • 🪙 سحب فردي: *${WEAPON_PULL_COST}* · عشري (×10 بخصم 10%): *${Math.round(WEAPON_PULL_COST * 10 * 0.9)}*`,
      `╰─━─┈─┈─⟞ ⚔️ ⟝─┈─┈─━─╯`,
      `📌 الأوامر: *.سحب_سلاح* · *.سحب_سلاح_عشري* · *.مسار_السلاح 1* · *.صقل_سلاح*`,
    ].join("\n"));
  }

  // 0.1) .مسار_السلاح <1|2|اسم> — تحديد المسار المصيري (Epitomized Path)
  if (cmd === normalizeArabic("مسار_السلاح")) {
    const res = setEpitomizedPath(m.sender, arg);
    if (!res.ok) return m.reply(res.error);
    return m.reply([
      `🎯 *تم تحديد المسار المصيري بنجاح!*`,
      `┃ ⚔️ السلاح المستهدف: *${res.chartedWeapon.name}*`,
      `┃ ✨ نقاط المصير الحالية: *${res.fatePoints}/${MAX_FATE_POINTS}*`,
      `┃ 💡 عند بلوغ *${MAX_FATE_POINTS}/${MAX_FATE_POINTS}* نقاط مصير، سلاحك الـ 5★ القادم مضمون 100% أنه هذا السلاح!`,
    ].join("\n"));
  }

  // 0.2) .سحب_سلاح — سحب فردي من بنر الأسلحة
  if (cmd === normalizeArabic("سحب_سلاح")) {
    const res = await pullWeapon(m.sender);
    if (!res.ok) return m.reply(res.error);
    const w = res.weapon;
    return m.reply([
      `╭─━─┈─┈─⟞ ⚔️ استدعاء سلاح! ⟝─┈─┈─━─╮`,
      `┃ ${w.rarityMeta.badge} *${w.name}* (*${w.refinementLabel}*)`,
      `┃ 💥 ATK: *+${w.atkBonus}* · 🛡️ DEF: *+${w.defBonus}*`,
      ...(w.subStat ? [`┃ 🎯 خاصية فرعية: *${w.subStat.label}*`] : []),
      `┃ 🌟 القدرة السلبية (*${w.passiveName}*): ${w.passiveDesc}`,
      ...(res.autoRefined ? [`┃ ♻️ *صقل تلقائي!* ارتفعت رتبة السلاح إلى *${w.refinementLabel}* (+استرداد ${res.refundCookies} مون)!`] : []),
      ...(res.maxRefined ? [`┃ ✨ السلاح في أقصى صقل (R5) — استرداد سخي: *+${res.refundCookies}* مون!`] : []),
      ...(res.autoEquipped ? [`┃ ✅ تم تجهيزه تلقائياً كسلاحك الأقوى!`] : []),
      `┃ 🎲 القدر — SHUKUMEI: *${res.pityCounter}/${WEAPON_HARD_PITY}* · نقاط المصير: *${res.fatePoints}/${MAX_FATE_POINTS}*`,
      `┃ 🪙 المتبقي: *${res.remainingCookies}* مون`,
      `╰─━─┈─┈─⟞ ⚔️ ⟝─┈─┈─━─╯`,
    ].join("\n"));
  }

  // 0.3) .سحب_سلاح_عشري — 10x سحب أسلحة بخصم 10%
  if (cmd === normalizeArabic("سحب_سلاح_عشري")) {
    const res = await pullMultiWeapons(m.sender);
    if (!res.ok) return m.reply(res.error);
    const rows = res.results.map(
      (r, i) => `┃ *${i + 1}.* ${r.weapon.rarityMeta.badge} *${r.weapon.name}* (${r.weapon.refinementLabel})${r.autoRefined ? " ♻️صقل" : r.isNew ? " 🆕" : " ✨R5"}`
    );
    return m.reply([
      `╭─━─┈─┈─⟞ 🌠 سحب أسلحة عشري (×${res.pullsCount}) ⟝─┈─┈─━─╮`,
      ...rows,
      `┃`,
      `┃ 🪙 التكلفة (خصم 10%): *${res.totalCost}* · المتبقي: *${res.remainingCookies}*`,
      `┃ 🎲 القدر — SHUKUMEI: *${res.pityCounter}/${WEAPON_HARD_PITY}* · نقاط المصير: *${res.fatePoints}/${MAX_FATE_POINTS}*`,
      `╰─━─┈─┈─⟞ ⚔️ ⟝─┈─┈─━─╯`,
    ].join("\n"));
  }

  // 0.4) .صقل_سلاح <رقم_الأساسي> [رقم_النسخة] — Weapon Refinement R1 → R5
  if (cmd === normalizeArabic("صقل_سلاح")) {
    const [baseSel, fodderSel] = arg.split(/\s+/).filter(Boolean);
    const res = await refineWeapon(m.sender, baseSel || null, fodderSel || null);
    if (!res.ok) return m.reply(res.error);
    const w = res.weapon;
    return m.reply([
      `🔥 *تم صقل السلاح بنجاح (Refinement)!*`,
      `┃ ${w.name}: *R${res.previousRank} → ${w.refinementLabel}* (قوة القدرة السلبية ×${w.refineMult})`,
      `┃ 💥 ATK: *+${w.atkBonus}* · 🛡️ DEF: *+${w.defBonus}*`,
      `┃ 🌟 القدرة (*${w.passiveName}*): ${w.passiveDesc}`,
    ].join("\n"));
  }

  // 1) .متجر_الاسلحة — عرض متجر الأسلحة بالأسعار والشروط
  if (cmd === normalizeArabic("متجر_الاسلحة")) {
    const balance = getBalance(global.db?.users?.[m.sender]); // رصيد موحّد mon+قديم
    const items = WEAPON_CATALOG.filter((w) => w.price > 0 && !w.gachaOnly).map(
      (w) =>
        `┃ *${w.index}.* ${w.name} (${w.rarity})\n┃    🪙 السعر: *${w.price}*${w.minLevel > 0 ? ` · 🔒 *Lv.${w.minLevel}+*` : ""} · 💥 +${w.baseAtk} ATK · 🛡️ +${w.baseDef} DEF\n┃    🌟 ${w.passiveName}: ${w.subStat?.label || ""}`
    );
    return m.reply([
      `╭─┈─┈─⟞ ⚒️ متجر أسلحة الساموراي ⟝─┈─┈─╮`,
      `┃ 🪙 رصيدك الحالي: *${balance}* مون`,
      `┃`,
      ...items,
      `╰─┈─┈─⟞ ⚔️ ⟝─┈─┈─╯`,
      `📌 للشراء: *.شراء_سلاح <رقم>* · لبنر الأسلحة الحصرية 5★: *.بنر_الاسلحة*`,
      `📦 لمخزونك: *.اسلحتي* · للصقل R1→R5: *.صقل_سلاح* · للتجهيز: *.تجهيز_سلاح <رقم>*`,
      `> *${IDENTITY.signature}*`,
    ].join("\n"));
  }

  // 2) .شراء_سلاح <رقم>
  if (cmd === normalizeArabic("شراء_سلاح")) {
    const res = await buyWeapon(m.sender, arg);
    if (!res.ok) return m.reply(res.error);
    const w = res.weapon;
    return m.reply([
      `⚒️ *تم شراء سلاح جديد بنجاح!*`,
      `┃ ${w.name} (*Lv.${w.level} · ${w.refinementLabel}*)`,
      `┃ 💥 ATK: *+${w.atkBonus}* · 🛡️ DEF: *+${w.defBonus}*`,
      `┃ 🌟 القدرة: *${w.passiveName}* (${w.passiveDesc})`,
      `┃ ${res.autoEquipped ? "✅ تم تجهيزه تلقائياً للمبارزات!" : `📦 أُضيف في الخانة #${res.slot} (جهّزه عبر *.تجهيز_سلاح ${res.slot}*)`}`,
      `┃ 🪙 رصيدك المتبقي: *${res.remainingCookies}* مون`,
    ].join("\n"));
  }

  // 3) .اسلحتي — عرض مخزون أسلحة العضو
  if (cmd === normalizeArabic("اسلحتي")) {
    const inv = getWeaponsInventory(m.sender);
    const lines = inv.weapons.map(
      (w) =>
        `*${w.slot}.* ${w.equipped ? "✅ " : ""}${w.name} (Lv.${w.level} *${w.refinementLabel}*) — 💥 +${w.atkBonus} | 🛡️ +${w.defBonus}${w.sellable ? ` | 💰 بيع: ${w.sellValue}` : " | بداية"}`
    );
    return m.reply([
      `╭─┈─┈─⟞ 🎒 ترسانة أسلحتك (${inv.weapons.length}) ⟝─┈─┈─╮`,
      ...lines.map((l) => `┃ ${l}`),
      `╰─┈─┈─⟞ ⚔️ ⟝─┈─┈─╯`,
      `• تجهيز: *.تجهيز_سلاح <رقم>* · تطوير: *.تطوير_سلاح* · صقل R1→R5: *.صقل_سلاح <رقم>*`,
      `• بيع: *.بيع_سلاح <رقم>* · المتجر: *.متجر_الاسلحة* · بنر 5★: *.بنر_الاسلحة*`,
    ].join("\n"));
  }

  // 4) .تجهيز_سلاح <رقم>
  if (cmd === normalizeArabic("تجهيز_سلاح")) {
    if (!arg) return m.reply("⚔️ اكتب رقم السلاح من *.اسلحتي*. مثال: *.تجهيز_سلاح 2*");
    const res = equipWeapon(m.sender, arg);
    if (!res.ok) return m.reply(res.error);
    const char = getFavoriteOrBestCharacter(m.sender);
    const syn = checkSignatureSynergy(char, res.weapon);
    return m.reply(
      `✅ تم تجهيز *${res.weapon.name}* (Lv.${res.weapon.level} ${res.weapon.refinementLabel} · 💥 +${res.weapon.atkBonus} ATK · 🛡️ +${res.weapon.defBonus} DEF)!` +
      (syn.matched ? `\n✨ *${syn.label} مفعّل مع ${char.name}!* (+20% ATK · +12% CRIT DMG · +10% Skill DMG)` : "")
    );
  }

  // 5) .بيع_سلاح <رقم> [تأكيد]
  if (cmd === normalizeArabic("بيع_سلاح")) {
    const argNorm = normalizeArabic(String(arg || "").trim());
    const wantsConfirm = argNorm.includes("تاكيد") || argNorm.includes("تأكيد");
    const sellArg = wantsConfirm
      ? String(arg || "").trim().replace(/تاكيد|تأكيد/g, "").trim()
      : arg;
    const res = await sellWeapon(m.sender, sellArg, { confirm: wantsConfirm });
    if (!res.ok) return m.reply(res.error);
    return m.reply(
      `💰 تم بيع *${res.sold.name}* (Lv.${res.sold.level} ${res.sold.refinementLabel}) مقابل *+${res.gainedCookies}* مون!\n🪙 رصيدك الحالي: *${res.balance}* مون.`
    );
  }

  // 6) .سلاح — عرض السلاح المجهّز حالياً
  if (cmd === normalizeArabic("سلاح")) {
    const w = getWeaponInfo(m.sender);
    const char = getFavoriteOrBestCharacter(m.sender);
    const syn = checkSignatureSynergy(char, w);
    return m.reply([
      `╭─┈─┈─⟞ ${w.icon} سلاحك المجهّز حالياً ⟝─┈─┈─╮`,
      `┃ ⚔️ السلاح: *${w.name}* (${w.rarityMeta.badge})`,
      `┃ 📊 المستوى: *Lv.${w.level}*${w.isMax ? " (الحد الأقصى ✨)" : ""} · الصقل: *${w.refinementLabel}/R5*`,
      `┃ 💥 زيادة الهجوم: *+${w.atkBonus} ATK* · 🛡️ الدفاع: *+${w.defBonus} DEF*`,
      ...(w.subStat ? [`┃ 🎯 الخاصية الفرعية: *${w.subStat.label}* (×${w.refineMult})`] : []),
      `┃ 🌟 القدرة السلبية (*${w.passiveName}*): ${w.passiveDesc}`,
      ...(syn.matched ? [`┃ ✨ *${syn.label} مفعّل!* (+20% ATK · +12% CRIT DMG)`] : []),
      ...(!w.isMax ? [`┃ 🪙 تكلفة التطوير التالي: *${w.upgradeCost}* مون`] : []),
      ...(w.sellable ? [`┃ 💰 قيمة البيع: *${w.sellValue}* مون`] : []),
      `╰─┈─┈─⟞ ⚔️ ⟝─┈─┈─╯`,
      `> للتطوير: *.تطوير_سلاح* · للصقل: *.صقل_سلاح* · لبنر الأسلحة: *.بنر_الاسلحة*`,
    ].join("\n"));
  }

  // 7) .تطوير_سلاح
  if (cmd === normalizeArabic("تطوير_سلاح")) {
    const res = await upgradeWeapon(m.sender);
    if (!res.ok) return m.reply(res.error);
    const w = res.weapon;
    return m.reply([
      `🔥 *تم شحذ وتطوير سلاحك بنجاح!*`,
      `┃ ⚔️ السلاح الآن: *${w.name}* (*Lv.${w.level} · ${w.refinementLabel}*)`,
      `┃ 💥 ATK: *+${w.atkBonus}* · 🛡️ DEF: *+${w.defBonus}*`,
      `┃ 🪙 التكلفة: ${res.cost} · رصيدك المتبقي: *${res.remainingCookies}*`,
    ].join("\n"));
  }

  // 8) .مبارزة @عضو
  if (cmd === normalizeArabic("مبارزة")) {
    if (!m.isGroup) return m.reply("⚔️ المبارزات الجماعية تعمل داخل المجموعات فقط.");
    const target = m.mentionedJid?.[0] || m.quoted?.sender;
    if (!target) {
      return m.reply("⚔️ منشن خصمك أو ردّ على رسالته لبدء تحدي المبارزة!\nمثال: *.مبارزة @عضو*");
    }
    const res = createDuelChallenge({
      chatId: m.chat,
      challengerJid: m.sender,
      challengerName: pushName,
      targetJid: target,
    });
    if (!res.ok) return m.reply(`❌ ${res.error}`);
    const d = res.duel;
    return conn.sendMessage(
      m.chat,
      {
        text: [
          `⚔️ *تحدي مبارزة رسمي!*`,
          `╭─┈─┈─⟞ ⛩️ ساحة الساموراي ⟝─┈─┈─╮`,
          `┃ 🔴 المتحدّي: @${d.p1.jid.split("@")[0]} (${d.p1.charName})`,
          ...(d.p1.resonanceName ? [`┃    🔮 التناغم: ${d.p1.resonanceName}`] : []),
          `┃ 🔵 الخصم: @${d.p2.jid.split("@")[0]} (${d.p2.charName})`,
          ...(d.p2.resonanceName ? [`┃    🔮 التناغم: ${d.p2.resonanceName}`] : []),
          `┃ ⏳ المهلة للرد: 90 ثانية`,
          `╰─┈─┈─⟞ ⚔️ ⟝─┈─┈─╯`,
          `✅ لقبول التحدي يكتب @${d.p2.jid.split("@")[0]}: *.قبول_مبارزة*`,
          `❌ للرفض: *.رفض_مبارزة*`,
        ].join("\n"),
        mentions: [d.p1.jid, d.p2.jid],
      },
      { quoted: m }
    );
  }

  // 9) .قبول_مبارزة
  if (cmd === normalizeArabic("قبول_مبارزة")) {
    const res = await acceptDuel(m.sender);
    if (!res.ok) return m.reply(res.error);
    const d = res.duel;
    return conn.sendMessage(
      m.chat,
      {
        text: formatBattleBoard(d, `🔥 *بدأت المبارزة بين @${d.p1.jid.split("@")[0]} و @${d.p2.jid.split("@")[0]}!*`),
        mentions: [d.p1.jid, d.p2.jid],
      },
      { quoted: m }
    );
  }

  // 10) .رفض_مبارزة
  if (cmd === normalizeArabic("رفض_مبارزة")) {
    const res = rejectDuel(m.sender);
    if (!res.ok) return m.reply(res.error);
    return conn.sendMessage(
      m.chat,
      {
        text: res.wasActive
          ? `🏳️ انسحب @${m.sender.split("@")[0]} وانتهت المبارزة بدون مكافآت.`
          : `❌ تم رفض/إلغاء تحدي المبارزة بنجاح.`,
        mentions: [res.duel.p1.jid, res.duel.p2.jid],
      },
      { quoted: m }
    );
  }

  // 11) .هجوم / .دفاع / .مهارة / .انفجار (Ultimate Burst)
  if ([
    normalizeArabic("هجوم"),
    normalizeArabic("دفاع"),
    normalizeArabic("مهارة"),
    normalizeArabic("انفجار"),
    normalizeArabic("ضربة_قاضية"),
  ].includes(cmd)) {
    const action =
      cmd === normalizeArabic("دفاع")
        ? "defend"
        : cmd === normalizeArabic("مهارة")
        ? "skill"
        : (cmd === normalizeArabic("انفجار") || cmd === normalizeArabic("ضربة_قاضية"))
        ? "burst"
        : "attack";
    const res = await performDuelAction(m.sender, action);
    if (!res.ok) return m.reply(res.error);

    if (res.finished) {
      recordQuestProgress(res.winner.jid, "duel", 1);
      recordQuestProgress(res.winner.jid, "duel_win", 1);
      recordQuestProgress(res.loser.jid, "duel", 1);

      const rewardBlock = res.practice
        ? `ℹ️ (مبارزة ودّية — تم بلوغ حد المكافآت بين نفس الخصمين هذه الساعة)`
        : `🎁 مكافأة المنتصر: *+${res.rewardCookies} مون* و *+${res.rewardXp} XP* و *+1 جوهر تطوير*\n🎁 خبرة المشاركة للخاسر: *+${res.loserXp} XP*`;

      return conn.sendMessage(
        m.chat,
        {
          text: [
            res.summary,
            ``,
            `╭─┈─┈─⟞ 🏆 انتهت المبارزة! ⟝─┈─┈─╮`,
            `┃ 👑 المنتصر: @${res.winner.jid.split("@")[0]} (${res.winner.charName})`,
            `┃ 💀 المهزوم: @${res.loser.jid.split("@")[0]} (${res.loser.charName})`,
            `┃ 🔄 عدد الجولات: *${res.duel.round}*`,
            `╰─┈─┈─⟞ ⚔️ ⟝─┈─┈─╯`,
            rewardBlock,
            `> *${IDENTITY.signature}*`,
          ].join("\n"),
          mentions: [res.winner.jid, res.loser.jid],
        },
        { quoted: m }
      );
    }

    return conn.sendMessage(
      m.chat,
      {
        text: formatBattleBoard(res.duel, res.summary),
        mentions: [res.duel.p1.jid, res.duel.p2.jid],
      },
      { quoted: m }
    );
  }

  // 12) .سجل_المبارزات
  if (cmd === normalizeArabic("سجل_المبارزات")) {
    const history = getDuelHistory(10);
    if (!history.length) return m.reply("📜 لا توجد مبارزات مكتملة في السجل حتى الآن. ابدأ مبارزة بالأمر *.مبارزة @عضو*!");
    const lines = history.map(
      (h, i) => `*${i + 1}.* 🏆 @${h.winnerJid.split("@")[0]} هزم @${h.loserJid.split("@")[0]} (${h.rounds} جولة)`
    );
    const mentions = [...new Set(history.flatMap((h) => [h.winnerJid, h.loserJid]))];
    return conn.sendMessage(
      m.chat,
      { text: `📜 *آخر ${history.length} مبارزات مسجّلة*\n\n${lines.join("\n")}\n\n> *${IDENTITY.signature}*`, mentions },
      { quoted: m }
    );
  }

  // 13) .ترتيب_المبارزين
  if (cmd === normalizeArabic("ترتيب_المبارزين")) {
    const top = getDuelLeaderboard(10);
    if (!top.length) return m.reply("🏆 لا يوجد مبارزون منتصرون بعد. تحدَّ خصماً بالأمر *.مبارزة @عضو*!");
    const lines = top.map(
      (u, i) => `*${i + 1}.* @${u.jid.split("@")[0]} — 🏆 *${u.wins}* فوز | 💀 ${u.losses} خسارة | 🔥 سلسلة: ${u.bestStreak}`
    );
    const caption = `⚔️ *لوحة ترتيب أقوى المبارزين*\n\n${lines.join("\n")}\n\n> *${IDENTITY.signature}*`;
    const png = await renderLeaderboardCard({
      title: "أقوى مبارزي MUSASHI",
      subtitle: "ترتيب الأبطال حسب عدد انتصارات المبارزات",
      entries: top.slice(0, 5).map((u, i) => ({
        rank: i + 1,
        name: u.name,
        score: `${u.wins} فوز`,
      })),
    }).catch(() => null);

    if (png) {
      return conn.sendMessage(m.chat, { image: png, caption, mentions: top.map((u) => u.jid) }, { quoted: m });
    }
    return conn.sendMessage(m.chat, { text: caption, mentions: top.map((u) => u.jid) }, { quoted: m });
  }
};

handler.command = [
  "مبارزة",
  "قبول_مبارزة",
  "رفض_مبارزة",
  "هجوم",
  "دفاع",
  "مهارة",
  "انفجار",
  "ضربة_قاضية",
  "سلاح",
  "تطوير_سلاح",
  "صقل_سلاح",
  "بنر_الاسلحة",
  "مسار_السلاح",
  "سحب_سلاح",
  "سحب_سلاح_عشري",
  "متجر_الاسلحة",
  "شراء_سلاح",
  "اسلحتي",
  "تجهيز_سلاح",
  "بيع_سلاح",
  "سجل_المبارزات",
  "ترتيب_المبارزين",
];
handler.usage = [
  "مبارزة @عضو",
  "قبول_مبارزة",
  "رفض_مبارزة",
  "هجوم",
  "دفاع",
  "مهارة",
  "انفجار",
  "بنر_الاسلحة",
  "مسار_السلاح <1|2>",
  "سحب_سلاح",
  "سحب_سلاح_عشري",
  "صقل_سلاح <رقم>",
  "متجر_الاسلحة",
  "شراء_سلاح <رقم>",
  "اسلحتي",
  "تجهيز_سلاح <رقم>",
  "بيع_سلاح <رقم>",
  "سلاح",
  "تطوير_سلاح",
  "سجل_المبارزات",
  "ترتيب_المبارزين",
];
handler.category = "duels";
handler.desc = "نظام المبارزات التكتيكية (تفاعلات عنصرية وانفجار قاضٍ) + بنر سحب الأسلحة 75/25 والمسار المصيري والصقل R1-R5 ومتجر الأسلحة";

export default handler;
