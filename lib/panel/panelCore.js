/**
 * لوحة تحكم البوت الموحّدة — منطق نقي مشترك (متصفح + اختبارات Node).
 * لا أسرار هنا: التوكن الموقّع يمرّ فقط إلى أقسام الألعاب على نفس الأصل،
 * ولا يُمرَّر أبدًا إلى التنصيب/المانجا/المساعد، ولا يُسجَّل.
 *
 * الأدوار: guest (زائر) < registered (مسجّل: رابط موقّع من واتساب أو حساب مانجا)
 *          < owner (مالك بوت مسجّل في لوحة التنصيب). dev (مطوّر) دور إضافي
 *          فوق owner لأقسام المطوّر فقط — لا يفتح بيانات مالك بعينه.
 */
export const ROLES = ["guest", "registered", "owner"];
export const ROLE_LABEL = { guest: "زائر", registered: "مسجّل", owner: "مالك", dev: "مطوّر" };
const RANK = { guest: 0, registered: 1, owner: 2, dev: 2 };

/** sublink: {label, href, role, token? (يُرفق التوكن الموقّع), note?} */
export const SECTIONS = [
  {
    id: "install", icon: "⚙️", title: "تنصيب وربط", role: "guest",
    desc: "تنصيب البوت على رقمك، رمز الاقتران، لوحة المالك والأوامر.",
    keywords: "تنصيب ربط اقتران بوت مالك أوامر install pair dashboard",
    links: [
      { label: "تنصيب البوت وربطه", href: "/#install", role: "guest" },
      { label: "لوحة تحكم المالك", href: "/#dashboard", role: "owner", note: "تشغيل/إيقاف بوتك وحالته" },
      { label: "دليل الأوامر", href: "/#commands", role: "guest" },
      { label: "الشكاوى", href: "/#complaints", role: "guest" },
      { label: "محادثة المطور", href: "/#developer", role: "owner" },
      { label: "قناة البوت", href: "/#channel", role: "guest" },
    ],
  },
  {
    id: "groups", icon: "👥", title: "مجموعات", role: "owner",
    desc: "مجموعات بوتك: تفعيل/إيقاف، ميزات كل مجموعة، والشات الجماعي.",
    keywords: "مجموعات قروبات جروبات إشراف شات groups",
    links: [
      { label: "إدارة مجموعات بوتك", href: "/#dashboard/groups", role: "owner" },
      { label: "الشات الجماعي للموقع", href: "/#group", role: "guest", note: "انضمام باسم مستعار" },
    ],
  },
  {
    id: "games", icon: "♟️", title: "ألعاب وشطرنج", role: "registered",
    desc: "مركز الألعاب، الشطرنج ضد البوت أو الأصدقاء، وبقية ألعاب الويب. في واتساب: .مركز_الألعاب",
    keywords: "ألعاب العاب شطرنج مركز لعب chess games hub روليت ألغام",
    links: [
      { label: "🎮 مركز الألعاب — كل الألعاب", href: "/hub", role: "registered", token: true },
      { label: "🕹️ الأركيد الجديد: سودوكو · 2048 · تتريس", href: "/games/arcade2", role: "registered", token: true },
      { label: "🧩 سودوكو", href: "/games/arcade2#sudoku", role: "registered", token: true },
      { label: "🔢 2048", href: "/games/arcade2#g2048", role: "registered", token: true },
      { label: "🧱 تتريس", href: "/games/arcade2#tetris", role: "registered", token: true },
      { label: "♟️ الشطرنج الموحّد", href: "/chess/", role: "registered", token: true },
      { label: "كل الألعاب", href: "/hub", role: "guest", note: "التصفح للزائر؛ النقاط تحتاج رابطًا موقّعًا" },
      { label: "روليت", href: "/roulette", role: "registered", token: true },
      { label: "ألغام", href: "/mines", role: "registered", token: true },
    ],
  },
  {
    id: "gacha", icon: "🎴", title: "الغاتشا", role: "registered",
    desc: "بوابة الغاتشا الرسمية الوحيدة: سحب بنسب معلنة وأشرطة ضمان وسجل ومفضلة وتطوير وأبراج. في واتساب: .غاتشا",
    keywords: "غاتشا سحب شخصيات انمي بوابة gacha pull",
    links: [
      { label: "🎴 بوابة الغاتشا الرسمية — سحب · نسب · ضمان · سجل · مفضلة · تطوير", href: "/games/gacha", role: "registered", token: true, note: "أو اكتب .غاتشا في واتساب" },
    ],
  },
  {
    id: "weapons", icon: "🗡️", title: "الأسلحة", role: "registered",
    desc: "متجر الأسلحة: شراء وترقية وصقل وتجهيز. في واتساب: .الاسلحة",
    keywords: "أسلحة اسلحة سلاح متجر ترسانة ترقية صقل weapons shop",
    links: [
      { label: "🗡️ متجر الأسلحة — شراء وترقية وصقل", href: "/weapons", role: "registered", token: true, note: "أو اكتب .الاسلحة في واتساب" },
      { label: "الأسلحة داخل ساحة العشائر", href: "/clanwars?tab=weapons", role: "registered", token: true },
      { label: "ساحة المبارزات", href: "/arena", role: "registered", token: true },
    ],
  },
  {
    id: "clans", icon: "⚔️", title: "العشائر", role: "registered",
    desc: "قتالات العشائر وحروبها وأسلحتها في ساحة واحدة. الغاتشا في بوابتها الرسمية. في واتساب: .عشيرة",
    keywords: "عشائر عشيرة حرب ساحة clan clans",
    links: [
      { label: "ساحة العشائر والأسلحة", href: "/clanwars", role: "registered", token: true },
      { label: "ساحة المبارزات", href: "/arena", role: "registered", token: true },
    ],
  },
  {
    id: "bank", icon: "🏦", title: "بنك وصدارة", role: "registered",
    desc: "حسابك في بنك المون وصدارة الأغنياء والأقوى، وميزات البنك كاملة: وظائف وراتب، مكافآت يومي/اسبوعي/شهري، متجر وحقيبة، هدايا، ادخار وأهداف، شهادات وتأمين وحوالات مجدولة، قروض وثروات وبروفايل. في واتساب: .بنك للبنك، .مساعدة_البنك لكل الأوامر، .توب للصدارة.",
    keywords: "بنك صدارة رصيد هدايا أهداف متصدرين وظائف راتب يومي متجر حقيبة شهادة تأمين حوالة سرقة قروض ديوني ثروات ادخار بروفايل سلسلة bank leaderboard scores jobs shop",
    links: [
      { label: "بنك المون — كل الميزات (وظائف · متجر · هدايا · مكافآت)", href: "/bank", role: "registered", token: true },
      { label: "👑 قائمة top — الأغنياء والأقوى", href: "/top", role: "registered", token: true },
      { label: "صدارة الألعاب (من المركز)", href: "/hub", role: "registered", token: true },
      { label: "لوحة بنك المطوّر", href: "/bankdev", role: "dev", token: true, note: "تحتاج رابطًا موقّعًا للمالك (.لوحة_البنك)" },
    ],
  },
  {
    id: "manga", icon: "📚", title: "مانجا", role: "guest",
    desc: "مانجا موساشي موقعًا وتطبيقًا: كتالوج وقراءة وحسابك ومكتبتك وصدارة القرّاء. حمّل تطبيق الأندرويد (APK) أو افتح الموقع مباشرة — في واتساب: .مانجا_ويب أو .ويب_مانجا يرسلان زرين للخيارين.",
    keywords: "مانجا تطبيق apk تحميل قراءة كتالوج مكتبة فصول manga app download",
    links: [
      { label: "📱 حمّل التطبيق (APK)", href: "/manga/download", role: "guest" },
      { label: "🌐 افتح الموقع", href: "/manga/", role: "guest" },
      { label: "ما الجديد؟", href: "/manga#/whats-new", role: "guest" },
      { label: "المطوّرون", href: "/manga#/developers", role: "guest" },
      { label: "إدارة كتالوج المانجا", href: "/manga#/admin/catalog", role: "dev", note: "مشرف المانجا فقط" },
    ],
  },
  {
    id: "anime", icon: "🎌", title: "أنمي", role: "guest",
    desc: "موساشي أنمي: أخبار ومقالات الأنمي والموسم الحالي وجدول البث وTop 10 ومكتبتك وقوائمك وإشعارات الحلقات — في واتساب: .انمي أو .اخبار_انمي يرسل زرًا أخضر لفتح الموقع.",
    keywords: "انمي أنمي اخبار أخبار موسم جدول بث حلقات ترند anime news season schedule",
    links: [
      { label: "🎌 افتح موساشي أنمي", href: "/anime/", role: "guest" },
      { label: "📰 الأخبار والمقالات", href: "/anime#/news", role: "guest" },
      { label: "📅 جدول البث", href: "/anime#/schedule", role: "guest" },
      { label: "📚 مكتبتي", href: "/anime#/library", role: "guest" },
    ],
  },
  {
    id: "assistant", icon: "🤖", title: "المساعد موساشي", role: "owner",
    desc: "المساعد موساشي للمالك والمطوّر داخل لوحة التنصيب.",
    keywords: "مساعد ذكاء اصطناعي ai assistant",
    links: [
      { label: "فتح المساعد موساشي", href: "/#assistant", role: "owner" },
    ],
  },
  {
    id: "settings", icon: "🎨", title: "إعدادات وتخصيص", role: "guest",
    desc: "ألوان الموقع وصوره، ولوحتا المطوّر والموسيقى للمخوَّلين.",
    keywords: "إعدادات تخصيص ألوان صور مطور موسيقى settings customize dev",
    links: [
      { label: "تخصيص الموقع (ألوان وصور)", href: "/#customize", role: "guest", note: "يُحفظ في متصفحك" },
      { label: "لوحة المطوّر", href: "/#devConsole", role: "dev" },
      { label: "صفحة المطوّر (الألعاب)", href: "/dev", role: "dev", token: true, note: "تحتاج رابطًا موقّعًا للمالك (.لوحة_المطور)" },
      { label: "إدارة الموسيقى", href: "/music-admin", role: "dev" },
    ],
  },
  {
    id: "health", icon: "🩺", title: "حالة وصحة", role: "guest",
    desc: "حالة حية من خوادم البوت نفسها — تُعرض كما ترد، بلا أرقام مزيّفة.",
    keywords: "حالة صحة خادم تشغيل health status uptime",
    links: [], // يُعرض داخليًا في اللوحة (fetch حي)
  },
];

