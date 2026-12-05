/** Server-rendered Madara-shaped pages for the public Musashi JSON catalog. */
export function escapeHtml(value = "") {
  return String(value).replace(/[&<>"']/g, (ch) => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;",
  })[ch]);
}

function pageShell({ siteName, title, description, image, body, canonical }) {
  const safeTitle = escapeHtml(title);
  const safeDescription = escapeHtml(description || "مكتبة مانجا موساشي");
  const safeImage = image ? `<meta property="og:image" content="${escapeHtml(image)}">` : "";
  return `<!doctype html>
<html lang="ar" dir="rtl"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${safeTitle} · ${escapeHtml(siteName)}</title><meta name="description" content="${safeDescription}">
<link rel="icon" href="data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 64 64'%3E%3Crect width='64' height='64' rx='14' fill='%23100b19'/%3E%3Cpath d='M32 8 48 28 32 56 16 28z' fill='%23f3d277'/%3E%3C/svg%3E"><link rel="canonical" href="${escapeHtml(canonical)}">
<meta property="og:site_name" content="${escapeHtml(siteName)}"><meta property="og:title" content="${safeTitle}"><meta property="og:description" content="${safeDescription}">${safeImage}
<style>body{margin:0;background:#100b19;color:#f6f0fc;font:16px system-ui,sans-serif}main{max-width:1080px;margin:auto;padding:24px}.grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(160px,1fr));gap:16px}.page-item-detail,.c-tabs-item__content,article{background:#1a1424;border:1px solid #49305f;border-radius:14px;overflow:hidden}.page-item-detail img,.c-tabs-item__content img{width:100%;height:230px;object-fit:cover}.post-title{padding:10px;margin:0}.post-title a,a{color:#f3d277;text-decoration:none}.listing-chapters_wrap{margin-top:24px}.listing-chapters_wrap ul{list-style:none;padding:0}.wp-manga-chapter{padding:12px;border-bottom:1px solid #392b47}.reading-content img{display:block;max-width:100%;height:auto;margin:0 auto 12px}.description{line-height:1.8}</style></head>
<body><main><header><a href="/manga">${escapeHtml(siteName)}</a></header>${body}</main></body></html>`;
}

export function renderMadaraIndex({ siteName, items, query = "", canonical }) {
  const cards = items.map((item) => {
    const cover = item.cover ? `<img src="${escapeHtml(item.cover)}" alt="${escapeHtml(item.title)}">` : "";
    // هيكل Madara الكامل في المصدر (View Source): item-thumb + item-summary + post-title
    // + listing-chapters_wrap بأول الفصول — تقرأه إضافات Mihon/Tachiyomi Madara مباشرة بلا AJAX.
    const chapters = Array.isArray(item.chapters) && item.chapters.length
      ? `<div class="listing-chapters_wrap"><ul class="main version-chap">${item.chapters
          .map((c) => `<li class="wp-manga-chapter"><a href="${escapeHtml(c.href)}">${escapeHtml(c.title)}</a></li>`)
          .join("")}</ul></div>`
      : "";
    return `<div class="page-item-detail c-tabs-item__content"><div class="item-thumb"><a href="${escapeHtml(item.href)}">${cover}</a></div><div class="item-summary"><div class="post-title"><h3><a href="${escapeHtml(item.href)}">${escapeHtml(item.title)}</a></h3></div>${chapters}</div></div>`;
  }).join("");
  const body = `<h1>${query ? `نتائج البحث عن: ${escapeHtml(query)}` : "فهرس المانجا"}</h1><div class="grid">${cards || "<p>لا توجد نتائج.</p>"}</div>`;
  return pageShell({ siteName, title: query ? `بحث ${query}` : "فهرس المانجا", description: "أعمال من مستودعات JSON العامة والمصدر الحر", body, canonical });
}

export function renderMadaraWork({ siteName, manga, chapters, canonical }) {
  const cover = manga.cover ? `<img src="${escapeHtml(manga.cover)}" alt="${escapeHtml(manga.title)}" style="max-width:240px">` : "";
  const chapterItems = chapters.map((chapter) => `<li class="wp-manga-chapter"><a href="${escapeHtml(chapter.href)}">${escapeHtml(chapter.title)}</a></li>`).join("");
  const body = `<article><h1>${escapeHtml(manga.title)}</h1>${cover}<p class="description">${escapeHtml(manga.description || "")}</p><section class="listing-chapters_wrap"><h2>الفصول</h2><ul class="main version-chap">${chapterItems}</ul></section></article>`;
  return pageShell({ siteName, title: manga.title, description: manga.description, image: manga.cover, body, canonical });
}

export function renderMadaraChapter({ siteName, manga, chapter, pages, canonical }) {
  const images = pages.map((url, index) => `<img class="wp-manga-chapter-img" src="${escapeHtml(url)}" data-src="${escapeHtml(url)}" alt="${escapeHtml(manga.title)} · ${index + 1}" loading="${index < 2 ? "eager" : "lazy"}">`).join("");
  const body = `<article><h1>${escapeHtml(manga.title)} — ${escapeHtml(chapter.title)}</h1><div class="reading-content">${images || "<p>لا توجد صفحات لهذا الفصل.</p>"}</div></article>`;
  return pageShell({ siteName, title: `${manga.title} ${chapter.title}`, description: `${manga.title}، ${chapter.title}`, image: manga.cover, body, canonical });
}
