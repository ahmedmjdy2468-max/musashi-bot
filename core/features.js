/**
 * 🔱 MUSASHI BOT · core/features.js
 * مصدر الحقيقة الوحيد لحالة جميع ميزات البوت وتصنيفها في 14 قسماً منظماً.
 * - ميزات كل مجموعة تُحفظ بشكل مستقل تماماً في global.db.groups[jid].features[key]
 * - الميزات العامة تُحفظ في global.db.settings.features[key]
 * - يفصل بوضوح بين الأوامر المحكومة بالميزة (commands) وأوامر التبديل (toggleCommands) حتى لا يحجب الحارس أمر التشغيل نفسه.
 */
import { normalizeArabic, normalizeCommandKey } from "./normalizeArabic.js";
import { IDENTITY } from "./theme.js";
import { getScopedGroup, getScopedSettings, isUnscopedSubBot } from "./botScope.js";

export const CONTROL_SECTIONS = Object.freeze([
  { id: 1,  key: "admin_mode",   icon: "👑", title: "وضع الأدمن والصلاحيات",            desc: "التحكم في صلاحية التفاعل داخل المجموعة." },
  { id: 2,  key: "welcome_rec",  icon: "🎉", title: "الترحيب والمغادرة والاستقبال",     desc: "استقبال الأعضاء الجدد والألقاب والترحيب والوداع." },
  { id: 3,  key: "protection",   icon: "🛡️", title: "الحماية",                         desc: "مضاد الشتائم، الروابط، السبام، البوتات، ونظام التحذيرات." },
  { id: 4,  key: "trusted_adm",  icon: "🔰", title: "إدارة المشرفين المعتمدين",        desc: "تسجيل المشرفين المعتمدين ومنع الترقية غير المصرح بها." },
  { id: 5,  key: "group_cfg",    icon: "⚙️", title: "إعدادات المجموعة والخدمات",        desc: "الملاحظات والجدولة والاستطلاعات والملف الشخصي." },
  { id: 6,  key: "characters",   icon: "🎴", title: "نظام الشخصيات والتطوير",           desc: "سحب شخصيات الأنمي وتطويرها والمواد والتبادل." },
  { id: 7,  key: "economy",      icon: "💰", title: "الاقتصاد والمتجر والحقيبة",         desc: "المون والمتجر والحقيبة والتحويل والمهام." },
  { id: 8,  key: "competitions", icon: "⚔️", title: "نظام المنافسات والمبارزات والعشائر", desc: "المبارزات والأسلحة وغارات الزعيم والساموراي والعشائر." },
  { id: 9,  key: "games_fun",    icon: "🎮", title: "الألعاب والفعاليات والترفيه",       desc: "الألعاب الجماعية والبطولات والترفيه السريع." },
  { id: 10, key: "bot_tools",    icon: "🤖", title: "إعدادات البوت والذكاء والوسائط",    desc: "الردود التلقائية والذكاء الاصطناعي والوسائط والأدوات." },
  { id: 11, key: "analytics",    icon: "📊", title: "الإحصائيات وسجل الأحداث",          desc: "تتبع نشاط الأعضاء والإحصائيات وسجل الحماية." },
]);

