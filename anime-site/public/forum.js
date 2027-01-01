/* MUSASHI ANIME forum — original frontend, loaded before app.js so the router
   can call viewForum/viewForumSection/viewTopic on first paint. It reuses the
   app shell globals (api, esc, icon, teamBadge, avatarHtml, toast, me, lang…)
   at call time only; nothing here runs against them at load time. */
'use strict';

const forumAr = () => lang === 'ar';
/* On a direct landing the account may still be loading; wait briefly so the
   posting form does not flash a wrong "log in" state for signed-in members. */
async function forumWaitMe() {
  for (let i = 0; i < 40 && !meLoaded; i++) await new Promise(r => setTimeout(r, 100));
}
const forumOnRoute = prefix => String(currentRoute || '').startsWith(prefix);
function forumAgo(ts) {
  const s = Math.max(0, Math.floor((Date.now() - num(ts)) / 1000));
  const ar = forumAr();
  if (!ts) return '';
  if (s < 60) return ar ? 'الآن' : 'now';
  if (s < 3600) { const m = Math.floor(s / 60); return ar ? `قبل ${fmtNum(m)} دقيقة` : `${m}m ago`; }
  if (s < 86400) { const h = Math.floor(s / 3600); return ar ? `قبل ${fmtNum(h)} ساعة` : `${h}h ago`; }
  if (s < 30 * 86400) { const d = Math.floor(s / 86400); return ar ? `قبل ${fmtNum(d)} يوم` : `${d}d ago`; }
  return fmtDate(ts);
}
/* Same safe mini-markup as news bodies; hashtags search the forum instead. */
function forumBody(text) {
  const paras = String(text || '').split(/\n{2,}/).map(x => x.trim()).filter(Boolean);
  const inline = raw => esc(raw)
    .replace(/!\[([^\]]*)\]\((https:\/\/[^\s)]+|\/(?:anime\/)?media\/[^\s)]+)\)/g,
      (m, alt, url) => `<img class="article-img" src="${url}" alt="${alt}" loading="lazy" decoding="async" referrerpolicy="no-referrer">`)
    .replace(/\[([^\]]+)\]\((https:\/\/[^\s)]+)\)/g,
      (m, label, url) => `<a href="${url}" target="_blank" rel="noopener noreferrer">${label}</a>`)
    .replace(/(^|\s)@([A-Za-z0-9_.-]{3,30})/g,
      (m, pre, name) => `${pre}<a class="mention" href="#/user/${encodeURIComponent(name)}">@${name}</a>`)
    .replace(/(^|\s)#([\p{L}\p{N}_]{2,40})/gu,
      (m, pre, tag) => `${pre}<a class="hashtag" href="#/forum?q=${encodeURIComponent(tag)}">#${tag}</a>`)
    .replace(/\n/g, '<br>');
  return paras.map(x => `<p>${inline(x)}</p>`).join('');
}
const forumYoutube = id => /^[A-Za-z0-9_-]{11}$/.test(String(id || ''))
  ? `<div class="forum-video"><iframe src="https://www.youtube-nocookie.com/embed/${esc(id)}"
      title="${forumAr() ? 'فيديو مرفق بالموضوع' : 'Attached video'}" loading="lazy"
      referrerpolicy="strict-origin-when-cross-origin"
      allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
      allowfullscreen></iframe></div>` : '';
function forumAuthorLine(author, ts, extra = '') {
  const a = author || {};
  const name = a.username
    ? `<a href="#/user/${encodeURIComponent(a.username)}">${esc(a.name || '')}</a>` : esc(a.name || '');
  return `<span class="forum-author">${avatarHtml(a)}<span class="forum-author-txt">
    <b dir="auto">${name}${teamBadge(a.role)}</b>
    <small>${ts ? `<time title="${esc(fmtDate(ts, true))}">${esc(forumAgo(ts))}</time>` : ''}${extra}</small>
  </span></span>`;
}
const forumBadges = t => `${t.pinned ? `<span class="forum-badge pin">${starFill('forum-badge-ic')}${forumAr() ? 'مثبّت' : 'Pinned'}</span>` : ''}
  ${t.locked ? `<span class="forum-badge lock">${icon('lock')}${forumAr() ? 'مغلق' : 'Locked'}</span>` : ''}
  ${num(t.reportCount) ? `<span class="forum-badge report">${icon('flag')}${fmtNum(t.reportCount)} ${forumAr() ? 'بلاغ' : 'reports'}</span>` : ''}`;
function forumTopicRow(t, showSection) {
  const ar = forumAr();
  return `<article class="forum-topic-row" role="link" tabindex="0" data-go="#/topic/${encodeURIComponent(t.id)}">
    ${avatarHtml(t.author || {})}
    <div class="forum-topic-main">
      <h3 dir="auto">${esc(t.title)} ${forumBadges(t)}</h3>
      ${t.excerpt ? `<p dir="auto">${esc(t.excerpt)}</p>` : ''}
      <div class="forum-meta">
        <span dir="auto">${esc(t.author?.name || '')}${teamBadge(t.author?.role)}</span>
        <span>${icon('clock')} ${esc(forumAgo(t.lastActivityAt || t.createdAt))}</span>
        ${showSection && t.sectionTitle ? `<span>${icon('layers')} ${esc(t.sectionTitle)}</span>` : ''}
        ${t.youtubeId ? `<span class="forum-has-video">${icon('play')} ${ar ? 'فيديو' : 'Video'}</span>` : ''}
      </div>
    </div>
    <div class="forum-topic-nums" aria-label="${ar ? 'إحصائيات الموضوع' : 'Topic stats'}">
      <span title="${ar ? 'الردود' : 'Replies'}">${icon('chat')}<b>${fmtNum(t.replyCount)}</b></span>
      <span title="${ar ? 'الإعجاب' : 'Likes'}">${icon('heart')}<b>${fmtNum(t.likeCount)}</b></span>
      ${num(t.ratingCount) ? `<span title="${ar ? 'التقييم' : 'Rating'}">${starFill('forum-star-ic')}<b>${fmtScore(t.ratingAvg)}</b></span>` : ''}
      <span title="${ar ? 'المشاهدات' : 'Views'}">${icon('eye')}<b>${fmtNum(t.views)}</b></span>
    </div>
  </article>`;
}
const forumEmptyTopics = (sectionSlug) => emptyBox(
  forumAr() ? 'لا مواضيع هنا بعد' : 'No topics yet',
  forumAr() ? 'هذا القسم بانتظار أول موضوع حقيقي من الأعضاء — كن أول من يفتح النقاش.'
    : 'This section is waiting for its first real topic from members.', 'chat')
  + (me ? `<p class="empty-acts"><button class="btn sm" type="button" data-forum-new="${esc(sectionSlug || '')}">${icon('plus')} ${forumAr() ? 'افتح أول موضوع' : 'Start the first topic'}</button></p>`
    : `<p class="empty-acts"><a class="btn sm" href="#/login">${icon('user')} ${forumAr() ? 'سجّل الدخول وشارك' : 'Log in to join'}</a></p>`);

