/**
 * 🔱 MUSASHI BOT · modules/weapons/portal.js
 * بوابة متجر الأسلحة التفاعلية:
 * - .الاسلحة / .سلاحي → (.متجر_الاسلحة القديمة تبقى لمتجر duels النصي) بطاقة تفاعلية تفتح متجر الأسلحة في الويب
 *   (open_webview داخل واتساب + cta_url للمتصفح + quick_reply).
 * - .ترقية <رقم> → ترقية مستوى سلاح (نفس دوال الويب حرفياً عبر core/weapons.js).
 * - .تطوير <رقم> → تطوير/تهذيب الصقل R1→R5 بحجارة الروح (نفس دوال الويب).
 * في المجموعات: الرابط يُرسل في الخاص فقط + إشعار نصي بلا روابط (نمط بوابة البنك).
 */
import { IDENTITY } from "../../core/theme.js";
import { openWebviewButton, quickReplyButton, ctaUrlButton, sendInteractiveCard, webCtaFallback } from "../../lib/interactive.js";
import { weaponsLink } from "../../lib/gamesWeb.js";
import { ensureBankAccount } from "../../lib/bankWeb.js";
import { buyWeaponShared, upgradeWeaponShared, enhanceWeaponShared } from "../../core/weapons.js";
import { getWeaponInfo } from "../../core/duels.js";
import { MENU_BORDER, creditLine } from "../../core/menuStyle.js";
import { buildSectionHtml, sendHtmlAppMessage } from "../../lib/htmlApp.js";

const CARD_COMMANDS = ["الاسلحة", "سلاحي"]; // .متجر_الاسلحة مملوكة لمتجر duels النصي القديم — لا تُلمس

async function sendPortal(m, conn) {
  const acc = ensureBankAccount(m.sender);
  if (!acc) return m.reply("⚠️ تعذّر فتح حسابك.");
  const user = global.db?.users?.[m.sender] || {};
  const wallet = Number(user.cookies || 0);
  const bank = Number(acc.balance || 0);
  const w = getWeaponInfo(m.sender);
  const url = weaponsLink(m.chat, m.sender, m.pushName || m.sender.split("@")[0]);
  const urlLabel = url
    ? "> ♾️ الرابط مفتوح دائماً — لا تنتهي صلاحيته"
    : "> ⚙️ خدمة ويب غير مهيأة — اطلب من المالك ضبط GAMES_URL (HTTPS عام)";

  const body = [
    MENU_BORDER,
    `┃⚔️🌹19 〘 متجر الأسلحة 〙`,
    MENU_BORDER,
    `> ⚔️ *سلاحك المجهّز:* ${w.name} (${w.rarityMeta?.badge || ""})`,
    `> 📈 *المستوى:* Lv.${w.level} · ${w.refinementLabel}`,
    `> 💥 *ATK:* +${w.atkBonus} · 🛡️ *DEF:* +${w.defBonus}`,
    `> 👛 *المحفظة:* ${wallet} مون · 🏦 *البنك:* ${bank} مون`,
    "",
    `> 🛒 شراء · 📈 ترقية · 💎 تطوير — كل ذلك من صفحة واحدة`,
    `> ${urlLabel.replace("> ", "")}`,
    MENU_BORDER,
    `> *${creditLine()}*`,
  ].join("\n");

  const isGroup = String(m.chat || "").endsWith("@g.us");
  const targetJid = isGroup ? m.sender : m.chat;
  const htmlOk = await sendHtmlAppMessage(m, conn, {
    jid: targetJid, title: "متجر أسلحة MUSASHI", label: "⚔️ اضغط لفتح الأسلحة",
    html: buildSectionHtml({
      icon: "⚔️", title: "متجر الأسلحة", subtitle: `سلاحك المجهّز: ${w.name} ${w.rarityMeta?.badge || ""}`,
      stats: [
        { label: "📈 المستوى", value: `Lv.${w.level}` },
        { label: "💎 الصقل", value: w.refinementLabel },
        { label: "💥 ATK", value: `+${w.atkBonus}` },
        { label: "🛡️ DEF", value: `+${w.defBonus}` },
        { label: "👛 المحفظة (مون)", value: wallet },
        { label: "🏦 البنك (مون)", value: bank },
      ],
      sections: [{ title: "🛒 المتجر", lines: ["شراء · ترقية حتى Lv.10 · تطوير الصقل R1→R5 بحجارة الروح", "الشراء والترقية والتطوير تتم بأوامر البوت والسيرفر هو المرجع."] }],
      commands: [
        { cmd: ".اسلحتي", label: "أسلحتي" }, { cmd: ".ترقية", label: "ترقية سلاحي" },
        { cmd: ".تطوير", label: "تطوير الصقل" }, { cmd: ".سحب_سلاح", label: "سحب سلاح" },
        { cmd: ".غاتشا", label: "الغاتشا" }, { cmd: ".بنك", label: "البنك" },
      ],
    }),
  });
  if (htmlOk) {
    if (isGroup) return m.reply("📨 أرسلت لك متجر الأسلحة في الخاص — افتحه من هناك ⚔️");
    return;
  }
  const fallbackText = url ? webCtaFallback(body, ".الاسلحة") : body;
  try {
    await sendInteractiveCard(
      conn,
      targetJid,
      {
        title: "⚔️ متجر أسلحة MUSASHI",
        body: body,
        fallbackBody: fallbackText,
        footer: IDENTITY.signature,
        buttons: [
          ...(url ? [openWebviewButton("⚔️ افتح متجر الأسلحة", url)] : []),
          ...(url ? [ctaUrlButton("🌐 فتح في المتصفح", url)] : []),
          quickReplyButton("🎯 أسلحتي", ".اسلحتي"),
        ],
      },
      isGroup ? null : m
    );
  } catch {
    if (!isGroup) return m.reply(fallbackText);
    await conn.sendMessage(m.sender, { text: fallbackText }).catch(() => {});
  }
  if (isGroup) return m.reply("📨 أرسلت لك رابط متجر الأسلحة في الخاص — افتحه من هناك ⚔️");
}

