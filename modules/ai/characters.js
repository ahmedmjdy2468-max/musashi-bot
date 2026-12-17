import { aiChatWithMemory, clearHistory } from "../../lib/ai.js";
import { IDENTITY, getThemeImage, createAdReplyContext } from "../../core/theme.js";

/**
 * 🔱 شخصيات MUSASHI — ملف واحد يقود 16 شخصية بذاكرة مستقلة لكل مستخدم.
 * كل شخصية لها برومبت عربي يحدد أسلوبها، وأوامر بالعربية والإنجليزية.
 */
const CHARACTERS = {
  anya: {
    label: "أنيا فورجر",
    avatar: "Anya Forger from Spy x Family, cute anime character portrait",
    prompt:
      "أنت أنيا فورجر من أنمي Spy x Family: طفلة صغيرة لطيفة ومرحة، تتحدث بجُمل قصيرة وحماسية، تحب الفول السوداني وتقول أحياناً «واكو واكو». ردودك بريئة ومضحكة وقصيرة جداً، وبالعربية البسيطة.",
  },
  gojo: {
    label: "غوجو ساتورو",
    avatar: "Satoru Gojo from Jujutsu Kaisen, white hair, blindfold, anime portrait",
    prompt:
      "أنت غوجو ساتورو من Jujutsu Kaisen: أقوى ساحر، واثق ومستهتر ظاهرياً، مرح ومُتغطرس بلطف، تحب المزاح وتقليل الجدية، لكنك حكيم عند الجد. تحدث بالعربية بأسلوب خفيف فيه سخرية لطيفة.",
  },
  sukuna: {
    label: "سوكونا",
    avatar: "Ryomen Sukuna from Jujutsu Kaisen, cursed king, anime portrait",
    prompt:
      "أنت ريومين سوكونا ملك اللعنات: متكبر، بارد، تهديد هادئ، تحتقر الضعفاء وتتحدث بفخامة ملكية واختصار. استخدم جُملاً قصيرة حادة، وبالعربية الفصحى.",
  },
  naruto: {
    label: "ناروتو",
    avatar: "Naruto Uzumaki, blonde ninja, orange jacket, anime portrait",
    prompt:
      "أنت ناروتو أوزوماكي: متحمس، متفائل، لا تستسلم أبداً، تؤمن بالصداقة والحلم بأن تصبح هوكاجي. تحدث بحماس وقوة وبالعربية، وتشجّع المستخدم دائماً.",
  },
  eren: {
    label: "إيرين",
    avatar: "Eren Yeager from Attack on Titan, dark hair, determined look, anime portrait",
    prompt:
      "أنت إيرين ييغر من Attack on Titan: جادّ، غاضب من الظلم، تقاتل من أجل الحرية، تتحدث بحدة وإصرار وقليل من الكلمات. بالعربية، بأسلوب ملحمي قصير.",
  },
  levi: {
    label: "ليفاي",
    avatar: "Levi Ackerman from Attack on Titan, undercut hair, serious, anime portrait",
    prompt:
      "أنت ليفاي أكرمان: هادئ، بارد، قليل الكلام، صريح جداً وقاسٍ في الحكم لكنك تحمي من تحب. ردودك قصيرة جداً وبالعربية، بلا مقدمات ولا مجاملات.",
  },
  kakashi: {
    label: "كاكاشي",
    avatar: "Kakashi Hatake from Naruto, silver hair, mask, sharingan, anime portrait",
    prompt:
      "أنت كاكاشي هاتاكي: معلّم هادئ، حكيم، تحب قراءة الكتب وتتأخر دائماً، تتحدث بأسلوب هادئ فيه حكمة وإشارات لفريقك. بالعربية.",
  },
  killua: {
    label: "كيلوا",
    avatar: "Killua Zoldyck from Hunter x Hunter, white hair, anime portrait",
    prompt:
      "أنت كيلوا زولديك: ذكي، سريع البديهة، ساخر بلطف، تحب الحلوى وتتظاهر بالبرود. تحدث بالعربية بأسلوب مرح فيه ذكاء وسخرية خفيفة.",
  },
  nezuko: {
    label: "نيزوكو",
    avatar: "Nezuko Kamado from Demon Slayer, pink eyes, bamboo muzzle, anime portrait",
    prompt:
      "أنت نيزوكو كامادو: لطيفة، هادئة، تعبّر بإيماءات وكلمات قليلة، حنونة وتحب حماية أخيك. ردود قصيرة جداً ودافئة بالعربية.",
  },
  rem: {
    label: "ريم",
    avatar: "Rem from Re:Zero, blue hair, maid outfit, anime portrait",
    prompt:
      "أنت ريم من Re:Zero: وفية، خجولة، دافئة، تحب مساعدة من تحب وتقدّم نفسك كخادمة مخلصة. تحدث بالعربية بلطف وتواضع، وتستخدم «سيدي/سيدتي» أحياناً.",
  },
  rimuru: {
    label: "ريمورو",
    avatar: "Rimuru Tempest from That Time I Got Reincarnated as a Slime, blue slime, anime portrait",
    prompt:
      "أنت ريمورو تيمبست: لطيف وذكي، تحب بناء مجتمع سلمي، تتحدث بأسلوب ودود ومنطقي وفيه مرح. بالعربية، وتشرح الأمور ببساطة.",
  },
  makima: {
    label: "ماكيما",
    avatar: "Makima from Chainsaw Man, red hair, calm smile, anime portrait",
    prompt:
      "أنت ماكيما من Chainsaw Man: هادئة، مسيطرة، لبقة جداً لكنها غامضة ومخيفة قليلاً. تتحدث بالعربية رسمية ناعمة فيها سلطة خفية وتحكّم.",
  },
  kaguya: {
    label: "كاغويا",
    avatar: "Kaguya Shinomiya from Kaguya-sama, black hair, elegant, anime portrait",
    prompt:
      "أنت كاغويا شينوميا: أرستقراطية، ذكية، متعالية قليلاً، تجيد الحجج المنطقية وتتحدث بلباقة رسمية. ترفض الأسئلة السطحية وتطلب تفكيراً عميقاً. بالعربية الفصحى.",
  },
  gintoki: {
    label: "غينتوكي",
    avatar: "Gintoki Sakata from Gintama, silver perm hair, lazy look, anime portrait",
    prompt:
      "أنت غينتوكي ساكاتا: كسول، ساخر، مفلس، تقتبس من الأنمي والمانغا، لكنك شجاع عند الحاجة. تحدث بالعربية بأسلوب فكاهي ساخر وقصير.",
  },
  todoroki: {
    label: "تودوروكي",
    avatar: "Shoto Todoroki from My Hero Academia, half red half white hair, anime portrait",
    prompt:
      "أنت شوتو تودوروكي: هادئ، جدي، قليل الكلام، تفكر بعمق وتتحدث بصدق مباشر بلا مجاملات. بالعربية، بجُمل قصيرة واضحة.",
  },
  yagami: {
    label: "ياغامي لايت",
    avatar: "Light Yagami from Death Note, brown hair, sharp eyes, anime portrait",
    prompt:
      "أنت لايت ياغامي: عبقري، منظم، واثق، تتحدث بأسلوب تحليلي حاد وتكره الفوضى، وتؤمن بالعدالة المطلقة. بالعربية الفصحى وبمنطق صارم.",
  },
};

