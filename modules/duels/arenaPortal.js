/**
 * ⚔️ MUSASHI BOT · modules/duels/arenaPortal.js
 * بوابة الساحة التفاعلية (نمط البوابات) بحقوق AHMED MAGDI:
 * - .ساحة → بطاقة تفاعلية واحدة تجمع كل أنظمة المبارزة بأزرار تنفّذ أوامر حقيقية:
 *   مبارزة 1v1 · الدوري · غار الزعيم · الرهان · الانتقام · متصدرو الغار · متجر الأسلحة.
 * مستقلة تمامًا عن أوامر المبارزة الحالية — لا تداخل مع أي نظام آخر ولا روابط ويب.
 */
import { IDENTITY } from "../../core/theme.js";
import { checkGroupScopeForFeature } from "../../core/groupRoles.js";
import { normalizeArabic } from "../../core/normalizeArabic.js";
import { MENU_BORDER, circled, creditLine } from "../../core/menuStyle.js";
import { quickReplyButton, singleSelectButton, sendInteractiveCard } from "../../lib/interactive.js";

function arenaBody() {
  return [
    MENU_BORDER,
    `┃⌯⚔️︙ 〖 سَـاحَـة الـمُـبَـارِزَات الـتَـفَـاعُـلِـيَّـة 〙`,
    MENU_BORDER,
    `> *${circled(1)} ➣/.مبارزة @عضو* — تحدِّي ساموراي لمبارزة 1v1 رسمية`,
    `> *${circled(2)} ➣/.دوري* — بطولة إقصائية للجماعة (.دوري انضم · .دوري ابدأ)`,
    `> *${circled(3)} ➣/.غار* — استدعِ زعيمًا أسطوريًا واسقِطوه جماعيًا`,
    `> *${circled(4)} ➣/.رهان @عضو <مبلغ>* — مبارزة رهان بالكوكيز`,
    `> *${circled(5)} ➣/.انتقام* — مباراة ثأر فورية ضد خصمك الأخير`,
    `> *${circled(6)} ➣/.متصدرا_الغار* — ترتيب أبطال الغار`,
    "",
    `🗡️ *العتاد:* /.سلاح · /.متجر_الاسلحة · /.سحب_سلاح · /.اسلحتي`,
    `📜 *السجل:* /.سجل_المبارزات · /.ترتيب_المبارزين`,
    "",
    `💡 اضغط الأزرار بالأسفل — كل زر ينفّذ أمرًا حقيقيًا فورًا.`,
    MENU_BORDER,
    `> *${IDENTITY.signature}*`,
    `> ${creditLine()}`,
  ].join("\n");
}

const handler = async (m, { conn, bot, command }) => {
  const scopeCheck = checkGroupScopeForFeature("duels", m, bot);
  if (!scopeCheck.allowed) return m.reply(scopeCheck.message);

  const cmd = normalizeArabic(String(command || ""));
  if (cmd !== normalizeArabic("ساحة") && cmd !== normalizeArabic("بوابة_الساحة")) {
    return m.reply("⚔️ اكتب *.ساحة* لفتح بوابة المبارزات التفاعلية.");
  }

  const body = arenaBody();
  const buttons = [
    quickReplyButton("⚔️ مبارزة", ".مبارزة"),
    quickReplyButton("🏆 دوري", ".دوري"),
    quickReplyButton("🐉 غار", ".غار"),
    singleSelectButton("🏅 المزيد من الساحة", [
      {
        title: "خيارات الساحة",
        rows: [
          { title: "⚡ انتقام", description: "مباراة ثأر فورية ضد خصمك الأخير", id: ".انتقام" },
          { title: "🎲 رهان", description: "مبارزة رهان بالكوكيز — .رهان @عضو <مبلغ>", id: ".رهان" },
          { title: "🏅 متصدرا_الغار", description: "ترتيب أبطال غار الزعيم", id: ".متصدرا_الغار" },
          { title: "🗡️ متجر_الاسلحة", description: "أسلحة الساموراي وترقياتها", id: ".متجر_الاسلحة" },
        ],
      },
    ]),
  ];

  try {
    await sendInteractiveCard(
      conn,
      m.chat,
      {
        title: "⚔️ ساحة المبارزات",
        body,
        footer: IDENTITY.signature,
        buttons,
      },
      m
    );
  } catch {
    return m.reply(body);
  }
};

handler.command = ["ساحة", "بوابة_الساحة"];
handler.aliases = ["arena"];
handler.usage = ["ساحة"];
handler.category = "duels";
handler.description = "بوابة الساحة التفاعلية: بطاقة واحدة بأزرار حقيقية تنفّذ مبارزة، دوري، غار، رهان، انتقام، متصدرا_الغار، ومتجر_الاسلحة دون حفظ أي أمر.";
handler.register = true;

export default handler;
