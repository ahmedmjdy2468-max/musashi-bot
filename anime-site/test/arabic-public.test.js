import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const html = fs.readFileSync(path.join(ROOT, 'public', 'index.html'), 'utf8');
const js = fs.readFileSync(path.join(ROOT, 'public', 'app.js'), 'utf8');
const css = fs.readFileSync(path.join(ROOT, 'public', 'styles.css'), 'utf8');
const server = fs.readFileSync(path.join(ROOT, 'server.js'), 'utf8');
const forum = fs.readFileSync(path.join(ROOT, 'public', 'forum.css'), 'utf8');

test('public shell is Arabic RTL with no language switch', () => {
  assert.match(html, /lang="ar"/);
  assert.match(html, /dir="rtl"/);
  assert.doesNotMatch(html, /langBtn|Switch to English|>EN</);
  assert.match(js, /document\.documentElement\.dir = 'rtl'/);
  assert.match(js, /let lang = 'ar'/);
});

test('home puts news, season, characters and team first', () => {
  const homeFn = js.slice(js.indexOf('async function viewHome'), js.indexOf('function startHero'));
  const home = homeFn.slice(homeFn.indexOf('app.innerHTML'));
  const newsAt = home.indexOf('${newsBlock}');
  const seasonAt = home.indexOf("t().seasonNow");
  const charsAt = home.indexOf('${charsBlock}');
  const teamAt = home.indexOf('${teamBlock}');
  assert.ok(newsAt > 0 && seasonAt > newsAt && charsAt > seasonAt && teamAt > charsAt);
  assert.match(home, /railSection\(t\(\)\.seasonNow[\s\S]*'spotlight'/);
  assert.match(home, /teamBadge\('founder'\)/);
  assert.match(js, /\['season', 'calendar', t\(\)\.navSeason\]/);
});

test('season and characters stay readable on the phone', () => {
  assert.match(css, /\.season-lead\.rail\{[^}]*grid-template-columns:repeat\(2,minmax\(0,1fr\)\)/);
  assert.match(css, /\.char-grid\{grid-template-columns:repeat\(2,minmax\(0,1fr\)\)/);
  assert.match(js, /النجمة البنفسجية علامة فريق موساشي/);
  assert.match(js, /t\(\)\.noNews/);
  assert.match(css, /\.filters input\[type="search"\]\{flex:none;[^}]*height:44px\}/);
  assert.match(css, /\.section\.spotlight \.rail\{[^}]*grid-template-columns:repeat\(2,minmax\(0,1fr\)\)/);
  assert.match(css, /\.section\.spotlight \.people-rail\{[^}]*grid-template-columns:repeat\(4,minmax\(0,1fr\)\)/);
  assert.match(css, /\.section\.spotlight \.people-rail \.person-circle\{width:100%\}/);
  assert.match(js, /class="rail home-rail"/);
  assert.match(css, /\.rail\.home-rail\{[^}]*grid-template-columns:repeat\(2,minmax\(0,1fr\)\)/);
  assert.match(css, /\.rail\.home-rail:not\(\.home-rail-all\)>:nth-child\(n\+5\)\{display:none\}/);
});

test('desktop home season and characters show complete cards', () => {
  assert.match(css, /@media\(min-width:1100px\)\{\s*\.section\.spotlight \.rail\.home-rail\{[^}]*grid-template-columns:repeat\(6,minmax\(0,1fr\)\)/);
  assert.match(css, /\.section\.spotlight \.rail\.home-rail>:nth-child\(n\+13\)\{display:none\}/);
  assert.match(css, /@media\(min-width:1100px\)\{[\s\S]*\.section\.spotlight \.people-rail\{[^}]*grid-template-columns:repeat\(6,minmax\(0,1fr\)\)/);
  assert.match(css, /\.section\.spotlight \.people-rail>:nth-child\(n\+13\)\{display:none\}/);
  assert.match(js, /fmtNum\(m\.chapters\)/);
});

test('remaining home rails become complete grids and the phone install prompt stays clear', () => {
  assert.match(css, /@media\(min-width:1100px\)\{\s*\.rail\.home-rail:not\(\.home-rail-all\)\{[^}]*grid-template-columns:repeat\(6,minmax\(0,1fr\)\)/);
  assert.match(css, /\.rail\.home-rail:not\(\.home-rail-all\)>:nth-child\(n\+13\)\{display:none\}/);
  assert.match(css, /body\.has-install main\{padding-bottom:168px\}/);
  assert.match(js, /document\.body\.classList\.add\('has-install'\)/);
});

test('phone news chips stay on one row and season cards keep tidy metadata', () => {
  assert.match(css, /#newsCats\.chip-row\{flex-wrap:nowrap;overflow-x:auto/);
  assert.match(js, /class="card-kind"/);
  assert.match(js, /class="card-state"/);
  assert.match(css, /\.card \.card-sub\{flex-direction:column;flex-wrap:nowrap/);
});

test('titles stay original and public errors stay Arabic without vendor wording', () => {
  assert.match(js, /العناوين تبقى أصلية دائمًا/);
  assert.match(js, /function publicErrorText/);
  assert.match(js, /تعذّر فتح هذا القسم الآن/);
  assert.doesNotMatch(html, /AniList|Jikan|Kitsu|Top 10/);
  assert.ok(html.includes('أفضل الشخصيات') && html.includes('فريق موساشي'));
  assert.match(html, /aria-label="موساشي أنمي"/);
  assert.match(html, /<strong>موساشي <em>أنمي<\/em><\/strong>/);
  assert.doesNotMatch(html, /MUSASHI <em>ANIME<\/em>/);
  assert.match(css, /@media\(max-width:560px\)\{\.brand-text\{display:flex\}/);
  assert.match(css, /\.team-home-card strong\{[^}]*inline-flex/);
  assert.match(js, /searchArticles:'ابحث في المقالات…'/);
  assert.match(js, /تقويم الحلقات/);
  assert.doesNotMatch(js, /تقويم الحلقات ICS/);
  assert.match(server, /رمز تأكيد البريد — موساشي أنمي/);
  assert.match(server, /رمز استعادة كلمة المرور — موساشي أنمي/);
  assert.match(server, /X-WR-CALNAME:موساشي أنمي/);
  assert.doesNotMatch(server, /MUSASHI ANIME/);
  assert.match(css, /@media\(max-width:720px\)\{\s*\.empty-acts\{flex-wrap:nowrap/);
  assert.match(css, /\.news-home \.invite-acts\{flex-wrap:nowrap/);
});

test('public counts, scores, ranks and countdowns use Arabic digits', () => {
  assert.match(js, /function fmtNum/);
  assert.match(js, /function fmtYear/);
  assert.match(js, /useGrouping: false/);
  assert.match(js, /function fmtScore/);
  assert.match(js, /ar-u-nu-arab/);
  assert.match(js, /fmtPad\(h\)/);
  assert.match(js, /class="rank-num">\$\{fmtNum\(i \+ 1\)\}/);
  assert.match(js, /fmtScore\(sc\)/);
  assert.match(js, /founderLabel/);
  assert.doesNotMatch(js, /sc\.toFixed\(1\)/);
  assert.doesNotMatch(js, /Number\(a\.popularity\)\.toLocaleString\(\)/);
});

test('schedule times and heading scores keep a visible colon and decimal mark', () => {
  assert.match(js, /function fmtTime/);
  assert.match(js, /\$\{fmtNum\(h\)\}:\$\{fmtPad\(date\.getMinutes\(\)\)\}/);
  assert.match(js, /sched-time"><b>\$\{fmtTime\(d\)\}/);
  assert.match(css, /\.sched-time b\{[^}]*font-family:var\(--body\)/);
  assert.match(css, /\.top-score b\{[^}]*font-family:var\(--body\)/);
  assert.match(css, /\.score-panel \.big\{[^}]*font-family:var\(--body\)/);
  assert.match(css, /@media\(max-width:720px\)\{[\s\S]*\.sched-time\{min-width:74px\}/);
});

test('progress, countdown, ranks and forum counts keep a visible Arabic zero', () => {
  assert.match(css, /\.prog-label b\{[^}]*font-family:var\(--body\)/);
  assert.match(css, /\.next-ep \.cd\{[^}]*font-family:var\(--body\)/);
  assert.match(css, /\.rank-num\{[^}]*font-family:var\(--body\)/);
  assert.match(forum, /\.forum-stats b\{[^}]*font-family:var\(--body\)/);
});

test('search suggestions, story fallback, and phone news filters stay readable', () => {
  assert.match(js, /c\.title \|\| c\.name\?\.full \|\| c\.name/);
  assert.match(js, /function suggestMeta|const suggestMeta/);
  assert.match(js, /suggestMeta\(a\)/);
  assert.match(js, /fmtYear\(bit\)/);
  assert.match(js, /function fmtCount/);
  assert.match(js, /fmtCount\(all\.length\)\}<small>/);
  assert.match(js, /return 'صفر'/);
  assert.match(css, /\.stat b small\{/);
  assert.match(js, /نتائج البحث/);
  assert.match(js, /افتح صفحة العمل لقراءة القصة/);
  assert.match(js, /story-wait/);
  assert.match(js, /\$\{t\(\)\.ep\} \$\{fmtNum\(ep\)\} — /);
  assert.match(js, /Art Design':'تصميم فني'/);
  assert.match(css, /\.news-filters\{grid-template-columns:minmax\(0,1fr\)\}/);
  assert.match(css, /\.team-empty\{/);
  assert.match(css, /\.stat\.hot b\{color:var\(--accent\)/);
  assert.match(forum, /\.forum-section-nums\{font-family:var\(--body\)\}/);
  assert.match(js, /cache: 'no-store'/);
  assert.match(js, /pollPersonArabic/);
  assert.match(server, /catalogStillWarming/);
  assert.match(server, /publicCache: 0/);
});

test('phone browse filters sit in two even columns so results start sooner', () => {
  assert.match(css, /overflow hardening \+ Arabic story \+ sources ===== \*\//);
  const live = css.replace(/\/\*[\s\S]*?\*\//g, '');
  assert.match(live, /\.filters\{display:grid;grid-template-columns:repeat\(2,minmax\(0,1fr\)\)/);
  assert.match(live, /\.filters label\{flex:none;width:100%/);
  assert.match(live, /\.pass-wrap\{position:relative/);
  assert.match(js, /class="filters" id="filterForm"/);
  assert.match(js, /t\(\)\.fSort/);
});
