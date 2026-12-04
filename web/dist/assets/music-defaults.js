/* ══════════════════════════════════════════════════════════════
   ♪ إعدادات موسيقى الموقع — إضافة مستقلة لحزمة dist (بلا إعادة بناء)
   1) فرض مستوى الصوت الافتراضي الذي يسمعه أي زائر عند تشغيل موسيقى الموقع
      (يُضبط من لوحة المطور ويُحفظ في الخادم).
   2) لوحة تحكم المطور: مفتاح «الموسيقى إلزامية لدخول الشات» + شريط مستوى الصوت.
      تظهر فقط في صفحة لوحة المطور (‎#devConsole) وتستخدم جلسة المطور.
   ملاحظة: الواجهة المبنية تستدعي PATCH على /api/dev/music/settings —
   الخادم يستقبل POST و PATCH معاً.
   ══════════════════════════════════════════════════════════════ */
(function () {
  "use strict";
  if (window.__musashiMusicDefaults) return;
  window.__musashiMusicDefaults = true;

  var CSS = ''
    + '.mmd-btn{position:fixed;bottom:64px;left:18px;z-index:99980;display:inline-flex;align-items:center;gap:7px;'
    + 'padding:9px 14px;border-radius:999px;border:1px solid rgba(217,189,120,.4);background:rgba(23,18,35,.92);'
    + 'color:#d9bd78;font:600 13px/1 Cairo,system-ui,sans-serif;cursor:pointer;box-shadow:0 8px 30px rgba(0,0,0,.45);backdrop-filter:blur(6px)}'
    + '.mmd-btn:hover{border-color:#d9bd78}'
    + '.mmd-ov{position:fixed;inset:0;z-index:99981;background:rgba(10,7,16,.72);backdrop-filter:blur(8px);'
    + 'display:flex;align-items:center;justify-content:center;padding:14px;font-family:Cairo,system-ui,sans-serif}'
    + '.mmd-panel{width:min(480px,100%);max-height:88vh;overflow:auto;border-radius:18px;border:1px solid rgba(217,189,120,.28);'
    + 'background:#171223;color:#efe9dc;padding:20px;box-shadow:0 24px 80px rgba(0,0,0,.6)}'
    + '.mmd-h{display:flex;align-items:center;justify-content:space-between;gap:10px;margin:0 0 6px}'
    + '.mmd-h h2{margin:0;font-size:18px;color:#d9bd78}'
    + '.mmd-sub{margin:0 0 14px;font-size:12.5px;color:#b7aec6}'
    + '.mmd-x{background:none;border:1px solid rgba(255,255,255,.18);color:#efe9dc;border-radius:10px;padding:6px 12px;cursor:pointer;font:inherit;font-size:13px}'
    + '.mmd-row{display:flex;align-items:center;justify-content:space-between;gap:10px;margin:14px 0}'
    + '.mmd-row b{font-size:14px}'
    + '.mmd-row small{display:block;color:#b7aec6;font-size:11.5px;margin-top:3px}'
    + '.mmd-sw{position:relative;width:44px;height:24px;border-radius:999px;border:0;cursor:pointer;flex:none;'
    + 'background:#4a4158;transition:background .18s}'
    + '.mmd-sw::after{content:"";position:absolute;top:3px;right:3px;width:18px;height:18px;border-radius:50%;background:#fff;transition:transform .18s}'
    + '.mmd-sw.on{background:#3f9d6b}'
    + '.mmd-sw.on::after{transform:translateX(-20px)}'
    + '.mmd-vol{display:flex;align-items:center;gap:10px;margin:16px 0 4px}'
    + '.mmd-vol input[type=range]{flex:1;accent-color:#c25468;cursor:pointer}'
    + '.mmd-pct{min-width:52px;text-align:center;font-weight:700;color:#d9bd78;font-size:14px;direction:ltr}'
    + '.mmd-go{width:100%;margin-top:14px;padding:12px;border:0;border-radius:12px;background:#c25468;color:#fff;'
    + 'font:700 15px Cairo,system-ui,sans-serif;cursor:pointer}'
    + '.mmd-go:hover{background:#ef8090}'
    + '.mmd-go[disabled]{opacity:.55;cursor:wait}'
    + '.mmd-msg{margin:10px 0 0;font-size:13px;min-height:18px}'
    + '.mmd-msg.err{color:#ef8090}.mmd-msg.ok{color:#7fd6a4}'
    + '.mmd-load{text-align:center;color:#b7aec6;padding:26px 0;font-size:14px}'
    + '.mmd-hint{margin-top:12px;font-size:11.5px;color:#8d8298;line-height:1.7}'
    + '@media (max-width:520px){.mmd-btn{bottom:58px;left:12px;padding:8px 12px;font-size:12px}.mmd-panel{padding:15px}}';

  function el(tag, attrs, kids) {
    var n = document.createElement(tag);
    if (attrs) for (var k in attrs) {
      if (k === "class") n.className = attrs[k];
      else if (k === "text") n.textContent = attrs[k];
      else if (k.slice(0, 2) === "on") n.addEventListener(k.slice(2), attrs[k]);
      else n.setAttribute(k, attrs[k]);
    }
    (kids || []).forEach(function (c) { n.appendChild(c); });
    return n;
  }

  function api(method, url, body) {
    return fetch(url, {
      method: method,
      headers: body ? { "content-type": "application/json" } : undefined,
      body: body ? JSON.stringify(body) : undefined,
      credentials: "same-origin",
    }).then(function (r) {
      return r.json().catch(function () { return {}; }).then(function (j) {
        if (!r.ok) { var e = new Error(j.message || j.error || ("خطأ " + r.status)); e.status = r.status; throw e; }
        return j;
      });
    });
  }

  /* ══ 1) فرض مستوى الصوت الافتراضي على موسيقى الموقع ══ */
  var DEFAULT_VOLUME = null; // يُجلب من الخادم

  function isSiteMusic(media) {
    try {
      var src = media.currentSrc || media.src || "";
      if (!src) return false;
      return src.indexOf("/api/music/") >= 0 || src.indexOf("/images/musashi/") >= 0;
    } catch (e) { return false; }
  }

  function applyDefaultVolume(media) {
    if (DEFAULT_VOLUME === null || !isSiteMusic(media)) return;
    try { media.volume = DEFAULT_VOLUME; } catch (e) { /* تجاهل */ }
  }

  var origPlay = HTMLMediaElement.prototype.play;
  HTMLMediaElement.prototype.play = function () {
    applyDefaultVolume(this);
    var self = this;
    var p = origPlay.apply(this, arguments);
    if (p && typeof p.then === "function") {
      return p.then(function (r) { applyDefaultVolume(self); return r; });
    }
    return p;
  };

  fetch("/api/music", { credentials: "same-origin" })
    .then(function (r) { return r.json(); })
    .then(function (j) {
      if (j && typeof j.volume === "number" && j.volume >= 0 && j.volume <= 1) DEFAULT_VOLUME = j.volume;
    })
    .catch(function () { /* الافتراضي المحلي يبقى كما هو */ });

  /* ══ 2) لوحة تحكم المطور (تظهر في ‎#devConsole فقط) ══ */
  var overlay = null;
  var fab = null;

  function closeOverlay() { if (overlay) { overlay.remove(); overlay = null; } }

  function openOverlay() {
    if (overlay) { closeOverlay(); return; }
    overlay = el("div", { class: "mmd-ov", onclick: function (e) { if (e.target === overlay) closeOverlay(); } });
    var panel = el("div", { class: "mmd-panel", role: "dialog", "aria-label": "إعدادات موسيقى الموقع" });
    overlay.appendChild(panel);
    document.body.appendChild(overlay);
    panel.appendChild(el("div", { class: "mmd-load", text: "… جارٍ التحميل" }));
    api("GET", "/api/dev/music").then(function (st) {
      renderPanel(panel, { required: !!st.required, volume: typeof st.volume === "number" ? st.volume : 0.5 });
    }).catch(function (e) {
      panel.innerHTML = "";
      panel.appendChild(el("p", { class: "mmd-msg err", text: e.status === 401 || e.status === 403
        ? "سجّل الدخول إلى لوحة المطور أولاً، ثم افتح هذه اللوحة."
        : (e.message || "تعذّر جلب الإعدادات.") }));
    });
  }

  function renderPanel(panel, st) {
    panel.innerHTML = "";
    var required = st.required;
    var volume = st.volume;

    panel.appendChild(el("div", { class: "mmd-h" }, [
      el("h2", { text: "♪ إعدادات موسيقى الموقع" }),
      el("button", { class: "mmd-x", type: "button", text: "إغلاق", onclick: closeOverlay }),
    ]));
    panel.appendChild(el("p", { class: "mmd-sub", text: "تحكّم في إلزامية الموسيقى ودخلها للأعضاء ومستوى الصوت الذي يسمعه أي زائر." }));

    var sw = el("button", { class: "mmd-sw" + (required ? " on" : ""), type: "button", role: "switch", "aria-checked": required ? "true" : "false", "aria-label": "الموسيقى إلزامية لدخول الشات", onclick: function () { required = !required; sw.classList.toggle("on", required); sw.setAttribute("aria-checked", required ? "true" : "false"); } });
    panel.appendChild(el("div", { class: "mmd-row" }, [
      el("div", {}, [
        el("b", { text: "الموسيقى إلزامية لدخول الشات" }),
        el("small", { text: "يُطلب من كل عضو تشغيل أغنية قبل دخول غرفة الشات." }),
      ]),
      sw,
    ]));

    var range = el("input", { type: "range", min: "0", max: "100", step: "1", value: String(Math.round(volume * 100)), "aria-label": "مستوى الصوت الافتراضي" });
    var pct = el("span", { class: "mmd-pct", text: Math.round(volume * 100) + "%" });
    range.addEventListener("input", function () { pct.textContent = range.value + "%"; });
    panel.appendChild(el("div", { class: "mmd-vol" }, [range, pct]));
    panel.appendChild(el("small", { class: "mmd-hint", text: "مستوى الصوت الافتراضي يُطبَّق تلقائياً على موسيقى الموقع عند دخول أي زائر وتشغيلها (يرجى الاختبار بعد الحفظ)." }));

    var msg = el("p", { class: "mmd-msg" });
    var save = el("button", { class: "mmd-go", type: "button", text: "حفظ الإعدادات", onclick: function () {
      save.disabled = true; msg.className = "mmd-msg"; msg.textContent = "… جارٍ الحفظ";
      var v = Number(range.value) / 100;
      api("PATCH", "/api/dev/music/settings", { required: required, volume: v }).then(function (r) {
        DEFAULT_VOLUME = typeof r.volume === "number" ? r.volume : v;
        msg.className = "mmd-msg ok";
        msg.textContent = "تم الحفظ ✅ الإلزامية: " + (required ? "مفعّلة" : "معطّلة") + " · مستوى الصوت " + Math.round(DEFAULT_VOLUME * 100) + "%";
      }).catch(function (e) {
        msg.className = "mmd-msg err";
        msg.textContent = e.status === 401 || e.status === 403 ? "سجّل الدخول إلى لوحة المطور أولاً." : (e.message || "تعذّر الحفظ.");
      }).finally(function () { save.disabled = false; });
    } });
    panel.appendChild(save);
    panel.appendChild(msg);
  }

  function ensureFab() {
    var onDev = /devConsole/.test(location.hash || "");
    if (onDev && !fab) {
      fab = el("button", { class: "mmd-btn", type: "button", text: "♪ إعدادات الموسيقى", onclick: openOverlay });
      document.body.appendChild(fab);
    } else if (!onDev && fab) {
      fab.remove(); fab = null;
      closeOverlay();
    }
  }

  var style = document.createElement("style");
  style.textContent = CSS;
  document.head.appendChild(style);

  ensureFab();
  window.addEventListener("hashchange", ensureFab);
})();