export const sectionById = (id) => SECTIONS.find((s) => s.id === id) || null;

/** هل يفتح الدورُ القسمَ/الرابط؟ dev يفتح dev+guest+registered لا owner الخاص بمالك. */
export function canAccess(role, required) {
  if (required === "dev") return role === "dev";
  if (role === "dev") return required !== "owner";
  return (RANK[role] ?? 0) >= (RANK[required] ?? 0);
}

/** تطبيع عربي للبحث: همزات/تاء مربوطة/ألف مقصورة/تشكيل. */
export function normalizeAr(text) {
  return String(text || "")
    .toLowerCase()
    .replace(/[ً-ٰٟ]/g, "")
    .replace(/[إأآا]/g, "ا").replace(/ة/g, "ه").replace(/ى/g, "ي").replace(/ؤ/g, "و").replace(/ئ/g, "ي")
    .trim();
}

export function searchSections(query) {
  const q = normalizeAr(query);
  if (!q) return SECTIONS.slice();
  return SECTIONS.filter((s) =>
    normalizeAr(`${s.title} ${s.desc} ${s.keywords} ${s.links.map((l) => l.label).join(" ")}`).includes(q));
}

/**
 * بناء رابط قسم/رابط فرعي. التوكن الموقّع يُرفق فقط إن كان الرابط token:true
 * وعلى مسار ألعاب معروف — حماية من تسرّبه لأقسام التنصيب/المانجا.
 */