/* Saved topics live on this device only (honest local bookmark, no fake sync). */
const forumSavedList = () => arr(store.get('forumSaved', []));
const forumIsSaved = id => forumSavedList().some(x => String(x.id) === String(id));
function forumToggleSaved(topic) {
  let list = forumSavedList();
  if (forumIsSaved(topic.id)) {
    list = list.filter(x => String(x.id) !== String(topic.id));
    toast(forumAr() ? 'أُزيل من محفوظات المنتدى' : 'Removed from saved topics');
  } else {
    list.unshift({ id: topic.id, title: topic.title, section: topic.section, savedAt: Date.now() });
    toast(forumAr() ? 'حُفظ الموضوع عندك' : 'Topic saved on this device');
  }
  store.set('forumSaved', list.slice(0, 100));
  return forumIsSaved(topic.id);
}
async function forumShare(topic) {
  const url = location.origin + location.pathname + '#/topic/' + encodeURIComponent(topic.id);
  try {
    if (navigator.share) { await navigator.share({ title: topic.title, url }); return; }
    throw new Error('no-share');
  } catch (e) {
    if (e && e.name === 'AbortError') return;
    try { await navigator.clipboard.writeText(url); toast(t().copied); }
    catch { toast(url); }
  }
}
function forumConfirm(title, body, confirmLabel, onConfirm) {
  const ar = forumAr();
  openModal(`<h3>${esc(title)}</h3><p class="hint">${esc(body)}</p>
    <div class="forum-modal-acts">
      <button class="btn danger sm" type="button" id="forumConfirmYes">${esc(confirmLabel)}</button>
      <button class="btn plain sm" type="button" id="forumConfirmNo">${t().cancel}</button>
    </div>`);
  $('#forumConfirmNo').onclick = closeModal;
  $('#forumConfirmYes').onclick = async () => { closeModal(); await onConfirm(); };
}
function forumReport(kind, id, after) {
  const ar = forumAr();
  if (!me) { toast(ar ? 'سجّل الدخول للإبلاغ' : 'Log in to report'); location.hash = '#/login'; return; }
  openModal(`<h3>${icon('flag')} ${ar ? 'إبلاغ للإدارة' : 'Report to admins'}</h3>
    <p class="hint">${ar ? 'سيصل بلاغك إلى فريق موساشي لمراجعته.' : 'Your report goes to the Musashi team.'}</p>
    <form class="form" id="forumReportForm">
      <label>${ar ? 'سبب الإبلاغ' : 'Reason'}<textarea name="reason" rows="3" maxlength="300" required
        placeholder="${ar ? 'مثال: إساءة أو سبام أو حرق بدون تنبيه…' : 'e.g. abuse, spam, unmarked spoilers…'}"></textarea></label>
      <div class="forum-modal-acts">
        <button class="btn sm" type="submit">${icon('flag')} ${ar ? 'إرسال البلاغ' : 'Send report'}</button>
        <button class="btn plain sm" type="button" id="forumReportCancel">${t().cancel}</button>
      </div></form>`);
  $('#forumReportCancel').onclick = closeModal;
  $('#forumReportForm').onsubmit = async e => {
    e.preventDefault();
    try {
      await api(`/api/forum/${kind}/${encodeURIComponent(id)}/report`,
        { method: 'POST', body: JSON.stringify({ reason: new FormData(e.currentTarget).get('reason') }) });
      closeModal(); toast(ar ? 'وصل بلاغك، شكرًا' : 'Report sent, thanks');
      if (after) after();
    } catch (err) { toast(err.message); }
  };
}