const handler = async (m, { command, text = "", conn }) => {
  if (CARD_COMMANDS.includes(command)) return sendPortal(m, conn);

  const arg = String(text || "").trim().split(/\s+/)[0] || null;

  if (command === "ترقية") {
    const res = await upgradeWeaponShared(m.sender, arg);
    if (!res.ok) return m.reply(res.error);
    const w = res.weapon;
    return m.reply([
      `🔥 *تمت ترقية سلاحك بنجاح!*`,
      `┃ ⚔️ السلاح الآن: *${w.name}* (*Lv.${w.level} · ${w.refinementLabel}*)`,
      `┃ 💥 ATK: *+${w.atkBonus}* · 🛡️ DEF: *+${w.defBonus}*`,
      `┃ 🪙 التكلفة: ${res.cost} (محفظة ${res.walletUsed} · بنك ${res.bankUsed})`,
      `┃ 👛 المتبقي: *${res.remainingCookies}* مون · 🏦 *${res.remainingBank}* مون`,
    ].join("\n"));
  }

  if (command === "تطوير") {
    const res = await enhanceWeaponShared(m.sender, arg);
    if (!res.ok) return m.reply(res.error);
    return m.reply(res.message);
  }
};

handler.command = ["الاسلحة", "سلاحي", "ترقية", "تطوير"];
handler.usage = ["الاسلحة", "سلاحي", "ترقية <رقم السلاح>", "تطوير <رقم السلاح>"];
handler.example = ".الاسلحة";
handler.category = "economy";
handler.desc = "بوابة متجر الأسلحة — شراء وترقية (حتى Lv.10 بتكلفة تصاعدية) وتطوير الصقل R1→R5 بحجارة الروح، من الويب ومن المحادثة بنفس المنطق.";
handler.usePrefix = true;

export default handler;