const TOKEN_PATHS = [/^\/hub$/, /^\/chess\/?$/, /^\/chess2\/?$/, /^\/games\/[a-z0-9]+$/, /^\/clanwars$/, /^\/weapons$/, /^\/arena$/, /^\/bank$/, /^\/top$/, /^\/bank-classic$/, /^\/roulette$/, /^\/mines$/, /^\/bankdev$/, /^\/dev$/];
export function buildLink(link, { token = "", chat = "", name = "", user = "" } = {}) {
  const href = String(link?.href || "/panel");
  if (!link?.token || !token) return href;
  const [pathAndQuery, hash] = href.split("#");
  const [path, existingQuery] = pathAndQuery.split("?");
  if (!TOKEN_PATHS.some((re) => re.test(path))) return href;
  const params = new URLSearchParams(existingQuery || "");
  if (chat) params.set("c", chat);
  if (user) params.set("u", user);
  if (name) params.set("n", name);
  params.set("t", token);
  return `${path}?${params.toString()}${hash ? `#${hash}` : ""}`;
}

/**
 * خريطة المداخل القديمة.
 * mode=redirect: مدخل بديل لا صفحة وظيفية → 302 إلى اللوحة (مع الحفاظ على ?t=).
 * mode=keep: صفحة وظيفية قائمة → تبقى كما هي، واللوحة تربط إليها عميقًا.
 * mode=hash: وجهة داخل SPA التنصيب → تبقى، واللوحة تربط إليها.
 */