export const FEATURE_REGISTRY = Object.freeze([
  // ─── 1. وضع الأدمن والصلاحيات ───
  {
    key: "admin_only",
    sectionId: 1,
    label: "وضع الأدمن",
    category: "وضع الأدمن والصلاحيات",
    scope: "group",
    defaultEnabled: false,
    description: "يقصر تفاعل البوت في هذه المجموعة على المشرفين والمالك فقط.",
    commands: [],
    aliases: ["وضع الادمن", "وضع الأدمن", "الادمن", "الأدمن", "وضع المشرفين", "وضع المشرفين فقط", "المشرفين فقط"],
    toggleCommands: ["تشغيل_الادمن", "ايقاف_الادمن", "تفعيل_الادمن", "تعطيل_الادمن", "تشغيل_وضع_الادمن", "ايقاف_وضع_الادمن", "تفعيل_وضع_الادمن", "تعطيل_وضع_الادمن"],
  },
  {
    key: "silent_mode",
    sectionId: 1,
    label: "الوضع الصامت",
    category: "وضع الأدمن والصلاحيات",
    scope: "group",
    defaultEnabled: false,
    description: "يجعل البوت صامتاً في هذه المجموعة: يقرأ ولا يرد على الأوامر إلا للمشرفين والمالك والأصدقاء.",
    commands: [],
    aliases: ["الوضع الصامت", "الصامت"],
    toggleCommands: ["تشغيل_الصامت", "ايقاف_الصامت", "تفعيل_الصامت", "تعطيل_الصامت"],
  },
  {
    // ⚡ المفتاح الرئيسي لتشغيل/إيقاف البوت كليًا في مجموعة محددة.
    // يُدار من لوحة تحكم الويب (جروبات البوت) فقط — لا أوامر دردشة له،
    // حتى لا يحجب بوابة الإيقاف المركزية أمر إعادة التشغيل نفسه.
    key: "group_active",
    sectionId: 1,
    label: "تشغيل البوت في المجموعة",
    category: "وضع الأدمن والصلاحيات",
    scope: "group",
    defaultEnabled: true,
    description: "المفتاح الرئيسي من لوحة الويب: عند إيقافه يتوقف البوت تمامًا عن الرد والتفاعل في هذه المجموعة دون الخروج منها.",
    commands: [],
    aliases: [],
    toggleCommands: [],
  },

  // ─── 2. الترحيب والمغادرة والاستقبال ───
  {
    key: "welcome",
    sectionId: 2,
    label: "الترحيب",
    category: "الترحيب والمغادرة والاستقبال",
    scope: "group",
    defaultEnabled: false,
    description: "يرسل بطاقة أو رسالة ترحيب تلقائية عند انضمام عضو جديد.",
    commands: [],
    aliases: ["الترحيب", "ترحيب", "رسالة الترحيب"],
    toggleCommands: ["تشغيل_الترحيب", "ايقاف_الترحيب", "تفعيل_الترحيب", "تعطيل_الترحيب"],
  },
  {
    key: "goodbye",
    sectionId: 2,
    label: "المغادرة",
    category: "الترحيب والمغادرة والاستقبال",
    scope: "group",
    defaultEnabled: false,
    description: "يرسل رسالة وداع تلقائية عند مغادرة أحد الأعضاء.",
    commands: [],
    aliases: ["المغادرة", "مغادرة", "الوداع", "وداع"],
    toggleCommands: ["تشغيل_المغادرة", "ايقاف_المغادرة", "تفعيل_المغادرة", "تعطيل_المغادرة"],
  },
  {
    key: "reception",
    sectionId: 2,
    label: "الاستقبال",
    category: "الترحيب والمغادرة والاستقبال",
    scope: "group",
    defaultEnabled: false,
    description: "يشغّل استقبال الأعضاء الجدد وتسجيل ألقاب الأنمي وقبول طلبات الانضمام.",
    commands: ["استقبله"],
    aliases: ["الاستقبال", "استقبال", "نظام الاستقبال"],
    toggleCommands: ["تشغيل_الاستقبال", "ايقاف_الاستقبال", "إيقاف_الاستقبال", "تفعيل_الاستقبال", "تعطيل_الاستقبال"],
  },

  // ─── 3. الحماية (1. مضاد الشتائم · 2. مضاد الروابط · 3. مضاد السبام · 4. مضاد البوتات · 5. نظام التحذيرات + إضافات الحماية) ───
  {
    key: "antibad",
    sectionId: 3,
    label: "مضاد الشتائم",
    category: "الحماية",
    scope: "group",
    defaultEnabled: false,
    description: "مضاد شتائم ذكي ثلاثي المستويات: مزاح خفيف مسموح، إساءة متوسطة تحذير عند التكرار، وشتائم شديدة بحذف الرسالة وعقوبة حسب إعدادات المجموعة.",
    commands: [],
    aliases: ["مضاد الشتائم", "الشتائم", "السب", "مضاد السب", "منع السب", "منع الشتائم", "الكلمات المسيئة"],
    toggleCommands: ["تشغيل_مضاد_الشتائم", "ايقاف_مضاد_الشتائم", "تفعيل_السب", "تعطيل_السب", "تفعيل_الشتائم", "تعطيل_الشتائم", "تشغيل_السب", "ايقاف_السب"],
  },
  {
    key: "antilink",
    sectionId: 3,
    label: "مضاد الروابط",
    category: "الحماية",
    scope: "group",
    defaultEnabled: false,
    description: "يحذف الروابط من غير المشرفين ويطبّق نظام التحذيرات والعقوبة.",
    commands: [],
    aliases: ["مضاد الروابط", "الروابط", "منع الروابط"],
    toggleCommands: ["تشغيل_مضاد_الروابط", "ايقاف_مضاد_الروابط", "تفعيل_الروابط", "تعطيل_الروابط", "تشغيل_الروابط", "ايقاف_الروابط"],
  },
  {
    key: "antispam",
    sectionId: 3,
    label: "مضاد السبام",
    category: "الحماية",
    scope: "group",
    defaultEnabled: false,
    description: "يرصد الرسائل المتكررة والمتقاربة والسريعة ويحذفها مع تحذير.",
    commands: [],
    aliases: ["مضاد السبام", "السبام", "مضاد التكرار", "التكرار", "مضاد الازعاج", "مضاد الإزعاج", "مضاد الإزعاج والتكرار", "الازعاج"],
    toggleCommands: ["تشغيل_مضاد_الازعاج", "ايقاف_مضاد_الازعاج", "تشغيل_مضاد_السبام", "ايقاف_مضاد_السبام", "تفعيل_السبام", "تعطيل_السبام"],
  },
  {
    key: "antibot",
    sectionId: 3,
    label: "مضاد البوتات",
    category: "الحماية",
    scope: "group",
    defaultEnabled: false,
    description: "يرصد الحسابات الآلية ومحاولات الانضمام المشبوهة بمؤشرات تقنية ووضع مراجعة قبل الطرد مع قائمة استثناءات.",
    commands: [],
    aliases: ["مضاد البوتات", "مضاد_البوتات", "البوتات", "كشف البوتات", "منع البوتات", "حماية البوتات"],
    toggleCommands: ["تشغيل_مضاد_البوتات", "ايقاف_مضاد_البوتات", "تفعيل_مضاد_البوتات", "تعطيل_مضاد_البوتات"],
  },
  {
    key: "warnings_system",
    sectionId: 3,
    label: "نظام التحذيرات",
    category: "الحماية",
    scope: "group",
    defaultEnabled: true,
    description: "تفعيل احتساب التحذيرات التراكمية وتطبيق العقوبة (تحذير/كتم/طرد).",
    commands: [],
    aliases: ["نظام التحذيرات", "التحذيرات", "العقوبات", "نظام العقوبات"],
    toggleCommands: ["تشغيل_التحذيرات", "ايقاف_التحذيرات"],
  },
  {
    key: "antibot_verify",
    sectionId: 3,
    label: "تحقق مضاد البوتات",
    category: "الحماية",
    scope: "group",
    defaultEnabled: false,
    description: "يرسل تحدي تحقق بشري بسيط للأعضاء الجدد عند الانضمام ويطرد من يفشل أو لا يستجيب وفق صلاحيات البوت.",
    commands: [],
    aliases: ["تحقق البوتات", "تحقق مضاد البوتات", "التحقق البشري", "تحقق الانضمام"],
    toggleCommands: ["تشغيل_تحقق_البوتات", "ايقاف_تحقق_البوتات"],
  },
  {
    key: "antibot_strict",
    sectionId: 3,
    label: "الطرد الفوري للبوتات",
    category: "الحماية",
    scope: "group",
    defaultEnabled: true,
    description: "عند تشغيل مضاد البوتات: أي حساب مؤكد بقواعد كشف صارمة يُطرد فوراً عند أول رسالة (أول ما يتكلم) إذا كان البوت مشرفاً، ويُحظر من المجموعة.",
    commands: [],
    aliases: ["الطرد الفوري", "طرد فوري", "كشف قوي", "الوضع الصارم"],
    toggleCommands: ["تشغيل_الطرد_الفوري", "ايقاف_الطرد_الفوري", "تفعيل_الطرد_الفوري", "تعطيل_الطرد_الفوري"],
  },
  {
    key: "antimention",
    sectionId: 3,
    label: "مضاد المنشن",
    category: "الحماية",
    scope: "group",
    defaultEnabled: false,
    description: "يمنع إغراق المجموعة بعدد مفرط من المنشنات في رسالة واحدة.",
    commands: [],
    aliases: ["مضاد المنشن", "مضاد إغراق المنشن", "اغراق المنشن", "المنشن"],
    toggleCommands: ["تشغيل_مضاد_المنشن", "ايقاف_مضاد_المنشن"],
  },
  {
    key: "antilong",
    sectionId: 3,
    label: "مضاد التخريب",
    category: "الحماية",
    scope: "group",
    defaultEnabled: false,
    description: "يحمي المجموعة من النصوص الطويلة جداً والرسائل التخريبية (Zalgo).",
    commands: [],
    aliases: ["مضاد التخريب", "مضاد الرسائل التخريبية", "التخريب"],
    toggleCommands: ["تشغيل_مضاد_التخريب", "ايقاف_مضاد_التخريب"],
  },
  {
    key: "antimedia_spam",
    sectionId: 3,
    label: "مضاد تكرار الوسائط",
    category: "الحماية",
    scope: "group",
    defaultEnabled: false,
    description: "يرصد تكرار نفس الملصق أو الصورة ببصمة SHA-256 الموثقة.",
    commands: [],
    aliases: ["مضاد الوسائط", "مضاد تكرار الوسائط", "تكرار الوسائط"],
    toggleCommands: ["تشغيل_مضاد_الوسائط", "ايقاف_مضاد_الوسائط"],
  },
  {
    key: "antiraid",
    sectionId: 3,
    label: "مضاد الاقتحام",
    category: "الحماية",
    scope: "group",
    defaultEnabled: false,
    description: "يرصد تكرار دخول وخروج نفس العضو خلال مدة قصيرة وينبّه الإدارة.",
    commands: [],
    aliases: ["مضاد الاقتحام", "مضاد الدخول والخروج المتكرر", "الاقتحام"],
    toggleCommands: ["تشغيل_مضاد_الاقتحام", "ايقاف_مضاد_الاقتحام"],
  },
  {
    key: "anticontact",
    sectionId: 3,
    label: "مضاد جهات الاتصال",
    category: "الحماية",
    scope: "group",
    defaultEnabled: false,
    description: "يحذف بطاقات جهات الاتصال المرسلة من غير المشرفين.",
    commands: [],
    aliases: ["مضاد جهات الاتصال", "مضاد الكونتاكت", "جهات الاتصال", "الكونتاكت"],
    toggleCommands: ["تشغيل_مضاد_الكونتاكت", "ايقاف_مضاد_الكونتاكت"],
  },

  // ─── 4. إدارة المشرفين المعتمدين ───
  {
    key: "admin_guard",
    sectionId: 4,
    label: "حماية المشرفين المعتمدين",
    category: "إدارة المشرفين المعتمدين",
    scope: "group",
    defaultEnabled: false,
    description: "يكتشف المشرفين غير المسجلين والترقيات غير المعتمدة ويبلغ المالك ويسحب الإشراف تلقائياً.",
    commands: [],
    aliases: ["حماية الاشراف", "حماية الإشراف", "حماية المشرفين", "المشرفين المعتمدين", "حماية المشرفين المعتمدين", "تسجيل المشرفين"],
    toggleCommands: ["تشغيل_حماية_الاشراف", "ايقاف_حماية_الاشراف", "تفعيل_حماية_الاشراف", "تعطيل_حماية_الاشراف"],
  },
  {
    key: "strict_trusted_admins",
    sectionId: 4,
    label: "تقييد الأوامر بالمشرفين المعتمدين",
    category: "إدارة المشرفين المعتمدين",
    scope: "group",
    defaultEnabled: false,
    description: "يمنع أي مشرف غير مسجّل في قائمة المشرفين المعتمدين من استخدام أوامر الإدارة.",
    commands: [],
    aliases: ["تقييد المشرفين", "تقييد الاوامر بالمشرفين", "حصر الادارة", "المشرفين المسجلين فقط"],
    toggleCommands: ["تشغيل_تقييد_المشرفين", "ايقاف_تقييد_المشرفين"],
  },

  // ─── 5. إعدادات المجموعة والخدمات ───
  {
    key: "rules",
    sectionId: 5,
    label: "نظام القوانين",
    category: "إعدادات المجموعة والخدمات",
    scope: "group",
    defaultEnabled: true,
    description: "إدارة القوانين المرقّمة وعرضها وإرسالها للأعضاء لكل مجموعة باستقلال.",
    commands: ["قوانين", "القوانين", "قائمة_القوانين", "ارسال_القوانين"],
    aliases: ["القوانين", "قوانين", "نظام القوانين", "قوانين المجموعة", "القوانين وروابط الدعوة"],
    toggleCommands: ["تفعيل_القوانين", "تعطيل_القوانين", "تشغيل_القوانين", "ايقاف_القوانين"],
  },
  {
    key: "rules_with_invite",
    sectionId: 5,
    label: "إرفاق القوانين مع الرابط",
    category: "إعدادات المجموعة والخدمات",
    scope: "group",
    defaultEnabled: true,
    description: "يرفق قوانين المجموعة تلقائياً مع رابط الدعوة في نفس الرسالة ويمنع إرسال الرابط منفرداً بدون قوانين.",
    commands: [],
    aliases: [
      "إرفاق القوانين مع الرابط",
      "ارفاق القوانين مع الرابط",
      "قوانين الرابط",
      "القوانين مع الرابط",
      "قوانين الدعوة",
      "إرسال القوانين مع الرابط",
      "ارسال القوانين مع الرابط",
      "ارفاق القوانين",
      "إرفاق القوانين",
    ],
    toggleCommands: [
      "تفعيل_قوانين_الرابط",
      "ايقاف_قوانين_الرابط",
      "تعطيل_قوانين_الرابط",
      "تشغيل_قوانين_الرابط",
      "تفعيل_ارفاق_القوانين",
      "ايقاف_ارفاق_القوانين",
    ],
  },
  {
    key: "group_notes",
    sectionId: 5,
    label: "الملاحظات والجدولة",
    category: "إعدادات المجموعة والخدمات",
    scope: "group",
    defaultEnabled: true,
    description: "يشغّل حفظ ملاحظات المجموعة والرسائل المجدولة.",
    commands: ["حفظ_ملاحظة", "ملاحظة", "الملاحظات", "حذف_ملاحظة", "جدولة_رسالة", "الرسائل_المجدولة", "حذف_جدولة"],
    aliases: ["الملاحظات", "الملاحظات والجدولة", "الرسائل المجدولة", "الجدولة"],
    toggleCommands: [],
  },
  {
    key: "polls",
    sectionId: 5,
    label: "الاستطلاعات والتصويت",
    category: "إعدادات المجموعة والخدمات",
    scope: "group",
    defaultEnabled: true,
    description: "يشغّل إنشاء الاستطلاعات والتصويت داخل المجموعة.",
    commands: ["استطلاع", "تصويت_استطلاع", "نتيجة_استطلاع", "اغلاق_استطلاع"],
    aliases: ["الاستطلاعات", "التصويت", "الاستطلاعات والتصويت"],
    toggleCommands: [],
  },
  {
    key: "profile",
    sectionId: 5,
    label: "الملفات الشخصية",
    category: "إعدادات المجموعة والخدمات",
    scope: "group",
    defaultEnabled: true,
    description: "يعرض بطاقة وملف العضو الشخصي داخل المجموعة.",
    commands: ["بروفايل", "بطاقتي"],
    aliases: ["الملفات الشخصية", "البروفايل", "الملف الشخصي"],
    toggleCommands: [],
  },
  {
    key: "rank_card",
    sectionId: 5,
    label: "بطاقات الرتب",
    category: "إعدادات المجموعة والخدمات",
    scope: "group",
    defaultEnabled: true,
    description: "يعرض بطاقة رتبة ومستوى العضو.",
    commands: ["بطاقة", "رتبتي"],
    aliases: ["بطاقات الرتب", "الرتب"],
    toggleCommands: [],
  },

  // ─── 6. نظام الشخصيات والتطوير ───
  {
    key: "gacha",
    sectionId: 6,
    label: "نظام الشخصيات",
    category: "نظام الشخصيات والتطوير",
    scope: "group",
    defaultEnabled: true,
    description: "يشغّل سحب شخصيات الأنمي وتطويرها ومواد التطوير والتبادل ولوحة اللاعب.",
    commands: [
      "سحب", "سحب_شخصية", "سحب_عشري", "سحب10", "بوابات_السحب", "بنر", "البنر",
      "القدر", "قدر", "الرحمة", "حالة_السحب", "سجل_السحب", "شخصياتي", "معلومات_شخصية",
      "الابراج", "برج_الشخصية", "فريقي", "تشكيل_فريق",
      "زنزانة", "استكشاف_اثار", "اثاري", "تجهيز_اثر", "تطوير_اثر", "فك_اثر",
      "متجر_النجوم", "استبدال_النجوم",
      "تفضيل_شخصية", "تطوير_شخصية", "تدريب_شخصية", "جمع_مواد", "مواد_التطوير",
      "بيع_شخصية", "تبادل", "قبول_تبادل", "رفض_تبادل",
      "لوحة_اللاعب", "ترتيب_اللاعبين", "ترتيب_الشخصيات",
    ],
    aliases: ["الشخصيات", "نظام الشخصيات", "شخصيات الأنمي", "شخصيات الانمي", "شخصيات الأنمي gacha", "سحب الشخصيات", "التطوير", "gacha"],
    toggleCommands: ["تشغيل_الشخصيات", "ايقاف_الشخصيات"],
  },

  // ─── 7. الاقتصاد والمتجر والحقيبة ───
  {
    key: "bank",
    sectionId: 7,
    label: "الاقتصاد والمتجر",
    category: "الاقتصاد والمتجر والحقيبة",
    scope: "group",
    defaultEnabled: true,
    description: "يشغّل المون والرصيد والمتجر والحقيبة والمكافآت اليومية وتحويل المون.",
    commands: ["رصيد", "رصيدي", "يومي", "اسبوعي", "تحويل_مون", "المتجر", "شراء", "حقيبتي", "الحقيبة", "استخدام", "سرقة"],
    aliases: ["الاقتصاد", "الاقتصاد والمستويات", "الاقتصاد والمتجر", "المتجر", "الحقيبة", "البنك"],
    toggleCommands: [],
  },
  {
    key: "quests",
    sectionId: 7,
    label: "المهام اليومية والأسبوعية",
    category: "الاقتصاد والمتجر والحقيبة",
    scope: "group",
    defaultEnabled: true,
    description: "يشغّل نظام المهام المتجددة واستلام المكافآت المتوازنة.",
    commands: ["مهامي", "استلام"],
    aliases: ["المهام اليومية", "المهام اليومية والاسبوعية", "مهامي"],
    toggleCommands: [],
  },

  // ─── 8. نظام المنافسات والمبارزات والعشائر ───
  {
    key: "duels",
    sectionId: 8,
    label: "المبارزات والمنافسات",
    category: "نظام المنافسات والمبارزات والعشائر",
    scope: "group",
    defaultEnabled: true,
    description: "يشغّل المبارزات التنافسية والأسلحة وغارة الزعيم الجماعية.",
    commands: [
      "مبارزة", "قبول_مبارزة", "رفض_مبارزة", "هجوم", "دفاع", "مهارة", "انفجار", "ضربة_قاضية",
      "سلاح", "تطوير_سلاح", "صقل_سلاح", "بنر_الاسلحة", "مسار_السلاح", "سحب_سلاح", "سحب_سلاح_عشري",
      "متجر_الاسلحة", "شراء_سلاح", "اسلحتي",
      "تجهيز_سلاح", "بيع_سلاح", "سجل_المبارزات", "ترتيب_المبارزين",
      "غارة", "ضرب_الزعيم", "متصدري_الغارة",
    ],
    aliases: ["المبارزات", "نظام المبارزات", "المنافسات", "المبارزات والمنافسات", "الأسلحة", "الغارات"],
    toggleCommands: [],
  },
  {
    key: "samurai",
    sectionId: 8,
    label: "الساموراي والعشائر",
    category: "نظام المنافسات والمبارزات والعشائر",
    scope: "group",
    defaultEnabled: true,
    description: "يشغّل نظام الساموراي والعشائر وحروب العشائر والإنجازات.",
    commands: ["ساموراي", "ساموري", "عشيرتي", "انشاء_عشيرة", "انضمام_عشيرة", "مغادرة_عشيرة", "العشائر", "حرب_العشائر", "رتبة_الساموراي", "انجازاتي", "ترتيب_الساموراي"],
    aliases: ["الساموراي", "العشائر", "نظام الساموراي والعشائر", "الساموراي والعشائر"],
    toggleCommands: [],
  },

  // ─── 9. الألعاب والفعاليات والترفيه ───
  {
    key: "games",
    sectionId: 9,
    label: "الألعاب والبطولات",
    category: "الألعاب والفعاليات والترفيه",
    scope: "group",
    defaultEnabled: true,
    description: "يشغّل الألعاب الجماعية والمسابقات وسلسلة الكلمات والبطولات.",
    commands: ["سؤال", "مسابقة", "مسابقة_ثقافية", "شطرنج", "اكس", "كونكت", "سلم", "ثعلب", "سلسلة_كلمات", "بطولة"],
    aliases: ["الألعاب", "الالعاب", "الألعاب والبطولات", "الفعاليات", "البطولات"],
    toggleCommands: [],
  },
  {
    key: "rpg",
    sectionId: 9,
    label: "المغامرات",
    category: "الألعاب والفعاليات والترفيه",
    scope: "group",
    defaultEnabled: true,
    description: "يشغّل أوامر المغامرات وتقمص الأدوار.",
    commands: ["مغامرة", "مخزون"],
    aliases: ["المغامرات"],
    toggleCommands: [],
  },
  {
    key: "gif",
    sectionId: 9,
    label: "التفاعلات المتحركة",
    category: "الألعاب والفعاليات والترفيه",
    scope: "group",
    defaultEnabled: true,
    description: "يشغّل أوامر الصور المتحركة والتفاعلية بين الأعضاء.",
    commands: ["حضن", "صفع", "ضحك", "ارقص", "ابكي", "مصافحه", "باكا"],
    aliases: ["التفاعلات", "التفاعلات المتحركة"],
    toggleCommands: [],
  },
  {
    key: "anime",
    sectionId: 9,
    label: "صور الأنمي",
    category: "الألعاب والفعاليات والترفيه",
    scope: "group",
    defaultEnabled: true,
    description: "يعرض صور الأنمي وتصنيفات التوب أنمي ومانجا.",
    commands: ["صورة_انمي", "صورة_أنمي", "توب_انمي", "توب_مانجا"],
    aliases: ["صور الانمي", "صور الأنمي"],
    toggleCommands: [],
  },
  {
    key: "joke",
    sectionId: 9,
    label: "النكت",
    category: "الألعاب والفعاليات والترفيه",
    scope: "group",
    defaultEnabled: true,
    description: "يعرض نكتاً ترفيهية قصيرة.",
    commands: ["نكتة", "نكت"],
    aliases: ["النكت"],
    toggleCommands: [],
  },
  {
    key: "quote",
    sectionId: 9,
    label: "الاقتباسات",
    category: "الألعاب والفعاليات والترفيه",
    scope: "group",
    defaultEnabled: true,
    description: "يعرض اقتباسات وحكماً قصيرة.",
    commands: ["اقتباس", "كوت"],
    aliases: ["الاقتباسات"],
    toggleCommands: [],
  },
  {
    key: "advice",
    sectionId: 9,
    label: "النصائح",
    category: "الألعاب والفعاليات والترفيه",
    scope: "group",
    defaultEnabled: true,
    description: "يعرض نصائح عامة مفيدة.",
    commands: ["نصيحة", "نصيحه"],
    aliases: ["النصائح"],
    toggleCommands: [],
  },
  {
    key: "luck",
    sectionId: 9,
    label: "الحظ اليومي",
    category: "الألعاب والفعاليات والترفيه",
    scope: "group",
    defaultEnabled: true,
    description: "يعرض قراءة ترفيهية للحظ اليومي.",
    commands: ["حظ", "حظي"],
    aliases: ["الحظ", "الحظ اليومي"],
    toggleCommands: [],
  },

  // ─── 10. إعدادات البوت والذكاء والوسائط ───
  {
    key: "autoreplies",
    sectionId: 10,
    label: "الردود التلقائية",
    category: "إعدادات البوت والذكاء والوسائط",
    scope: "group",
    defaultEnabled: true,
    description: "يشغّل الردود التلقائية المخصصة التي يضيفها مشرفو المجموعة.",
    commands: ["اضف_رد", "الردود", "حذف_رد"],
    aliases: ["الردود", "الردود التلقائية", "الردود المخصصة"],
    toggleCommands: [],
  },
  {
    key: "ai",
    sectionId: 10,
    label: "الذكاء الاصطناعي",
    category: "إعدادات البوت والذكاء والوسائط",
    scope: "group",
    defaultEnabled: true,
    description: "يشغّل المحادثة والتلخيص والترجمة وتوليد الصور بالذكاء الاصطناعي.",
    commands: ["اسأل", "ذكاء", "تخيل", "بوت", "موساشي"],
    aliases: ["الذكاء", "الذكاء الاصطناعي"],
    toggleCommands: [],
  },
  {
    key: "ai_autoreply",
    sectionId: 10,
    label: "الرد التلقائي الذكي AI",
    category: "إعدادات البوت والذكاء والوسائط",
    scope: "group",
    defaultEnabled: false,
    description: "يرد البوت تلقائياً بالذكاء الاصطناعي عند مناداته أو الرد على رسالته.",
    commands: [],
    aliases: ["الرد الذكي", "الذكاء التلقائي", "الرد التلقائي الذكي"],
    toggleCommands: ["ذكاء_تلقائي", "رد_ذكي"],
  },
  {
    key: "download",
    sectionId: 10,
    label: "التحميلات والوسائط",
    category: "إعدادات البوت والذكاء والوسائط",
    scope: "group",
    defaultEnabled: true,
    description: "يشغّل تحميل الفيديو والصوت من يوتيوب وتيك توك وإنستا وغيرها.",
    commands: ["يوتيوب", "اغنية", "فيديو", "تيك", "انستا", "فيس", "تويتر"],
    aliases: ["التحميل", "التحميلات", "التحميلات والوسائط"],
    toggleCommands: [],
  },
  {
    key: "sticker",
    sectionId: 10,
    label: "الملصقات",
    category: "إعدادات البوت والذكاء والوسائط",
    scope: "group",
    defaultEnabled: true,
    description: "يشغّل إنشاء الملصقات وتحويل الصور والفيديوهات.",
    commands: ["ملصق", "ملصق_دائري", "دمج_ايموجي", "برات"],
    aliases: ["الملصقات", "ستيكر"],
    toggleCommands: [],
  },
  {
    key: "voices",
    sectionId: 10,
    label: "الصوتيات",
    category: "إعدادات البوت والذكاء والوسائط",
    scope: "group",
    defaultEnabled: true,
    description: "يشغّل أوامر تحويل النص لصوت وفلاتر المؤثرات الصوتية.",
    commands: ["انطق", "فلاتر_صوت", "لصوت"],
    aliases: ["الصوتيات", "الفلاتر الصوتية"],
    toggleCommands: [],
  },
  {
    key: "search",
    sectionId: 10,
    label: "البحث",
    category: "إعدادات البوت والذكاء والوسائط",
    scope: "group",
    defaultEnabled: true,
    description: "يشغّل البحث في الويب وويكيبيديا وبينترست وتيك توك.",
    commands: ["بحث", "ويكي", "بينترست", "بحث_تيك"],
    aliases: ["البحث"],
    toggleCommands: [],
  },
  {
    key: "weather",
    sectionId: 10,
    label: "الطقس",
    category: "إعدادات البوت والذكاء والوسائط",
    scope: "group",
    defaultEnabled: true,
    description: "يعرض حالة الطقس ودرجة الحرارة لأي مدينة.",
    commands: ["طقس", "الجو"],
    aliases: ["الطقس", "الجو"],
    toggleCommands: [],
  },
  {
    key: "currency",
    sectionId: 10,
    label: "تحويل العملات",
    category: "إعدادات البوت والذكاء والوسائط",
    scope: "group",
    defaultEnabled: true,
    description: "يحوّل بين العملات العربية والعالمية فورياً.",
    commands: ["عملة", "تحويل_عملات"],
    aliases: ["العملات", "تحويل العملات"],
    toggleCommands: [],
  },
  {
    key: "install_sub",
    sectionId: 10,
    label: "تنصيب البوتات الفرعية",
    category: "إعدادات البوت والذكاء والوسائط",
    scope: "global",
    defaultEnabled: true,
    description: "يسمح ببدء تنصيب بوت فرعي من النسخة الرئيسية (إعداد مالك).",
    commands: [],
    aliases: ["تنصيب البوتات الفرعية", "البوتات الفرعية", "الفرعي", "التنصيب"],
    toggleCommands: ["تشغيل_الفرعي", "ايقاف_الفرعي", "تشغيل_التنصيب", "ايقاف_التنصيب"],
  },

  // ─── 11. الإحصائيات وسجل الأحداث ───
  {
    key: "activity_tracking",
    sectionId: 11,
    label: "تتبع النشاط والإحصائيات",
    category: "الإحصائيات وسجل الأحداث",
    scope: "group",
    defaultEnabled: true,
    description: "يحتسب رسائل وتفاعل الأعضاء لإحصائيات المجموعة والترتيب وسجل الأحداث.",
    commands: [],
    aliases: ["الإحصائيات", "الاحصائيات", "النشاط", "تتبع النشاط", "تتبع النشاط والاحصائيات", "سجل الاحداث"],
    toggleCommands: ["تشغيل_الاحصائيات", "ايقاف_الاحصائيات"],
  },
]);

