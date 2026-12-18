// MUSASHI ANIME forum — original code, Musashi identity.
// Sections/topics/replies/ratings/likes/moderation on the same site accounts.
// Persistence: data/forum.json inside the preserved data dir (atomic tmp+rename,
// same pattern as data/store.json). No video files are stored: a YouTube link is
// validated down to its 11-char id and the client embeds it via youtube-nocookie.
// This module is wired from server.js with a single hook; all account/session/
// notification behaviour is injected so the forum reuses the existing systems.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';

/* Default sections are structure, not content: they seed empty and every
   count shown to users is computed from real topics/replies. */
export const DEFAULT_SECTIONS = [
  { slug: 'general', title: 'النقاش العام', desc: 'كل ما يخص الأنمي والمانغا: آراء، أخبار تناقشها بنفسك، ومواضيع مفتوحة.', icon: 'chat' },
  { slug: 'season', title: 'موسم الأنمي', desc: 'حلقات الموسم الحالي، انطباعات أسبوعية، وتوقعات لما هو قادم.', icon: 'flame' },
  { slug: 'theories', title: 'نظريات وتوقعات', desc: 'نظرياتك عن القصص والشخصيات والنهايات — مع تنبيه الحرق عند الحاجة.', icon: 'spark' },
  { slug: 'recommendations', title: 'ترشيحات الأعضاء', desc: 'رشّح عملًا أعجبك أو اطلب ترشيحًا على ذوقك من أعضاء موساشي.', icon: 'heart' },
  { slug: 'manga', title: 'المانغا والروايات', desc: 'نقاش المانغا والروايات الخفيفة والويب تون وكل ما يُقرأ.', icon: 'book' },
  { slug: 'videos', title: 'فيديوهات وتريلرات', desc: 'شارك تريلرًا أو فيديو برابط يوتيوب وناقشه مع الأعضاء.', icon: 'play' },
  { slug: 'help', title: 'مساعدة واقتراحات', desc: 'أسئلة عن الموقع واقتراحات تطوير موساشي أنمي.', icon: 'megaphone' }
];

const YT_ID_RE = /^[A-Za-z0-9_-]{11}$/;
const YT_HOSTS = new Set(['youtube.com', 'www.youtube.com', 'm.youtube.com',
  'music.youtube.com', 'youtube-nocookie.com', 'www.youtube-nocookie.com', 'youtu.be']);
/* Validate a YouTube link down to its video id — nothing else is kept, and no
   other host/path can ever become an embed. Returns '' when not a valid link. */
