/**
 * 🎉 MUSASHI BOT · modules/games/webGamesParty.js
 * حفلة الألعاب: سبع ألعاب ويب جديدة تفتح داخل واتساب بأزرار CTA خضراء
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
  ["صيد_النجوم", "stars", "انقر النجوم قبل أن تختفي، الذهبية بخمس نقاط وتجنّب القنبلة"],
  ["جواهر", "gems", "بدّل جوهرتين متجاورتين لتصنع صفًا من ثلاث أو أكثر"],
  ["ذاكرة_الألوان", "simon", "شاهد تسلسل الألوان ثم كرّره بنفس الترتيب"],
  ["رميات_السلة", "basket", "اسحب من الكرة لتحديد الاتجاه والقوة ثم أفلت لترمي"],
  ["متاهة_الكنز", "maze", "اجمع الجواهر الخمس في المتاهة ثم اصل إلى الباب"],
  ["ألوان_مخادعة", "stroop", "انقر لون الحبر لا معنى الكلمة"],
  ["ترتيب_الأرقام", "numbers", "انقر الأرقام من ١ إلى ٢٥ بالترتيب بأسرع ما يمكن"],
];

export const WEB_GAMES_PARTY_LIST_COMMAND = "حفلة_الألعاب";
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
    "┃⌯🎉︙ 〖 حفلة الألعاب — مُـوسَاشِي 〗",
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
        title: "🎉 حفلة الألعاب",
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
        `🎉 *حفلة الألعاب:* ${WEB_GAMES_PARTY.map(([c]) => `*.${c}*`).join(" · ")}\n📩 أرسلت لك أزرار الفتح الخضراء في الخاص — افتحها من هناك.`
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
handler.command = ["صيد_النجوم", "جواهر", "ذاكرة_الألوان", "رميات_السلة", "متاهة_الكنز", "ألوان_مخادعة", "ترتيب_الأرقام", "حفلة_الألعاب"];
handler.usage = handler.command;
handler.example = ".حفلة_الألعاب";
handler.category = "games";
handler.desc = "حفلة الألعاب: سبع ألعاب ويب جديدة بأزرار CTA خضراء داخل واتساب — صيد النجوم، جواهر موساشي، ذاكرة الألوان، رميات السلة، متاهة الكنز، ألوان مخادعة، ترتيب الأرقام — وقائمتها في .حفلة_الألعاب وكل الألعاب في .العاب_ويب.";
handler.description = handler.desc;
handler.register = true;

export default handler;