const byKey = new Map(FEATURE_REGISTRY.map((feature) => [feature.key, feature]));
const byCommand = new Map();
const toggleCommandSet = new Set();

for (const feature of FEATURE_REGISTRY) {
  for (const command of feature.commands || []) {
    byCommand.set(normalizeCommandKey(command), feature.key);
    byCommand.set(normalizeArabic(command), feature.key);
  }
  for (const tc of feature.toggleCommands || []) {
    toggleCommandSet.add(normalizeCommandKey(tc));
    toggleCommandSet.add(normalizeArabic(tc));
  }
}

const LEGACY_GROUP_KEYS = Object.freeze({
  welcome: [
    { key: "welcomeEnabled", parse: (value) => Boolean(value) },
    { key: "noWelcome", parse: (value) => value === false },
  ],
  goodbye: [{ key: "goodbyeEnabled", parse: (value) => Boolean(value) }],
  reception: [{ key: "receptionEnabled", parse: (value) => Boolean(value) }],
  admin_only: [{ key: "adminOnly", parse: (value) => Boolean(value) }],
  admin_guard: [{ key: "adminPromotionProtection", parse: (value) => Boolean(value) }],
  antilink: [
    { key: "antiLink", parse: (value) => Boolean(value) },
    { key: "antilink", parse: (value) => Boolean(value) },
  ],
  antispam: [
    { key: "antiSpam", parse: (value) => Boolean(value) },
    { key: "antispam", parse: (value) => Boolean(value) },
  ],
  antibad: [
    { key: "antiBadwords", parse: (value) => Boolean(value) },
    { key: "antiInsult", parse: (value) => Boolean(value) },
    { key: "antiBad", parse: (value) => Boolean(value) },
    { key: "antibadwords", parse: (value) => Boolean(value) },
  ],
  antibot: [
    { key: "antiBots", parse: (value) => Boolean(value) },
    { key: "antiBot", parse: (value) => Boolean(value) },
  ],
  anticontact: [
    { key: "antiContact", parse: (value) => Boolean(value) },
    { key: "antiContacts", parse: (value) => Boolean(value) },
  ],
});

