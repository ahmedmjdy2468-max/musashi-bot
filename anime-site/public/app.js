/* MUSASHI ANIME — original frontend. Works with the legacy API and the expanded API contract;
   every field is treated defensively (honest empty states, no fake data, no dead buttons). */
'use strict';
/* الموقع يُنشَر داخل البوت تحت بادئة /anime (الخادم يجرّدها إن وصلته، فيعمل
   مستقلًا أيضًا): كل طلبات API والأصول المحلية تحمل البادئة دائمًا. */
const BASE = '/anime';
const localUrl = path => (typeof path === 'string' && path.startsWith('/') && !path.startsWith(BASE + '/')) ? BASE + path : path;
/* روابط /media/ القادمة من الخادم (صور مرفوعة/أفاتار) تُبادَأ بالبادئة */
const prefixMedia = v => {
  if (typeof v === 'string') return v.startsWith('/media/') ? BASE + v : v;
  if (Array.isArray(v)) return v.map(prefixMedia);
  if (v && typeof v === 'object') { for (const k of Object.keys(v)) v[k] = prefixMedia(v[k]); }
  return v;
};
const $ = s => document.querySelector(s);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const arr = v => Array.isArray(v) ? v : [];
const store = {
  get(k, d) { try { return JSON.parse(localStorage.getItem('man-' + k)) ?? d; } catch { return d; } },
  set(k, v) { try { localStorage.setItem('man-' + k, JSON.stringify(v)); } catch {} },
  del(k) { try { localStorage.removeItem('man-' + k); } catch {} }
};
store.del('session'); // legacy: session tokens are never persisted anymore
let lang = 'ar';
store.set('lang', 'ar');
let theme = store.get('theme', 'dark');
/* لوحات فاخرة اختيارية بجانب الافتراضي البنفسجي/الوردي (لا يتغير):
   لونان متناغمان + لون صارخ واحد للأزرار الرئيسية فقط. */
const THEME_BG = { dark:'#08070d', light:'#faf8fd', 'lux-cream':'#f5eddc', 'lux-navy':'#071633', 'lux-charcoal':'#1b1d21' };
if (!THEME_BG[theme]) theme = 'dark';
const PALETTES = [
  { id:'dark', ar:'موساشي داكن', en:'Musashi dark', bg:'#08070d', surface:'#12101d', ink:'#f4f1fa', cta:'#a855f7', onCta:'#ffffff' },
  { id:'light', ar:'موساشي فاتح', en:'Musashi light', bg:'#faf8fd', surface:'#ffffff', ink:'#1b1530', cta:'#a855f7', onCta:'#ffffff' },
  { id:'lux-cream', ar:'كريمي وأسود', en:'Cream & black', bg:'#f5eddc', surface:'#fffaf0', ink:'#1a140d', cta:'#c2410c', onCta:'#ffffff' },
  { id:'lux-navy', ar:'كحلي وأبيض', en:'Navy & white', bg:'#071633', surface:'#0e2a5c', ink:'#ffffff', cta:'#ff2e7e', onCta:'#1c0010' },
  { id:'lux-charcoal', ar:'فحمي ورملي', en:'Charcoal & sand', bg:'#1b1d21', surface:'#262a31', ink:'#f0e7d3', cta:'#1e6bff', onCta:'#ffffff' },
];
let library = store.get('library', {});          // id -> {status, rating, fav, title, cover, nextAiring, addedAt}
let savedNews = store.get('savedNews', {});      // id -> {title, image, category, savedAt}
let profile = store.get('profile', null);        // legacy guest profile
let me = null, meLoaded = false;                                   // logged-in account (server)
let siteConfig = null, heroTimer = null, tickTimer = null, currentRoute = 'home';
let serverNotifs = { items: [], unread: 0 };   // logged-in notifications (server)
let myLists = null;                            // cached custom lists (logged-in)
let deferredInstall = null;                    // beforeinstallprompt event

/* ---------- SVG icons (no emoji) ---------- */
const P = {
  home:'M4 11.5 12 4l8 7.5V20a1.5 1.5 0 0 1-1.5 1.5h-13A1.5 1.5 0 0 1 4 20Z|M9.5 21v-6h5v6',
  news:'M5 4h13v15a1.5 1.5 0 0 1-1.5 1.5h-10A1.5 1.5 0 0 1 5 19Z|M8.5 8h6M8.5 12h6M8.5 16h4',
  article:'M6 3.5h9L19 7.5v13H6Z|M14.5 3.5v4.5H19|M9 12h6M9 15.5h6',
  calendar:'M5 5.5h14V20H5Z|M5 10h14M8.5 3.5v4M15.5 3.5v4',
  clock:'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18Z|M12 7v5l3.5 2',
  trophy:'M7.5 4h9v5a4.5 4.5 0 0 1-9 0Z|M7.5 5.5H4.8a2.7 2.7 0 0 0 2.9 4M16.5 5.5h2.7a2.7 2.7 0 0 1-2.9 4|M12 13.5V17M8.5 20.5h7M10 17h4l.6 3.5H9.4Z',
  heart:'M12 20.5S4 15.3 4 9.6A4.6 4.6 0 0 1 12 6.7a4.6 4.6 0 0 1 8 2.9c0 5.7-8 10.9-8 10.9Z',
  bell:'M6 16.5v-5a6 6 0 0 1 12 0v5l1.5 3h-15Z|M10 21a2.2 2.2 0 0 0 4 0',
  mail:'M3.5 6h17v12h-17Z|M4 7l8 6 8-6',
  search:'M11 5a6 6 0 1 0 0 12 6 6 0 0 0 0-12Z|M15.5 15.5 20.5 20.5',
  sun:'M12 17a5 5 0 1 0 0-10 5 5 0 0 0 0 10Z|M12 2.5v2.5M12 19v2.5M2.5 12H5M19 12h2.5M5 5l1.8 1.8M17.2 17.2 19 19M19 5l-1.8 1.8M6.8 17.2 5 19',
  moon:'M20 14.5A8.5 8.5 0 1 1 9.5 4a7 7 0 0 0 10.5 10.5Z',
  user:'M12 11.5a4 4 0 1 0 0-8 4 4 0 0 0 0 8Z|M4.5 20.5a7.5 7.5 0 0 1 15 0',
  star:'M12 3.5l2.6 5.4 5.9.8-4.3 4.1 1 5.9L12 16.9l-5.2 2.8 1-5.9L3.5 9.7l5.9-.8Z',
  flame:'M12 21c-4 0-6.5-2.6-6.5-6.2 0-2.5 1.4-4.4 2.8-6.3.5 1.2 1.3 2 2.2 2.4C10.3 7.6 11.4 4.6 14.5 3c-.3 3 .8 4.6 2 6.4 1 1.5 2 3 2 5.4C18.5 18.4 16 21 12 21Z',
  play:'M8 5.5v13l11-6.5Z',
  chev:'M9 5l7 7-7 7',
  arrow:'M4 12h15M14 6l6 6-6 6',
  share:'M12 15V4M8 7.5 12 3.5l4 4|M5 13v7h14v-7',
  bookmark:'M7 4h10v16.5L12 16.5 7 20.5Z',
  eye:'M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12Z|M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6Z',
  x:'M6 6l12 12M18 6 6 18',
  check:'M4.5 12.5 9.5 17.5 19.5 6.5',
  spark:'M12 3l1.9 5.6L19.5 10l-5.6 1.9L12 17.5l-1.9-5.6L4.5 10l5.6-1.4Z|M19 16.5l.8 2.2 2.2.8-2.2.8L19 22.5l-.8-2.2-2.2-.8 2.2-.8Z',
  book:'M5 4.5A1.5 1.5 0 0 1 6.5 3H19v15H6.7A1.7 1.7 0 0 0 5 19.7Z|M5 18.5A1.5 1.5 0 0 1 6.5 17H19v4H6.5A1.5 1.5 0 0 1 5 19.5Z',
  layers:'M12 3.5 21 8l-9 4.5L3 8Z|M3.5 12.5 12 16.7l8.5-4.2M3.5 16.5 12 20.7l8.5-4.2',
  chart:'M4 20V10M10 20V4M16 20v-8M21 20H3',
  image:'M4 5h16v14H4Z|M4 16l5-5 3.5 3.5L16 11l4 4|M9 9.5a1.6 1.6 0 1 0 0-3.2 1.6 1.6 0 0 0 0 3.2Z',
  users:'M9 11.5a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7Z|M3 20a6 6 0 0 1 12 0|M16 4.6a3.5 3.5 0 0 1 0 6.8M17.5 14.4A6 6 0 0 1 21 20',
  chat:'M4 5h16v11H9l-5 4Z|M8 9.5h8M8 12.8h5',
  tag:'M4 4h7l9 9-7 7-9-9Z|M8 8.5a1.4 1.4 0 1 0 0-2.8 1.4 1.4 0 0 0 0 2.8Z',
  megaphone:'M4 10.5v3l3 .5V10Z|M7 10l11-4.5v13L7 14|M9.5 14.8V19a1.8 1.8 0 0 0 3.6 0v-3',
  edit:'M4.5 19.5 5.6 15 16.8 3.8a2.1 2.1 0 0 1 3 3L8.6 18Z|M14.8 5.8l3 3',
  trash:'M4.5 6.5h15M9.5 6V4h5v2M6.5 6.5l1 13.5h9l1-13.5|M10 10.5v6M14 10.5v6',
  upload:'M12 16V5M7.5 9.5 12 5l4.5 4.5|M4.5 20h15',
  link:'M10 14a4.5 4.5 0 0 0 6.4 0l3-3a4.5 4.5 0 0 0-6.4-6.4l-1.5 1.5|M14 10a4.5 4.5 0 0 0-6.4 0l-3 3a4.5 4.5 0 0 0 6.4 6.4l1.5-1.5',
  palette:'M12 21a9 9 0 1 1 9-9c0 2.4-1.8 3.6-3.8 3.6h-2.4a2.3 2.3 0 0 0-1.8 3.7c.5.8-.1 1.7-1 1.7Z|M7.5 10.5h.01M12 7.5h.01M16.5 10.5h.01',
  settings:'M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6Z|M12 2.8v3M12 18.2v3M2.8 12h3M18.2 12h3M5.5 5.5l2.1 2.1M16.4 16.4l2.1 2.1M18.5 5.5l-2.1 2.1M7.6 16.4l-2.1 2.1',
  alert:'M12 4 21.5 20h-19Z|M12 10v4.5M12 17.3v.2',
  copy:'M9 9h11v11H9Z|M5 15H4V4h11v1',
  logout:'M14 4h5v16h-5|M3.5 12H15M11.5 7.5 16 12l-4.5 4.5',
  send:'M21 3.5 10.5 14M21 3.5 14 21l-3.5-7L3.5 10.5Z',
  plus:'M12 5v14M5 12h14', minus:'M5 12h14',
  flag:'M5 21V4h11l-2.5 4L16 12H5',
  reply:'M9 10 4.5 14.5 9 19M4.5 14.5H15a5 5 0 0 1 5 5',
  list:'M8.5 6.5h12M8.5 12h12M8.5 17.5h12M4 6.5h.01M4 12h.01M4 17.5h.01',
  shuffle:'M4 6h4l8 12h4M20 6h-4l-2.5 3.7M4 18h4l2.5-3.7M17 3.5 20.5 6 17 8.5M17 15.5 20.5 18 17 20.5',
  download:'M12 4v11M7.5 11 12 15.5 16.5 11M4.5 20h15',
  lock:'M6.5 11h11v9h-11Z|M9 11V8a3 3 0 0 1 6 0v3',
  globe:'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18Z|M3.5 12h17M12 3.5c2.4 2.3 3.6 5.2 3.6 8.5s-1.2 6.2-3.6 8.5c-2.4-2.3-3.6-5.2-3.6-8.5s1.2-6.2 3.6-8.5Z',
  history:'M4 12a8 8 0 1 1 2.3 5.6M4 20v-5h5|M12 8v4.5l3 1.8',
  filter:'M4 5h16l-6.2 7.2V19l-3.6-2v-4.8Z',
  eyeOff:'M3 12s3.5-6 9-6c2 0 3.7.8 5.1 1.9M21 12s-3.5 6-9 6c-2 0-3.7-.8-5.1-1.9|M4 4l16 16',
  refresh:'M20 12a8 8 0 1 1-2.3-5.6M20 4v5h-5'
};
const icon = (n, cls = 'ic') => `<svg class="${cls}" data-icon="${n}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${(P[n] || '').split('|').map(d => `<path pathLength="1" d="${d}"/>`).join('')}</svg>`;
const starFill = (cls = '') => `<svg class="${cls}" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M12 3.5l2.6 5.4 5.9.8-4.3 4.1 1 5.9L12 16.9l-5.2 2.8 1-5.9L3.5 9.7l5.9-.8Z"/></svg>`;
/* Purple star seal for Musashi team (admin/editor), original SVG. */
let badgeSeq = 0;
const teamBadge = role => (role === 'admin' || role === 'editor' || role === 'founder')
  ? `<span class="team-badge" role="img" title="${lang === 'ar' ? 'فريق موساشي' : 'Musashi team'}" aria-label="${lang === 'ar' ? 'فريق موساشي' : 'Musashi team'}"><svg viewBox="0 0 24 24" aria-hidden="true"><defs><linearGradient id="tbg${++badgeSeq}" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#a855f7"/><stop offset="1" stop-color="#ec4899"/></linearGradient></defs><path fill="url(#tbg${badgeSeq})" d="M12 1.8l2.5 2 3.2-.4 1 3.1 3 1.3-1.2 3 1.2 3-3 1.3-1 3.1-3.2-.4-2.5 2-2.5-2-3.2.4-1-3.1-3-1.3 1.2-3-1.2-3 3-1.3 1-3.1 3.2.4z"/><path fill="#fff" d="M12 6.2l1.7 3.6 3.9.5-2.9 2.7.8 3.9L12 15l-3.5 1.9.8-3.9-2.9-2.7 3.9-.5z"/></svg></span>`
  : '';
const heartFill = () => `<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M12 20.5S4 15.3 4 9.6A4.6 4.6 0 0 1 12 6.7a4.6 4.6 0 0 1 8 2.9c0 5.7-8 10.9-8 10.9Z"/></svg>`;

/* ---------- i18n ---------- */
const I18N = {
ar:{skip:'تخطَّ إلى المحتوى',brand:'أخبار أنمي موساشي',navHome:'الرئيسية',navNews:'الأخبار',navArticles:'المقالات',navSeason:'الموسم',navSchedule:'الجدول',navTop:'الأفضل',navLibrary:'مكتبتي',navProfile:'ملفي',navAdmin:'الإدارة',
searchPh:'ابحث عن أنمي أو خبر أو شخصية أو استوديو…',footerNote:'بيتٌ عربي لعشّاق الأنمي: أخبار ومقالات ومواسم وشخصيات وقوائمك الخاصة، بروح موساشي ولمسة تليق بذوقك. الصور والعناوين لأصحابها.',footerRights:'المحتوى التحريري بحقوق موساشي.',
breaking:'عاجل',featured:'المميز الآن',viewAnime:'عرض الأنمي',fav:'المفضلة',more:'عرض الكل',details:'التفاصيل',
latestNews:'أحدث الأخبار',latestArticles:'أحدث المقالات',airingNow:'يُعرض حاليًا',comingSoon:'قادم قريبًا',miniSchedule:'جدول اليوم وغدًا',
mostPopular:'الأكثر شعبية',topRated:'الأعلى تقييمًا',newest:'أحدث الإضافات',categories:'التصنيفات',manga:'مانغا',characters:'أفضل الشخصيات',
updates:'آخر التحديثات',seasonNow:'أنمي الموسم الحالي',trending:'التريند',readMore:'اقرأ الخبر',by:'بقلم',views:'مشاهدة',
score:'التقييم',episodes:'الحلقات',ep:'حلقة',unknown:'غير معروف',nextEp:'الحلقة القادمة',popularity:'الشعبية',favourites:'المفضّلون',
day:'يوم',hour:'ساعة',min:'دقيقة',sec:'ثانية',now:'الآن',today:'اليوم',tomorrow:'غدًا',
loading:'جارٍ التحميل…',errorTitle:'تعذّر فتح هذا القسم الآن',retry:'حاول مجددًا',empty:'لا توجد نتائج',emptyHint:'جرّب تغيير البحث أو الفلاتر.',
noNews:'لا أخبار منشورة بعد',noNewsHint:'فريق موساشي يجهّز أولى الأخبار الآن. تابعنا، وأول ما يُنشر خبر ستجده هنا — وبانتظاره تصفّح الموسم الحالي وأفضل الشخصيات.',noArticles:'لا مقالات منشورة بعد',noArticlesHint:'ستظهر هنا مقالات فريق موساشي قريبًا.',
newsTitle:'أخبار الأنمي',articlesTitle:'مقالات موساشي',all:'الكل',breakingOnly:'العاجل فقط',searchNews:'ابحث في الأخبار…',searchArticles:'ابحث في المقالات…',
share:'مشاركة',copyLink:'نسخ الرابط',copied:'تم نسخ الرابط',save:'حفظ',savedItem:'محفوظ',related:'ذات صلة',relatedNews:'أخبار مرتبطة',
comments:'التعليقات',noComments:'لا تعليقات بعد — كن أول من يعلّق.',yourName:'اسمك',yourComment:'اكتب تعليقك…',postComment:'نشر التعليق',commentPosted:'تم نشر تعليقك',
searchTitle:'البحث والتصفح',fGenre:'التصنيف',fYear:'السنة',fSeason:'الموسم',fStatus:'الحالة',fFormat:'النوع',fSort:'الترتيب',fStudio:'الاستوديو',
sortPop:'الأكثر شعبية',sortTrend:'التريند',sortScore:'الأعلى تقييمًا',sortNew:'الأحدث',sortUpd:'آخر تحديث',loadMore:'تحميل المزيد',
seasonCurrent:'الموسم الحالي',seasonUpcoming:'الموسم القادم',scheduleTitle:'جدول البث',scheduleSub:'مواعيد الحلقات القادمة بتوقيتك المحلي، مع عدّ تنازلي حي.',
searchAnime:'ابحث عن أنمي في الجدول…',noSchedule:'لا حلقات مجدولة في هذا اليوم.',manual:'موعد يدوي',
topTitle:'أفضل عشرة',libraryTitle:'مكتبتي',libEmpty:'مكتبتك فارغة',libEmptyHint:'اضغط قلب أي أنمي أو افتح تفاصيله وأضفه لمكتبتك.',
stWatching:'أشاهده',stPlanned:'أخطط له',stCompleted:'أكملته',stDropped:'تركته',myRating:'تقييمي',remove:'حذف من مكتبتي',addLib:'أضف لمكتبتي',
statTotal:'عمل في مكتبتي',statFav:'في المفضلة',statWatching:'أشاهده الآن',statDone:'أكملته',
story:'القصة',chars:'الشخصيات',staff:'طاقم العمل',relations:'أعمال مرتبطة',recommendations:'أعمال مشابهة',trailer:'التريلر',
studio:'الاستوديو',format:'النوع',status:'الحالة',season:'الموسم',duration:'مدة الحلقة',minute:'دقيقة',voice:'الصوت',votes:'مصوّت',
follow:'متابعة',following:'تتابع',notifTitle:'إشعارات الحلقات القادمة',notifEmpty:'لا حلقات قادمة من مفضّلتك خلال ٧ أيام. أضف أنمي للمفضلة وستظهر حلقاته هنا.',
profileTitle:'ملفي الشخصي',profileSub:'حسابك ومحفوظاتك في موساشي أنمي — محفوظة على جهازك، وتتزامن بين أجهزتك بعد تسجيل الدخول.',
register:'تسجيل / تحديث الحساب',name:'الاسم',email:'البريد الإلكتروني',registered:'تم حفظ حسابك',savedNewsT:'أخبار ومقالات محفوظة',
noSavedNews:'لا محفوظات بعد. احفظ أي خبر أو مقال من صفحة قراءته.',guest:'زائر موساشي',memberSince:'عضو موساشي',
sgAnime:'أنمي',sgNews:'أخبار',sgArticles:'مقالات',sgChars:'شخصيات',sgStudios:'استوديوهات',sgManga:'مانغا',seeAll:'عرض كل النتائج',
adLabel:'إعلان',savedToast:'تم الحفظ في مكتبتك',removedToast:'حُذف من مكتبتك',favOn:'أُضيف للمفضلة',favOff:'أُزيل من المفضلة',
adminTitle:'لوحة إدارة موساشي',adminSub:'إدارة الأخبار والمقالات والمميز والإعلانات والوسائط والمستخدمين والتعليقات والتصنيفات والمواعيد.',
token:'رمز الإدارة',tokenHint:'الرمز المضبوط في بيئة السيرفر (ADMIN_TOKEN). يُحفظ في جلسة المتصفح فقط ولا يُرسل إلا للسيرفر.',
enter:'دخول',logout:'خروج',overview:'نظرة عامة',adminNews:'الأخبار والمقالات',adminFeatured:'المميز',adminAnn:'الإعلانات النصية',
adminAds:'البنرات الإعلانية',adminMedia:'الوسائط',adminUsers:'المستخدمون',adminComments:'التعليقات',adminCats:'التصنيفات',adminManual:'مواعيد يدوية',
addNew:'إضافة جديد',edit:'تعديل',del:'حذف',saveBtn:'حفظ',cancel:'إلغاء',confirmDel:'حذف هذا العنصر نهائيًا؟',done:'تم بنجاح',
upload:'رفع صورة',uploadHint:'اسحب صورة أو اضغط للاختيار — تُرفع إلى السيرفر.',orUrl:'أو أضف برابط',
noData:'لا بيانات بعد.',adminError:'تعذّر الوصول لهذا القسم — تأكد من الرمز وأن السيرفر يدعم الإدارة.',
seasons:{WINTER:'شتاء',SPRING:'ربيع',SUMMER:'صيف',FALL:'خريف'},
statuses:{RELEASING:'يُعرض الآن',FINISHED:'منتهي',NOT_YET_RELEASED:'لم يصدر بعد',CANCELLED:'ملغي',HIATUS:'متوقف مؤقتًا'},
days:['الأحد','الاثنين','الثلاثاء','الأربعاء','الخميس','الجمعة','السبت']},
en:{skip:'Skip to content',brand:'Musashi Anime News',navHome:'Home',navNews:'News',navArticles:'Articles',navSeason:'Season',navSchedule:'Schedule',navTop:'Top 10',navLibrary:'My Library',navProfile:'Profile',navAdmin:'Admin',
searchPh:'Search anime, news, characters, studios…',footerNote:'A home for anime fans: news, articles, seasons, characters and your own lists, with the Musashi spirit. Artwork and titles belong to their owners.',footerRights:'Editorial content © Musashi.',
breaking:'Breaking',featured:'Featured now',viewAnime:'View anime',fav:'Favorite',more:'View all',details:'Details',
latestNews:'Latest news',latestArticles:'Latest articles',airingNow:'Airing now',comingSoon:'Coming soon',miniSchedule:'Today & tomorrow',
mostPopular:'Most popular',topRated:'Top rated',newest:'Newest additions',categories:'Categories',manga:'Manga',characters:'Characters',
updates:'Latest updates',seasonNow:'This season',trending:'Trending',readMore:'Read story',by:'By',views:'views',
score:'Score',episodes:'Episodes',ep:'Ep',unknown:'Unknown',nextEp:'Next episode',popularity:'Popularity',favourites:'Favourites',
day:'d',hour:'h',min:'m',sec:'s',now:'Now',today:'Today',tomorrow:'Tomorrow',
loading:'Loading…',errorTitle:'Could not load data',retry:'Retry',empty:'No results',emptyHint:'Try changing search or filters.',
noNews:'No news published yet',noNewsHint:'News published by the Musashi team will appear here.',noArticles:'No articles published yet',noArticlesHint:'Musashi articles will appear here soon.',
newsTitle:'Anime news',articlesTitle:'Musashi articles',all:'All',breakingOnly:'Breaking only',searchNews:'Search news…',searchArticles:'Search articles…',
share:'Share',copyLink:'Copy link',copied:'Link copied',save:'Save',savedItem:'Saved',related:'Related',relatedNews:'Related news',
comments:'Comments',noComments:'No comments yet — be the first.',yourName:'Your name',yourComment:'Write your comment…',postComment:'Post comment',commentPosted:'Comment posted',
searchTitle:'Search & browse',fGenre:'Genre',fYear:'Year',fSeason:'Season',fStatus:'Status',fFormat:'Format',fSort:'Sort',fStudio:'Studio',
sortPop:'Most popular',sortTrend:'Trending',sortScore:'Top rated',sortNew:'Newest',sortUpd:'Recently updated',loadMore:'Load more',
seasonCurrent:'Current season',seasonUpcoming:'Next season',scheduleTitle:'Airing schedule',scheduleSub:'Upcoming episodes in your local time, with a live countdown.',
searchAnime:'Search anime in schedule…',noSchedule:'No episodes scheduled this day.',manual:'Manual slot',
topTitle:'Top 10',libraryTitle:'My Library',libEmpty:'Your library is empty',libEmptyHint:'Tap the heart on any anime or open its details and add it.',
stWatching:'Watching',stPlanned:'Planned',stCompleted:'Completed',stDropped:'Dropped',myRating:'My rating',remove:'Remove from library',addLib:'Add to library',
statTotal:'In my library',statFav:'Favorites',statWatching:'Watching',statDone:'Completed',
story:'Synopsis',chars:'Characters',staff:'Staff',relations:'Related',recommendations:'Similar',trailer:'Trailer',
studio:'Studio',format:'Format',status:'Status',season:'Season',duration:'Episode length',minute:'min',voice:'VA',votes:'votes',
follow:'Follow',following:'Following',notifTitle:'Upcoming episodes',notifEmpty:'No upcoming episodes from your favorites in 7 days. Favorite an anime and its episodes will appear here.',
profileTitle:'My profile',profileSub:'Your account and saved items — stored on your device, optionally synced to the server.',
register:'Register / update account',name:'Name',email:'Email',registered:'Account saved',savedNewsT:'Saved news & articles',
noSavedNews:'Nothing saved yet. Save any story from its reading page.',guest:'Musashi guest',memberSince:'Musashi member',
sgAnime:'Anime',sgNews:'News',sgArticles:'Articles',sgChars:'Characters',sgStudios:'Studios',sgManga:'Manga',seeAll:'See all results',
adLabel:'Ad',savedToast:'Saved to your library',removedToast:'Removed from library',favOn:'Added to favorites',favOff:'Removed from favorites',
adminTitle:'Musashi admin',adminSub:'Manage news, articles, featured, announcements, ads, media, users, comments, categories and manual slots.',
token:'Admin token',tokenHint:'The ADMIN_TOKEN set on the server. Kept in this browser session only.',
enter:'Enter',logout:'Log out',overview:'Overview',adminNews:'News & articles',adminFeatured:'Featured',adminAnn:'Announcements',
adminAds:'Ad banners',adminMedia:'Media',adminUsers:'Users',adminComments:'Comments',adminCats:'Categories',adminManual:'Manual slots',
addNew:'Add new',edit:'Edit',del:'Delete',saveBtn:'Save',cancel:'Cancel',confirmDel:'Delete this item permanently?',done:'Done',
upload:'Upload image',uploadHint:'Drop an image or tap to choose — uploaded to the server.',orUrl:'Or add by URL',
noData:'No data yet.',adminError:'Could not reach this section — check the token and server support.',
seasons:{WINTER:'Winter',SPRING:'Spring',SUMMER:'Summer',FALL:'Fall'},
statuses:{RELEASING:'Airing',FINISHED:'Finished',NOT_YET_RELEASED:'Not yet released',CANCELLED:'Cancelled',HIATUS:'Hiatus'},
days:['Sunday','Monday','Tuesday','Wednesday','Thursday','Friday','Saturday']}
};
const t = () => I18N[lang];
const GENRES = ['Action','Adventure','Comedy','Drama','Fantasy','Horror','Mecha','Music','Mystery','Psychological','Romance','Sci-Fi','Slice of Life','Sports','Supernatural','Thriller'];
/* Arabic labels for every external enum (values stay English for API filters) */
const GENRE_AR = { Action:'أكشن', Adventure:'مغامرات', Comedy:'كوميديا', Drama:'دراما', Ecchi:'إيتشي',
  Fantasy:'خيال', Horror:'رعب', 'Mahou Shoujo':'فتاة ساحرة', Mecha:'ميكا', Music:'موسيقى', Mystery:'غموض',
  Psychological:'نفسي', Romance:'رومانسي', 'Sci-Fi':'خيال علمي', 'Slice of Life':'شريحة من الحياة',
  Sports:'رياضة', Supernatural:'خارق للطبيعة', Thriller:'إثارة', 'Martial Arts':'فنون قتالية',
  School:'مدرسي', Military:'عسكري', Historical:'تاريخي', Parody:'محاكاة ساخرة', Demons:'شياطين',
  Magic:'سحر', Vampire:'مصاصو دماء', Space:'فضاء', Game:'ألعاب', Cars:'سيارات', Dementia:'جنون',
  Josei:'جوسي', Seinen:'سينين', Shoujo:'شوجو', Shounen:'شونين', Kids:'أطفال', Harem:'حريم',
  'Super Power':'قوى خارقة', Samurai:'ساموراي', Police:'شرطة', 'Award Winning':'حائز على جوائز',
  'Boys Love':'حب الفتيان', 'Girls Love':'حب الفتيات', Suspense:'تشويق', Gourmet:'طعام',
  'Avant Garde':'طليعي', Workplace:'مكان العمل', 'Idols (Female)':'آيدول', 'Idols (Male)':'آيدول',
  'Magical Sex Shift':'تحول سحري', 'Video Game':'ألعاب فيديو', 'Visual Arts':'فنون بصرية',
  'Anthropomorphic':'مجسّم', 'CGDCT':'فتيات لطيفات', Childcare:'رعاية أطفال', 'Combat Sports':'رياضات قتالية',
  Delinquents:'جانحون', Detective:'تحقيق', Educational:'تعليمي', 'Gag Humor':'فكاهة',
  Gore:'دموي', 'High Stakes Game':'ألعاب عالية المخاطر', 'Iyashikei':'مريح', 'Love Polygon':'مثلث حب',
  'Magical Girl':'فتاة ساحرة', 'Mahou Shounen':'فتى ساحر', 'Medical':'طبي', 'Memoir':'مذكرات',
  'Mythology':'أساطير', 'Organized Crime':'جريمة منظمة', 'Otaku Culture':'ثقافة الأوتاكو',
  'Performing Arts':'فنون أدائية', Pets:'حيوانات أليفة', Reincarnation:'تناسخ', 'Reverse Harem':'حريم معكوس',
  'Romantic Subtext':'رومانسية ضمنية', Showbiz:'عالم الترفيه', 'Strategy Game':'ألعاب استراتيجية',
  'Survival':'نجاة', 'Team Sports':'رياضات جماعية', 'Time Travel':'سفر عبر الزمن', 'Urban Fantasy':'خيال حضري',
  Villainess:'شريرة', 'Visual Novel':'رواية بصرية', 'Adult Cast':'طاقم بالغ', 'Crossdressing':'تنكر',
  'Isekai':'إيسيكاي', 'Shoujo Ai':'شوجو آي', 'Shounen Ai':'شونين آي', Yaoi:'ياوي', Yuri:'يوري',
  Hentai:'هنتاي', 'Erotica':'إيروتيكا', Suspense2:'تشويق' };
const FORMAT_AR = { TV:'مسلسل تلفزيوني', TV_SHORT:'مسلسل قصير', MOVIE:'فيلم', SPECIAL:'حلقة خاصة',
  OVA:'أوفا', ONA:'أونا (بث شبكي)', MUSIC:'فيديو موسيقي', MANGA:'مانغا', NOVEL:'رواية',
  ONE_SHOT:'قصة واحدة', CM:'إعلان', PV:'فيديو ترويجي', 'TV Special':'حلقة تلفزيونية خاصة' };
const RELATION_AR = { ADAPTATION:'اقتباس', PREQUEL:'جزء سابق', SEQUEL:'جزء لاحق', PARENT:'العمل الأصلي',
  SIDE_STORY:'قصة جانبية', CHARACTER:'شخصية مشتركة', SUMMARY:'ملخص', ALTERNATIVE:'نسخة بديلة',
  SPIN_OFF:'عمل فرعي', OTHER:'ذو صلة', SOURCE:'المصدر', COMPILATION:'تجميع', CONTAINS:'يتضمن',
  'Sequel':'جزء لاحق', 'Prequel':'جزء سابق', 'Side Story':'قصة جانبية', 'Spin-off':'عمل فرعي',
  'Alternative Version':'نسخة بديلة', 'Alternative Setting':'عالم بديل', 'Full Story':'القصة الكاملة',
  'Parent Story':'القصة الأصلية', 'Summary':'ملخص', 'Character':'شخصية مشتركة', 'Other':'ذو صلة',
  'Adaptation':'اقتباس', 'Voice Actor':'مؤدّي صوت', 'Main':'رئيسي', 'Supporting':'مساند' };
const ROLE_AR = { MAIN:'رئيسي', SUPPORTING:'مساند', BACKGROUND:'خلفية', Main:'رئيسي', Supporting:'مساند', Director:'المخرج',
  'Original Creator':'المؤلف الأصلي', 'Character Design':'تصميم الشخصيات', 'Series Composition':'تكوين السلسلة',
  'Music':'الموسيقى', 'Script':'السيناريو', 'Storyboard':'لوحة القصة', 'Episode Director':'مخرج الحلقة',
  'Animation Director':'مخرج التحريك', 'Key Animation':'تحريك رئيسي', 'Art Director':'المخرج الفني',
  'Sound Director':'مخرج الصوت', 'Producer':'المنتج', 'Theme Song Performance':'أداء الأغنية',
  'Theme Song Composition':'تلحين الأغنية', 'Theme Song Lyrics':'كلمات الأغنية', 'Inserted Song Performance':'أغنية داخلية',
  'Art Design':'تصميم فني', 'Color Design':'تصميم الألوان', 'Sub Character Design':'تصميم الشخصيات الفرعية',
  Editing:'المونتاج', 'Monster Design':'تصميم الوحوش', 'Prop Design':'تصميم الأدوات',
  'Mechanical Design':'تصميم الآليات', 'Photography':'التصوير', 'Planning':'التخطيط',
  'Chief Animation Director':'رئيس مخرجي التحريك', 'Assistant Director':'مساعد المخرج' };
const genreLabel = g => lang === 'ar' ? (GENRE_AR[g] || g || '') : (g || '');
const formatLabel = f => lang === 'ar' ? (FORMAT_AR[f] || f || '') : (f || '');
const statusLabel = st => t().statuses[st] || (st === 'SCHEDULED' ? (lang === 'ar' ? 'مجدول' : 'Scheduled') : (st || ''));
const relationLabel = r => lang === 'ar' ? (RELATION_AR[r] || r || '') : (r || '');
const roleLabel = r => lang === 'ar' ? (ROLE_AR[r] || r || '') : (r || '');
/* Arabic synopsis by default; original only on explicit request (details toggle) */
const descOf = a => lang === 'ar' ? (a?.descriptionAr || '') : (a?.description || '');
const suggestMeta = a => {
  const raw = a?.subtitle || [formatLabel(a?.format), seasonLabel(a), statusLabel(a?.status)].filter(Boolean).join(' · ');
  return String(raw || '').split(' · ').map(part => {
    const bit = String(part || '').trim();
    if (!bit) return '';
    if (/^\d{4}$/.test(bit)) return fmtYear(bit);
    const labeled = formatLabel(bit);
    if (labeled && labeled !== bit) return labeled;
    const status = statusLabel(bit);
    if (status && status !== bit) return status;
    return bit.replace(/\d/g, d => lang === 'ar' ? '٠١٢٣٤٥٦٧٨٩'[d] : d);
  }).filter(Boolean).join(' · ');
};

/* ---------- API (defensive: legacy + expanded contract) ---------- */
/* Session token lives in memory only for this page session (fallback when a
   webview blocks cookies); the durable session is the HttpOnly cookie.
   Nothing credential-shaped is written to localStorage. */
let memorySessionToken = '';
const sessionToken = () => memorySessionToken;
async function api(path, opts = {}) {
  const tok = sessionToken();
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), opts.timeout || 20000);
  let r;
  try {
  r = await fetch(localUrl(path), { credentials: 'same-origin', cache: 'no-store', ...opts, signal: ctl.signal,
    headers: { 'Content-Type': 'application/json', ...(tok ? { Authorization: 'Bearer ' + tok } : {}), ...(opts.headers || {}) } });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) { const e = new Error(j.message || (lang === 'ar' ? 'تعذّر إكمال الطلب الآن. حاول مجددًا.' : 'Could not complete the request. Try again.')); e.status = r.status; e.code = j.error || ''; e.needsVerification = !!j.needsVerification; e.email = j.email || ''; throw e; }
  return prefixMedia(j);
  } finally { clearTimeout(timer); }
}
const apiSafe = (path, fallback) => api(path).catch(() => fallback);
const adminToken = () => sessionStorage.getItem('man-admin') || '';
const adminApi = (path, opts = {}) => api(path, { ...opts, headers: { 'x-admin-token': adminToken(), ...(opts.headers || {}) } });
let syncTimer = null;
function syncLists() {
  if (!me) return;
  clearTimeout(syncTimer);
  syncTimer = setTimeout(() => {
    api('/api/me/sync', { method: 'POST', body: JSON.stringify({ mode: 'replace', library, savedNews }) })
      .then(j => { if (j.user) me = j.user; }).catch(() => {});
  }, 500);
}
function track(type, id) { fetch(BASE + '/api/track', { method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ type, id, path: location.hash }) }).catch(() => {}); }
async function loadSiteConfig(force) {
  if (siteConfig && !force) return siteConfig;
  siteConfig = await apiSafe('/api/site-config', {});
  return siteConfig;
}

/* ---------- Normalizers (any shape in, one shape out) ---------- */
const CAT_LABELS={breaking:['عاجل','Breaking'],official:['إعلانات رسمية','Official'],season:['مواسم جديدة','New seasons'],delay:['تأجيلات','Delays'],movie:['أفلام','Movies'],studio:['استوديوهات','Studios'],manga:['مانغا','Manga'],general:['عام','General'],analysis:['تحليل','Analysis'],review:['مراجعة','Review'],report:['تقرير','Report']};
const catLabel=c=>CAT_LABELS[c]?CAT_LABELS[c][lang==='ar'?0:1]:(c||'');
const FALLBACK_POSTERS = ['/poster-neon.webp', '/poster-witch.webp', '/poster-mecha.webp', '/hero-art.webp'].map(x => BASE + x);
function fallbackPoster(seed) { let h = 0; for (const c of String(seed || 'musashi')) h = (h * 31 + c.charCodeAt(0)) >>> 0; return FALLBACK_POSTERS[h % FALLBACK_POSTERS.length]; }
function normTitles(a) {
  const ti = a.titles || a.title || {};
  if (typeof ti === 'string') return { romaji: ti, english: ti, native: '' };
  return { romaji: ti.romaji || ti.en || ti.english || a.name || '', english: ti.english || ti.en || ti.romaji || a.name || '', native: ti.native || ti.japanese || '' };
}
function titleOf(a) {
  /* العناوين تبقى أصلية دائمًا؛ العنوان العربي يظهر فقط إن كان يدويًا أو رسميًا. */
  if (a?.titleAr) return a.titleAr;
  const ti = normTitles(a || {});
  return (ti.romaji || ti.english || ti.native || '—');
}
function scoreOf(a) { const s = Number(a?.score ?? a?.averageScore ?? a?.meanScore); if (!Number.isFinite(s) || s <= 0) return null; return s > 10 ? s / 10 : s; }
const num = (v, d = 0) => { const n = Number(v); return Number.isFinite(n) ? n : d; };
function airingAtSec(na) {
  if (!na) return null;
  let v = na.airingAt ?? na.at ?? na.time ?? na.date;
  if (v == null) return null;
  if (typeof v === 'string') { const d = Date.parse(v); return isNaN(d) ? null : Math.floor(d / 1000); }
  return v > 1e12 ? Math.floor(v / 1000) : v;
}
function normAiring(na) { const at = airingAtSec(na); return at ? { episode: na.episode ?? na.ep ?? null, airingAt: at } : null; }
const nameList = v => arr(v).map(x => typeof x === 'string' ? x : (x?.name || x?.title || '')).filter(Boolean);
function normAnime(a) {
  if (!a || typeof a !== 'object') return null;
  return { ...a, id: a.id ?? a.animeId ?? a.sourceId, titles: normTitles(a),
    cover: a.cover || a.image || a.poster || a.coverImage?.extraLarge || a.coverImage?.large || '',
    banner: a.banner || a.bannerImage || '', description: String(a.description || a.synopsis || '').replace(/<[^>]+>/g, ''),
    episodes: num(a.episodes) > 0 ? Math.floor(num(a.episodes)) : null,
    duration: num(a.duration) > 0 ? Math.floor(num(a.duration)) : null,
    popularity: num(a.popularity), favourites: num(a.favourites),
    genres: nameList(a.genres), studios: nameList(a.studios), nextAiring: normAiring(a.nextAiring || a.nextAiringEpisode) };
}
const normList = v => arr(v).map(normAnime).filter(x => x && x.id != null);
function normNews(n) {
  if (!n || typeof n !== 'object') return null;
  const body = String(n.body || n.content || n.text || '');
  return { ...n, id: n.id, title: n.title || '', body,
    excerpt: n.excerpt || n.summary || body.replace(/<[^>]+>/g, '').slice(0, 220),
    image: n.image || n.cover || n.thumbnail || '', category: n.category || n.tag || '',
    type: n.type === 'article' ? 'article' : 'news', author: n.author || n.authorName || '', authorAvatar: n.authorAvatar || '', authorRole: n.authorRole || '',
    createdAt: n.createdAt || n.publishedAt || n.date || null, views: n.views ?? n.viewCount ?? null,
    breaking: !!(n.breaking || n.isBreaking), tags: nameList(n.tags), sourceUrl: n.sourceUrl || '', animeId: n.animeId || '', animeTitle: n.animeTitle || '', animeCover: n.animeCover || '' };
}
const normNewsList = v => arr(v).map(normNews).filter(x => x && x.id != null && x.title);
function normHome(h) {
  h = h || {};
  const trending = normList(h.trending);
  const season = normList(h.currentSeason || h.season);
  const latest = normList(h.latest || h.updated);
  const byScore = [...season, ...trending].filter((a, i, s) => s.findIndex(x => x.id === a.id) === i)
    .sort((x, y) => (scoreOf(y) || 0) - (scoreOf(x) || 0));
  return {
    featured: normList(h.featured).length ? normList(h.featured) : trending,
    trending, latest, currentSeason: season, upcoming: normList(h.upcoming),
    popular: normList(h.popular).length ? normList(h.popular) : [...trending].sort((x, y) => (y.popularity || 0) - (x.popularity || 0)),
    topRated: normList(h.topRated).length ? normList(h.topRated) : byScore.slice(0, 10),
    newest: normList(h.newest).length ? normList(h.newest) : latest,
    manga: normList(h.manga), characters: arr(h.characters),
    genres: arr(h.genres).length ? h.genres : GENRES.map(name => ({ name })),
    updates: normList(h.updates).length ? normList(h.updates) : latest,
    seasonMeta: h.seasonMeta || null
  };
}
function fmtNum(n) {
  if (n === null || n === undefined || n === '') return '';
  const x = Number(n);
  if (!Number.isFinite(x)) return String(n);
  return x.toLocaleString(lang === 'ar' ? 'ar-u-nu-arab' : 'en');
}
function fmtCount(n) {
  const x = Number(n);
  if (lang === 'ar' && Number.isFinite(x) && x === 0) return 'صفر';
  return fmtNum(n);
}
function fmtScore(n) {
  const x = Number(n);
  if (!Number.isFinite(x)) return '';
  return x.toLocaleString(lang === 'ar' ? 'ar-u-nu-arab' : 'en', { minimumFractionDigits: 1, maximumFractionDigits: 1 });
}
function fmtTime(d) {
  const date = d instanceof Date ? d : new Date(d);
  if (isNaN(date)) return '';
  if (lang !== 'ar') return date.toLocaleTimeString('en', { hour: 'numeric', minute: '2-digit' });
  let h = date.getHours();
  const suffix = h < 12 ? 'ص' : 'م';
  h = h % 12 || 12;
  return `${fmtNum(h)}:${fmtPad(date.getMinutes())} ${suffix}`;
}
function uiLocale() { return lang === 'ar' ? 'ar-u-nu-arab' : 'en'; }
function fmtYear(n) {
  const x = Number(n);
  if (!Number.isFinite(x)) return '';
  return x.toLocaleString(uiLocale(), { useGrouping: false });
}
function fmtPad(n) {
  const s = String(Math.max(0, Math.floor(Number(n) || 0))).padStart(2, '0');
  return lang === 'ar' ? s.replace(/\d/g, d => '٠١٢٣٤٥٦٧٨٩'[d]) : s;
}
function founderLabel(name) {
  const n = String(name || '').trim();
  if (!n || /^musashi$/i.test(n)) return lang === 'ar' ? 'موساشي' : 'Musashi';
  return n;
}
function seasonLabel(a) { return a.season ? `${t().seasons[a.season] || a.season} ${a.seasonYear ? fmtYear(a.seasonYear) : ''}`.trim() : (a.seasonYear ? fmtYear(a.seasonYear) : ''); }
function fmtDate(v, withTime) {
  if (!v) return '';
  const d = new Date(typeof v === 'number' && v < 1e12 ? v * 1000 : v);
  if (isNaN(d)) return '';
  return d.toLocaleDateString(uiLocale(), { year: 'numeric', month: 'long', day: 'numeric' }) +
    (withTime ? ' · ' + fmtTime(d) : '');
}
function countdownText(at, full) {
  let s = at - Math.floor(Date.now() / 1000);
  if (s <= 0) return t().now;
  const d = Math.floor(s / 86400), h = Math.floor(s % 86400 / 3600), m = Math.floor(s % 3600 / 60), sec = s % 60;
  if (full) return `${d ? fmtNum(d) + ' ' + t().day + ' ' : ''}${fmtPad(h)}:${fmtPad(m)}:${fmtPad(sec)}`;
  if (d) return `${fmtNum(d)} ${t().day} ${fmtNum(h)} ${t().hour}`;
  if (h) return `${fmtNum(h)} ${t().hour} ${fmtNum(m)} ${t().min}`;
  return `${fmtNum(m)} ${t().min} ${fmtNum(sec)} ${t().sec}`;
}
function startCountdowns() {
  clearInterval(tickTimer);
  const tick = () => document.querySelectorAll('[data-cd]').forEach(el => {
    const at = Number(el.dataset.cd), ep = el.dataset.ep;
    el.textContent = (ep ? `${t().ep} ${fmtNum(ep)} — ` : '') + countdownText(at, el.dataset.full === '1');
  });
  tick(); tickTimer = setInterval(tick, 1000);
}
let toastTimer = null;
function toast(msg) { const el = $('#toast'); el.textContent = msg; el.hidden = false; clearTimeout(toastTimer); toastTimer = setTimeout(() => el.hidden = true, 2800); }
function setMeta(title, desc, image) {
  if (title) document.title = title;
  const set = (sel, attr, val) => { if (!val) return; let m = document.querySelector(sel);
    if (!m) { m = document.createElement('meta'); const [k, v] = sel.match(/\[(\w+)="([^"]+)"/).slice(1); m.setAttribute(k, v); document.head.appendChild(m); }
    m.setAttribute(attr, val); };
  set('meta[name="description"]', 'content', desc);
  set('meta[property="og:title"]', 'content', title);
  set('meta[property="og:description"]', 'content', desc);
  set('meta[property="og:image"]', 'content', image);
  set('meta[name="twitter:title"]', 'content', title);
  set('meta[name="twitter:description"]', 'content', desc);
  set('meta[name="twitter:image"]', 'content', image);
}
const defaultMeta = () => setMeta('موساشي أنمي | ' + t().brand,
  lang === 'ar' ? 'أخبار الأنمي والمقالات والموسم الحالي وجدول البث وأفضل عشرة ومكتبتك الشخصية — موساشي أنمي'
    : 'Anime news, articles, current season, airing schedule, Top 10 and your library — موساشي أنمي', BASE + '/hero-art.webp');

/* ---------- Library / favorites (localStorage, preserved) ---------- */
window.__items = {};
function remember(items) { arr(items).forEach(a => { if (a?.id != null) window.__items[a.id] = a; }); return items || []; }
function saveLibrary() { store.set('library', library); updateBell(); syncLists(); }
function enrichLib(entry, a) {
  if (!entry || !a) return entry;
  entry.title = titleOf(a) || entry.title; entry.cover = a.cover || entry.cover;
  if (a.nextAiring) entry.nextAiring = a.nextAiring;
  if (num(a.episodes) > 0) entry.episodes = Math.floor(num(a.episodes));
  if (num(a.duration) > 0) entry.duration = Math.floor(num(a.duration));
  if (arr(a.genres).length) entry.genres = nameList(a.genres).slice(0, 8);
  entry.progress = Math.max(0, Math.floor(num(entry.progress)));
  return entry;
}
function ensureLib(a) {
  const cur = library[a.id] || (library[a.id] = { status: 'planned', rating: 0, fav: false, title: titleOf(a),
    cover: a.cover, progress: 0, episodes: 0, genres: [], duration: 0,
    nextAiring: a.nextAiring || null, addedAt: Date.now(), updatedAt: Date.now() });
  return enrichLib(cur, a);
}
function toggleFav(a, ev) {
  ev?.stopPropagation(); ev?.preventDefault();
  const cur = ensureLib(a);
  cur.fav = !cur.fav; cur.updatedAt = Date.now();
  saveLibrary();
  document.querySelectorAll(`[data-fav="${CSS.escape(String(a.id))}"]`).forEach(b => {
    b.classList.toggle('on', cur.fav); b.setAttribute('aria-pressed', String(cur.fav));
    if (b.classList.contains('card-fav') || b.classList.contains('nc-fav')) b.innerHTML = cur.fav ? heartFill() : icon('heart');
    if (cur.fav) popEl(b);
  });
  toast(cur.fav ? t().favOn : t().favOff);
}
window.__toggleFav = (id, ev) => { const a = window.__items[id]; if (a) toggleFav(a, ev); };

/* ---------- Liquid glass motion: tabs / stars / save-fav / comment dock ---------- */
const reducedMotion = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
function popEl(el) {
  if (!el || reducedMotion()) return;
  el.classList.remove('glass-pop'); void el.offsetWidth; el.classList.add('glass-pop');
  setTimeout(() => el.classList.remove('glass-pop'), 540);
}
function enhanceLiquidTabs(tabs) {
  if (tabs.dataset.liquid) return; tabs.dataset.liquid = '1';
  const glide = document.createElement('span');
  glide.className = 'tab-glide'; glide.setAttribute('aria-hidden', 'true');
  tabs.prepend(glide);
  const key = 'man-glide:' + (tabs.dataset.glideKey || 'tabs');
  const btns = () => [...tabs.querySelectorAll(':scope > button')];
  const active = () => tabs.querySelector(':scope > button.on') || btns()[0];
  const place = (btn, animate = true) => {
    if (!btn) return;
    btns().forEach(b => b.classList.toggle('glide-hover', b === btn));
    glide.style.transition = (animate && !reducedMotion()) ? '' : 'none';
    glide.style.width = btn.offsetWidth + 'px';
    glide.style.height = btn.offsetHeight + 'px';
    glide.style.transform = `translate(${btn.offsetLeft - tabs.clientLeft}px,${btn.offsetTop - tabs.clientTop}px)`;
    glide.classList.add('ready');
    try { sessionStorage.setItem(key, JSON.stringify({ x: btn.offsetLeft - tabs.clientLeft, y: btn.offsetTop - tabs.clientTop, w: btn.offsetWidth, h: btn.offsetHeight })); } catch {}
  };
  const act = active();
  let prev = null;
  try { prev = JSON.parse(sessionStorage.getItem(key) || 'null'); } catch {}
  if (prev && act && !reducedMotion() && (prev.x !== act.offsetLeft - tabs.clientLeft || prev.y !== act.offsetTop - tabs.clientTop)) {
    glide.style.transition = 'none';
    glide.style.width = prev.w + 'px'; glide.style.height = prev.h + 'px';
    glide.style.transform = `translate(${prev.x}px,${prev.y}px)`;
    glide.classList.add('ready');
    requestAnimationFrame(() => requestAnimationFrame(() => place(act)));
  } else place(act, false);
  btns().forEach(b => {
    b.addEventListener('pointerenter', e => { if (e.pointerType === 'mouse') place(b); });
    b.addEventListener('focus', () => place(b));
    b.addEventListener('click', () => place(b));
  });
  tabs.addEventListener('pointerleave', () => place(active()));
  tabs.addEventListener('focusout', e => { if (!tabs.contains(e.relatedTarget)) place(active()); });
  tabs.addEventListener('keydown', e => {
    const list = btns(), i = list.indexOf(document.activeElement);
    if (i < 0) return;
    const rtl = document.documentElement.dir === 'rtl';
    let n = null;
    if (e.key === 'ArrowRight') n = i + (rtl ? -1 : 1);
    else if (e.key === 'ArrowLeft') n = i + (rtl ? 1 : -1);
    else if (e.key === 'Home') n = 0;
    else if (e.key === 'End') n = list.length - 1;
    else return;
    e.preventDefault();
    list[(n + list.length) % list.length].focus();
  });
  let rt;
  addEventListener('resize', () => { clearTimeout(rt); rt = setTimeout(() => { if (tabs.isConnected) place(active(), false); }, 120); });
}
function enhanceStars(box) {
  if (!box || box.dataset.liquid) return; box.dataset.liquid = '1';
  const set = n => { if (n) box.dataset.preview = n; else delete box.dataset.preview; };
  box.querySelectorAll('[data-star]').forEach(b => {
    b.addEventListener('pointerenter', () => set(b.dataset.star));
    b.addEventListener('pointerdown', () => set(b.dataset.star));
    b.addEventListener('focus', () => set(b.dataset.star));
    b.addEventListener('click', () => popEl(b));
  });
  box.addEventListener('pointerleave', () => set(0));
  box.addEventListener('focusout', e => { if (!box.contains(e.relatedTarget)) set(0); });
}
function enhanceGlass() {
  document.querySelectorAll('.liquid-tabs').forEach(enhanceLiquidTabs);
  document.querySelectorAll('.stars').forEach(enhanceStars);
}
let glassQueued = false;
new MutationObserver(() => {
  if (glassQueued) return; glassQueued = true;
  requestAnimationFrame(() => { glassQueued = false; enhanceGlass(); });
}).observe(document.documentElement, { childList: true, subtree: true });
requestAnimationFrame(enhanceGlass);
/* light magnetic pull for save / favorite buttons (fine pointers only) */
const MAGNET_SEL = '.card-fav,.nc-fav,.hero-fav,#favBtn,#saveBtn';
let magnetEl = null, magnetRaf = 0;
const magnetOff = el => { el.classList.remove('magnet-on'); el.style.removeProperty('--mx'); el.style.removeProperty('--my'); if (magnetEl === el) magnetEl = null; };
document.addEventListener('pointermove', e => {
  if (e.pointerType !== 'mouse' || reducedMotion()) return;
  const el = e.target.closest?.(MAGNET_SEL);
  if (magnetEl && magnetEl !== el) magnetOff(magnetEl);
  if (!el) return;
  magnetEl = el;
  const r = el.getBoundingClientRect();
  const dx = (e.clientX - (r.left + r.width / 2)) / Math.max(r.width, 1);
  const dy = (e.clientY - (r.top + r.height / 2)) / Math.max(r.height, 1);
  cancelAnimationFrame(magnetRaf);
  magnetRaf = requestAnimationFrame(() => {
    el.style.setProperty('--mx', (dx * 6).toFixed(1) + 'px');
    el.style.setProperty('--my', (dy * 5).toFixed(1) + 'px');
    el.classList.add('magnet-on');
  });
}, { passive: true });
document.addEventListener('pointerout', e => {
  const el = e.target.closest?.(MAGNET_SEL);
  if (el && !el.contains(e.relatedTarget)) magnetOff(el);
}, { passive: true });

/* episode progress controls (details / library / profile) */
function progressHtml(id, v, big = false) {
  const total = Math.floor(num(v?.episodes)), prog = Math.max(0, Math.floor(num(v?.progress)));
  const pct = total > 0 ? Math.min(100, Math.round(prog / total * 100)) : 0;
  const ar = lang === 'ar';
  return `<div class="progress-ctl ${big ? 'big' : ''}" data-prog-wrap="${esc(id)}">
    <div class="progress-row">
      <button type="button" class="prog-btn" data-prog="-1" data-id="${esc(id)}" aria-label="${ar ? 'إنقاص حلقة' : 'One episode less'}" ${prog <= 0 ? 'disabled' : ''}>${icon('minus')}</button>
      <span class="prog-label">${ar ? 'تقدّمي' : 'Progress'} <b>${ar ? (total > 0 ? `${fmtNum(prog)} من ${fmtNum(total)} حلقة` : `${fmtNum(prog)} حلقة`) : (total > 0 ? `${prog} of ${total} episodes` : `${prog} episodes`)}</b>${total > 0 ? ` <small>${fmtNum(pct)}${ar ? '٪' : '%'}</small>` : ''}</span>
      <button type="button" class="prog-btn" data-prog="1" data-id="${esc(id)}" aria-label="${ar ? 'حلقة إضافية شاهدتها' : 'One more episode watched'}" ${total > 0 && prog >= total ? 'disabled' : ''}>${icon('plus')}</button>
    </div>
    ${total > 0 ? `<div class="progress-bar" role="progressbar" aria-valuemin="0" aria-valuemax="${total}" aria-valuenow="${prog}" aria-label="${ar ? 'نسبة المشاهدة' : 'Watch progress'}"><span style="width:${pct}%"></span></div>` : ''}
  </div>`;
}
function refreshProgressUi(id) {
  document.querySelectorAll(`[data-prog-wrap="${CSS.escape(String(id))}"]`).forEach(w => {
    const tmp = document.createElement('div');
    tmp.innerHTML = progressHtml(id, library[id], w.classList.contains('big'));
    w.replaceWith(tmp.firstElementChild);
  });
}
function setProgress(id, delta) {
  let entry = library[id];
  if (!entry) {
    const a = window.__items[id];
    entry = a ? ensureLib(a) : (library[id] = { status: 'watching', rating: 0, fav: false, title: String(id),
      cover: '', progress: 0, episodes: 0, genres: [], duration: 0, nextAiring: null, addedAt: Date.now(), updatedAt: Date.now() });
    if (entry.status === 'planned') entry.status = 'watching';
  }
  const total = Math.floor(num(entry.episodes));
  let prog = Math.max(0, Math.floor(num(entry.progress)) + delta);
  if (total > 0) prog = Math.min(prog, total);
  entry.progress = prog; entry.updatedAt = Date.now();
  const ar = lang === 'ar';
  if (total > 0 && prog >= total && entry.status !== 'completed') {
    entry.status = 'completed';
    toast(ar ? 'أكملت العمل — نُقل إلى «أكملته»' : 'Finished — moved to Completed');
    const sel = $('#statusSel'); if (sel) sel.value = 'completed';
  } else if (prog > 0 && entry.status === 'planned') entry.status = 'watching';
  saveLibrary(); refreshProgressUi(id);
}
/* notifications: server (logged-in) + upcoming episodes; guest = library episodes */
function upcomingFavs() {
  const now = Math.floor(Date.now() / 1000);
  return Object.entries(library)
    .filter(([, v]) => (v.fav || v.status === 'watching') && num(v.nextAiring?.airingAt) > now && num(v.nextAiring.airingAt) < now + 7 * 86400)
    .sort((a, b) => a[1].nextAiring.airingAt - b[1].nextAiring.airingAt);
}
const guestReadNotifs = () => store.get('readNotifs', []);
function guestEpisodeNotifs() {
  const read = new Set(guestReadNotifs());
  return upcomingFavs().map(([id, v]) => ({ id: 'ep:' + id + ':' + v.nextAiring.airingAt, type: 'episode',
    title: (lang === 'ar' ? 'حلقة قادمة: ' : 'Upcoming episode: ') + (v.title || id),
    body: `${t().nextEp} ${v.nextAiring.episode != null ? fmtNum(v.nextAiring.episode) : ''} · ${countdownText(v.nextAiring.airingAt)}`,
    href: '#/anime/' + encodeURIComponent(id), cover: v.cover,
    read: read.has('ep:' + id + ':' + v.nextAiring.airingAt), createdAt: v.nextAiring.airingAt * 1000 }));
}
function dedupedServerNotifs() {
  const seen = new Set();
  return serverNotifs.items.filter(n => {
    if (n.type !== 'episode') return true;
    const k = n.type + '|' + n.href;
    if (seen.has(k)) return false;
    seen.add(k); return true;
  });
}
function notifBadgeCount() {
  if (!me) return guestEpisodeNotifs().filter(n => !n.read).length;
  const items = dedupedServerNotifs();
  const serverHrefs = new Set(items.filter(n => !n.read).map(n => n.href));
  const extra = guestEpisodeNotifs().filter(n => !n.read && !serverHrefs.has(n.href)).length;
  return items.filter(n => !n.read).length + extra;
}
function updateBell() {
  const n = notifBadgeCount(), b = $('#bellBadge');
  if (b) { b.textContent = n > 99 ? (lang === 'ar' ? fmtNum(99) + '+' : '99+') : fmtNum(n); b.hidden = !n; }
  const bell = $('#bellBtn');
  if (bell) bell.setAttribute('aria-label', (lang === 'ar' ? 'الإشعارات' : 'Notifications') + (n ? ` (${fmtNum(n)})` : ''));
}
async function refreshNotifications() {
  if (!me) { serverNotifs = { items: [], unread: 0 }; updateBell(); return serverNotifs; }
  try {
    const j = await api('/api/me/notifications');
    serverNotifs = { items: arr(j.items), unread: num(j.unread, arr(j.items).filter(n => !n.read).length) };
  } catch { /* keep last known */ }
  updateBell(); return serverNotifs;
}
async function markNotifRead(n) {
  if (!n || n.read) return;
  n.read = true;
  if (me && !String(n.id).startsWith('ep:')) {
    serverNotifs.unread = Math.max(0, num(serverNotifs.unread) - 1);
    api('/api/me/notifications/read', { method: 'POST', body: JSON.stringify({ id: n.id }) })
      .then(j => { if (j.unread != null) serverNotifs.unread = num(j.unread); updateBell(); }).catch(() => {});
  } else {
    const read = guestReadNotifs(); if (!read.includes(n.id)) { read.push(n.id); store.set('readNotifs', read.slice(-200)); }
  }
  updateBell();
  if (typeof currentRoute === 'string' && currentRoute) markActive(currentRoute.split('/')[0]);
}
async function markAllNotifsRead() {
  guestEpisodeNotifs().forEach(n => { const read = guestReadNotifs();
    if (!read.includes(n.id)) { read.push(n.id); store.set('readNotifs', read.slice(-200)); } });
  if (me) {
    serverNotifs.items.forEach(n => n.read = true); serverNotifs.unread = 0;
    await api('/api/me/notifications/read', { method: 'POST', body: JSON.stringify({ all: true }) }).catch(() => {});
  }
  updateBell();
}
const NOTIF_ICONS = { news: 'news', reply: 'reply', like: 'heart', follow: 'users', episode: 'calendar' };
function notifItemHtml(n) {
  const ar = lang === 'ar';
  const when = n.type === 'episode' ? fmtDate(n.createdAt, true) : fmtDate(n.createdAt, true);
  return `<button type="button" class="notif-item ${n.read ? '' : 'unread'}" data-notif="${esc(n.id)}">
    ${n.cover ? imgTag(n.cover, n.id) : `<span class="notif-ic">${icon(NOTIF_ICONS[n.type] || 'bell')}</span>`}
    <span style="min-width:0"><strong dir="auto">${esc(n.title || (ar ? 'إشعار' : 'Notification'))}</strong>
    ${n.body ? `<small dir="auto">${esc(n.body)}</small>` : ''}
    ${when ? `<small class="notif-when">${icon('clock')} ${when}</small>` : ''}</span>
    ${n.read ? '' : '<span class="notif-dot" aria-hidden="true"></span>'}</button>`;
}
function bindNotifItems(root, items) {
  root.querySelectorAll('[data-notif]').forEach(b => b.onclick = async () => {
    const n = items.find(x => String(x.id) === b.dataset.notif); if (!n) return;
    await markNotifRead(n); closeModal();
    const href = String(n.href || '');
    if (href.startsWith('#/')) { if (location.hash === href) render(); else location.hash = href; }
  });
}
function mergedNotifs() {
  if (!me) return guestEpisodeNotifs();
  const items = dedupedServerNotifs();
  const serverHrefs = new Set(items.map(n => n.href));
  const extra = guestEpisodeNotifs().filter(n => !serverHrefs.has(n.href));
  return [...items, ...extra].sort((a, b) => num(b.createdAt) - num(a.createdAt));
}

/* ---------- Shared components ---------- */
const imgTag = (src, seed, cls = '', alt = '') => `<img class="${cls}" loading="lazy" decoding="async" referrerpolicy="no-referrer" src="${esc(src || fallbackPoster(seed))}" alt="${esc(alt)}" data-fallback="${esc(fallbackPoster(seed))}">`;
function card(a) {
  a = normAnime(a); remember([a]);
  const fav = library[a.id]?.fav, sc = scoreOf(a);
  const kind = [formatLabel(a.format), seasonLabel(a)].filter(Boolean).join(' · ');
  return `<article class="card" role="link" tabindex="0" data-go="#/anime/${encodeURIComponent(a.id)}" aria-label="${esc(titleOf(a))}">
    <div class="card-poster">${imgTag(a.cover, a.id, '', titleOf(a))}
      ${sc ? `<span class="card-score">${starFill()}${fmtScore(sc)}</span>` : ''}
      <button type="button" class="card-fav ${fav ? 'on' : ''}" data-fav="${esc(a.id)}" data-fav-btn="${esc(a.id)}" aria-label="${t().fav}: ${esc(titleOf(a))}" aria-pressed="${!!fav}">${fav ? heartFill() : icon('heart')}</button>
      ${a.nextAiring ? `<span class="card-count" data-cd="${a.nextAiring.airingAt}" data-ep="${a.nextAiring.episode ?? ''}"></span>` : ''}
    </div>
    <h3 dir="auto">${esc(titleOf(a))}</h3>
    <div class="card-sub">${kind ? `<span class="card-kind">${esc(kind)}</span>` : ''}
      ${(a.episodes || a.status) ? `<span class="card-state">${a.episodes ? `<span>${fmtNum(a.episodes)} ${esc(t().ep)}</span>` : ''}${a.status ? `<span class="${a.status === 'RELEASING' ? 'st' : ''}">${esc(statusLabel(a.status))}</span>` : ''}</span>` : ''}</div>
  </article>`;
}
const sectionHead = (title, moreHref, sub = '') => `<div class="section-head"><h2>${esc(title)}</h2>${sub ? `<span class="sub">${esc(sub)}</span>` : ''}
  ${moreHref ? `<a class="more" href="${moreHref}">${t().more} ${icon('arrow', 'ic flip-rtl')}</a>` : ''}</div>`;
function railSection(title, items, moreHref, sub, extraClass = '') {
  if (!items?.length) return '';
  return `<section class="section${extraClass ? ' ' + extraClass : ''}">${sectionHead(title, moreHref, sub)}<div class="rail home-rail">${items.map(card).join('')}</div></section>`;
}
function gridSection(title, items, moreHref, sub) {
  if (!items?.length) return '';
  return `<section class="section">${sectionHead(title, moreHref, sub)}<div class="grid">${items.map(card).join('')}</div></section>`;
}
function rankItem(a, i) {
  a = normAnime(a); remember([a]); const sc = scoreOf(a);
  return `<button class="rank-item" data-go="#/anime/${encodeURIComponent(a.id)}">
    <span class="rank-num">${fmtNum(i + 1)}</span>${imgTag(a.cover, a.id)}
    <span style="min-width:0"><h3 dir="auto">${esc(titleOf(a))}</h3>
    <span class="card-sub">${sc ? `<span>${starFill()} ${fmtScore(sc)}</span>` : ''}${a.popularity ? `<span>${t().popularity} ${fmtNum(a.popularity)}</span>` : ''}<span>${esc(seasonLabel(a))}</span></span></span>
  </button>`;
}
function newsMeta(n) {
  return `<div class="news-meta">${n.breaking ? `<span class="breaking-tag">${t().breaking}</span>` : ''}
    ${n.category ? `<span class="cat-tag">${esc(catLabel(n.category))}</span>` : ''}
    ${n.author ? `<span class="news-author"><span class="avatar sm">${n.authorAvatar ? `<img loading="lazy" decoding="async" referrerpolicy="no-referrer" src="${esc(n.authorAvatar)}" alt="">` : esc(n.author.trim().charAt(0))}</span>${t().by} ${esc(n.author)}${teamBadge(n.authorRole)}</span>` : ''}
    ${n.createdAt ? `<span>${icon('clock')} ${fmtDate(n.createdAt)}</span>` : ''}
    ${n.views != null ? `<span>${icon('eye')} ${fmtNum(n.views)} ${t().views}</span>` : ''}</div>`;
}
function newsRow(n) {
  n = normNews(n);
  return `<article class="news-row" role="link" tabindex="0" data-go="#/news/${encodeURIComponent(n.id)}">
    ${n.image ? imgTag(n.image, n.id) : ''}
    <div style="min-width:0"><h3>${esc(n.title)}</h3>${newsMeta(n)}</div></article>`;
}
function newsCard(n) {
  n = normNews(n);
  const saved = !!savedNews[n.id];
  return `<article class="news-card" role="link" tabindex="0" data-go="#/news/${encodeURIComponent(n.id)}">
    <div class="nc-img">${imgTag(n.image, n.id, '', n.title)}
      <button type="button" class="nc-fav ${saved ? 'on' : ''}" data-save-news="${esc(n.id)}" aria-label="${t().save}: ${esc(n.title)}" aria-pressed="${!!saved}">${icon('bookmark')}</button></div>
    <h3>${esc(n.title)}</h3>${n.excerpt ? `<p>${esc(n.excerpt)}</p>` : ''}${newsMeta(n)}</article>`;
}
function toggleSaveNews(n) {
  if (savedNews[n.id]) { delete savedNews[n.id]; toast(t().removedToast); }
  else { savedNews[n.id] = { title: n.title, image: n.image, category: n.category, type: n.type, savedAt: Date.now() }; toast(t().savedItem); }
  store.set('savedNews', savedNews); syncLists();
  document.querySelectorAll(`[data-save-news="${CSS.escape(String(n.id))}"]`).forEach(b => { b.classList.toggle('on', !!savedNews[n.id]); b.setAttribute('aria-pressed', String(!!savedNews[n.id])); if (savedNews[n.id]) popEl(b); });
}
const musashiLoader = () => `<div class="musashi-loader" role="status" aria-label="${t().loading}"><span class="mon-coin" aria-hidden="true">文</span><span class="katana" aria-hidden="true"></span></div>`;
const skeleton = n => `${musashiLoader()}<div class="skel-grid">${'<div class="skel"></div>'.repeat(n || 12)}</div>`;
const skeletonLines = () => `${musashiLoader()}<div class="skel-lines">${'<div class="skel-line" style="width:' + '70%"></div>'.repeat(1)}<div class="skel-line" style="width:92%"></div><div class="skel-line" style="width:84%"></div><div class="skel-line" style="width:60%"></div></div>`;
const emptyBox = (title, hint, ic = 'moon') => `<div class="empty"><div class="e-ic">${icon(ic)}</div><strong>${esc(title)}</strong>${hint ? `<p>${esc(hint)}</p>` : ''}</div>`;
function publicErrorText(e) {
  const msg = String(e?.message || e || '').trim();
  if (msg && /[\u0600-\u06FF]/.test(msg) && !/[A-Za-z]{3,}/.test(msg) && !/HTTP|ECONN|localhost/i.test(msg)) return msg;
  return 'تعذّر الوصول إلى هذا المحتوى الآن. حاول مجددًا بعد لحظات.';
}
const errorBox = e => `<div class="empty"><div class="e-ic">${icon('alert')}</div><strong>${t().errorTitle}</strong><p>${esc(publicErrorText(e))}</p><br><button class="btn sm" type="button" data-retry>${t().retry}</button></div>`;
function adSlot(position) {
  const ads = arr(siteConfig?.ads).filter(a => a && a.active !== false && (!a.position || a.position === position || position === 'home'));
  const a = ads[0]; if (!a) return '';
  const inner = `${a.image ? `<img loading="lazy" decoding="async" referrerpolicy="no-referrer" src="${esc(a.image)}" alt="${esc(a.title || '')}">` : ''}
    ${(a.title || a.body) ? `<div class="ad-text"><h3>${esc(a.title || '')}</h3>${a.body ? `<p>${esc(a.body)}</p>` : ''}</div>` : ''}`;
  return `<aside class="ad-slot"><span class="ad-label">${t().adLabel}</span>
    ${a.link || a.url ? `<a href="${esc(a.link || a.url)}" target="_blank" rel="sponsored noopener">${inner}</a>` : inner}</aside>`;
}

/* @mention autocomplete for any textarea (publish body, comments, replies) */
function attachMentionAutocomplete(textarea, box) {
  if (!textarea || !box) return;
  let deb;
  textarea.addEventListener('input', () => {
    const upto = textarea.value.slice(0, textarea.selectionStart ?? textarea.value.length);
    const m = /@([A-Za-z0-9_.-]{1,30})$/.exec(upto);
    if (!m) { box.innerHTML = ''; return; }
    clearTimeout(deb);
    deb = setTimeout(async () => {
      try {
        const j = await api('/api/users/search?q=' + encodeURIComponent(m[1]));
        box.innerHTML = arr(j.items).map(u =>
          `<button type="button" class="pick-row" data-mention="${esc(u.username)}">${avatarHtml(u)}
            <span>${esc(u.name)}${teamBadge(u.role)} <small dir="ltr">@${esc(u.username)}</small></span></button>`).join('');
        box.querySelectorAll('[data-mention]').forEach(b => b.onclick = () => {
          const pos = textarea.selectionStart ?? textarea.value.length;
          const before = textarea.value.slice(0, pos).replace(/@([A-Za-z0-9_.-]{1,30})$/, '@' + b.dataset.mention + ' ');
          textarea.value = before + textarea.value.slice(pos);
          box.innerHTML = ''; textarea.focus();
          textarea.selectionStart = textarea.selectionEnd = before.length;
        });
      } catch { box.innerHTML = ''; }
    }, 250);
  });
}
/* Comments — like / nested reply (one visual level) / report; admin sees hidden+reports */
function commentsHtml(targetType, targetId) {
  return `<section class="comments" id="commentsBox"><h2>${t().comments}</h2><div id="commentsList">${skeletonLines()}</div>
    <form class="comment-form" id="commentForm"><h3>${t().postComment}</h3><div class="form">
      ${me ? `<div class="comment-as">${avatarHtml(me)}<span>${lang === 'ar' ? 'تعلّق باسم' : 'Commenting as'} <b>${esc(me.name)}${teamBadge(me.role)}</b></span></div>`
        : `<label>${t().yourName}<input name="name" maxlength="60" required value="${esc(profile?.name || '')}"></label>`}
      <label>${t().yourComment}<textarea name="body" rows="3" maxlength="1000" required placeholder="${lang === 'ar' ? 'اكتب تعليقك… وتقدر تذكر أي مستخدم بـ @' : 'Write… mention anyone with @'}"></textarea></label>
      <div class="mention-box"></div>
      <div><button class="btn sm" type="submit">${icon('send')} ${t().postComment}</button></div>
    </div></form></section>`;
}
async function mountComments(targetType, targetId) {
  const list = $('#commentsList'); if (!list) return;
  const ar = lang === 'ar';
  let items = [];
  const commentHtml = c => {
    const name = c.name || c.author || t().guest;
    return `<div class="comment ${c.hidden ? 'is-hidden' : ''}" data-comment="${esc(c.id)}">
      ${c.avatar ? `<span class="avatar"><img loading="lazy" decoding="async" referrerpolicy="no-referrer" src="${esc(c.avatar)}" alt=""></span>`
        : `<span class="avatar">${esc(String(name).trim().charAt(0) || 'م')}</span>`}
      <div style="min-width:0;flex:1">
        <b>${c.username ? `<a href="#/user/${encodeURIComponent(c.username)}">${esc(name)}</a>` : esc(name)}${teamBadge(c.authorRole)}</b>
        ${c.createdAt ? `<time>${fmtDate(c.createdAt, true)}</time>` : ''}
        ${c.hidden ? `<span class="breaking-tag">${ar ? 'مخفي' : 'Hidden'}</span>` : ''}
        ${num(c.reportCount) ? `<span class="report-tag">${icon('flag')} ${num(c.reportCount)} ${ar ? 'بلاغ' : 'reports'}</span>` : ''}
        <div class="comment-body">${renderBody(c.body || c.text || '')}</div>
        <div class="comment-acts">
          <button type="button" class="c-act ${c.likedByMe ? 'on' : ''}" data-like="${esc(c.id)}" aria-pressed="${!!c.likedByMe}"
            aria-label="${ar ? 'إعجاب' : 'Like'}">${c.likedByMe ? heartFill() : icon('heart')}<span>${fmtNum(c.likeCount)}</span></button>
          <button type="button" class="c-act" data-reply="${esc(c.id)}" aria-expanded="false">${icon('reply')}<span>${ar ? 'رد' : 'Reply'}</span></button>
          <button type="button" class="c-act" data-report="${esc(c.id)}">${icon('flag')}<span>${ar ? 'إبلاغ' : 'Report'}</span></button>
        </div>
        <div class="reply-slot" data-reply-slot="${esc(c.id)}"></div>
        <div class="comment-replies" data-replies="${esc(c.id)}"></div>
      </div></div>`;
  };
  const draw = () => {
    if (!items.length) { list.innerHTML = `<p style="color:var(--muted);padding:14px 0">${t().noComments}</p>`; return; }
    const byId = new Map(items.map(c => [String(c.id), c]));
    const rootOf = c => { let cur = c, guard = 0;
      while (cur.parentId && byId.has(String(cur.parentId)) && guard++ < 20) cur = byId.get(String(cur.parentId));
      return cur; };
    const roots = items.filter(c => !c.parentId || !byId.has(String(c.parentId)));
    list.innerHTML = roots.map(commentHtml).join('');
    items.filter(c => c.parentId && byId.has(String(c.parentId)))
      .sort((a, b) => num(a.createdAt) - num(b.createdAt))
      .forEach(c => { const slot = list.querySelector(`[data-replies="${CSS.escape(String(rootOf(c).id))}"]`);
        if (slot) slot.insertAdjacentHTML('beforeend', commentHtml(c)); });
    bind();
  };
  const needLogin = msg => { toast(msg || (ar ? 'سجّل الدخول أولًا' : 'Log in first')); location.hash = '#/login'; };
  const bind = () => {
    list.querySelectorAll('[data-like]').forEach(b => b.onclick = async () => {
      if (!me) return needLogin(ar ? 'سجّل الدخول للإعجاب بالتعليقات' : 'Log in to like comments');
      b.disabled = true;
      try {
        const j = await api(`/api/comments/${encodeURIComponent(b.dataset.like)}/like`, { method: 'POST', body: '{}' });
        const c = items.find(x => String(x.id) === b.dataset.like);
        if (c) { c.likedByMe = !!j.liked; c.likeCount = num(j.likeCount); }
        draw();
        if (c?.likedByMe) popEl(list.querySelector(`[data-like="${CSS.escape(b.dataset.like)}"]`));
      } catch (e) { toast(e.message); b.disabled = false; }
    });
    list.querySelectorAll('[data-reply]').forEach(b => b.onclick = () => {
      if (!me) return needLogin(ar ? 'سجّل الدخول للرد على التعليقات' : 'Log in to reply');
      const slot = list.querySelector(`[data-reply-slot="${CSS.escape(b.dataset.reply)}"]`);
      if (!slot || slot.innerHTML) { if (slot) slot.innerHTML = ''; b.setAttribute('aria-expanded', 'false'); return; }
      b.setAttribute('aria-expanded', 'true');
      slot.innerHTML = `<form class="reply-form form">
        <label>${ar ? 'ردّك' : 'Your reply'}<textarea name="body" rows="2" maxlength="1000" required placeholder="${ar ? 'اكتب ردّك… وتقدر تذكر أي مستخدم بـ @' : 'Reply… mention with @'}"></textarea></label>
        <div class="mention-box"></div>
        <div style="display:flex;gap:8px"><button class="btn sm" type="submit">${icon('send')} ${ar ? 'نشر الرد' : 'Post reply'}</button>
        <button class="btn plain sm" type="button" data-cancel-reply>${t().cancel}</button></div></form>`;
      attachMentionAutocomplete(slot.querySelector('textarea'), slot.querySelector('.mention-box'));
      slot.querySelector('textarea').focus();
      slot.querySelector('[data-cancel-reply]').onclick = () => { slot.innerHTML = ''; b.setAttribute('aria-expanded', 'false'); b.focus(); };
      slot.querySelector('form').onsubmit = async e => {
        e.preventDefault();
        const text = new FormData(e.currentTarget).get('body');
        try {
          const j = await api('/api/comments', { method: 'POST',
            body: JSON.stringify({ targetType, targetId, parentId: b.dataset.reply, text }) });
          if (j.item) items.push(j.item); toast(ar ? 'تم نشر ردّك' : 'Reply posted'); draw();
        } catch (err) { toast(err.message); }
      };
    });
    list.querySelectorAll('[data-report]').forEach(b => b.onclick = () => {
      if (!me) return needLogin(ar ? 'سجّل الدخول للإبلاغ' : 'Log in to report');
      openModal(`<h3>${icon('flag')} ${ar ? 'إبلاغ عن تعليق' : 'Report comment'}</h3>
        <p class="hint">${ar ? 'سيصل بلاغك إلى إدارة موساشي لمراجعته.' : 'Your report goes to the Musashi admins.'}</p>
        <form class="form" id="reportForm">
          <label>${ar ? 'سبب الإبلاغ' : 'Reason'}<textarea name="reason" rows="3" maxlength="300" required
            placeholder="${ar ? 'مثال: إساءة أو سبام…' : 'e.g. abuse or spam…'}"></textarea></label>
          <div style="display:flex;gap:8px"><button class="btn sm" type="submit">${icon('flag')} ${ar ? 'إرسال البلاغ' : 'Send report'}</button>
          <button class="btn plain sm" type="button" id="reportCancel">${t().cancel}</button></div></form>`);
      $('#reportCancel').onclick = closeModal;
      $('#reportForm').onsubmit = async e => {
        e.preventDefault();
        try {
          await api(`/api/comments/${encodeURIComponent(b.dataset.report)}/report`,
            { method: 'POST', body: JSON.stringify({ reason: new FormData(e.currentTarget).get('reason') }) });
          closeModal(); toast(ar ? 'وصل بلاغك، شكرًا' : 'Report sent, thanks');
        } catch (err) { toast(err.message); }
      };
    });
  };
  try {
    const headers = adminToken() ? { 'x-admin-token': adminToken() } : {};
    const j = await api(`/api/comments?targetType=${encodeURIComponent(targetType)}&targetId=${encodeURIComponent(targetId)}`, { headers });
    items = arr(j.items || j.comments || j);
  } catch { items = []; }
  draw();
  const form = $('#commentForm');
  if (form) attachMentionAutocomplete(form.querySelector('textarea[name="body"]'), form.querySelector('.mention-box'));
  if (form) form.onsubmit = async e => {
    e.preventDefault();
    const fd = new FormData(form);
    const btn = form.querySelector('[type=submit]'); btn.disabled = true;
    try {
      const j = await api('/api/comments', { method: 'POST',
        body: JSON.stringify({ targetType, targetId, name: fd.get('name') || me?.name || '', text: fd.get('body') }) });
      toast(t().commentPosted); form.reset();
      if (j.item) { items.unshift(j.item); draw(); } else mountComments(targetType, targetId);
    } catch (err) { toast(err.message); }
    btn.disabled = false;
  };
}

/* ---------- Ticker (announcements + breaking) ---------- */
async function renderTicker() {
  const [cfg, breaking] = await Promise.all([
    loadSiteConfig(),
    apiSafe('/api/news?breaking=1', { items: [] })
  ]);
  const anns = arr(cfg?.announcements).filter(a => a && a.active !== false && (a.title || a.body || a.text));
  const brk = normNewsList(breaking.items || breaking).filter(n => n.breaking);
  const items = [
    ...anns.map(a => ({ text: a.title || a.body || a.text, href: a.link || a.url || '#/news' })),
    ...brk.map(n => ({ text: n.title, href: '#/news/' + encodeURIComponent(n.id) }))
  ];
  const el = $('#ticker');
  if (!items.length) { el.hidden = true; el.innerHTML = ''; return; }
  el.hidden = false;
  el.innerHTML = `<div class="ticker-in"><span class="ticker-tag"><span class="dot"></span>${t().breaking}</span>
    <div class="ticker-items">${items.map(i => `<a href="${esc(i.href)}" ${/^https?:/.test(i.href) ? 'target="_blank" rel="noopener"' : ''}>${esc(i.text)}</a>`).join('')}</div></div>`;
}

/* ---------- Home ---------- */
async function viewHome(app) {
  app.innerHTML = skeleton(6);
  try {
    const [homeRaw, newsRaw, articlesRaw, schedRaw, teamRaw] = await Promise.all([
      api('/api/home'),
      apiSafe('/api/news?type=news', { items: [] }),
      apiSafe('/api/news?type=article', { items: [] }),
      apiSafe('/api/schedule', { items: [] }),
      apiSafe('/api/team', { members: [] })
    ]);
    await loadSiteConfig();
    const home = normHome(homeRaw);
    let news = normNewsList(newsRaw.items || newsRaw).filter(n => n.type === 'news');
    let articles = normNewsList(articlesRaw.items || articlesRaw).filter(n => n.type === 'article');
    if (!articles.length && newsRaw.items) { /* legacy: single list may mix types */
      const all = normNewsList(newsRaw.items); articles = all.filter(n => n.type === 'article'); news = all.filter(n => n.type === 'news');
    }
    remember([...home.featured, ...home.trending, ...home.currentSeason, ...home.upcoming, ...home.popular, ...home.topRated, ...home.newest, ...home.latest]);
    const heroes = home.featured.filter(a => a.banner).slice(0, 5).length
      ? home.featured.filter(a => a.banner).slice(0, 5) : home.featured.slice(0, 5);
    const schedItems = normList(schedRaw.items || schedRaw).filter(a => a.nextAiring)
      .sort((x, y) => x.nextAiring.airingAt - y.nextAiring.airingAt).slice(0, 5);
    const seasonSub = home.seasonMeta ? `${t().seasons[home.seasonMeta.season] || ''} ${home.seasonMeta.year ? fmtYear(home.seasonMeta.year) : ''}` : '';

    const newsBlock = news.length ? `<section class="section spotlight">${sectionHead(t().latestNews, '#/news')}
      <div class="news-lead">
        <article class="lead-story" role="link" tabindex="0" data-go="#/news/${encodeURIComponent(news[0].id)}">
          <div class="lead-img">${imgTag(news[0].image, news[0].id)}</div>
          <h3>${esc(news[0].title)}</h3>${news[0].excerpt ? `<p>${esc(news[0].excerpt)}</p>` : ''}${newsMeta(news[0])}
        </article>
        <div class="news-list">${news.slice(1, 6).map(newsRow).join('') || newsRow(news[0])}</div>
      </div></section>` : '';

    const bandBlock = (schedItems.length || home.topRated.length) ? `<section class="section"><div class="band">
      ${schedItems.length ? `<div>${sectionHead(t().miniSchedule, '#/schedule')}
        ${schedItems.map(a => { remember([a]); const d = new Date(a.nextAiring.airingAt * 1000);
          return `<button class="mini-row" data-go="#/anime/${encodeURIComponent(a.id)}">${imgTag(a.cover, a.id)}
            <span style="min-width:0"><h3 dir="auto">${esc(titleOf(a))}</h3><span class="card-sub"><span>${t().ep} ${a.nextAiring.episode != null ? fmtNum(a.nextAiring.episode) : ''}</span></span></span>
            <span class="when"><b data-cd="${a.nextAiring.airingAt}"></b><span>${t().days[d.getDay()]} · ${fmtTime(d)}</span></span></button>`; }).join('')}
      </div>` : '<div></div>'}
      ${home.topRated.length ? `<div>${sectionHead(t().topRated, '#/top')}
        ${home.topRated.slice(0, 5).map(a => { remember([a]);
          return `<button class="mini-row" data-go="#/anime/${encodeURIComponent(a.id)}">${imgTag(a.cover, a.id)}
            <span style="min-width:0"><h3 dir="auto">${esc(titleOf(a))}</h3><span class="card-sub"><span>${esc(seasonLabel(a))}</span><span>${esc(formatLabel(a.format))}</span></span></span>
            <span class="score-big">${starFill()}${scoreOf(a) ? fmtScore(scoreOf(a)) : '—'}</span></button>`; }).join('')}
      </div>` : ''}
    </div></section>` : '';

    const genreBlock = home.genres.length ? `<section class="section">${sectionHead(t().categories, '#/browse')}
      <div class="genre-cloud">${home.genres.slice(0, 18).map(g => {
        const name = typeof g === 'string' ? g : (g.name || g.title || ''); if (!name) return '';
        const count = typeof g === 'object' ? (g.count ?? g.total) : null;
        return `<a class="chip" href="#/browse?genre=${encodeURIComponent(name)}">${esc(genreLabel(name))}${count != null ? ` <small>${fmtNum(count)}</small>` : ''}</a>`;
      }).join('')}</div></section>` : '';

    const charsBlock = home.characters.length ? `<section class="section spotlight">${sectionHead(t().characters, '#/characters')}
      <div class="people-rail">${home.characters.slice(0, 16).map(c => charCircle(c)).join('')}</div></section>` : '';
    const teamMembers = arr(teamRaw?.members).slice(0, 6);
    const teamBlock = `<section class="section spotlight">${sectionHead('فريق موساشي', '#/team')}
      <div class="team-home">
        <a class="team-home-card" href="#/team"><img src="${BASE}/logo.webp?v=3.15.1" alt=""><strong>${esc(founderLabel(teamRaw?.founder?.name))}${teamBadge('founder')}</strong><small>مؤسس موساشي أنمي</small></a>
        ${teamMembers.map(u => `<a class="team-home-card" href="${u.username ? '#/user/' + encodeURIComponent(u.username) : '#/team'}">${u.avatar ? `<img src="${esc(u.avatar)}" alt="">` : `<span class="ph">${esc((u.name || 'م').trim().charAt(0))}</span>`}<strong dir="auto">${esc(u.name)}${teamBadge(u.role)}</strong><small>${esc(u.teamRole || '')}</small></a>`).join('')}
      </div>
      ${teamMembers.length ? '' : `<p class="hint team-empty">المشرفون والمحرّرون يظهرون هنا بأسمائهم فور تعيينهم.</p>`}
    </section>`;
    const myEntries = Object.entries(library).sort((a, b) => (b[1].updatedAt || b[1].addedAt || 0) - (a[1].updatedAt || a[1].addedAt || 0));
    const myBlock = myEntries.length ? `<section class="section">${sectionHead(lang === 'ar' ? 'أعمالي وأتابعها' : 'My anime', '#/library')}
      <div class="rail home-rail">${myEntries.slice(0, 14).map(([id, v]) => libCard(id, v)).join('')}</div></section>`
      : `<section class="section"><div class="invite-card"><div><h2>${lang === 'ar' ? 'أعمالك تبدأ من هنا' : 'Your anime starts here'}</h2>
        <p>${me ? (lang === 'ar' ? 'اضغط قلب أي عمل أو أضفه لمكتبتك، وستجده هنا وفي ملفك على كل أجهزتك.' : 'Heart any title or add it to your library and find it here on every device.')
                : (lang === 'ar' ? 'سجّل الدخول لتحفظ أعمالك وقوائمك وتتابع حلقاتك على كل أجهزتك.' : 'Log in to save your titles and follow episodes on every device.')}</p></div>
        <span class="invite-acts">${me ? `<a class="btn" href="#/library">${icon('heart')} ${lang === 'ar' ? 'مكتبتي' : 'My library'}</a>`
          : `<a class="btn" href="#/login">${icon('user')} ${lang === 'ar' ? 'تسجيل الدخول' : 'Log in'}</a><a class="btn ghost" href="#/register">${lang === 'ar' ? 'إنشاء حساب' : 'Create account'}</a>`}</span></div></section>`;
    const newsEmptyBlock = !news.length ? `<section class="section spotlight news-home"><div class="invite-card"><div>
      <h2>${t().noNews}</h2>
      <p>${t().noNewsHint}</p></div>
      <span class="invite-acts"><a class="btn" href="#/news">${icon('news')} صفحة الأخبار</a>
      <a class="btn ghost" href="#/season">${icon('calendar')} الموسم الحالي</a>
      <a class="btn ghost" href="#/characters">${icon('spark')} أفضل الشخصيات</a></span></div></section>` : '';

    app.innerHTML = `
      <section class="hero" id="hero"></section>
      ${newsBlock}${newsEmptyBlock}
      ${railSection(t().seasonNow, home.currentSeason.slice(0, 14), '#/season', seasonSub, 'spotlight')}
      ${charsBlock}
      ${teamBlock}
      ${myBlock}
      <div id="discoverBox"></div>
      ${railSection(t().airingNow, home.trending.slice(0, 14), '#/browse?sort=trending')}
      ${adSlot('home')}
      ${home.popular.length ? `<section class="section">${sectionHead(t().mostPopular, '#/browse?sort=popular')}
        <div class="ranked">${home.popular.slice(0, 10).map(rankItem).join('')}</div></section>` : ''}
      ${bandBlock}
      ${railSection(t().comingSoon, home.upcoming.slice(0, 14), '#/season?which=upcoming')}
      ${articles.length ? `<section class="section">${sectionHead(t().latestArticles, '#/articles')}
        <div class="news-grid">${articles.slice(0, 3).map(newsCard).join('')}</div></section>` : ''}
      ${genreBlock}
      ${railSection(t().newest, home.newest.slice(0, 14), '#/browse?sort=newest')}
      ${home.manga.length ? `<section class="section">${sectionHead(t().manga)}
        <div class="rail home-rail">${home.manga.slice(0, 14).map(m => { m = normAnime(m);
          return `<article class="card" role="link" tabindex="0" data-go="#/browse?q=${encodeURIComponent(titleOf(m))}">
            <div class="card-poster">${imgTag(m.cover, m.id)}${scoreOf(m) ? `<span class="card-score">${starFill()}${fmtScore(scoreOf(m))}</span>` : ''}</div>
            <h3 dir="auto">${esc(titleOf(m))}</h3><div class="card-sub"><span>${t().manga}</span>${m.chapters ? `<span>${fmtNum(m.chapters)} ${lang === 'ar' ? 'فصل' : 'ch'}</span>` : ''}</div></article>`; }).join('')}
        </div></section>` : ''}
      ${home.updates.length && home.updates.some(a => !home.latest.find(b => b.id === a.id)) ? railSection(t().updates, home.updates.slice(0, 14), '#/browse?sort=updated') : ''}`;
    startHero(heroes);
    startCountdowns();
    fillDiscover();
    track('home', '');
  } catch (e) { app.innerHTML = errorBox(e); }
}
function startHero(list) {
  const hero = $('#hero'); if (!hero || !list.length) { if (hero) hero.remove(); return; }
  let i = 0, firstDraw = true;
  const draw = () => {
    const a = list[i], sc = scoreOf(a), fav = library[a.id]?.fav;
    // First hero image is the LCP candidate: fetch it first; later slides are auto.
    hero.innerHTML = `<img class="hero-bg" fetchpriority="${firstDraw ? 'high' : 'auto'}" decoding="async" referrerpolicy="no-referrer" src="${esc(a.banner || a.cover || BASE + '/hero-art.webp')}" alt="" data-fallback="${BASE}/hero-art.webp">
      <div class="hero-shade"></div>
      <div class="hero-body">
        <span class="hero-kicker">${icon('flame')} ${t().featured}</span>
        <h1 class="hero-title" dir="auto">${esc(titleOf(a))}</h1>
        <div class="hero-meta">
          ${sc ? `<span class="gold">${starFill()} ${fmtScore(sc)}</span>` : ''}
          ${a.format ? `<span>${esc(formatLabel(a.format))}</span>` : ''}
          ${seasonLabel(a) ? `<span>${esc(seasonLabel(a))}</span>` : ''}
          ${a.episodes ? `<span>${fmtNum(a.episodes)} ${t().ep}</span>` : ''}
          ${a.genres.slice(0, 3).map(g => `<span>${esc(genreLabel(g))}</span>`).join('')}
          ${a.nextAiring ? `<span>${icon('clock')} ${t().nextEp} ${a.nextAiring.episode != null ? fmtNum(a.nextAiring.episode) : ''} · <b data-cd="${a.nextAiring.airingAt}"></b></span>` : ''}
        </div>
        ${descOf(a) ? `<p class="hero-desc" dir="auto">${esc(descOf(a))}</p>`
          : (lang === 'ar' && a.description ? `<p class="hero-desc">افتح صفحة العمل لقراءة القصة.</p>` : '')}
        <div class="hero-actions">
          <a class="btn" href="#/anime/${encodeURIComponent(a.id)}">${icon('play')} ${t().viewAnime}</a>
          <button type="button" class="btn ghost hero-fav ${fav ? 'on' : ''}" data-fav="${esc(a.id)}" data-fav-btn="${esc(a.id)}" aria-pressed="${!!fav}">${icon('heart')} ${t().fav}</button>
          <a class="btn ghost" href="#/season">${t().seasonNow}</a>
        </div>
      </div>
      ${list.length > 1 ? `<div class="hero-nav">
        <button type="button" class="hero-arrow" data-step="1" aria-label="${lang === 'ar' ? 'السابق' : 'Previous'}">${icon('chev', 'ic chev-prev')}</button>
        <button type="button" class="hero-arrow" data-step="-1" aria-label="${lang === 'ar' ? 'التالي' : 'Next'}">${icon('chev','ic chev-next')}</button></div>
      <div class="hero-thumbs">${list.map((s, j) => `<button type="button" class="${j === i ? 'on' : ''}" data-slide="${j}" aria-label="${esc(titleOf(s))}"${j === i ? ' aria-current="true"' : ''}><img loading="lazy" decoding="async" src="${esc(s.cover || fallbackPoster(s.id))}" alt=""></button>`).join('')}</div>
      <div class="hero-dots">${list.map((_, j) => `<button type="button" class="${j === i ? 'on' : ''}" data-slide="${j}" aria-label="${lang === 'ar' ? 'شريحة' : 'Slide'} ${fmtNum(j + 1)}"${j === i ? ' aria-current="true"' : ''}></button>`).join('')}</div>` : ''}`;
    firstDraw = false;
    hero.querySelectorAll('[data-slide]').forEach(b => b.onclick = () => { i = Number(b.dataset.slide); draw(); restart(); });
    hero.querySelectorAll('[data-step]').forEach(b => b.onclick = () => { i = (i + Number(b.dataset.step) + list.length) % list.length; draw(); restart(); });
    startCountdowns();
  };
  const reduceMotion = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
  const restart = () => { clearInterval(heroTimer); if (list.length > 1 && !reduceMotion) heroTimer = setInterval(() => { if ($('#hero')) { i = (i + 1) % list.length; draw(); } }, 6500); };
  hero.onmouseenter = () => clearInterval(heroTimer);
  hero.onmouseleave = restart;
  hero.onfocusin = () => clearInterval(heroTimer);
  hero.onfocusout = restart;
  draw(); restart();
}

/* ---------- Discover: because-you-followed / mood / random (real search) ---------- */
const MOODS = [
  ['حماس', 'Hype', 'Action'], ['ضحك', 'Laugh', 'Comedy'], ['بكاء', 'Cry', 'Drama'],
  ['رعب', 'Scared', 'Horror'], ['رومانسية', 'Romance', 'Romance'], ['تفكير', 'Mind-bending', 'Psychological'],
  ['هدوء', 'Chill', 'Slice of Life'], ['خيال', 'Fantasy', 'Fantasy'], ['غموض', 'Mystery', 'Mystery'],
  ['رياضة', 'Sports', 'Sports']
];
async function searchGenre(genre, sort = 'score', page = 1) {
  const j = await api(`/api/search?genre=${encodeURIComponent(genre)}&sort=${sort}&page=${page}`);
  return normList(j.items || j);
}
async function fillDiscover() {
  const box = $('#discoverBox'); if (!box) return;
  const ar = lang === 'ar';
  box.innerHTML = `<section class="section discover">
    ${sectionHead(ar ? 'اكتشف على مزاجك' : 'Discover by mood', '#/browse',
      ar ? 'اختر مزاجك أو جرّب عملًا عشوائيًا حقيقيًا' : 'Pick a mood or try a real random pick')}
    <div class="mood-row">
      ${MOODS.map(([a2, e2, g]) => `<button type="button" class="chip mood-chip" data-mood="${esc(g)}">${icon('spark')} ${ar ? a2 : e2}</button>`).join('')}
      <button type="button" class="chip mood-chip random" id="randomBtn">${icon('shuffle')} ${ar ? 'أنمي عشوائي' : 'Random anime'}</button>
    </div>
    <div id="moodResults"></div>
    <div id="becauseBox"></div>
  </section>`;
  box.querySelectorAll('[data-mood]').forEach(b => b.onclick = async () => {
    box.querySelectorAll('[data-mood]').forEach(x => x.classList.toggle('on', x === b));
    const out = $('#moodResults'); out.innerHTML = skeleton(6);
    try {
      const items = (await searchGenre(b.dataset.mood)).slice(0, 12); remember(items);
      out.innerHTML = items.length
        ? `<div class="rail home-rail home-rail-all" style="margin-top:18px">${items.map(card).join('')}</div>
           <p style="margin-top:6px"><a class="more" href="#/browse?genre=${encodeURIComponent(b.dataset.mood)}">${t().more} ${icon('arrow', 'ic flip-rtl')}</a></p>`
        : emptyBox(t().empty, t().emptyHint, 'spark');
      startCountdowns();
    } catch (e) { out.innerHTML = errorBox(e); }
  });
  $('#randomBtn').onclick = async e => {
    const btn = e.currentTarget; btn.disabled = true;
    try {
      const page = 1 + Math.floor(Math.random() * 5);
      let items = normList((await api(`/api/search?sort=popular&page=${page}`)).items);
      items = items.filter(a => !library[a.id]);
      if (!items.length) items = normList((await api('/api/search?sort=trending&page=1')).items);
      if (!items.length) throw new Error(t().empty);
      const pick = items[Math.floor(Math.random() * items.length)];
      remember([pick]); location.hash = '#/anime/' + encodeURIComponent(pick.id);
    } catch (err) { toast(err.message); btn.disabled = false; }
  };
  const weights = {};
  Object.values(library).forEach(v => {
    const w = 1 + (v.fav ? 1 : 0) + (num(v.rating) >= 4 ? 2 : num(v.rating) === 3 ? 1 : 0)
      + (v.status === 'completed' || v.status === 'watching' ? 1 : 0);
    arr(v.genres).forEach(g => { if (GENRES.includes(g)) weights[g] = (weights[g] || 0) + w; });
  });
  const topGenres = Object.entries(weights).sort((a, b) => b[1] - a[1]).slice(0, 2).map(([g]) => g);
  if (!topGenres.length) return;
  try {
    const lists = await Promise.all(topGenres.map(g => searchGenre(g).catch(() => [])));
    const seen = new Set(Object.keys(library).map(String));
    const items = [];
    lists.flat().forEach(a => { if (!seen.has(String(a.id))) { seen.add(String(a.id)); items.push(a); } });
    items.sort((x, y) => (scoreOf(y) || 0) - (scoreOf(x) || 0));
    const pick = items.slice(0, 12); remember(pick);
    const bb = $('#becauseBox');
    if (bb && pick.length) {
      bb.innerHTML = `<div style="margin-top:34px">${sectionHead(ar ? 'لأنك تابعت' : 'Because you followed',
        '#/browse?genre=' + encodeURIComponent(topGenres[0]),
        (ar ? 'من تصنيفات مكتبتك: ' : 'From your library genres: ') + topGenres.map(genreLabel).join(' · '))}
        <div class="rail home-rail home-rail-all">${pick.map(card).join('')}</div></div>`;
      startCountdowns();
    }
  } catch { /* section simply stays hidden */ }
}

/* ---------- News / Articles list ---------- */
async function viewNewsList(app, p, type) {
  const isArticle = type === 'article';
  const cat = p.get('category') || '', q = p.get('q') || '', breaking = p.get('breaking') === '1';
  app.innerHTML = `<div class="page-head spotlight"><h1>${isArticle ? t().articlesTitle : t().newsTitle}</h1>
    <p>${isArticle ? 'مقالات وتحليلات يكتبها فريق موساشي لعشّاق الأنمي.' : 'آخر أخبار الأنمي والمواسم والأفلام كما ينشرها فريق موساشي.'}</p></div>
    <div id="newsCats" class="chip-row" style="margin-top:22px"></div>
    <div class="filters news-filters">
      <label style="flex:1;min-width:220px">${t().searchTitle}<input type="search" id="newsQ" value="${esc(q)}" placeholder="${isArticle ? t().searchArticles : t().searchNews}"></label>
      ${!isArticle ? `<button class="chip ${breaking ? 'on' : ''}" id="breakingChip">${icon('flame')} ${t().breakingOnly}</button>` : ''}
    </div>
    <div id="newsResults">${skeleton(6)}</div>`;
  const go = (patch) => {
    const np = new URLSearchParams(p);
    Object.entries(patch).forEach(([k, v]) => v ? np.set(k, v) : np.delete(k));
    location.hash = `#/${isArticle ? 'articles' : 'news'}${np.toString() ? '?' + np : ''}`;
  };
  $('#newsQ').addEventListener('keydown', e => { if (e.key === 'Enter') go({ q: e.target.value.trim() }); });
  const bc = $('#breakingChip'); if (bc) bc.onclick = () => go({ breaking: breaking ? '' : '1' });
  try {
    const params = new URLSearchParams({ type });
    if (cat) params.set('category', cat);
    if (q) params.set('q', q);
    if (breaking) params.set('breaking', '1');
    const [j, cfg] = await Promise.all([api('/api/news?' + params), loadSiteConfig()]);
    let items = normNewsList(j.items || j).filter(n => n.type === type);
    if (cat) items = items.filter(n => n.category === cat);
    if (breaking) items = items.filter(n => n.breaking);
    if (q) items = items.filter(n => (n.title + ' ' + n.excerpt + ' ' + n.body + ' ' + n.tags.join(' ')).toLowerCase().includes(q.replace(/^#/, '').toLowerCase()));
    const cats = [...new Set([...arr(cfg?.categories).map(c => typeof c === 'string' ? c : c.name).filter(Boolean),
      ...items.map(n => n.category).filter(Boolean)])];
    const catBox = $('#newsCats');
    if (catBox) catBox.innerHTML = [`<button class="chip ${!cat ? 'on' : ''}" data-cat="">${t().all}</button>`,
      ...cats.map(c => `<button class="chip ${cat === c ? 'on' : ''}" data-cat="${esc(c)}">${esc(catLabel(c) || c)}</button>`)].join('');
    catBox?.querySelectorAll('[data-cat]').forEach(b => b.onclick = () => go({ category: b.dataset.cat }));
    const box = $('#newsResults'); if (!box) return;
    box.innerHTML = items.length
      ? (items.length > 1
        ? `<div class="news-lead">
            <article class="lead-story" role="link" tabindex="0" data-go="#/${isArticle ? 'articles' : 'news'}/${encodeURIComponent(items[0].id)}">
              <div class="lead-img">${imgTag(items[0].image, items[0].id)}</div>
              <h3>${esc(items[0].title)}</h3>${items[0].excerpt ? `<p>${esc(items[0].excerpt)}</p>` : ''}${newsMeta(items[0])}
            </article>
            <div class="news-list">${items.slice(1, 6).map(newsRow).join('')}</div>
          </div>${items.length > 6 ? `<div class="news-grid" style="margin-top:22px">${items.slice(6).map(newsCard).join('')}</div>` : ''}`
        : `<div class="news-grid">${items.map(newsCard).join('')}</div>`)
      : emptyBox(isArticle ? t().noArticles : t().noNews, (cat || q || breaking) ? t().emptyHint : (isArticle ? t().noArticlesHint : t().noNewsHint), 'news')
        + ((cat || q || breaking) ? '' : `<p class="empty-acts"><a class="btn sm" href="#/season">الموسم الحالي</a>
           <a class="btn ghost sm" href="#/characters">أفضل الشخصيات</a>
           <a class="btn ghost sm" href="#/team">فريق موساشي</a></p>`);
    box.querySelectorAll('[data-save-news]').forEach(b => b.onclick = e => {
      e.stopPropagation(); const n = items.find(x => String(x.id) === b.dataset.saveNews); if (n) toggleSaveNews(n);
    });
  } catch (e) { const box = $('#newsResults'); if (box) box.innerHTML = errorBox(e); }
}

/* ---------- Article reading ---------- */
/* Safe mini-markup for news bodies: [text](https://…), ![alt](image),
   @username mentions, #hashtags. Everything is escaped first; only https
   links and same-origin/https images survive. */
function renderBody(text) {
  const paras = String(text || '').split(/\n{2,}/).map(x => x.trim()).filter(Boolean);
  const inline = raw => esc(raw)
    .replace(/!\[([^\]]*)\]\((https:\/\/[^\s)]+|\/(?:anime\/)?media\/[^\s)]+)\)/g,
      (m, alt, url) => `<img class="article-img" src="${url}" alt="${alt}" loading="lazy" decoding="async" referrerpolicy="no-referrer">`)
    .replace(/\[([^\]]+)\]\((https:\/\/[^\s)]+)\)/g,
      (m, label, url) => `<a href="${url}" target="_blank" rel="noopener noreferrer">${label}</a>`)
    .replace(/(^|\s)@([A-Za-z0-9_.-]{3,30})/g,
      (m, pre, name) => `${pre}<a class="mention" href="#/user/${encodeURIComponent(name)}">@${name}</a>`)
    .replace(/(^|\s)#([\p{L}\p{N}_]{2,40})/gu,
      (m, pre, tag) => `${pre}<a class="hashtag" href="#/news?q=${encodeURIComponent(tag)}">#${tag}</a>`)
    .replace(/\n/g, '<br>');
  return paras.map(x => `<p>${inline(x)}</p>`).join('');
}
async function viewNewsDetail(app, id) {
  app.innerHTML = skeletonLines();
  try {
    let item, related = [];
    try {
      const j = await api('/api/news/' + encodeURIComponent(id));
      item = normNews(j.item || j); related = normNewsList(j.related);
    } catch {
      const j = await api('/api/news'); /* legacy: find in list */
      const all = normNewsList(j.items || j);
      item = all.find(n => String(n.id) === String(id));
      related = all.filter(n => String(n.id) !== String(id) && (!item?.category || n.category === item.category)).slice(0, 3);
      if (!item) throw new Error(t().empty);
    }
    const saved = !!savedNews[item.id];
    const paras = item.body.split(/\n{2,}/).map(s => s.trim()).filter(Boolean);
    app.innerHTML = `<article class="article">
      ${item.breaking ? `<span class="breaking-tag">${t().breaking}</span> ` : ''}
      ${item.category ? `<span class="cat-tag">${esc(catLabel(item.category))}</span>` : ''}
      <h1>${esc(item.title)}</h1>
      ${item.excerpt && item.excerpt !== item.body.slice(0, 220) ? `<p class="standfirst">${esc(item.excerpt)}</p>` : ''}
      <div class="byline">
        <span class="avatar">${item.authorAvatar ? `<img src="${esc(item.authorAvatar)}" alt="">` : esc((item.author || 'M').trim().charAt(0))}</span>
        <span><b>${esc(item.author || 'موساشي أنمي')}${teamBadge(item.authorRole || 'admin')}</b><span>${fmtDate(item.createdAt, true)}${item.views != null ? ` · ${fmtNum(item.views)} ${t().views}` : ''}</span></span>
        <span class="acts">
          <button class="act-btn" id="shareBtn">${icon('share')} ${t().share}</button>
          <button class="act-btn" id="copyBtn">${icon('copy')} ${t().copyLink}</button>
          <button class="act-btn ${saved ? 'on' : ''}" id="saveBtn" data-save-news="${esc(item.id)}">${icon('bookmark')} ${saved ? t().savedItem : t().save}</button>
        </span>
      </div>
      ${item.image ? `<figure>${imgTag(item.image, item.id)}<figcaption>${esc(item.title)}</figcaption></figure>` : ''}
      <div class="article-body">${item.body ? renderBody(item.body) : `<p>${esc(item.excerpt)}</p>`}</div>
      ${item.animeId ? `<a class="linked-anime" href="#/anime/${encodeURIComponent(item.animeId)}">
        ${item.animeCover ? imgTag(item.animeCover, item.animeId) : ''}
        <span><small>${lang === 'ar' ? 'الأنمي المرتبط بالخبر' : 'Linked anime'}</small>
        <strong dir="auto">${esc(item.animeTitle || item.animeId)}</strong></span>${icon('chev')}</a>` : ''}
      ${item.sourceUrl ? `<p class="article-source">${icon('link')} ${lang === 'ar' ? 'المصدر:' : 'Source:'}
        <a href="${esc(item.sourceUrl)}" target="_blank" rel="noopener noreferrer" dir="ltr">${esc(item.sourceUrl)}</a></p>` : ''}
      ${item.tags.length ? `<div class="article-tags">${item.tags.map(tag => `<a class="chip" href="#/news?q=${encodeURIComponent(tag)}">${icon('tag')} #${esc(tag)}</a>`).join('')}</div>` : ''}
    </article>
    ${commentsHtml(item.type, item.id)}
    ${related.length ? `<section class="section" style="max-width:820px;margin-inline:auto">${sectionHead(t().related, item.type === 'article' ? '#/articles' : '#/news')}
      <div class="news-list">${related.slice(0, 4).map(newsRow).join('')}</div></section>` : ''}`;
    window.scrollTo({ top: 0 });
    setMeta(item.title + ' | موساشي أنمي', item.excerpt || item.title, item.image || BASE + '/hero-art.webp');
    track(item.type, item.id);
    const url = location.href;
    $('#shareBtn').onclick = async () => {
      if (navigator.share) { try { await navigator.share({ title: item.title, text: item.excerpt, url }); } catch {} }
      else { await navigator.clipboard?.writeText(url).catch(() => {}); toast(t().copied); }
    };
    $('#copyBtn').onclick = async () => { await navigator.clipboard?.writeText(url).catch(() => {}); toast(t().copied); };
    $('#saveBtn').onclick = e => { toggleSaveNews(item); e.currentTarget.innerHTML = `${icon('bookmark')} ${savedNews[item.id] ? t().savedItem : t().save}`; };
    mountComments(item.type, item.id);
  } catch (e) { app.innerHTML = errorBox(e); }
}

/* ---------- Browse / advanced filters ---------- */
function filtersHtml(p) {
  const years = []; for (let y = new Date().getFullYear() + 1; y >= 1990; y--) years.push(y);
  const opt = (v, label, cur) => `<option value="${esc(v)}" ${String(cur || '') === String(v) ? 'selected' : ''}>${esc(label)}</option>`;
  return `<form class="filters" id="filterForm">
    <label>${t().fGenre}<select name="genre">${opt('', t().all, p.get('genre'))}${GENRES.map(g => opt(g, genreLabel(g), p.get('genre'))).join('')}</select></label>
    <label>${t().fYear}<select name="year">${opt('', t().all, p.get('year'))}${years.map(y => opt(y, fmtYear(y), p.get('year'))).join('')}</select></label>
    <label>${t().fSeason}<select name="season">${opt('', t().all, p.get('season'))}${Object.keys(t().seasons).map(s => opt(s, t().seasons[s], p.get('season'))).join('')}</select></label>
    <label>${t().fStatus}<select name="status">${opt('', t().all, p.get('status'))}${Object.entries(t().statuses).map(([k, v]) => opt(k, v, p.get('status'))).join('')}</select></label>
    <label>${t().fFormat}<select name="format">${opt('', t().all, p.get('format'))}${['TV','MOVIE','OVA','ONA','SPECIAL','TV_SHORT'].map(f => opt(f, formatLabel(f), p.get('format'))).join('')}</select></label>
    <label>${t().fSort}<select name="sort">${opt('popular', t().sortPop, p.get('sort') || 'popular')}${opt('trending', t().sortTrend, p.get('sort'))}${opt('score', t().sortScore, p.get('sort'))}${opt('newest', t().sortNew, p.get('sort'))}${opt('updated', t().sortUpd, p.get('sort'))}</select></label>
  </form>`;
}
async function viewBrowse(app, p) {
  if (p.get('q')) addSearchHistory(p.get('q'));
  const ar = lang === 'ar';
  const savedF = store.get('savedFilters', null);
  app.innerHTML = `<div class="page-head"><h1>${p.get('q') ? `${ar ? 'نتائج البحث' : 'Search results'}: ${esc(p.get('q'))}` : t().searchTitle}</h1>
    ${p.get('genre') ? `<p>${t().fGenre}: ${esc(p.get('genre'))}</p>` : ''}</div>
    ${filtersHtml(p)}
    <div class="filter-tools">
      <button type="button" class="chip" id="saveFilters">${icon('bookmark')} ${ar ? 'حفظ هذه الفلاتر' : 'Save these filters'}</button>
      ${savedF ? `<button type="button" class="chip" id="applyFilters">${icon('filter')} ${ar ? 'تطبيق المحفوظة' : 'Apply saved'} <small>${esc(Object.values(savedF).join(' · '))}</small></button>
      <button type="button" class="chip" id="clearSavedFilters">${icon('trash')} ${ar ? 'مسح المحفوظة' : 'Clear saved'}</button>` : ''}
      <button type="button" class="chip" id="clearFilters">${icon('x')} ${ar ? 'تصفير الفلاتر' : 'Reset filters'}</button>
    </div>
    <div id="browseResults">${skeleton()}</div>`;
  $('#saveFilters').onclick = () => {
    const fd = new FormData($('#filterForm')); const out = {};
    for (const [k, v] of fd.entries()) if (v) out[k] = v;
    store.set('savedFilters', out); toast(ar ? 'حُفظت فلاترك' : 'Filters saved'); render();
  };
  const af = $('#applyFilters'); if (af) af.onclick = () => {
    const q = new URLSearchParams(savedF); if (p.get('q')) q.set('q', p.get('q'));
    location.hash = '#/browse?' + q;
  };
  const csf = $('#clearSavedFilters'); if (csf) csf.onclick = () => { store.set('savedFilters', null); toast(ar ? 'مُسحت الفلاتر المحفوظة' : 'Saved filters cleared'); render(); };
  $('#clearFilters').onclick = () => { location.hash = '#/browse' + (p.get('q') ? '?q=' + encodeURIComponent(p.get('q')) : ''); };
  $('#filterForm').addEventListener('change', e => {
    const fd = new FormData(e.currentTarget); const q = new URLSearchParams();
    if (p.get('q')) q.set('q', p.get('q'));
    for (const [k, v] of fd.entries()) if (v) q.set(k, v);
    location.hash = '#/browse?' + q;
  });
  let page = 1;
  const load = async append => {
    try {
      const q = new URLSearchParams(p); q.set('page', page);
      const j = await api('/api/search?' + q);
      const items = normList(j.items || j); remember(items);
      const box = $('#browseResults'); if (!box) return;
      if (append) box.querySelector('.grid')?.insertAdjacentHTML('beforeend', items.map(card).join(''));
      else box.innerHTML = items.length ? `<div class="grid">${items.map(card).join('')}</div>` : emptyBox(t().empty, t().emptyHint, 'search');
      box.querySelector('.load-more')?.remove();
      if (j.pageInfo?.hasNextPage && items.length) {
        box.insertAdjacentHTML('beforeend', `<div class="load-more"><button class="btn plain" id="moreBtn">${t().loadMore}</button></div>`);
        $('#moreBtn').onclick = () => { page++; load(true); };
      }
      startCountdowns();
    } catch (e) { const box = $('#browseResults'); if (box) box.innerHTML = errorBox(e); }
  };
  load(false);
}

/* ---------- Season / Top ---------- */
async function viewSeason(app, p) {
  const which = p.get('which') === 'upcoming' ? 'upcoming' : 'current';
  app.innerHTML = `<div class="page-head spotlight"><h1>${which === 'upcoming' ? t().seasonUpcoming : t().seasonCurrent}</h1>
    <p>أعمال الموسم مرتبة حسب الشعبية، مع موعد الحلقة القادمة.</p></div>
    <div class="tabs" style="margin-top:20px">
      <button class="${which === 'current' ? 'on' : ''}" data-go-hash="#/season">${t().seasonCurrent}</button>
      <button class="${which === 'upcoming' ? 'on' : ''}" data-go-hash="#/season?which=upcoming">${t().seasonUpcoming}</button>
    </div><div id="seasonResults" style="margin-top:26px">${skeleton()}</div>`;
  try {
    let items, meta = null;
    try { const j = await api('/api/season?which=' + which); items = normList(j.items || j); meta = j.seasonMeta; }
    catch { const home = normHome(await api('/api/home')); items = which === 'upcoming' ? home.upcoming : home.currentSeason; meta = home.seasonMeta; }
    remember(items);
    const box = $('#seasonResults'); if (!box) return;
    const seasonName = meta ? `${t().seasons[meta.season] || ''} ${meta.year ? fmtYear(meta.year) : ''}`.trim() : '';
    box.innerHTML = `${seasonName ? `<p class="season-kicker">${esc(seasonName)} · ${fmtNum(items.length)} عمل</p>` : ''}
      ${items.length > 6 ? `<div class="rail season-lead">${items.slice(0, 6).map(card).join('')}</div>` : ''}
      ${items.length ? `<div class="grid">${(items.length > 6 ? items.slice(6) : items).map(card).join('')}</div>` : emptyBox(t().empty, t().emptyHint, 'calendar')}`;
    startCountdowns();
  } catch (e) { const box = $('#seasonResults'); if (box) box.innerHTML = errorBox(e); }
}
async function viewTop(app, p) {
  const genre = p.get('genre') || '', season = p.get('season') || '';
  app.innerHTML = `<div class="page-head"><h1>${t().topTitle}</h1></div>
    <form class="filters" id="topForm">
      <label>${t().fGenre}<select name="genre"><option value="">${t().all}</option>${GENRES.map(g => `<option value="${esc(g)}" ${g === genre ? 'selected' : ''}>${esc(genreLabel(g))}</option>`).join('')}</select></label>
      <label>${t().fSeason}<select name="season"><option value="">${t().all}</option>${Object.entries(t().seasons).map(([k, v]) => `<option value="${k}" ${k === season ? 'selected' : ''}>${v}</option>`).join('')}</select></label>
    </form><div id="topResults">${skeleton(5)}</div>`;
  $('#topForm').addEventListener('change', e => {
    const fd = new FormData(e.currentTarget); const q = new URLSearchParams();
    for (const [k, v] of fd.entries()) if (v) q.set(k, v);
    location.hash = '#/top?' + q;
  });
  try {
    let items;
    try { const j = await api('/api/top?' + p); items = normList(j.items || j); }
    catch { const j = await api('/api/search?sort=score' + (genre ? '&genre=' + encodeURIComponent(genre) : '') + (season ? '&season=' + season : '')); items = normList(j.items || j).slice(0, 10); }
    remember(items);
    const box = $('#topResults'); if (!box) return;
    box.innerHTML = items.length ? `<div class="top-list">${items.slice(0, 10).map((a, i) => {
      const sc = scoreOf(a);
      return `<button class="top-item" data-go="#/anime/${encodeURIComponent(a.id)}">
        <span class="rank-num">${fmtNum(i + 1)}</span>${imgTag(a.cover, a.id)}
        <span style="flex:1;min-width:0"><h3 dir="auto">${esc(titleOf(a))}</h3>
        <span class="card-sub"><span>${esc(formatLabel(a.format))}</span><span>${esc(seasonLabel(a))}</span>${a.popularity ? `<span>${t().popularity} ${fmtNum(a.popularity)}</span>` : ''}</span>
        ${descOf(a) ? `<p dir="auto">${esc(descOf(a))}</p>` : ''}
        <span class="genre-row" style="margin-top:8px">${a.genres.slice(0, 3).map(g => `<span class="genre">${esc(genreLabel(g))}</span>`).join('')}</span></span>
        ${sc ? `<span class="top-score"><b>${fmtScore(sc)}</b><span>${t().score}</span></span>` : ''}</button>`;
    }).join('')}</div>` : emptyBox(t().empty, t().emptyHint, 'trophy');
  } catch (e) { const box = $('#topResults'); if (box) box.innerHTML = errorBox(e); }
}

/* ---------- Schedule (day filter + search + live countdown) ---------- */
async function viewSchedule(app, p) {
  app.innerHTML = `<div class="page-head"><h1>${t().scheduleTitle}</h1><p>${t().scheduleSub}</p></div>
    <div class="day-chips" id="dayChips"></div>
    <div class="filters"><label style="flex:1;min-width:220px">${t().searchTitle}
      <input type="search" id="schedQ" placeholder="${t().searchAnime}"></label></div>
    <div id="sched">${skeleton(6)}</div>`;
  try {
    const [j, cfg] = await Promise.all([api('/api/schedule'), loadSiteConfig()]);
    let items = normList(j.items || j.schedule || j);
    /* manual episodes from site-config */
    const manual = arr(cfg?.manualEpisodes).map(m => normAnime({
      id: m.animeId || m.id, title: m.title || m.animeTitle, cover: m.cover || m.image,
      nextAiring: { episode: m.episode, airingAt: m.airingAt || m.at || m.date }, manual: true
    })).filter(x => x && x.nextAiring);
    items = [...items, ...manual].filter(a => a.nextAiring)
      .sort((x, y) => x.nextAiring.airingAt - y.nextAiring.airingAt);
    remember(items);
    const days = [];
    for (let i = 0; i < 7; i++) { const d = new Date(); d.setHours(0, 0, 0, 0); d.setDate(d.getDate() + i); days.push(d); }
    let selDay = Math.min(Math.max(Number(p.get('day') || 0), 0), 6), query = '';
    const chips = $('#dayChips');
    const drawChips = () => {
      chips.innerHTML = days.map((d, i) => `<button class="day-chip ${i === selDay ? 'on' : ''}" data-day="${i}">
        <b>${i === 0 ? t().today : i === 1 ? t().tomorrow : t().days[d.getDay()]}</b>
        <span>${d.toLocaleDateString(uiLocale(), { day: 'numeric', month: 'short' })}</span></button>`).join('');
      chips.querySelectorAll('[data-day]').forEach(b => b.onclick = () => { selDay = Number(b.dataset.day); drawChips(); draw(); });
    };
    const draw = () => {
      const box = $('#sched'); if (!box) return;
      const start = days[selDay].getTime() / 1000, end = start + 86400;
      let list = items.filter(a => a.nextAiring.airingAt >= start && a.nextAiring.airingAt < end);
      if (query) list = list.filter(a => titleOf(a).toLowerCase().includes(query));
      box.innerHTML = list.length ? `<div class="sched-list">${list.map(a => {
        const d = new Date(a.nextAiring.airingAt * 1000);
        return `<button class="sched-row" data-go="#/anime/${encodeURIComponent(a.id)}">
          <span class="sched-time"><b>${fmtTime(d)}</b>
          <span>${t().ep} ${a.nextAiring.episode != null ? fmtNum(a.nextAiring.episode) : '—'}${a.manual ? ' · ' + t().manual : ''}</span></span>
          ${imgTag(a.cover, a.id)}
          <span style="min-width:0"><h3 dir="auto">${esc(titleOf(a))}</h3>
          <span class="card-sub"><span>${esc(formatLabel(a.format))}</span>${a.genres.slice(0, 2).map(g => `<span>${esc(genreLabel(g))}</span>`).join('')}</span></span>
          <span class="countdown"><b data-cd="${a.nextAiring.airingAt}" data-full="1"></b><span>${t().nextEp}</span></span>
        </button>`;
      }).join('')}</div>` : emptyBox(t().noSchedule, t().emptyHint, 'calendar');
      startCountdowns();
    };
    drawChips(); draw();
    $('#schedQ').addEventListener('input', e => { query = e.target.value.trim().toLowerCase(); draw(); });
  } catch (e) { const box = $('#sched'); if (box) box.innerHTML = errorBox(e); }
}

/* ---------- Anime details ---------- */
function personHtml(c, sub, extra = '') {
  const name = c.name?.full || c.name || ''; const img = c.image?.large || c.image || '';
  const inner = `${img ? `<img class="char-img" loading="lazy" decoding="async" referrerpolicy="no-referrer" data-initial="${esc((name||'M').trim().charAt(0).toUpperCase())}" src="${esc(img)}" alt="">` : `<span class="ph">${esc((name||'M').trim().charAt(0).toUpperCase())}</span>`}
    <strong dir="auto">${esc(name)}</strong><small>${esc(sub || '')}</small>`;
  const isStaff = /^(?:kt-)?staff-/.test(String(c.id || ''));
  const href = c.id ? `#/${isStaff ? 'staff' : 'character'}/${encodeURIComponent(c.id)}`
                    : `#/characters?q=${encodeURIComponent(name)}`;
  return `<div class="person-card"><a class="person person-link" href="${href}" aria-label="${esc(name)}">${inner}<span class="person-open">${lang === 'ar' ? 'افتح الصفحة' : 'Open page'}</span></a>${extra ? `<div class="person-extra">${extra}</div>` : ''}</div>`;
}
function charCircle(c) {
  const name = c.name?.full || c.name || ''; const img = c.image?.large || c.image || '';
  const from = c.animeTitle || c.mediaTitle || c.from || '';
  const inner = `${img ? `<img class="char-img" loading="lazy" decoding="async" referrerpolicy="no-referrer" data-initial="${esc((name||'M').trim().charAt(0).toUpperCase())}" src="${esc(img)}" alt="">` : `<span class="ph">${esc((name||'M').trim().charAt(0).toUpperCase())}</span>`}
    <h3 dir="auto">${esc(name)}</h3>${from ? `<p dir="auto">${esc(from)}</p>` : ''}
    ${c.favourites ? `<p class="fav-count">${icon('heart')} ${fmtNum(c.favourites)}</p>` : ''}`;
  const href = c.id ? `#/character/${encodeURIComponent(c.id)}` : `#/characters?q=${encodeURIComponent(name)}`;
  return `<a class="person-circle person-link" href="${href}">${inner}</a>`;
}
const cleanDescText = s => String(s || '')
  .replace(/\[([^\]]+)\]\((?:https?:\/\/|www\.)[^)\s]+\)/gi, '$1')
  .replace(/~!|!~/g, ' ').replace(/https?:\/\/\S+/gi, ' ')
  .replace(/([^\s])\1{5,}/g, '$1$1').replace(/\/{4,}/g, ' ')
  .replace(/\(\s*\)/g, ' ').replace(/[ \t]+/g, ' ').trim();
function pollPersonArabic(path, sel) {
  const hashAtLoad = location.hash;
  (async () => {
    for (let i = 0; i < 20 && location.hash === hashAtLoad; i++) {
      await new Promise(r => setTimeout(r, 4000));
      if (location.hash !== hashAtLoad) return;
      try {
        const r = await api(path);
        const item = r.item || r;
        const storyEl = document.querySelector(sel);
        if (storyEl && item.descriptionAr) {
          storyEl.textContent = cleanDescText(item.descriptionAr);
          storyEl.classList.remove('story-missing');
          document.querySelector('.story-wait')?.remove();
          return;
        }
      } catch {}
    }
    const wait = document.querySelector('.story-wait');
    if (wait && location.hash === hashAtLoad) wait.textContent = lang === 'ar'
      ? 'تعذّر تجهيز العربية الآن، والنص الأصلي ظاهر أعلاه.'
      : 'Arabic is not ready yet. The original text is shown above.';
  })();
}
function storyHtml(a, chars = []) {
  const original = a.descriptionOriginal || a.description || '';
  if (!original && !a.descriptionAr) return '';
  if (lang !== 'ar') return `<h2>${t().story}</h2><p class="story" dir="auto">${esc(original)}</p>`;
  return `<h2>${t().story}</h2>${a.descriptionAr
    ? `<p class="story" id="storyText" dir="auto">${esc(cleanDescText(a.descriptionAr))}</p>`
    : `<p class="story story-missing" dir="auto">${esc(cleanDescText(original))}</p><p class="hint story-wait">جارٍ تجهيز القصة بالعربية تلقائيًا…</p>`}`;
}
function voicesHtml(c) {
  const vs = arr(c.voices).length ? arr(c.voices) : (c.voice ? [c.voice] : []);
  if (!vs.length) return '';
  return `<span class="voice-links"><small>${t().voice}:</small> ${vs.map(v => v.id
    ? `<a href="#/staff/${encodeURIComponent(v.id)}" dir="auto">${esc(v.name)}</a>`
    : `<a href="#/characters?q=${encodeURIComponent(v.name || '')}" dir="auto">${esc(v.name)}</a>`).join(' · ')}</span>`;
}
function charDescHtml(c) {
  if (lang !== 'ar') return c.description ? `<p class="person-desc" dir="auto">${esc(c.description)}</p>` : '';
  if (c.descriptionAr) return `<p class="person-desc" dir="auto">${esc(cleanDescText(c.descriptionAr))}</p>`;
  if (c.description) return `<p class="person-desc person-desc-missing" dir="auto">${esc(cleanDescText(c.description))}</p><p class="hint desc-wait">جارٍ تجهيز وصف الشخصية بالعربية تلقائيًا…</p>`;
  return '';
}
async function viewDetails(app, id) {
  app.innerHTML = skeleton(4);
  try {
    const j = await api('/api/anime/' + encodeURIComponent(id));
    const a = normAnime(j.item || j);
    remember([a]);
    if (library[a.id]) { enrichLib(library[a.id], a); store.set('library', library); syncLists(); }
    const lib = library[a.id] || {};
    const sc = scoreOf(a);
    const titles = a.titles;
    const altTitles = [...new Set([titles.english, titles.romaji, titles.native].filter(x => x && x !== titleOf(a)))];
    const trailer = a.trailer?.site === 'youtube' && a.trailer.id
      ? `<h2>${t().trailer}</h2><div class="trailer"><iframe src="https://www.youtube-nocookie.com/embed/${esc(a.trailer.id)}" allowfullscreen loading="lazy" title="trailer"></iframe></div>` : '';
    const chars = arr(a.characters);
    const staff = arr(a.staff);
    const relations = arr(a.relations).map(r => normAnime({ id: r.id, title: r.title, cover: r.cover, format: r.format, relation: r.relation || r.relationType })).filter(Boolean);
    const recs = normList(a.recommendations);
    const relNews = normNewsList(a.relatedNews);
    remember([...relations, ...recs]);
    const facts = [
      [t().status, statusLabel(a.status)], [t().format, formatLabel(a.format)], [t().season, seasonLabel(a)],
      [t().episodes, a.episodes ? fmtNum(a.episodes) : a.episodes], [t().duration, a.duration ? fmtNum(a.duration) + ' ' + t().minute : null],
      [t().studio, a.studios.join(lang === 'ar' ? '، ' : ', ')],
      [t().popularity, a.popularity ? fmtNum(a.popularity) : null],
      [t().favourites, a.favourites ? fmtNum(a.favourites) : null],
      [t().fGenre, a.genres.map(genreLabel).join(lang === 'ar' ? '، ' : ', ')]
    ].filter(([, v]) => v !== null && v !== undefined && v !== '');
    app.innerHTML = `
    <section class="detail-banner">
      <img class="hero-bg" src="${esc(a.banner || a.cover || BASE + '/hero-art.webp')}" alt="" decoding="async" referrerpolicy="no-referrer" data-fallback="${BASE}/hero-art.webp">
      <div class="hero-shade"></div>
      <div class="detail-head">
        ${imgTag(a.cover, a.id, 'detail-cover')}
        <div style="min-width:0">
          <h1 dir="auto">${esc(titleOf(a))}</h1>
          ${altTitles.length ? `<div class="detail-titles">${altTitles.map(x => `<span dir="auto">${esc(x)}</span>`).join('')}</div>` : ''}
          <div class="hero-meta">
            ${sc ? `<span class="gold">${starFill()} ${fmtScore(sc)} / ${fmtNum(10)}</span>` : ''}
            ${a.format ? `<span>${esc(formatLabel(a.format))}</span>` : ''}${seasonLabel(a) ? `<span>${esc(seasonLabel(a))}</span>` : ''}
            ${a.status ? `<span>${esc(statusLabel(a.status))}</span>` : ''}
            ${a.genres.slice(0, 4).map(g => `<span>${esc(genreLabel(g))}</span>`).join('')}
          </div>
          <div class="detail-actions">
            <button type="button" class="btn" id="favBtn" aria-pressed="${!!lib.fav}">${icon('heart')} ${lib.fav ? t().following : t().follow}</button>
            <select id="statusSel" aria-label="${t().status}">
              <option value="">${t().addLib}</option>
              ${[['watching', t().stWatching], ['planned', t().stPlanned], ['completed', t().stCompleted], ['dropped', t().stDropped]]
                .map(([k, v]) => `<option value="${k}" ${lib.status === k && library[a.id] ? 'selected' : ''}>${v}</option>`).join('')}
            </select>
            <span class="stars" id="stars" role="group" aria-label="${t().myRating}">${[1,2,3,4,5].map(n =>
              `<button type="button" data-star="${n}" class="${(lib.rating || 0) >= n ? 'on' : ''}" aria-label="${t().myRating} ${fmtNum(n)}/${fmtNum(5)}" aria-pressed="${(lib.rating || 0) === n}">${starFill()}</button>`).join('')}</span>
            <button type="button" class="btn ghost" id="listBtn">${icon('list')} ${lang === 'ar' ? 'أضف لقائمة' : 'Add to list'}</button>
            <button type="button" class="btn ghost" id="shareAnimeBtn">${icon('share')} ${t().share}</button>
            ${library[a.id] ? `<button type="button" class="btn ghost" id="removeBtn">${icon('trash')} ${t().remove}</button>` : ''}
          </div>
          <div class="detail-progress">${progressHtml(a.id, library[a.id] || { progress: 0, episodes: a.episodes || 0 }, true)}</div>
        </div>
      </div>
    </section>
    <div class="detail-grid">
      <div class="detail-main">
        ${storyHtml(a, chars)}
        ${trailer}
        ${chars.length ? `<h2>${t().chars}</h2><div class="people-grid">${chars.slice(0, 18).map(c =>
          personHtml(c, roleLabel(c.role), charDescHtml(c) + voicesHtml(c))).join('')}</div>` : ''}
        ${staff.length ? `<h2>${t().staff}</h2><div class="people-grid">${staff.slice(0, 12).map(s => personHtml(s, roleLabel(s.role))).join('')}</div>` : ''}
        ${relations.length ? `<h2>${t().relations}</h2><div class="rel-rail">${relations.slice(0, 14).map(r =>
          `<div class="rel-item">${r.relation ? `<span class="genre rel-tag">${esc(relationLabel(r.relation))}</span>` : ''}${card(r)}</div>`).join('')}</div>` : ''}
        ${recs.length ? `<h2>${t().recommendations}</h2><div class="rel-rail">${recs.slice(0, 14).map(card).join('')}</div>` : ''}
        ${relNews.length ? `<h2>${t().relatedNews}</h2><div class="news-list">${relNews.slice(0, 5).map(newsRow).join('')}</div>` : ''}
        ${commentsHtml('anime', a.id)}
      </div>
      <aside class="detail-side">
        ${sc ? `<div class="score-panel"><div class="big">${fmtScore(sc)}</div><div class="of">${t().score} / ${fmtNum(10)}</div>
          ${a.scoreVotes || a.votes ? `<div class="votes">${fmtNum(a.scoreVotes || a.votes)} ${t().votes}</div>` : ''}</div>` : ''}
        ${a.nextAiring ? `<div class="next-ep"><h3>${icon('clock')} ${t().nextEp} ${a.nextAiring.episode != null ? fmtNum(a.nextAiring.episode) : ''}</h3>
          <div class="cd" data-cd="${a.nextAiring.airingAt}" data-full="1"></div>
          <p>${new Date(a.nextAiring.airingAt * 1000).toLocaleDateString(uiLocale(), { weekday: 'long', day: 'numeric', month: 'long' })} · ${fmtTime(new Date(a.nextAiring.airingAt * 1000))}</p></div>` : ''}
        ${facts.length ? `<div class="facts">${facts.map(([k, v]) => `<div class="fact"><small>${esc(k)}</small><strong>${esc(v)}</strong></div>`).join('')}</div>` : ''}
      </aside>
    </div>`;
    window.scrollTo({ top: 0 });
    if (lang === 'ar' && ((!a.descriptionAr && (a.descriptionOriginal || a.description)) || chars.some(c => c.description && !c.descriptionAr))) {
      const hashAtLoad = location.hash;
      (async () => {
        try {
          const src = await api('/api/sources');
          if (Number(src?.translation?.quotaRetryAt) > Date.now()) {
            document.querySelectorAll('.story-wait, .desc-wait').forEach(el => {
              el.textContent = 'تعذّر تجهيز العربية الآن، والنص الأصلي ظاهر أعلاه.';
            });
          }
        } catch {}
        try { await api('/api/anime/' + encodeURIComponent(a.id) + '/translate', { method: 'POST', body: '{}' }); } catch {}
        for (let i = 0; i < 20 && location.hash === hashAtLoad; i++) {
          await new Promise(r => setTimeout(r, 4000));
          if (location.hash !== hashAtLoad) return;
          try { const r = await api('/api/anime/' + encodeURIComponent(a.id));
            const item = r.item || r;
            /* Fill Arabic in place — never re-render (scroll jump). */
            const storyEl = document.querySelector('.story-missing');
            if (storyEl && item.descriptionAr) { storyEl.textContent = cleanDescText(item.descriptionAr); storyEl.classList.remove('story-missing'); storyEl.id = 'storyText'; document.querySelector('.story-wait')?.remove(); }
            const fresh = arr(item.characters);
            const missing = document.querySelectorAll('.person-desc-missing');
            let mi = 0;
            for (const c of fresh) {
              if (!c.description) continue;
              if (chars.find(x => x.id === c.id)?.descriptionAr) continue;
              const el = missing[mi++];
              if (el && c.descriptionAr) { el.textContent = cleanDescText(c.descriptionAr); el.classList.remove('person-desc-missing'); el.nextElementSibling?.classList.contains('desc-wait') && el.nextElementSibling.remove(); }
            }
            if (item.descriptionAr && !document.querySelector('.story-missing, .person-desc-missing')) return;
          } catch {}
        }
        if (location.hash === hashAtLoad) {
          document.querySelectorAll('.story-wait, .desc-wait').forEach(el => {
            el.textContent = lang === 'ar' ? 'تعذّر تجهيز العربية الآن، والنص الأصلي ظاهر أعلاه.' : 'Arabic is not ready yet. The original text is shown above.';
          });
        }
      })();
    }
    setMeta(titleOf(a) + ' | موساشي أنمي', (descOf(a) || a.description || titleOf(a)).slice(0, 200), a.banner || a.cover || BASE + '/hero-art.webp');
    track('anime', a.id);
    $('#favBtn').onclick = () => { toggleFav(a); render(); };
    $('#statusSel').onchange = e => { if (!e.target.value) return; const e1 = ensureLib(a); e1.status = e.target.value;
      if (e1.status === 'completed' && num(e1.episodes) > 0) e1.progress = Math.floor(num(e1.episodes));
      e1.updatedAt = Date.now(); saveLibrary(); refreshProgressUi(a.id); toast(t().savedToast); };
    $('#listBtn').onclick = () => openListPicker(a);
    $('#shareAnimeBtn').onclick = async () => {
      const url = location.href;
      if (navigator.share) { try { await navigator.share({ title: titleOf(a), text: (descOf(a) || a.description || '').slice(0, 140), url }); } catch {} }
      else { await navigator.clipboard?.writeText(url).catch(() => {}); toast(t().copied); }
    };
    $('#stars').querySelectorAll('[data-star]').forEach(b => b.onclick = () => { const e2 = ensureLib(a); e2.rating = Number(b.dataset.star); e2.updatedAt = Date.now(); saveLibrary(); render(); });
    const rb = $('#removeBtn'); if (rb) rb.onclick = () => { delete library[a.id]; saveLibrary(); toast(t().removedToast); render(); };
    mountComments('anime', a.id);
    startCountdowns();
  } catch (e) { app.innerHTML = errorBox(e); }
}

/* ---------- Custom lists ---------- */
async function fetchMyLists(force = false) {
  if (!me) return [];
  if (myLists && !force) return myLists;
  const j = await api('/api/me/lists');
  myLists = arr(j.items); return myLists;
}
async function openListPicker(a) {
  const ar = lang === 'ar';
  if (!me) { toast(ar ? 'سجّل الدخول لإنشاء قوائمك المخصصة' : 'Log in to use custom lists'); location.hash = '#/login'; return; }
  openModal(`<h3>${icon('list')} ${ar ? 'أضف إلى قائمة' : 'Add to a list'}</h3>
    <p class="hint" dir="auto">${esc(titleOf(a))}</p><div id="pickerBox">${skeletonLines()}</div>`);
  const draw = async () => {
    const box = $('#pickerBox'); if (!box) return;
    try {
      const lists = await fetchMyLists(true);
      box.innerHTML = `
        ${lists.length ? lists.map(l => {
          const inside = arr(l.items).some(i => String(i.id) === String(a.id));
          return `<div class="picker-row"><span style="min-width:0"><strong>${esc(l.name)}</strong>
            <small>${fmtNum(arr(l.items).length)} ${ar ? 'عمل' : 'items'} · ${l.privacy === 'private' ? (ar ? 'خاصة' : 'Private') : (ar ? 'عامة' : 'Public')}</small></span>
            <button type="button" class="mini-btn ${inside ? 'danger' : ''}" data-pick="${esc(l.id)}" data-inside="${inside ? 1 : 0}">
              ${inside ? (ar ? 'إزالة' : 'Remove') : (ar ? 'إضافة' : 'Add')}</button></div>`;
        }).join('') : `<p style="color:var(--muted)">${ar ? 'لا قوائم بعد — أنشئ أول قائمة:' : 'No lists yet — create your first:'}</p>`}
        <form class="form" id="pickerCreate" style="margin-top:16px">
          <label>${ar ? 'قائمة جديدة' : 'New list'}<input name="name" required maxlength="80"
            placeholder="${ar ? 'مثال: أفضل أعمال 2026' : 'e.g. Best of 2026'}"></label>
          <div><button class="btn sm" type="submit">${icon('plus')} ${ar ? 'إنشاء وإضافة' : 'Create & add'}</button></div>
        </form>`;
      box.querySelectorAll('[data-pick]').forEach(b => b.onclick = async () => {
        b.disabled = true;
        try {
          if (b.dataset.inside === '1') await api(`/api/me/lists/${encodeURIComponent(b.dataset.pick)}/items/${encodeURIComponent(a.id)}`, { method: 'DELETE' });
          else await api(`/api/me/lists/${encodeURIComponent(b.dataset.pick)}/items`,
            { method: 'POST', body: JSON.stringify({ id: String(a.id), title: titleOf(a), cover: a.cover || '' }) });
          toast(t().done); draw();
        } catch (e) { toast(e.message); b.disabled = false; }
      });
      $('#pickerCreate').onsubmit = async e => {
        e.preventDefault();
        try {
          const name = new FormData(e.currentTarget).get('name');
          const j = await api('/api/me/lists', { method: 'POST', body: JSON.stringify({ name, desc: '', privacy: 'public' }) });
          await api(`/api/me/lists/${encodeURIComponent(j.item.id)}/items`,
            { method: 'POST', body: JSON.stringify({ id: String(a.id), title: titleOf(a), cover: a.cover || '' }) });
          toast(t().done); draw();
        } catch (err) { toast(err.message); }
      };
    } catch (e) { box.innerHTML = errorBox(e); }
  };
  draw();
}

/* ---------- Library ---------- */
const ST_LABEL = () => ({ watching: t().stWatching, planned: t().stPlanned, completed: t().stCompleted, dropped: t().stDropped });
function libCard(id, v, readonly = false) {
  const total = Math.floor(num(v.episodes)), prog = Math.max(0, Math.floor(num(v.progress)));
  const pct = total > 0 ? Math.min(100, Math.round(prog / total * 100)) : 0;
  return `<article class="card lib-card" role="link" tabindex="0" data-go="#/anime/${encodeURIComponent(id)}" aria-label="${esc(v.title || id)}">
    <div class="card-poster">${imgTag(v.cover, id, '', v.title || '')}
      ${v.fav ? `<span class="card-fav on" aria-hidden="true">${heartFill()}</span>` : ''}
      ${num(v.nextAiring?.airingAt) > Date.now() / 1000 ? `<span class="card-count" data-cd="${num(v.nextAiring.airingAt)}" data-ep="${v.nextAiring.episode ?? ''}"></span>` : ''}
    </div>
    <h3 dir="auto">${esc(v.title || id)}</h3>
    <div class="card-sub"><span>${esc(ST_LABEL()[v.status] || '')}</span>
    ${num(v.rating) ? `<span style="color:var(--gold)">${starFill()} ${fmtNum(v.rating)}/${fmtNum(5)}</span>` : ''}
    ${arr(v.genres).slice(0, 2).map(g => `<span>${esc(genreLabel(g))}</span>`).join('')}</div>
    ${readonly
      ? (total > 0 || prog > 0 ? `<div class="progress-ctl"><div class="progress-row"><span class="prog-label">${lang === 'ar' ? 'التقدم' : 'Progress'} <b>${lang === 'ar' ? (total > 0 ? `${fmtNum(prog)} من ${fmtNum(total)} حلقة` : `${fmtNum(prog)} حلقة`) : (total > 0 ? `${prog} of ${total} episodes` : `${prog} episodes`)}</b>${total ? ` <small>${fmtNum(pct)}${lang === 'ar' ? '٪' : '%'}</small>` : ''}</span></div>
          ${total ? `<div class="progress-bar"><span style="width:${pct}%"></span></div>` : ''}</div>` : '')
      : progressHtml(id, v)}
  </article>`;
}
function viewLibrary(app, p) {
  const ar = lang === 'ar';
  const filter = p.get('f') || 'all';
  const all = Object.entries(library);
  const entries = all.filter(([, v]) => filter === 'all' ? true : filter === 'fav' ? v.fav : v.status === filter);
  const tabs = [['all', t().all], ['fav', t().fav], ['watching', t().stWatching], ['planned', t().stPlanned], ['completed', t().stCompleted], ['dropped', t().stDropped]];
  const epsWatched = all.reduce((sum, [, v]) => sum + Math.floor(num(v.progress)), 0);
  const hours = Math.round(all.reduce((sum, [, v]) => sum + num(v.progress) * (num(v.duration) || 24), 0) / 60);
  app.innerHTML = `<div class="page-head"><h1>${ar ? 'أعمالي ومكتبتي' : t().libraryTitle}</h1>
    <p>${me ? (ar ? 'متزامنة مع حسابك على كل أجهزتك.' : 'Synced with your account on every device.')
           : (ar ? 'محفوظة على هذا الجهاز — سجّل الدخول لمزامنتها.' : 'Saved on this device — log in to sync.')}</p></div>
    <div class="lib-stats">
      <div class="stat hot"><b>${fmtCount(all.length)}<small>${ar ? 'عمل' : 'titles'}</small></b><span>${t().statTotal}</span></div>
      <div class="stat"><b>${fmtCount(all.filter(([, v]) => v.fav).length)}<small>${ar ? 'عمل' : 'titles'}</small></b><span>${t().statFav}</span></div>
      <div class="stat"><b>${fmtCount(all.filter(([, v]) => v.status === 'watching').length)}<small>${ar ? 'عمل' : 'titles'}</small></b><span>${t().statWatching}</span></div>
      <div class="stat"><b>${fmtCount(all.filter(([, v]) => v.status === 'completed').length)}<small>${ar ? 'عمل' : 'titles'}</small></b><span>${t().statDone}</span></div>
      <div class="stat"><b>${fmtCount(epsWatched)}<small>${ar ? 'حلقة' : 'eps'}</small></b><span>${ar ? 'حلقة شاهدتها' : 'Episodes watched'}</span></div>
      <div class="stat"><b>${fmtCount(hours)}<small>${ar ? 'ساعة' : 'hrs'}</small></b><span>${ar ? 'ساعة مشاهدة تقديرية' : 'Est. watch hours'}</span></div>
    </div>
    <div class="tabs liquid-tabs lib-tabs" data-glide-key="library" role="tablist" aria-label="${t().libraryTitle}" style="margin:24px 0 28px">${tabs.map(([k, v]) =>
      `<button type="button" role="tab" aria-selected="${filter === k}" class="${filter === k ? 'on' : ''}" data-go-hash="#/library?f=${k}">${v}</button>`).join('')}</div>
    ${me ? '' : `<div class="invite-card" style="margin-bottom:24px"><div><h2>${ar ? 'احفظ أعمالك على كل أجهزتك' : 'Keep your anime on every device'}</h2>
      <p>${ar ? 'أعمالك هنا محفوظة على هذا الجهاز. سجّل الدخول لتراها في ملفك وتتزامن أينما فتحت موساشي أنمي.' : 'Your titles are on this device. Log in to sync them to your profile everywhere.'}</p></div>
      <span class="invite-acts"><a class="btn" href="#/login">${icon('user')} ${ar ? 'تسجيل الدخول' : 'Log in'}</a>
      <a class="btn ghost" href="#/register">${ar ? 'إنشاء حساب' : 'Create account'}</a></span></div>`}
    ${entries.length ? `<div class="grid">${entries.map(([id, v]) => libCard(id, v)).join('')}</div>`
      : emptyBox(t().libEmpty, t().libEmptyHint, 'heart') + `<p style="text-align:center"><a class="btn sm" href="#/browse">${ar ? 'اكتشف الأعمال' : 'Discover anime'}</a></p>`}`;
  startCountdowns();
}

/* ---------- Accounts / profile / lists ---------- */
const avatarHtml = (u, cls = 'avatar') => u?.avatar
  ? `<span class="${cls}"><img src="${esc(u.avatar)}" alt="" decoding="async" referrerpolicy="no-referrer"></span>`
  : `<span class="${cls}">${esc((u?.name || 'M').trim().charAt(0).toUpperCase() || 'M')}</span>`;
async function loadMe() {
  try {
    const j = await api('/api/auth/me');
    me = j.user;
    const merged = await api('/api/me/sync', { method: 'POST', body: JSON.stringify({ library, savedNews }) });
    me = merged.user; library = me.library || {}; savedNews = me.savedNews || {};
    store.set('library', library); store.set('savedNews', savedNews);
    profile = { name: me.name, email: me.email, id: me.id }; store.set('profile', profile);
  } catch { me = null; memorySessionToken = ''; }
  meLoaded = true;
  applyShell(); updateBell(); refreshNotifications();
}
async function afterAuth(user, token) {
  if (token) memorySessionToken = token;
  me = user; library = user.library || library; savedNews = user.savedNews || savedNews;
  store.set('library', library); store.set('savedNews', savedNews);
  profile = { name: me.name, email: me.email, id: me.id }; store.set('profile', profile);
  myLists = null; applyShell(); updateBell(); refreshNotifications();
}
async function doLogout() {
  try { await api('/api/auth/logout', { method: 'POST', body: '{}' }); } catch {}
  me = null; memorySessionToken = ''; myLists = null; serverNotifs = { items: [], unread: 0 }; applyShell(); updateBell(); toast(lang === 'ar' ? 'تم تسجيل الخروج' : 'Logged out'); location.hash = '#/home'; render();
}
function authShell(title, sub, inner) {
  return `<div class="auth-wrap"><section class="auth-card">
    <div class="auth-art"><img src="${BASE}/hero-art.webp" alt=""><div class="auth-art-shade"></div>
      <div class="auth-art-text"><img class="auth-logo" src="${BASE}/logo.webp?v=3.15.1" alt="شعار موساشي"><strong>موساشي <em>أنمي</em></strong>
      <p>${lang === 'ar' ? 'قوائمك ومفضلتك وأخبارك المحفوظة، معك على كل جهاز.' : 'Your lists, favorites and saved news, on every device.'}</p></div></div>
    <div class="auth-body"><h1>${title}</h1><p class="hint">${sub}</p>${inner}</div>
  </section></div>`;
}

/* ===== حركة تسجيل موساشي الأصلية (استرداد كلمة المرور) =====
   النقاط تتمدد لخانات رمز من 6 أرقام ثم علامة صح عند نجاح
   التحقق فقط. كود أصلي: لصق كامل وحذف وأسهم وتنقل تلقائي،
   وخطأ يهزّ ويحمّر دون فقدان الأرقام. */
function otpDigits(str) {
  return String(str || '').replace(/[٠-٩]/g, ch => String(ch.charCodeAt(0) - 0x660)).replace(/\D/g, '');
}
function otpBoxesHTML(ar) {
  let h = `<div class="otp-wrap" id="otpWrap" dir="ltr" role="group" aria-labelledby="resetCodeLabel">`;
  for (let i = 0; i < 6; i++)
    h += `<input class="otp-box" data-otp-i="${i}" style="--i:${i}" inputmode="numeric" autocomplete="${i === 0 ? 'one-time-code' : 'off'}" maxlength="1" aria-label="${ar ? `الرقم ${i + 1} من 6` : `Digit ${i + 1} of 6`}">`;
  h += `<span class="otp-check" aria-hidden="true"><svg viewBox="0 0 52 52"><circle class="otp-check-ring" cx="26" cy="26" r="24" fill="none"/><path class="otp-check-mark" d="M15 27l7.5 7.5L37 19" fill="none"/></svg></span></div>`;
  return h;
}
function wireOtp(form, ar) {
  const wrap = form.querySelector('#otpWrap');
  if (!wrap) return null;
  const boxes = [...wrap.querySelectorAll('.otp-box')];
  const hidden = form.querySelector('input[name="code"]');
  const status = form.querySelector('#otpStatus');
  const value = () => boxes.map(b => b.value).join('');
  const sync = () => {
    boxes.forEach(b => b.classList.toggle('filled', !!b.value));
    if (hidden) hidden.value = value();
  };
  const focus = i => {
    const b = boxes[Math.max(0, Math.min(5, i))];
    if (b) { b.focus(); try { b.select(); } catch { /* ignore */ } }
  };
  const clearError = () => {
    wrap.classList.remove('otp-error', 'otp-shake');
    boxes.forEach(b => b.removeAttribute('aria-invalid'));
    if (status) status.textContent = '';
  };
  const focusPassword = () => {
    const pw = form.querySelector('input[name="password"]');
    if (pw) pw.focus();
  };
  const setFrom = (start, str) => {
    const d = otpDigits(str);
    for (let i = 0; i < d.length && start + i < 6; i++) boxes[start + i].value = d[i];
    sync();
    if (/^\d{6}$/.test(value())) focusPassword();
    else focus(Math.min(5, start + d.length));
  };
  boxes.forEach((box, i) => {
    box.addEventListener('input', () => {
      clearError();
      const d = otpDigits(box.value);
      if (!d) { box.value = ''; sync(); return; }
      if (d.length > 1) { setFrom(i, d); return; }
      box.value = d; sync();
      if (/^\d{6}$/.test(value())) focusPassword();
      else if (i < 5) focus(i + 1);
    });
    box.addEventListener('keydown', e => {
      if (e.key === 'Backspace') {
        e.preventDefault(); clearError();
        if (box.value) { box.value = ''; sync(); }
        else if (i > 0) { boxes[i - 1].value = ''; sync(); focus(i - 1); }
      } else if (e.key === 'Delete') {
        e.preventDefault(); clearError(); box.value = ''; sync();
      } else if (e.key === 'ArrowRight') { e.preventDefault(); focus(i + 1); }
      else if (e.key === 'ArrowLeft') { e.preventDefault(); focus(i - 1); }
      else if (e.key === 'Home') { e.preventDefault(); focus(0); }
      else if (e.key === 'End') { e.preventDefault(); focus(5); }
    });
    box.addEventListener('paste', e => {
      const clip = e.clipboardData || window.clipboardData;
      const d = otpDigits(clip && clip.getData ? clip.getData('text') : '');
      if (!d) return;
      e.preventDefault(); clearError();
      setFrom(d.length >= 6 ? 0 : i, d);
    });
    box.addEventListener('focus', () => { try { box.select(); } catch { /* ignore */ } });
  });
  const reduced = () => !!(window.matchMedia &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches);
  return {
    value, focus,
    morph() {
      wrap.classList.add('otp-morph');
      setTimeout(() => focus(0), reduced() ? 30 : 640);
    },
    shake(msg) {
      wrap.classList.remove('otp-done');
      wrap.classList.add('otp-error');
      wrap.classList.remove('otp-shake');
      void wrap.offsetWidth;
      wrap.classList.add('otp-shake');
      boxes.forEach(b => b.setAttribute('aria-invalid', 'true'));
      if (status) status.textContent = msg || '';
    },
    success() {
      wrap.classList.remove('otp-error', 'otp-shake');
      wrap.classList.add('otp-done');
      if (status) status.textContent = ar ? 'تم التحقق بنجاح' : 'Verified successfully';
      return new Promise(r => setTimeout(r, reduced() ? 80 : 980));
    }
  };
}
function viewAuth(app, mode) {
  const ar = lang === 'ar';
  if (me && mode !== 'forgot') { location.hash = '#/profile'; return; }
  const err = `<p class="form-err" id="authErr" role="status" aria-live="polite" hidden></p>`;
  let inner = '';
  if (mode === 'register') inner = `<form class="form" id="authForm">
    <label>${ar ? 'الاسم' : 'Name'}<input name="name" required maxlength="80" autocomplete="name" placeholder="${ar ? 'اسمك الظاهر' : 'Display name'}"></label>
    <label>${t().email}<input name="email" type="email" required maxlength="200" autocomplete="email" dir="ltr" style="text-align:start" placeholder="name@mail.com"></label>
    <label>${ar ? 'كلمة المرور' : 'Password'}<input name="password" type="password" required minlength="8" autocomplete="new-password">
      <small class="field-hint">${ar ? '8 أحرف على الأقل وتضم حرفًا ورقمًا' : 'At least 8 characters with a letter and a number'}</small></label>
    <label>${ar ? 'تأكيد كلمة المرور' : 'Confirm password'}<input name="confirm" type="password" required autocomplete="new-password"></label>
    <div class="consent-row"><label class="check"><input type="checkbox" name="consent" required>
      <span>${ar ? 'أوافق على' : 'I agree to the'}</span></label>
      <a href="#/terms">${ar ? 'شروط الاستخدام' : 'Terms of Use'}</a><span>${ar ? 'و' : 'and'}</span>
      <a href="#/privacy">${ar ? 'سياسة الخصوصية' : 'Privacy Policy'}</a></div>
    <div id="verifyFields" hidden>
      <div class="otp-field"><span class="otp-label" id="resetCodeLabel">${ar ? 'رمز تأكيد البريد (6 أرقام)' : 'Email verification code (6 digits)'}</span>${otpBoxesHTML(ar)}<input type="hidden" name="code" value=""><p class="otp-status" id="otpStatus" role="status" aria-live="polite"></p></div>
      <p class="auth-alt"><button type="button" class="link-btn" id="resendVerify">${ar ? 'إعادة إرسال الرمز' : 'Resend code'}</button></p>
    </div>
    ${err}<p class="form-ok" id="authOk" hidden></p><button class="btn auth-submit" type="submit" id="authSubmit">${icon('user')} ${ar ? 'إنشاء الحساب' : 'Create account'}</button>
    <p class="auth-alt">${ar ? 'عندك حساب؟' : 'Already have an account?'} <a href="#/login">${ar ? 'سجّل الدخول' : 'Log in'}</a></p></form>`;
  else if (mode === 'forgot') inner = `<form class="form" id="authForm">
    <label>${t().email}<input name="email" type="email" required maxlength="200" autocomplete="email" dir="ltr" style="text-align:start"></label>
    <div id="resetFields" hidden>
      <div class="otp-field"><span class="otp-label" id="resetCodeLabel">${ar ? 'رمز الاستعادة (6 أرقام)' : 'Reset code (6 digits)'}</span>${otpBoxesHTML(ar)}<input type="hidden" name="code" value=""><p class="otp-status" id="otpStatus" role="status" aria-live="polite"></p></div>
      <label>${ar ? 'كلمة المرور الجديدة' : 'New password'}<input name="password" type="password" minlength="8" autocomplete="new-password"></label>
    </div>
    ${err}<p class="form-ok" id="authOk" hidden></p>
    <button class="btn auth-submit" type="submit" id="authSubmit">${icon('send')} ${ar ? 'أرسل رمز الاستعادة' : 'Send reset code'}</button>
    <p class="auth-alt"><a href="#/login">${ar ? 'رجوع لتسجيل الدخول' : 'Back to log in'}</a></p></form>`;
  else inner = `<form class="form" id="authForm">
    <label>${t().email}<input name="email" type="email" required maxlength="200" autocomplete="email" dir="ltr" style="text-align:start" placeholder="name@mail.com"></label>
    <label>${ar ? 'كلمة المرور' : 'Password'}<input name="password" type="password" required autocomplete="current-password"></label>
    <div id="verifyFields" hidden>
      <div class="otp-field"><span class="otp-label" id="resetCodeLabel">${ar ? 'رمز تأكيد البريد (6 أرقام)' : 'Email verification code (6 digits)'}</span>${otpBoxesHTML(ar)}<input type="hidden" name="code" value=""><p class="otp-status" id="otpStatus" role="status" aria-live="polite"></p></div>
      <p class="auth-alt"><button type="button" class="link-btn" id="resendVerify">${ar ? 'إعادة إرسال الرمز' : 'Resend code'}</button></p>
    </div>
    ${err}<p class="form-ok" id="authOk" hidden></p><button class="btn auth-submit" type="submit" id="authSubmit">${icon('check')} ${ar ? 'تسجيل الدخول' : 'Log in'}</button>
    <p class="auth-alt"><a href="#/forgot">${ar ? 'نسيت كلمة المرور؟' : 'Forgot password?'}</a></p>
    <p class="auth-alt">${ar ? 'جديد هنا؟' : 'New here?'} <a href="#/register">${ar ? 'أنشئ حسابًا' : 'Create an account'}</a></p></form>`;
  const titles = { login: ar ? 'مرحبًا بعودتك' : 'Welcome back', register: ar ? 'أنشئ حسابك' : 'Create your account', forgot: ar ? 'استعادة كلمة المرور' : 'Reset password' };
  const subs = { login: ar ? 'سجّل بالبريد الإلكتروني وكلمة المرور.' : 'Log in with your email and password.',
    register: ar ? 'بالاسم والبريد وكلمة مرور، ثم رمز تأكيد يصلك على بريدك لتفعيل الحساب — وتُدمج قوائمك الحالية تلقائيًا.' : 'Name, email and password — your lists on this device merge automatically.',
    forgot: ar ? 'يصلك رمز من 6 أرقام على بريدك.' : 'A 6-digit code will be emailed to you.' };
  app.innerHTML = authShell(titles[mode], subs[mode], inner);
  window.scrollTo({ top: 0 });
  const form = $('#authForm'), errBox = $('#authErr');
  const otp = wireOtp(form, ar);
  let resetStage = false, verifyStage = false, verifyEmail = '';
  const showVerify = (email, message, devCode) => {
    verifyStage = true; verifyEmail = email || verifyEmail;
    const vf = $('#verifyFields'); if (vf) vf.hidden = false;
    if (otp) otp.morph();
    const sb = $('#authSubmit'); if (sb) sb.innerHTML = `${icon('check')} ${ar ? 'تأكيد البريد وتفعيل الحساب' : 'Verify email & activate'}`;
    const ok = $('#authOk'); if (ok) { ok.hidden = false;
      ok.textContent = (message || '') + (devCode ? ` (${ar ? 'رمز التطوير' : 'dev code'}: ${devCode})` : ''); }
  };
  const resendBtn = $('#resendVerify');
  if (resendBtn) resendBtn.onclick = async () => {
    resendBtn.disabled = true;
    try {
      const j = await api('/api/auth/resend-verify', { method: 'POST', body: JSON.stringify({ email: verifyEmail || form.querySelector('[name=email]')?.value || '' }) });
      showVerify(verifyEmail, j.message, j.devCode); toast(ar ? 'أُرسل رمز جديد' : 'New code sent');
    } catch (ex) { errBox.textContent = ex.message; errBox.hidden = false; }
    setTimeout(() => { resendBtn.disabled = false; }, 60_000);
  };
  form.onsubmit = async e => {
    e.preventDefault(); errBox.hidden = true;
    const fd = new FormData(form);
    const data = Object.fromEntries([...fd.entries()].map(([k, v]) => [k, String(v).trim()]));
    const btn = form.querySelector('[type=submit]'); btn.disabled = true;
    try {
      if (verifyStage && mode !== 'forgot') {
        if (!/^\d{6}$/.test(data.code || '')) {
          const msg = ar ? 'أدخل رمز التأكيد المكوّن من 6 أرقام' : 'Enter the 6-digit verification code';
          if (otp) { otp.shake(msg); otp.focus((data.code || '').length); }
          throw new Error(msg);
        }
        const j = await api('/api/auth/verify', { method: 'POST', body: JSON.stringify({ email: verifyEmail || data.email, code: data.code, library, savedNews }) });
        if (otp) await otp.success();
        await afterAuth(j.user, j.sessionToken); toast(ar ? 'تم تأكيد بريدك، أهلًا بك في موساشي أنمي' : 'Email verified, welcome');
        location.hash = '#/profile';
      } else if (mode === 'register') {
        if (!form.querySelector('[name=consent]')?.checked)
          throw new Error(ar ? 'لازم توافق على شروط الاستخدام وسياسة الخصوصية أولًا.' : 'Please agree to the Terms of Use and Privacy Policy first.');
        delete data.consent; delete data.code;
        if (data.password !== data.confirm) throw new Error(ar ? 'كلمتا المرور غير متطابقتين.' : 'Passwords do not match.');
        try {
          const j = await api('/api/auth/register', { method: 'POST', body: JSON.stringify({ ...data, library, savedNews }) });
          showVerify(j.email || data.email, j.message, j.devCode);
        } catch (ex) {
          if (ex.code === 'email_unverified') { showVerify(data.email, ex.message); }
          else throw ex;
        }
      } else if (mode === 'login') {
        try {
          const j = await api('/api/auth/login', { method: 'POST', body: JSON.stringify({ ...data, library, savedNews }) });
          await afterAuth(j.user, j.sessionToken); toast(ar ? 'تم تسجيل الدخول' : 'Logged in');
          location.hash = '#/profile';
        } catch (ex) {
          if (ex.needsVerification || ex.code === 'email_unverified') showVerify(ex.email || data.email, ex.message);
          else throw ex;
        }
      } else if (!resetStage) {
        const j = await api('/api/auth/forgot', { method: 'POST', body: JSON.stringify({ email: data.email }) });
        resetStage = true; $('#resetFields').hidden = false;
        if (otp) otp.morph();
        $('#authSubmit').innerHTML = `${icon('check')} ${ar ? 'تعيين كلمة المرور الجديدة' : 'Set new password'}`;
        const ok = $('#authOk'); ok.hidden = false;
        ok.textContent = (j.message || '') + (j.devCode ? ` (${ar ? 'رمز التطوير' : 'dev code'}: ${j.devCode})` : '');
      } else {
        if (!/^\d{6}$/.test(data.code || '')) {
          const msg = ar ? 'أدخل رمز الاستعادة المكوّن من 6 أرقام' : 'Enter the 6-digit reset code';
          if (otp) { otp.shake(msg); otp.focus((data.code || '').length); }
          throw new Error(msg);
        }
        const j = await api('/api/auth/reset', { method: 'POST', body: JSON.stringify(data) });
        /* علامة الصح بعد نجاح التحقق من السيرفر فقط */
        if (otp) await otp.success();
        await afterAuth(j.user, j.sessionToken); toast(ar ? 'تم تغيير كلمة المرور وتسجيل دخولك' : 'Password changed, logged in');
        location.hash = '#/profile';
      }
    } catch (ex) {
      errBox.textContent = /Failed to fetch|NetworkError|Load failed/i.test(ex.message || '')
        ? (ar ? 'تعذّر الاتصال بالموقع — تحقق من الإنترنت وحاول مجددًا.' : 'Could not reach the site — check your connection and retry.')
        : ex.message;
      errBox.hidden = false;
      if (otp && (resetStage || verifyStage)) otp.shake(errBox.textContent);
    }
    btn.disabled = false;
  };
}
async function cropImageFile(file, w, h) {
  const bmp = await createImageBitmap(file).catch(async () => {
    const url = URL.createObjectURL(file);
    const img = new Image(); await new Promise((res, rej) => { img.onload = res; img.onerror = rej; img.src = url; });
    return img;
  });
  const sw = bmp.width, sh = bmp.height, target = w / h, src = sw / sh;
  let cw = sw, ch = sh, x = 0, y = 0;
  if (src > target) { cw = sh * target; x = (sw - cw) / 2; } else { ch = sw / target; y = (sh - ch) / 2; }
  const cv = document.createElement('canvas'); cv.width = w; cv.height = h;
  cv.getContext('2d').drawImage(bmp, x, y, cw, ch, 0, 0, w, h);
  return cv.toDataURL('image/jpeg', 0.85);
}
function libGrid(entries) {
  return `<div class="grid">${entries.map(([id, v]) => libCard(id, v)).join('')}</div>`;
}
/* ---------- Profile stats (SVG) ---------- */
function barChart(rows) {
  const max = Math.max(1, ...rows.map(r => num(r.value)));
  const rowH = 34, w = 340, h = rows.length * rowH + 8;
  return `<svg class="bar-chart" viewBox="0 0 ${w} ${h}" role="img" aria-label="${esc(rows.map(r => r.label + ': ' + r.value).join(', '))}">
    ${rows.map((r, i) => { const y = i * rowH + 4, bw = Math.max(3, (w - 150) * num(r.value) / max);
      return `<text x="0" y="${y + 17}" class="bc-label">${esc(r.label)}</text>
        <rect x="104" y="${y + 4}" width="${w - 150}" height="15" rx="7" class="bc-track"/>
        <rect x="104" y="${y + 4}" width="${bw.toFixed(1)}" height="15" rx="7" fill="${r.color || 'url(#bcGrad)'}"/>
        <text x="${w - 38}" y="${y + 17}" class="bc-value">${fmtNum(r.value)}</text>`; }).join('')}
    <defs><linearGradient id="bcGrad" x1="0" x2="1"><stop offset="0" stop-color="#7c3aed"/><stop offset=".55" stop-color="#c026d3"/><stop offset="1" stop-color="#ec4899"/></linearGradient></defs>
  </svg>`;
}
function statsHtml(entries) {
  const ar = lang === 'ar';
  const vals = entries.map(([, v]) => v);
  if (!vals.length) return emptyBox(ar ? 'لا إحصائيات بعد' : 'No stats yet',
    ar ? 'أضف أعمالًا لمكتبتك وحدّث تقدّم حلقاتك وستظهر إحصائياتك هنا.' : 'Add anime and track progress to see stats.', 'chart');
  const eps = vals.reduce((sum, v) => sum + Math.floor(num(v.progress)), 0);
  const minutes = vals.reduce((sum, v) => sum + num(v.progress) * (num(v.duration) || 24), 0);
  const hours = Math.round(minutes / 60 * 10) / 10;
  const rated = vals.filter(v => num(v.rating) > 0);
  const avg = rated.length ? Math.round(rated.reduce((sum, v) => sum + num(v.rating), 0) / rated.length * 10) / 10 : 0;
  const genreCount = {};
  vals.forEach(v => arr(v.genres).forEach(g => genreCount[g] = (genreCount[g] || 0) + 1));
  const genreRows = Object.entries(genreCount).sort((a, b) => b[1] - a[1]).slice(0, 8)
    .map(([g, n]) => [genreLabel(g), n])
    .map(([label, value]) => ({ label, value }));
  const statusRows = [['watching', '#a855f7'], ['planned', '#38bdf8'], ['completed', '#34d399'], ['dropped', '#fb7185']]
    .map(([k, color]) => ({ label: ST_LABEL()[k], value: vals.filter(v => v.status === k).length, color }));
  const ratingRows = [5, 4, 3, 2, 1].map(n => ({ label: fmtNum(n) + ' / ' + fmtNum(5), value: vals.filter(v => Math.round(num(v.rating)) === n).length, color: '#f5c451' }));
  return `<div class="lib-stats" style="margin-top:0">
      <div class="stat hot"><b>${fmtNum(hours)}</b><span>${ar ? 'ساعة مشاهدة تقديرية' : 'Est. watch hours'}</span></div>
      <div class="stat"><b>${fmtNum(eps)}</b><span>${ar ? 'حلقة شاهدتها' : 'Episodes watched'}</span></div>
      <div class="stat"><b>${avg ? fmtScore(avg) : '—'}</b><span>${ar ? 'متوسط تقييمي / ' + fmtNum(5) : 'My average rating / 5'}</span></div>
      <div class="stat"><b>${fmtNum(vals.filter(v => v.fav).length)}</b><span>${t().statFav}</span></div>
    </div>
    <p class="hint" style="color:var(--muted);font-size:13px;margin:10px 0 22px">${ar
      ? `الساعات تقديرية: الحلقات المشاهدة × مدة الحلقة (${fmtNum(24)} دقيقة افتراضيًا عند غياب المدة).`
      : 'Hours are estimated: episodes watched × episode length (24 min default).'}</p>
    <div class="two-col" style="margin-top:0">
      <section class="panel"><h2>${ar ? 'توزيع الحالات' : 'By status'}</h2>${barChart(statusRows)}</section>
      <section class="panel"><h2>${ar ? 'توزيع تقييماتي' : 'My ratings'}</h2>${barChart(ratingRows)}</section>
      ${genreRows.length ? `<section class="panel"><h2>${ar ? 'أكثر تصنيفاتي' : 'My top genres'}</h2>${barChart(genreRows)}</section>` : ''}
    </div>`;
}
/* ---------- Custom lists tab ---------- */
async function renderListsTab(box) {
  const ar = lang === 'ar';
  box.innerHTML = skeletonLines();
  let lists = [];
  try { lists = await fetchMyLists(true); } catch (e) { box.innerHTML = errorBox(e); return; }
  const draw = () => {
    box.innerHTML = `
      <form class="form panel" id="newListForm" style="margin-bottom:24px">
        <h2>${icon('list')} ${ar ? 'قائمة مخصصة جديدة' : 'New custom list'}</h2>
        <div class="row2">
          <label>${ar ? 'اسم القائمة' : 'List name'}<input name="name" required maxlength="80" placeholder="${ar ? 'مثال: أعمال أبكتني' : 'e.g. Made me cry'}"></label>
          <label>${ar ? 'الخصوصية' : 'Privacy'}<select name="privacy">
            <option value="public">${ar ? 'عامة (تظهر في ملفي العام)' : 'Public (on my public profile)'}</option>
            <option value="private">${ar ? 'خاصة (لي فقط)' : 'Private (only me)'}</option></select></label>
        </div>
        <label>${ar ? 'وصف (اختياري)' : 'Description (optional)'}<input name="desc" maxlength="300"></label>
        <div><button class="btn sm" type="submit">${icon('plus')} ${ar ? 'إنشاء القائمة' : 'Create list'}</button></div>
      </form>
      ${lists.length ? lists.map(l => `<section class="panel list-panel">
        <div class="list-head"><div style="min-width:0"><h2>${esc(l.name)}</h2>
          ${l.desc ? `<p class="hint" style="margin:2px 0 0">${esc(l.desc)}</p>` : ''}
          <p class="hint" style="margin:4px 0 0">${fmtNum(arr(l.items).length)} ${ar ? 'عمل' : 'items'} ·
            ${l.privacy === 'private' ? icon('lock') + ' ' + (ar ? 'خاصة' : 'Private') : icon('globe') + ' ' + (ar ? 'عامة' : 'Public')}</p></div>
          <span class="row-acts">
            <button type="button" class="mini-btn" data-edit-list="${esc(l.id)}">${t().edit}</button>
            <button type="button" class="mini-btn danger" data-del-list="${esc(l.id)}">${t().del}</button></span></div>
        ${arr(l.items).length ? `<div class="list-items">${arr(l.items).map(i => `
          <div class="list-item"><a href="#/anime/${encodeURIComponent(i.id)}">${imgTag(i.cover, i.id, '', i.title || '')}
            <span dir="auto">${esc(i.title || i.id)}</span></a>
            <button type="button" class="mini-btn danger" data-remove-item="${esc(l.id)}|${esc(i.id)}"
              aria-label="${ar ? 'إزالة من القائمة' : 'Remove from list'}: ${esc(i.title || i.id)}">${icon('x')}</button></div>`).join('')}</div>`
          : `<p style="color:var(--muted)">${ar ? 'فارغة — أضف أعمالًا من صفحة أي أنمي بزر «أضف لقائمة».' : 'Empty — add anime from its page.'}</p>`}
      </section>`).join('')
      : emptyBox(ar ? 'لا قوائم مخصصة بعد' : 'No custom lists yet', ar ? 'أنشئ قائمتك الأولى من النموذج أعلاه.' : 'Create your first list above.', 'list')}`;
    $('#newListForm').onsubmit = async e => {
      e.preventDefault();
      const d = Object.fromEntries(new FormData(e.currentTarget).entries());
      try {
        const j = await api('/api/me/lists', { method: 'POST', body: JSON.stringify(d) });
        lists.unshift(j.item); myLists = lists; toast(t().done); draw();
      } catch (err) { toast(err.message); }
    };
    box.querySelectorAll('[data-del-list]').forEach(b => b.onclick = async () => {
      if (!confirm(ar ? 'حذف هذه القائمة نهائيًا؟' : 'Delete this list permanently?')) return;
      try { await api('/api/me/lists/' + encodeURIComponent(b.dataset.delList), { method: 'DELETE' });
        lists = lists.filter(l => String(l.id) !== b.dataset.delList); myLists = lists; toast(t().done); draw();
      } catch (e) { toast(e.message); }
    });
    box.querySelectorAll('[data-remove-item]').forEach(b => b.onclick = async () => {
      const [listId, itemId] = b.dataset.removeItem.split('|');
      try {
        const j = await api(`/api/me/lists/${encodeURIComponent(listId)}/items/${encodeURIComponent(itemId)}`, { method: 'DELETE' });
        const l = lists.find(x => String(x.id) === listId);
        if (l) l.items = j.item?.items || arr(l.items).filter(i => String(i.id) !== itemId);
        myLists = lists; draw();
      } catch (e) { toast(e.message); }
    });
    box.querySelectorAll('[data-edit-list]').forEach(b => b.onclick = () => {
      const l = lists.find(x => String(x.id) === b.dataset.editList); if (!l) return;
      openModal(`<h3>${t().edit}: ${esc(l.name)}</h3>
        <form class="form" id="editListForm">
          <label>${ar ? 'اسم القائمة' : 'List name'}<input name="name" required maxlength="80" value="${esc(l.name)}"></label>
          <label>${ar ? 'الوصف' : 'Description'}<input name="desc" maxlength="300" value="${esc(l.desc || '')}"></label>
          <label>${ar ? 'الخصوصية' : 'Privacy'}<select name="privacy">
            <option value="public" ${l.privacy !== 'private' ? 'selected' : ''}>${ar ? 'عامة' : 'Public'}</option>
            <option value="private" ${l.privacy === 'private' ? 'selected' : ''}>${ar ? 'خاصة' : 'Private'}</option></select></label>
          <div style="display:flex;gap:8px"><button class="btn sm" type="submit">${icon('check')} ${t().saveBtn}</button>
          <button class="btn plain sm" type="button" id="editListCancel">${t().cancel}</button></div></form>`);
      $('#editListCancel').onclick = closeModal;
      $('#editListForm').onsubmit = async e => {
        e.preventDefault();
        const d = Object.fromEntries(new FormData(e.currentTarget).entries());
        try {
          const j = await api('/api/me/lists/' + encodeURIComponent(l.id), { method: 'PUT', body: JSON.stringify(d) });
          Object.assign(l, j.item); myLists = lists; closeModal(); toast(t().done); draw();
        } catch (err) { toast(err.message); }
      };
    });
  };
  draw();
}
async function viewProfile(app, p) {
  const ar = lang === 'ar';
  if (!me) {
    app.innerHTML = authShell(ar ? 'ملفك وقوائمك' : 'Your profile & lists',
      ar ? 'سجّل الدخول لترى صورتك وملفك وقوائمك متزامنة على كل أجهزتك. قوائم الزائر الحالية محفوظة على هذا الجهاز وستُدمج عند الدخول.' : 'Log in to sync your profile and lists. Guest lists on this device will merge on login.',
      `<div style="display:flex;gap:10px;flex-wrap:wrap">
        <a class="btn" href="#/login">${icon('user')} ${ar ? 'تسجيل الدخول' : 'Log in'}</a>
        <a class="btn plain" href="#/register">${ar ? 'إنشاء حساب' : 'Create account'}</a>
        <a class="btn plain" href="#/library">${icon('heart')} ${ar ? 'قوائمي على هذا الجهاز' : 'My lists on this device'}</a></div>`);
    return;
  }
  const tab = p?.get('tab') || 'fav';
  const all = Object.entries(library);
  const saved = Object.entries(savedNews).sort((a, b) => (b[1].savedAt || 0) - (a[1].savedAt || 0));
  const tabs = [['fav', ar ? 'المفضلة' : 'Favorites'], ['stats', ar ? 'إحصائياتي' : 'My stats'],
    ['watching', t().stWatching], ['completed', t().stCompleted],
    ['planned', t().stPlanned], ['dropped', ar ? 'أوقفتها' : 'Dropped'], ['lists', ar ? 'قوائمي المخصصة' : 'My lists'],
    ['saved', ar ? 'أخبار محفوظة' : 'Saved news'],
    ['ratings', ar ? 'تقييماتي' : 'My ratings'], ['comments', ar ? 'تعليقاتي' : 'My comments'], ['settings', ar ? 'الإعدادات' : 'Settings']];
  const stats = [[fmtNum(all.length), t().statTotal], [fmtNum(all.filter(([, v]) => v.fav).length), t().statFav],
    [fmtNum(all.filter(([, v]) => v.status === 'watching').length), t().statWatching],
    [fmtNum(all.filter(([, v]) => v.status === 'completed').length), t().statDone], [fmtNum(saved.length), ar ? 'خبر محفوظ' : 'Saved news']];
  app.innerHTML = `
    <section class="profile-hero">
      <div class="profile-cover">${me.cover ? `<img src="${esc(me.cover)}" alt="" decoding="async" referrerpolicy="no-referrer">` : '<img src="' + BASE + '/hero-art.webp" alt="" decoding="async">'}<div class="profile-cover-shade"></div>
        <label class="cover-btn">${icon('image')} ${ar ? 'تغيير الغلاف' : 'Change cover'}<input type="file" id="coverFile" accept="image/*" hidden></label>
        ${me.cover ? `<button class="cover-btn danger" id="coverDel">${icon('trash')}</button>` : ''}</div>
      <div class="profile-head2">
        <span class="avatar-wrap">${avatarHtml(me, 'avatar big')}
          <label class="avatar-edit" title="${ar ? 'تغيير الصورة' : 'Change photo'}">${icon('edit')}<input type="file" id="avatarFile" accept="image/*" hidden></label></span>
        <div style="min-width:0"><h1>${esc(me.name)}${teamBadge(me.role)}</h1>
          <p>${me.username ? `<span dir="ltr">@${esc(me.username)}</span> · ` : ''}<span dir="ltr">${esc(me.email)}</span></p>
          ${me.bio ? `<p class="profile-bio">${esc(me.bio)}</p>` : ''}
          <p class="profile-since">${ar ? 'انضم في' : 'Joined'} ${fmtDate(me.createdAt)}
            · <b>${fmtNum(me.followersCount)}</b> ${ar ? 'متابِع' : 'followers'}
            · <b>${fmtNum(me.followingCount)}</b> ${ar ? 'أتابع' : 'following'}</p></div>
        <span style="margin-inline-start:auto;display:flex;gap:9px;flex-wrap:wrap">
          ${me.username ? `<a class="btn plain sm" href="#/user/${encodeURIComponent(me.username)}">${icon('globe')} ${ar ? 'ملفي العام' : 'Public profile'}</a>` : ''}
          <a class="btn plain sm" href="#/notifications">${icon('bell')} ${ar ? 'الإشعارات' : 'Notifications'}${notifBadgeCount() ? ` (${fmtNum(notifBadgeCount())})` : ''}</a>
          <a class="btn plain sm" href="${BASE}/api/me/calendar.ics" download>${icon('calendar')} ${ar ? 'تقويم الحلقات' : 'Episodes calendar'}</a>
          ${me.avatar ? `<button type="button" class="btn plain sm" id="avatarDel">${icon('trash')} ${ar ? 'حذف الصورة' : 'Remove photo'}</button>` : ''}
          ${canPublishUi() ? `<a class="btn sm" href="#/publish">${icon('edit')} ${ar ? 'انشر خبر' : 'Publish news'}</a>` : ''}
          <button type="button" class="btn plain sm" id="logoutBtn">${icon('logout')} ${t().logout}</button></span>
      </div>
      <div class="lib-stats" style="margin-top:22px">${stats.map(([n, l], i) =>
        `<a class="stat stat-link ${i === 0 ? 'hot' : ''}" href="#/profile?tab=stats" aria-label="${ar ? 'إحصائياتي' : 'My stats'}"><b>${n}</b><span>${l}</span></a>`).join('')}</div>
    </section>
    <div class="tabs liquid-tabs profile-tabs" data-glide-key="profile" role="tablist">${tabs.map(([k, v]) =>
      `<button type="button" role="tab" aria-selected="${tab === k}" class="${tab === k ? 'on' : ''}" data-go-hash="#/profile?tab=${k}">${v}</button>`).join('')}</div>
    <div id="profileTab"></div>`;
  window.scrollTo({ top: 0 });
  $('#logoutBtn').onclick = doLogout;
  requestAnimationFrame(() => document.querySelector('.profile-tabs button.on')
    ?.scrollIntoView({ block: 'nearest', inline: 'center' }));
  const upload = async (input, field, w, h) => {
    const f = input.files[0]; if (!f) return;
    try {
      const dataUrl = await cropImageFile(f, w, h);
      const j = await api('/api/me/' + field, { method: 'POST', body: JSON.stringify({ dataUrl }) });
      me = j.user; applyShell(); toast(ar ? 'تم تحديث الصورة' : 'Photo updated'); render();
    } catch (e) { toast(e.message); }
  };
  $('#avatarFile').onchange = e => upload(e.target, 'avatar', 512, 512);
  $('#coverFile').onchange = e => upload(e.target, 'cover', 1400, 460);
  const ad = $('#avatarDel'); if (ad) ad.onclick = async () => {
    me = (await api('/api/me/avatar', { method: 'DELETE' })).user; applyShell(); render(); };
  const cd = $('#coverDel'); if (cd) cd.onclick = async () => {
    me = (await api('/api/me/cover', { method: 'DELETE' })).user; render(); };
  const box = $('#profileTab');
  if (tab === 'settings') {
    box.innerHTML = `<div class="two-col">
      <section class="panel"><h2>${ar ? 'تعديل الملف' : 'Edit profile'}</h2>
        <form class="form" id="editForm">
          <label>${t().name}<input name="name" required maxlength="80" value="${esc(me.name)}"></label>
          <label>${ar ? 'اسم المستخدم (اختياري)' : 'Username (optional)'}<input name="username" maxlength="30" value="${esc(me.username || '')}" dir="ltr" style="text-align:start" placeholder="musashi_fan"></label>
          <label>${ar ? 'نبذة' : 'Bio'}<textarea name="bio" rows="3" maxlength="300">${esc(me.bio || '')}</textarea></label>
          <label>${t().email}<input name="email" type="email" required maxlength="200" value="${esc(me.email)}" dir="ltr" style="text-align:start"></label>
          <label>${ar ? 'كلمة المرور الحالية (لازم فقط عند تغيير البريد)' : 'Current password (only to change email)'}<input name="currentPassword" type="password" autocomplete="current-password"></label>
          <p class="form-err" id="editErr" hidden></p>
          <div><button class="btn" type="submit">${icon('check')} ${t().saveBtn}</button></div>
        </form></section>
      <div style="display:flex;flex-direction:column;gap:20px">
        <section class="panel"><h2>${icon('lock')} ${ar ? 'الخصوصية والملف العام' : 'Privacy & public profile'}</h2>
          <p class="hint">${me.username
            ? (ar ? `رابط ملفك العام: <a href="#/user/${encodeURIComponent(me.username)}" dir="ltr">#/user/${esc(me.username)}</a>`
                  : `Public profile: <a href="#/user/${encodeURIComponent(me.username)}" dir="ltr">#/user/${esc(me.username)}</a>`)
            : (ar ? 'عيّن اسم مستخدم من «تعديل الملف» ليكون لك ملف عام برابط خاص.' : 'Set a username to get a public profile link.')}</p>
          ${[['publicProfile', ar ? 'ملفي عام (يظهر للزوار)' : 'Public profile'],
             ['showLists', ar ? 'إظهار قوائمي في الملف العام' : 'Show my lists publicly'],
             ['showStats', ar ? 'إظهار إحصائياتي في الملف العام' : 'Show my stats publicly']]
            .map(([k, label]) => `<label class="switch-row"><span>${label}</span>
              <input type="checkbox" class="switch" data-privacy="${k}" ${me.privacy?.[k] !== false ? 'checked' : ''}
                aria-label="${label}"></label>`).join('')}
        </section>
        <section class="panel"><h2>${ar ? 'تغيير كلمة المرور' : 'Change password'}</h2>
          <form class="form" id="passForm">
            <label>${ar ? 'الحالية' : 'Current'}<input name="currentPassword" type="password" required autocomplete="current-password"></label>
            <label>${ar ? 'الجديدة' : 'New'}<input name="password" type="password" required minlength="8" autocomplete="new-password"></label>
            <label>${ar ? 'تأكيد الجديدة' : 'Confirm new'}<input name="confirm" type="password" required autocomplete="new-password"></label>
            <p class="form-err" id="passErr" hidden></p>
            <div><button class="btn" type="submit">${icon('check')} ${ar ? 'تغيير' : 'Change'}</button></div>
          </form></section>
        <section class="panel danger-panel"><h2>${ar ? 'حذف الحساب' : 'Delete account'}</h2>
          <p class="hint">${ar ? 'يحذف حسابك وقوائمك المحفوظة على الخادم نهائيًا.' : 'Permanently deletes your account and synced lists.'}</p>
          <form class="form" id="delForm">
            <label>${ar ? 'كلمة المرور للتأكيد' : 'Password to confirm'}<input name="password" type="password" required autocomplete="current-password"></label>
            <label class="check"><input type="checkbox" name="sure" required> ${ar ? 'أفهم أن الحذف نهائي' : 'I understand this is permanent'}</label>
            <p class="form-err" id="delErr" hidden></p>
            <div><button class="btn danger-btn" type="submit">${icon('trash')} ${ar ? 'حذف حسابي' : 'Delete my account'}</button></div>
          </form></section>
      </div></div>`;
    const wire = (id, errId, fn) => { $(id).onsubmit = async e => { e.preventDefault();
      const fd = new FormData(e.currentTarget);
      try { await fn(Object.fromEntries([...fd.entries()].map(([k, v]) => [k, String(v).trim()]))); }
      catch (ex) { const b = $(errId); b.textContent = ex.message; b.hidden = false; } }; };
    wire('#editForm', '#editErr', async d => {
      me = (await api('/api/me/profile', { method: 'PUT', body: JSON.stringify(d) })).user;
      profile = { name: me.name, email: me.email, id: me.id }; store.set('profile', profile);
      applyShell(); toast(ar ? 'تم حفظ ملفك' : 'Profile saved'); render(); });
    wire('#passForm', '#passErr', async d => {
      if (d.password !== d.confirm) throw new Error(ar ? 'كلمتا المرور غير متطابقتين.' : 'Passwords do not match.');
      await api('/api/me/password', { method: 'POST', body: JSON.stringify(d) });
      toast(ar ? 'تم تغيير كلمة المرور' : 'Password changed'); render(); });
    wire('#delForm', '#delErr', async d => {
      await api('/api/me', { method: 'DELETE', body: JSON.stringify(d) });
      me = null; applyShell(); toast(ar ? 'تم حذف حسابك' : 'Account deleted'); location.hash = '#/home'; });
    box.querySelectorAll('[data-privacy]').forEach(sw => sw.onchange = async () => {
      const privacy = { ...(me.privacy || {}), [sw.dataset.privacy]: sw.checked };
      try {
        me = (await api('/api/me/profile', { method: 'PUT', body: JSON.stringify({ privacy }) })).user;
        toast(ar ? 'حُفظت إعدادات الخصوصية' : 'Privacy saved');
      } catch (e) { sw.checked = !sw.checked; toast(e.message); }
    });
    return;
  }
  if (tab === 'stats') { box.innerHTML = statsHtml(all); return; }
  if (tab === 'lists') { renderListsTab(box); return; }
  if (tab === 'saved') {
    box.innerHTML = saved.length ? `<div class="news-list">${saved.map(([id, v]) => `
      <article class="news-row" role="link" tabindex="0" data-go="#/news/${encodeURIComponent(id)}">
        ${v.image ? imgTag(v.image, id) : ''}
        <div style="min-width:0"><h3>${esc(v.title)}</h3>
        <div class="news-meta">${v.category ? `<span class="cat-tag">${esc(catLabel(v.category))}</span>` : ''}<span>${fmtDate(v.savedAt)}</span></div></div>
      </article>`).join('')}</div>` : emptyBox(t().noSavedNews, '', 'bookmark');
    return;
  }
  if (tab === 'comments') {
    box.innerHTML = skeletonLines();
    try {
      const j = await api('/api/me/comments');
      const items = arr(j.items);
      box.innerHTML = items.length ? items.map(c => `<div class="comment">${avatarHtml(me)}
        <div style="min-width:0"><b>${esc(me.name)}</b><time>${fmtDate(c.createdAt, true)}</time>
        <p>${esc(c.text)}</p><a class="more" href="#/${c.targetType === 'anime' ? 'anime' : 'news'}/${encodeURIComponent(c.targetId)}">${ar ? 'فتح المنشور' : 'Open post'}</a></div></div>`).join('')
        : emptyBox(ar ? 'لا تعليقات بعد' : 'No comments yet', '', 'chat');
    } catch (e) { box.innerHTML = errorBox(e); }
    return;
  }
  const entries = tab === 'fav' ? all.filter(([, v]) => v.fav)
    : tab === 'ratings' ? all.filter(([, v]) => v.rating > 0).sort((a, b) => b[1].rating - a[1].rating)
    : all.filter(([, v]) => v.status === tab);
  box.innerHTML = entries.length ? libGrid(entries)
    : emptyBox(ar ? 'هذه القائمة فارغة' : 'This list is empty',
        ar ? 'أضف أنمي من صفحته بزر المتابعة أو اختيار الحالة.' : 'Add anime from its page.', 'heart');
}

/* ---------- Modal / notifications ---------- */
let modalReturnFocus = null;
function openModal(html) {
  modalReturnFocus = document.activeElement;
  $('#modalRoot').innerHTML = `<div class="modal-back" id="modalBack"><div class="modal" role="dialog" aria-modal="true">
    <button type="button" class="modal-close" id="modalClose" aria-label="${lang === 'ar' ? 'إغلاق' : 'Close'}">${icon('x')}</button>${html}</div></div>`;
  $('#modalClose').onclick = closeModal;
  $('#modalClose').focus();
  $('#modalBack').addEventListener('click', e => { if (e.target.id === 'modalBack') closeModal(); });
}
function closeModal() { $('#modalRoot').innerHTML = ''; if (modalReturnFocus?.focus) modalReturnFocus.focus(); modalReturnFocus = null; }
async function openNotifications() {
  const ar = lang === 'ar';
  openModal(`<h3>${icon('bell')} ${ar ? 'الإشعارات' : 'Notifications'}</h3>
    <p class="hint">${me ? (ar ? 'أخبار وردود وإعجابات ومتابِعون وحلقات قادمة.' : 'News, replies, likes, followers and upcoming episodes.')
                         : (ar ? 'حلقات أعمالك القادمة خلال ٧ أيام. سجّل الدخول لإشعارات الأخبار والردود.' : 'Your upcoming episodes in 7 days. Log in for news and reply alerts.')}</p>
    <div id="notifBox">${skeletonLines()}</div>
    <div style="display:flex;gap:8px;margin-top:16px;flex-wrap:wrap">
      <button type="button" class="btn plain sm" id="notifAll">${icon('check')} ${ar ? 'تعليم الكل كمقروء' : 'Mark all read'}</button>
      <a class="btn plain sm" href="#/notifications" id="notifPage">${icon('list')} ${ar ? 'كل الإشعارات' : 'All notifications'}</a>
    </div>`);
  await refreshNotifications();
  const draw = () => {
    const box = $('#notifBox'); if (!box) return;
    const items = mergedNotifs().slice(0, 30);
    box.innerHTML = items.length ? items.map(notifItemHtml).join('')
      : `<p style="color:var(--muted);line-height:1.9">${ar ? 'لا إشعارات بعد. تابع أعمالًا وستصلك حلقاتها وأخبار موساشي هنا.' : 'No notifications yet.'}</p>`;
    bindNotifItems(box, items);
  };
  draw();
  const allBtn = $('#notifAll');
  if (allBtn) allBtn.onclick = async () => { await markAllNotifsRead(); draw(); toast(ar ? 'عُلّمت كلها كمقروءة' : 'All marked read'); };
  const page = $('#notifPage'); if (page) page.onclick = () => closeModal();
}
async function viewNotifications(app) {
  const ar = lang === 'ar';
  app.innerHTML = `<div class="page-head"><h1>${ar ? 'الإشعارات' : 'Notifications'}</h1>
    <p>${me ? (ar ? 'كل تنبيهاتك في مكان واحد.' : 'All your alerts in one place.')
           : (ar ? 'حلقات مكتبتك القادمة — سجّل الدخول لمزيد من الإشعارات.' : 'Upcoming episodes from your library.')}</p></div>
    <div class="filter-tools"><button type="button" class="chip" id="notifAllPage">${icon('check')} ${ar ? 'تعليم الكل كمقروء' : 'Mark all read'}</button>
    ${me ? '' : `<a class="chip" href="#/login">${icon('user')} ${ar ? 'تسجيل الدخول' : 'Log in'}</a>`}</div>
    <div id="notifPageBox" style="max-width:760px">${skeletonLines()}</div>`;
  await refreshNotifications();
  const draw = () => {
    const box = $('#notifPageBox'); if (!box) return;
    const items = mergedNotifs();
    box.innerHTML = items.length ? `<div class="panel" style="padding:8px 22px">${items.map(notifItemHtml).join('')}</div>`
      : emptyBox(ar ? 'لا إشعارات بعد' : 'No notifications yet',
          ar ? 'تابع أعمالًا من صفحاتها وستظهر حلقاتها القادمة هنا.' : 'Follow anime and upcoming episodes will appear here.', 'bell');
    bindNotifItems(box, items);
  };
  draw();
  $('#notifAllPage').onclick = async () => { await markAllNotifsRead(); draw(); toast(ar ? 'عُلّمت كلها كمقروءة' : 'All marked read'); };
}

/* ---------- Public profile ---------- */
async function viewUser(app, username) {
  const ar = lang === 'ar';
  app.innerHTML = skeleton(4);
  let j;
  try { j = await api('/api/users/' + encodeURIComponent(username)); }
  catch (e) {
    defaultMeta();
    app.innerHTML = emptyBox(ar ? 'هذا المستخدم غير موجود' : 'User not found',
      ar ? 'تأكد من اسم المستخدم أو ارجع للرئيسية.' : 'Check the username.', 'user')
      + `<p style="text-align:center"><a class="btn sm" href="#/home">${t().navHome}</a></p>`;
    return;
  }
  const u = j.user || {};
  const isPrivate = !j.isOwner && u.privacy && u.privacy.publicProfile === false;
  setMeta((u.name || username) + ' | موساشي أنمي',
    u.bio || (ar ? `ملف ${u.name || username} على موساشي أنمي` : `${u.name || username} on Musashi Anime`),
    u.cover || u.avatar || BASE + '/hero-art.webp');
  const followBtn = j.isOwner
    ? `<a class="btn plain sm" href="#/profile?tab=settings">${icon('settings')} ${ar ? 'تعديل ملفي' : 'Edit my profile'}</a>`
    : `<button type="button" class="btn sm" id="followBtn" aria-pressed="${!!j.isFollowing}">
        ${icon(j.isFollowing ? 'check' : 'plus')} ${j.isFollowing ? (ar ? 'تتابعه' : 'Following') : (ar ? 'متابعة' : 'Follow')}</button>`;
  const head = `<section class="profile-hero">
    <div class="profile-cover">${u.cover ? `<img src="${esc(u.cover)}" alt="" decoding="async" referrerpolicy="no-referrer">` : '<img src="' + BASE + '/hero-art.webp" alt="" decoding="async">'}
      <div class="profile-cover-shade"></div></div>
    <div class="profile-head2">
      <span class="avatar-wrap">${avatarHtml(u, 'avatar big')}</span>
      <div style="min-width:0"><h1>${esc(u.name || username)}${teamBadge(u.role)}</h1>
        <p><span dir="ltr">@${esc(u.username || username)}</span></p>
        ${u.bio ? `<p class="profile-bio">${esc(u.bio)}</p>` : ''}
        <p class="profile-since">${ar ? 'انضم في' : 'Joined'} ${fmtDate(u.createdAt)}
          · <b id="followersCount">${fmtNum(u.followersCount)}</b> ${ar ? 'متابِع' : 'followers'}
          · <b>${fmtNum(u.followingCount)}</b> ${ar ? 'يتابع' : 'following'}</p></div>
      <span style="margin-inline-start:auto">${followBtn}</span>
    </div></section>`;
  if (isPrivate) {
    app.innerHTML = head + emptyBox(ar ? 'هذا الملف خاص' : 'This profile is private',
      ar ? 'صاحب الملف اختار إخفاء قوائمه وإحصائياته عن الزوار.' : 'The owner hides their lists and stats.', 'lock');
  } else {
    const st = j.stats;
    const statsBlock = st ? `<div class="lib-stats">
      <div class="stat hot"><b>${fmtNum(st.libraryCount)}</b><span>${t().statTotal}</span></div>
      <div class="stat"><b>${fmtNum(st.favorites)}</b><span>${t().statFav}</span></div>
      <div class="stat"><b>${fmtNum(st.watching)}</b><span>${t().stWatching}</span></div>
      <div class="stat"><b>${fmtNum(st.completed)}</b><span>${t().statDone}</span></div>
      <div class="stat"><b>${fmtNum(st.episodesWatched)}</b><span>${ar ? 'حلقة شاهدها' : 'Episodes watched'}</span></div>
      <div class="stat"><b>${num(st.avgRating) ? fmtScore(st.avgRating) : '—'}</b><span>${ar ? 'متوسط تقييمه / ' + fmtNum(5) : 'Avg rating / 5'}</span></div>
    </div>` : `<p class="hint" style="color:var(--muted);margin-top:20px">${icon('lock')} ${ar ? 'الإحصائيات مخفية من صاحب الملف.' : 'Stats hidden by the owner.'}</p>`;
    const listSections = j.lists ? [['favorites', t().fav], ['watching', t().stWatching], ['completed', t().stCompleted],
        ['planned', t().stPlanned], ['dropped', t().stDropped]]
      .filter(([k]) => arr(j.lists[k]).length)
      .map(([k, label]) => `<section class="section">${sectionHead(label)}
        <div class="grid">${arr(j.lists[k]).map(v => libCard(v.id, v, true)).join('')}</div></section>`).join('')
      : `<p class="hint" style="color:var(--muted);margin-top:20px">${icon('lock')} ${ar ? 'القوائم مخفية من صاحب الملف.' : 'Lists hidden by the owner.'}</p>`;
    const customBlock = arr(j.customLists).map(l => `<section class="section">
      ${sectionHead(l.name, null, [l.desc, fmtNum(arr(l.items).length) + ' ' + (ar ? 'عمل' : 'items'),
        l.privacy === 'private' ? (ar ? 'خاصة' : 'Private') : ''].filter(Boolean).join(' · '))}
      ${arr(l.items).length ? `<div class="grid">${arr(l.items).map(i => libCard(i.id,
        { title: i.title, cover: i.cover, status: '', rating: 0, fav: false, progress: 0, episodes: 0, genres: [] }, true)).join('')}</div>`
        : emptyBox(ar ? 'قائمة فارغة' : 'Empty list', '', 'list')}</section>`).join('');
    app.innerHTML = head + statsBlock + listSections + customBlock
      + (!listSections && !customBlock ? emptyBox(ar ? 'لا قوائم ظاهرة بعد' : 'No visible lists yet', '', 'heart') : '');
  }
  window.scrollTo({ top: 0 });
  const fb = $('#followBtn');
  if (fb) fb.onclick = async () => {
    if (!me) { toast(ar ? 'سجّل الدخول لمتابعة المستخدمين' : 'Log in to follow users'); location.hash = '#/login'; return; }
    fb.disabled = true;
    try {
      const r = await api(`/api/users/${encodeURIComponent(username)}/follow`, { method: 'POST', body: '{}' });
      j.isFollowing = !!r.following;
      fb.setAttribute('aria-pressed', String(j.isFollowing));
      fb.innerHTML = `${icon(j.isFollowing ? 'check' : 'plus')} ${j.isFollowing ? (ar ? 'تتابعه' : 'Following') : (ar ? 'متابعة' : 'Follow')}`;
      const fc = $('#followersCount'); if (fc && r.followersCount != null) fc.textContent = fmtNum(r.followersCount);
      toast(j.isFollowing ? (ar ? 'بدأت بمتابعته' : 'Following') : (ar ? 'ألغيت المتابعة' : 'Unfollowed'));
    } catch (e) { toast(e.message); }
    fb.disabled = false;
  };
  startCountdowns();
}

/* ---------- Sources / about ---------- */
const SOURCE_STATUS = {
  ok: ['يعمل', 'Working'], error: ['آخر محاولة فشلت', 'Last attempt failed'],
  unknown: ['لم يُستخدم بعد في هذه الجلسة', 'Not used yet this session'],
  disabled: ['معطّل', 'Disabled'], configured: ['مهيأ من المالك', 'Configured by owner']
};
const SOURCE_ROLE = {
  primary: ['المصدر الأساسي', 'Primary'], fallback: ['احتياطي', 'Fallback'],
  editorial: ['تحريري محلي', 'Local editorial'], 'optional-adapter': ['محوّل اختياري', 'Optional adapter']
};
function sourcesHtml(j) {
  const ar = lang === 'ar';
  const rows = arr(j?.sources).map(src => {
    const st = SOURCE_STATUS[src.status] || [src.status, src.status];
    const role = SOURCE_ROLE[src.role] || [src.role, src.role];
    const when = src.lastOkAt ? fmtDate(src.lastOkAt, true) : '';
    return `<article class="source-card">
      <div class="source-head"><strong dir="auto">${esc(src.name)}</strong>
        <span class="genre">${esc(ar ? role[0] : role[1])}</span>
        <span class="source-status st-${esc(src.status)}">${esc(ar ? st[0] : st[1])}</span></div>
      <p>${esc(ar ? src.noteAr : src.noteEn)}</p>
      ${src.count != null ? `<p class="source-meta">${ar ? 'منشور حاليًا' : 'Published now'}: ${fmtNum(src.count)}</p>` : ''}
      ${when ? `<p class="source-meta">${ar ? 'آخر نجاح' : 'Last success'}: ${esc(when)}</p>` : ''}
    </article>`;
  }).join('');
  const tr = j?.translation || {};
  const mail = j?.mail || {};
  const lastMail = mail.last || {};
  const mailSection = `<section class="panel" style="margin-top:22px">
      <h2>${icon('mail')} ${ar ? 'بريد التأكيد (SMTP)' : 'Verification email (SMTP)'}</h2>
      <p class="source-meta">${ar ? 'الحالة' : 'Status'}: <strong>${mail.configured
        ? (ar ? 'مهيأ على الخادم' : 'Configured on the server')
        : (ar ? 'غير مهيأ — أضف SMTP_HOST وSMTP_USER وSMTP_PASS في بيئة البوت الرئيسية وأعد التشغيل، فلن يصل أي رمز قبلها' : 'Not configured — set SMTP_HOST/USER/PASS in the main bot env and restart')}</strong>
        ${mail.host ? `· ${esc(mail.host)}:${Number(mail.port || 587)}${mail.secure ? ' (TLS)' : ''}` : ''}
        · ${ar ? 'آخر إرسال' : 'Last send'}: <strong>${lastMail.at
          ? `${lastMail.ok ? (ar ? 'نجح' : 'OK') : (ar ? 'فشل' : 'Failed')} (${esc(lastMail.stage || '')}${lastMail.code ? ' ' + esc(lastMail.code) : ''}) · ${fmtDate(lastMail.at, true)}`
          : (ar ? 'لا محاولة بعد' : 'No attempt yet')}</strong></p>
    </section>`;
  return `<div class="sources-grid">${rows}</div>${mailSection}
    <section class="panel" style="margin-top:22px">
      <h2>${icon('globe')} ${ar ? 'تعريب القصص' : 'Arabic synopses'}</h2>
      <p class="hint">${esc(ar ? tr.noteAr : tr.noteEn)}</p>
      <p class="source-meta">${ar ? 'حالة الترجمة' : 'Translation'}: <strong>${tr.configured
        ? (ar ? 'مهيأة وتعمل على الخادم' : 'Configured on the server')
        : (ar ? 'غير مهيأة بعد — أضف مفتاح الذكاء في بيئة البوت الرئيسية وأعد التشغيل' : 'Not configured yet')}</strong>
        · ${ar ? 'ترجمات محفوظة' : 'Cached translations'}: ${fmtNum(tr.cached || 0)}
        · ${ar ? 'تجاوزات يدوية' : 'Manual overrides'}: ${fmtNum(tr.overrides || 0)}</p>
    </section>`;
}
async function viewAbout(app) {
  const ar = lang === 'ar';
  app.innerHTML = `<div class="page-head"><h1>${ar ? 'حول موساشي أنمي' : 'About Musashi Anime'}</h1>
    <p>${ar ? 'حكاية بيتٍ عربي صُنع بحب لعشّاق الأنمي.' : 'The story of a home made with love for anime fans.'}</p></div>
    <section class="about-hero"><img src="${BASE}/hero-art.webp" alt=""><div class="about-hero-shade"></div>
      <div class="about-hero-text"><strong>موساشي <em>أنمي</em></strong>
      <p>${ar ? 'هنا تجتمع الأخبار والمقالات ومواسم الأنمي وجداول البث وأفضل الشخصيات، مع مكتبة شخصية تحفظ أعمالك وتتابع حلقاتك أينما كنت.' : 'News, articles, seasons, broadcast schedules and beloved characters, with a personal library that follows you everywhere.'}</p></div></section>
    <div class="about-grid">
      <article class="panel"><h2>${icon('news')} ${ar ? 'أخبار تليق بشغفك' : 'News worthy of your passion'}</h2>
        <p>${ar ? 'نكتب ونحرّر أخبار الأنمي والمقالات والتحليلات بروح عربية قريبة منك، ونرتّبها لك بحسب ما يهمك: مواسم جديدة، أفلام، استوديوهات، ومانغا.' : 'We write and edit anime news, articles and analysis, organised around what matters to you.'}</p></article>
      <article class="panel"><h2>${icon('heart')} ${ar ? 'مكتبتك، ذوقك، حكايتك' : 'Your library, your taste'}</h2>
        <p>${ar ? 'تابع أعمالك، قيّمها، رتّب قوائمك، وشارك ملفك مع أصدقائك. كل عمل وشخصية وخبر هنا قابل للدخول والاكتشاف.' : 'Follow titles, rate them, build lists and share your profile. Every title, character and story here opens for discovery.'}</p></article>
      <article class="panel"><h2>${icon('spark')} ${ar ? 'فريق موساشي' : 'The Musashi team'}</h2>
        <p>${ar ? 'خلف هذا المكان فريق صغير يعشق الأنمي مثلك، يعمل ليصلك المحتوى جميلًا وواضحًا وبالعربية.' : 'Behind this place is a small team who love anime like you do.'}</p>
        <p style="margin-top:14px"><a class="btn sm" href="#/team">${icon('user')} ${ar ? 'تعرّف على الفريق' : 'Meet the team'}</a></p></article>
      <article class="panel"><h2>${icon('book')} ${ar ? 'حقوق المحتوى' : 'Content rights'}</h2>
        <p>${ar ? 'المحتوى التحريري من أخبار ومقالات بحقوق موساشي. أسماء الأعمال وصورها وعناوينها ملك لأصحابها، وتُعرض هنا للتعريف والمتابعة.' : 'Editorial content belongs to Musashi. Titles and artwork belong to their owners and are shown for discovery.'}</p></article>
    </div>`;
}
/* ---------- Legal pages (privacy / terms / copyright) ---------- */
const LEGAL_EMAIL = 'musashiwebsite.com@gmail.com';
const legalMail = `<a class="legal-mail" href="mailto:${LEGAL_EMAIL}" dir="ltr">${LEGAL_EMAIL}</a>`;
const LEGAL_PAGES = {
  privacy: {
    title: 'سياسة الخصوصية',
    sub: 'وش نجمع عنك، وليش، ووش حقوقك — بكلام واضح وبدون تعقيد.',
    sections: [
      ['من نحن', `<p>موساشي مشروع فردي يُدار من اليمن، والمشغّل هو أحمد (موساشي). تشمل هذه السياسة موقع موساشي أنمي وبقية خدمات موساشي المرتبطة به، مثل موقع المانجا وبوت واتساب. لأي سؤال عن خصوصيتك راسلنا على ${legalMail}</p>`],
      ['وش نجمع', `<ul>
        <li><strong>حسابك:</strong> الاسم، واسم المستخدم إن اخترته، والبريد الإلكتروني، وكلمة مرور محفوظة بصورة مشفرة لا نراها ولا نحفظها كنص واضح، ونبذتك وصورة ملفك وغلافك إن رفعتها. وفي موقع المانجا قد نطلب تاريخ الميلاد والجنس للتحقق من الحد الأدنى للعمر.</li>
        <li><strong>نشاطك داخل الخدمة:</strong> مكتبتك وقوائمك وتقييماتك وتعليقاتك وتقدمك في القراءة والمشاهدة وإحصائياتك ومن تتابعهم.</li>
        <li><strong>بوت واتساب:</strong> رقم هاتفك واسمك المعروض وصورة ملفك كما تظهر في واتساب، ورسائلك وأوامرك الموجهة للبوت، ورصيدك من المون وسجل عملياتك داخل البوت. رقمك لا يُعرض للمستخدمين الآخرين؛ يظهر اسمك وصورتك فقط في قوائم مثل «التوب».</li>
        <li><strong>على جهازك:</strong> كوكيز جلسة تبقيك مسجلًا دخولك، وتخزين محلي لإعداداتك وتفضيلاتك. الفصول التي تحفظها للقراءة دون اتصال تبقى على جهازك ولا تُرفع عندنا.</li>
        <li><strong>سجلات أساسية:</strong> معلومات محدودة تساعدنا على حماية الخدمة وإصلاح الأعطال ومنع الإساءة.</li></ul>`],
      ['ليش نستخدمها', `<p>لتشغيل حسابك ومزامنة مكتبتك وقوائمك بين أجهزتك، وإرسال رسائل الحساب الضرورية مثل استرداد كلمة المرور، وإيصال الإشعارات التي فعّلتها بنفسك، ومنع الإساءة والتلاعب، وتحسين الخدمة. رسائل الحساب الأساسية لا يمكن إيقافها ما دام عندك حساب، أما الإشعارات الاختيارية فتتحكم فيها من إعداداتك أو من جهازك.</p>`],
      ['وش ما نسويه', `<p>ما نبيع بياناتك، وما نستخدمها للإعلانات، وما نقرأ محادثاتك الخاصة في واتساب خارج ما ترسله للبوت مباشرة.</p>`],
      ['ملفك العام', `<p>إذا عيّنت اسم مستخدم صار لك ملف عام. تقدر من إعدادات الخصوصية في ملفك تتحكم في ظهور ملفك وقوائمك وإحصائياتك للزوار. بريدك الإلكتروني لا يظهر في ملفك العام.</p>`],
      ['المشاركة', `<p>بياناتك محفوظة عند مزوّد الاستضافة الذي يشغّل خدمتنا، ونستخدم مزوّد بريد لإرسال رسائل الحساب. نعرض معلومات الأعمال والشخصيات (أسماء وصور وصفية) من خدمات بيانات خارجية، دون أن نرسل لها بياناتك الشخصية. وقد نكشف بيانات إذا ألزمنا بذلك قانون أو جهة مختصة.</p>`],
      ['حقوقك وحذف الحساب', `<p>تقدر تعدّل بياناتك من ملفك في أي وقت. وحذف حساب الأنمي متاح من: ملفي ← الإعدادات ← حذف الحساب، ويحذف ملفك وقوائمك وتعليقاتك عندنا، وقد تبقى نسخ احتياطية لفترة قصيرة ثم تُمحى. الحذف نهائي ولا يمكن التراجع عنه. ولطلب نسخة من بياناتك أو حذف بيانات أخرى مرتبطة بك، راسلنا من بريد حسابك على ${legalMail}</p>`],
      ['العمر', `<p>الخدمة لمن عمره 13 سنة فأكثر. إن علمنا بوجود حساب لقاصر دون ذلك حذفناه.</p>`],
      ['الأمان', `<p>كلمات المرور مشفرة والجلسات محمية، لكن لا يوجد نظام آمن بالكامل. استخدم كلمة مرور قوية لا تكررها في مكان آخر، ولا تشاركها مع أحد.</p>`],
      ['التغييرات', `<p>أي تعديل جوهري على هذه السياسة نعلنه داخل الخدمة قبل سريانه، واستمرارك في الاستخدام بعدها يعني قبولك له.</p>`],
    ],
  },
  terms: {
    title: 'شروط الاستخدام',
    sub: 'قواعد استخدام موساشي أنمي وبقية خدمات موساشي، بما فيها المجتمع والمون والغاتشا.',
    sections: [
      ['قبول الشروط', `<p>باستخدامك موساشي — الموقع أو التطبيق أو البوت — فأنت توافق على هذه الشروط وعلى <a href="#/privacy">سياسة الخصوصية</a>. المشغّل: أحمد (موساشي)، مشروع فردي يُدار من اليمن. للتواصل: ${legalMail}</p>`],
      ['1. الخدمة', `<p>موساشي منصة عربية لمتابعة الأنمي والمانجا وأخبارها، وبوت واتساب ترفيهي فيه ألعاب وبنك افتراضي. الخدمة مجانية حاليًا، وقد تتغير ميزاتها أو تتوقف مؤقتًا أو نهائيًا، ونسعى لإعلان التغييرات الكبيرة داخل الخدمة.</p>`],
      ['2. الحساب والعمر', `<p>الخدمة لمن عمره 13 سنة فأكثر. بيانات حسابك يجب أن تكون صحيحة، وحسابك وكلمة مرورك مسؤوليتك. يحق لنا تعليق أو حذف أي حساب يخالف هذه الشروط أو يسيء للخدمة أو للمستخدمين. تقدر تحذف حسابك بنفسك من: ملفي ← الإعدادات ← حذف الحساب.</p>`],
      ['3. المحتوى والحقوق', `<p>المحتوى التحريري من أخبار ومقالات وتصميم بحقوق موساشي. أسماء الأعمال وشخصياتها وصورها ملك لأصحابها الأصليين، وتُعرض هنا للتعريف والمتابعة فقط. أعمال المانجا المعروضة للقراءة هي ما نملك حق عرضه أو حصلنا على إذن به، وأسماء المصادر الخارجية وروابطها للتعريف بحالتها فقط ولا نستضيف محتواها. وإن رأيت محتوى ينتهك حقك فراجع صفحة <a href="#/copyright">إبلاغ حقوق النشر</a>.</p>`],
      ['4. الترجمة الآلية', `<p>بعض قصص الأعمال ووصف الشخصيات مترجمة آليًا لتصلك بالعربية بسرعة. قد لا تكون الترجمة دقيقة تمامًا، وقد تختلف عن النص الأصلي، فلا تعتمد عليها وحدها في أي قرار مهم.</p>`],
      ['5. محتواك أنت', `<p>تعليقاتك وصورك وملفك مسؤوليتك، وبنشرها تمنحنا حق عرضها داخل الخدمة. ممنوع نشر محتوى مسيء أو مخالف للقانون، أو انتحال شخصية غيرك، أو السبام والإعلانات، أو بيانات غيرك الشخصية، أو محتوى تنتهك به حقوق غيرك.</p>`],
      ['6. قواعد المجتمع', `<p>احترم غيرك. ممنوع السب والتحرش والتمييز، والسبام والإعلانات، وحرق الأحداث دون تنبيه، ونشر البيانات الشخصية، والمحتوى المخالف للقانون أو لحقوق غيرك. قد نحذف المحتوى المخالف أو نحظر الحساب دون إشعار مسبق عند المخالفة، وقرار الإدارة نهائي داخل الخدمة. للإبلاغ عن تعليق استخدم زر الإبلاغ بجانبه، أو راسلنا على ${legalMail}</p>`],
      ['7. الممنوع تقنيًا', `<p>ممنوع محاولة اختراق الخدمة أو تجاوز صلاحياتها، والتلاعب بالأرصدة أو النتائج أو التصنيفات، والأتمتة المسيئة وجمع المحتوى آليًا بشكل يضر بالخدمة، واستغلال أي ثغرة بدل الإبلاغ عنها عبر ${legalMail}</p>`],
      ['8. المون والغاتشا', `<p>«المون» عملة افتراضية داخل البوت فقط، <strong>ليس لها أي قيمة مالية، ولا تُشترى ولا تُباع ولا تُستبدل بمال أو جوائز حقيقية</strong>. قد تُعدّل الأرصدة أو قواعد كسب المون أو تُصفّر عند إصلاح خلل أو إعادة موازنة اللعبة. الغاتشا والألعاب ترفيهية ونتائجها احتمالية، والنسب المعروضة داخل اللعبة هي المرجع، ولا يوجد ضمان لنتيجة معينة مهما كررت المحاولة.</p>`],
      ['9. البوت وواتساب', `<p>البوت يعمل عبر واتساب ويخضع لشروط واتساب أيضًا، وقد يتوقف أو يتغير بحسبها. رسائلك وأوامرك للبوت تُعالج لتنفيذ طلبك وحفظ تقدمك ورصيدك.</p>`],
      ['10. إخلاء المسؤولية', `<p>الخدمة مقدّمة «كما هي» دون ضمانات. لا نتحمل مسؤولية الانقطاع أو فقدان البيانات أو أي أضرار ناتجة عن الاستخدام، وذلك بحدود ما يسمح به القانون. الروابط الخارجية لا نتحكم بمحتواها ولا نتحمل مسؤوليته.</p>`],
      ['11. القانون والتعديل', `<p>تخضع هذه الشروط لقوانين اليمن، وأي نزاع نسعى لحله وديًا أولًا عبر التواصل معنا. قد نحدّث الشروط من وقت لآخر، ونعلن التغييرات الجوهرية داخل الخدمة قبل سريانها.</p>`],
    ],
  },
  copyright: {
    title: 'إبلاغ حقوق النشر',
    sub: 'إن كنت صاحب حق وترى محتوى عندنا ينتهك حقك، هنا طريقة الإبلاغ.',
    sections: [
      ['نحترم حقوق الملكية', `<p>المحتوى التحريري في موساشي من أخبار ومقالات وتصميم بحقوق موساشي، وأسماء الأعمال وشخصياتها وصورها ملك لأصحابها الأصليين وتُعرض للتعريف والمتابعة فقط. إن كنت صاحب حق أو مخوّلًا عنه وترى محتوى في موساشي ينتهك حقك، أبلغنا وسنراجع بلاغك بجدية.</p>`],
      ['وش ترسل في البلاغ', `<p>أرسل بلاغك إلى ${legalMail} وضمّنه:</p><ul>
        <li>اسمك وبيانات تواصلك.</li>
        <li>وصف العمل صاحب الحق الذي تدّعي انتهاكه.</li>
        <li>رابط المحتوى المخالف عندنا، أو وصف دقيق لمكانه إن تعذّر الرابط.</li>
        <li>إقرارًا بأنك صاحب الحق أو مخوّل عنه، وأن المعلومات الواردة في بلاغك صحيحة.</li></ul>`],
      ['وش نسوي بعد البلاغ', `<p>نراجع البلاغات الجدية، ونزيل المحتوى المخالف أو نعطّل الوصول إليه عند ثبوت الانتهاك. ونعلّق أو نحظر حسابات المستخدمين الذين يكررون نشر محتوى منتهك لحقوق غيرهم.</p>`],
      ['محتوى المستخدمين', `<p>التعليقات والصور التي ينشرها المستخدمون مسؤوليتهم، ولا تعبّر عن موساشي. إن انتهك محتوى مستخدم حقك فأبلغنا بنفس الطريقة أعلاه مع رابط المحتوى.</p>`],
      ['البلاغات الكاذبة', `<p>قد تعرّض البلاغات الكاذبة أو المضللة صاحبها للمسؤولية. تأكد من حقك ومن مكان المحتوى قبل الإرسال.</p>`],
      ['التواصل', `<p>لبلاغات الحقوق وأي استفسار عنها راسلنا على ${legalMail} — المشغّل: أحمد (موساشي)، اليمن.</p>`],
    ],
  },
};
function viewLegal(app, kind) {
  const page = LEGAL_PAGES[kind] || LEGAL_PAGES.privacy;
  const tabs = [['privacy', 'سياسة الخصوصية'], ['terms', 'شروط الاستخدام'], ['copyright', 'إبلاغ حقوق النشر']];
  setMeta(page.title + ' | موساشي أنمي', page.sub, BASE + '/hero-art.webp');
  app.innerHTML = `<article class="legal" dir="rtl">
    <div class="page-head legal-head"><h1>${page.title}</h1><p>${page.sub}</p>
      <p class="legal-meta">المشغّل: أحمد (موساشي) · اليمن · تاريخ السريان وآخر تحديث: 18 ديسمبر 2026</p></div>
    <nav class="legal-tabs" aria-label="الصفحات القانونية">${tabs.map(([k, label]) =>
      `<a href="#/${k}" class="${k === kind ? 'on' : ''}" ${k === kind ? 'aria-current="page"' : ''}>${label}</a>`).join('')}</nav>
    <div class="legal-body panel">${page.sections.map(([h, body]) =>
      `<section class="legal-sec"><h2>${h}</h2>${body}</section>`).join('')}
      <p class="legal-contact">للتواصل: ${legalMail}</p>
    </div></article>`;
  window.scrollTo({ top: 0 });
}
async function viewCharacters(app, p) {
  const ar = lang === 'ar';
  const q = p.get('q') || '';
  app.innerHTML = `<div class="page-head spotlight"><h1>${ar ? 'أفضل الشخصيات' : 'Top characters'}</h1>
    <p>${ar ? 'شخصيات أحبّها الجمهور. اضغط أي شخصية لفتح صفحتها.' : 'Characters loved by fans worldwide — open any character for their page, works and voice actors.'}</p></div>
    <form class="char-search" id="charSearch"><input name="q" value="${esc(q)}" placeholder="${ar ? 'ابحث عن شخصية…' : 'Search a character…'}" aria-label="${ar ? 'ابحث عن شخصية' : 'Search a character'}">
    <button class="btn sm" type="submit">${icon('search')} ${ar ? 'بحث' : 'Search'}</button></form>
    <div id="charResults">${skeletonLines()}</div>`;
  $('#charSearch').onsubmit = e => { e.preventDefault();
    const v = new FormData(e.currentTarget).get('q').toString().trim();
    location.hash = '#/characters' + (v ? '?q=' + encodeURIComponent(v) : ''); };
  try {
    const j = await api('/api/characters' + (q ? '?q=' + encodeURIComponent(q) : ''));
    const items = arr(j.items);
    const box = $('#charResults'); if (!box) return;
    box.innerHTML = items.length
      ? `<div class="people-grid char-grid">${items.map((c, i) => personHtml(c,
          [!q ? fmtNum(i + 1) : '', c.favourites ? `${fmtNum(c.favourites)} ${ar ? 'معجب' : 'fans'}` : ''].filter(Boolean).join(' · '))).join('')}</div>`
      : emptyBox(ar ? 'لا شخصيات بهذا الاسم' : 'No characters found', ar ? 'جرّب اسمًا آخر أو تصفّح الأفضل.' : 'Try another name.', 'spark')
        + `<p style="text-align:center"><a class="btn sm" href="#/characters">${ar ? 'أفضل الشخصيات' : 'Top characters'}</a></p>`;
  } catch (e) { const box = $('#charResults'); if (box) box.innerHTML = errorBox(e); }
}
async function viewCharacter(app, id) {
  const ar = lang === 'ar';
  app.innerHTML = skeletonLines();
  try {
    const j = await api('/api/character/' + encodeURIComponent(id));
    const c = j.item || {};
    const desc = cleanDescText(ar ? (c.descriptionAr || '') : (c.description || ''));
    const media = arr(c.media);
    remember(media.filter(m => m.id).map(m => ({ id: m.id, title: m.title, cover: m.cover, format: m.format, status: m.status, score: m.score })));
    app.innerHTML = `<section class="char-hero">
      <div class="char-photo">${c.image ? `<img src="${esc(c.image)}" alt="" decoding="async" referrerpolicy="no-referrer">` : `<span class="ph">${icon('user')}</span>`}</div>
      <div style="min-width:0"><span class="hero-kicker">${icon('spark')} ${ar ? 'شخصية' : 'Character'}</span>
        <h1 dir="auto">${esc(c.name)}</h1>
        ${c.native ? `<p class="char-native" dir="auto">${esc(c.native)}</p>` : ''}
        ${arr(c.alternative).length ? `<p class="char-alt" dir="auto">${arr(c.alternative).slice(0, 4).map(esc).join(' · ')}</p>` : ''}
        ${c.favourites ? `<p class="fav-count big">${icon('heart')} ${fmtNum(c.favourites)} ${ar ? 'معجب حول العالم' : 'fans worldwide'}</p>` : ''}
        <p style="margin-top:16px"><a class="btn ghost sm" href="#/characters">${ar ? 'كل الشخصيات' : 'All characters'}</a></p>
      </div></section>
      ${desc ? `<h2>${ar ? 'عن الشخصية' : 'About'}</h2><p class="story" id="charStory" dir="auto">${esc(desc)}</p>`
             : (ar && c.description ? `<h2>عن الشخصية</h2><p class="story story-missing" id="charStory" dir="auto">${esc(cleanDescText(c.description))}</p><p class="hint story-wait">وصف الشخصية بالعربية يجهّز الآن، وسيظهر هنا قريبًا.</p>` : '')}
      ${media.length ? `<h2>${ar ? 'أعمالها' : 'Works'}</h2><div class="grid">${media.map(m => m.id
        ? card({ id: m.id, title: m.title, cover: m.cover, format: m.format, status: m.status, score: m.score, genres: [] })
        : `<a class="card" href="#/browse?q=${encodeURIComponent(m.title || '')}"><div class="card-poster">${imgTag(m.cover, m.title)}</div><h3 dir="auto">${esc(m.title)}</h3>
           <div class="card-sub"><span>${esc(formatLabel(m.format))}</span>${m.role ? `<span>${esc(roleLabel(m.role))}</span>` : ''}</div></a>`).join('')}</div>` : ''}
      ${arr(c.voiceActors).length ? `<h2>${ar ? 'المؤدّون' : 'Voice actors'}</h2>
        <div class="people-grid">${arr(c.voiceActors).map(v => personHtml(v, ar ? 'مؤدّي صوت' : 'Voice actor')).join('')}</div>` : ''}`;
    window.scrollTo({ top: 0 });
    setMeta(c.name + ' | موساشي أنمي', (desc || c.name).slice(0, 200), c.image || BASE + '/hero-art.webp');
    track('character', c.id);
    if (ar && c.description && !c.descriptionAr) {
      api('/api/sources').then(src => {
        if (Number(src?.translation?.quotaRetryAt) > Date.now()) {
          const wait = document.querySelector('.story-wait');
          if (wait) wait.textContent = 'تعذّر تجهيز العربية الآن، والنص الأصلي ظاهر أعلاه.';
        }
      }).catch(() => {});
      pollPersonArabic('/api/character/' + encodeURIComponent(c.id || id), '#charStory');
    }
  } catch (e) { app.innerHTML = errorBox(e); }
}
async function viewStaff(app, id) {
  const ar = lang === 'ar';
  app.innerHTML = skeletonLines();
  try {
    const j = await api('/api/staff/' + encodeURIComponent(id));
    const c = j.item || {};
    const desc = cleanDescText(ar ? (c.descriptionAr || '') : (c.description || ''));
    const media = arr(c.media);
    remember(media.filter(m => m.id).map(m => ({ id: m.id, title: m.title, cover: m.cover, format: m.format, status: m.status, score: m.score })));
    app.innerHTML = `<section class="char-hero">
      <div class="char-photo">${c.image ? `<img src="${esc(c.image)}" alt="" decoding="async" referrerpolicy="no-referrer">` : `<span class="ph">${icon('user')}</span>`}</div>
      <div style="min-width:0"><span class="hero-kicker">${icon('spark')} ${ar ? 'مؤدّي صوت / طاقم عمل' : 'Voice actor / staff'}</span>
        <h1 dir="auto">${esc(c.name)}</h1>
        ${c.native ? `<p class="char-native" dir="auto">${esc(c.native)}</p>` : ''}
        ${arr(c.occupations).length ? `<p class="char-alt">${arr(c.occupations).map(o => esc(roleLabel(o))).join(' · ')}</p>` : ''}
        ${c.favourites ? `<p class="fav-count big">${icon('heart')} ${fmtNum(c.favourites)} ${ar ? 'معجب حول العالم' : 'fans worldwide'}</p>` : ''}
      </div></section>
      ${desc ? `<h2>${ar ? 'نبذة' : 'About'}</h2><p class="story" id="staffStory" dir="auto">${esc(desc)}</p>`
             : (ar && c.description ? `<h2>نبذة</h2><p class="story story-missing" id="staffStory" dir="auto">${esc(cleanDescText(c.description))}</p><p class="hint story-wait">النبذة بالعربية تجهّز الآن، وستظهر هنا قريبًا.</p>` : '')}
      ${arr(c.characters).length ? `<h2>${ar ? 'شخصيات أدّاها' : 'Characters voiced'}</h2>
        <div class="people-grid">${arr(c.characters).map(ch => personHtml(ch, roleLabel(ch.role))).join('')}</div>` : ''}
      ${media.length ? `<h2>${ar ? 'أعماله' : 'Works'}</h2><div class="grid">${media.map(m => m.id
        ? card({ id: m.id, title: m.title, cover: m.cover, format: m.format, status: m.status, score: m.score, genres: [] })
        : `<a class="card" href="#/browse?q=${encodeURIComponent(m.title || '')}"><div class="card-poster">${imgTag(m.cover, m.title)}</div><h3 dir="auto">${esc(m.title)}</h3>
           <div class="card-sub"><span>${esc(formatLabel(m.format))}</span>${m.role ? `<span>${esc(roleLabel(m.role))}</span>` : ''}</div></a>`).join('')}</div>` : ''}`;
    window.scrollTo({ top: 0 });
    setMeta(c.name + ' | موساشي أنمي', (desc || c.name).slice(0, 200), c.image || BASE + '/hero-art.webp');
    track('staff', c.id);
    if (ar && c.description && !c.descriptionAr) {
      api('/api/sources').then(src => {
        if (Number(src?.translation?.quotaRetryAt) > Date.now()) {
          const wait = document.querySelector('.story-wait');
          if (wait) wait.textContent = 'تعذّر تجهيز العربية الآن، والنص الأصلي ظاهر أعلاه.';
        }
      }).catch(() => {});
      pollPersonArabic('/api/staff/' + encodeURIComponent(c.id || id), '#staffStory');
    }
  } catch (e) { app.innerHTML = errorBox(e); }
}
const ROLE_LABEL = r => lang === 'ar'
  ? ({ admin: 'مشرف عام', editor: 'محرر', member: 'عضو' }[r] || 'عضو')
  : ({ admin: 'Admin', editor: 'Editor', member: 'Member' }[r] || 'Member');
const canPublishUi = () => !!me && ['editor', 'admin'].includes(me.role);
async function viewPublish(app) {
  const ar = lang === 'ar';
  if (!me && !meLoaded) { app.innerHTML = skeletonLines(); return; }
  if (!me) { location.hash = '#/login'; return; }
  if (!canPublishUi()) {
    app.innerHTML = `<div class="page-head"><h1>${ar ? 'النشر في موساشي أنمي' : 'Publishing'}</h1></div>
      <section class="panel"><h2>${ar ? 'النشر للمحرّرين' : 'Editors publish here'}</h2>
      <p class="hint">${ar ? 'حسابك الحالي عضو. إذا تريد تنشر أخبارًا، اطلب من المشرف العام يعيّنك «محرر» من صفحة الفريق أو إدارة المستخدمين، وبعدها يظهر لك زر «انشر خبر» هنا وفي ملفك.'
        : 'Your account is a member. Ask the admin to make you an editor, then the Publish button appears.'}</p>
      <p><a class="btn" href="#/team">${ar ? 'شوف فريق موساشي' : 'See the team'}</a></p></section>`;
    return;
  }
  const cats = [['general', ar ? 'عام' : 'General'], ['season', ar ? 'مواسم جديدة' : 'New seasons'],
    ['official', ar ? 'رسمي' : 'Official'], ['delay', ar ? 'تأجيل' : 'Delays'],
    ['movie', ar ? 'أفلام' : 'Movies'], ['studio', ar ? 'استوديوهات' : 'Studios'],
    ['manga', ar ? 'مانغا' : 'Manga'], ['breaking', ar ? 'عاجل' : 'Breaking']];
  app.innerHTML = `<div class="page-head"><h1>${ar ? 'انشر خبر' : 'Publish news'}</h1>
    <p>${ar ? `أهلًا ${esc(me.name)} (${ROLE_LABEL(me.role)}). اكتب الخبر، اختر صورته وتصنيفه، وانشره أو احفظه مسودة أو جدولْه — يظهر باسمك وصورتك.`
      : 'Write, add an image and category, then publish, draft or schedule.'}</p></div>
    <section class="panel"><form class="form" id="publishForm">
      <label>${ar ? 'عنوان الخبر' : 'Title'}<input name="title" required maxlength="300" placeholder="${ar ? 'عنوان واضح يجذب القارئ' : 'Clear title'}"></label>
      <label>${ar ? 'صورة غلاف الخبر (من جهازك)' : 'Cover image (from device)'}<input type="file" id="publishImage" accept="image/*"></label>
      <label>${ar ? 'أو رابط صورة الغلاف' : 'Or cover image URL'}<input type="url" id="publishImageUrl" dir="ltr" placeholder="https://…" style="text-align:start"></label>
      <input type="hidden" name="image" value="">
      <div id="publishPreview"></div>
      <label>${ar ? 'الأنمي المرتبط بالخبر (اختياري)' : 'Linked anime (optional)'}
        <input type="search" id="animePickQ" placeholder="${ar ? 'ابحث عن الأنمي واختره…' : 'Search anime…'}"></label>
      <p class="hint">${ar ? 'الربط اختياري تمامًا: اربط الخبر بأنمي إذا حبيت، أو اتركه فاضي وانشر عادي.' : 'Linking is fully optional: link an anime or leave it empty and publish as usual.'}</p>
      <div id="animePickResults"></div><div id="animePickSelected"></div>
      <input type="hidden" name="animeId" value=""><input type="hidden" name="animeTitle" value=""><input type="hidden" name="animeCover" value="">
      <label>${ar ? 'التصنيف' : 'Category'}<select name="category">${cats.map(([v, l]) => `<option value="${v}">${l}</option>`).join('')}</select></label>
      <label>${ar ? 'النوع' : 'Type'}<select name="type"><option value="news">${ar ? 'خبر' : 'News'}</option><option value="article">${ar ? 'مقال' : 'Article'}</option></select></label>
      <label>${ar ? 'ملخص قصير' : 'Summary'}<textarea name="summary" rows="2" maxlength="600"></textarea></label>
      <div class="editor-tools">
        <button type="button" class="btn plain sm" id="insertLinkBtn">${icon('link')} ${ar ? 'إدراج رابط' : 'Insert link'}</button>
        <button type="button" class="btn plain sm" id="insertImageBtn">${icon('image')} ${ar ? 'إدراج صورة داخل النص' : 'Insert image'}</button>
        <input type="file" id="bodyImageFile" accept="image/*" hidden>
        <span class="hint">${ar ? 'اكتب @ لذكر مستخدم، و# لهاشتاغ داخل النص' : 'Type @ to mention, # for hashtag'}</span>
      </div>
      <label>${ar ? 'نص الخبر' : 'Body'}<textarea name="body" id="publishBody" rows="9" required maxlength="20000"></textarea></label>
      <div id="mentionBox"></div>
      <label>${ar ? 'هاشتاغات (اكتب واضغط Enter)' : 'Hashtags (Enter to add)'}
        <input type="text" id="tagInput" placeholder="${ar ? 'مثال: موسم_جديد' : 'e.g. new_season'}"></label>
      <div id="tagChips" class="tag-chips"></div>
      <label>${ar ? 'رابط المصدر (اختياري)' : 'Source link (optional)'}
        <input type="url" name="sourceUrl" dir="ltr" placeholder="https://…" style="text-align:start"></label>
      <fieldset class="timing-box"><legend>${ar ? 'متى يُنشر؟' : 'When to publish?'}</legend>
        <label><input type="radio" name="timing" value="now" checked> ${ar ? 'انشر الآن' : 'Publish now'}</label>
        <label><input type="radio" name="timing" value="draft"> ${ar ? 'احفظ مسودة' : 'Save draft'}</label>
        <label><input type="radio" name="timing" value="schedule"> ${ar ? 'جدول لوقت محدد' : 'Schedule'}</label>
        <label id="scheduleWrap" hidden>${ar ? 'تاريخ ووقت النشر' : 'Publish date & time'}
          <input type="datetime-local" name="publishAt"></label>
      </fieldset>
      <div><button type="button" class="btn plain" id="previewBtn">${icon('eye')} ${ar ? 'معاينة قبل النشر' : 'Preview'}</button></div>
      <div id="publishLivePreview"></div>
      <p class="form-err" id="publishErr" hidden></p>
      <div style="display:flex;gap:10px;flex-wrap:wrap"><button class="btn" type="submit" id="publishSubmit">${icon('send')} ${ar ? 'انشر' : 'Publish'}</button>
      <a class="btn plain" href="#/news">${ar ? 'شوف الأخبار' : 'See news'}</a></div>
    </form></section>
    <section class="panel" style="margin-top:20px"><h2>${ar ? 'أخباري' : 'My news'}</h2><div id="myNews">${skeletonLines()}</div></section>`;
  window.scrollTo({ top: 0 });
  const form = $('#publishForm');
  $('#publishImage').onchange = async e => {
    const f = e.target.files[0]; if (!f) return;
    try {
      const dataUrl = await cropImageFile(f, 1200, 675);
      const j = await api('/api/media/upload', { method: 'POST', body: JSON.stringify({ dataUrl, name: f.name }) });
      form.image.value = j.item.url;
      $('#publishPreview').innerHTML = `<img src="${esc(j.item.url)}" alt="" decoding="async" referrerpolicy="no-referrer" style="width:100%;border-radius:16px">`;
      toast(ar ? 'تم رفع الصورة' : 'Image uploaded');
    } catch (ex) { toast(ex.message); }
  };
  const bodyEl = $('#publishBody');
  const insertAtCursor = text => {
    const start = bodyEl.selectionStart ?? bodyEl.value.length;
    bodyEl.value = bodyEl.value.slice(0, start) + text + bodyEl.value.slice(bodyEl.selectionEnd ?? start);
    bodyEl.focus();
    bodyEl.selectionStart = bodyEl.selectionEnd = start + text.length;
  };
  $('#publishImageUrl').oninput = e => {
    const url = e.target.value.trim();
    form.image.value = url;
    $('#publishPreview').innerHTML = /^https:\/\//.test(url)
      ? `<img src="${esc(url)}" alt="" style="width:100%;border-radius:16px" decoding="async" referrerpolicy="no-referrer">` : '';
  };
  $('#insertLinkBtn').onclick = () => {
    const label = prompt(ar ? 'نص الرابط:' : 'Link text:'); if (!label) return;
    const url = prompt(ar ? 'الرابط (يبدأ بـ https://):' : 'URL (https://):'); if (!url) return;
    if (!/^https:\/\/[^\s)]+$/.test(url.trim())) { toast(ar ? 'الرابط لازم يبدأ بـ https://' : 'URL must start with https://'); return; }
    insertAtCursor(`[${label.trim()}](${url.trim()})`);
  };
  $('#insertImageBtn').onclick = () => $('#bodyImageFile').click();
  $('#bodyImageFile').onchange = async e => {
    const f = e.target.files[0]; if (!f) return;
    try {
      const dataUrl = await cropImageFile(f, 1200, 900);
      const j = await api('/api/media/upload', { method: 'POST', body: JSON.stringify({ dataUrl, name: f.name }) });
      insertAtCursor(`\n\n![${ar ? 'صورة' : 'image'}](${j.item.url})\n\n`);
      toast(ar ? 'أُدرجت الصورة داخل النص' : 'Image inserted');
    } catch (ex) { toast(ex.message); }
    e.target.value = '';
  };
  // hashtags chips
  const tags = [];
  const drawTags = () => {
    $('#tagChips').innerHTML = tags.map((tag, i) =>
      `<span class="chip on">#${esc(tag)} <button type="button" data-tag-del="${i}" aria-label="${ar ? 'حذف' : 'Remove'}">×</button></span>`).join('');
    document.querySelectorAll('[data-tag-del]').forEach(b => b.onclick = () => { tags.splice(Number(b.dataset.tagDel), 1); drawTags(); });
  };
  $('#tagInput').addEventListener('keydown', e => {
    if (e.key !== 'Enter' && e.key !== ',') return;
    e.preventDefault();
    const tag = e.target.value.trim().replace(/^#+/, '').replace(/\s+/g, '_').slice(0, 40);
    if (tag && !tags.includes(tag) && tags.length < 12) tags.push(tag);
    e.target.value = ''; drawTags();
  });
  // linked anime picker
  let pickDeb;
  $('#animePickQ').addEventListener('input', e => {
    clearTimeout(pickDeb);
    const q = e.target.value.trim();
    if (q.length < 2) { $('#animePickResults').innerHTML = ''; return; }
    pickDeb = setTimeout(async () => {
      try {
        const j = await api('/api/search?q=' + encodeURIComponent(q));
        const items = normList(j.items).slice(0, 6);
        $('#animePickResults').innerHTML = items.map(a =>
          `<button type="button" class="pick-row" data-pick="${esc(a.id)}">${imgTag(a.cover, a.id)}
            <span dir="auto">${esc(titleOf(a))}</span></button>`).join('')
          || `<p class="hint">${ar ? 'لا نتائج' : 'No results'}</p>`;
        document.querySelectorAll('[data-pick]').forEach(b => b.onclick = () => {
          const a = items.find(x => String(x.id) === b.dataset.pick); if (!a) return;
          form.animeId.value = a.id; form.animeTitle.value = titleOf(a); form.animeCover.value = a.cover || '';
          $('#animePickResults').innerHTML = '';
          $('#animePickSelected').innerHTML = `<span class="chip on">${icon('check')} ${esc(titleOf(a))}
            <button type="button" id="animePickClear" aria-label="${ar ? 'إلغاء الربط' : 'Unlink'}">×</button></span>`;
          $('#animePickClear').onclick = () => {
            form.animeId.value = form.animeTitle.value = form.animeCover.value = '';
            $('#animePickSelected').innerHTML = '';
          };
        });
      } catch (ex) { $('#animePickResults').innerHTML = errorBox(ex); }
    }, 350);
  });
  attachMentionAutocomplete(bodyEl, $('#mentionBox'));
  // timing radios
  form.querySelectorAll('[name="timing"]').forEach(r => r.onchange = () => {
    $('#scheduleWrap').hidden = form.timing.value !== 'schedule';
  });
  // live preview
  $('#previewBtn').onclick = () => {
    const fd = new FormData(form);
    const get = k => String(fd.get(k) || '').trim();
    $('#publishLivePreview').innerHTML = `<article class="article preview-article">
      <span class="cat-tag">${ar ? 'معاينة' : 'Preview'}</span>
      <h1 dir="auto">${esc(get('title') || (ar ? 'عنوان الخبر' : 'Title'))}</h1>
      ${get('summary') ? `<p class="standfirst">${esc(get('summary'))}</p>` : ''}
      <div class="byline"><span class="avatar">${me.avatar ? `<img src="${esc(me.avatar)}" alt="" decoding="async" referrerpolicy="no-referrer">` : esc(me.name.trim().charAt(0))}</span>
      <span><b>${esc(me.name)}${teamBadge(me.role)}</b><span>${fmtDate(Date.now(), true)}</span></span></div>
      ${get('image') ? `<figure><img src="${esc(get('image'))}" alt="" decoding="async" referrerpolicy="no-referrer"></figure>` : ''}
      <div class="article-body">${renderBody(get('body'))}</div>
      ${get('animeId') ? `<p class="hint">${icon('check')} ${ar ? 'مرتبط بـ' : 'Linked to'}: ${esc(get('animeTitle'))}</p>` : ''}
      ${tags.length ? `<div class="article-tags">${tags.map(tag => `<span class="chip">#${esc(tag)}</span>`).join('')}</div>` : ''}
    </article>`;
    $('#publishLivePreview').scrollIntoView({ behavior: 'smooth', block: 'start' });
  };
  const drawMine = async () => {
    try {
      const j = await api('/api/news?mine=1');
      const items = arr(j.items);
      $('#myNews').innerHTML = items.length ? items.map(n => `<article class="news-row">
        ${n.image ? imgTag(n.image, n.id) : ''}<div style="min-width:0"><h3 dir="auto">${esc(n.title)}</h3>
        <div class="news-meta"><span>${n.status === 'draft' ? (ar ? 'مسودة' : 'Draft') : num(n.publishAt) > Date.now() ? (ar ? 'مجدول' : 'Scheduled') : (ar ? 'منشور' : 'Published')}</span>
        <span>${fmtDate(n.createdAt)}</span></div>
        <div style="display:flex;gap:8px;margin-top:8px;flex-wrap:wrap">
          <a class="btn plain sm" href="#/news/${encodeURIComponent(n.id)}">${ar ? 'افتح' : 'Open'}</a>
          <button type="button" class="btn plain sm" data-del-news="${esc(n.id)}">${ar ? 'حذف' : 'Delete'}</button>
        </div></div></article>`).join('')
        : emptyBox(ar ? 'لا أخبار بعد' : 'No news yet', ar ? 'أول خبر تنشره بيظهر هنا.' : '', 'news');
      document.querySelectorAll('[data-del-news]').forEach(b => b.onclick = async () => {
        if (!confirm(ar ? 'حذف هذا الخبر؟' : 'Delete this news?')) return;
        try { await api('/api/news/' + encodeURIComponent(b.dataset.delNews), { method: 'DELETE' }); drawMine(); }
        catch (ex) { toast(ex.message); }
      });
    } catch (ex) { $('#myNews').innerHTML = errorBox(ex); }
  };
  drawMine();
  form.onsubmit = async e => {
    e.preventDefault();
    const fd = new FormData(form);
    const data = Object.fromEntries([...fd.entries()].map(([k, v]) => [k, String(v).trim()]));
    const timing = data.timing || 'now'; delete data.timing;
    data.status = timing === 'draft' ? 'draft' : 'published';
    if (timing === 'schedule') {
      data.publishAt = data.publishAt ? new Date(data.publishAt).getTime() : 0;
      if (!data.publishAt || data.publishAt <= Date.now()) {
        const b = $('#publishErr'); b.textContent = ar ? 'اختر تاريخ ووقت نشر في المستقبل.' : 'Pick a future publish time.'; b.hidden = false; return;
      }
    } else delete data.publishAt;
    if (data.sourceUrl && !/^https:\/\/[^\s]+$/.test(data.sourceUrl)) {
      const b = $('#publishErr'); b.textContent = ar ? 'رابط المصدر لازم يبدأ بـ https://' : 'Source must start with https://'; b.hidden = false; return;
    }
    if (data.image && !/^https:\/\//.test(data.image) && !data.image.startsWith('/')) delete data.image;
    data.tags = tags;
    const btn = $('#publishSubmit'); btn.disabled = true;
    try {
      const j = await api('/api/news', { method: 'POST', body: JSON.stringify(data) });
      toast(data.status === 'draft' ? (ar ? 'حُفظت المسودة' : 'Draft saved')
        : data.publishAt ? (ar ? 'تمت الجدولة' : 'Scheduled') : (ar ? 'تم النشر' : 'Published'));
      form.reset(); tags.length = 0; drawTags();
      $('#publishPreview').innerHTML = ''; $('#publishLivePreview').innerHTML = '';
      $('#animePickSelected').innerHTML = ''; $('#scheduleWrap').hidden = true; drawMine();
      if (data.status !== 'draft' && !data.publishAt) location.hash = '#/news/' + encodeURIComponent(j.item.id);
    } catch (ex) { const b = $('#publishErr'); b.textContent = ex.message; b.hidden = false; }
    btn.disabled = false;
  };
}
async function viewTeam(app) {
  const ar = lang === 'ar';
  app.innerHTML = `<div class="page-head spotlight"><h1>${ar ? 'فريق موساشي' : 'The Musashi team'}</h1>
    <p>${ar ? 'المشرفون والمحرّرون الذين يصنعون هذا المكان بحب. النجمة البنفسجية علامة فريق موساشي.' : 'The moderators and editors behind this place.'}</p></div>
    <div id="teamBox">${skeletonLines()}</div>`;
  try {
    const j = await api('/api/team');
    const members = arr(j.members);
    const box = $('#teamBox'); if (!box) return;
    box.innerHTML = `<div class="people-grid team-grid">
      <article class="person team-card"><img class="team-logo" src="${BASE}/logo.webp?v=3.15.1" alt="شعار موساشي">
        <strong dir="auto">${esc(founderLabel(j.founder?.name))}${teamBadge('founder')}</strong>
        <small>${esc(j.founder?.role || (ar ? 'المؤسس' : 'Founder'))}</small>
        <p class="person-desc">${ar ? 'صاحب الحلم الذي بدأ منه موساشي أنمي.' : 'The dreamer behind Musashi Anime.'}</p></article>
      ${members.map(u => {
        const inner = `${u.avatar ? `<img loading="lazy" decoding="async" referrerpolicy="no-referrer" src="${esc(u.avatar)}" alt="">` : `<span class="ph">${esc((u.name || 'M').trim().charAt(0).toUpperCase())}</span>`}
          <strong dir="auto">${esc(u.name)}${teamBadge(u.role)}</strong><small>${esc(u.teamRole || '')}${u.username ? ` · <span dir="ltr">@${esc(u.username)}</span>` : ''}</small>
          ${u.bio ? `<p class="person-desc">${esc(u.bio)}</p>` : ''}`;
        return u.username ? `<a class="person person-link team-card" href="#/user/${encodeURIComponent(u.username)}">${inner}<span class="person-open">${ar ? 'افتح الملف' : 'Open profile'}</span></a>`
                          : `<article class="person team-card">${inner}</article>`;
      }).join('')}</div>
      ${members.length ? '' : `<p class="hint team-empty">${ar ? 'الفريق يكبر قريبًا — أول المشرفين والمحرّرين سيظهرون هنا بأسمائهم وصورهم.' : 'The team is growing — moderators and editors will appear here soon.'}</p>`}
      <section class="panel" style="margin-top:26px"><h2>${ar ? 'كيف تنضم وتنشر؟' : 'How to join & publish'}</h2>
        <p class="hint">${ar ? 'المشرف العام يدير الموقع ويعيّن المحرّرين. المحرر ينشر الأخبار والمقالات باسمه وصورته ويعدّل أخباره. العضو يتابع ويقيّم ويعلّق. إذا تريد تكون محررًا، سجّل حسابًا وأكّد بريدك ثم اطلب من المشرف العام تعيينك — بعدها يظهر لك زر «انشر خبر» في ملفك وقائمة حسابك.'
          : 'The admin appoints editors. Editors publish under their name and photo. Members follow, rate and comment.'}</p>
        ${canPublishUi() ? `<p><a class="btn" href="#/publish">${icon('edit')} ${ar ? 'انشر خبر' : 'Publish news'}</a></p>` : ''}
        ${(me?.role === 'admin' || adminToken()) ? `<div id="promoteBox">
          <h3>${ar ? 'عيّن محررًا' : 'Appoint an editor'}</h3>
          <p class="hint">${ar ? 'ابحث بالاسم أو البريد أو اسم المستخدم، واختر دوره: مشرف عام، محرر، أو عضو.' : 'Search and choose a role.'}</p>
          <div class="filters"><input type="search" id="promoteSearch" placeholder="${ar ? 'ابحث عن مستخدم…' : 'Search users…'}"></div>
          <div id="promoteList"></div></div>` : ''}
      </section>`;
    const ps = $('#promoteSearch');
    if (ps) {
      const drawPromote = async () => {
        const q = ps.value.trim();
        try {
          const j = await adminApi('/api/admin/users' + (q ? '?q=' + encodeURIComponent(q) : ''));
          $('#promoteList').innerHTML = arr(j.items).slice(0, 20).map(u => `<div class="news-row">
            ${avatarHtml(u)}<div style="min-width:0"><h3 dir="auto">${esc(u.name)}${teamBadge(u.role)}</h3>
            <div class="news-meta"><span dir="ltr">${esc(u.email)}${u.username ? ' · @' + esc(u.username) : ''}</span><span>${ROLE_LABEL(u.role)}</span></div></div>
            <select data-promote="${esc(u.id)}" aria-label="${ar ? 'الدور' : 'Role'}">${['member','editor','admin'].map(r =>
              `<option value="${r}" ${u.role === r ? 'selected' : ''}>${ROLE_LABEL(r)}</option>`).join('')}</select></div>`).join('')
            || emptyBox(ar ? 'لا مستخدمين بهذا البحث' : 'No users found', '', 'users');
          document.querySelectorAll('[data-promote]').forEach(sel => sel.onchange = async () => {
            try { await adminApi('/api/admin/users/' + sel.dataset.promote, { method: 'PUT', body: JSON.stringify({ role: sel.value }) });
              toast(ar ? 'تم تحديث الدور' : 'Role updated'); viewTeam(app); }
            catch (ex) { toast(ex.message); }
          });
        } catch (ex) { $('#promoteList').innerHTML = errorBox(ex); }
      };
      let deb2; ps.oninput = () => { clearTimeout(deb2); deb2 = setTimeout(drawPromote, 300); };
      drawPromote();
    }
  } catch (e) { const box = $('#teamBox'); if (box) box.innerHTML = errorBox(e); }
}
async function adminSources() {
  const box = $('#adminMain'); if (!box) return;
  const ar = lang === 'ar';
  box.innerHTML = `<h2>${ar ? 'المصادر والتعريب' : 'Sources & translation'}</h2>
    <p class="hint">${ar ? 'حالة كل مصدر كما يراها الخادم الآن. أنستازيا بلا مصدر رسمي موثّق، لذلك يبقى الربط معطّلًا حتى إذن رسمي منها — بلا سحب محتوى.'
      : 'Status of each source as the server sees it now. Anastasia has no documented official source, so the link stays off until official permission — no content pulling.'}</p>
    <div id="adminSourcesBox">${skeletonLines()}</div>`;
  try {
    const j = await adminApi('/api/admin/sources');
    const el = $('#adminSourcesBox'); if (el) el.innerHTML = sourcesHtml(j);
  } catch (e) { const el = $('#adminSourcesBox'); if (el) el.innerHTML = errorBox(e); }
}
async function adminOverrides() {
  const box = $('#adminMain'); if (!box) return;
  const ar = lang === 'ar';
  box.innerHTML = `<h2>${ar ? 'تجاوز عربي يدوي' : 'Manual Arabic overrides'}</h2>
    <p class="hint">${ar ? 'عنوان و/أو قصة عربية لكل أنمي بمعرّفه (مثل al-12345 من رابط التفاصيل). التجاوز اليدوي يغلب الترجمة الآلية دائمًا ويُحفظ على الخادم. اترك الحقلين فارغين واحفظ لحذف التجاوز.'
      : 'Arabic title and/or synopsis per anime id (e.g. al-12345). Manual overrides always win over automatic translation.'}</p>
    <form class="form admin-form panel" id="overrideForm">
      <label>${ar ? 'معرّف الأنمي' : 'Anime ID'}<input name="animeId" required maxlength="80" dir="ltr" style="text-align:start" placeholder="al-12345"></label>
      <label>${ar ? 'العنوان بالعربية' : 'Arabic title'}<input name="titleAr" maxlength="300"></label>
      <label>${ar ? 'القصة بالعربية' : 'Arabic synopsis'}<textarea name="descriptionAr" rows="5" maxlength="6000"></textarea></label>
      <div><button class="btn" type="submit">${icon('check')} ${t().saveBtn}</button></div>
      <p class="form-ok" id="overrideOk" hidden></p>
    </form>
    <div id="overrideList">${skeletonLines()}</div>`;
  const draw = async () => {
    const list = $('#overrideList'); if (!list) return;
    try {
      const j = await adminApi('/api/admin/overrides');
      const items = arr(j.items);
      list.innerHTML = items.length ? `<div class="table-wrap"><table><thead><tr>
        <th>${ar ? 'المعرّف' : 'ID'}</th><th>${ar ? 'العنوان العربي' : 'Arabic title'}</th>
        <th>${ar ? 'القصة' : 'Synopsis'}</th><th></th></tr></thead><tbody>
        ${items.map(o => `<tr><td dir="ltr">${esc(o.animeId)}</td><td>${esc(o.titleAr || '—')}</td>
          <td><span class="cell-s">${esc((o.descriptionAr || '').slice(0, 120))}</span></td>
          <td><span class="row-acts">
            <button type="button" class="mini-btn" data-ov-edit="${esc(o.animeId)}">${t().edit}</button>
            <button type="button" class="mini-btn danger" data-ov-del="${esc(o.animeId)}">${t().del}</button>
          </span></td></tr>`).join('')}</tbody></table></div>`
        : emptyBox(ar ? 'لا تجاوزات يدوية بعد' : 'No manual overrides yet', '', 'edit');
      list.querySelectorAll('[data-ov-edit]').forEach(b => b.onclick = () => {
        const o = items.find(x => x.animeId === b.dataset.ovEdit); if (!o) return;
        const f = $('#overrideForm');
        f.animeId.value = o.animeId; f.titleAr.value = o.titleAr || ''; f.descriptionAr.value = o.descriptionAr || '';
        f.scrollIntoView({ behavior: 'smooth', block: 'start' });
      });
      list.querySelectorAll('[data-ov-del]').forEach(b => b.onclick = async () => {
        if (!confirm(t().confirmDel)) return;
        try { await adminApi('/api/admin/overrides/' + encodeURIComponent(b.dataset.ovDel), { method: 'DELETE' }); toast(t().done); draw(); }
        catch (e) { toast(e.message); }
      });
    } catch (e) { list.innerHTML = errorBox(e); }
  };
  $('#overrideForm').onsubmit = async e => {
    e.preventDefault();
    const fd = new FormData(e.currentTarget);
    const id = String(fd.get('animeId') || '').trim();
    try {
      await adminApi('/api/admin/overrides/' + encodeURIComponent(id), {
        method: 'PUT',
        body: JSON.stringify({ titleAr: fd.get('titleAr'), descriptionAr: fd.get('descriptionAr') })
      });
      const ok = $('#overrideOk'); ok.hidden = false;
      ok.textContent = ar ? 'تم الحفظ — سيظهر العنوان/القصة بالعربية فورًا ويغلب الترجمة الآلية.' : 'Saved.';
      toast(t().done); draw();
    } catch (err) { toast(err.message); }
  };
  draw();
}

/* ---------- Admin ---------- */
const FL = { /* field labels */
  title:['العنوان','Title'], body:['النص','Body'], excerpt:['ملخص','Excerpt'], category:['التصنيف','Category'],
  type:['النوع','Type'], author:['الكاتب','Author'], image:['رابط الصورة','Image URL'], tags:['وسوم (بفواصل)','Tags (comma)'],
  breaking:['عاجل','Breaking'], active:['مفعّل','Active'], link:['الرابط','Link'], position:['الموضع','Position'],
  animeId:['معرّف الأنمي','Anime ID'], order:['الترتيب','Order'], name:['الاسم','Name'], email:['البريد','Email'],
  role:['الدور','Role'], episode:['الحلقة','Episode'], airingAt:['موعد البث','Airing time'], cover:['رابط الغلاف','Cover URL'],
  slug:['المعرّف النصي','Slug'], url:['الرابط','URL'], alt:['نص بديل','Alt text'], status:['حالة النشر','Publish status'],
  publishAt:['تاريخ/وقت النشر (للمجدولة)','Publish date/time (scheduled)'], desc:['الوصف','Description']
};
const fl = k => FL[k] ? FL[k][lang === 'ar' ? 0 : 1] : k;
const ADMIN_ENTITIES = {
  news: { icon: 'news', label: () => t().adminNews, fields: [
    ['title','text',1],['type','select:news,article'],['category','select:official,breaking,season,delay,movie,studio,manga,general,analysis,review,report'],['author','text'],['image','url'],
    ['excerpt','textarea'],['body','textarea',1],['tags','text'],['status','select:published,draft'],
    ['publishAt','datetime'],['breaking','check']] },
  featured: { icon: 'spark', label: () => t().adminFeatured, fields: [
    ['animeId','text',1],['title','text'],['image','url'],['order','number'],['active','check']] },
  announcements: { icon: 'megaphone', label: () => t().adminAnn, fields: [
    ['title','text',1],['body','textarea'],['link','url'],['active','check']] },
  ads: { icon: 'image', label: () => t().adminAds, fields: [
    ['title','text'],['body','textarea'],['image','url'],['link','url'],['position','select:home,news,article,sidebar'],['active','check']] },
  media: { icon: 'image', label: () => t().adminMedia, fields: [['title','text'],['url','url',1],['alt','text']] },
  users: { icon: 'users', label: () => t().adminUsers, fields: [['name','text',1],['email','email'],['role','select:user,editor,admin']] },
  comments: { icon: 'chat', label: () => t().adminComments, fields: [['name','text'],['text','textarea']] },
  categories: { icon: 'tag', label: () => t().adminCats, fields: [['name','text',1],['slug','text'],['type','select:news,article,anime']] },
  manualEpisodes: { icon: 'calendar', label: () => t().adminManual, fields: [
    ['animeId','text'],['title','text',1],['episode','number'],['airingAt','datetime',1],['cover','url']] }
};
async function adminList(key) {
  if (key === 'news') { const j = await api('/api/news?admin=1', { headers: { 'x-admin-token': adminToken() } }); return arr(j.items || j); }
  const j = await adminApi('/api/admin/' + key); return arr(j.items || j.data || j[key] || j);
}
async function adminSave(key, data, id) {
  if (key === 'news') {
    return api('/api/news' + (id ? '/' + encodeURIComponent(id) : ''), { method: id ? 'PUT' : 'POST', headers: { 'x-admin-token': adminToken() }, body: JSON.stringify(data) });
  }
  if (id) {
    try { return await adminApi(`/api/admin/${key}/${encodeURIComponent(id)}`, { method: 'PUT', body: JSON.stringify(data) }); }
    catch { return adminApi(`/api/admin/${key}/${encodeURIComponent(id)}`, { method: 'PATCH', body: JSON.stringify(data) }); }
  }
  return adminApi('/api/admin/' + key, { method: 'POST', body: JSON.stringify(data) });
}
async function adminDelete(key, id) {
  if (key === 'news') return api('/api/news/' + encodeURIComponent(id), { method: 'DELETE', headers: { 'x-admin-token': adminToken() } });
  return adminApi(`/api/admin/${key}/${encodeURIComponent(id)}`, { method: 'DELETE' });
}
function adminFieldHtml([name, type, req], item) {
  let v = item?.[name] ?? (name === 'url' ? item?.image : '') ?? '';
  if (name === 'tags' && Array.isArray(v)) v = v.join(', ');
  if (type === 'check') return `<label class="check"><input type="checkbox" name="${name}" ${v === false ? '' : 'checked'}> ${fl(name)}</label>`;
  if (type.startsWith('select:')) {
    const opts = type.slice(7).split(',');
    const OPT_LABELS = { published: lang === 'ar' ? 'منشور' : 'Published', draft: lang === 'ar' ? 'مسودة' : 'Draft',
      news: t().navNews, article: t().navArticles };
    return `<label>${fl(name)}<select name="${name}">${opts.map(o =>
      `<option value="${esc(o)}" ${String(v) === o ? 'selected' : ''}>${esc(OPT_LABELS[o] || o)}</option>`).join('')}</select></label>`;
  }
  if (type === 'textarea') return `<label>${fl(name)}<textarea name="${name}" rows="${name === 'body' ? 7 : 3}" ${req ? 'required' : ''}>${esc(v)}</textarea></label>`;
  if (type === 'datetime') {
    const d = v ? new Date(typeof v === 'number' && v < 1e12 ? v * 1000 : v) : null;
    const local = d && !isNaN(d) ? new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 16) : '';
    return `<label>${fl(name)}<input type="datetime-local" name="${name}" value="${local}" ${req ? 'required' : ''}></label>`;
  }
  return `<label>${fl(name)}<input type="${type === 'url' || type === 'email' ? type : type}" name="${name}" value="${esc(v)}" ${req ? 'required' : ''} ${type === 'url' || type === 'email' ? 'dir="ltr" style="text-align:start"' : ''}></label>`;
}
function viewAdmin(app, p) {
  if (!adminToken()) {
    app.innerHTML = `<div class="login-box"><section class="panel">
      <h2>${t().adminTitle}</h2><p class="hint">${t().tokenHint}</p>
      <form class="form" id="adminLogin">
        <label>${t().token}<input type="password" name="token" required autocomplete="current-password"></label>
        <div><button class="btn" type="submit">${icon('check')} ${t().enter}</button></div>
      </form></section></div>`;
    $('#adminLogin').onsubmit = e => {
      e.preventDefault();
      sessionStorage.setItem('man-admin', new FormData(e.currentTarget).get('token'));
      render();
    };
    return;
  }
  const tab = p.get('tab') || 'overview';
  const tabs = [['overview', 'chart', t().overview],
    ...Object.entries(ADMIN_ENTITIES).map(([k, v]) => [k, v.icon, v.label()]),
    ['guide', 'news', lang === 'ar' ? 'كيف أنشر وأعيّن محررين' : 'Publishing guide'],
    ['sources', 'globe', lang === 'ar' ? 'المصادر والتعريب' : 'Sources'],
    ['overrides', 'edit', lang === 'ar' ? 'تجاوز عربي يدوي' : 'Arabic overrides']];
  app.innerHTML = `<div class="page-head"><h1>${t().adminTitle}</h1><p>${t().adminSub}</p></div>
    <div class="admin-layout">
      <aside class="admin-side">${tabs.map(([k, ic, label]) =>
        `<button class="${tab === k ? 'on' : ''}" data-go-hash="#/admin?tab=${k}">${icon(ic)} ${label}</button>`).join('')}
        <button id="adminLogout">${icon('logout')} ${t().logout}</button>
      </aside>
      <div class="admin-main" id="adminMain">${skeletonLines()}</div>
    </div>`;
  $('#adminLogout').onclick = () => { sessionStorage.removeItem('man-admin'); location.hash = '#/home'; };
  if (tab === 'guide') {
    const ar = lang === 'ar';
    $('#adminMain').innerHTML = `<h2>${ar ? 'كيف أنشر وأعيّن محررين' : 'How to publish & appoint editors'}</h2>
      <section class="panel"><h3>${ar ? '١) عيّن محررًا' : '1) Appoint an editor'}</h3>
      <p class="hint">${ar ? 'من «المستخدمون» هنا أو من صفحة «فريق موساشي»: ابحث بالاسم أو البريد أو اسم المستخدم، وغيّر دوره إلى «محرر». لازم يكون مسجلًا ومؤكدًا بريده أولًا.' : 'From Users or the Team page, search and set the role to Editor.'}</p>
      <h3>${ar ? '٢) المحرر ينشر' : '2) Editor publishes'}</h3>
      <p class="hint">${ar ? 'يظهر للمحرر زر «انشر خبر» في قائمة حسابه وملفه وصفحة الفريق. يفتحه، يكتب العنوان والنص، يرفع صورة، يختار التصنيف، ثم «انشر الآن» أو مسودة أو جدولة. الخبر يظهر باسمه وصورته، ويقدر يعدّل ويحذف أخباره.' : 'Editors get a Publish button, add title/body/image/category, then publish, draft or schedule.'}</p>
      <h3>${ar ? '٣) أنت تراجع' : '3) You moderate'}</h3>
      <p class="hint">${ar ? 'من «الأخبار» هنا تشوف كل الأخبار والمسودات والمجدولة وتعدّل أو تحذف أي خبر. الأدوار: مشرف عام يدير كل شيء، محرر ينشر أخباره، عضو يتابع ويعلّق.' : 'From News here you see and moderate everything.'}</p>
      <p><a class="btn" href="#/publish">${ar ? 'انشر خبر بنفسك' : 'Publish yourself'}</a>
      <a class="btn plain" href="#/team">${ar ? 'صفحة الفريق' : 'Team page'}</a></p></section>`;
  }
  else if (tab === 'overview') adminOverview();
  else if (tab === 'sources') adminSources();
  else if (tab === 'overrides') adminOverrides();
  else adminEntity(tab);
}
function visitsChart(visitsByDay) {
  const ar = lang === 'ar';
  const entries = Object.entries(visitsByDay || {}).filter(([d]) => /^\d{4}-\d{2}-\d{2}$/.test(d))
    .sort((a, b) => a[0].localeCompare(b[0])).slice(-30);
  if (!entries.length) return `<p style="color:var(--muted)">${ar ? 'لا زيارات مسجلة بعد في آخر 30 يومًا.' : 'No visits recorded in the last 30 days yet.'}</p>`;
  const max = Math.max(1, ...entries.map(([, v]) => num(v)));
  const w = 720, h = 220, padB = 34, padT = 18, bw = Math.min(64, (w - 20) / entries.length), x0 = (w - bw * entries.length) / 2;
  const bars = entries.map(([day, v], i) => {
    const bh = Math.max(2, (h - padB - padT) * num(v) / max);
    const x = x0 + i * bw, y = h - padB - bh;
    const label = day.slice(5);
    return `<g><title>${day}: ${fmtNum(v)}</title>
      <rect x="${(x + 2).toFixed(1)}" y="${y.toFixed(1)}" width="${Math.max(3, bw - 4).toFixed(1)}" height="${bh.toFixed(1)}" rx="3" fill="url(#visitsGrad)"/>
      ${num(v) ? `<text x="${(x + bw / 2).toFixed(1)}" y="${(y - 5).toFixed(1)}" class="bc-value" text-anchor="middle">${fmtNum(v)}</text>` : ''}
      ${(i % Math.ceil(entries.length / 10) === 0 || i === entries.length - 1)
        ? `<text x="${(x + bw / 2).toFixed(1)}" y="${h - 12}" class="bc-label" text-anchor="middle">${label}</text>` : ''}</g>`;
  }).join('');
  return `<svg class="visits-chart" viewBox="0 0 ${w} ${h}" role="img"
    aria-label="${ar ? 'رسم زيارات آخر 30 يومًا' : 'Visits chart, last 30 days'}">
    <defs><linearGradient id="visitsGrad" x1="0" y1="1" x2="0" y2="0">
      <stop offset="0" stop-color="#7c3aed"/><stop offset=".6" stop-color="#c026d3"/><stop offset="1" stop-color="#ec4899"/>
    </linearGradient></defs>${bars}</svg>`;
}
async function adminOverview() {
  const box = $('#adminMain'); if (!box) return;
  const ar = lang === 'ar';
  try {
    const j = await adminApi('/api/admin/overview');
    const counts = j.counts || {};
    const news = j.news || {};
    const stats = [
      [num(j.visits), ar ? 'إجمالي الزيارات' : 'Total visits'],
      [num(news.published), ar ? 'أخبار/مقالات منشورة' : 'Published'],
      [num(news.drafts), ar ? 'مسودات' : 'Drafts'],
      [num(news.scheduled), ar ? 'مجدولة' : 'Scheduled'],
      [num(news.totalViews), ar ? 'مشاهدات الأخبار' : 'News views'],
      [num(counts.users ?? j.users), t().adminUsers],
      [num(counts.comments ?? j.comments), t().comments],
      [num(counts.reportedComments), ar ? 'تعليقات مُبلّغة' : 'Reported comments'],
      [num(counts.hiddenComments), ar ? 'تعليقات مخفية' : 'Hidden comments'],
      [num(counts.customLists), ar ? 'قوائم مخصصة' : 'Custom lists'],
      [num(counts.unreadNotifications), ar ? 'إشعارات غير مقروءة' : 'Unread notifications']
    ];
    box.innerHTML = `<h2>${t().overview}</h2><p class="hint">${fmtDate(Date.now(), true)}</p>
      <div class="lib-stats" style="margin-top:0">${stats.map(([v, l], i) =>
        `<div class="stat ${i === 0 ? 'hot' : ''}"><b>${fmtNum(v)}</b><span>${l}</span></div>`).join('')}</div>
      <section class="panel" style="margin-top:26px"><h2>${icon('chart')} ${ar ? 'الزيارات — آخر 30 يومًا' : 'Visits — last 30 days'}</h2>
        ${visitsChart(j.visitsByDay)}</section>
      <section class="panel" style="margin-top:22px"><h2>${icon('download')} ${ar ? 'النسخ الاحتياطي' : 'Backup'}</h2>
        <p class="hint">${ar ? 'صدّر كل البيانات (أخبار، مستخدمون بلا كلمات مرور، تعليقات، قوائم، إعدادات) في ملف JSON، أو استورد نسخة سابقة. الاستيراد يستبدل البيانات الحالية — خذ نسخة قبلها.'
          : 'Export all data as JSON (no passwords), or import a previous backup. Import replaces current data.'}</p>
        <div style="display:flex;gap:10px;flex-wrap:wrap;align-items:center">
          <button type="button" class="btn sm" id="backupExport">${icon('download')} ${ar ? 'تصدير نسخة احتياطية' : 'Export backup'}</button>
          <label class="btn plain sm" style="cursor:pointer">${icon('upload')} ${ar ? 'استيراد نسخة…' : 'Import backup…'}
            <input type="file" id="backupFile" accept="application/json,.json" hidden></label>
        </div>
        <p class="form-ok" id="backupOk" hidden style="margin-top:14px"></p>
        <p class="form-err" id="backupErr" hidden style="margin-top:14px"></p>
      </section>
      ${arr(news.topViewed).length ? `<section class="section" style="margin-top:34px">
        ${sectionHead(ar ? 'الأكثر مشاهدة' : 'Most viewed', '#/admin?tab=news')}
        <div class="news-list">${arr(news.topViewed).map(x => `<div class="news-row" style="cursor:default">
          ${x.image ? imgTag(x.image, x.id, '', x.title || '') : ''}
          <div style="min-width:0"><h3>${esc(x.title || '')}</h3>
          <div class="news-meta"><span>${icon('eye')} ${fmtNum(x.views)} ${t().views}</span>
          <span>${fmtDate(x.createdAt)}</span></div></div></div>`).join('')}</div></section>` : ''}`;
    $('#backupExport').onclick = async e => {
      const btn = e.currentTarget; btn.disabled = true;
      try {
        const data = await adminApi('/api/admin/backup');
        const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
        const a = document.createElement('a');
        a.href = URL.createObjectURL(blob);
        a.download = 'musashi-anime-backup-' + new Date().toISOString().slice(0, 10) + '.json';
        a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 4000);
        toast(ar ? 'تم تنزيل النسخة الاحتياطية' : 'Backup downloaded');
      } catch (err) { toast(err.message); }
      btn.disabled = false;
    };
    $('#backupFile').onchange = async e => {
      const f = e.target.files[0]; e.target.value = ''; if (!f) return;
      const okBox = $('#backupOk'), errBox = $('#backupErr');
      okBox.hidden = errBox.hidden = true;
      try {
        const data = JSON.parse(await f.text());
        if (!confirm(ar ? `استيراد «${f.name}» سيستبدل البيانات الحالية (الأخبار والمستخدمين والتعليقات والقوائم). متأكد؟`
                        : `Importing "${f.name}" replaces current data. Continue?`)) return;
        const j2 = await adminApi('/api/admin/backup/import', { method: 'POST', body: JSON.stringify(data) });
        const c = j2.counts || {};
        okBox.textContent = (ar ? 'تم الاستيراد بنجاح: ' : 'Import done: ')
          + Object.entries(c).map(([k, v]) => `${k}: ${fmtNum(v)}`).join(' · ');
        okBox.hidden = false; siteConfig = null; renderTicker();
      } catch (err) { errBox.textContent = err.message; errBox.hidden = false; }
    };
  } catch (e) { box.innerHTML = `<h2>${t().overview}</h2>` + errorBox(new Error(t().adminError + ' (' + e.message + ')')); }
}
async function adminComments(box) {
  const ar = lang === 'ar';
  box.innerHTML = `<h2>${t().adminComments}</h2>
    <p class="hint">${ar ? 'إشراف: التعليقات المُبلّغة أولًا، مع إخفاء/إظهار وحذف.' : 'Moderation: reported first, hide/unhide and delete.'}</p>
    <div class="chip-row" id="commentFilters" style="margin-bottom:18px">
      ${[['all', ar ? 'الكل' : 'All'], ['reported', ar ? 'المُبلّغة' : 'Reported'], ['hidden', ar ? 'المخفية' : 'Hidden']]
        .map(([k, l], i) => `<button type="button" class="chip ${i === 0 ? 'on' : ''}" data-cfilter="${k}">${l}</button>`).join('')}
    </div>
    <div id="adminCommentsList">${skeletonLines()}</div>`;
  let items = [], filter = 'all';
  const targetHref = c => c.targetType === 'anime' ? '#/anime/' + encodeURIComponent(c.targetId)
    : '#/news/' + encodeURIComponent(c.targetId);
  const draw = () => {
    const list = $('#adminCommentsList'); if (!list) return;
    const shown = items.filter(c => filter === 'all' ? true
      : filter === 'reported' ? num(c.reportCount) > 0 : c.hidden);
    list.innerHTML = shown.length ? shown.map(c => `<div class="comment admin-comment ${c.hidden ? 'is-hidden' : ''}">
      ${c.avatar ? `<span class="avatar"><img loading="lazy" decoding="async" referrerpolicy="no-referrer" src="${esc(c.avatar)}" alt=""></span>`
        : `<span class="avatar">${esc(String(c.name || 'م').trim().charAt(0) || 'م')}</span>`}
      <div style="min-width:0;flex:1">
        <b>${esc(c.name || t().guest)}</b><time>${fmtDate(c.createdAt, true)}</time>
        ${c.hidden ? `<span class="breaking-tag">${ar ? 'مخفي' : 'Hidden'}</span>` : ''}
        ${num(c.reportCount) ? `<span class="report-tag">${icon('flag')} ${num(c.reportCount)} ${ar ? 'بلاغ' : 'reports'}</span>` : ''}
        <span class="report-tag">${icon('heart')} ${fmtNum(c.likeCount)}</span>
        ${c.parentId ? `<span class="report-tag">${icon('reply')} ${ar ? 'رد' : 'Reply'}</span>` : ''}
        <p>${esc(c.text || c.body || '')}</p>
        ${arr(c.reports).length ? `<div class="report-reasons">${arr(c.reports).map(r =>
          `<p>${icon('flag')} ${esc(r.reason || '')} <small>${fmtDate(r.createdAt, true)}</small></p>`).join('')}</div>` : ''}
        <div class="comment-acts">
          <a class="c-act" href="${targetHref(c)}">${icon('eye')}<span>${ar ? 'فتح المنشور' : 'Open post'}</span></a>
          <button type="button" class="c-act" data-hide="${esc(c.id)}" data-v="${c.hidden ? '0' : '1'}">
            ${icon(c.hidden ? 'eye' : 'eyeOff')}<span>${c.hidden ? (ar ? 'إظهار' : 'Unhide') : (ar ? 'إخفاء' : 'Hide')}</span></button>
          <button type="button" class="c-act danger" data-del-comment="${esc(c.id)}">${icon('trash')}<span>${t().del}</span></button>
        </div>
      </div></div>`).join('')
      : emptyBox(ar ? 'لا تعليقات في هذا التصنيف' : 'No comments in this filter', '', 'chat');
    list.querySelectorAll('[data-hide]').forEach(b => b.onclick = async () => {
      try {
        const j = await adminApi('/api/admin/comments/' + encodeURIComponent(b.dataset.hide),
          { method: 'PUT', body: JSON.stringify({ hidden: b.dataset.v === '1' }) });
        const c = items.find(x => String(x.id) === b.dataset.hide);
        if (c) Object.assign(c, j.item || { hidden: b.dataset.v === '1' });
        toast(t().done); draw();
      } catch (e) { toast(e.message); }
    });
    list.querySelectorAll('[data-del-comment]').forEach(b => b.onclick = async () => {
      if (!confirm(t().confirmDel)) return;
      try {
        await adminApi('/api/admin/comments/' + encodeURIComponent(b.dataset.delComment), { method: 'DELETE' });
        items = items.filter(x => String(x.id) !== b.dataset.delComment); toast(t().done); draw();
      } catch (e) { toast(e.message); }
    });
  };
  box.querySelectorAll('[data-cfilter]').forEach(b => b.onclick = () => {
    filter = b.dataset.cfilter;
    box.querySelectorAll('[data-cfilter]').forEach(x => x.classList.toggle('on', x === b));
    draw();
  });
  try {
    const j = await adminApi('/api/admin/comments');
    items = arr(j.items).sort((a, b) =>
      (num(b.reportCount) - num(a.reportCount)) || (num(b.createdAt) - num(a.createdAt)));
    draw();
  } catch (e) { const l = $('#adminCommentsList'); if (l) l.innerHTML = errorBox(e); }
}
async function adminUsers(box) {
  const ar = lang === 'ar';
  box.innerHTML = `<h2>${t().adminUsers}</h2><p class="hint">${ar ? 'حسابات حقيقية مسجلة بالبريد. غيّر دور أي مستخدم من القائمة جنب اسمه: «محرر» يقدر ينشر الأخبار باسمه، «مشرف عام» يدير كل شيء، «عضو» يتابع ويعلّق فقط.' : 'Change any user role: editors publish, admins manage everything, members follow and comment.'}</p>
    <div class="filters"><input type="search" id="userSearch" placeholder="${ar ? 'ابحث بالاسم أو البريد أو اسم المستخدم…' : 'Search name, email, username…'}">
    <button class="mini-btn danger" id="cleanupPending">${ar ? 'حذف غير المؤكدة القديمة (7+ أيام)' : 'Delete stale unverified (7+ days)'}</button></div>
    <div id="usersList">${skeletonLines()}</div>`;
  $('#cleanupPending').onclick = async () => {
    if (!confirm(ar ? 'حذف كل الحسابات غير المؤكدة الأقدم من 7 أيام؟' : 'Delete all unverified accounts older than 7 days?')) return;
    try { const r = await adminApi('/api/admin/users/cleanup-pending', { method: 'POST', body: '{}' });
      toast(r.message || t().done); draw(); } catch (e) { toast(e.message); }
  };
  const draw = async () => {
    const q = $('#userSearch')?.value.trim() || '';
    try {
      const j = await adminApi('/api/admin/users' + (q ? '?q=' + encodeURIComponent(q) : ''));
      const items = arr(j.items);
      $('#usersList').innerHTML = items.length ? `<div class="table-wrap"><table><tbody>${items.map(u => `<tr>
        <td>${avatarHtml(u)}</td>
        <td><span class="cell-t">${esc(u.name)}${teamBadge(u.role)} ${u.banned ? `<span class="breaking-tag">${ar ? 'محظور' : 'Banned'}</span>` : ''}${u.emailVerified === false ? ` <span class="breaking-tag">${ar ? 'غير مؤكد' : 'Unverified'}</span>` : ''}</span>
        <span class="cell-s" dir="ltr">${esc(u.email)}${u.username ? ' · @' + esc(u.username) : ''}</span>
        <span class="cell-s">${ar ? 'انضم' : 'Joined'} ${fmtDate(u.createdAt)} · ${u.libraryCount ?? 0} ${ar ? 'في قوائمه' : 'listed'} · ${u.savedCount ?? 0} ${ar ? 'خبر محفوظ' : 'saved'}</span></td>
        <td><div class="row-acts">
          <select data-role="${esc(u.id)}" aria-label="${ar ? 'الدور' : 'Role'}">${['member','editor','admin'].map(r => `<option value="${r}" ${u.role === r ? 'selected' : ''}>${ROLE_LABEL(r)}</option>`).join('')}</select>
          <button class="mini-btn" data-ban="${esc(u.id)}" data-v="${u.banned ? '0' : '1'}">${u.banned ? (ar ? 'رفع الحظر' : 'Unban') : (ar ? 'حظر' : 'Ban')}</button>
          <button class="mini-btn danger" data-deluser="${esc(u.id)}">${t().del}</button>
        </div></td></tr>`).join('')}</tbody></table></div>` : emptyBox(t().noData, '', 'users');
      box.querySelectorAll('[data-role]').forEach(sel => sel.onchange = async () => {
        await adminApi('/api/admin/users/' + sel.dataset.role, { method: 'PUT', body: JSON.stringify({ role: sel.value }) }).catch(e => toast(e.message));
        toast(t().done); });
      box.querySelectorAll('[data-ban]').forEach(b => b.onclick = async () => {
        await adminApi('/api/admin/users/' + b.dataset.ban, { method: 'PUT', body: JSON.stringify({ banned: b.dataset.v === '1' }) }).catch(e => toast(e.message));
        draw(); });
      box.querySelectorAll('[data-deluser]').forEach(b => b.onclick = async () => {
        if (!confirm(t().confirmDel)) return;
        await adminApi('/api/admin/users/' + b.dataset.deluser, { method: 'DELETE' }).catch(e => toast(e.message));
        draw(); });
    } catch (e) { $('#usersList').innerHTML = errorBox(e); }
  };
  let deb; $('#userSearch').oninput = () => { clearTimeout(deb); deb = setTimeout(draw, 300); };
  draw();
}
async function adminEntity(key) {
  const box = $('#adminMain'); if (!box) return;
  if (key === 'users') return adminUsers(box);
  if (key === 'comments') return adminComments(box);
  const ent = ADMIN_ENTITIES[key]; if (!ent) { box.innerHTML = emptyBox(t().empty, '', 'settings'); return; }
  let items = [];
  try { items = await adminList(key); }
  catch (e) { box.innerHTML = `<h2>${ent.label()}</h2>` + errorBox(new Error(t().adminError + ' (' + e.message + ')')); return; }
  const draw = (editing = null) => {
    const main = $('#adminMain'); if (!main) return;
    const cellTitle = x => x.title || x.name || x.animeTitle || x.text || x.body || x.email || String(x.id ?? '');
    const newsBadge = x => {
      if (key !== 'news') return '';
      const ar2 = lang === 'ar';
      if (x.status === 'draft') return ` <span class="state-tag draft">${ar2 ? 'مسودة' : 'Draft'}</span>`;
      if (num(x.publishAt) > Date.now()) return ` <span class="state-tag scheduled">${ar2 ? 'مجدولة' : 'Scheduled'} · ${fmtDate(num(x.publishAt), true)}</span>`;
      return ` <span class="state-tag published">${ar2 ? 'منشورة' : 'Published'}</span>`;
    };
    const cellSub = x => [x.category ? catLabel(x.category) : '', x.type === 'article' ? t().navArticles : (key === 'news' ? t().navNews : x.type),
      x.email, x.episode ? t().ep + ' ' + x.episode : '',
      x.createdAt ? fmtDate(x.createdAt) : '', x.airingAt ? fmtDate(x.airingAt, true) : ''].filter(Boolean).join(' · ');
    main.innerHTML = `<h2>${ent.label()}</h2><p class="hint">${items.length} ${lang === 'ar' ? 'عنصر' : 'items'}</p>
      ${key === 'media' ? `<label class="upload-zone" id="uploadZone">${icon('upload')}
        <strong>${t().upload}</strong><br><small>${t().uploadHint}</small>
        <input type="file" id="mediaFile" accept="image/*" hidden></label>
        <p class="hint" style="margin:16px 0 0">${t().orUrl}</p>` : ''}
      ${key === 'comments' ? `<p class="hint">${lang === 'ar' ? 'التعليقات تُنشر فورًا من الزوار؛ من هنا يمكنك حذف أي تعليق.' : 'Comments publish instantly; delete any comment here.'}</p>` : `<form class="form admin-form panel" id="adminForm" style="margin-top:18px">
        <h2 style="font-size:16px">${editing ? t().edit : t().addNew}</h2>
        ${ent.fields.map(f => adminFieldHtml(f, editing)).join('')}
        <div style="display:flex;gap:10px;flex-wrap:wrap">
          <button class="btn sm" type="submit">${icon('check')} ${t().saveBtn}</button>
          ${editing ? `<button class="btn plain sm" type="button" id="cancelEdit">${t().cancel}</button>` : ''}
        </div>
      </form>`}
      ${items.length ? (key === 'media'
        ? `<div class="media-grid">${items.map(x => `<div class="media-item">
            ${imgTag(x.url || x.image, x.id)}<div class="mi-b"><b>${esc(x.title || x.alt || x.id || '')}</b>
            <span dir="ltr">${esc(x.url || x.image || '')}</span>
            <div class="row-acts" style="margin-top:8px">
              <button class="mini-btn" data-copy="${esc(x.url || x.image || '')}">${t().copyLink}</button>
              <button class="mini-btn danger" data-del="${esc(x.id)}">${t().del}</button></div></div></div>`).join('')}</div>`
        : `<div class="table-wrap"><table><thead><tr><th></th><th>${fl('title')}</th><th></th></tr></thead><tbody>
          ${items.map(x => `<tr>
            <td>${(x.image || x.cover) ? `<img class="thumb" loading="lazy" decoding="async" referrerpolicy="no-referrer" src="${esc(x.image || x.cover)}" alt="">` : ''}</td>
            <td><span class="cell-t">${esc(cellTitle(x))}${newsBadge(x)}</span><span class="cell-s">${esc(cellSub(x))}</span></td>
            <td><div class="row-acts">
              ${key === 'comments' ? '' : `<button class="mini-btn" data-edit="${esc(x.id)}">${t().edit}</button>`}
              <button class="mini-btn danger" data-del="${esc(x.id)}">${t().del}</button>
            </div></td></tr>`).join('')}
          </tbody></table></div>`)
        : emptyBox(t().noData, '', ent.icon)}`;
    const form = $('#adminForm');
    if (form) form.onsubmit = async e => {
      e.preventDefault();
      const fd = new FormData(form); const data = {};
      ent.fields.forEach(([name, type]) => {
        if (type === 'check') data[name] = fd.get(name) === 'on';
        else if (name === 'tags') data[name] = String(fd.get(name) || '').split(',').map(s => s.trim()).filter(Boolean);
        else if (type === 'number') data[name] = fd.get(name) === '' ? null : Number(fd.get(name));
        else if (type === 'datetime') data[name] = fd.get(name)
          ? (name === 'publishAt' ? new Date(fd.get(name)).getTime() : Math.floor(new Date(fd.get(name)).getTime() / 1000)) : null;
        else data[name] = String(fd.get(name) || '').trim();
      });
      try {
        await adminSave(key, data, editing?.id);
        toast(t().done); siteConfig = null; renderTicker();
        items = await adminList(key).catch(() => items); draw();
      } catch (err) { toast(err.message); }
    };
    const ce = $('#cancelEdit'); if (ce) ce.onclick = () => draw();
    main.querySelectorAll('[data-edit]').forEach(b => b.onclick = () => {
      draw(items.find(x => String(x.id) === b.dataset.edit)); window.scrollTo({ top: 0, behavior: 'smooth' });
    });
    main.querySelectorAll('[data-del]').forEach(b => b.onclick = async () => {
      if (!confirm(t().confirmDel)) return;
      try { await adminDelete(key, b.dataset.del); toast(t().done); siteConfig = null; renderTicker();
        items = await adminList(key).catch(() => items.filter(x => String(x.id) !== b.dataset.del)); draw(); }
      catch (err) { toast(err.message); }
    });
    main.querySelectorAll('[data-approve]').forEach(b => b.onclick = async () => {
      try { await adminSave(key, { status: 'approved' }, b.dataset.approve); toast(t().done);
        items = await adminList(key).catch(() => items); draw(); }
      catch (err) { toast(err.message); }
    });
    main.querySelectorAll('[data-copy]').forEach(b => b.onclick = async () => {
      await navigator.clipboard?.writeText(b.dataset.copy).catch(() => {}); toast(t().copied);
    });
    const file = $('#mediaFile');
    if (file) file.onchange = async () => {
      const f = file.files[0]; if (!f) return;
      try {
        const dataUrl = await new Promise((res, rej) => { const rd = new FileReader(); rd.onload = () => res(rd.result); rd.onerror = rej; rd.readAsDataURL(f); });
        const r = await fetch(BASE + '/api/admin/media/upload', { method: 'POST', headers: { 'Content-Type': 'application/json', 'x-admin-token': adminToken() }, body: JSON.stringify({ name: f.name, dataUrl }) });
        const j = await r.json().catch(() => ({}));
        if (!r.ok) throw new Error(j.message || j.error || ('HTTP ' + r.status));
        toast(t().done); items = await adminList(key).catch(() => items); draw();
      } catch (err) { toast(err.message); }
    };
  };
  draw();
}

/* ---------- Shell ---------- */
function applyShell() {
  lang = 'ar';
  document.documentElement.lang = 'ar';
  document.documentElement.dir = 'rtl';
  document.documentElement.dataset.theme = theme;
  document.querySelectorAll('[data-i18n]').forEach(el => { if (t()[el.dataset.i18n]) el.textContent = t()[el.dataset.i18n]; });
  $('#globalSearch').placeholder = t().searchPh;
  $('#globalSearch').setAttribute('aria-label', t().searchPh);
  $('#themeBtn').setAttribute('aria-label', 'تبديل المظهر الداكن/الفاتح');
  $('#paletteBtn').setAttribute('aria-label', 'لوحات الألوان');
  const themeMeta = document.querySelector('meta[name="theme-color"]');
  if (themeMeta) themeMeta.setAttribute('content', THEME_BG[theme] || THEME_BG.dark);
  $('#searchToggle').setAttribute('aria-label', 'بحث');
  $('#themeBtn').innerHTML = icon((theme === 'light' || theme === 'lux-cream') ? 'moon' : 'sun');
  $('#paletteBtn').innerHTML = icon('palette');
  $('#bellBtn').innerHTML = icon('bell') + '<span id="bellBadge" class="badge" hidden>0</span>';
  $('#searchIco').innerHTML = icon('search');
  $('#searchToggle').innerHTML = icon('search');
  const aa = $('#authArea');
  if (aa) {
    if (!me) aa.innerHTML = `<a class="btn sm login-btn" href="#/login">${icon('user')} ${lang === 'ar' ? 'دخول' : 'Log in'}</a>`;
    else aa.innerHTML = `<div class="user-menu-wrap">
      <button class="user-chip" id="userChip">${avatarHtml(me)}<span>${esc(me.name.split(' ')[0])}${teamBadge(me.role)}</span></button>
      <div class="user-menu" id="userMenu" hidden>
        <a href="#/profile">${icon('user')} ${lang === 'ar' ? 'ملفي' : 'My profile'}</a>
        ${['editor','admin'].includes(me.role) ? `<a href="#/publish">${icon('edit')} ${lang === 'ar' ? 'انشر خبر' : 'Publish news'}</a>` : ''}
        <a href="#/profile?tab=fav">${icon('heart')} ${lang === 'ar' ? 'قوائمي' : 'My lists'}</a>
        <a href="#/profile?tab=settings">${icon('settings')} ${lang === 'ar' ? 'الإعدادات' : 'Settings'}</a>
        <button id="menuLogout">${icon('logout')} ${t().logout}</button>
      </div></div>`;
    const chip = $('#userChip');
    if (chip) chip.onclick = e => { e.stopPropagation(); $('#userMenu').hidden = !$('#userMenu').hidden; };
    const ml = $('#menuLogout'); if (ml) ml.onclick = doLogout;
  }
  $('#year').textContent = fmtYear(new Date().getFullYear());
  document.title = 'موساشي أنمي | ' + t().brand;
  const bottom = [['home', 'home', t().navHome], ['news', 'news', t().navNews],
    ['season', 'calendar', t().navSeason], ['characters', 'spark', 'الشخصيات'],
    ['team', 'users', 'الفريق']];
  $('#bottomNav').innerHTML = bottom.map(([r, ic, label]) =>
    `<a href="#/${r === 'profile' && !me ? 'login' : r}" data-route="${r}">${r === 'profile' && me?.avatar ? `<img class="bn-avatar" src="${esc(me.avatar)}" alt="" decoding="async" referrerpolicy="no-referrer">` : icon(ic)}<small>${esc(label)}</small></a>`).join('');
  updateBell();
}
function markActive(path) {
  const alias = { browse: 'home', anime: 'home', articles: 'articles', login: 'profile', register: 'profile', forgot: 'profile', user: 'profile', notifications: 'profile', topic: 'forum' };
  const target = alias[path] || path;
  document.querySelectorAll('#mainNav a, #bottomNav a').forEach(a => {
    const on = a.dataset.route === target;
    a.classList.toggle('active', on);
    if (on) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current');
  });
}

/* ---------- Router ---------- */
function render() {
  clearInterval(heroTimer);
  const hash = location.hash || '#/home';
  const raw = hash.slice(2);
  const [path, qs] = raw.split('?');
  const p = new URLSearchParams(qs || '');
  const app = $('#app');
  /* Footer/bottom-nav jumps must land at the top of the new page; staying
     scrolled at the old footer made links look broken. Same-path query
     changes (profile tabs) keep the scroll position. */
  if (path !== currentRoute) {
    document.activeElement?.blur?.();
    window.scrollTo({ top: 0, behavior: 'instant' });
    requestAnimationFrame(() => { if (currentRoute === path) window.scrollTo({ top: 0, behavior: 'instant' }); });
  }
  currentRoute = path;
  markActive(path.split('/')[0]);
  if (!/^(anime|news|articles|user|character)\//.test(path)) defaultMeta();
  if (path === 'home' || path === '') viewHome(app);
  else if (path === 'news') viewNewsList(app, p, 'news');
  else if (path.startsWith('news/')) viewNewsDetail(app, decodeURIComponent(path.slice(5)));
  else if (path === 'articles') viewNewsList(app, p, 'article');
  else if (path.startsWith('articles/')) viewNewsDetail(app, decodeURIComponent(path.slice(9)));
  else if (path === 'browse' || path === 'search') viewBrowse(app, p);
  else if (path === 'season') viewSeason(app, p);
  else if (path === 'schedule') viewSchedule(app, p);
  else if (path === 'top') viewTop(app, p);
  else if (path === 'library') viewLibrary(app, p);
  else if (path === 'profile') viewProfile(app, p);
  else if (path === 'login') viewAuth(app, 'login');
  else if (path === 'register') viewAuth(app, 'register');
  else if (path === 'forgot') viewAuth(app, 'forgot');
  else if (path === 'admin') viewAdmin(app, p);
  else if (path === 'publish') viewPublish(app);
  else if (path === 'about' || path === 'sources') viewAbout(app);
  else if (path === 'privacy' || path === 'terms' || path === 'copyright') viewLegal(app, path);
  else if (path === 'characters') viewCharacters(app, p);
  else if (path.startsWith('character/')) viewCharacter(app, decodeURIComponent(path.slice(10)));
  else if (path.startsWith('staff/')) viewStaff(app, decodeURIComponent(path.slice(6)));
  else if (path === 'team') viewTeam(app);
  else if (path === 'forum') window.viewForum ? viewForum(app) : viewHome(app);
  else if (path.startsWith('forum/')) window.viewForumSection ? viewForumSection(app, decodeURIComponent(path.slice(6))) : viewHome(app);
  else if (path.startsWith('topic/')) window.viewTopic ? viewTopic(app, decodeURIComponent(path.slice(6))) : viewHome(app);
  else if (path === 'notifications') viewNotifications(app);
  else if (path.startsWith('user/')) viewUser(app, decodeURIComponent(path.slice(5)));
  else if (path.startsWith('anime/')) viewDetails(app, decodeURIComponent(path.slice(6)));
  else {
    app.innerHTML = emptyBox(lang === 'ar' ? 'الصفحة غير موجودة' : 'Page not found',
      lang === 'ar' ? 'الرابط الذي فتحته غير موجود في موساشي أنمي.' : 'This link does not exist on Musashi Anime.', 'moon')
      + `<p style="text-align:center"><a class="btn sm" href="#/home">${t().navHome}</a></p>`;
  }
}

/* password show/hide: eye clear of the dots, 44px touch */
function enhancePasswords(root=document){root.querySelectorAll('input[type="password"]:not([data-pass-enhanced])').forEach(inp=>{inp.dataset.passEnhanced='1';const w=document.createElement('span');w.className='pass-wrap';inp.parentNode.insertBefore(w,inp);w.appendChild(inp);const b=document.createElement('button');b.type='button';b.className='pass-toggle';b.setAttribute('aria-label',lang==='ar'?'إظهار كلمة المرور':'Show password');b.innerHTML=icon('eye');b.onclick=()=>{const show=inp.type==='password';inp.type=show?'text':'password';b.setAttribute('aria-label',lang==='ar'?(show?'إخفاء كلمة المرور':'إظهار كلمة المرور'):(show?'Hide password':'Show password'));inp.focus()};w.appendChild(b)})}
new MutationObserver(()=>enhancePasswords()).observe(document.body,{childList:true,subtree:true});
enhancePasswords();

window.render = render;
/* clickable cards (data-go) + keyboard */
document.addEventListener('error', e => {
  const img = e.target;
  if (img?.tagName === 'IMG' && img.classList.contains('char-img')) {
    const ph = document.createElement('span'); ph.className = 'ph'; ph.textContent = img.dataset.initial || 'M';
    img.replaceWith(ph); return;
  }
  if (img?.tagName === 'IMG' && img.dataset.fallback && img.src !== img.dataset.fallback) {
    img.src = img.dataset.fallback; delete img.dataset.fallback;
  }
}, true);
document.addEventListener('click', e => {
  if (e.target.closest('[data-retry]')) { render(); return; }
  const goHash = e.target.closest('[data-go-hash]');
  if (goHash) { location.hash = goHash.dataset.goHash; return; }
  const prog = e.target.closest('[data-prog]');
  if (prog) { e.stopPropagation(); if (!prog.disabled) setProgress(prog.dataset.id, Number(prog.dataset.prog)); return; }
  const favBtn = e.target.closest('[data-fav-btn]');
  if (favBtn) { const a = window.__items[favBtn.dataset.favBtn]; if (a) toggleFav(a, e); return; }
  const el = e.target.closest('[data-go]');
  if (el && !e.target.closest('button, a, select, input, textarea, label, .progress-ctl')) location.hash = el.dataset.go;
});
document.addEventListener('keydown', e => {
  if ((e.key === 'Enter' || e.key === ' ') && e.target.matches?.('[data-go]')) { e.preventDefault(); location.hash = e.target.dataset.go; }
  if (e.key === '/' && !/INPUT|TEXTAREA|SELECT/.test(document.activeElement?.tagName || '')) {
    e.preventDefault(); $('#searchRow').classList.add('open'); $('#globalSearch').focus();
  }
  if (e.key === 'Escape') { closeModal(); $('#searchSuggest').hidden = true; }
});

/* ---------- Search history (local) ---------- */
function addSearchHistory(q) {
  q = String(q || '').trim(); if (q.length < 2) return;
  const hist = store.get('searchHistory', []).filter(x => x.toLowerCase() !== q.toLowerCase());
  hist.unshift(q); store.set('searchHistory', hist.slice(0, 10));
}
function showSearchHistory() {
  const box = $('#searchSuggest');
  const hist = store.get('searchHistory', []);
  if (!hist.length) { box.hidden = true; return; }
  const ar = lang === 'ar';
  box.innerHTML = `<h5>${icon('history')} ${ar ? 'عمليات بحث سابقة' : 'Recent searches'}</h5>
    ${hist.map(q => `<div class="history-row">
      <button type="button" data-history="${esc(q)}">${icon('search')}<span dir="auto">${esc(q)}</span></button>
      <button type="button" class="history-del" data-history-del="${esc(q)}" aria-label="${ar ? 'حذف' : 'Remove'}: ${esc(q)}">${icon('x')}</button>
    </div>`).join('')}
    <button type="button" class="sg-all" id="clearHistory">${icon('trash')} ${ar ? 'مسح تاريخ البحث' : 'Clear search history'}</button>`;
  box.hidden = false;
  box.querySelectorAll('[data-history]').forEach(b => b.onclick = () => {
    box.hidden = true; $('#globalSearch').value = b.dataset.history;
    location.hash = '#/browse?q=' + encodeURIComponent(b.dataset.history);
  });
  box.querySelectorAll('[data-history-del]').forEach(b => b.onclick = () => {
    store.set('searchHistory', store.get('searchHistory', []).filter(x => x !== b.dataset.historyDel));
    showSearchHistory();
  });
  $('#clearHistory').onclick = () => { store.set('searchHistory', []); box.hidden = true; toast(ar ? 'مُسح تاريخ البحث' : 'Search history cleared'); };
}

/* ---------- Instant grouped search ---------- */
let searchDebounce = null;
function suggestGroup(title, rows) { return rows ? `<h5>${title}</h5>${rows}` : ''; }
async function runSuggest(q) {
  const box = $('#searchSuggest');
  let groups = '';
  try {
    const j = await api('/api/search/all?q=' + encodeURIComponent(q));
    const anime = normList(j.anime).slice(0, 5); remember(anime);
    const manga = normList(j.manga).slice(0, 3);
    const chars = arr(j.characters).slice(0, 4);
    const studios = arr(j.studios).slice(0, 3);
    const news = normNewsList(j.news).slice(0, 3);
    const articles = normNewsList(j.articles).slice(0, 3);
    groups =
      suggestGroup(t().sgAnime, anime.map(a => `<button data-go="#/anime/${encodeURIComponent(a.id)}">${imgTag(a.cover || a.image, a.id)}
        <span style="min-width:0"><span class="sg-t" dir="auto">${esc(titleOf(a) !== '—' ? titleOf(a) : (a.title || ''))}</span>
        <span class="sg-s">${esc(suggestMeta(a))}${scoreOf(a) ? ' · ' + fmtScore(scoreOf(a)) : ''}</span></span></button>`).join('')) +
      suggestGroup(t().sgNews, news.map(n => `<button data-go="#/news/${encodeURIComponent(n.id)}">${n.image ? imgTag(n.image, n.id) : ''}
        <span style="min-width:0"><span class="sg-t">${esc(n.title)}</span><span class="sg-s">${esc(catLabel(n.category))} · ${fmtDate(n.createdAt)}</span></span></button>`).join('')) +
      suggestGroup(t().sgArticles, articles.map(n => `<button data-go="#/news/${encodeURIComponent(n.id)}">${n.image ? imgTag(n.image, n.id) : ''}
        <span style="min-width:0"><span class="sg-t">${esc(n.title)}</span><span class="sg-s">${esc(catLabel(n.category))}</span></span></button>`).join('')) +
      suggestGroup(t().sgChars, chars.map(c => `<button data-go="#/character/${encodeURIComponent(c.id || '')}">
        ${(c.image?.large || c.image) ? `<img class="round" loading="lazy" decoding="async" referrerpolicy="no-referrer" src="${esc(c.image?.large || c.image)}" alt="">` : ''}
        <span style="min-width:0"><span class="sg-t" dir="auto">${esc(c.title || c.name?.full || c.name || '')}</span>
        <span class="sg-s" dir="auto">${esc(c.subtitle || c.animeTitle || c.from || '')}</span></span></button>`).join('')) +
      suggestGroup(t().sgStudios, studios.map(s => {
        const studioName = typeof s === 'string' ? s : (s.title || s.name || '');
        return `<button data-go="#/browse?q=${encodeURIComponent(studioName)}"><span style="min-width:0">
          <span class="sg-t" dir="auto">${esc(studioName)}</span><span class="sg-s">${t().studio}</span></span></button>`;
      }).join('')) +
      suggestGroup(t().sgManga, manga.map(m => `<button data-go="#/browse?q=${encodeURIComponent(m.title || titleOf(m))}">${imgTag(m.cover || m.image, m.id)}
        <span style="min-width:0"><span class="sg-t" dir="auto">${esc(m.title || titleOf(m))}</span><span class="sg-s">${esc(suggestMeta(m) || t().manga)}</span></span></button>`).join(''));
  } catch {
    try { /* legacy fallback */
      const j = await api('/api/search?q=' + encodeURIComponent(q));
      const items = normList(j.items || j).slice(0, 8); remember(items);
      groups = suggestGroup(t().sgAnime, items.map(a => `<button data-go="#/anime/${encodeURIComponent(a.id)}">${imgTag(a.cover, a.id)}
        <span style="min-width:0"><span class="sg-t" dir="auto">${esc(titleOf(a))}</span>
        <span class="sg-s">${esc(formatLabel(a.format))} · ${esc(seasonLabel(a))}${scoreOf(a) ? ' · ' + fmtScore(scoreOf(a)) : ''}</span></span></button>`).join(''));
    } catch { groups = ''; }
  }
  box.innerHTML = (groups || `<div class="sg-empty">${t().empty}</div>`) +
    `<a class="sg-all" href="#/browse?q=${encodeURIComponent(q)}">${t().seeAll}: ${esc(q)}</a>`;
  box.hidden = false;
  box.querySelectorAll('[data-go]').forEach(b => b.onclick = () => { box.hidden = true; location.hash = b.dataset.go; });
}
$('#globalSearch').addEventListener('input', e => {
  const q = e.target.value.trim(); const box = $('#searchSuggest');
  clearTimeout(searchDebounce);
  if (q.length < 2) { if (!q) showSearchHistory(); else box.hidden = true; return; }
  searchDebounce = setTimeout(() => runSuggest(q), 320);
});
$('#globalSearch').addEventListener('focus', e => { if (!e.target.value.trim()) showSearchHistory(); });
$('#globalSearch').addEventListener('keydown', e => {
  if (e.key === 'Enter' && e.target.value.trim()) {
    addSearchHistory(e.target.value.trim());
    $('#searchSuggest').hidden = true;
    location.hash = '#/browse?q=' + encodeURIComponent(e.target.value.trim());
  }
});
document.addEventListener('click', e => { if (!e.target.closest('.searchbox')) $('#searchSuggest').hidden = true;
  if (!e.target.closest('.user-menu-wrap')) { const m = $('#userMenu'); if (m) m.hidden = true; } });
$('#searchToggle').onclick = () => { const r = $('#searchRow'); r.classList.toggle('open'); if (r.classList.contains('open')) $('#globalSearch').focus(); };
$('#themeBtn').onclick = () => { theme = theme === 'dark' ? 'light' : 'dark'; store.set('theme', theme); applyShell(); };
/* لوحة الألوان: بطاقات معاينة مصغرة، والتمرير/التركيز يعاين حيًا على
   الصفحة دون حفظ؛ الضغط وحده يحفظ التفضيل. */
function renderPalettePanel() {
  const panel = $('#palettePanel'); if (!panel) return;
  const ar = lang === 'ar';
  panel.innerHTML = `<h3>${ar ? 'لوحات الألوان' : 'Color palettes'}</h3>
    <p class="pp-hint">${ar ? 'لونان متناغمان ولون صارخ واحد للأزرار الرئيسية فقط. مرّر أو ركّز للمعاينة الحية، واضغط للاختيار.' : 'Two harmonious colors and one loud color for primary buttons only. Hover or focus for a live preview, tap to choose.'}</p>
    <div class="palette-grid">${PALETTES.map(p => `
      <button class="palette-card ${theme === p.id ? 'on' : ''}" data-palette="${p.id}" aria-pressed="${theme === p.id}"
        aria-label="${esc(ar ? p.ar : p.en)}" style="background:${p.bg};color:${p.ink}">
        <span class="palette-swatches"><i style="background:${p.bg}"></i><i style="background:${p.surface}"></i><i style="background:${p.cta}"></i></span>
        <span class="palette-name">${esc(ar ? p.ar : p.en)}</span>
        <span class="palette-demo" style="background:${p.cta};color:${p.onCta}">${ar ? 'زر رئيسي' : 'Primary'}</span>
      </button>`).join('')}</div>`;
  panel.querySelectorAll('[data-palette]').forEach(card => {
    const id = card.dataset.palette;
    const preview = () => { document.documentElement.dataset.theme = id; };
    const restore = () => { document.documentElement.dataset.theme = theme; };
    card.addEventListener('mouseenter', preview);
    card.addEventListener('mouseleave', restore);
    card.addEventListener('focus', preview);
    card.addEventListener('blur', restore);
    card.onclick = () => { theme = id; store.set('theme', theme); applyShell(); renderPalettePanel(); };
  });
}
$('#paletteBtn').onclick = e => {
  e.stopPropagation();
  const panel = $('#palettePanel');
  const open = panel.hidden;
  if (open) renderPalettePanel();
  panel.hidden = !open;
  $('#paletteBtn').setAttribute('aria-expanded', String(open));
};
document.addEventListener('click', e => {
  const panel = $('#palettePanel');
  if (panel && !panel.hidden && !e.target.closest('#palettePanel') && !e.target.closest('#paletteBtn')) {
    panel.hidden = true; $('#paletteBtn').setAttribute('aria-expanded', 'false');
    document.documentElement.dataset.theme = theme;
  }
});
document.addEventListener('keydown', e => {
  if (e.key !== 'Escape') return;
  const panel = $('#palettePanel');
  if (panel && !panel.hidden) { panel.hidden = true; document.documentElement.dataset.theme = theme; }
});
$('#bellBtn').onclick = openNotifications;
window.addEventListener('hashchange', render);

/* ---------- Init ---------- */
applyShell();
renderTicker();
render();
loadMe().then(() => {
  if (currentRoute === 'home' || currentRoute === '') fillDiscover();
  else if (['profile','login','register','library','notifications','publish','team'].includes(currentRoute)
    || currentRoute.startsWith('user/')) render();
});
/* ---------- PWA: install prompt + update notice ---------- */
function showInstallChip() {
  if (!deferredInstall || sessionStorage.getItem('man-install-dismissed')) return;
  if ($('#installChip')) return;
  const ar = lang === 'ar';
  const chip = document.createElement('div');
  chip.id = 'installChip'; chip.className = 'install-chip'; chip.setAttribute('role', 'complementary');
  chip.innerHTML = `<span class="install-ic">${icon('download')}</span>
    <span style="min-width:0"><strong>${ar ? 'ثبّت موساشي أنمي' : 'Install Musashi Anime'}</strong>
    <small>${ar ? 'وصول سريع من شاشتك الرئيسية' : 'Quick access from your home screen'}</small></span>
    <button type="button" class="btn sm" id="installBtn">${ar ? 'تثبيت' : 'Install'}</button>
    <button type="button" class="modal-close" id="installDismiss" aria-label="${ar ? 'إغلاق' : 'Dismiss'}">${icon('x')}</button>`;
  document.body.appendChild(chip);
  document.body.classList.add('has-install');
  $('#installBtn').onclick = async () => {
    chip.remove();
    document.body.classList.remove('has-install');
    try { await deferredInstall.prompt(); await deferredInstall.userChoice; } catch {}
    deferredInstall = null;
  };
  $('#installDismiss').onclick = () => { sessionStorage.setItem('man-install-dismissed', '1'); chip.remove(); document.body.classList.remove('has-install'); };
}
window.addEventListener('beforeinstallprompt', e => { e.preventDefault(); deferredInstall = e; showInstallChip(); });
window.addEventListener('appinstalled', () => { deferredInstall = null; $('#installChip')?.remove(); document.body.classList.remove('has-install'); });
window.addEventListener('offline', () => toast(lang === 'ar' ? 'انقطع الاتصال — تعرض النسخة المحفوظة' : 'You are offline — showing cached content'));
window.addEventListener('online', () => toast(lang === 'ar' ? 'عاد الاتصال' : 'Back online'));
if ('serviceWorker' in navigator) {
  const hadController = !!navigator.serviceWorker.controller;
  let updateHandled = false;
  // وسط نموذج؟ حقل مركّز فيه نص أو أي textarea/كلمة مرور/بريد ممتلئ
  const formDirty = () => {
    try {
      const ae = document.activeElement;
      if (ae && (ae.tagName === 'TEXTAREA' || ae.isContentEditable)) return true;
      if (ae && ae.tagName === 'INPUT' && ae.value &&
          /^(text|email|password|tel|url)$/.test(ae.type || 'text')) return true;
      return [...document.querySelectorAll('textarea,input[type="password"],input[type="email"]')]
        .some(el => el.value);
    } catch { return false; }
  };
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (!hadController || updateHandled) return;
    updateHandled = true;
    // تحديث فوري: إعادة تحميل مرة واحدة — إلا وسط نموذج، فشريط ثابت
    // بلا زر إخفاء حتى لا يعلق المستخدم على نسخة قديمة.
    if (!formDirty()) { location.reload(); return; }
    const ar = lang === 'ar';
    const bar = document.createElement('div');
    bar.className = 'install-chip update-chip'; bar.setAttribute('role', 'status');
    bar.innerHTML = `<span class="install-ic">${icon('refresh')}</span>
      <span style="min-width:0"><strong>${ar ? 'يتوفر إصدار جديد' : 'A new version is available'}</strong>
      <small>${ar ? 'أنهِ ما تكتبه ثم حدّث الصفحة' : 'Finish what you are writing, then reload'}</small></span>
      <button type="button" class="btn sm" id="updateReload">${ar ? 'تحديث الآن' : 'Reload'}</button>`;
    document.body.appendChild(bar);
    $('#updateReload').onclick = () => location.reload();
  });
  navigator.serviceWorker.register(BASE + '/sw.js', {
    scope: BASE + '/', updateViaCache: 'none',
  }).then(reg => {
    const checkUpdate = () => { reg.update().catch(() => {}); };
    checkUpdate();
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'visible') checkUpdate();
    });
    setInterval(checkUpdate, 60 * 60 * 1000);
    if (reg.waiting && navigator.serviceWorker.controller) {
      reg.waiting.postMessage({ type: 'SKIP_WAITING' });
    }
    reg.addEventListener('updatefound', () => {
      const worker = reg.installing;
      if (!worker) return;
      worker.addEventListener('statechange', () => {
        if (worker.state === 'installed' && navigator.serviceWorker.controller) {
          worker.postMessage({ type: 'SKIP_WAITING' });
        }
      });
    });
  }).catch(() => {});
}