/* New-topic form (section fixed, or a picker on the forum home). */
function forumNewTopicHtml(sections, fixedSlug) {
  const ar = forumAr();
  if (!me) return `<div class="invite-card forum-invite"><div>
      <h2>${ar ? 'شارك في نقاش موساشي' : 'Join the Musashi discussion'}</h2>
      <p>${ar ? 'القراءة مفتوحة للجميع. سجّل الدخول بحسابك المؤكد لفتح المواضيع والرد والتقييم.'
        : 'Reading is open to everyone. Log in with your verified account to post, reply and rate.'}</p></div>
      <span class="invite-acts"><a class="btn" href="#/login">${icon('user')} ${ar ? 'تسجيل الدخول' : 'Log in'}</a>
      <a class="btn ghost" href="#/register">${ar ? 'إنشاء حساب' : 'Create account'}</a></span></div>`;
  return `<form class="comment-form forum-form" id="forumNewTopic" hidden>
    <h3>${icon('edit')} ${ar ? 'موضوع جديد' : 'New topic'}</h3>
    <div class="form">
      ${fixedSlug ? '' : `<label>${ar ? 'القسم' : 'Section'}<select name="section" required>
        ${arr(sections).map(s => `<option value="${esc(s.slug)}">${esc(s.title)}</option>`).join('')}</select></label>`}
      <label>${ar ? 'عنوان الموضوع' : 'Topic title'}
        <input name="title" maxlength="140" required placeholder="${ar ? 'عنوان واضح يجذب النقاش…' : 'A clear title…'}"></label>
      <label>${ar ? 'نص الموضوع' : 'Topic body'}
        <textarea name="body" rows="6" maxlength="8000" required
          placeholder="${ar ? 'اكتب موضوعك… وتقدر تذكر أي مستخدم بـ @ وسيصله إشعار. عند الحرق اكتب تنبيهًا في البداية.'
            : 'Write your topic… mention anyone with @ and they will be notified.'}"></textarea></label>
      <div class="mention-box"></div>
      <label>${ar ? 'رابط فيديو يوتيوب (اختياري)' : 'YouTube link (optional)'}
        <input name="youtube" type="url" dir="ltr" maxlength="600" placeholder="https://www.youtube.com/watch?v=…">
        <small class="hint">${ar ? 'يُعرض الفيديو داخل الموضوع دون تخزينه على الموقع.' : 'The video plays inside the topic; nothing is stored on the site.'}</small></label>
      <div class="forum-modal-acts">
        <button class="btn sm" type="submit">${icon('send')} ${ar ? 'نشر الموضوع' : 'Post topic'}</button>
        <button class="btn plain sm" type="button" data-forum-cancel>${t().cancel}</button>
      </div>
    </div></form>`;
}
function forumBindNewTopic(root, fixedSlug) {
  const form = root.querySelector('#forumNewTopic');
  const open = slug => {
    if (!me) { location.hash = '#/login'; return; }
    if (!form) return;
    form.hidden = false;
    const sel = form.querySelector('select[name="section"]');
    if (sel && slug) sel.value = slug;
    form.scrollIntoView({ behavior: 'smooth', block: 'start' });
    form.querySelector('input[name="title"]')?.focus({ preventScroll: true });
  };
  root.querySelectorAll('[data-forum-new]').forEach(b => b.onclick = () => open(b.dataset.forumNew || fixedSlug || ''));
  if (!form) return;
  attachMentionAutocomplete(form.querySelector('textarea[name="body"]'), form.querySelector('.mention-box'));
  form.querySelector('[data-forum-cancel]').onclick = () => { form.hidden = true; };
  form.onsubmit = async e => {
    e.preventDefault();
    const fd = new FormData(form);
    const btn = form.querySelector('[type=submit]'); btn.disabled = true;
    try {
      const j = await api('/api/forum/topics', { method: 'POST', body: JSON.stringify({
        section: fixedSlug || fd.get('section'), title: fd.get('title'),
        body: fd.get('body'), youtube: fd.get('youtube') || '' }) });
      toast(forumAr() ? 'نُشر موضوعك في المنتدى' : 'Your topic is live');
      location.hash = '#/topic/' + encodeURIComponent(j.item.id);
    } catch (err) { toast(err.message); btn.disabled = false; }
  };
}