function ensureGroup(chatId, scope = null) {
  const group = getScopedGroup(chatId, scope, { create: true }) || {};
  group.features ||= {};
  return group;
}

function ensureGlobalFeatures(scope = null) {
  const settings = getScopedSettings(scope);
  settings.features ||= {};
  return settings.features;
}

function legacyValue(group, key) {
  if (key === "antibot") {
    const values = (LEGACY_GROUP_KEYS.antibot || [])
      .filter((candidate) => Object.prototype.hasOwnProperty.call(group, candidate.key))
      .map((candidate) => candidate.parse(group[candidate.key]));
    return values.length ? values.some(Boolean) : undefined;
  }
  for (const candidate of LEGACY_GROUP_KEYS[key] || []) {
    if (Object.prototype.hasOwnProperty.call(group, candidate.key)) {
      return candidate.parse(group[candidate.key]);
    }
  }
  return undefined;
}

function mirrorGroupValue(group, key, value) {
  switch (key) {
    case "welcome": group.welcomeEnabled = value; group.noWelcome = !value; break;
    case "goodbye": group.goodbyeEnabled = value; break;
    case "reception": group.receptionEnabled = value; break;
    case "admin_only": group.adminOnly = value; break;
    case "admin_guard": group.adminPromotionProtection = value; break;
    case "antilink": group.antiLink = value; group.antilink = value; break;
    case "antispam": group.antiSpam = value; group.antispam = value; break;
    case "antibad": group.antiBadwords = value; group.antiInsult = value; group.antiBad = value; group.antibadwords = value; break;
    case "antibot": group.antiBots = value; group.antiBot = value; break;
    case "anticontact": group.antiContact = value; group.antiContacts = value; break;
  }
}

