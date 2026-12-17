#!/usr/bin/env node
/*
 * بناء الواجهة (المرحلة 5، وبيانات الإصدار في المرحلة د) — بلا تبعيات.
 *
 * المصدر المنفصل في src/:
 *   src/index.html      قالب HTML (head/body) فيه عنصرا نائب:
 *                       /*__BUILD_CSS__*\/ و /*__BUILD_JS__*\/
 *   src/css/*.css       أنماط، تُجمع بترتيب اسم الملف
 *   src/js/*.js         وحدات JS مرقّمة (00-i18n.js أولًا)، تُجمع
 *                       بترتيب اسم الملف في سكربت واحد بنفس النطاق
 *                       (لا ES modules: نفس سلوك الملف الواحد تمامًا)
 *
 * الناتج: index.html واحد قابل للتشغيل كما كان (PWA/SW/روابط نسبية
 * لا تتغير)، ويُنسخ إلى manga-site.html بجانبه وإلى ../manga-site.html
 * إن وُجدت النسخة الجذرية بجانب مجلد المشروع.
 *
 * بيانات الإصدار (المرحلة د): package.json هو مصدر رقم الإصدار،
 * وreleases.json سجل ملاحظات الإصدارات (أحدث أولًا، عربي/إنجليزي).
 * البناء يحقن APP_VERSION وRELEASE_NOTES في الواجهة، ويولّد
 * version.json (يُفحص عند فتح الموقع)، ويزامن SW_VERSION في sw.js
 * إلى v<major>.<minor>. لرفع إصدار عند النشر: حدّث version في
 * package.json وbackend/package.json، وأضف إدخالًا جديدًا في أول
 * releases.json بنفس الرقم، ثم شغّل البناء وانشر المجلد كاملًا.
 *
 * الاستخدام:
 *   node tools/build.mjs           بناء + نسخ النسخ الثلاث + version.json
 *   node tools/build.mjs --check   تحقق أن index.html وversion.json
 *                                  وSW_VERSION مطابقة للمصدر (رمز 1
 *                                  عند الاختلاف، بلا كتابة)
 *   node tools/build.mjs --no-root بناء دون لمس ../manga-site.html
 */
import fs from 'node:fs';
import crypto from 'node:crypto';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');

function readSorted(dir, ext) {
  return fs.readdirSync(dir)
    .filter((name) => name.endsWith(ext))
    .sort()
    .map((name) => fs.readFileSync(path.join(dir, name), 'utf8'))
    .join('');
}

const VERSION_RE = /^\d+\.\d+\.\d+$/;

/* قراءة بيانات الإصدار والتحقق من اتساقها: أحدث إدخال في
 * releases.json يجب أن يطابق version في package.json، والإدخالات
 * مرتبة تنازليًا وبها عنوان وملاحظات بالعربية والإنجليزية. */
export function releaseData(baseDir = root) {
  const pkg = JSON.parse(fs.readFileSync(
    path.join(baseDir, 'package.json'), 'utf8'));
  const data = JSON.parse(fs.readFileSync(
    path.join(baseDir, 'releases.json'), 'utf8'));
  const releases = data && data.releases;
  if (!VERSION_RE.test(pkg.version || '')) {
    throw new Error('package.json: version غير صالح (x.y.z مطلوب)');
  }
  if (!Array.isArray(releases) || !releases.length) {
    throw new Error('releases.json: releases فارغة');
  }
  const parts = (v) => v.split('.').map(Number);
  releases.forEach((rel, i) => {
    if (!rel || !VERSION_RE.test(rel.version || '') ||
        !/^\d{4}-\d{2}-\d{2}$/.test(rel.date || '') ||
        !rel.title || !rel.title.ar || !rel.title.en ||
        !rel.notes || !Array.isArray(rel.notes.ar) ||
        !Array.isArray(rel.notes.en) ||
        !rel.notes.ar.length ||
        rel.notes.ar.length !== rel.notes.en.length) {
      throw new Error('releases.json: إدخال ناقص عند الفهرس ' + i);
    }
    if (i > 0) {
      const a = parts(releases[i - 1].version), b = parts(rel.version);
      const cmp = a[0] - b[0] || a[1] - b[1] || a[2] - b[2];
      if (cmp <= 0) {
        throw new Error('releases.json: الإدخالات ليست تنازلية (أحدث أولًا)');
      }
    }
  });
  if (releases[0].version !== pkg.version) {
    throw new Error('releases.json: أحدث إصدار ' + releases[0].version +
      ' لا يطابق package.json (' + pkg.version + ')');
  }
  return { version: pkg.version, releases };
}

/* محتوى version.json المولّد: رقم وتاريخ أحدث إصدار وملاحظاته
 * الثنائية، حتى يعرض شريط التحديث وصفحة «ما الجديد؟» ملاحظات
 * الإصدار الجديد قبل تطبيقه. يُقدَّم بلا كاش من الباكند. */
export function versionJsonText(baseDir = root) {
  const { version, releases } = releaseData(baseDir);
  const latest = releases[0];
  return JSON.stringify({
    version,
    date: latest.date,
    title: latest.title,
    notes: latest.notes,
  }, null, 2) + '\n';
}

export function swVersionFor(version) {
  const p = version.split('.');
  return 'v' + p[0] + '.' + p[1];
}