/* ---------- Forum home: #/forum ---------- */
async function viewForum(app) {
  const ar = forumAr();
  app.innerHTML = skeletonLines();
  await forumWaitMe();
  let data;
  try { data = await api('/api/forum'); }
  catch (e) { if (forumOnRoute('forum')) app.innerHTML = errorBox(e); return; }
  if (!forumOnRoute('forum')) return;
  const sections = arr(data.sections);
  const sectionTitle = slug => sections.find(s => s.slug === slug)?.title || '';
  const latest = arr(data.latest).map(t => ({ ...t, sectionTitle: sectionTitle(t.section) }));
  const stats = data.stats || {};
  setMeta((ar ? 'منتدى موساشي' : 'Musashi Forum') + ' | موساشي أنمي',
    ar ? 'نقاشات أعضاء موساشي أنمي: مواضيع وردود وتقييمات وفيديوهات.' : 'Musashi Anime community forum.');
  app.innerHTML = `
    <div class="page-head forum-head">
      <h1>${icon('chat')} ${ar ? 'منتدى موساشي' : 'Musashi Forum'}</h1>
      <p>${ar ? 'بيت النقاش لأعضاء موساشي أنمي: افتح موضوعًا، ردّ، قيّم، واذكر أصدقاءك بـ @ ليصلهم إشعار.'
        : 'The discussion home for Musashi Anime members: start topics, reply, rate, and mention friends with @.'}</p>
      <div class="forum-stats">
        <span>${icon('layers')} <b>${fmtNum(stats.topics)}</b> ${ar ? 'موضوع' : 'topics'}</span>
        <span>${icon('chat')} <b>${fmtNum(stats.replies)}</b> ${ar ? 'رد' : 'replies'}</span>
        <span>${icon('users')} <b>${fmtNum(stats.members)}</b> ${ar ? 'عضو' : 'members'}</span>
        <button class="btn sm forum-new-btn" type="button" data-forum-new="">${icon('plus')} ${ar ? 'موضوع جديد' : 'New topic'}</button>
      </div>
      <form class="forum-search" id="forumSearch" role="search">
        <span class="search-ico">${icon('search')}</span>
        <input name="q" type="search" maxlength="100" autocomplete="off"
          aria-label="${ar ? 'ابحث في مواضيع المنتدى' : 'Search forum topics'}"
          placeholder="${ar ? 'ابحث في مواضيع المنتدى…' : 'Search forum topics…'}">
        <button class="btn plain sm" type="submit">${ar ? 'بحث' : 'Search'}</button>
      </form>
    </div>
    ${forumNewTopicHtml(sections, '')}
    <div id="forumSearchResults"></div>
    <section class="section forum-sections-sec">
      <div class="section-head"><h2>${ar ? 'أقسام المنتدى' : 'Forum sections'}</h2></div>
      <div class="forum-sections">
        ${sections.map(s => `<a class="forum-section-card" href="#/forum/${encodeURIComponent(s.slug)}">
          <span class="forum-section-ic">${icon(s.icon || 'chat')}</span>
          <span class="forum-section-txt"><strong>${esc(s.title)}</strong><small>${esc(s.desc || '')}</small>
            <span class="forum-section-nums">${fmtNum(s.topicCount)} ${ar ? 'موضوع' : 'topics'} · ${fmtNum(s.replyCount)} ${ar ? 'رد' : 'replies'}</span>
            ${s.lastTopic ? `<span class="forum-section-last" dir="auto">${ar ? 'آخر نشاط:' : 'Latest:'} ${esc(s.lastTopic.title)} · ${esc(forumAgo(s.lastTopic.lastActivityAt))}</span>`
              : `<span class="forum-section-last">${ar ? 'لا مواضيع بعد — كن أول من ينشر' : 'No topics yet — be the first'}</span>`}
          </span>${icon('chev', 'ic forum-chev')}</a>`).join('')}
      </div>
    </section>
    <section class="section">
      <div class="section-head"><h2 id="forumFeedTitle">${ar ? 'أحدث نشاط' : 'Latest activity'}</h2></div>
      ${me ? `<div class="tabs forum-tabs" role="tablist">
        <button type="button" class="on" data-forum-tab="latest">${ar ? 'أحدث نشاط' : 'Latest'}</button>
        <button type="button" data-forum-tab="mine">${ar ? 'مواضيعي' : 'My topics'}</button>
        <button type="button" data-forum-tab="liked">${ar ? 'أعجبني' : 'Liked'}</button>
        <button type="button" data-forum-tab="saved">${ar ? 'محفوظة عندي' : 'Saved'}</button>
      </div>` : ''}
      <div id="forumFeed" class="forum-topic-list">
        ${latest.length ? latest.map(t => forumTopicRow(t, true)).join('') : forumEmptyTopics('')}
      </div>
    </section>`;
  forumBindNewTopic(app, '');

  const feed = app.querySelector('#forumFeed');
  let myData = null;
  const drawFeed = async tab => {
    if (tab === 'latest') {
      feed.innerHTML = latest.length ? latest.map(t => forumTopicRow(t, true)).join('') : forumEmptyTopics('');
      forumBindNewTopic(app, ''); return;
    }
    if (tab === 'saved') {
      const saved = forumSavedList();
      feed.innerHTML = saved.length ? saved.map(s => `<article class="forum-topic-row" role="link" tabindex="0"
          data-go="#/topic/${encodeURIComponent(s.id)}"><span class="forum-section-ic">${icon('bookmark')}</span>
          <div class="forum-topic-main"><h3 dir="auto">${esc(s.title)}</h3>
          <div class="forum-meta"><span>${esc(sectionTitle(s.section))}</span>
          <span>${icon('clock')} ${esc(forumAgo(s.savedAt))}</span></div></div></article>`).join('')
        : emptyBox(ar ? 'لا مواضيع محفوظة عندك' : 'No saved topics',
            ar ? 'احفظ أي موضوع من صفحته وسيظهر هنا على هذا الجهاز.' : 'Save any topic and it will appear here on this device.', 'bookmark');
      return;
    }
    feed.innerHTML = skeletonLines();
    try {
      if (!myData) myData = await api('/api/forum/me');
      const items = arr(tab === 'mine' ? myData.topics : myData.liked)
        .map(t => ({ ...t, sectionTitle: sectionTitle(t.section) }));
      feed.innerHTML = items.length ? items.map(t => forumTopicRow(t, true)).join('')
        : emptyBox(tab === 'mine' ? (ar ? 'لم تنشر مواضيع بعد' : 'You have not posted yet')
            : (ar ? 'لم تعجب بأي موضوع بعد' : 'No liked topics yet'),
          ar ? 'مواضيعك وتفاعلاتك الحقيقية ستظهر هنا.' : 'Your real topics and activity will appear here.', 'chat')
          + (tab === 'mine' ? `<p class="empty-acts"><button class="btn sm" type="button" data-forum-new="">${icon('plus')} ${ar ? 'افتح موضوعًا' : 'Start a topic'}</button></p>` : '');
      forumBindNewTopic(app, '');
    } catch (e) { feed.innerHTML = errorBox(e); }
  };
  app.querySelectorAll('[data-forum-tab]').forEach(b => b.onclick = () => {
    app.querySelectorAll('[data-forum-tab]').forEach(x => x.classList.toggle('on', x === b));
    drawFeed(b.dataset.forumTab);
  });

  const runSearch = async q => {
    const box = app.querySelector('#forumSearchResults');
    if (!q || q.trim().length < 2) { box.innerHTML = ''; return; }
    box.innerHTML = `<section class="section">${skeletonLines()}</section>`;
    try {
      const j = await api('/api/forum/search?q=' + encodeURIComponent(q.trim()));
      const items = arr(j.items).map(t => ({ ...t, sectionTitle: sectionTitle(t.section) }));
      box.innerHTML = `<section class="section"><div class="section-head">
          <h2>${ar ? 'نتائج البحث' : 'Search results'}: ${esc(q.trim())}</h2>
          <button class="more" type="button" id="forumSearchClear">${icon('x')} ${ar ? 'مسح' : 'Clear'}</button></div>
        <div class="forum-topic-list">${items.length ? items.map(t => forumTopicRow(t, true)).join('')
          : emptyBox(ar ? 'لا مواضيع مطابقة' : 'No matching topics',
              ar ? 'جرّب كلمات أخرى، أو افتح موضوعًا جديدًا عن بحثك.' : 'Try other words, or start a new topic.', 'search')}</div></section>`;
      box.querySelector('#forumSearchClear').onclick = () => {
        box.innerHTML = ''; app.querySelector('#forumSearch input').value = '';
        if (location.hash.includes('?')) history.replaceState(null, '', '#/forum');
      };
      box.scrollIntoView({ behavior: 'smooth', block: 'start' });
    } catch (e) { box.innerHTML = `<section class="section">${errorBox(e)}</section>`; }
  };
  app.querySelector('#forumSearch').onsubmit = e => {
    e.preventDefault();
    runSearch(new FormData(e.currentTarget).get('q'));
  };
  const qParam = new URLSearchParams((location.hash.split('?')[1] || '')).get('q');
  if (qParam) { app.querySelector('#forumSearch input').value = qParam; runSearch(qParam); }
}

