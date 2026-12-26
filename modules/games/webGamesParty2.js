/**
 * 🎉 MUSASHI BOT · modules/games/webGamesParty.js
 * حفلة الألعاب ٢: ست ألعاب ويب جديدة تفتح داخل واتساب بأزرار CTA خضراء
 * (open_webview) بنفس نمط webGamesPlus/hub حرفيًا:
 * - في المجموعات: البطاقة والزر في الخاص فقط، وإشعار نصي قصير في المجموعة.
 * - لا رابط موقّع خام ولا رقم هاتف في أي نص — الرابط داخل الزر فقط.
 */
import { IDENTITY } from "../../core/theme.js";
import { normalizeArabic } from "../../core/normalizeArabic.js";
import { MENU_BORDER, creditLine } from "../../core/menuStyle.js";
import { openWebviewButton, quickReplyButton, sendInteractiveCard, webCtaFallback } from "../../lib/interactive.js";
import { WEB_GAMES, gameLink } from "../../lib/gamesWeb.js";

/** [الأمر، معرّف اللعبة في WEB_GAMES، طريقة اللعب] */
export const WEB_GAMES_PARTY = [
  ["ركلات_الجزاء", "penalty", "اختر زاوية التسديد وخادع حارس المرمى في خمس ركلات"],
  ["رماية_القوس", "archery", "أطلق السهم حين يمر التصويب فوق مركز الهدف"],
  ["فقاعات", "bubbles", "انقر مجموعة فقاعات من نفس اللون لتفجيرها قبل انتهاء الوقت"],
  ["صيد_الخلد", "whack", "اضرب الخلد حين يطل من الحفرة وتجنّب القنبلة"],
  ["سرعة_البرق", "reaction", "انتظر اللون الأخضر ثم انقر بأسرع ما يمكن دون انطلاق مبكر"],
  ["صيد_السمك", "fishing", "أوقف المؤشر داخل المنطقة الخضراء لاصطياد السمكة"],
];

export const WEB_GAMES_PARTY_LIST_COMMAND = "حفلة_الألعاب_2";
export const WEB_GAMES_PARTY_COMMANDS = [
  ...WEB_GAMES_PARTY.map(([command]) => command),
  WEB_GAMES_PARTY_LIST_COMMAND,
];

const BY_COMMAND = new Map(
  WEB_GAMES_PARTY.map(([command, game, how]) => [normalizeArabic(command), { command, game, how }])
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
    `> 📋 كل ألعاب الحفلة: *.${WEB_GAMES_PARTY_LIST_COMMAND}* · وكل الألعاب: *.العاب_ويب*`,
    MENU_BORDER,
    `> *${IDENTITY.signature}*`,
    `> ${creditLine()}`,
  ].join("\n");
}

function listBody(hasAnyLink) {
  return [
    MENU_BORDER,
    "┃⌯🎉︙ 〖 حفلة الألعاب ٢ — مُـوسَاشِي 〗",
    MENU_BORDER,
    ...WEB_GAMES_PARTY.map(([command, game]) => {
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

  if (cmd === normalizeArabic(WEB_GAMES_PARTY_LIST_COMMAND)) {
    const buttons = WEB_GAMES_PARTY.flatMap(([gameCommand, game]) => {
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
        title: "🎉 حفلة الألعاب ٢",
        body,
        buttons: cardButtons,
        retryCommand: `.${WEB_GAMES_PARTY_LIST_COMMAND}`,
      }, quoted);
    } catch {
      if (!isGroup) return m.reply(webCtaFallback(body, `.${WEB_GAMES_PARTY_LIST_COMMAND}`));
      await conn.sendMessage(m.sender, { text: webCtaFallback(body, `.${WEB_GAMES_PARTY_LIST_COMMAND}`) }).catch(() => {});
    }
    if (isGroup) {
      return m.reply(
        `🎉 *حفلة الألعاب ٢:* ${WEB_GAMES_PARTY.map(([c]) => `*.${c}*`).join(" · ")}\n📩 أرسلت لك أزرار الفتح الخضراء في الخاص — افتحها من هناك.`
      );
    }
    return;
  }

  const entry = BY_COMMAND.get(cmd);
  if (!entry) return m.reply(`🎉 اكتب *.${WEB_GAMES_PARTY_LIST_COMMAND}* لقائمة ألعاب الحفلة.`);
  const meta = WEB_GAMES[entry.game];
  const link = gameLink(entry.game, m.chat, m.sender, pushName);
  const body = gameBody(entry, Boolean(link));
  const buttons = link
    ? [openWebviewButton(`${meta.icon} افتح ${meta.title}`, link)]
    : [quickReplyButton("📋 كل ألعاب الحفلة", `.${WEB_GAMES_PARTY_LIST_COMMAND}`)];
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

// مصفوفة حرفية حتى يحلّها مدقق الأوامر نصيًا ويفحص تعارضها فعليًا
handler.command = ["ركلات_الجزاء", "رماية_القوس", "فقاعات", "صيد_الخلد", "سرعة_البرق", "صيد_السمك", "حفلة_الألعاب_2"];
handler.usage = handler.command;
handler.example = ".حفلة_الألعاب_2";
handler.category = "games";
handler.desc = "حفلة الألعاب ٢: ست ألعاب ويب بأزرار CTA خضراء — ركلات الجزاء، رماية القوس، فقاعات، صيد الخلد، سرعة البرق، صيد السمك — قائمتها .حفلة_الألعاب_2 والجماعية .ألعاب_جماعية.";
handler.description = handler.desc;
handler.register = true;

export default handler;
