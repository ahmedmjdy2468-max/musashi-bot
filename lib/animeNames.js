/**
 * MUSASHI — نظام التحقق المتقدم من أسماء شخصيات الأنمي والمانغا
 *
 * يستخدم AniList GraphQL API كمصدر أساسي للتحقق مع كاش محلي لتسريع العمليات.
 * يدعم الأسماء بالعربية والإنجليزية واليابانية مع تطبيع ذكي لمنع التضارب.
 *
 * تدفق التحقق:
 * 1. تطبيع الاسم المدخل.
 * 2. البحث في الكاش المحلي (قائمة محلية + كاش قاعدة البيانات).
 * 3. إذا لم يُعثر عليه، استعلام AniList GraphQL API.
 * 4. التحقق من أن النتيجة تعود لشخصية حقيقية مرتبطة بعمل أنمي/مانغا.
 * 5. حفظ نتيجة التحقق في الكاش للاستخدام المستقبلي.
 * 6. إذا تعذر التحقق، رفض الاسم مع اقتراحات بديلة من AniList.
 */

import { normalizeArabic } from "../core/normalizeArabic.js";
import { aiChat } from "./ai.js";

/* ============ التهيئة والمسارات ============ */

const ANILIST_API_URL = "https://graphql.anilist.co";
const ANILIST_TIMEOUT_MS = 10000;
const MAX_SUGGESTIONS = 5;

/* ============ قائمة الأسماء المحلية الأساسية ============ */