/* ---------- Section: #/forum/:section ---------- */
async function viewForumSection(app, slug) {
  const ar = forumAr();
  app.innerHTML = skeletonLines();
  await forumWaitMe();
  const sortParam = new URLSearchParams((location.hash.split('?')[1] || '')).get('sort');
  let sort = ['new', 'top', 'active'].includes(sortParam) ? sortParam : 'active';
  let data;
  try { data = await api(`/api/forum/sections/${encodeURIComponent(slug)}?sort=${sort}&limit=20`); }
  catch (e) { if (forumOnRoute('forum')) app.innerHTML = errorBox(e); return; }
  if (!forumOnRoute('forum')) return;
  const s = data.section || {};
  let items = arr(data.items), total = num(data.total);
  setMeta(`${s.title || ''} | ${ar ? 'منتدى موساشي' : 'Musashi Forum'}`,
    s.desc || (ar ? 'مواضيع قسم من منتدى موساشي.' : 'Musashi forum section.'));
  app.innerHTML = `
    <nav class="forum-crumbs" aria-label="${ar ? 'مسار التنقل' : 'Breadcrumb'}">
      <a href="#/forum">${icon('chat')} ${ar ? 'المنتدى' : 'Forum'}</a>${icon('chev', 'ic forum-chev')}
      <span aria-current="page">${esc(s.title || '')}</span></nav>
    <div class="page-head forum-head">
      <h1><span class="forum-section-ic inline">${icon(s.icon || 'chat')}</span> ${esc(s.title || '')}</h1>
      <p>${esc(s.desc || '')}</p>
      <div class="forum-stats">
        <span>${icon('layers')} <b>${fmtNum(s.topicCount)}</b> ${ar ? 'موضوع' : 'topics'}</span>
        <span>${icon('chat')} <b>${fmtNum(s.replyCount)}</b> ${ar ? 'رد' : 'replies'}</span>
        <button class="btn sm forum-new-btn" type="button" data-forum-new="${esc(slug)}">${icon('plus')} ${ar ? 'موضوع جديد' : 'New topic'}</button>
      </div>
    </div>
    ${forumNewTopicHtml([s], slug)}
    <div class="tabs forum-tabs" role="tablist" aria-label="${ar ? 'ترتيب المواضيع' : 'Sort topics'}">
      ${[['active', ar ? 'الأحدث نشاطًا' : 'Active'], ['new', ar ? 'الأجدد' : 'Newest'], ['top', ar ? 'الأعلى تفاعلًا' : 'Top']]
        .map(([v, label]) => `<button type="button" data-forum-sort="${v}" class="${sort === v ? 'on' : ''}">${label}</button>`).join('')}
    </div>
    <div id="forumTopics" class="forum-topic-list"></div>
    <p class="forum-more-wrap"><button class="btn plain sm" type="button" id="forumMore" hidden>${t().loadMore}</button></p>`;
  forumBindNewTopic(app, slug);
  const list = app.querySelector('#forumTopics');
  const moreBtn = app.querySelector('#forumMore');
  const draw = () => {
    list.innerHTML = items.length ? items.map(t => forumTopicRow(t, false)).join('') : forumEmptyTopics(slug);
    moreBtn.hidden = items.length >= total;
    forumBindNewTopic(app, slug);
  };
  draw();
  app.querySelectorAll('[data-forum-sort]').forEach(b => b.onclick = async () => {
    sort = b.dataset.forumSort;
    app.querySelectorAll('[data-forum-sort]').forEach(x => x.classList.toggle('on', x === b));
    list.innerHTML = skeletonLines();
    try {
      const j = await api(`/api/forum/sections/${encodeURIComponent(slug)}?sort=${sort}&limit=20`);
      items = arr(j.items); total = num(j.total); draw();
    } catch (e) { list.innerHTML = errorBox(e); }
  });
  moreBtn.onclick = async () => {
    moreBtn.disabled = true;
    try {
      const j = await api(`/api/forum/sections/${encodeURIComponent(slug)}?sort=${sort}&limit=20&offset=${items.length}`);
      items = items.concat(arr(j.items)); total = num(j.total); draw();
    } catch (e) { toast(e.message); }
    moreBtn.disabled = false;
  };
}

