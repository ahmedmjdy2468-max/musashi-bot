/**
 * 🔱 MUSASHI BOT · modules/bank/gifts.js
 * هدايا بين الأعضاء بالمون: .هدايا · .اهداء @عضو <رقم الهدية> [رسالة] · .صندوق_الهدايا
 */
import { IDENTITY } from "../../core/theme.js";
import { withLock } from "../../core/locks.js";
import { spendCookies, earnCookies } from "../../core/economy.js";
import { normalizeArabic } from "../../core/normalizeArabic.js";
import { GIFT_CATALOG, findGift, sendGift, getInbox, getCollection } from "../../lib/polish/gifts.js";
import { recordSeasonActivity } from "../../lib/polish/seasons.js";
import { card, listCard, errorAr, cooldownAr, fmtCookies } from "../../lib/ui/index.js";

const wallet = { spend: spendCookies, earn: earnCookies };
const mention = (jid) => `@${String(jid).split("@")[0]}`;

const handler = async (m, { conn, args = [], command, prefix = "." }) => {
  const cmd = normalizeArabic(command || "");

  if (cmd === normalizeArabic("صندوق_الهدايا")) {
    const inbox = getInbox(m.sender, { limit: 10 });
    const collection = getCollection(m.sender);
    const lines = [];
    if (collection.length) {
      lines.push(`🎴 *مجموعتك:* ${collection.map((c) => `${c.gift.icon} ${c.gift.name} ×${c.count}`).join(" · ")}`, { gap: true });
    }
    if (!inbox.length) lines.push("صندوقك فارغ بعد. الهدايا تصلك من الأعضاء عبر أمر الإهداء.");
    for (const e of inbox) {
      lines.push(`${e.gift.icon} *${e.gift.name}* من ${mention(e.from)}${e.note ? `\n    «${e.note}»` : ""}`);
    }
    return conn.sendMessage(m.chat, {
      text: card({ title: "صندوق الهدايا", icon: "🎁", lines, footer: IDENTITY.signature }),
      mentions: inbox.map((e) => e.from),
    }, { quoted: m }).catch(() => m.reply(card({ title: "صندوق الهدايا", icon: "🎁", lines, footer: IDENTITY.signature })));
  }

  if (cmd === normalizeArabic("اهداء")) {
    const target = m.mentionedJid?.[0] || m.quoted?.sender;
    const rest = (args || []).filter((a) => !String(a).startsWith("@"));
    const gift = findGift(rest[0]);
    if (!target || !gift) {
      return m.reply(errorAr("invalid_input", {
        hint: `الصيغة: *${prefix}اهداء @عضو <رقم الهدية> [رسالة]* — اعرض القائمة بـ *${prefix}هدايا*.`,
      }));
    }
    const note = rest.slice(1).join(" ").trim();
    const { locked, result } = await withLock(`gift:${m.sender}`, () =>
      sendGift({ from: m.sender, to: target, giftId: gift.id, note, wallet }));
    if (locked) return m.reply("⏳ جارٍ إرسال هديتك، انتظر لحظة.");
    if (!result.ok) {
      if (result.code === "cooldown") return m.reply(cooldownAr(result.remainingMs, "إرسال هدية جديدة"));
      return m.reply(errorAr(result.code, {
        detail: result.code === "not_enough_cookies" ? `سعر الهدية ${fmtCookies(gift.price)}.` : "",
        hint: result.code === "daily_limit" ? "الحد اليومي: ١٠ هدايا." : "",
      }));
    }
    recordSeasonActivity(m.sender, "gift");
    const text = card({
      title: "وصلت هدية!",
      icon: gift.icon,
      footer: IDENTITY.signature,
      lines: [
        `${mention(m.sender)} أهدى ${mention(target)}:`,
        `${gift.icon} *${gift.name}* — _${gift.desc}_`,
        note ? `💌 «${note.slice(0, 120)}»` : null,
        `رصيد المُهدي الآن: ${fmtCookies(result.balance)}`,
      ],
    });
    return conn.sendMessage(m.chat, { text, mentions: [m.sender, target] }, { quoted: m })
      .catch(() => m.reply(text));
  }

  // .هدايا — الكتالوج
  return m.reply(listCard({
    title: "متجر الهدايا",
    icon: "🎁",
    footer: IDENTITY.signature,
    items: GIFT_CATALOG.map((g) => ({
      title: `${g.icon} *${g.name}* — ${fmtCookies(g.price)}`,
      desc: g.desc,
    })),
  }) + `\n💡 للإهداء: *${prefix}اهداء @عضو <رقم الهدية> [رسالة]*`);
};

handler.command = ["هدايا", "اهداء", "صندوق_الهدايا"];
handler.usage = ["هدايا", "اهداء @عضو 2 أحسنت", "صندوق_الهدايا"];
handler.category = "bank";
handler.desc = "إهداء هدايا تذكارية للأعضاء بالمون وعرض صندوق هداياك ومجموعتك";

export default handler;