const RAW_ANIME_NAMES = [
  "ناروتو", "ساسكي", "ساكورا", "كاكاشي", "ايتاشي", "مادارا", "اوبيتو", "ميناتو", "كوشينا", "هيناتا",
  "نيجي", "لي", "جاي", "شيكامارو", "تشوجي", "اينو", "غاارا", "تماري", "كانكورو", "اوروتشيمارو",
  "كابوتو", "جيرايا", "تسونادي", "هيروزين", "هاشراما", "توبيراما", "دانزو", "ساي", "ياماتو", "كيبا",
  "شينو", "اكامارو", "بوروتو", "سارادا", "ميتسوكي", "كاواكي", "هيمواري", "كونوهامارو", "لوفي", "زورو",
  "نامي", "سانجي", "اوسوب", "تشوبر", "روبين", "فرانكي", "بروك", "جينبي", "ايس", "سابو", "شانكس", "ميهوك",
  "كروكودايل", "دوفلامينغو", "كاتاكوري", "بيجمام", "كايدو", "ميكاسا", "ارمين", "ليفاي", "ايرين", "إيرين", "إرين", "ايرفين", "هانجي",
  "جان", "كوني", "ساشا", "هيستوريا", "يرمير", "راينر", "برتولت", "اني", "زييك", "فالكو", "غابي", "بيكو",
  "تانجيرو", "نيزوكو", "زينيتسو", "اينوسكي", "غيوومي", "شينوبو", "ميتسوري", "اوباناي", "سانيمي", "توينجن",
  "موزان", "كوكوشيبو", "دكي", "اكازا", "دومو", "هاكوجي", "ناكيما", "كاناو", "يووجي", "ميغومي", "نوبارا",
  "غوجو", "غيطو", "سوكونا", "توجي", "ماكي", "توغيه", "باندو", "ناويا", "تشوسو", "يوتا", "غون", "كيلوا",
  "كورابيكا", "ليوريو", "هيسيكا", "شينسو", "نيتيرو", "ميرويم", "نيفيربيتو", "شلنورك", "بونغول", "كيت",
  "اليكا", "سيلفا", "زيكو", "ايلومي", "ميلوكي", "غينغ", "سوبارو", "ايميليا", "ريم", "رم", "رام", "بياتريس",
  "روزوال", "فيلت", "برينس", "ايتشيغو", "روكيا", "اوريهيمي", "تشاد", "يورويتشي", "بياكويا", "رينجي",
  "كينباتشي", "توشيرو", "ايزن", "غوكو", "فيجيتا", "غوهان", "غوتين", "ترانكس", "بيكولو", "كريلين",
  "يامتشا", "تينشينهان", "تشاوتسو", "بولما", "تشيتشي", "فروزا", "سيل", "بوجي", "ماجينبو", "ميدوريا",
  "باكوغو", "تودوروكي", "اوراركا", "ايدا", "ياويوروزو", "جيرو", "كيريشيما", "مينيتا", "اولمايت", "انديفور",
  "سايتاما", "غينوس", "بانغ", "بوفوي", "تونبو", "كينغ", "تورنادو", "كانيكي", "تووكا", "هيدي", "ايوري",
  "لايت", "L", "M", "Near", "Misa", "Ryuk", "Edward", "Alphonse", "Winry", "Roy", "Riza", "Scar", "Lelouch", "نيا",
  "سيسي", "سوزاكو", "كارين", "نونا", "كيريتو", "اسونا", "يوي", "ليفيا", "ناتسو", "لوسي", "غراي", "ايرزا",
  "ويندي", "يونو", "نويل", "موساشي", "كينشيرو",
  // الأسماء الإنجليزية للشخصيات الشهيرة (للدعم الثنائي اللغة)
  "Naruto", "Sasuke", "Sakura", "Kakashi", "Itachi", "Madara", "Obito", "Minato", "Kushina", "Hinata",
  "Neji", "Rock Lee", "Might Guy", "Shikamaru", "Choji", "Ino", "Gaara", "Temari", "Kankuro", "Orochimaru",
  "Kabuto", "Jiraiya", "Tsunade", "Hiruzen", "Hashirama", "Tobirama", "Danzo", "Sai", "Yamato", "Kiba",
  "Shino", "Akamaru", "Boruto", "Sarada", "Mitsuki", "Kawaki", "Himawari", "Konohamaru", "Luffy", "Zoro",
  "Nami", "Sanji", "Usopp", "Chopper", "Robin", "Franky", "Brook", "Jinbe", "Ace", "Sabo", "Shanks", "Mihawk",
  "Crocodile", "Doflamingo", "Katakuri", "Big Mom", "Kaido", "Mikasa", "Armin", "Levi", "Erwin", "Hange",
  "Jean", "Connie", "Sasha", "Historia", "Ymir", "Reiner", "Bertholdt", "Annie", "Zeke", "Falco", "Gabby", "Pieck",
  "Tanjiro", "Nezuko", "Zenitsu", "Inosuke", "Giyu", "Shinobu", "Mitsuri", "Obanai", "Sanemi", "Tengen",
  "Muzan", "Kokushibo", "Daki", "Akaza", "Doma", "Gyokko", "Nakime", "Kanao", "Yuji", "Megumi", "Nobara",
  "Gojo", "Geto", "Sukuna", "Toji", "Maki", "Toge", "Panda", "Naoya", "Choso", "Yuta", "Gon", "Killua",
  "Kurapika", "Leorio", "Hisoka", "Shalnark", "Netero", "Meruem", "Neferpitou", "Shaiapouf", "Menthuthuyoupi", "Kite",
  "Alluka", "Silva", "Zeno", "Illumi", "Milluki", "Ging", "Subaru", "Emilia", "Rem", "Ram", "Beatrice",
  "Roswaal", "Felix", "Priscilla", "Ichigo", "Rukia", "Orihime", "Chad", "Yoruichi", "Byakuya", "Renji",
  "Kenpachi", "Toshiro", "Aizen", "Goku", "Vegeta", "Gohan", "Goten", "Trunks", "Piccolo", "Krillin",
  "Yamcha", "Tien", "Chiaotzu", "Bulma", "Chi-Chi", "Frieza", "Cell", "Buu", "Majin Buu", "Midoriya",
  "Bakugo", "Todoroki", "Uraraka", "Iida", "Yaoyorozu", "Jiro", "Kirishima", "Mineta", "All Might", "Endeavor",
  "Saitama", "Genos", "Bang", "Bomb", "Tanktop", "King", "Tornado", "Kaneki", "Touka", "Hide", "Ayato",
  "Light", "L", "M", "Near", "Misa", "Ryuk", "Edward", "Alphonse", "Winry", "Roy", "Riza", "Scar", "Lelouch",
  "C.C.", "Suzaku", "Karen", "Nunnally", "Kirito", "Asuna", "Yui", "Leafa", "Natsu", "Lucy", "Gray", "Erza",
  "Wendy", "Yuno", "Noelle", "Musashi", "Toji", "Toji_Fushiguro", "Kenshiro",
];

const LOCAL_SET = new Set();
const LOCAL_LIST = [];
for (const n of RAW_ANIME_NAMES) {
  const norm = normalizeName(n);
  if (norm && norm.length >= 2 && !LOCAL_SET.has(norm)) {
    LOCAL_SET.add(norm);
    LOCAL_LIST.push(norm);
  }
}