export const LEGACY_MAP = [
  { from: "/panel.html", to: "/panel", mode: "redirect" },
  { from: "/control", to: "/panel", mode: "redirect" },
  { from: "/control-panel", to: "/panel", mode: "redirect" },
  { from: "/dashboard", to: "/panel#groups", mode: "redirect", note: "كان يسقط على SPA التنصيب؛ اللوحة أوضح" },
  { from: "/games", to: "/panel#games", mode: "redirect", note: "بلا اسم لعبة لا صفحة له" },
  { from: "/", to: "/panel", mode: "keep", note: "الجذر يبقى تنصيبًا (أو بحث Madara)؛ نقله قرار منسّق" },
  { from: "/hub", to: "/panel#games", mode: "keep" },
  { from: "/clanwars", to: "/panel#clans", mode: "keep" },
  { from: "/games/gacha", to: "/panel#gacha", mode: "keep", note: "الغاتشا الرسمية الوحيدة؛ /clanwars?tab=gacha يُحوَّل إليها" },
  { from: "/weapons", to: "/panel#clans", mode: "keep" },
  { from: "/arena", to: "/panel#clans", mode: "keep" },
  { from: "/bank", to: "/panel#bank", mode: "keep" },
  { from: "/top", to: "/panel#bank", mode: "keep" },
  { from: "/bank-classic", to: "/panel#bank", mode: "keep" },
  { from: "/bankdev", to: "/panel#bank", mode: "keep" },
  { from: "/chess/", to: "/panel#games", mode: "keep" },
  { from: "/chess2", to: "/chess/", mode: "redirect", note: "شطرنج واحد موحّد" },
  { from: "/games/chess", to: "/chess/", mode: "redirect", note: "شطرنج واحد موحّد" },
  { from: "/games/chesslegend", to: "/chess/", mode: "redirect", note: "شطرنج واحد موحّد" },
  { from: "/manga", to: "/panel#manga", mode: "keep" },
  { from: "/anime", to: "/panel#anime", mode: "keep" },
  { from: "/dev", to: "/panel#settings", mode: "keep" },
  { from: "/music-admin", to: "/panel#settings", mode: "keep" },
  { from: "/#install", to: "/panel#install", mode: "hash" },
  { from: "/#dashboard", to: "/panel#install", mode: "hash" },
  { from: "/#dashboard/groups", to: "/panel#groups", mode: "hash" },
  { from: "/#assistant", to: "/panel#assistant", mode: "hash" },
  { from: "/#customize", to: "/panel#settings", mode: "hash" },
  { from: "/#devConsole", to: "/panel#settings", mode: "hash" },
];

/** إعادة توجيه مدخل قديم إن كان redirect؛ يحفظ t/c/u/n فقط، ويرمي الباقي. */
export function legacyRedirect(pathname, search = "") {
  const clean = String(pathname || "").replace(/\/+$/, "") || "/";
  const hit = LEGACY_MAP.find((m) => m.mode === "redirect" && m.from === clean);
  if (!hit) return null;
  const src = new URLSearchParams(search);
  const keep = new URLSearchParams();
  for (const k of ["t", "c", "u", "n"]) if (src.get(k)) keep.set(k, src.get(k));
  const [path, hash] = hit.to.split("#");
  const qs = keep.toString();
  return `${path}${qs ? `?${qs}` : ""}${hash ? `#${hash}` : ""}`;
}

/** قسم من هاش اللوحة: "#games" أو "#/games" → section|null (null = الرئيسية). */
export function sectionFromHash(hash) {
  const id = String(hash || "").replace(/^#\/?/, "").split(/[/?]/)[0];
  return sectionById(id);
}

/** شرح قفل صادق حسب الدور المطلوب — لا وعود كاذبة. */
export function lockHint(required) {
  if (required === "owner") return "للمالك: سجّل دخولك في لوحة التنصيب أولًا.";
  if (required === "dev") return "للمطوّر/المشرف فقط.";
  if (required === "registered") return "افتحه من رابط موقّع يرسله البوت في واتساب: .لوحة_البوت للوحة، .بنك للبنك، .غاتشا للغاتشا، .الاسلحة للأسلحة، .مركز_الألعاب للمركز.";
  return "";
}