/* ---------- Topic: #/topic/:id ---------- */
async function viewTopic(app, id) {
  const ar = forumAr();
  app.innerHTML = skeletonLines();
  await forumWaitMe();
  let data;
  try { data = await api(`/api/forum/topics/${encodeURIComponent(id)}?limit=50`); }
  catch (e) { if (forumOnRoute('topic')) app.innerHTML = errorBox(e); return; }
  if (!forumOnRoute('topic')) return;
  let topic = data.item || {};
  let replies = arr(data.replies);
  let repliesTotal = num(data.repliesTotal);
  const section = data.section || {};
  setMeta(`${topic.title || ''} | ${ar ? 'منتدى موساشي' : 'Musashi Forum'}`,
    String(topic.body || '').replace(/\s+/g, ' ').slice(0, 160));

  const starsHtml = () => `<span class="forum-stars" role="radiogroup"
      aria-label="${ar ? 'قيّم الموضوع' : 'Rate this topic'}">
    ${[1, 2, 3, 4, 5].map(n => `<button type="button" class="forum-star ${num(topic.myRating) >= n ? 'on' : ''}"
      data-forum-rate="${n}" role="radio" aria-checked="${num(topic.myRating) === n}"
      aria-label="${fmtNum(n)} ${ar ? 'نجوم' : 'stars'}">${num(topic.myRating) >= n ? starFill('forum-star-ic') : icon('star')}</button>`).join('')}
    <small>${num(topic.ratingCount) ? `${fmtScore(topic.ratingAvg)} · ${fmtNum(topic.ratingCount)} ${ar ? 'تقييم' : 'ratings'}`
      : (ar ? 'لا تقييمات بعد' : 'No ratings yet')}</small></span>`;

  const replyHtml = r => `<article class="comment forum-reply" data-reply="${esc(r.id)}">
      ${avatarHtml(r.author || {})}
      <div class="forum-reply-main">
        <div class="forum-reply-head"><b dir="auto">${r.author?.username
            ? `<a href="#/user/${encodeURIComponent(r.author.username)}">${esc(r.author.name || '')}</a>`
            : esc(r.author?.name || '')}${teamBadge(r.author?.role)}</b>
          <time title="${esc(fmtDate(r.createdAt, true))}">${esc(forumAgo(r.createdAt))}</time>
          ${num(r.updatedAt) > num(r.createdAt) + 1000 ? `<small class="forum-edited">${ar ? 'معدّل' : 'edited'}</small>` : ''}
          ${num(r.reportCount) ? `<span class="forum-badge report">${icon('flag')}${fmtNum(r.reportCount)}</span>` : ''}
        </div>
        <div class="comment-body forum-body" dir="auto">${forumBody(r.body)}</div>
        ${forumYoutube(r.youtubeId)}
        <div class="comment-acts">
          <button type="button" class="c-act ${r.likedByMe ? 'on' : ''}" data-reply-like="${esc(r.id)}"
            aria-pressed="${!!r.likedByMe}" aria-label="${ar ? 'إعجاب بالرد' : 'Like reply'}">
            ${r.likedByMe ? heartFill() : icon('heart')}<span>${fmtNum(r.likeCount)}</span></button>
          ${!topic.locked || topic.canModerate ? `<button type="button" class="c-act" data-reply-mention="${esc(r.author?.username || '')}">
            ${icon('reply')}<span>${ar ? 'رد' : 'Reply'}</span></button>` : ''}
          ${r.canEdit ? `<button type="button" class="c-act" data-reply-edit="${esc(r.id)}">${icon('edit')}<span>${t().edit}</span></button>
            <button type="button" class="c-act danger" data-reply-del="${esc(r.id)}">${icon('trash')}<span>${t().del}</span></button>` : ''}
          ${!r.isMine ? `<button type="button" class="c-act" data-reply-report="${esc(r.id)}">${icon('flag')}<span>${ar ? 'إبلاغ' : 'Report'}</span></button>` : ''}
        </div>
      </div></article>`;

  const draw = () => {
    app.innerHTML = `
    <nav class="forum-crumbs" aria-label="${ar ? 'مسار التنقل' : 'Breadcrumb'}">
      <a href="#/forum">${icon('chat')} ${ar ? 'المنتدى' : 'Forum'}</a>${icon('chev', 'ic forum-chev')}
      ${section.slug ? `<a href="#/forum/${encodeURIComponent(section.slug)}">${esc(section.title || '')}</a>${icon('chev', 'ic forum-chev')}` : ''}
      <span aria-current="page" dir="auto">${esc(topic.title || '')}</span></nav>
    <article class="forum-topic-full">
      <h1 dir="auto">${esc(topic.title || '')}</h1>
      <div class="forum-topic-badges">${forumBadges(topic)}</div>
      <div class="forum-topic-byline">
        ${forumAuthorLine(topic.author, topic.createdAt,
          ` · ${icon('eye')} ${fmtNum(topic.views)} ${ar ? 'مشاهدة' : 'views'}`)}
        ${num(topic.updatedAt) > num(topic.createdAt) + 1000 ? `<small class="forum-edited">${ar ? 'معدّل' : 'edited'}</small>` : ''}
      </div>
      <div class="article-body forum-body" dir="auto">${forumBody(topic.body)}</div>
      ${forumYoutube(topic.youtubeId)}
      <div class="forum-topic-acts">
        <button type="button" class="c-act ${topic.likedByMe ? 'on' : ''}" id="forumTopicLike"
          aria-pressed="${!!topic.likedByMe}">${topic.likedByMe ? heartFill() : icon('heart')}
          <span>${fmtNum(topic.likeCount)}</span><span>${ar ? 'إعجاب' : 'Like'}</span></button>
        ${starsHtml()}
        <button type="button" class="c-act" id="forumTopicShare">${icon('share')}<span>${t().share}</span></button>
        <button type="button" class="c-act ${forumIsSaved(topic.id) ? 'on' : ''}" id="forumTopicSave"
          aria-pressed="${forumIsSaved(topic.id)}">${icon('bookmark')}
          <span>${forumIsSaved(topic.id) ? t().savedItem : t().save}</span></button>
        ${topic.canEdit ? `<button type="button" class="c-act" id="forumTopicEdit">${icon('edit')}<span>${t().edit}</span></button>
          <button type="button" class="c-act danger" id="forumTopicDel">${icon('trash')}<span>${t().del}</span></button>` : ''}
        ${!topic.isMine ? `<button type="button" class="c-act" id="forumTopicReport">${icon('flag')}<span>${ar ? 'إبلاغ' : 'Report'}</span></button>` : ''}
      </div>
      ${topic.canModerate ? `<div class="forum-modbar" aria-label="${ar ? 'أدوات الإشراف' : 'Moderation'}">
        <strong>${icon('settings')} ${ar ? 'الإشراف' : 'Moderation'}</strong>
        <button type="button" class="btn plain sm" id="forumModPin">${starFill('forum-badge-ic')}
          ${topic.pinned ? (ar ? 'إلغاء التثبيت' : 'Unpin') : (ar ? 'تثبيت الموضوع' : 'Pin topic')}</button>
        <button type="button" class="btn plain sm" id="forumModLock">${icon('lock')}
          ${topic.locked ? (ar ? 'فتح الموضوع' : 'Unlock') : (ar ? 'إغلاق الموضوع' : 'Lock topic')}</button>
        ${num(topic.reportCount) ? `<span class="forum-badge report">${icon('flag')}${fmtNum(topic.reportCount)} ${ar ? 'بلاغ على الموضوع' : 'reports on topic'}</span>` : ''}
      </div>` : ''}
    </article>
    <section class="comments forum-replies-sec">
      <h2>${ar ? 'الردود' : 'Replies'} <small class="forum-count">${fmtNum(repliesTotal)}</small></h2>
      <div id="forumReplies">${replies.length ? replies.map(replyHtml).join('')
        : `<p class="forum-no-replies">${ar ? 'لا ردود بعد — كن أول من يشارك رأيه.' : 'No replies yet — be the first to share your take.'}</p>`}</div>
      <p class="forum-more-wrap"><button class="btn plain sm" type="button" id="forumRepliesMore"
        ${replies.length >= repliesTotal ? 'hidden' : ''}>${t().loadMore}</button></p>
      ${topic.locked && !topic.canModerate
        ? `<div class="forum-locked-note">${icon('lock')} ${ar ? 'هذا الموضوع مغلق من إدارة موساشي، والقراءة متاحة للجميع.' : 'This topic is locked by the Musashi team; reading stays open.'}</div>`
        : me ? `<form class="comment-form forum-form" id="forumReplyForm">
            <h3>${ar ? 'أضف ردّك' : 'Add your reply'}</h3>
            <div class="comment-as">${avatarHtml(me)}<span>${ar ? 'ترد باسم' : 'Replying as'}
              <b>${esc(me.name)}${teamBadge(me.role)}</b></span></div>
            <div class="form">
              <label>${ar ? 'ردّك' : 'Your reply'}
                <textarea name="body" rows="4" maxlength="4000" required
                  placeholder="${ar ? 'اكتب ردّك… وتقدر تذكر أي مستخدم بـ @ وسيصله إشعار' : 'Write your reply… mention anyone with @'}"></textarea></label>
              <div class="mention-box"></div>
              <label>${ar ? 'رابط فيديو يوتيوب (اختياري)' : 'YouTube link (optional)'}
                <input name="youtube" type="url" dir="ltr" maxlength="600" placeholder="https://www.youtube.com/watch?v=…"></label>
              <div><button class="btn sm" type="submit">${icon('send')} ${ar ? 'نشر الرد' : 'Post reply'}</button></div>
            </div></form>`
        : `<div class="invite-card forum-invite"><div>
            <h2>${ar ? 'عندك رأي في هذا الموضوع؟' : 'Have a take on this topic?'}</h2>
            <p>${ar ? 'سجّل الدخول بحسابك المؤكد للرد والإعجاب والتقييم.' : 'Log in with your verified account to reply, like and rate.'}</p></div>
            <span class="invite-acts"><a class="btn" href="#/login">${icon('user')} ${ar ? 'تسجيل الدخول' : 'Log in'}</a>
            <a class="btn ghost" href="#/register">${ar ? 'إنشاء حساب' : 'Create account'}</a></span></div>`}
    </section>`;
    bind();
  };

  const needLogin = msg => { toast(msg); location.hash = '#/login'; };
  function bind() {
    const likeBtn = app.querySelector('#forumTopicLike');
    if (likeBtn) likeBtn.onclick = async () => {
      if (!me) return needLogin(ar ? 'سجّل الدخول للإعجاب بالمواضيع' : 'Log in to like topics');
      likeBtn.disabled = true;
      try {
        const j = await api(`/api/forum/topics/${encodeURIComponent(topic.id)}/like`, { method: 'POST', body: '{}' });
        topic.likedByMe = !!j.liked; topic.likeCount = num(j.likeCount); draw();
      } catch (e) { toast(e.message); likeBtn.disabled = false; }
    };
    app.querySelectorAll('[data-forum-rate]').forEach(b => b.onclick = async () => {
      if (!me) return needLogin(ar ? 'سجّل الدخول لتقييم المواضيع' : 'Log in to rate topics');
      const n = num(b.dataset.forumRate);
      const next = num(topic.myRating) === n ? 0 : n; // tap again to clear
      try {
        const j = await api(`/api/forum/topics/${encodeURIComponent(topic.id)}/rate`,
          { method: 'POST', body: JSON.stringify({ rating: next }) });
        topic.myRating = num(j.myRating); topic.ratingAvg = num(j.ratingAvg);
        topic.ratingCount = num(j.ratingCount); draw();
        toast(next ? (ar ? 'شكرًا، سُجّل تقييمك' : 'Thanks, rating saved')
          : (ar ? 'أُلغي تقييمك' : 'Rating cleared'));
      } catch (e) { toast(e.message); }
    });
    const shareBtn = app.querySelector('#forumTopicShare');
    if (shareBtn) shareBtn.onclick = () => forumShare(topic);
    const saveBtn = app.querySelector('#forumTopicSave');
    if (saveBtn) saveBtn.onclick = () => { forumToggleSaved(topic); draw(); };
    const reportBtn = app.querySelector('#forumTopicReport');
    if (reportBtn) reportBtn.onclick = () => forumReport('topics', topic.id);
    const editBtn = app.querySelector('#forumTopicEdit');
    if (editBtn) editBtn.onclick = () => {
      openModal(`<h3>${icon('edit')} ${ar ? 'تعديل الموضوع' : 'Edit topic'}</h3>
        <form class="form" id="forumEditTopic">
          <label>${ar ? 'العنوان' : 'Title'}<input name="title" maxlength="140" required value="${esc(topic.title)}"></label>
          <label>${ar ? 'النص' : 'Body'}<textarea name="body" rows="7" maxlength="8000" required>${esc(topic.body)}</textarea></label>
          <div class="mention-box"></div>
          <label>${ar ? 'رابط فيديو يوتيوب (اختياري)' : 'YouTube link (optional)'}
            <input name="youtube" type="url" dir="ltr" maxlength="600"
              value="${topic.youtubeId ? esc('https://www.youtube.com/watch?v=' + topic.youtubeId) : ''}"
              placeholder="https://www.youtube.com/watch?v=…"></label>
          <div class="forum-modal-acts">
            <button class="btn sm" type="submit">${t().saveBtn}</button>
            <button class="btn plain sm" type="button" id="forumEditCancel">${t().cancel}</button>
          </div></form>`);
      attachMentionAutocomplete($('#forumEditTopic textarea[name="body"]'),
        $('#forumEditTopic .mention-box'));
      $('#forumEditCancel').onclick = closeModal;
      $('#forumEditTopic').onsubmit = async e => {
        e.preventDefault();
        const fd = new FormData(e.currentTarget);
        try {
          const j = await api(`/api/forum/topics/${encodeURIComponent(topic.id)}`, { method: 'PUT',
            body: JSON.stringify({ title: fd.get('title'), body: fd.get('body'), youtube: fd.get('youtube') || '' }) });
          topic = { ...topic, ...j.item }; closeModal(); draw();
          toast(ar ? 'حُفظ تعديل الموضوع' : 'Topic updated');
        } catch (err) { toast(err.message); }
      };
    };
    const delBtn = app.querySelector('#forumTopicDel');
    if (delBtn) delBtn.onclick = () => forumConfirm(
      ar ? 'حذف الموضوع نهائيًا؟' : 'Delete this topic?',
      ar ? 'سيُحذف الموضوع وكل ردوده ولا يمكن التراجع.' : 'The topic and all its replies will be deleted.',
      t().del, async () => {
        try {
          await api(`/api/forum/topics/${encodeURIComponent(topic.id)}`, { method: 'DELETE' });
          toast(ar ? 'حُذف الموضوع' : 'Topic deleted');
          location.hash = section.slug ? '#/forum/' + encodeURIComponent(section.slug) : '#/forum';
        } catch (e) { toast(e.message); }
      });
    const modToggle = async patch => {
      try {
        const j = await api(`/api/forum/topics/${encodeURIComponent(topic.id)}/moderate`,
          { method: 'POST', body: JSON.stringify(patch) });
        topic = { ...topic, ...j.item }; draw();
        toast(ar ? 'تم تحديث إشراف الموضوع' : 'Moderation updated');
      } catch (e) { toast(e.message); }
    };
    const pinBtn = app.querySelector('#forumModPin');
    if (pinBtn) pinBtn.onclick = () => modToggle({ pinned: !topic.pinned });
    const lockBtn = app.querySelector('#forumModLock');
    if (lockBtn) lockBtn.onclick = () => modToggle({ locked: !topic.locked });

    app.querySelectorAll('[data-reply-like]').forEach(b => b.onclick = async () => {
      if (!me) return needLogin(ar ? 'سجّل الدخول للإعجاب بالردود' : 'Log in to like replies');
      b.disabled = true;
      try {
        const j = await api(`/api/forum/replies/${encodeURIComponent(b.dataset.replyLike)}/like`,
          { method: 'POST', body: '{}' });
        const r = replies.find(x => String(x.id) === b.dataset.replyLike);
        if (r) { r.likedByMe = !!j.liked; r.likeCount = num(j.likeCount); }
        draw();
      } catch (e) { toast(e.message); b.disabled = false; }
    });
    app.querySelectorAll('[data-reply-mention]').forEach(b => b.onclick = () => {
      if (!me) return needLogin(ar ? 'سجّل الدخول للرد' : 'Log in to reply');
      const ta = app.querySelector('#forumReplyForm textarea[name="body"]');
      if (!ta) return;
      const mention = b.dataset.replyMention ? '@' + b.dataset.replyMention + ' ' : '';
      if (mention && !ta.value.includes(mention)) ta.value = mention + ta.value;
      ta.focus(); ta.scrollIntoView({ behavior: 'smooth', block: 'center' });
    });
    app.querySelectorAll('[data-reply-report]').forEach(b => b.onclick = () =>
      forumReport('replies', b.dataset.replyReport));
    app.querySelectorAll('[data-reply-edit]').forEach(b => b.onclick = () => {
      const r = replies.find(x => String(x.id) === b.dataset.replyEdit);
      if (!r) return;
      openModal(`<h3>${icon('edit')} ${ar ? 'تعديل الرد' : 'Edit reply'}</h3>
        <form class="form" id="forumEditReply">
          <label>${ar ? 'نص الرد' : 'Reply'}<textarea name="body" rows="5" maxlength="4000" required>${esc(r.body)}</textarea></label>
          <div class="mention-box"></div>
          <label>${ar ? 'رابط فيديو يوتيوب (اختياري)' : 'YouTube link (optional)'}
            <input name="youtube" type="url" dir="ltr" maxlength="600"
              value="${r.youtubeId ? esc('https://www.youtube.com/watch?v=' + r.youtubeId) : ''}"
              placeholder="https://www.youtube.com/watch?v=…"></label>
          <div class="forum-modal-acts">
            <button class="btn sm" type="submit">${t().saveBtn}</button>
            <button class="btn plain sm" type="button" id="forumEditReplyCancel">${t().cancel}</button>
          </div></form>`);
      attachMentionAutocomplete($('#forumEditReply textarea[name="body"]'),
        $('#forumEditReply .mention-box'));
      $('#forumEditReplyCancel').onclick = closeModal;
      $('#forumEditReply').onsubmit = async e => {
        e.preventDefault();
        const fd = new FormData(e.currentTarget);
        try {
          const j = await api(`/api/forum/replies/${encodeURIComponent(r.id)}`, { method: 'PUT',
            body: JSON.stringify({ body: fd.get('body'), youtube: fd.get('youtube') || '' }) });
          Object.assign(r, j.item); closeModal(); draw();
          toast(ar ? 'حُفظ تعديل الرد' : 'Reply updated');
        } catch (err) { toast(err.message); }
      };
    });
    app.querySelectorAll('[data-reply-del]').forEach(b => b.onclick = () => forumConfirm(
      ar ? 'حذف الرد نهائيًا؟' : 'Delete this reply?',
      ar ? 'لا يمكن التراجع عن حذف الرد.' : 'This cannot be undone.', t().del, async () => {
        try {
          await api(`/api/forum/replies/${encodeURIComponent(b.dataset.replyDel)}`, { method: 'DELETE' });
          replies = replies.filter(x => String(x.id) !== b.dataset.replyDel);
          repliesTotal = Math.max(0, repliesTotal - 1); draw();
          toast(ar ? 'حُذف الرد' : 'Reply deleted');
        } catch (e) { toast(e.message); }
      }));
    const moreBtn = app.querySelector('#forumRepliesMore');
    if (moreBtn) moreBtn.onclick = async () => {
      moreBtn.disabled = true;
      try {
        const j = await api(`/api/forum/topics/${encodeURIComponent(topic.id)}?limit=50&offset=${replies.length}`);
        replies = replies.concat(arr(j.replies)); repliesTotal = num(j.repliesTotal); draw();
      } catch (e) { toast(e.message); moreBtn.disabled = false; }
    };
    const form = app.querySelector('#forumReplyForm');
    if (form) {
      attachMentionAutocomplete(form.querySelector('textarea[name="body"]'),
        form.querySelector('.mention-box'));
      form.onsubmit = async e => {
        e.preventDefault();
        const fd = new FormData(form);
        const btn = form.querySelector('[type=submit]'); btn.disabled = true;
        try {
          const j = await api(`/api/forum/topics/${encodeURIComponent(topic.id)}/replies`,
            { method: 'POST', body: JSON.stringify({ body: fd.get('body'), youtube: fd.get('youtube') || '' }) });
          if (j.item) { replies.push(j.item); repliesTotal += 1; }
          if (j.topic) topic = { ...topic, replyCount: j.topic.replyCount, lastActivityAt: j.topic.lastActivityAt };
          draw();
          toast(ar ? 'نُشر ردّك' : 'Reply posted');
          app.querySelector(`[data-reply="${CSS.escape(String(j.item?.id || ''))}"]`)
            ?.scrollIntoView({ behavior: 'smooth', block: 'center' });
        } catch (err) { toast(err.message); btn.disabled = false; }
      };
    }
  }
  draw();
}
