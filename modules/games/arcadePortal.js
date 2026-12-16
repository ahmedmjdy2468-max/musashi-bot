/**
 * 🎮 MUSASHI BOT · modules/games/arcadePortal.js
 * بوابة الأركيد التفاعلية (نمط البوابات) بحقوق AHMED MAGDI:
 * - .اركيد → بطاقة تجمع الألعاب النصية (أوامر حقيقية) + ألعاب الويب التي تُفتح
 *   داخل متصفح واتساب الداخلي عبر open_webview (روابط التوكن في الخاص فقط).
 * مستقلة تمامًا عن وحدات الألعاب الحالية — لا تداخل مع أي نظام آخر.
 */
import { IDENTITY } from "../../core/theme.js";
import { normalizeArabic } from "../../core/normalizeArabic.js";
import { MENU_BORDER, circled, creditLine } from "../../core/menuStyle.js";
import { quickReplyButton, openWebviewButton, sendInteractiveCard } from "../../lib/interactive.js";
import { WEB_GAMES, gameLink, hubLink } from "../../lib/gamesWeb.js";

const QUICK_WEB_GAMES = ["gacha", "doom", "snake"];
const TEXT_GAME_LINES = [
  `> *${circled(1)} ➣/.اكس* — اكس او ضد البوت`,
  `> *${circled(2)} ➣/.مليون* — من سيربح المليون (15 سؤالًا)`,
  `> *${circled(3)} ➣/.كونكت* — اربع كرات في صف`,
  `> *${circled(4)} ➣/.شطرنج* — شطرنج كلاسيكي`,
  `> *${circled(5)} ➣/.سؤال* — أسئلة ومسابقات سريعة`,
  `> *${circled(6)} ➣/.هربان* — سباق سرعة وأدرينالين`,
  `> *${circled(7)} ➣/.علم* — خمّن العلم`,
  `> *${circled(8)} ➣/.تفكيك* — فكك الكلمات`,
  `> *${circled(9)} ➣/.احجار* — حجر ورقة مقص`,
  `> *${circled(10)} ➣/.ترتيب_الالعاب* — لوحة ترتيب أبطال الألعاب`,
];

function arcadeBody({ withWebLinks, links, withRawUrls = true }) {
  // withRawUrls=false ← جسم البطاقة التفاعلية: بلا روابط نصية (تُفتح من أزرار open_webview داخل واتساب فقط — لا متصفّح خارجي).
  // الروابط الخام تبقى في النص الاحتياطي فقط (أجهزة قديمة بلا Native Flow).
  const urlSuffix = (l) => (withRawUrls && l ? ` — ${l}` : withRawUrls ? " — الخدمة غير مهيأة حاليًا" : " — عبر الأزرار بالأسفل");
  const webLines = withWebLinks
    ? [
        "",
        `🌐 *نسخ الويب المتحركة (تُفتح داخل واتساب ${withRawUrls ? "من الروابط أو الأزرار" : "من الأزرار بالأسفل"}):*`,
        `> 🕹️ *${WEB_GAMES.arcade2.title} الجديد* (سودوكو/2048/تتريس)${urlSuffix(links.arcade2)}`,
        `> 🎮 *مركز الألعاب — كل شيء*${urlSuffix(links.hub)}`,
        `> 🎮 ${WEB_GAMES.sonic.title}${urlSuffix(links.sonic)}`,
        `> 🧠 ${WEB_GAMES.memory.title}${urlSuffix(links.memory)}`,
        `> ❌⭕ ${WEB_GAMES.xo.title}${urlSuffix(links.xo)}`,
      ]
    : [
        "",
        "📬 *نسخ الويب المتحركة (غاتشا · دوم · الثعبان)* أرسلناها لك في الخاص — افتحها من هناك.",
      ];
  return [
    MENU_BORDER,
    `┃⌯🎮︙ 〖 بَـوَّابَـة الأرْكِيد — مُـوسَاشِي 〙`,
    MENU_BORDER,
    "🕹️ *الألعاب النصية داخل المحادثة:*",
    ...TEXT_GAME_LINES,
    ...webLines,
    "",
    `💡 ${withWebLinks ? "الأزرار بالأسفل تفتح الغاتشا والدوم والثعبان داخل واتساب." : "الأزرار بالأسفل تنفّذ الألعاب النصية فورًا."}`,
    MENU_BORDER,
    `> *${IDENTITY.signature}*`,
    `> ${creditLine()}`,
  ].join("\n");
}