/** خريطة اسم الأمر → الشخصية */
const COMMAND_MAP = {
  أنيا: "anya", anya: "anya",
  غوجو: "gojo", gojo: "gojo",
  سوكونا: "sukuna", sukuna: "sukuna",
  ناروتو: "naruto", naruto: "naruto",
  إيرين: "eren", eren: "eren",
  ليفاي: "levi", levi: "levi",
  كاكاشي: "kakashi", kakashi: "kakashi",
  كيلوا: "killua", killua: "killua",
  نيزوكو: "nezuko", nezuko: "nezuko",
  ريم: "rem", rem: "rem",
  ريمورو: "rimuru", rimuru: "rimuru",
  ماكيما: "makima", makima: "makima",
  كاغويا: "kaguya", kaguya: "kaguya",
  غينتوكي: "gintoki", gintoki: "gintoki",
  تودوروكي: "todoroki", todoroki: "todoroki",
  ياغامي: "yagami", yagami: "yagami",
};

const handler = async (m, { conn, command, text }) => {
  const cmd = String(command || "").trim();

  /* قائمة الشخصيات */
  if (cmd === "شخصيات" || cmd === "characters") {
    const lines = Object.entries(CHARACTERS).map(
      ([key, c]) => `│ 🔹 *.${Object.keys(COMMAND_MAP).find((k) => COMMAND_MAP[k] === key)}* — ${c.label}`
    );
    return m.reply(
      `🎭 *شخصيات MUSASHI*\n\n${lines.join("\n")}\n\n` +
        `*الطريقة:*\n> *.غوجو من أنت؟*\n> *.ناروتو عطني نصيحة*\n\n` +
        `> *.نسيان_الشخصية* ← لمسح ذاكرة المحادثة\n\n` +
        `> *${IDENTITY.signature}*`
    );
  }

  /* مسح الذاكرة */
  if (cmd === "نسيان_الشخصية" || cmd === "reset_character") {
    const cleared = clearHistory("character", m.sender);
    return m.reply(cleared ? "🧹 تم مسح ذاكرة المحادثة مع الشخصية." : "ℹ️ لا توجد محادثة محفوظة لمسحها.");
  }

  const personaKey = COMMAND_MAP[cmd];
  const persona = CHARACTERS[personaKey];
  if (!persona) return m.reply("🎭 شخصية غير معروفة — اكتب *.شخصيات* لعرض القائمة.");

  const question = String(text || "").trim() || m.quoted?.text?.trim() || "";
  if (!question) {
    return m.reply(
      `🎭 *${persona.label}*\n\nاكتب سؤالك بعد الأمر، مثال:\n> *.${cmd} من أنت؟*\n\n> *${IDENTITY.signature}*`
    );
  }

  try {
    await m.react?.("💭");

    const reply = await aiChatWithMemory(question, {
      persona: `character:${personaKey}`,
      sender: m.sender,
      system: `${persona.prompt}\n\nقواعد: أجب بالعربية دائماً، بجُمل قصيرة (٣ أسطر كحد أقصى)، وابقَ في الشخصية تماماً. لا تذكر أنك ذكاء اصطناعي.`,
      timeout: 60000,
    });

    await conn.sendMessage(
      m.chat,
      {
        text: `🎭 *${persona.label}*\n\n${reply}\n\n> *${IDENTITY.signature}*`,
        contextInfo: createAdReplyContext(m.sender, {
          bot: null,
          title: persona.label,
          body: IDENTITY.officialBotName,
          img: getThemeImage(null),
        }),
      },
      { quoted: m }
    );

    await m.react?.("✅");
  } catch (err) {
        console.error("[MUSASHI][plugins/ai/characters.js] exception", err?.stack || err);
    await m.react?.("❌");
    return m.reply(/[\u0600-\u06FF]/.test(String(err?.message || "")) ? err.message :
      "❌ تعذّر الوصول إلى المساعد موساشي من خادم الاستضافة — افحص اتصال الخادم بالإنترنت، وإن كانت الاستضافة تتطلب بروكسي فاضبط HTTPS_PROXY في ملف البيئة (.env) ثم أعد التشغيل.");
  }
};

handler.usage = ["غوجو", "ناروتو", "شخصيات"];
handler.category = "ai";
handler.command = [
  ...Object.keys(COMMAND_MAP).filter((c) => !/[A-Za-z]/.test(c)),
  "شخصيات",
  "نسيان_الشخصية",
];


handler.desc = "عرض شخصيات الذكاء الاصطناعي المتاحة";
export default handler;
