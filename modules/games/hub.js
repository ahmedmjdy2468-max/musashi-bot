/**
 * 🕹️ MUSASHI BOT · modules/games/hub.js
 * بوابة هاب الألعاب الموحَّد:
 * - .هاب / .المركز → بطاقة تفاعلية تفتح الهاب في الويب (open_webview داخل واتساب + cta_url للمتصفح)
 *   مع أزرار سريعة للبنك ومتجر الأسلحة، وإحصائيات اللاعب وسجل آخر جولاته.
 * في المجموعات: الرابط في الخاص فقط + إشعار نصي بلا روابط (نمط بوابات الأسلحة/البنك حرفياً).
 */
import { IDENTITY } from "../../core/theme.js";
import { openWebviewButton, ctaUrlButton, quickReplyButton, sendInteractiveCard, webCtaFallback } from "../../lib/interactive.js";
import { hubLink } from "../../lib/gamesWeb.js";
import { publicWebBase, signWebToken } from "../../lib/bankWeb.js";
import { displayJid } from "../../core/privacy.js";
import { ensureBankAccount } from "../../lib/bankWeb.js";
import { getGameHistory } from "../../core/casino.js";
import { MENU_BORDER, creditLine } from "../../core/menuStyle.js";

const HUB_COMMANDS = ["هاب", "المركز", "مركز_الألعاب", "مركز_الالعاب", "العاب_ويب", "ألعاب_ويب"];

function winsFromHistory(history) {
  return history.filter((h) => h?.result === "فوز").length;
}

async function sendHub(m, conn) {
  const isGroup = String(m.chat || "").endsWith("@g.us");
  const acc = ensureBankAccount(m.sender);
  if (!acc) return m.reply("⚠️ تعذّر فتح حسابك.");
  const user = global.db?.users?.[m.sender] || {};
  const wallet = Number(user.cookies || 0);
  const bank = Number(acc.balance || 0);
  const history = getGameHistory(m.sender, 20);
  const wins = winsFromHistory(history);
  const url = hubLink(m.chat, m.sender, m.pushName || "");

  const lastLine = history.length
    ? `> 🕓 آخر جولة: ${history[0]?.game || "—"} — ${history[0]?.result || "—"} (${history[0]?.delta >= 0 ? "+" : ""}${history[0]?.delta ?? 0})`
    : "> 🕓 لم تلعب أي جولة بعد — ابدأ الآن!";

  const body = [
    MENU_BORDER,
    "┃🕹️ ❄️ 【 هاب MUSASHI — كل شيء بمكان واحد 】",
    MENU_BORDER,
    `> 👤 *${displayJid(m.sender, user.name || m.pushName)}*`,
    `> 👛 المحفظة: *${wallet}* مون 🪙 · 🏦 البنك: *${bank}* مون 🪙`,
    `> 🎮 جولاتك: *${history.length}* · انتصاراتك: *${wins}*`,
    lastLine,
    "",
    "> 🆕 *الأركيد الجديد:* سودوكو · ذاكرة · 2048 · كلمات · ألغام · ثعبان · تتريس (أو *.أركيد_جديد*)",
    "> 🕵️ *كودنيمز:* لعبة فريقين جماعية بلوحة كلمات وقائدين (أو *.كودنيمز* · القواعد *.قواعد_كودنيمز*)",
    "> 🎲 *ألعاب ويب:* شطرنج · دووم · XO · كونكت · حجر ورقة · ترافيا · سونيك",
    "> 🆕 *ألعاب ويب جديدة:* الطائر · كسر الطوب · قاطع الفواكه · سباق الطريق · برج المكعبات · دفاع النجوم · لغز الانزلاقي (أو *.العاب_ويب_جديدة*)",
    "> 🏦 *أنظمة بأمر واحد:* 🎴 *.غاتشا* · 🗡️ *.الاسلحة* · 🏦 *.بنك* · 👑 *.توب* · ⚔️ *.عشيرة* · 🎛️ *.لوحة_البوت*",
    "> 🎰 *كازينو:* روليت · ألغام",
    url ? "> ♾️ الرابط مفتوح دائماً — لا تنتهي صلاحيته" : "> ⚙️ خدمة ويب غير مهيأة — اطلب من المالك ضبط GAMES_URL (HTTPS عام)",
    MENU_BORDER,
    `> *${creditLine()}*`,
  ].join("\n");

  const fallbackText = url ? webCtaFallback(body, ".مركز_الألعاب") : body;
  const targetJid = isGroup ? m.sender : m.chat;
  try {
    await sendInteractiveCard(
      conn,
      targetJid,
      {
        title: "🎮 مركز ألعاب MUSASHI",
        body,
        fallbackBody: fallbackText,
        footer: IDENTITY.signature,
        buttons: [
          ...(url ? [openWebviewButton("🎮 افتح مركز الألعاب", url)] : []),
          ...(publicWebBase() ? [ctaUrlButton("🎴 الغاتشا", `${publicWebBase()}/games/gacha?${new URLSearchParams({ c: String(m.chat || ""), u: String(m.sender || ""), t: signWebToken({ u: m.sender, c: m.chat }) }).toString()}`)] : []),
          ...(publicWebBase() ? [ctaUrlButton("🗡️ الأسلحة", `${publicWebBase()}/weapons?${new URLSearchParams({ c: String(m.chat || ""), u: String(m.sender || ""), t: signWebToken({ u: m.sender, c: m.chat }) }).toString()}`)] : []),
          ...(publicWebBase() ? [ctaUrlButton("🎛️ لوحة التحكم", `${publicWebBase()}/panel?${new URLSearchParams({ c: String(m.chat || ""), u: String(m.sender || ""), t: signWebToken({ u: m.sender, c: m.chat }) }).toString()}`)] : []),
          quickReplyButton("🏦 البنك", ".بنك"),
          quickReplyButton("👑 الصدارة", ".توب"),
          quickReplyButton("🎴 غاتشا", ".غاتشا"),
        ],
      },
      isGroup ? null : m
    );
  } catch {
    if (!isGroup) return m.reply(fallbackText);
    await conn.sendMessage(m.sender, { text: fallbackText }).catch(() => {});
  }
  if (isGroup) return m.reply("📩 أرسلت لك هاب MUSASHI في الخاص — افتحه من هناك 🕹️");
}

const handler = async (m, { conn }) => sendHub(m, conn);

handler.command = HUB_COMMANDS;
handler.usage = ["مركز_الألعاب", "هاب"];
handler.example = ".مركز_الألعاب";
handler.category = "games";
handler.desc = "هاب الألعاب الموحَّد — كل ألعاب البوت والبنك ومتجر الأسلحة والغاتشا والكازينو (روليت وألغام) في صفحة ويب واحدة تُفتح داخل واتساب، مع إحصائياتك وسجل جولاتك.";
handler.usePrefix = true;

export default handler;
