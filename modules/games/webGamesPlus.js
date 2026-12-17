/**
 * 🎮 MUSASHI BOT · modules/games/webGamesPlus.js
 * أوامر ألعاب الويب الإضافية (Games Plus) — بطاقات CTA خضراء تفتح اللعبة
 * داخل متصفح واتساب الداخلي (open_webview) بنفس نمط arcadePortal/hub:
 * - في المجموعات: البطاقة والزر في الخاص فقط، وإشعار نصي قصير في المجموعة.
 * - لا رابط موقّع خام ولا رقم هاتف في أي نص — الرابط يعيش داخل الزر فقط،
 *   والنص الاحتياطي عبر webCtaFallback.
 * تعارضات متجنَّبة: «سونيك» محجوز لسباق الحساب (speed_games) فالعدّاء هنا
 * «عداء_موساشي»، و«دفاع» محجوز للمبارزات فاللعبة «دفاع_النجوم»،
 * و«العاب_جديدة» محجوز لقائمة الأركيد النصي (arcade_v2) فالقائمة هنا
 * «العاب_ويب_جديدة».
 */
import { IDENTITY } from "../../core/theme.js";
import { normalizeArabic } from "../../core/normalizeArabic.js";
import { MENU_BORDER, creditLine } from "../../core/menuStyle.js";
import { openWebviewButton, quickReplyButton, sendInteractiveCard, webCtaFallback } from "../../lib/interactive.js";
import { WEB_GAMES, gameLink } from "../../lib/gamesWeb.js";

/** [الأمر، معرّف اللعبة في WEB_GAMES، طريقة اللعب] — بالترتيب المعروض في القائمة. */
export const WEB_GAMES_PLUS = [
  ["عداء_موساشي", "sonic", "اقفز وتفادَ العقبات واجمع الحلقات في جري بلا توقف"],
  ["ثعبان_ويب", "snake", "وجّه الثعبان نحو الطعام واكبر دون أن تصطدم بنفسك أو بالجدار"],
  ["طائر", "flappy", "انقر للرفرفة واعبر بين الأنابيب دون لمسها"],
  ["طوب", "breakout", "حرّك المضرب وردّ الكرة لكسر جدار الطوب كاملًا"],
  ["فواكه", "fruit", "مرّر إصبعك لتقطيع الفواكه المتطايرة وتجنّب القنابل"],
  ["سباق", "racer", "بدّل المسارات وتفادَ السيارات واجمع أطول مسافة"],
  ["برج", "stack", "أوقف كل مكعب فوق البرج بأدق محاذاة وابنِ الأعلى"],
  ["دفاع_النجوم", "invaders", "تحرّك وأطلق النار لصدّ موجات الغزاة من الفضاء"],
  ["انزلاق", "slide", "حرّك البلاطات المنزلقة ورتّبها بالترتيب الصحيح بأقل حركات"],
];

export const WEB_GAMES_PLUS_LIST_COMMAND = "العاب_ويب_جديدة";
export const WEB_GAMES_PLUS_COMMANDS = [
  ...WEB_GAMES_PLUS.map(([command]) => command),
  WEB_GAMES_PLUS_LIST_COMMAND,
];

const BY_COMMAND = new Map(
  WEB_GAMES_PLUS.map(([command, game, how]) => [normalizeArabic(command), { command, game, how }])
);

function gameBody({ command, game, how }, hasLink) {
  const meta = WEB_GAMES[game];
  return [
    MENU_BORDER,
    `┃⌯${meta.icon}︙ 〖 ${meta.title} — مُـوسَاشِي 〗`,
    MENU_BORDER,
    `> 🎮 ${meta.desc}`,
    `> 🕹️ *طريقة اللعب:* ${how}.`,
    "> 🏆 نقاطك تُحفظ في لوحة صدارة اللعبة، وأفضل نتيجة جديدة قد تمنحك مون.",
    hasLink
      ? "> 👇 افتح اللعبة من زر CTA الأخضر بالأسفل — تعمل داخل واتساب."
      : "> ⚙️ خدمة الويب غير مهيأة حاليًا — اطلب من المالك ضبط عنوان الويب العام ثم أعد إرسال الأمر.",
    `> 📋 كل الألعاب الجديدة: *.${WEB_GAMES_PLUS_LIST_COMMAND}*`,
    MENU_BORDER,
    `> *${IDENTITY.signature}*`,
    `> ${creditLine()}`,
  ].join("\n");
}