/* ============ دوال التطبيع ============ */

/**
 * تطبيع الاسم للمقارنة: إزالة التشكيل، توحيد المسافات، توحيد الأحرف العربية، إزالة الرموز الزائدة.
 */
function normalizeName(name) {
  if (!name) return "";
  let s = String(name);
  // إزالة التشكيل والتطويل
  s = s.replace(/[\u064B-\u065F\u0670\u06D6-\u06ED\u0640]/g, "");
  // إزالة علامات الاتجاه الخفية والمحارف غير المرئية
  s = s.replace(/[\u200E\u200F\u202A-\u202E\u2066-\u2069\u200B-\u200D\uFEFF\u061C]/g, "");
  // توحيد الألف
  s = s.replace(/[أإآٱ]/g, "ا");
  // توحيد (ى <- ي) و (ة <- ه)
  s = s.replace(/ى/g, "ي").replace(/ة/g, "h");
  // إزالة الرموز والعلامات غير الحروف والأرقام والمسافات
  s = s.replace(/[^\u0600-\u06FFa-z0-9\s]/gi, "");
  // توحيد المسافات
  s = s.replace(/\s+/g, " ").trim();
  return s.toLowerCase();
}

/* ============ كاش قاعدة البيانات ============ */

function getCacheStore() {
  try {
    if (!global.db) return null;
    global.db.settings ||= {};
    global.db.settings.animeNameCache ||= {};
    return global.db.settings.animeNameCache;
  } catch {
    return null;
  }
}

/**
 * هيكل cached result:
 * {
 *   verified: boolean,        // هل تم التحقق بنجاح
 *   anilistId: number|null,   // معرف الشخصية في AniList
 *   nameFull: string|null,    // الاسم الكامل
 *   nameNative: string|null,  // الاسم الأصلي (ياباني/صيني)
 *   alternatives: string[],   // الأسماء البديلة
 *   verifiedAt: number,       // تاريخ التحقق
 *   source: "local" | "anilist" // مصدر التحقق
 * }
 */

/* ============ استعلام AniList GraphQL ============ */

async function queryAniListCharacter(searchTerm, timeoutMs = ANILIST_TIMEOUT_MS) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  try {
    const query = `
      query ($search: String) {
        Character(search: $search) {
          id
          name {
            first
            last
            full
            native
            alternative
            alternativeSpoiler
          }
          media {
            edges {
              node {
                type
                title {
                  romaji
                  english
                  native
                }
              }
            }
          }
        }
      }
    `;

    const res = await fetch(ANILIST_API_URL, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Accept: "application/json",
      },
      body: JSON.stringify({ query, variables: { search: searchTerm } }),
      signal: controller.signal,
    });

    if (!res.ok) {
      if (res.status === 429) {
        throw new Error("RATE_LIMITED");
      }
      throw new Error(`HTTP ${res.status}`);
    }

    const json = await res.json();
    if (json?.errors) {
      throw new Error(`GraphQL: ${json.errors.map(e => e.message).join(", ")}`);
    }

    const char = json?.data?.Character;
    if (!char?.name) return null;

    const candidateNames = [
      char.name.full,
      char.name.first,
      char.name.last,
      ...(Array.isArray(char.name.alternative) ? char.name.alternative : []),
      ...(Array.isArray(char.name.alternativeSpoiler) ? char.name.alternativeSpoiler : []),
    ].filter(Boolean);
    const normalizedQuery = normalizeName(searchTerm);
    if (!candidateNames.some((candidate) => normalizeName(candidate) === normalizedQuery)) return null;

    const mediaTypes = new Set();
    for (const edge of (char.media?.edges || [])) {
      if (edge?.node?.type) mediaTypes.add(edge.node.type);
    }

    // القبول يقتصر على شخصية مرتبطة بعمل أنمي فعلي، ولا يكفي ظهورها في مانغا فقط.
    if (!mediaTypes.has("ANIME")) return null;

    return {
      id: char.id,
      nameFull: char.name.full || null,
      nameNative: char.name.native || null,
      first: char.name.first || null,
      last: char.name.last || null,
      alternatives: Array.isArray(char.name.alternative) ? char.name.alternative : [],
      alternativesSpoiler: Array.isArray(char.name.alternativeSpoiler) ? char.name.alternativeSpoiler : [],
      mediaTypes: [...mediaTypes],
    };
  } catch (err) {
    if (err?.message === "RATE_LIMITED") {
      throw new Error("RATE_LIMITED");
    }
    return null;
  } finally {
    clearTimeout(timer);
  }
}

