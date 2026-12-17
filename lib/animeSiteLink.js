/**
 * 🔱 MUSASHI BOT · lib/animeSiteLink.js
 * رابط موقع «موساشي أنمي» العام (/anime) — بلا توكن ولا توقيع، على نمط
 * mangaSiteLink في lib/mangaAppDownload.js. الموقع نفسه في anime-site/
 * ويُقلع داخل عملية البوت؛ هنا الرابط فقط لبطاقة الأمر والروابط.
 */
import { publicWebBase } from "./bankWeb.js";

export const ANIME_SITE_PATH = "/anime";

/** رابط موقع الأنمي العام (بلا توكن) — null إن لم يُضبط عنوان HTTPS عام. */
export function animeSiteLink() {
  const base = publicWebBase();
  return base ? `${base}${ANIME_SITE_PATH}` : null;
}
