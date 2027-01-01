import { IDENTITY, normalizeArabic } from "../../core/theme.js";
import { findClosestCommand, normalizeCommandKey } from "../../core/normalizeArabic.js";
import { getCommandDoc } from "../../core/commandDocs.js";
import { parseFeatureToggleIntent } from "../../core/features.js";
import { CATEGORIES } from "./menu.js";
import { descriptionLine } from "../../core/menuStyle.js";

const BUILTIN_HELP_EXAMPLES = {
  اوامر: { desc: "عرض القائمة الرئيسية لأوامر البوت أو قسم محدد", example: ".اوامر أو .اوامر 10" },
  بنج: { desc: "قياس سرعة استجابة البوت بالملي ثانية مع عرض فيديو موساشي", example: ".بنج أو .بوم" },
  ميكا: { desc: "عرض فيديو ميكا الخاص ببوت موساشي", example: ".ميكا" },
  معلومات: { desc: "عرض معلومات النظام والرام ومالك النسخة والمطور", example: ".معلومات" },
  انطق: { desc: "تحويل النص إلى رسالة صوتية مع أوضاع جوكر وشرير وأنمي ودرامي وفخم وتوجي، ودعم الأداء الياباني الرجولي العميق", example: ".انطق توجي いらっしゃいませ" },
  فلاتر_صوت: { desc: "عرض قائمة الـ 30+ مؤثر صوتي لتغيير الأصوات", example: ".فلاتر_صوت" },
  تنصيب: { desc: "تنصيب بوت فرعي مستقل خاص بك عبر كود الاقتران", example: ".تنصيب" },
  بوتاتي: { desc: "عرض حالة بوتك الفرعي المنصّب وإحصائياته", example: ".بوتاتي" },
  ايقاف_بوتي: { desc: "إيقاف بوتك الفرعي مؤقتاً مع الاحتفاظ بالجلسة", example: ".ايقاف_بوتي" },
  حذف_بوتي: { desc: "حذف بوتك الفرعي وإلغاء ربطه نهائياً", example: ".حذف_بوتي" },
  اعادة_اتصال: { desc: "إعادة تشغيل البوت الفرعي المتوقف", example: ".اعادة_اتصال" },
  نسخ_البوت: { desc: "إنشاء نسخة احتياطية مضغوطة للمشروع وإرسالها في الخاص (للمطور الأصلي فقط)", example: ".نسخ_البوت أو .نسخ_البوت كامل" },
  استرجاع: { desc: "استعادة قاعدة البيانات من ملف نسخة احتياطية مقتبس (للمطور الأصلي فقط)", example: ".استرجاع (بالرد على ملف zip)" },
  نسخ_قاعدة: { desc: "إرسال آخر نسخة احتياطية تلقائية لقاعدة البيانات (للمطور الأصلي فقط)", example: ".نسخ_قاعدة" },
  صور: { desc: "عرض قائمة الصور والفيديوهات في مجلد assets/musashi/ مع أحجامها (للمطور الأصلي فقط)", example: ".صور" },
  اضف_صورة: { desc: "حفظ صورة أو فيديو مقتبس داخل مجلد assets/musashi/ (للمطور الأصلي فقط)", example: ".اضف_صورة (بالرد على صورة)" },
  فحص: { desc: "فحص صحة جميع الأوامر وتسجيلها ومفاتيح الـ API (للمطور الأصلي فقط)", example: ".فحص" },
  اكس: { desc: "بدء أو الانضمام إلى لعبة إكس أو (X/O) التفاعلية", example: ".اكس ثم ينضم الخصم بـ .اكس أو .انضمام" },
  كونكت: { desc: "بدء أو الانضمام إلى لعبة الكرات الأربع (Connect 4)", example: ".كونكت ثم ينضم الخصم بـ .انضمام" },
  شطرنج: { desc: "بدء أو الانضمام إلى مباراة شطرنج بين لاعبين", example: ".شطرنج ثم ينضم الخصم بـ .انضمام" },
  سلم: { desc: "بدء أو الانضمام إلى لعبة السلم والثعبان", example: ".سلم ثم ينضم اللاعبون بـ .انضمام" },
  ثعلب: { desc: "بدء أو الانضمام إلى لعبة من هو الثعلب الجماعية", example: ".ثعلب ثم ينضم اللاعبون بـ .انضمام" },
  يوتيوب: { desc: "فتح بحث يوتيوب أو صفحته الرسمية بزر أخضر، بلا تنزيل", example: ".يوتيوب سورة الكهف" },
  تيك: { desc: "فتح رابط تيك توك الرسمي بزر أخضر، بلا تنزيل", example: ".تيك <رابط الفيديو>" },
  انستا: { desc: "فتح رابط إنستغرام الرسمي بزر أخضر، بلا تنزيل", example: ".انستا <رابط المنشور>" },
  موساشي: { desc: "التحدث مع الذكاء الاصطناعي بشخصية الساموراي مياموتو موساشي", example: ".موساشي كيف أطور مهاراتي؟" },
  بوت: { desc: "التحدث مع المساعد الذكي العام", example: ".بوت اشرح لي خوارزمية البحث الثنائي" },
  ترجم: { desc: "ترجمة النصوص احترافياً إلى أي لغة", example: ".ترجم للإنجليزية مرحبا بالعالم" },
  ملصق: { desc: "تحويل صورة أو فيديو قصير إلى ملصق واتساب", example: ".ملصق (بالرد على صورة أو فيديو)" },
  قص_فيديو: { desc: "قص مقطع فيديو بين وقتين بالثواني أو الدقائق محلياً عبر ffmpeg", example: ".قص_فيديو 0 15" },
  ضغط_فيديو: { desc: "ضغط حجم الفيديو مع الحفاظ على التوافق مع جميع الهواتف (H.264)", example: ".ضغط_فيديو (بالرد على فيديو)" },
  سرعة_فيديو: { desc: "تسريع أو تبطيء الفيديو والصوت محلياً", example: ".سرعة_فيديو 1.5" },
  اعكس: { desc: "عكس تشغيل الفيديو أو الصوت من النهاية إلى البداية", example: ".اعكس (بالرد على فيديو أو صوت)" },
  تحسين: { desc: "رفع دقة ووضوح الصورة محلياً (2x HD)", example: ".تحسين (بالرد على صورة)" },
  ابعاد: { desc: "تغيير أبعاد الصورة أو نسبتها", example: ".ابعاد 800x600 أو .ابعاد 16:9" },
  ادمج_صور: { desc: "دمج صورتين أفقياً أو عمودياً", example: ".ادمج_صور (بالرد على الصورة الأولى ثم الثانية)" },
  دائري: { desc: "قص الصورة بشكل دائري بخلفية شفافة", example: ".دائري (بالرد على صورة)" },
  كرتون: { desc: "تحويل الصورة إلى رسم كرتوني", example: ".كرتون (بالرد على صورة)" },
  كوميك: { desc: "تحويل الصورة إلى نمط كوميك (Comic Art)", example: ".كوميك (بالرد على صورة)" },
  افتحها: { desc: "استخراج وإعادة إرسال رسائل العرض لمرة واحدة (ViewOnce)", example: ".افتحها (بالرد على رسالة عرض لمرة واحدة)" },
  تقصير: { desc: "يفتح الرابط بزر أخضر بلا تقصير غير رسمي وبلا رابط خام", example: ".تقصير رابط الصفحة" },
  جلب: { desc: "يجلب ملف رابط مباشر بلا كشط صفحات وبلا طباعة الرابط", example: ".جلب رابط الملف" },
  توليد: { desc: "توليد صور بالذكاء الاصطناعي بدقة 1024px+ مع دعم الوصف العربي", example: ".توليد ساموراي تحت المطر | 16:9" },
  ذكرني: { desc: "تذكير ذكي محفوظ في قاعدة البيانات يعمل حتى بعد إعادة التشغيل", example: ".ذكرني 10د صلاة العصر" },
  حاسبة: { desc: "حاسبة علمية آمنة تدعم الدوال الرياضية والأرقام العربية", example: ".حاسبة (25 * 4) + sqrt(144)" },
  تحويل_عملات: { desc: "تحويل فوري بين العملات العربية والعالمية", example: ".تحويل_عملات 100 دولار ريال" },
  طقس: { desc: "عرض حالة الطقس ودرجة الحرارة والرطوبة والرياح لأي مدينة", example: ".طقس مسقط" },
  اوقات_الصلاة: { desc: "عرض مواقيت الصلاة والتاريخ الهجري لأي مدينة", example: ".اوقات_الصلاة مكة" },
  نص_لصوت: { desc: "تحويل النص إلى رسالة صوتية واضحة بصيغة OGG/Opus", example: ".نص_لصوت سبحان الله وبحمده" },
  شبح: { desc: "كشف الرسائل المحذوفة والمعدّلة تلقائياً (للمالك)", example: ".شبح تشغيل أو .شبح تعديل تشغيل" },
  كشف: { desc: "فتح رسائل العرض لمرة واحدة يدوياً أو تلقائياً", example: ".كشف (بالرد على صورة) أو .كشف تلقائي تشغيل" },
  حالات: { desc: "مشاهدة الحالات والتفاعل معها وحفظها تلقائياً (للمالك)", example: ".حالات تشغيل أو .حالات حفظ تشغيل" },
  فيلم: { desc: "البحث وتحميل الأفلام مباشرة", example: ".فيلم Interstellar" },
  مسلسل: { desc: "البحث وتحميل حلقات المسلسلات", example: ".مسلسل Breaking Bad موسم 1 حلقة 1" },
  ترجمة_فيديو: { desc: "تفريغ وترجمة وحرق الترجمة على الفيديوهات", example: ".ترجمة_فيديو عربي (بالرد على فيديو)" },
  عرض: { desc: "إنشاء عرض تقديمي بوربوينت بالذكاء الاصطناعي", example: ".عرض الطاقة المتجددة" },
  بي_دي_اف: { desc: "تحويل الصور أو النصوص إلى ملف مستند PDF", example: ".بي_دي_اف (بالرد على صورة)" },
  سورة: { desc: "عرض آيات سورة قرآنية مع تلاوتها الصوتية", example: ".سورة الكهف أو .سورة 18" },
  بخاري: { desc: "جلب حديث من صحيح البخاري بالرقم أو عشوائياً", example: ".بخاري 1" },
  مسلم: { desc: "جلب حديث من صحيح مسلم بالرقم أو عشوائياً", example: ".مسلم 1" },
  مضاد_المكالمات: { desc: "رفض المكالمات الواردة تلقائياً أو حظر المتصلين (للمالك)", example: ".مضاد_المكالمات رفض أو حظر" },
  غائب: { desc: "تفعيل وضع الغائب لإبلاغ من يذكرك أو يرد عليك", example: ".غائب مشغول بالدراسة" },
  ما_هذا_الانمي: { desc: "التعرّف على اسم الأنمي ورقم الحلقة من لقطة شاشة", example: ".ما_هذا_الانمي (بالرد على صورة)" },
  توب_انمي: { desc: "عرض أفضل 10 أنمي عالمياً حسب التقييم الرسمي", example: ".توب_انمي أو .توب_انمي افلام" },
  توب_مانجا: { desc: "عرض أفضل 10 مانجا أو مانهوا عالمياً", example: ".توب_مانجا مانهوا" },
  دمج_ايموجي: { desc: "دمج رمزين تعبيريين في ملصق واتساب واحد", example: ".دمج_ايموجي 😀 😎" },
  ملصق_دائري: { desc: "تحويل صورة إلى ملصق واتساب دائري شفاف", example: ".ملصق_دائري (بالرد على صورة)" },
  جيت_هاب: { desc: "عرض معلومات وصورة أي حساب GitHub", example: ".جيت_هاب torvalds" },
  صورته: { desc: "جلب صورة البروفايل عالية الدقة لعضو", example: ".صورته @عضو" },
  دردشة_مجهولة: { desc: "دردشة مجهولة عشوائية في الخاص بدون كشف الأرقام", example: ".دردشة_مجهولة" },
};