/**
 * البحث عن اقتراحات بديلة من AniList عندما لا يتطابق الاسم بدقة.
 * يعيد قائمة بالشخصيات الأقرب للبحث.
 */
async function queryAniListSuggestions(searchTerm, timeoutMs = ANILIST_TIMEOUT_MS) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  try {
    const query = `
      query ($search: String) {
        Character(search: $search, sort: [RELEVANCE, ID]) {
          id
          name {
            first
            last
            full
            native
            alternative
          }
          media {
            edges {
              node {
                type
              }
            }
          }
        }
      }
    `;

    const res = await fetch(ANILIST_API_URL, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Accept: "application/json",
      },
      body: JSON.stringify({ query, variables: { search: searchTerm } }),
      signal: controller.signal,
    });

    if (!res.ok) return [];
    const json = await res.json();
    if (json?.errors || !json?.data?.Character) return [];

    const char = json.data.Character;
    if (!char) return [];

    const suggestions = [];
    const mediaTypes = new Set();
    for (const edge of (char.media?.edges || [])) {
      if (edge?.node?.type) mediaTypes.add(edge.node.type);
    }

    if (!mediaTypes.has("ANIME")) return [];

    suggestions.push({
      id: char.id,
      nameFull: char.name.full || "",
      nameNative: char.name.native || "",
      alternatives: Array.isArray(char.name.alternative) ? char.name.alternative : [],
    });

    return suggestions.slice(0, MAX_SUGGESTIONS);
  } catch {
    return [];
  } finally {
    clearTimeout(timer);
  }
}

/* ============ فحص المطابقة ضد الكاش ============ */

function matchAgainstCache(name, cache) {
  const normalized = normalizeName(name);
  if (!normalized) return null;

  // فحص مباشر بالمفتاح المطبع
  if (cache && Object.prototype.hasOwnProperty.call(cache, normalized)) {
    return cache[normalized];
  }

  // فحص ضمن الأسماء البديلة المخزنة
  if (cache) {
    for (const [key, value] of Object.entries(cache)) {
      if (value?.alternatives && Array.isArray(value.alternatives)) {
        for (const alt of value.alternatives) {
          if (normalizeName(alt) === normalized) {
            return value;
          }
        }
      }
    }
  }

  return null;
}

async function getAiTransliterationCandidates(name) {
  if (!/[\u0600-\u06FF]/u.test(name)) return [];
  try {
    const reply = await aiChat(name, {
      timeout: 9000,
      system: "مهمتك نقل اسم شخصية الأنمي المكتوب بالعربية إلى تهجئات محتملة بالإنجليزية أو اليابانية فقط. لا تخمّن شخصية ولا تحكم بأنها حقيقية. أخرج مصفوفة JSON من صفر إلى ثلاثة أسماء نصية فقط، مثل [\"Eren Yeager\"]. إذا لم تتأكد من النقل أخرج [].",
    });
    const match = String(reply).match(/\[[\s\S]*?\]/u);
    if (!match) return [];
    const candidates = JSON.parse(match[0]);
    if (!Array.isArray(candidates)) return [];
    return [...new Set(candidates
      .filter((candidate) => typeof candidate === "string")
      .map((candidate) => candidate.trim())
      .filter((candidate) => candidate.length >= 2 && candidate.length <= 64))].slice(0, 3);
  } catch {
    return [];
  }
}

/* ============ التحقق من أن الاسم شخصية مرتبطة بعمل أنمي ============ */

/**
 * isAnimeCharacterName(name)
 * يعيد:
 *  - { verified: true, data: {...} } إذا كان الاسم شخصية حقيقية.
 *  - { verified: false, data: null, suggestions: [...] } إذا لم يُfind تطابق موثوق.
 *
 * الخطوات:
 * 1. تطبيع وفحص القائمة المحلية.
 * 2. فحص كاش قاعدة البيانات.
 * 3. استعلام AniList API.
 * 4. حفظ النتيجة في الكاش.
 * 5. إذا تعذر API وعدم وجود كاش → إعادة الرفض.
 */
