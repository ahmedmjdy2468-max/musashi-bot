/**
 * مصادر المانجا العربية غير المرخّصة لا تُكشط.
 * القراءة المعتمدة تمر عبر المصادر المرخّصة في core/mangasources.
 */
export const ARABIC_MANGA_SOURCES = Object.freeze([]);

export async function browseArabicManga() {
  return { results: [], sources: [] };
}

export async function searchArabicManga() {
  return { results: [], sources: [] };
}

export function setArabicMangaSourceFetcherForTests() {}
export function resetArabicMangaSourcesForTests() {}
