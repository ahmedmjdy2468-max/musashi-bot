/**
 * 🔱 MUSASHI BOT · modules/bank/shop.js
 * أوامر المتجر العام والحقيبة والرصيد والتحويل الآمن للمون.
 */
import { IDENTITY } from "../../core/theme.js";
import { assertFeatureOrReply } from "../../core/features.js";
import { normalizeArabic } from "../../core/normalizeArabic.js";
import { getSamuraiProfile } from "../../core/samurai.js";
import { getUserMaterials } from "../../core/gacha.js";
import {
  SHOP_ITEMS,
  getShopCatalog,
  TRANSFER_TAX_RATE,
  getUserBag,
  buyShopItem,
  useShopItem,
} from "../../core/shop.js";
import { classicTransfer } from "../../lib/bankWeb.js";
import { walletOf } from "../../lib/bank/bankCore.js";

const handler = async (m, { conn, command, text = "" }) => {
  const gate = assertFeatureOrReply("bank", m);
  if (gate !== true) return m.reply(gate);

  const cmd = normalizeArabic(command || "");
  const arg = String(text || "").trim();

  // 1) .رصيدي
  if (cmd === normalizeArabic("رصيدي")) {
    const sam = getSamuraiProfile(m.sender);
    const bag = getUserBag(m.sender);
    const boostLeft = Math.max(0, Number(bag.buffs?.xpBoostUntil || 0) - Date.now());
    const boostTxt = boostLeft > 0 ? `🧪 ×2 XP نشطة (${Math.ceil(boostLeft / 60000)} دقيقة)` : "غير مفعّلة";
    const shieldTxt = Number(bag.buffs?.shieldCharges || 0) > 0 ? `🛡️ ${bag.buffs.shieldCharges} شحنات` : "بلا درع";

    return m.reply([
      `╭─┈─┈─⟞ 💰 خزنة المحارب ⟝─┈─┈─╮`,
      `┃ 🪙 المون: *${sam.mon}*`,
      `┃ ⭐ الخبرة: *${sam.xp}* / ${sam.nextXp} XP (Lv.${sam.level})`,
      `┃ ⛩️ الرتبة: *${sam.rankName}*`,
      `┃ 👑 العضوية: ${bag.premium ? "*نخبة الساموراي (VIP +15%)*" : "محارب عادي"}`,
      `┃ 🧪 الجرعة: ${boostTxt}`,
      `┃ 🛡️ الحماية: ${shieldTxt}`,
      `┃ 🎒 عناصر الحقيبة: *${bag.items.reduce((s, i) => s + i.quantity, 0)}*`,
      `╰─┈─┈─⟞ ⚔️ ⟝─┈─┈─╯`,
      `> للمتجر: *.المتجر* · لمتجر الأسلحة: *.متجر_الاسلحة* · لبوابات السحب: *.بوابات_السحب*`,
    ].join("\n"));
  }

  // 2) .المتجر
  if (cmd === normalizeArabic("المتجر")) {
    const balance = walletOf(global.db?.users?.[m.sender]); // mon+cookies القديم بلا ازدواج ولا إخفاء
    const catalog = getShopCatalog();
    const trendIcon = (t) => (t === "up" ? "📈" : t === "down" ? "📉" : "➖");
    const rows = catalog.map(
      (it) =>
        `┃ *${it.index}.* ${it.name}\n┃    🪙 السعر اليوم: *${it.price}* مون ${trendIcon(it.trend)} (${it.changePercent >= 0 ? "+" : ""}${it.changePercent}% من الأساسي ${it.basePrice})${it.minLevel > 0 ? ` · 🔒 *Lv.${it.minLevel}+*` : ""}\n┃    > ${it.desc}`
    );
    return m.reply([
      `╭─┈─┈─⟞ 🏪 متجر إمبراطورية MUSASHI ⟝─┈─┈─╮`,
      `┃ 🪙 رصيدك الحالي: *${balance}* مون`,
      `┃`,
      ...rows,
      `╰─┈─┈─⟞ ⚔️ ⟝─┈─┈─╯`,
      `📌 للشراء: *.شراء <رقم>* · لعرض حقيبتك: *.حقيبتي* · للاستخدام: *.استخدام <رقم>*`,
      `⚔️ لمتجر الأسلحة: *.متجر_الاسلحة*`,
      `> *${IDENTITY.signature}*`,
    ].join("\n"));
  }

  // 3) .شراء <رقم>
  if (cmd === normalizeArabic("شراء")) {
    const res = await buyShopItem(m.sender, arg);
    if (!res.ok) return m.reply(res.error);
    return m.reply([
      `✅ *تم شراء العنصر بنجاح!*`,
      `┃ 🎁 العنصر: *${res.item.name}* (في حقيبتك الآن: ${res.quantity})`,
      `┃ 🪙 رصيدك المتبقي: *${res.remainingMon}* مون`,
      `> لتفعيله اكتب: *.حقيبتي* ثم *.استخدام <رقم>*`,
    ].join("\n"));
  }

  // 4) .حقيبتي / .الحقيبة
  if (cmd === normalizeArabic("حقيبتي") || cmd === normalizeArabic("الحقيبة")) {
    const bag = getUserBag(m.sender);
    const mats = getUserMaterials(m.sender);
    const lines = bag.items.length
      ? bag.items.map((it) => `┃ *${it.slot}.* ${it.name} — الكمية: *×${it.quantity}*`)
      : ["┃ 📭 لا توجد عناصر مشتراة في حقيبتك حالياً."];
    return m.reply([
      `╭─━─┈─┈─⟞ 🎒 حقيبة المحارب ⟝─┈─┈─━─╮`,
      ...lines,
      `┃`,
      `┃ 🔮 *مواد تطوير الشخصيات:*`,
      `┃   • جوهر التطوير: *${mats.essence}* · حجر الروح: *${mats.spiritStone}* · نواة التنين: *${mats.dragonCore}*`,
      `╰─━─┈─┈─⟞ ⚔️ ⟝─┈─┈─━─╯`,
      `📌 لتفعيل أي عنصر: *.استخدام <رقم>* · للمتجر: *.المتجر*`,
    ].join("\n"));
  }

  // 5) .استخدام <رقم>
  if (cmd === normalizeArabic("استخدام")) {
    const res = await useShopItem(m.sender, arg);
    if (!res.ok) return m.reply(res.error);
    return m.reply(`${res.message}\n> *${IDENTITY.signature}*`);
  }

  // 6) .تحويل_مون @عضو <مبلغ>
  if (cmd === normalizeArabic("تحويل_قديم")) {
    const target = m.mentionedJid?.[0] || m.quoted?.sender;
    const nums = arg
      .replace(/@\d+/g, "")
      .trim()
      .split(/\s+/)
      .filter(Boolean);
    const amountRaw = nums[0];
    if (!target || !amountRaw) {
      return m.reply(
        `💸 *تحويل المون الآمن* (ضريبة ${Math.round(TRANSFER_TAX_RATE * 100)}% لمنع التلاعب)\nالاستخدام: *.تحويل_مون @عضو <المبلغ>*\nمثال: *.تحويل_مون @أحمد 200*`
      );
    }
    // نفس التحويل الكلاسيكي الآمن: idempotency من معرّف الرسالة + حد يومي موحّد + مبلغ صارم
    const res = await classicTransfer(m.sender, target, amountRaw, { idemKey: m.id ? `classic:transfer:${m.id}` : "" });
    if (!res.ok) return m.reply(`❌ ${res.error}`);
    return conn.sendMessage(
      m.chat,
      {
        text: [
          `💸 *تم تحويل المون بنجاح!*`,
          `┃ 📤 من: @${m.sender.split("@")[0]}`,
          `┃ 📥 إلى: @${target.split("@")[0]}`,
          `┃ 🪙 الصافي الواصل: *+${res.net}* مون (ضريبة ${res.tax})`,
          `┃ 💰 رصيدك المتبقي: *${res.senderBalance}* مون`,
        ].join("\n"),
        mentions: [m.sender, target],
      },
      { quoted: m }
    );
  }
};

handler.command = ["المتجر", "شراء", "حقيبتي", "الحقيبة", "استخدام", "رصيدي", "تحويل_قديم"] // تحويل_مون في bank_ops بحدود ورسوم متوازنة;
handler.usage = [
  "المتجر",
  "شراء <رقم>",
  "حقيبتي",
  "استخدام <رقم>",
  "رصيدي",
  "تحويل_قديم @عضو <مبلغ>",
]; // تحويل_مون في bank_ops
handler.category = "bank";
handler.desc = "المتجر العام للعناصر النادرة، الحقيبة، كشف الرصيد، وتحويل المون الآمن";

export default handler;