const handler = async (m, { bot, args, command, prefix = "." }) => {
  const query = (args || []).join(" ").trim().replace(/^[./!#]+/, "");
  const normCmdName = normalizeArabic(command || "");

  // البحث داخل قائمة الأوامر (.بحث_امر <كلمة>) — مستلهم من Al-Jin و Senku XMD
  if (normCmdName === normalizeArabic("بحث_امر")) {
    if (!query) {
      return m.reply(`🔎 *البحث داخل الأوامر*\nاكتب كلمة للبحث في الأسماء والأوصاف.\nمثال: *${prefix}بحث_امر ملصق* أو *${prefix}بحث_امر عشيرة*`);
    }
    const normQ = normalizeArabic(query);
    const allCmds = (await bot?.getAllCommands?.()) || bot?.commandSystem?.getAll?.(true) || [];
    const seen = new Set();
    const matches = [];

    for (const cmdObj of allCmds) {
      const names = Array.isArray(cmdObj?.command) ? cmdObj.command.filter((x) => typeof x === "string") : [];
      if (!names.length) continue;
      const primary = names[0];
      if (seen.has(primary)) continue;
      const doc = getCommandDoc(primary, cmdObj.desc || "");
      const hay = normalizeArabic(`${names.join(" ")} ${doc}`);
      if (hay.includes(normQ)) {
        seen.add(primary);
        const rawCat = String(cmdObj.category || "other").toLowerCase();
        const cat = CATEGORIES.find((c) => c.key === rawCat || c.aliases.includes(rawCat));
        matches.push({ primary, doc, cat: cat ? `${cat.icon} ${cat.name}` : rawCat });
      }
    }

    if (!matches.length) {
      return m.reply(`❌ لم يتم العثور على أوامر تطابق *${query}*. جرّب كلمة أخرى أو اكتب *${prefix}اوامر*.`);
    }

    const lines = matches.slice(0, 12).map(
      (it) => `🔹 *${prefix}${it.primary}* (${it.cat})\n${descriptionLine(it.doc)}`
    );
    return m.reply([
      `╭─┈─┈─⟞ 🔎 نتائج البحث عن «${query}» (${matches.length}) ⟝─┈─┈─╮`,
      ...lines,
      `╰─┈─┈─⟞ ⚔️ ⟝─┈─┈─╯`,
      `> لشرح مفصل لأي أمر: *${prefix}مساعدة <الأمر>*`,
    ].join("\n"));
  }

  if (!query) {
    return m.reply(
      [
        `╭─┈─┈─⟞ 📖 دليل المساعدة ⟝─┈─┈─╮`,
        `┃ *طريقة استخدام أمر المساعدة:*`,
        `┃ اكتب: *${prefix}مساعدة <اسم الأمر>*`,
        `╰─┈─┈─⟞ 🟣 ⟝─┈─┈─╯`,
        `┃ 📌 *أمثلة:*`,
        `┃ • \`${prefix}مساعدة انطق\``,
        `┃ • \`${prefix}مساعدة تنصيب\``,
        `┃ • \`${prefix}مساعدة اكس\``,
        `┃ • \`${prefix}مساعدة نسخ_البوت\``,
        `> *${IDENTITY.signature}*`,
      ].join("\n")
    );
  }

  const normQuery = normalizeArabic(query);
  const normQueryKey = normalizeCommandKey(query);
  const allCmds = (await bot?.getAllCommands?.()) || bot?.commandSystem?.getAll?.(true) || [];

  // دعم الاستفسار المباشر عن أوامر التفعيل والإيقاف المركّبة مثل: .مساعدة تفعيل الاستقبال / .مساعدة إيقاف الاستقبال
  const parts = query.split(/\s+/);
  const toggleIntent = parseFeatureToggleIntent(parts[0] || query, parts.slice(1).join(" "));
  if (toggleIntent?.feature && (parts.length >= 2 || /^(تفعيل|تشغيل|ايقاف|تعطيل)_/u.test(normQueryKey))) {
    const f = toggleIntent.feature;
    const actionWord = toggleIntent.enabled ? "تشغيل وتفعيل" : "إيقاف وتعطيل";
    return m.reply([
      `╭─━─┈─┈─⟞ 📖 شرح أمر التحكم ⟝─┈─┈─━─╮`,
      `┃ 🔹 *${prefix}${toggleIntent.enabled ? "تفعيل" : "إيقاف"} ${f.label}*`,
      descriptionLine(`يقوم بـ ${actionWord} ميزة ${f.label} (${f.description}) بشكل مستقل لهذه المجموعة مع الحفظ الدائم في قاعدة البيانات.`),
      `┃ 🔄 *أسماء بديلة متوافقة:* \`${prefix}تفعيل ${f.label}\` · \`${prefix}إيقاف ${f.label}\` · \`${prefix}تعطيل ${f.label}\` · \`${prefix}تشغيل ${f.label}\``,
      `┃ 🔐 *الصلاحية:* ${f.scope === "global" ? "👑 مالك البوت فقط" : "🛡️ مشرفي المجموعة / المالك"}`,
      `╰─━─┈─┈─⟞ 🟣 ⟝─┈─┈─━─╯`,
      `> *${IDENTITY.signature}*`,
    ].join("\n"));
  }

  let matchedCmd = null;
  const allCandidateNames = [];

  for (const cmdObj of allCmds) {
    const cmdList = Array.isArray(cmdObj.command)
      ? cmdObj.command
      : cmdObj.command && !(cmdObj.command instanceof RegExp)
      ? [cmdObj.command]
      : [];
    const aliases = Array.isArray(cmdObj.aliases) ? cmdObj.aliases : [];
    const names = [...cmdList, ...aliases].filter((x) => typeof x === "string");
    allCandidateNames.push(...names);

    if (!matchedCmd && names.some((n) => normalizeArabic(n) === normQuery || normalizeCommandKey(n) === normQueryKey)) {
      matchedCmd = { cmdObj, names };
    }
  }

  // لا نضيف أسماء من BUILTIN_HELP_EXAMPLES إلى مرشحات الاقتراح إذا لم تكن مسجّلة فعلياً، لمنع اقتراح أمر غير موجود!
  let builtinEntry = null;
  for (const [key, val] of Object.entries(BUILTIN_HELP_EXAMPLES)) {
    if (normalizeArabic(key) === normQuery || normalizeCommandKey(key) === normQueryKey) {
      builtinEntry = { key, ...val };
    }
  }

  if (!matchedCmd && !builtinEntry) {
    const uniqueCandidates = [...new Set(allCandidateNames)];
    const suggestion = findClosestCommand(query, uniqueCandidates);
    if (suggestion && uniqueCandidates.some((n) => normalizeCommandKey(n) === normalizeCommandKey(suggestion))) {
      return m.reply(
        `❓ لم أجد أمراً باسم *${prefix}${query}*.\n` +
        `💡 *هل تقصد:* \`${prefix}${suggestion}\` ؟\n` +
        `📖 اكتب: *${prefix}مساعدة ${suggestion}*`
      );
    }
    return m.reply([
      `╭─━─┈─┈─⟞ ❌ أمر غير موجود ⟝─┈─┈─━─╮`,
      `┃ لم يتم العثور على الأمر *${prefix}${query}*.`,
      `┃ اكتب *${prefix}اوامر* لعرض الأقسام أو *${prefix}بحث_امر <كلمة>* للبحث.`,
      `╰─━─┈─┈─⟞ ⚔️ ⟝─┈─┈─━─╯`,
    ].join("\n"));
  }

  const matchedRawName = matchedCmd?.names?.[0] || builtinEntry?.key || query;
  const primaryName = matchedRawName;
  const normPrimary = normalizeArabic(matchedRawName);
  const extraBuiltin =
    builtinEntry ||
    Object.entries(BUILTIN_HELP_EXAMPLES).find(([k]) => normalizeArabic(k) === normPrimary)?.[1] ||
    null;

  const aliases = (matchedCmd?.names || [])
    .filter((name, index, all) => name !== primaryName && all.indexOf(name) === index);
  const rawCat = String(matchedCmd?.cmdObj?.category || "other").toLowerCase();
  const catInfo = CATEGORIES.find((c) => c.key === rawCat || c.aliases.includes(rawCat));
  const catName = catInfo ? `${catInfo.icon} ${catInfo.name}` : rawCat;

  const description = getCommandDoc(
    primaryName,
    matchedCmd?.cmdObj?.desc ||
      matchedCmd?.cmdObj?.description ||
      extraBuiltin?.desc ||
      `أمر ضمن قسم ${catInfo?.name || "أوامر البوت"}`
  );

  const usageList = Array.isArray(matchedCmd?.cmdObj?.usage)
    ? matchedCmd.cmdObj.usage
    : [primaryName];
  const exampleText =
    extraBuiltin?.example ||
    usageList.map((u) => `${prefix}${u}`).join(" أو ");

  const permissions = [];
  if (matchedCmd?.cmdObj?.owner) permissions.push("👑 المالك / المطور");
  if (matchedCmd?.cmdObj?.admin) permissions.push("🛡️ مشرفي المجموعات");
  if (matchedCmd?.cmdObj?.group) permissions.push("👥 المجموعات فقط");
  if (matchedCmd?.cmdObj?.private) permissions.push("🔒 الخاص فقط");
  if (matchedCmd?.cmdObj?.noSub) permissions.push("🔱 البوت الرئيسي فقط");
  if (!permissions.length) permissions.push("🌐 متاح للجميع");

  const lines = [
    `╭─┈─┈─⟞ 📖 شرح الأمر ⟝─┈─┈─╮`,
    `┃ 🔹 *${prefix}${primaryName}*`,
    descriptionLine(description),
    `┃ 📂 *القسم:* ${catName}`,
    aliases.length
      ? `┃ 🔄 *أسماء بديلة:* ${aliases.slice(0, 8).map((a) => `\`.${a}\``).join(" ، ")}`
      : null,
    `┃ 🔐 *الصلاحية:* ${permissions.join(" • ")}`,
    `┃ 💡 *مثال الاستخدام:*`,
    `┃ \`${exampleText}\``,
    `╰─┈─┈─⟞ 🟣 ⟝─┈─┈─╯`,
    `> *${IDENTITY.signature}*`,
  ].filter(Boolean);

  return m.reply(lines.join("\n"));
};

handler.command = ["مساعدة", "مساعده", "شرح", "بحث_امر"];
handler.category = "info";
handler.usage = ["مساعدة <اسم الأمر>", "بحث_امر <كلمة>"];
handler.desc = "شرح أي أمر في البوت أو البحث داخل قائمة الأوامر";

export default handler;