export function getFeatureMeta(key) {
  return byKey.get(String(key || "")) || null;
}

export function isFeatureToggleCommand(command) {
  if (!command) return false;
  const k = normalizeCommandKey(command);
  if (toggleCommandSet.has(k) || toggleCommandSet.has(normalizeArabic(command))) return true;
  if (/^(تفعيل|تعطيل|تشغيل|ايقاف)(_|$)/u.test(k)) return true;
  return false;
}

export function resolveFeature(input) {
  const raw = String(input || "").trim();
  if (!raw) return null;
  const normalized = normalizeArabic(raw).replace(/[-_]+/g, " ").replace(/\s+/g, " ").trim();
  const underscored = normalizeCommandKey(raw);
  const withoutAl = normalized.replace(/^ال/, "");

  for (const feature of FEATURE_REGISTRY) {
    const candidates = [
      feature.key,
      feature.label,
      ...(feature.aliases || []),
      ...(feature.commands || []),
    ];
    for (const candidate of candidates) {
      const cSpace = normalizeArabic(String(candidate)).replace(/[-_]+/g, " ").replace(/\s+/g, " ").trim();
      const cUnder = normalizeCommandKey(candidate);
      const cNoAl = cSpace.replace(/^ال/, "");
      if (
        cSpace === normalized ||
        cUnder === underscored ||
        (withoutAl.length >= 3 && cNoAl === withoutAl)
      ) {
        return feature;
      }
    }
  }
  return null;
}