export function buildHtml(baseDir = root) {
  const template = fs.readFileSync(
    path.join(baseDir, 'src', 'index.html'), 'utf8');
  const css = readSorted(path.join(baseDir, 'src', 'css'), '.css');
  let js = readSorted(path.join(baseDir, 'src', 'js'), '.js');
  const { version, releases } = releaseData(baseDir);
  if (!js.includes("'__APP_VERSION__'") ||
      !js.includes('/*__RELEASE_NOTES__*/')) {
    throw new Error('src/js ينقصه عنصر نائب للإصدار/الملاحظات');
  }
  const defaultSources = JSON.parse(fs.readFileSync(
    path.join(baseDir, 'sources.arabic.json'), 'utf8'));
  if (!Array.isArray(defaultSources) || !defaultSources.length) {
    throw new Error('sources.arabic.json: مصفوفة تعريفات فارغة/غير صالحة');
  }
  if (!js.includes('/*__DEFAULT_SOURCES__*/[]')) {
    throw new Error('src/js ينقصه عنصر نائب للمصادر الافتراضية');
  }
  js = js
    .replace("'__APP_VERSION__'", () => JSON.stringify(version))
    .replace('/*__RELEASE_NOTES__*/[]',
      () => JSON.stringify(releases))
    .replace('/*__DEFAULT_SOURCES__*/[]',
      () => JSON.stringify(defaultSources));
  if (/<\/script/i.test(js)) {
    throw new Error('src/js يحتوي </script> — لا يمكن تضمينه بأمان');
  }
  if (/<\/style/i.test(css)) {
    throw new Error('src/css يحتوي </style> — لا يمكن تضمينه بأمان');
  }
  if (!template.includes('/*__BUILD_CSS__*/') ||
      !template.includes('/*__BUILD_JS__*/')) {
    throw new Error('قالب src/index.html ينقصه عنصر نائب للبناء');
  }
  let html = template
    .replace('/*__BUILD_CSS__*/\n', () => css)
    .replace('/*__BUILD_JS__*/\n', () => js);
  /* CSP ببصمات: script/style الداخليان الوحيدان يُسمحان ببصمة
   * sha256 لمحتواهما بالضبط بدل 'unsafe-inline' — أي سكربت أو
   * معالج حدث محقون لاحقًا لا يطابق البصمة فيحظره المتصفح.
   * البصمة على النص بين الوسمين حرفيًا كما سيقرؤه المتصفح. */
  if (!html.includes('__CSP_SCRIPT_HASH__') ||
      !html.includes('__CSP_STYLE_HASH__')) {
    throw new Error('قالب src/index.html ينقصه عنصر نائب لبصمة CSP');
  }
  const hashOf = (tag) => {
    const m = new RegExp('<' + tag + '>([\\s\\S]*?)</' + tag + '>')
      .exec(html);
    if (!m) throw new Error('لا وسم <' + tag + '> داخلي لحساب بصمة CSP');
    return "'sha256-" + crypto.createHash('sha256')
      .update(m[1], 'utf8').digest('base64') + "'";
  };
  html = html
    .replace('__CSP_SCRIPT_HASH__', () => hashOf('script'))
    .replace('__CSP_STYLE_HASH__', () => hashOf('style'));
  return html;
}

function main() {
  const args = process.argv.slice(2);
  const html = buildHtml(root);
  const mainOut = path.join(root, 'index.html');
  const versionOut = path.join(root, 'version.json');
  const versionText = versionJsonText(root);
  const swPath = path.join(root, 'sw.js');
  const swText = fs.readFileSync(swPath, 'utf8');
  const { version } = releaseData(root);
  const swSynced = swText.replace(
    /var SW_VERSION = 'v[0-9.]+';/,
    "var SW_VERSION = '" + swVersionFor(version) + "';");
  if (swSynced === swText &&
      !swText.includes("var SW_VERSION = '" +
        swVersionFor(version) + "';")) {
    console.error('sw.js: تعذّرت مزامنة SW_VERSION');
    process.exit(1);
  }
  if (args.includes('--check')) {
    const current = fs.existsSync(mainOut)
      ? fs.readFileSync(mainOut, 'utf8') : '';
    const currentVersion = fs.existsSync(versionOut)
      ? fs.readFileSync(versionOut, 'utf8') : '';
    if (current !== html || currentVersion !== versionText ||
        swSynced !== swText) {
      console.error('الناتج غير مطابق للمصدر (index.html/version.json/' +
        'sw.js) — شغّل: node tools/build.mjs');
      process.exit(1);
    }
    console.log('index.html وversion.json وSW_VERSION مطابقة للمصدر (' +
      html.length + ' حرفًا، إصدار ' + version + ')');
    return;
  }
  fs.writeFileSync(versionOut, versionText);
  if (swSynced !== swText) fs.writeFileSync(swPath, swSynced);
  const outputs = [mainOut, path.join(root, 'manga-site.html')];
  const rootCopy = path.join(root, '..', 'manga-site.html');
  if (!args.includes('--no-root') && fs.existsSync(rootCopy)) {
    outputs.push(rootCopy);
  }
  for (const out of outputs) fs.writeFileSync(out, html);
  console.log('بُني index.html (' + html.length + ' حرفًا، إصدار ' +
    version + ') وكُتب إلى:');
  console.log('  ' + versionOut);
  for (const out of outputs) console.log('  ' + out);
}

if (process.argv[1] &&
    path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main();
}
