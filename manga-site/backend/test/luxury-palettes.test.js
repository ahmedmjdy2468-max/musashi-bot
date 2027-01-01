'use strict';
/* لوحات فاخرة اختيارية: لونان متناغمان + صارخ واحد للأزرار الرئيسية.
   يتحقق من وجود الثيمات الثلاثة، تباين WCAG، حصر --cta بالأزرار
   الرئيسية، المعاينة الحية، وبقاء الافتراضي AMOLED دون تغيير. */
const { test } = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.join(__dirname, '..', '..');
const read = (...p) => fs.readFileSync(path.join(ROOT, ...p), 'utf8');
const css = read('src', 'css', 'app.css');
const nav = read('src', 'js', '40-navigation.js');
const views = read('src', 'js', '70-views-more.js');
const actions = read('src', 'js', '80-actions-reader.js');
const state = read('src', 'js', '30-state-sync.js');
const built = read('index.html');

function lum(hex) {
  const c = [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16) / 255)
    .map(x => x <= 0.03928 ? x / 12.92 : Math.pow((x + 0.055) / 1.055, 2.4));
  return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
}
function contrast(a, b) {
  const x = lum(a), y = lum(b);
  return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
}
function varsOf(block) {
  const out = {};
  for (const m of block.matchAll(/(--[\w-]+):(#[0-9a-fA-F]{6})/g)) out[m[1]] = m[2];
  return out;
}

const LUX = ['lux-cream', 'lux-navy', 'lux-charcoal'];

test('اللوحات الثلاث موجودة CSS وJS وإعدادات وبناء', () => {
  for (const id of LUX) {
    assert.ok(css.includes('body.theme-' + id + '{'), id + ' css');
    assert.ok(nav.includes("'" + id + "':{"), id + ' LUX_THEMES');
    assert.ok(views.includes("'" + id + "'"), id + ' settings');
    assert.ok(built.includes(id), id + ' built index');
  }
  assert.ok(views.includes('luxPalettesHTML'), 'بطاقات معاينة بالإعدادات');
  assert.ok(views.includes('data-lux-preview'), 'معاينة قبل الاختيار');
});

test('تباين WCAG: نص ومخفت ونص زر >= 4.5 في كل لوحة', () => {
  for (const id of LUX) {
    const block = css.match(new RegExp('body\\.theme-' + id + '\\{([^}]*)\\}'))[1];
    const v = varsOf(block);
    assert.ok(contrast(v['--text'], v['--bg']) >= 4.5, id + ' text/bg ' + contrast(v['--text'], v['--bg']));
    assert.ok(contrast(v['--muted'], v['--card']) >= 4.5, id + ' muted/card');
    assert.ok(contrast(v['--faint'], v['--bg']) >= 4.5, id + ' faint/bg');
    const luxLine = nav.match(new RegExp("'" + id + "':\\{([^}]*)\\}"))[1];
    const cta = luxLine.match(/cta:'(#[0-9a-fA-F]{6})'/)[1];
    const onCta = luxLine.match(/onCta:'(#[0-9a-fA-F]{6})'/)[1];
    assert.ok(contrast(cta, onCta) >= 4.5, id + ' cta text ' + contrast(cta, onCta));
  }
});

test('اللون الصارخ للأزرار الرئيسية فقط، والروابط متناغمة', () => {
  for (const sel of ['.btn{', '.save-chapter-btn{', '.reader-save-float{', '.fab{', '.play-btn{']) {
    const i = css.indexOf(sel);
    assert.ok(i >= 0 && css.slice(i, i + 400).includes('background:var(--cta'), sel + ' يستخدم --cta');
  }
  assert.ok(css.includes('a{color:var(--blue)}'), 'الروابط بلون متناغم لا الصارخ');
  assert.ok(nav.includes("root.style.setProperty('--cta',lux?lux.cta:ctaDefault)"),
    'بلا لوحة فاخرة يكون زر الإجراء أخضر');
  assert.ok(nav.includes("var ctaDefault='#2ecc71'"), 'اللون الافتراضي للزر أخضر');
});

test('معاينة حية دون حفظ، والضغط يحفظ، والافتراضي لم يتغير', () => {
  assert.ok(nav.includes('function applySettings(previewTheme)'), 'معاينة مؤقتة');
  assert.ok(actions.includes("closest('[data-lux-preview]')"), 'تمرير/تركيز يعاين');
  assert.ok(actions.includes("ACTIONS['set-theme']"), 'الضغط يختار ويحفظ');
  assert.ok(state.includes("theme:'amoled'"), 'الافتراضي AMOLED كما هو');
});
