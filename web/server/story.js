// تحقق منشئ ستوري المجموعات — حدود صريحة، بلا تسجيل محتوى
export const STORY_LIMITS = { text: 1500, image: 8 * 1024 * 1024, audio: 10 * 1024 * 1024, video: 20 * 1024 * 1024, groups: 20 };
export const STORY_BACKGROUNDS = ["#7f1d1d", "#14532d", "#1e3a8a", "#581c87", "#111827", "#92400e"];
const GROUP_JID_RE = /^\d{5,30}(-\d+)?@g\.us$/;
const MIME = { "image/jpeg": "image", "image/png": "image", "image/webp": "image", "video/mp4": "video", "video/quicktime": "video", "audio/mpeg": "audio", "audio/ogg": "audio", "audio/mp4": "audio" };

export function validateStory(body = {}) {
  const text = String(body.text || "").trim();
  if (text.length > STORY_LIMITS.text) return { error: `النص أطول من ${STORY_LIMITS.text} حرف.` };
  const groupJids = [...new Set(Array.isArray(body.groupJids) ? body.groupJids.map(String) : [])];
  if (!groupJids.length || groupJids.length > STORY_LIMITS.groups || groupJids.some((j) => !GROUP_JID_RE.test(j)))
    return { error: `اختر من مجموعة إلى ${STORY_LIMITS.groups} مجموعة صالحة.` };
  const background = STORY_BACKGROUNDS.includes(body.background) ? body.background : STORY_BACKGROUNDS[0];
  let media = null;
  if (body.mediaBase64) {
    const kind = MIME[String(body.mime || "").toLowerCase()];
    if (!kind) return { error: "نوع الوسائط غير مدعوم (صورة/فيديو/صوت فقط)." };
    const buf = Buffer.from(String(body.mediaBase64), "base64");
    if (!buf.length || buf.length > STORY_LIMITS[kind])
      return { error: `حجم ${kind === "image" ? "الصورة" : kind === "video" ? "الفيديو" : "الصوت"} يتجاوز الحد المسموح.` };
    media = { kind, mime: String(body.mime).toLowerCase(), buffer: buf };
  }
  if (!text && !media) return { error: "اكتب نصاً أو ارفع وسائط أولاً." };
  return { value: { text, background, groupJids, media } };
}
