
/* ===== حركات زجاجية سائلة (مفوّضة، بلا لمس منطق الحفظ/التسجيل) =====
 * 1) حبة زجاجية تنزلق/تتمدد بين تبويبات المكتبة والملف (transform فقط):
 *    العرض يُضبط مرة عند القياس، والحركة translateX + scaleX من الموضع
 *    السابق المحفوظ لأن render() يعيد بناء DOM عند كل تبديل.
 * 2) زر «احفظ للقراءة» مغناطيسي خفيف عند مؤشر دقيق فقط.
 * 3) مرآة تقدّم الحفظ الحي: نسبة شريط [data-dl-bar] القائم تُنسخ إلى
 *    زر .saving (تعبئة + نسبة) وإلى aria-valuenow، ونبضة نجاح واحدة
 *    عند انتقال saving→saved. لا تغيير في منطق الحفظ نفسه.
 * كل شيء يحترم prefers-reduced-motion، ولا يغيّر aria/لمس/كيبورد. */
(function () {
  if (typeof document === 'undefined' || typeof window === 'undefined') return;
  var reduced = function () {
    return !!(window.matchMedia &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches);
  };
  var finePointer = function () {
    return !!(window.matchMedia &&
      window.matchMedia('(hover: hover) and (pointer: fine)').matches);
  };
  var lastPill = {};   /* مفتاح الحاوية -> {x,w} لانزلاق ما بعد render */
  var savingSeen = {}; /* مفتاح فصل كان .saving لنبضة النجاح مرة واحدة */
  var scheduled = false;

  function placePill(box) {
    var active = box.querySelector('button.on') ||
      box.querySelector('button[aria-selected="true"]');
    if (!active) return;
    var pill = box.querySelector('.glass-tab-pill');
    if (!pill) {
      pill = document.createElement('span');
      pill.className = 'glass-tab-pill';
      pill.setAttribute('aria-hidden', 'true');
      box.insertBefore(pill, box.firstChild);
    }
    var key = box.className.indexOf('profile-tabs') >= 0 ? 'profile' : 'tabs';
    var x = active.offsetLeft, w = active.offsetWidth;
    if (!w) return;
    var prev = lastPill[key];
    pill.style.width = w + 'px';
    if (prev && !reduced() &&
        (Math.abs(prev.x - x) > 1 || Math.abs(prev.w - w) > 1)) {
      /* ابدأ من موضع/عرض التبويب السابق ثم انزلق وتمدد للحالي */
      pill.style.transition = 'none';
      pill.style.transform = 'translateX(' + prev.x + 'px) scaleX(' +
        (prev.w / w) + ') scaleY(.92)';
      void pill.offsetWidth; /* تثبيت البداية قبل الانتقال */
      pill.style.transition = '';
      pill.style.transform = 'translateX(' + x + 'px) scaleX(1) scaleY(1)';
    } else if (pill.dataset.pos !== x + ':' + w) {
      pill.style.transform = 'translateX(' + x + 'px)';
    }
    pill.dataset.pos = x + ':' + w;
    lastPill[key] = { x: x, w: w };
    document.documentElement.classList.add('glass-tabs-ready');
  }

  function mirrorSaveProgress() {
    var pctByKey = {};
    document.querySelectorAll('[data-dl-bar]').forEach(function (bar) {
      var pct = Math.max(0, Math.min(100,
        parseFloat(bar.style.width) || 0));
      pctByKey[bar.getAttribute('data-dl-bar')] = pct;
      var track = bar.parentElement;
      if (track && track.classList.contains('progress')) {
        track.setAttribute('role', 'progressbar');
        track.setAttribute('aria-valuemin', '0');
        track.setAttribute('aria-valuemax', '100');
        track.setAttribute('aria-valuenow', String(Math.round(pct)));
      }
    });
    document.querySelectorAll(
      '.save-chapter-btn.saving,.reader-save-float.saving'
    ).forEach(function (btn) {
      var key = btn.getAttribute('data-id') + ':' +
        btn.getAttribute('data-ch');
      savingSeen[key] = true;
      var pct = pctByKey[key];
      if (pct == null) return; /* لا شريط ظاهر: يبقى النبض وحده */
      if (btn.dataset.glassPct !== String(pct)) {
        btn.dataset.glassPct = String(pct);
        btn.style.setProperty('--save-pct', String(pct / 100));
      }
      var badge = btn.querySelector('.glass-save-pct');
      if (!badge) {
        badge = document.createElement('span');
        badge.className = 'glass-save-pct';
        badge.setAttribute('aria-hidden', 'true');
        btn.appendChild(badge);
      }
      var label = Math.round(pct) + '٪';
      if (badge.textContent !== label) badge.textContent = label;
    });
    document.querySelectorAll('.save-chapter-btn.saved').forEach(
      function (btn) {
        var key = btn.getAttribute('data-id') + ':' +
          btn.getAttribute('data-ch');
        if (savingSeen[key] && !reduced()) {
          delete savingSeen[key];
          btn.classList.add('glass-saved-pop');
        }
      });
  }

  function enhance() {
    scheduled = false;
    document.querySelectorAll('.tabs,.profile-tabs').forEach(placePill);
    mirrorSaveProgress();
  }
  function schedule() {
    if (scheduled) return;
    scheduled = true;
    /* rAF للسلاسة + مهلة احتياطية إن كُبح rAF (تبويب خلفي/معاينة) */
    if (window.requestAnimationFrame) window.requestAnimationFrame(enhance);
    setTimeout(function () { if (scheduled) enhance(); }, 60);
  }

  /* render() يستبدل #app كاملًا وتقدّم الحفظ يحدّث style مباشرة:
     مراقب واحد مجدول بـrAF يكفي، وفحصه رخيص. */
  if (typeof MutationObserver !== 'undefined' && document.body) {
    new MutationObserver(schedule).observe(document.body, {
      childList: true, subtree: true,
      attributes: true, attributeFilter: ['style', 'class'],
    });
  }
  window.addEventListener('resize', schedule, { passive: true });
  schedule();

  /* مغناطيس خفيف: إزاحة قصوى 3px نحو المؤشر، مؤشر دقيق فقط،
     ويُصفَّر عند المغادرة/اللمس؛ الضغطة المرنة في CSS. */
  var magnetBtn = null;
  function clearMagnet() {
    if (!magnetBtn) return;
    magnetBtn.style.setProperty('--mag-x', '0px');
    magnetBtn.style.setProperty('--mag-y', '0px');
    magnetBtn = null;
  }
  document.addEventListener('pointermove', function (e) {
    if (e.pointerType !== 'mouse' || reduced() || !finePointer()) return;
    var btn = e.target && e.target.closest
      ? e.target.closest('.save-chapter-btn,.reader-save-float') : null;
    if (!btn || btn.classList.contains('saving')) { clearMagnet(); return; }
    var r = btn.getBoundingClientRect();
    if (!r.width || !r.height) return;
    var dx = (e.clientX - (r.left + r.width / 2)) / r.width;
    var dy = (e.clientY - (r.top + r.height / 2)) / r.height;
    if (magnetBtn && magnetBtn !== btn) clearMagnet();
    magnetBtn = btn;
    btn.style.setProperty('--mag-x',
      (Math.max(-1, Math.min(1, dx)) * 3).toFixed(1) + 'px');
    btn.style.setProperty('--mag-y',
      (Math.max(-1, Math.min(1, dy)) * 2).toFixed(1) + 'px');
  }, { passive: true });
  document.addEventListener('pointerleave', clearMagnet, true);
  document.addEventListener('pointerdown', function (e) {
    if (e.pointerType !== 'mouse') clearMagnet();
  }, { passive: true });
})();