/**
 * يحلّل أي أمر تفعيل/تشغيل/إيقاف/تعطيل (سواء بمسافة أو شرطة سفلية أو شرطة) إلى { feature, enabled }.
 */
export function parseFeatureToggleIntent(command = "", text = "") {
  const normCmd = normalizeCommandKey(command);
  const rawText = String(text || "").trim();

  // 1) صيغة الكلمة الواحدة مثل: تشغيل_الاستقبال / تفعيل_الاستقبال / ايقاف_الاستقبال / تعطيل_الروابط
  const prefixMatch = normCmd.match(/^(تفعيل|تشغيل|ايقاف|تعطيل)_(.+)$/u);
  if (prefixMatch) {
    const verb = prefixMatch[1];
    const targetName = prefixMatch[2].replace(/_/g, " ");
    const feature = resolveFeature(targetName);
    if (feature) {
      return {
        feature,
        enabled: verb === "تفعيل" || verb === "تشغيل",
        verb,
      };
    }
  }

  // 2) صيغة أمر التبديل + معاملات مثل: .تفعيل الاستقبال / .إيقاف الاستقبال / .تشغيل وضع الأدمن
  if (["تفعيل", "تشغيل", "ايقاف", "تعطيل", "تفعيل_ميزه", "تشغيل_ميزه", "ايقاف_ميزه", "تعطيل_ميزه"].includes(normCmd) && rawText) {
    const feature = resolveFeature(rawText);
    if (feature) {
      return {
        feature,
        enabled: normCmd.startsWith("تفعيل") || normCmd.startsWith("تشغيل"),
        verb: normCmd,
      };
    }
  }

  return null;
}