function listBody(hasAnyLink) {
  return [
    MENU_BORDER,
    "┃⌯🎮︙ 〖 ألعاب ويب جديدة — مُـوسَاشِي 〗",
    MENU_BORDER,
    ...WEB_GAMES_PLUS.map(([command, game]) => {
      const meta = WEB_GAMES[game];
      return `> ${meta.icon} *.${command}* — ${meta.title}: ${meta.desc}`;
    }),
    "",
    hasAnyLink
      ? "> 👇 افتح أي لعبة من زر CTA الأخضر بالأسفل، أو اكتب أمرها."
      : "> ⚙️ خدمة الويب غير مهيأة حاليًا — اكتب أمر أي لعبة بعد ضبط عنوان الويب العام.",
    "> 🏆 نقاط كل لعبة تُحفظ في لوحة صدارتها.",
    MENU_BORDER,
    `> *${IDENTITY.signature}*`,
    `> ${creditLine()}`,
  ].join("\n");
}

async function sendCard(conn, jid, { title, body, buttons, retryCommand }, quoted) {
  await sendInteractiveCard(
    conn,
    jid,
    { title, body, fallbackBody: webCtaFallback(body, retryCommand), footer: IDENTITY.signature, buttons },
    quoted
  );
}

const handler = async (m, { conn, command }) => {
  const cmd = normalizeArabic(String(command || ""));
  const isGroup = String(m.chat || "").endsWith("@g.us");
  const pushName = m.pushName || "";
  const targetJid = isGroup ? m.sender : m.chat;
  const quoted = isGroup ? null : m;

  // ── بطاقة القائمة ──
  if (cmd === normalizeArabic(WEB_GAMES_PLUS_LIST_COMMAND)) {
    const buttons = WEB_GAMES_PLUS.flatMap(([gameCommand, game]) => {
      const link = gameLink(game, m.chat, m.sender, pushName);
      const meta = WEB_GAMES[game];
      return link ? [openWebviewButton(`${meta.icon} ${meta.title}`, link)] : [];
    });
    const body = listBody(buttons.length > 0);
    const cardButtons = buttons.length
      ? buttons
      : [quickReplyButton("🎮 مركز الألعاب", ".مركز_الألعاب")];
    try {
      await sendCard(conn, targetJid, {
        title: "🎮 ألعاب ويب جديدة",
        body,
        buttons: cardButtons,
        retryCommand: `.${WEB_GAMES_PLUS_LIST_COMMAND}`,
      }, quoted);
    } catch {
      if (!isGroup) return m.reply(webCtaFallback(body, `.${WEB_GAMES_PLUS_LIST_COMMAND}`));
      await conn.sendMessage(m.sender, { text: webCtaFallback(body, `.${WEB_GAMES_PLUS_LIST_COMMAND}`) }).catch(() => {});
    }
    if (isGroup) {
      return m.reply(
        `🎮 *ألعاب ويب جديدة:* ${WEB_GAMES_PLUS.map(([c]) => `*.${c}*`).join(" · ")}\n📩 أرسلت لك أزرار الفتح الخضراء في الخاص — افتحها من هناك.`
      );
    }
    return;
  }

  // ── لعبة واحدة ──
  const entry = BY_COMMAND.get(cmd);
  if (!entry) return m.reply(`🎮 اكتب *.${WEB_GAMES_PLUS_LIST_COMMAND}* لقائمة ألعاب الويب الجديدة.`);
  const meta = WEB_GAMES[entry.game];
  const link = gameLink(entry.game, m.chat, m.sender, pushName);
  const body = gameBody(entry, Boolean(link));
  const buttons = link
    ? [openWebviewButton(`${meta.icon} افتح ${meta.title}`, link)]
    : [quickReplyButton("📋 كل الألعاب الجديدة", `.${WEB_GAMES_PLUS_LIST_COMMAND}`)];
  try {
    await sendCard(conn, targetJid, {
      title: `${meta.icon} ${meta.title}`,
      body,
      buttons,
      retryCommand: `.${entry.command}`,
    }, quoted);
  } catch {
    if (!isGroup) return m.reply(webCtaFallback(body, `.${entry.command}`));
    await conn.sendMessage(m.sender, { text: webCtaFallback(body, `.${entry.command}`) }).catch(() => {});
  }
  if (isGroup) {
    return m.reply(`📩 أرسلت لك زر فتح *${meta.title}* في الخاص — افتحه من هناك ${meta.icon}`);
  }
};

// مصفوفة حرفية (لا ثابت) حتى يحلّها مدقق الأوامر نصيًا ويفحص تعارضها فعليًا
handler.command = ["عداء_موساشي", "ثعبان_ويب", "طائر", "طوب", "فواكه", "سباق", "برج", "دفاع_النجوم", "انزلاق", "العاب_ويب_جديدة"];
handler.usage = handler.command;
handler.example = ".طائر";
handler.category = "games";
handler.desc = "ألعاب الويب الجديدة بأزرار CTA خضراء داخل واتساب: العدّاء، الثعبان، الطائر، كسر الطوب، قاطع الفواكه، سباق الطريق، برج المكعبات، دفاع النجوم، لغز الانزلاقي — وقائمتها في .العاب_ويب_جديدة.";
handler.description = handler.desc;
handler.register = true;

export default handler;