export async function isAnimeCharacterName(name) {
  const normalized = normalizeName(name);
  if (!normalized || normalized.length < 2) {
    return { verified: false, data: null, suggestions: [] };
  }

  // 1. القائمة المحلية
  if (LOCAL_SET.has(normalized)) {
    return {
      verified: true,
      data: {
        verified: true,
        anilistId: null,
        nameFull: name,
        nameNative: null,
        alternatives: [name],
        verifiedAt: Date.now(),
        source: "local",
      },
      suggestions: [],
    };
  }

  // 2. كاش قاعدة البيانات
  const cache = getCacheStore();
  const cached = cache ? matchAgainstCache(name, cache) : null;
  if (cached?.mediaTypes?.includes("ANIME")) {
    return {
      verified: cached.verified,
      data: cached,
      suggestions: [],
    };
  }

  // 3. استعلام AniList
  let anilistData = null;
  try {
    anilistData = await queryAniListCharacter(name);
    if (!anilistData && /[\u0600-\u06FF]/u.test(name)) {
      const candidates = await getAiTransliterationCandidates(name);
      for (const candidate of candidates) {
        anilistData = await queryAniListCharacter(candidate);
        if (anilistData) break;
      }
    }
  } catch (err) {
    if (err?.message === "RATE_LIMITED") {
      return {
        verified: false,
        data: null,
        suggestions: [],
        rateLimited: true,
      };
    }
    // خطأ مؤقت في API → رفض دون قبول غير موثق
    return { verified: false, data: null, suggestions: [], apiError: true };
  }

  if (anilistData) {
    // حفظ في الكاش المحلي وقاعدة البيانات
    const cacheEntry = {
      verified: true,
      anilistId: anilistData.id,
      nameFull: anilistData.nameFull,
      nameNative: anilistData.nameNative,
      alternatives: [
        ...new Set([name, anilistData.first, anilistData.last, anilistData.nameFull, ...anilistData.alternatives].filter(Boolean)),
      ],
      verifiedAt: Date.now(),
      source: /[\u0600-\u06FF]/u.test(name) ? "anilist+ai-transliteration" : "anilist",
      mediaTypes: anilistData.mediaTypes,
    };

    if (cache) {
      cache[normalized] = cacheEntry;
      try {
        if (typeof global.db?.flushSync === "function") global.db.flushSync();
      } catch {}
    }

    return {
      verified: true,
      data: cacheEntry,
      suggestions: [],
    };
  }

  // 4. إذا لم يُعثر على تطابق، حاول جلب اقتراحات بديلة
  let suggestions = [];
  try {
    suggestions = await queryAniListSuggestions(name);
  } catch {}

  return {
    verified: false,
    data: null,
    suggestions: suggestions,
  };
}

/* ============ دوال مساعدة للتصدير ============ */

export function getLocalAnimeNamesCount() {
  return LOCAL_SET.size;
}

export function normalizeAnimeName(name) {
  return normalizeName(name);
}

export { normalizeName, LOCAL_LIST };

/**
 * دالة للتحقق من تكرار اللقب داخل مجموعة استقبال معينة (يحافظ على سلوك Phase 2).
 * يستخدم مع قفل الهوية المتزامن (withIdentityLock).
 */
export function isNicknameDuplicateInGroup(nickname, registrations, excludeJid = null) {
  const normalized = normalizeText(nickname).replace(/\s+/g, " ");
  for (const [jid, record] of Object.entries(registrations || {})) {
    if (jid === excludeJid) continue;
    const recordNorm = normalizeText(record?.nickname || "").replace(/\s+/g, " ");
    if (recordNorm === normalized) return true;
  }
  return false;
}

function normalizeText(value = "") {
  return String(value).trim().replace(/[\u064B-\u065F\u0670]/g, "").toLowerCase();
}

/**
 * تنسيق اقتراحات الأسماء للعرض في رسالة البوت.
 */
export function formatSuggestions(suggestions) {
  if (!suggestions || suggestions.length === 0) return "";
  const lines = suggestions
    .slice(0, MAX_SUGGESTIONS)
    .map((s, i) => {
      const native = s.nameNative ? ` (${s.nameNative})` : "";
      const alt = s.alternatives && s.alternatives.length > 0 ? ` • ${s.alternatives[0]}` : "";
      return `${i + 1}. *${s.nameFull}${native}${alt}*`;
    });
  return `💡 *هل تقصد أحد هذه الأسماء؟*\n${lines.join("\n")}`;
}

export default {
  isAnimeCharacterName,
  getLocalAnimeNamesCount,
  normalizeAnimeName,
  isNicknameDuplicateInGroup,
  formatSuggestions,
  LOCAL_LIST,
  LOCAL_SET,
};
