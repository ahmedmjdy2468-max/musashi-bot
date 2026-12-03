/**
 * 🎁 MUSASHI BOT · modules/gacha/redeem.js
 * أمر اللاعب لاستبدال أكواد الجوائز (إضافي بالكامل — لا يمس أي أمر قديم):
 * .استخدام_كود <الكود>  →  استلام الجائزة مرتبطة بالمخزون والبنك تلقائياً.
 * .تذاكري               →  عرض رصيد تذاكر السحب.
 */

import { MENU_BORDER, creditLine } from "../../core/menuStyle.js";
import { redeemGiftCode, describeReward } from "../../core/giftCodes.js";
import { getGachaTickets } from "../../core/gacha.js";

const handler = async (m, { text = "" }) => {
  const raw = String(text || "").trim();
  const parts = raw.split(/\s+/).filter(Boolean);

  // .تذاكري — عرض رصيد تذاكر السحب
  if (parts[0] && parts[0].replace(/[.]/g, "") === "تذاكري") {
    const t = getGachaTickets(m.sender);
    return m.reply(
      [
        MENU_BORDER,
        "┃🎫19 〘 تذاكر السحب 〙",
        MENU_BORDER,
        `> 🎫 رصيدك الحالي: *${t}* تذكرة`,
        t > 0 ? "> ✨ استخدمها مع السحب: *.سحب تذكرة <بوابة>* (تتجاوز الكلفة، لا الكولداون)" : "> 💡 تُمنح التذاكر من أكواد الجوائز والفعاليات فقط",
        MENU_BORDER,
        `> *${creditLine()}*`,
      ].join("\n")
    );
  }

  if (!parts.length) {
    return m.reply(
      [
        MENU_BORDER,
        "┃🎁19 〘 أكواد الجوائز 〙",
        MENU_BORDER,
        "> اكتب: *.استخدام_كود <الكود>*",
        "> مثال: *.استخدام_كود MUSASHI-GIFT-2026*",
        "> 🎁 الأكواد توزّعها إدارة البوت في المجموعات والفعاليات",
        "> 🛡️ لا يمكن استلام نفس الجائزة مرتين",
        MENU_BORDER,
        `> *${creditLine()}*`,
      ].join("\n")
    );
  }

  const code = parts[0];
  const res = await redeemGiftCode(m.sender, code, { chatJid: m.chat });
  if (!res.ok) return m.reply(res.error);

  return m.reply(
    [
      MENU_BORDER,
      "┃🎉 〘 تم استلام الجائزة! 〙",
      MENU_BORDER,
      `> 🎫 الكود: *${res.code}*`,
      `> 🎁 الجائزة: ${res.rewardDesc || describeReward({})}`,
      res.summary ? `> ✅ ${res.summary}` : "",
      `> 📊 الاستخدام: ${res.uses}/${res.maxUses}`,
      MENU_BORDER,
      `> *${creditLine()}*`,
    ].filter(Boolean).join("\n")
  );
};

handler.command = ["استخدام_كود", "تذاكري"]; // "كود" محجوز للأمر القديم modules/owner/Viewcode.js — لا تعارض
handler.usage = [".استخدام_كود <الكود>", ".تذاكري"];
handler.category = "gacha";
handler.register = true;
handler.desc = "استبدال أكواد الجوائز (شخصيات، أسلحة، أموال، تذاكر سحب، مواد) + عرض رصيد تذاكر السحب.";
export default handler;
