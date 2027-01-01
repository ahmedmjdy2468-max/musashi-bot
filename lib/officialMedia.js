/**
 * فتح صفحات الوسائط الرسمية بزر أخضر.
 * لا تنزيل عبر واجهات غير رسمية، ولا رابط خام في نص الرد.
 */
import { IDENTITY } from "../core/theme.js";
import { ctaUrlButton, sendInteractiveCard, webCtaFallback } from "./interactive.js";

const HOSTS = {
  youtube: /^(?:www\.|m\.|music\.)?(?:youtube\.com|youtu\.be|youtube-nocookie\.com)$/i,
  instagram: /^(?:www\.)?instagram\.com$/i,
  facebook: /^(?:www\.|m\.|web\.)?(?:facebook\.com|fb\.watch|fb\.me)$/i,
  twitter: /^(?:www\.|mobile\.)?(?:twitter\.com|x\.com)$/i,
  threads: /^(?:www\.)?threads\.(?:net|com)$/i,
  spotify: /^(?:open\.)?spotify\.com$|^spotify\.link$/i,
  mediafire: /^(?:[a-z0-9-]+\.)*mediafire\.com$/i,
};

const LABELS = {
  youtube: { title: "يوتيوب", button: "افتح يوتيوب" },
  instagram: { title: "إنستغرام", button: "افتح إنستغرام" },
  facebook: { title: "فيسبوك", button: "افتح فيسبوك" },
  twitter: { title: "تويتر", button: "افتح تويتر" },
  threads: { title: "ثريدز", button: "افتح ثريدز" },
  spotify: { title: "سبوتيفاي", button: "افتح سبوتيفاي" },
  mediafire: { title: "ميديافاير", button: "افتح ميديافاير" },
};

export function officialMediaPageUrl(kind, raw) {
  const hostRe = HOSTS[kind];
  if (!hostRe) return null;
  let parsed;
  try {
    parsed = new URL(String(raw || "").trim());
  } catch {
    return null;
  }
  if (parsed.protocol !== "https:" && parsed.protocol !== "http:") return null;
  if (parsed.username || parsed.password) return null;
  if (!hostRe.test(parsed.hostname)) return null;
  if (kind === "twitter" && !/\/status\/\d+/.test(parsed.pathname)) return null;
  if (kind === "instagram" && !/^\/(p|reel|reels|tv|stories)\//i.test(parsed.pathname)) return null;
  if (kind === "spotify" && parsed.hostname !== "spotify.link" && !/^\/(track|album|playlist|episode)\//i.test(parsed.pathname)) return null;
  parsed.protocol = "https:";
  parsed.hash = "";
  return parsed.toString();
}

export function officialYoutubeSearchUrl(query) {
  const q = String(query || "").trim().slice(0, 80);
  return `https://www.youtube.com/results?search_query=${encodeURIComponent(q)}`;
}

function pageBody(kind, extra = "") {
  const label = LABELS[kind]?.title || "المصدر";
  return (
    `🔗 *${label} الرسمي*\n\n` +
    `الفتح من الزر الأخضر على الصفحة الرسمية. البوت لا ينزّل المقطع عبر واجهات غير رسمية، ولا يعرض رابطاً خاماً.` +
    (extra ? `\n${extra}` : "") +
    `\n> *${IDENTITY.signature}*`
  );
}

export async function sendOfficialMediaPage(conn, m, { command, kind, page, extra = "" }) {
  const label = LABELS[kind] || { title: "المصدر", button: "افتح الصفحة" };
  const body = pageBody(kind, extra);
  const fallback = webCtaFallback(body, `.${command}`);
  const sent = await sendInteractiveCard(
    conn,
    m.chat,
    {
      title: label.title,
      body,
      fallbackBody: fallback,
      buttons: [ctaUrlButton(label.button, page)],
    },
    m,
  );
  if (!sent) await m.reply(fallback);
}

export async function sendOfficialYoutubeSearch(conn, m, command, query) {
  await sendOfficialMediaPage(conn, m, {
    command,
    kind: "youtube",
    page: officialYoutubeSearchUrl(query),
    extra: `البحث: ${String(query || "").trim().slice(0, 80)}`,
  });
}