export function featureKeyFromCommand(command) {
  if (!command) return null;
  // لا نُرجع ميزةً لأوامر التبديل نفسها حتى لا يحجب حارس الميزات أمر تفعيل الميزة!
  if (isFeatureToggleCommand(command)) return null;
  const k = normalizeCommandKey(command);
  return byCommand.get(k) || byCommand.get(normalizeArabic(command)) || null;
}

export function isFeatureEnabled(key, { chatId = null, isGroup = false, bot = null, subId = null } = {}) {
  const meta = byKey.get(String(key || ""));
  if (!meta) return true;
  const scope = subId || bot || null;
  if (isUnscopedSubBot(scope)) return false;

  if (meta.scope === "global") {
    const features = ensureGlobalFeatures(scope);
    if (!Object.prototype.hasOwnProperty.call(features, meta.key) && meta.key === "install_sub" && typeof global.db?.noSub === "boolean") {
      features[meta.key] = !global.db.noSub;
    }
    return Object.prototype.hasOwnProperty.call(features, meta.key)
      ? features[meta.key] === true
      : meta.defaultEnabled !== false;
  }

  if (!isGroup || !chatId) return meta.defaultEnabled !== false;
  const group = ensureGroup(chatId, scope);
  if (!Object.prototype.hasOwnProperty.call(group.features, meta.key)) {
    const migrated = legacyValue(group, meta.key);
    if (migrated !== undefined) {
      group.features[meta.key] = migrated;
      mirrorGroupValue(group, meta.key, migrated);
    } else {
      return meta.defaultEnabled !== false;
    }
  }
  const enabled = group.features[meta.key] === true;
  mirrorGroupValue(group, meta.key, enabled);
  return enabled;
}

