/* ═══════════════════════════════════════════════════════════════
   👥 جروباتي — صفحة إدارة جروبات بوتك (للمستخدمين / مالكي البوتات الفرعية)
   إضافة مستقلة لحزمة dist (بلا إعادة بناء): زر عائم + لوحة كاملة RTL.
   تستخدم نفس جلسة المالك (OTP واتساب) ونقاط /api/owner/groups.
   ═══════════════════════════════════════════════════════════════ */
(function () {
  "use strict";
  if (window.__musashiOwnerGroups) return;
  window.__musashiOwnerGroups = true;

  var CSS = ''
    + '.mog-btn{position:fixed;bottom:18px;left:18px;z-index:99990;display:inline-flex;align-items:center;gap:7px;'
    + 'padding:10px 16px;border-radius:999px;border:1px solid rgba(217,189,120,.4);background:rgba(23,18,35,.92);'
    + 'color:#d9bd78;font:600 14px/1 Cairo,system-ui,sans-serif;cursor:pointer;box-shadow:0 8px 30px rgba(0,0,0,.45);backdrop-filter:blur(6px)}'
    + '.mog-btn:hover{border-color:#d9bd78}'
    + '.mog-ov{position:fixed;inset:0;z-index:99991;background:rgba(10,7,16,.72);backdrop-filter:blur(8px);'
    + 'display:flex;align-items:center;justify-content:center;padding:14px;font-family:Cairo,system-ui,sans-serif}'
    + '.mog-panel{width:min(720px,100%);max-height:88vh;overflow:auto;border-radius:18px;border:1px solid rgba(217,189,120,.28);'
    + 'background:#171223;color:#efe9dc;padding:20px;box-shadow:0 24px 80px rgba(0,0,0,.6)}'
    + '.mog-h{display:flex;align-items:center;justify-content:space-between;gap:10px;margin:0 0 6px}'
    + '.mog-h h2{margin:0;font-size:19px;color:#d9bd78}'
    + '.mog-sub{margin:0 0 14px;font-size:12.5px;color:#b7aec6}'
    + '.mog-x{background:none;border:1px solid rgba(255,255,255,.18);color:#efe9dc;border-radius:10px;padding:6px 12px;cursor:pointer;font:inherit;font-size:13px}'
    + '.mog-field{display:block;margin:10px 0}'
    + '.mog-field span{display:block;font-size:12.5px;color:#b7aec6;margin-bottom:6px}'
    + '.mog-inp{width:100%;box-sizing:border-box;padding:11px 13px;border-radius:12px;border:1px solid rgba(217,189,120,.3);'
    + 'background:#0f0b18;color:#efe9dc;font:500 15px Cairo,system-ui,sans-serif;direction:ltr;text-align:left}'
    + '.mog-inp:focus{outline:none;border-color:#d9bd78}'
    + '.mog-go{width:100%;margin-top:12px;padding:12px;border:0;border-radius:12px;background:#c25468;color:#fff;'
    + 'font:700 15px Cairo,system-ui,sans-serif;cursor:pointer}'
    + '.mog-go:hover{background:#ef8090}'
    + '.mog-go[disabled]{opacity:.55;cursor:wait}'
    + '.mog-sec{display:flex;align-items:center;justify-content:space-between;gap:10px;margin:14px 0 10px}'
    + '.mog-sec b{font-size:14.5px;color:#d9bd78}'
    + '.mog-mini{border:1px solid rgba(217,189,120,.4);background:transparent;color:#d9bd78;border-radius:10px;'
    + 'padding:7px 13px;cursor:pointer;font:600 12.5px Cairo,system-ui,sans-serif}'
    + '.mog-mini:hover{background:rgba(217,189,120,.12)}'
    + '.mog-mini.red{border-color:rgba(239,128,144,.5);color:#ef8090}'
    + '.mog-g{border:1px solid rgba(255,255,255,.12);border-radius:14px;padding:13px 15px;margin:10px 0;background:rgba(255,255,255,.03)}'
    + '.mog-g.off{opacity:.62}'
    + '.mog-row{display:flex;align-items:center;justify-content:space-between;gap:10px}'
    + '.mog-name{font-weight:700;font-size:14.5px}'
    + '.mog-meta{font-size:11.5px;color:#9b93ab;margin-top:3px}'
    + '.mog-sw{position:relative;width:44px;height:24px;border-radius:999px;border:0;cursor:pointer;flex:none;'
    + 'background:#4a4158;transition:background .18s}'
    + '.mog-sw::after{content:"";position:absolute;top:3px;right:3px;width:18px;height:18px;border-radius:50%;background:#fff;transition:transform .18s}'
    + '.mog-sw.on{background:#3f9d6b}'
    + '.mog-sw.on::after{transform:translateX(-20px)}'
    + '.mog-sw[disabled]{opacity:.5;cursor:wait}'
    + '.mog-feats{display:flex;flex-wrap:wrap;gap:7px;margin-top:11px}'
    + '.mog-f{display:inline-flex;align-items:center;gap:6px;padding:5px 11px;border-radius:999px;font-size:12px;cursor:pointer;'
    + 'border:1px solid rgba(255,255,255,.14);color:#b7aec6;user-select:none}'
    + '.mog-f.on{border-color:rgba(63,157,107,.7);color:#7fd6a4;background:rgba(63,157,107,.12)}'
    + '.mog-f[disabled]{opacity:.5;cursor:wait}'
    + '.mog-msg{margin:10px 0 0;font-size:13px;min-height:18px}'
    + '.mog-msg.err{color:#ef8090}.mog-msg.ok{color:#7fd6a4}'
    + '.mog-load{text-align:center;color:#b7aec6;padding:26px 0;font-size:14px}'
    + '.mog-st{display:inline-block;padding:3px 10px;border-radius:999px;font-size:11px;margin-right:6px;'
    + 'border:1px solid rgba(63,157,107,.6);color:#7fd6a4}'
    + '.mog-st.off{border-color:rgba(239,128,144,.6);color:#ef8090}'
    + '@media (max-width:520px){.mog-btn{bottom:12px;left:12px;padding:9px 13px;font-size:13px}.mog-panel{padding:15px}}';

  function el(tag, attrs, kids) {
    var n = document.createElement(tag);
    if (attrs) for (var k in attrs) {
      if (k === "class") n.className = attrs[k];
      else if (k === "text") n.textContent = attrs[k];
      else if (k === "html") n.innerHTML = attrs[k];
      else if (k.slice(0, 2) === "on") n.addEventListener(k.slice(2), attrs[k]);
      else n.setAttribute(k, attrs[k]);
    }
    (kids || []).forEach(function (c) { n.appendChild(c); });
    return n;
  }
  var state = { busy: false };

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

  function fmtDate(ts) {
    if (!ts) return "—";
    try { return new Date(Number(ts)).toLocaleDateString("ar", { day: "numeric", month: "short", year: "numeric" }); }
    catch (e) { return "—"; }
  }

  /* ── الواجهة ── */
  var overlay = null;

  function closeOverlay() { if (overlay) { overlay.remove(); overlay = null; } }

  function openOverlay() {
    if (overlay) { closeOverlay(); return; }
    overlay = el("div", { class: "mog-ov", onclick: function (e) { if (e.target === overlay) closeOverlay(); } });
    var panel = el("div", { class: "mog-panel", role: "dialog", "aria-label": "جروباتي" });
    overlay.appendChild(panel);
    document.body.appendChild(overlay);
    renderLoading(panel);
    api("GET", "/api/me").then(function (me) {
      if (me && me.authenticated) renderGroups(panel, me);
      else renderLogin(panel);
    }).catch(function () { renderLogin(panel); });
  }

  function renderLoading(panel) {
    panel.innerHTML = "";
    panel.appendChild(el("div", { class: "mog-load", text: "… جارٍ التحميل" }));
  }

  function header(panel, title, sub) {
    panel.innerHTML = "";
    var h = el("div", { class: "mog-h" }, [
      el("h2", { text: "👥 " + title }),
      el("button", { class: "mog-x", text: "إغلاق", onclick: closeOverlay }),
    ]);
    panel.appendChild(h);
    if (sub) panel.appendChild(el("p", { class: "mog-sub", text: sub }));
  }

  function msgNode(panel) {
    var m = el("p", { class: "mog-msg" });
    panel.appendChild(m);
    return m;
  }

  /* ── تسجيل الدخول (OTP واتساب) ── */
  function renderLogin(panel) {
    header(panel, "جروباتي", "سجّل دخولك برقم واتساب المسجّل لبوتك — يصلك رمز تحقق من 6 أرقام على واتساب.");
    var phone = el("input", { class: "mog-inp", placeholder: "9665xxxxxxxx", inputmode: "tel", autocomplete: "tel" });
    var code = el("input", { class: "mog-inp", placeholder: "••••••", inputmode: "numeric", maxlength: "6", style: "display:none" });
    var msg = msgNode(panel);
    var btn = el("button", { class: "mog-go", text: "إرسال رمز التحقق" });
    var stage = "request";
    btn.addEventListener("click", function () {
      msg.className = "mog-msg"; msg.textContent = "";
      btn.disabled = true;
      if (stage === "request") {
        api("POST", "/api/auth/request", { phone: phone.value.trim() }).then(function () {
          stage = "verify";
          phone.disabled = true;
          code.style.display = "";
          btn.textContent = "تأكيد الدخول";
          msg.className = "mog-msg ok";
          msg.textContent = "إن كان الرقم مسجلاً فتم إرسال رمز التحقق إلى واتساب.";
        }).catch(function (e) { msg.className = "mog-msg err"; msg.textContent = e.message; })
          .finally(function () { btn.disabled = false; });
      } else {
        api("POST", "/api/auth/verify", { phone: phone.value.trim(), code: code.value.trim() }).then(function () {
          return api("GET", "/api/me");
        }).then(function (me) { renderGroups(panel, me); })
          .catch(function (e) { msg.className = "mog-msg err"; msg.textContent = e.message || "رمز غير صحيح."; })
          .finally(function () { btn.disabled = false; });
      }
    });
    code.addEventListener("keydown", function (e) { if (e.key === "Enter") btn.click(); });
    phone.addEventListener("keydown", function (e) { if (e.key === "Enter") btn.click(); });
    panel.appendChild(el("label", { class: "mog-field" }, [el("span", { text: "رقمك (بكود الدولة)" }), phone]));
    panel.appendChild(el("label", { class: "mog-field" }, [el("span", { text: "رمز التحقق" }), code]));
    panel.appendChild(btn);
  }

  /* ── لوحة الجروبات ── */
  function renderGroups(panel, me) {
    header(panel, "جروباتي", "شغّل أو أوقف بوتك في أي جروب، واضبط ميزات كل جروب بشكل مستقل (الغاتشا، البنك، الترحيب، الحماية…).");
    var msg = msgNode(panel);
    var bar = el("div", { class: "mog-sec" }, [
      el("b", { text: "جروبات بوتك (" + (me.phone || "") + ")" }),
      el("span", {}, [
        el("button", { class: "mog-mini", text: "▶️ تشغيل الكل", onclick: function () { all(true); } }),
        " ",
        el("button", { class: "mog-mini red", text: "⏸ إيقاف الكل", onclick: function () { all(false); } }),
        " ",
        el("button", { class: "mog-mini", text: "خروج", onclick: function () {
          api("POST", "/api/auth/logout", {}).then(function () { renderLogin(panel); });
        } }),
      ]),
    ]);
    panel.appendChild(bar);
    var listWrap = el("div");
    panel.appendChild(listWrap);

    function setBusyAll(b) {
      state.busy = b;
      listWrap.querySelectorAll("button").forEach(function (x) { x.disabled = b; });
    }

    function all(enabled) {
      if (state.busy) return;
      setBusyAll(true);
      msg.className = "mog-msg"; msg.textContent = enabled ? "… جارٍ تشغيل الكل" : "… جارٍ إيقاف الكل";
      api("POST", "/api/owner/groups/state-all", { enabled: enabled }).then(function (r) {
        msg.className = "mog-msg ok";
        msg.textContent = "تم: " + (r.updated || 0) + " جروب" + (r.failed ? " — فشل " + r.failed : "");
        return load();
      }).catch(function (e) { msg.className = "mog-msg err"; msg.textContent = e.message; })
        .finally(function () { setBusyAll(false); });
    }

    function toggleMain(g, sw, st) {
      if (state.busy) return;
      sw.disabled = true;
      var enabled = !g.active;
      api("POST", "/api/owner/groups/state", { jid: g.id, enabled: enabled }).then(function () {
        g.active = enabled;
        sw.className = "mog-sw on" ;
        if (!enabled) sw.className = "mog-sw";
        st.textContent = enabled ? "يعمل" : "موقوف";
        st.className = "mog-st" + (enabled ? "" : " off");
        sw.parentElement.parentElement.className = "mog-g" + (enabled ? "" : " off");
      }).catch(function (e) { msg.className = "mog-msg err"; msg.textContent = e.message; })
        .finally(function () { sw.disabled = false; });
    }

    function toggleFeat(g, key, chip) {
      if (state.busy) return;
      chip.disabled = true;
      var enabled = !(g.features || {})[key];
      api("POST", "/api/owner/groups/feature", { jid: g.id, key: key, enabled: enabled }).then(function () {
        g.features = g.features || {};
        g.features[key] = enabled;
        chip.className = "mog-f" + (enabled ? " on" : "");
      }).catch(function (e) { msg.className = "mog-msg err"; msg.textContent = e.message; })
        .finally(function () { chip.disabled = false; });
    }

    function load() {
      listWrap.innerHTML = "";
      listWrap.appendChild(el("div", { class: "mog-load", text: "… جارٍ جلب الجروبات" }));
      return api("GET", "/api/owner/groups").then(function (data) {
        listWrap.innerHTML = "";
        var items = data.items || [];
        var cat = {};
        (data.catalog || []).forEach(function (f) { cat[f.key] = f.label || f.key; });
        if (!items.length) {
          listWrap.appendChild(el("div", { class: "mog-load", text: "لا توجد جروبات — أضف بوتك إلى جروب واتساب ثم حدّث." }));
          return;
        }
        items.forEach(function (g) {
          var sw = el("button", { class: "mog-sw" + (g.active ? " on" : ""), "aria-label": "تشغيل/إيقاف" });
          var st = el("span", { class: "mog-st" + (g.active ? "" : " off"), text: g.active ? "يعمل" : "موقوف" });
          sw.addEventListener("click", function () { toggleMain(g, sw, st); });
          var row = el("div", { class: "mog-row" }, [
            el("div", {}, [
              el("div", { class: "mog-name", text: g.name || g.id }),
              el("div", { class: "mog-meta", text: (g.size ? g.size + " أعضاء · " : "") + (g.botAdmin ? "البوت مشرف · " : "") + "أُنشئ: " + fmtDate(g.createdAt) }),
            ]),
            el("div", { style: "display:flex;align-items:center;gap:8px;flex:none" }, [st, sw]),
          ]);
          var feats = el("div", { class: "mog-feats" });
          Object.keys(g.features || {}).forEach(function (key) {
            if (key === "group_active") return;
            var on = g.features[key] === true;
            var chip = el("button", { class: "mog-f" + (on ? " on" : ""), text: (on ? "✓ " : "") + (cat[key] || key) });
            chip.addEventListener("click", function () { toggleFeat(g, key, chip); });
            feats.appendChild(chip);
          });
          var card = el("div", { class: "mog-g" + (g.active ? "" : " off") }, [row, feats]);
          listWrap.appendChild(card);
        });
      }).catch(function (e) {
        listWrap.innerHTML = "";
        listWrap.appendChild(el("div", { class: "mog-load", text: e.message || "تعذّر جلب الجروبات — تأكد أن البوت متصل." }));
      });
    }

    load();
  }

  /* ── الإقلاع ── */
  function boot() {
    var btn = el("button", { class: "mog-btn", text: "👥 جروباتي", onclick: openOverlay, "aria-label": "فتح جروباتي" });
    document.body.appendChild(btn);
    if (location.hash === "#groups") setTimeout(openOverlay, 400);
    window.addEventListener("hashchange", function () {
      if (location.hash === "#groups" && !overlay) openOverlay();
    });
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", boot);
  else boot();
})();