const handler = async (m, { conn, command }) => {
  const cmd = normalizeArabic(String(command || ""));
  if (cmd !== normalizeArabic("الالعاب") && cmd !== normalizeArabic("اركيد")) {
    return m.reply("🎮 اكتب *.الالعاب* لفتح بوابة الأركيد التفاعلية.");
  }

  const pushName = m.pushName || m.sender.split("@")[0];
  const isGroup = String(m.chat || "").endsWith("@g.us");
  const link = (game) => gameLink(game, m.chat, m.sender, pushName);
  const links = {
    gacha: link("gacha"),
    doom: link("doom"),
    snake: link("snake"),
    arcade2: link("arcade2"),
    hub: hubLink(m.chat, m.sender, pushName),
    sonic: link("sonic"),
    memory: link("memory"),
    xo: link("xo"),
  };

  const buttons = isGroup
    ? [
        quickReplyButton("❌⭕ اكس", ".اكس"),
        quickReplyButton("💰 مليون", ".مليون"),
        quickReplyButton("🔥 دوم", ".دوم"),
      ]
    : [
        ...(links.gacha ? [openWebviewButton(`🃏 ${WEB_GAMES.gacha.title}`, links.gacha)] : []),
        ...(links.doom ? [openWebviewButton(`🔥 ${WEB_GAMES.doom.title}`, links.doom)] : []),
        ...(links.snake ? [openWebviewButton(`🐍 ${WEB_GAMES.snake.title}`, links.snake)] : []),
      ];

  const groupBody = arcadeBody({ withWebLinks: false, links });
  const privateBody = arcadeBody({ withWebLinks: true, links });
  const privateCardBody = arcadeBody({ withWebLinks: true, links, withRawUrls: false });
  const privateButtons = [
    ...(links.hub ? [openWebviewButton("🎮 مركز الألعاب", links.hub)] : []),
    ...(links.arcade2 ? [openWebviewButton("🕹️ الأركيد الجديد", links.arcade2)] : []),
    ...(links.gacha ? [openWebviewButton(`🃏 ${WEB_GAMES.gacha.title}`, links.gacha)] : []),
    ...(links.doom ? [openWebviewButton(`🔥 ${WEB_GAMES.doom.title}`, links.doom)] : []),
    ...(links.snake ? [openWebviewButton(`🐍 ${WEB_GAMES.snake.title}`, links.snake)] : []),
    ...(links.sonic ? [openWebviewButton(`🌀 ${WEB_GAMES.sonic.title}`, links.sonic)] : []),
    ...(links.memory ? [openWebviewButton(`🧠 ${WEB_GAMES.memory.title}`, links.memory)] : []),
  ];

  const sendCard = async (jid, cardBody, cardButtons, quoted, fbBody) => {
    await sendInteractiveCard(
      conn,
      jid,
      // البطاقة بلا روابط خام — النص الاحتياطي (أجهزة قديمة) يحمل الروابط
      { title: "🎮 بوابة الأركيد", body: cardBody, fallbackBody: fbBody || cardBody, footer: IDENTITY.signature, buttons: cardButtons },
      quoted
    );
  };

  try {
    if (isGroup) {
      await sendCard(m.chat, groupBody, buttons, m);
      await sendCard(m.sender, privateCardBody, privateButtons, null, privateBody).catch(async () => {
        await conn.sendMessage(m.sender, { text: privateBody }).catch(() => {});
      });
    } else {
      await sendCard(m.chat, privateCardBody, buttons, m, privateBody);
    }
  } catch {
    if (!isGroup) return m.reply(privateBody);
    await conn.sendMessage(m.chat, { text: groupBody }).catch(() => {});
    await conn.sendMessage(m.sender, { text: privateBody }).catch(() => {});
  }

  if (isGroup) {
    return m.reply("📬 نسخ الألعاب الويب المتحركة وصلت في الخاص — افتحها من هناك 🎮");
  }
};

handler.command = ["اركيد"];
handler.aliases = ["بوابة_اركيد"];
handler.usage = ["اركيد"];
handler.category = "games";
handler.description = "بوابة الأركيد التفاعلية: قائمة كل الألعاب النصية بأوامرها + أزرار تفتح ألعاب الويب (غاتشا، دوم، الثعبان) داخل متصفح واتساب الداخلي.";
handler.register = true;

export default handler;