export function youtubeIdFrom(raw) {
  const v = String(raw ?? '').trim();
  if (!v) return '';
  if (YT_ID_RE.test(v)) return v; // bare id pasted into the video field
  let u;
  try { u = new URL(v); } catch { return ''; }
  if (u.protocol !== 'https:' && u.protocol !== 'http:') return '';
  if (!YT_HOSTS.has(u.hostname.toLowerCase())) return '';
  const parts = u.pathname.split('/').filter(Boolean);
  let id = '';
  if (u.hostname.toLowerCase() === 'youtu.be') id = parts[0] || '';
  else if (parts[0] === 'watch') id = u.searchParams.get('v') || '';
  else if (['shorts', 'embed', 'live', 'v'].includes(parts[0])) id = parts[1] || '';
  return YT_ID_RE.test(id) ? id : '';
}
const youtubeInText = text => {
  for (const m of String(text || '').matchAll(/https?:\/\/[^\s<>"')]+/g)) {
    const id = youtubeIdFrom(m[0]);
    if (id) return id;
  }
  return '';
};

const isObj = v => !!v && typeof v === 'object' && !Array.isArray(v);
const idList = v => Array.isArray(v)
  ? [...new Set(v.map(x => String(x || '').slice(0, 80)).filter(Boolean))].slice(0, 10000) : [];
const reportList = v => Array.isArray(v) ? v.filter(isObj).map(r => ({
  userId: String(r.userId || '').slice(0, 80),
  reason: String(r.reason || '').slice(0, 300),
  createdAt: Number(r.createdAt) || Date.now()
})).filter(r => r.userId).slice(0, 1000) : [];

export function createForum(deps) {
  const { dataDir, users, notify, saveStore, authUser, isAdmin, readBody, sendJson, clean, safeDecode } = deps;
  const FILE = path.join(dataDir, 'forum.json');
  let data = { version: 1, sections: [], topics: [], replies: [] };

  function normalizeTopic(t) {
    if (!isObj(t) || !t.id || !t.section) return null;
    const ratings = {};
    if (isObj(t.ratings)) for (const [k, v] of Object.entries(t.ratings).slice(0, 10000)) {
      const r = Math.round(Number(v));
      if (k && r >= 1 && r <= 5) ratings[String(k).slice(0, 80)] = r;
    }
    const createdAt = Number(t.createdAt) || Date.now();
    return {
      id: String(t.id).slice(0, 80), section: clean(t.section, 40),
      title: clean(t.title, 140), body: clean(t.body, 8000),
      youtubeId: YT_ID_RE.test(String(t.youtubeId || '')) ? String(t.youtubeId) : '',
      authorId: clean(t.authorId, 80), authorName: clean(t.authorName, 80),
      createdAt, updatedAt: Number(t.updatedAt) || createdAt,
      lastActivityAt: Number(t.lastActivityAt) || createdAt,
      pinned: !!t.pinned, locked: !!t.locked,
      views: Math.max(0, Math.floor(Number(t.views) || 0)),
      likes: idList(t.likes), likeNotified: idList(t.likeNotified),
      ratings, reports: reportList(t.reports)
    };
  }
  function normalizeReply(r) {
    if (!isObj(r) || !r.id || !r.topicId) return null;
    const createdAt = Number(r.createdAt) || Date.now();
    return {
      id: String(r.id).slice(0, 80), topicId: String(r.topicId).slice(0, 80),
      body: clean(r.body, 4000),
      youtubeId: YT_ID_RE.test(String(r.youtubeId || '')) ? String(r.youtubeId) : '',
      authorId: clean(r.authorId, 80), authorName: clean(r.authorName, 80),
      createdAt, updatedAt: Number(r.updatedAt) || createdAt,
      likes: idList(r.likes), likeNotified: idList(r.likeNotified),
      reports: reportList(r.reports)
    };
  }
  function ensureSections() {
    const have = new Set(data.sections.map(s => s.slug));
    for (const s of DEFAULT_SECTIONS) if (!have.has(s.slug)) data.sections.push({ ...s });
    // keep the seeded order first, any future custom sections after
    const order = new Map(DEFAULT_SECTIONS.map((s, i) => [s.slug, i]));
    data.sections.sort((a, b) => (order.get(a.slug) ?? 99) - (order.get(b.slug) ?? 99));
  }
  function load() {
    try {
      const raw = fs.readFileSync(FILE, 'utf8');
      const j = JSON.parse(raw);
      data = {
        version: 1,
        sections: Array.isArray(j?.sections) ? j.sections.filter(isObj).map(s => ({
          slug: clean(s.slug, 40), title: clean(s.title, 80), desc: clean(s.desc, 300),
          icon: clean(s.icon, 30) || 'chat'
        })).filter(s => s.slug && s.title) : [],
        topics: Array.isArray(j?.topics) ? j.topics.map(normalizeTopic).filter(Boolean).slice(-20000) : [],
        replies: Array.isArray(j?.replies) ? j.replies.map(normalizeReply).filter(Boolean).slice(-100000) : []
      };
    } catch (e) {
      data = { version: 1, sections: [], topics: [], replies: [] };
      if (e && e.code !== 'ENOENT') {
        // never silently destroy a corrupt forum file: keep a copy beside it
        try { fs.copyFileSync(FILE, `${FILE}.corrupt-${Date.now()}`); } catch {}
        console.error('forum.json unreadable, starting empty (backup kept):', e.message);
      }
    }
    ensureSections();
    return data;
  }
  function save() {
    fs.mkdirSync(dataDir, { recursive: true });
    const tmp = FILE + '.tmp';
    fs.writeFileSync(tmp, JSON.stringify(data, null, 2));
    fs.renameSync(tmp, FILE);
  }
  load();

  /* ---- rate limits (per account; guests never write) ---- */
  const hits = new Map();
  function limited(key, limit, windowMs) {
    const now = Date.now();
    if (hits.size > 5000) for (const [k, v] of hits) if (!v.length || now - v[v.length - 1] > windowMs) hits.delete(k);
    const arr = (hits.get(key) || []).filter(t => now - t < windowMs);
    arr.push(now); hits.set(key, arr);
    return arr.length > limit;
  }
  /* ---- view dedupe: one count per viewer per topic per 30 min ---- */
  const viewSeen = new Map();
  function countView(topic, viewerKey) {
    const now = Date.now(), key = `${topic.id}:${viewerKey}`;
    if (viewSeen.size > 20000) for (const [k, t] of viewSeen) if (now - t > 30 * 60_000) viewSeen.delete(k);
    if (now - (viewSeen.get(key) || 0) < 30 * 60_000) return false;
    viewSeen.set(key, now); topic.views += 1; return true;
  }

  const findUser = id => (users() || []).find(u => u.id === id) || null;
  const isMod = (req, user) => isAdmin(req)
    || !!(user && !user.banned && (user.role === 'admin' || user.role === 'editor'));
  function authorOf(item) {
    const u = item.authorId ? findUser(item.authorId) : null;
    if (u && !u.banned) return { id: u.id, name: u.name, username: u.username || '',
      avatar: u.avatar || '', role: u.role || 'member' };
    return { id: item.authorId || '', name: item.authorName || 'عضو موساشي',
      username: '', avatar: '', role: 'member' };
  }
  const ratingOf = t => {
    const vals = Object.values(t.ratings || {});
    return { ratingCount: vals.length,
      ratingAvg: vals.length ? Math.round(vals.reduce((s, v) => s + v, 0) / vals.length * 10) / 10 : 0 };
  };
  const repliesOf = topicId => data.replies.filter(r => r.topicId === topicId);
  function topicSummary(t, viewer, mod) {
    const rs = repliesOf(t.id);
    const last = rs.length ? rs.reduce((a, b) => (b.createdAt > a.createdAt ? b : a)) : null;
    return {
      id: t.id, section: t.section, title: t.title,
      excerpt: t.body.replace(/\s+/g, ' ').slice(0, 180),
      youtubeId: t.youtubeId, author: authorOf(t),
      createdAt: t.createdAt, updatedAt: t.updatedAt, lastActivityAt: t.lastActivityAt,
      pinned: t.pinned, locked: t.locked, views: t.views,
      replyCount: rs.length, likeCount: t.likes.length,
      likedByMe: !!(viewer && t.likes.includes(viewer.id)),
      ...ratingOf(t), myRating: viewer ? (t.ratings[viewer.id] || 0) : 0,
      isMine: !!(viewer && viewer.id === t.authorId),
      lastReplyBy: last ? authorOf(last).name : '',
      ...(mod ? { reportCount: t.reports.length } : {})
    };
  }
  function topicFull(t, viewer, mod) {
    return { ...topicSummary(t, viewer, mod), body: t.body,
      canModerate: mod, canEdit: mod || !!(viewer && viewer.id === t.authorId) };
  }
  function replyPublic(r, viewer, mod) {
    return {
      id: r.id, topicId: r.topicId, body: r.body, youtubeId: r.youtubeId,
      author: authorOf(r), createdAt: r.createdAt, updatedAt: r.updatedAt,
      likeCount: r.likes.length, likedByMe: !!(viewer && r.likes.includes(viewer.id)),
      isMine: !!(viewer && viewer.id === r.authorId),
      canEdit: mod || !!(viewer && viewer.id === r.authorId),
      ...(mod ? { reportCount: r.reports.length } : {})
    };
  }
  function sectionPublic(s, viewer, mod) {
    const ts = data.topics.filter(t => t.section === s.slug);
    const ids = new Set(ts.map(t => t.id));
    const last = ts.length ? [...ts].sort((a, b) => b.lastActivityAt - a.lastActivityAt)[0] : null;
    return { ...s, topicCount: ts.length,
      replyCount: data.replies.filter(r => ids.has(r.topicId)).length,
      lastTopic: last ? topicSummary(last, viewer, mod) : null };
  }
  const sortTopics = (list, sort) => [...list].sort((a, b) => {
    if (a.pinned !== b.pinned) return a.pinned ? -1 : 1;
    if (sort === 'new') return b.createdAt - a.createdAt;
    if (sort === 'top') {
      const score = t => t.likes.length * 2 + ratingOf(t).ratingAvg * ratingOf(t).ratingCount
        + repliesOf(t.id).length;
      return score(b) - score(a) || b.lastActivityAt - a.lastActivityAt;
    }
    return b.lastActivityAt - a.lastActivityAt; // active
  });

  function notifyMentions(text, fromUser, href, kindLabel, dedupeBase, skipIds = []) {
    const names = new Set([...String(text || '').matchAll(/@([A-Za-z0-9_.-]{3,30})/g)]
      .map(m => m[1].toLowerCase()));
    let sent = false;
    for (const name of names) {
      const u = (users() || []).find(x => (x.username || '').toLowerCase() === name && !x.banned);
      if (u && u.id !== fromUser.id && !skipIds.includes(u.id)) {
        if (notify(u.id, 'mention', `ذُكرت في ${kindLabel}`,
          `${fromUser.name} ذكرك: ${String(text).slice(0, 120)}`, href, `${dedupeBase}:${u.id}`)) sent = true;
      }
    }
    return sent;
  }
  function notifyMods(title, body, href, dedupeKey) {
    let sent = false;
    for (const u of users() || []) {
      if (!u.banned && (u.role === 'admin' || u.role === 'editor'))
        if (notify(u.id, 'forum_report', title, body, href, dedupeKey ? `${dedupeKey}:${u.id}` : '')) sent = true;
    }
    return sent;
  }
  const persistNotifications = () => { try { saveStore(); } catch {} };

  function requireUser(req, res) {
    const u = authUser(req); // sessions only ever match verified accounts
    if (!u) { sendJson(res, 401, { error: 'not_logged_in', message: 'سجّل الدخول أولًا للمشاركة في المنتدى.' }); return null; }
    if (u.banned) { sendJson(res, 403, { error: 'banned', message: 'هذا الحساب محظور.' }); return null; }
    if (u.emailVerified === false) {
      sendJson(res, 403, { error: 'email_unverified', message: 'أكّد بريدك الإلكتروني أولًا للمشاركة في المنتدى.' });
      return null;
    }
    return u;
  }
  /* Resolve the video field: explicit link must validate; empty falls back to
     the first valid YouTube link inside the text. Only the id is stored. */
  function resolveYoutube(res, field, body) {
    const raw = clean(field, 600);
    if (raw) {
      const id = youtubeIdFrom(raw);
      if (!id) {
        sendJson(res, 400, { error: 'bad_youtube', message: 'رابط الفيديو غير صحيح. الصق رابط فيديو يوتيوب كاملًا أو اترك الحقل فارغًا.' });
        return null;
      }
      return id;
    }
    return youtubeInText(body);
  }

  async function handle(req, res, { p, url, ip }) {
    if (p !== '/api/forum' && !p.startsWith('/api/forum/')) return false;
    const viewer = authUser(req);
    const me = viewer && !viewer.banned ? viewer : null;
    const mod = isMod(req, me);
    const rest = p.slice('/api/forum'.length).split('/').filter(Boolean).map(safeDecode);
    const page = () => ({
      limit: Math.max(1, Math.min(50, Math.floor(Number(url.searchParams.get('limit'))) || 20)),
      offset: Math.max(0, Math.floor(Number(url.searchParams.get('offset'))) || 0)
    });

    /* GET /api/forum — sections + real stats + latest activity */
    if (!rest.length && req.method === 'GET') {
      const latest = sortTopics(data.topics, 'active').slice(0, 8)
        .map(t => topicSummary(t, me, mod));
      return sendJson(res, 200, {
        sections: data.sections.map(s => sectionPublic(s, me, mod)),
        stats: { topics: data.topics.length, replies: data.replies.length,
          members: (users() || []).filter(u => !u.banned && u.emailVerified !== false).length },
        latest,
        me: me ? { id: me.id, role: me.role || 'member', canModerate: mod } : null
      }), true;
    }
    /* GET /api/forum/search?q= — topic search across sections */
    if (rest[0] === 'search' && rest.length === 1 && req.method === 'GET') {
      const q = clean(url.searchParams.get('q'), 100).toLowerCase();
      if (q.length < 2) return sendJson(res, 400, { error: 'q_required', message: 'اكتب حرفين على الأقل للبحث.' }), true;
      const found = sortTopics(data.topics.filter(t =>
        `${t.title} ${t.body}`.toLowerCase().includes(q)), 'active');
      const { limit, offset } = page();
      return sendJson(res, 200, { items: found.slice(offset, offset + limit)
        .map(t => topicSummary(t, me, mod)), total: found.length }), true;
    }
    /* GET /api/forum/me — my topics / liked topics / recent replies */
    if (rest[0] === 'me' && rest.length === 1 && req.method === 'GET') {
      const u = requireUser(req, res); if (!u) return true;
      const mine = sortTopics(data.topics.filter(t => t.authorId === u.id), 'active');
      const liked = sortTopics(data.topics.filter(t => t.likes.includes(u.id)), 'active');
      const myReplies = data.replies.filter(r => r.authorId === u.id)
        .sort((a, b) => b.createdAt - a.createdAt).slice(0, 20)
        .map(r => { const t = data.topics.find(x => x.id === r.topicId);
          return { id: r.id, topicId: r.topicId, topicTitle: t ? t.title : '',
            excerpt: r.body.replace(/\s+/g, ' ').slice(0, 140), createdAt: r.createdAt }; })
        .filter(r => r.topicTitle);
      return sendJson(res, 200, {
        topics: mine.slice(0, 50).map(t => topicSummary(t, me, mod)),
        liked: liked.slice(0, 50).map(t => topicSummary(t, me, mod)),
        replies: myReplies,
        counts: { topics: mine.length, replies: data.replies.filter(r => r.authorId === u.id).length }
      }), true;
    }
    /* GET /api/forum/sections/:slug */
    if (rest[0] === 'sections' && rest.length === 2 && req.method === 'GET') {
      const s = data.sections.find(x => x.slug === rest[1]);
      if (!s) return sendJson(res, 404, { error: 'not_found', message: 'هذا القسم غير موجود.' }), true;
      const sort = ['new', 'top', 'active'].includes(url.searchParams.get('sort'))
        ? url.searchParams.get('sort') : 'active';
      const all = sortTopics(data.topics.filter(t => t.section === s.slug), sort);
      const { limit, offset } = page();
      return sendJson(res, 200, { section: sectionPublic(s, me, mod), sort,
        items: all.slice(offset, offset + limit).map(t => topicSummary(t, me, mod)),
        total: all.length }), true;
    }
    /* POST /api/forum/topics */
    if (rest[0] === 'topics' && rest.length === 1 && req.method === 'POST') {
      const u = requireUser(req, res); if (!u) return true;
      const b = await readBody(req);
      const section = clean(b.section, 40);
      const title = clean(b.title, 140), body = clean(b.body, 8000);
      if (!data.sections.some(s => s.slug === section))
        return sendJson(res, 400, { error: 'bad_section', message: 'اختر قسمًا صحيحًا للموضوع.' }), true;
      if (title.length < 4) return sendJson(res, 400, { error: 'title_required', message: 'اكتب عنوانًا واضحًا (4 أحرف على الأقل).' }), true;
      if (body.length < 2) return sendJson(res, 400, { error: 'body_required', message: 'اكتب نص الموضوع.' }), true;
      const youtubeId = resolveYoutube(res, b.youtube, body); if (youtubeId === null) return true;
      if (data.topics.some(t => t.authorId === u.id && t.title === title
          && Date.now() - t.createdAt < 10 * 60_000))
        return sendJson(res, 409, { error: 'duplicate_topic', message: 'نشرت موضوعًا بنفس العنوان قبل قليل.' }), true;
      if (limited(`topic:${u.id}`, 3, 10 * 60_000))
        return sendJson(res, 429, { error: 'rate_limited', message: 'مواضيع كثيرة في وقت قصير، انتظر قليلًا ثم حاول مجددًا.' }), true;
      const now = Date.now();
      const topic = normalizeTopic({ id: crypto.randomUUID(), section, title, body, youtubeId,
        authorId: u.id, authorName: u.name, createdAt: now, updatedAt: now, lastActivityAt: now });
      data.topics.push(topic); save();
      if (notifyMentions(`${title} ${body}`, u, `#/topic/${topic.id}`, 'موضوع بالمنتدى',
        `mention-topic:${topic.id}`)) persistNotifications();
      return sendJson(res, 201, { item: topicFull(topic, me, mod) }), true;
    }
    /* /api/forum/topics/:id[/action] */
    if (rest[0] === 'topics' && rest.length >= 2) {
      const topic = data.topics.find(t => t.id === rest[1]);
      if (!topic) return sendJson(res, 404, { error: 'not_found', message: 'هذا الموضوع غير موجود أو حُذف.' }), true;
      const action = rest[2] || '';

      if (rest.length === 2 && req.method === 'GET') {
        const viewerKey = me ? `u:${me.id}` : `g:${ip}`;
        if (countView(topic, viewerKey)) save();
        const replies = repliesOf(topic.id).sort((a, b) => a.createdAt - b.createdAt);
        const { limit, offset } = page();
        const capped = Math.min(limit, 50);
        return sendJson(res, 200, {
          item: topicFull(topic, me, mod),
          section: (() => { const s = data.sections.find(x => x.slug === topic.section);
            return s ? { slug: s.slug, title: s.title, icon: s.icon } : null; })(),
          replies: replies.slice(offset, offset + capped).map(r => replyPublic(r, me, mod)),
          repliesTotal: replies.length
        }), true;
      }
      if (rest.length === 2 && req.method === 'PUT') {
        const u = requireUser(req, res); if (!u) return true;
        if (!mod && topic.authorId !== u.id)
          return sendJson(res, 403, { error: 'forbidden', message: 'تقدر تعدّل مواضيعك فقط.' }), true;
        if (topic.locked && !mod)
          return sendJson(res, 403, { error: 'locked', message: 'هذا الموضوع مغلق من الإدارة.' }), true;
        const b = await readBody(req);
        const title = clean(b.title, 140), body = clean(b.body, 8000);
        if (title.length < 4 || body.length < 2)
          return sendJson(res, 400, { error: 'title_and_body_required', message: 'العنوان والنص مطلوبان.' }), true;
        const youtubeId = b.youtube === undefined ? topic.youtubeId
          : resolveYoutube(res, b.youtube, body);
        if (youtubeId === null) return true;
        topic.title = title; topic.body = body; topic.youtubeId = youtubeId;
        topic.updatedAt = Date.now(); save();
        return sendJson(res, 200, { item: topicFull(topic, me, mod) }), true;
      }
      if (rest.length === 2 && req.method === 'DELETE') {
        const u = mod ? me : requireUser(req, res); if (!mod && !u) return true;
        if (!mod && topic.authorId !== u.id)
          return sendJson(res, 403, { error: 'forbidden', message: 'تقدر تحذف مواضيعك فقط.' }), true;
        data.topics = data.topics.filter(t => t.id !== topic.id);
        data.replies = data.replies.filter(r => r.topicId !== topic.id);
        save();
        return sendJson(res, 200, { ok: true }), true;
      }
      if (action === 'replies' && rest.length === 3 && req.method === 'POST') {
        const u = requireUser(req, res); if (!u) return true;
        if (topic.locked && !mod)
          return sendJson(res, 403, { error: 'locked', message: 'هذا الموضوع مغلق، لا يمكن إضافة ردود.' }), true;
        const b = await readBody(req);
        const body = clean(b.body, 4000);
        if (!body) return sendJson(res, 400, { error: 'body_required', message: 'اكتب ردّك أولًا.' }), true;
        const youtubeId = resolveYoutube(res, b.youtube, body); if (youtubeId === null) return true;
        if (limited(`reply:${u.id}`, 6, 60_000))
          return sendJson(res, 429, { error: 'rate_limited', message: 'ردود كثيرة في وقت قصير، انتظر قليلًا.' }), true;
        const now = Date.now();
        const reply = normalizeReply({ id: crypto.randomUUID(), topicId: topic.id, body, youtubeId,
          authorId: u.id, authorName: u.name, createdAt: now, updatedAt: now });
        data.replies.push(reply);
        topic.lastActivityAt = now; save();
        let notified = false;
        if (topic.authorId && topic.authorId !== u.id)
          notified = !!notify(topic.authorId, 'forum_reply', 'رد جديد على موضوعك',
            `${u.name}: ${body.slice(0, 120)}`, `#/topic/${topic.id}`) || notified;
        notified = notifyMentions(body, u, `#/topic/${topic.id}`, 'رد بالمنتدى',
          `mention-reply:${reply.id}`, [topic.authorId]) || notified;
        if (notified) persistNotifications();
        return sendJson(res, 201, { item: replyPublic(reply, me, mod),
          topic: topicSummary(topic, me, mod) }), true;
      }
      if (action === 'like' && rest.length === 3 && req.method === 'POST') {
        const u = requireUser(req, res); if (!u) return true;
        if (limited(`like:${u.id}`, 30, 60_000))
          return sendJson(res, 429, { error: 'rate_limited', message: 'انتظر قليلًا ثم حاول مجددًا.' }), true;
        let liked;
        if (topic.likes.includes(u.id)) { topic.likes = topic.likes.filter(id => id !== u.id); liked = false; }
        else {
          topic.likes.push(u.id); liked = true;
          if (topic.authorId && topic.authorId !== u.id && !topic.likeNotified.includes(u.id)) {
            topic.likeNotified.push(u.id);
            if (notify(topic.authorId, 'like', 'إعجاب بموضوعك',
              `${u.name} أعجب بموضوعك: ${topic.title}`, `#/topic/${topic.id}`)) persistNotifications();
          }
        }
        save();
        return sendJson(res, 200, { ok: true, liked, likeCount: topic.likes.length }), true;
      }
      if (action === 'rate' && rest.length === 3 && req.method === 'POST') {
        const u = requireUser(req, res); if (!u) return true;
        const b = await readBody(req);
        const rating = Math.round(Number(b.rating));
        if (!(rating >= 0 && rating <= 5))
          return sendJson(res, 400, { error: 'bad_rating', message: 'اختر تقييمًا من نجمة إلى خمس نجوم.' }), true;
        if (limited(`rate:${u.id}`, 30, 60_000))
          return sendJson(res, 429, { error: 'rate_limited', message: 'انتظر قليلًا ثم حاول مجددًا.' }), true;
        if (rating === 0) delete topic.ratings[u.id]; else topic.ratings[u.id] = rating;
        save();
        return sendJson(res, 200, { ok: true, myRating: rating, ...ratingOf(topic) }), true;
      }
      if (action === 'moderate' && rest.length === 3 && req.method === 'POST') {
        if (!mod && !requireUser(req, res)) return true; // owner token or editor/admin account
        if (!mod) return sendJson(res, 403, { error: 'forbidden', message: 'الإشراف للمحرّرين والمشرفين فقط.' }), true;
        const b = await readBody(req);
        if (b.pinned !== undefined) topic.pinned = !!b.pinned;
        if (b.locked !== undefined) topic.locked = !!b.locked;
        topic.updatedAt = Date.now(); save();
        return sendJson(res, 200, { item: topicFull(topic, me, mod) }), true;
      }
      if (action === 'report' && rest.length === 3 && req.method === 'POST') {
        const u = requireUser(req, res); if (!u) return true;
        if (topic.authorId === u.id)
          return sendJson(res, 400, { error: 'own_topic', message: 'لا يمكنك الإبلاغ عن موضوعك.' }), true;
        const b = await readBody(req);
        const reason = clean(b.reason, 300);
        if (!reason) return sendJson(res, 400, { error: 'reason_required', message: 'اكتب سبب الإبلاغ.' }), true;
        if (limited(`report:${u.id}`, 5, 60_000))
          return sendJson(res, 429, { error: 'rate_limited', message: 'انتظر قليلًا ثم حاول مجددًا.' }), true;
        const existing = topic.reports.find(r => r.userId === u.id);
        if (existing) { existing.reason = reason; existing.createdAt = Date.now(); }
        else topic.reports.push({ userId: u.id, reason, createdAt: Date.now() });
        save();
        if (notifyMods('بلاغ عن موضوع بالمنتدى', `«${topic.title}» — ${reason.slice(0, 120)}`,
          `#/topic/${topic.id}`, `forum-report-topic:${topic.id}`)) persistNotifications();
        return sendJson(res, 200, { ok: true, reportCount: topic.reports.length }), true;
      }
      return sendJson(res, 404, { error: 'not_found' }), true;
    }
    /* /api/forum/replies/:id[/action] */
    if (rest[0] === 'replies' && rest.length >= 2) {
      const reply = data.replies.find(r => r.id === rest[1]);
      if (!reply) return sendJson(res, 404, { error: 'not_found', message: 'هذا الرد غير موجود أو حُذف.' }), true;
      const topic = data.topics.find(t => t.id === reply.topicId);
      const action = rest[2] || '';
      if (rest.length === 2 && req.method === 'PUT') {
        const u = requireUser(req, res); if (!u) return true;
        if (!mod && reply.authorId !== u.id)
          return sendJson(res, 403, { error: 'forbidden', message: 'تقدر تعدّل ردودك فقط.' }), true;
        if (topic?.locked && !mod)
          return sendJson(res, 403, { error: 'locked', message: 'هذا الموضوع مغلق من الإدارة.' }), true;
        const b = await readBody(req);
        const body = clean(b.body, 4000);
        if (!body) return sendJson(res, 400, { error: 'body_required', message: 'اكتب نص الرد.' }), true;
        const youtubeId = b.youtube === undefined ? reply.youtubeId
          : resolveYoutube(res, b.youtube, body);
        if (youtubeId === null) return true;
        reply.body = body; reply.youtubeId = youtubeId; reply.updatedAt = Date.now(); save();
        return sendJson(res, 200, { item: replyPublic(reply, me, mod) }), true;
      }
      if (rest.length === 2 && req.method === 'DELETE') {
        const u = mod ? me : requireUser(req, res); if (!mod && !u) return true;
        if (!mod && reply.authorId !== u.id)
          return sendJson(res, 403, { error: 'forbidden', message: 'تقدر تحذف ردودك فقط.' }), true;
        data.replies = data.replies.filter(r => r.id !== reply.id);
        if (topic) {
          const left = repliesOf(topic.id);
          topic.lastActivityAt = left.length
            ? Math.max(topic.createdAt, ...left.map(r => r.createdAt)) : topic.createdAt;
        }
        save();
        return sendJson(res, 200, { ok: true }), true;
      }
      if (action === 'like' && rest.length === 3 && req.method === 'POST') {
        const u = requireUser(req, res); if (!u) return true;
        if (limited(`like:${u.id}`, 30, 60_000))
          return sendJson(res, 429, { error: 'rate_limited', message: 'انتظر قليلًا ثم حاول مجددًا.' }), true;
        let liked;
        if (reply.likes.includes(u.id)) { reply.likes = reply.likes.filter(id => id !== u.id); liked = false; }
        else {
          reply.likes.push(u.id); liked = true;
          if (reply.authorId && reply.authorId !== u.id && !reply.likeNotified.includes(u.id)) {
            reply.likeNotified.push(u.id);
            if (notify(reply.authorId, 'like', 'إعجاب بردّك',
              `${u.name} أعجب بردّك في المنتدى.`, `#/topic/${reply.topicId}`)) persistNotifications();
          }
        }
        save();
        return sendJson(res, 200, { ok: true, liked, likeCount: reply.likes.length }), true;
      }
      if (action === 'report' && rest.length === 3 && req.method === 'POST') {
        const u = requireUser(req, res); if (!u) return true;
        if (reply.authorId === u.id)
          return sendJson(res, 400, { error: 'own_reply', message: 'لا يمكنك الإبلاغ عن ردّك.' }), true;
        const b = await readBody(req);
        const reason = clean(b.reason, 300);
        if (!reason) return sendJson(res, 400, { error: 'reason_required', message: 'اكتب سبب الإبلاغ.' }), true;
        if (limited(`report:${u.id}`, 5, 60_000))
          return sendJson(res, 429, { error: 'rate_limited', message: 'انتظر قليلًا ثم حاول مجددًا.' }), true;
        const existing = reply.reports.find(r => r.userId === u.id);
        if (existing) { existing.reason = reason; existing.createdAt = Date.now(); }
        else reply.reports.push({ userId: u.id, reason, createdAt: Date.now() });
        save();
        if (notifyMods('بلاغ عن رد بالمنتدى', reason.slice(0, 160),
          `#/topic/${reply.topicId}`, `forum-report-reply:${reply.id}`)) persistNotifications();
        return sendJson(res, 200, { ok: true, reportCount: reply.reports.length }), true;
      }
      return sendJson(res, 404, { error: 'not_found' }), true;
    }
    return sendJson(res, 404, { error: 'not_found' }), true;
  }

  return { handle, load, _data: () => data, _file: FILE };
}