export function setFeatureEnabled(key, enabled, { chatId = null, isGroup = false, bot = null, subId = null } = {}) {
  const meta = byKey.get(String(key || ""));
  if (!meta) return { ok: false, error: "الميزة غير معروفة" };
  const scope = subId || bot || null;
  if (isUnscopedSubBot(scope)) return { ok: false, error: "تعذّر تحديد معرّف البوت الفرعي." };
  const value = Boolean(enabled);

  if (meta.scope === "global") {
    const features = ensureGlobalFeatures(scope);
    features[meta.key] = value;
    if (meta.key === "install_sub" && !scope) global.db.noSub = !value;
  } else {
    if (!isGroup || !chatId) return { ok: false, error: "هذه الميزة خاصة بالمجموعات" };
    const group = ensureGroup(chatId, scope);
    group.features[meta.key] = value;
    mirrorGroupValue(group, meta.key, value);
  }

  try { global.db?.touch?.(); } catch {}
  try { global.db?.flushSync?.(); } catch {}
  return { ok: true, key: meta.key, enabled: value, label: meta.label, scope: meta.scope };
}

export function listFeaturesBySection({ includeGlobal = true } = {}) {
  return CONTROL_SECTIONS.map((section) => ({
    ...section,
    features: FEATURE_REGISTRY.filter(
      (f) => f.sectionId === section.id && (includeGlobal || f.scope !== "global")
    ),
  })).filter((s) => s.features.length > 0);
}

export function listFeaturesByCategory({ includeGlobal = true } = {}) {
  const groups = {};
  for (const feature of FEATURE_REGISTRY) {
    if (!includeGlobal && feature.scope === "global") continue;
    (groups[feature.category] ||= []).push(feature);
  }
  return groups;
}

export function formatFeatureDisabledMessage(key, customEnableCmd = null) {
  const meta = byKey.get(String(key || ""));
  const label = meta?.label || key;
  const enableCmd = customEnableCmd || `.تفعيل ${label}`;
  return [
    `╭─━─┈─┈─⟞ 🔱 ⟝─┈─┈─━─╮`,
    `┃ 🔱 ${IDENTITY.botName} 🔱`,
    `╰─━─┈─┈─⟞ 🟣 ⟝─┈─┈─━─╯`,
    `┃ ⏸️ ميزة ${label} متوقفة هنا.`,
    `┃`,
    `┃ لتفعيلها استخدم:`,
    `┃ "${enableCmd}"`,
    `╰─━─┈─┈─⟞ ⚔️ ⟝─┈─┈─━─╯`,
  ].join("\n");
}

export function assertFeatureOrReply(key, m) {
  if (isFeatureEnabled(key, { chatId: m?.chat, isGroup: Boolean(m?.isGroup) })) return true;
  return formatFeatureDisabledMessage(key);
}

export default {
  CONTROL_SECTIONS,
  FEATURE_REGISTRY,
  getFeatureMeta,
  isFeatureToggleCommand,
  resolveFeature,
  parseFeatureToggleIntent,
  featureKeyFromCommand,
  isFeatureEnabled,
  setFeatureEnabled,
  listFeaturesBySection,
  listFeaturesByCategory,
  formatFeatureDisabledMessage,
  assertFeatureOrReply,
};
