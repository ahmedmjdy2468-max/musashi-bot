/**
 * ✨ MUSASHI BOT · lib/webgames/musashi-ui.js
 * طبقة واجهة موحّدة لكل صفحات الويب الداخلية:
 * - تحسين بصري موحّد: خلفية شفق متحركة، بطاقات زجاجية أعمق، دخول متدرج، توهج الأزرار.
 * - مؤثرات صوتية مُصنَّعة بـ WebAudio (بدون ملفات خارجية): نقرة، مون، فوز، خسارة، ترقية، سحبة نادرة.
 * - موسيقى خلفية هادئة (وسطاء synth) مع زر مستقل يُحفظ محلياً ويتوقف عند إخفاء التبويب.
 * - اهتزاز الفوز/الخسارة على الجوال + وميض احتفالي عند الفوز.
 * - قصاصات احتفال (Confetti) عند الفوز + زر كتم الصوت يُحفظ محلياً.
 * يُحمَّل من /ui/musashi-ui.js — لا تبعيات خارجية.
 */
(function () {
  "use strict";
  if (window.MusashiUI) return;

  var muted = false;

  /* جلسة لعب خادمية: تبدأ عند فتح صفحة لعبة موقّعة وتُرفق مع /api/score —
     المكافأة مشروطة بها وبعمر لعب معقول، فالنتيجة الملفقة الفورية بلا مكافأة.
     بعد كل إرسال نتيجة تبدأ جلسة جديدة للجولة التالية. */
  (function playSession() {
    try {
      var m = String(location.pathname || "").match(/^\/games\/([a-z0-9]+)/i);
      var token = new URLSearchParams(location.search).get("t") || "";
      if (!m || !token || !window.fetch) return;
      var game = m[1].toLowerCase();
      var sessionId = null;
      var starting = null;
      var rawFetch = window.fetch.bind(window);
      // نستخدم rawFetch لبدء الجلسة حتى لا نلفّ طلبنا نفسه
      var startRaw = function () {
        starting = rawFetch("/api/games/session", {
          method: "POST", headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ token: token, game: game })
        }).then(function (r) { return r.json(); })
          .then(function (d) { sessionId = d && d.ok ? d.sessionId : null; return sessionId; })
          .catch(function () { sessionId = null; return null; });
        return starting;
      };
      startRaw();
      window.fetch = function (input, init) {
        var url = typeof input === "string" ? input : (input && input.url) || "";
        var isScore = /\/api\/score(\?|$)/.test(url) && init && typeof init.body === "string";
        if (!isScore) return rawFetch(input, init);
        return Promise.resolve(starting).then(function () {
          try {
            var body = JSON.parse(init.body);
            if (sessionId && !body.sessionId) body.sessionId = sessionId;
            init = Object.assign({}, init, { body: JSON.stringify(body) });
          } catch (e) {}
          return rawFetch(input, init).then(function (res) { sessionId = null; startRaw(); return res; });
        });
      };
    } catch (e) {}
  })();
  try { muted = localStorage.getItem("musashi_sfx") === "off"; } catch (e) {}

  var CSS = [
    "@keyframes mstAuroraA{0%,100%{transform:translate(-12%,-6%) scale(1)}50%{transform:translate(8%,10%) scale(1.25)}}",
    "@keyframes mstAuroraB{0%,100%{transform:translate(10%,8%) scale(1.1)}50%{transform:translate(-10%,-8%) scale(.9)}}",
    "@keyframes mstFadeUp{from{opacity:0;transform:translateY(14px)}to{opacity:1;transform:none}}",
    "@keyframes mstShimmer{0%{background-position:200% 0}100%{background-position:-200% 0}}",
    "@keyframes mstGlow{0%,100%{box-shadow:0 0 0 rgba(240,180,41,0)}50%{box-shadow:0 0 18px rgba(240,180,41,.35)}}",
    "@keyframes mstPop{0%{transform:scale(.6);opacity:0}70%{transform:scale(1.08)}100%{transform:scale(1);opacity:1}}",
    "@keyframes mstFlash{0%{opacity:.35}100%{opacity:0}}",
    "@keyframes mstPulse{0%,100%{transform:scale(1)}50%{transform:scale(1.12)}}",
    "@font-face{font-family:'Almarai';src:url('/ui/fonts/Almarai-Regular.ttf') format('truetype');font-weight:400;font-style:normal;font-display:swap}",
    "@font-face{font-family:'Almarai';src:url('/ui/fonts/Almarai-Bold.ttf') format('truetype');font-weight:700;font-style:normal;font-display:swap}",
    "@font-face{font-family:'Almarai';src:url('/ui/fonts/Almarai-ExtraBold.ttf') format('truetype');font-weight:800;font-style:normal;font-display:swap}",
    "html{scroll-behavior:smooth;-webkit-text-size-adjust:100%}",
    "button,a,[role='button'],input,select,textarea{touch-action:manipulation;-webkit-tap-highlight-color:transparent}",
    "img{max-width:100%}",
    "body{font-family:'Almarai','Tajawal','Segoe UI',Tahoma,sans-serif}",
    "button,input,select,textarea{font-family:inherit}",
    ".mst-grain{position:fixed;inset:0;pointer-events:none;z-index:-1;opacity:.05;background-image:url(data:image/svg+xml,%3Csvg%20xmlns='http://www.w3.org/2000/svg'%20width='160'%20height='160'%3E%3Cfilter%20id='n'%3E%3CfeTurbulence%20type='fractalNoise'%20baseFrequency='0.9'%20numOctaves='2'/%3E%3C/filter%3E%3Crect%20width='160'%20height='160'%20filter='url(%23n)'%20opacity='0.55'/%3E%3C/svg%3E);background-size:160px 160px}",
    ".mst-vignette{position:fixed;inset:0;pointer-events:none;z-index:-1;background:radial-gradient(ellipse at 50% 0%,transparent 52%,rgba(0,0,0,.42))}",
    ".mst-aurora{position:fixed;inset:0;pointer-events:none;z-index:-1;overflow:hidden}",
    ".mst-aurora::before,.mst-aurora::after{content:\"\";position:absolute;width:70vmax;height:70vmax;border-radius:50%;filter:blur(90px);opacity:.16}",
    ".mst-aurora::before{background:radial-gradient(circle,#f0b429,transparent 60%);top:-25vmax;left:-15vmax;animation:mstAuroraA 16s ease-in-out infinite}",
    ".mst-aurora::after{background:radial-gradient(circle,#8b5cf6,transparent 60%);bottom:-25vmax;right:-15vmax;animation:mstAuroraB 20s ease-in-out infinite}",
    ".glass,.entry,.tile,.actions,.hud,.field{animation:mstFadeUp .5s ease both}",
    ".glass:nth-child(2),.entry:nth-child(2),.tile:nth-child(2){animation-delay:.06s}",
    ".glass:nth-child(3),.entry:nth-child(3),.tile:nth-child(3){animation-delay:.12s}",
    ".glass:nth-child(4),.entry:nth-child(4),.tile:nth-child(4){animation-delay:.18s}",
    ".glass:nth-child(n+5),.entry:nth-child(n+5),.tile:nth-child(n+5){animation-delay:.24s}",
    ".glass{box-shadow:0 8px 28px rgba(0,0,0,.35),inset 0 1px 0 rgba(255,255,255,.06)!important;transition:transform .18s ease,box-shadow .18s ease}",
    ".glass:hover{transform:translateY(-2px);box-shadow:0 12px 34px rgba(0,0,0,.45),inset 0 1px 0 rgba(255,255,255,.09)!important}",
    ".glass,.entry,.tile,.item{position:relative}",
    ".glass::before,.entry::before,.tile::before,.item::before{content:\"\";position:absolute;inset:0 0 auto 0;height:1px;border-radius:99px;background:linear-gradient(90deg,transparent,rgba(255,255,255,.22),transparent);pointer-events:none;z-index:1}",
    ".btn{position:relative;overflow:hidden}",
    ".btn::after{content:\"\";position:absolute;top:0;bottom:0;inset-inline-start:-75%;width:45%;transform:skewX(-18deg);background:linear-gradient(90deg,transparent,rgba(255,255,255,.3),transparent);opacity:0;pointer-events:none}",
    ".btn:hover::after{opacity:1;inset-inline-start:135%;transition:inset-inline-start .55s ease,opacity .2s ease}",
    ".mst-reveal{opacity:0;transform:translateY(14px)}",
    ".mst-reveal.mst-in{opacity:1;transform:none;transition:opacity .55s ease,transform .55s ease}",
    ".logo h1,.btitle{background-size:200% auto!important;animation:mstShimmer 5s linear infinite}",
    ".btn{transition:transform .12s ease,box-shadow .18s ease,filter .18s ease}",
    ".btn:hover{filter:brightness(1.12);box-shadow:0 0 16px rgba(240,180,41,.25)}",
    ".btn:active{transform:scale(.96)}",
    ".stat:hover b{animation:mstGlow 1.6s ease infinite}",
    ".mst-flash{position:fixed;inset:0;pointer-events:none;z-index:65;background:radial-gradient(circle at 50% 60%,rgba(240,180,41,.5),rgba(240,180,41,.12) 45%,transparent 70%)}",
    ".mst-confetti{position:fixed;inset:0;pointer-events:none;z-index:70}",
    "body{font-feature-settings:\"ss01\";text-rendering:optimizeLegibility;-webkit-font-smoothing:antialiased}",
    "h1{letter-spacing:.4px}",
    "::selection{background:rgba(240,180,41,.35);color:#fff}",
    ".tag{border-radius:99px;transition:background .2s ease,transform .15s ease}",
    ".tag:hover{transform:translateY(-1px)}",
    ".sechead{position:relative;padding-inline-start:12px}",
    ".sechead::before{content:\"\";position:absolute;inset-inline-start:0;top:15%;bottom:15%;width:4px;border-radius:99px;background:linear-gradient(#f0b429,#8b5cf6)}",
    ".item{transition:transform .16s ease,box-shadow .16s ease,border-color .16s ease}",
    ".item:hover{transform:translateY(-2px);border-color:rgba(240,180,41,.4);box-shadow:0 10px 26px rgba(0,0,0,.4)}",
    ".tile,.btn,.dbtn,.wbtn,.chip,.go{outline:none}",
    ".tile:focus-visible,.btn:focus-visible,.dbtn:focus-visible,.wbtn:focus-visible,.chip:focus-visible,.go:focus-visible,.field:focus-visible{outline:2px solid rgba(240,180,41,.7);outline-offset:2px}",
    ".field{transition:border-color .2s ease,box-shadow .2s ease}",
    ".field:focus{border-color:rgba(240,180,41,.55);box-shadow:0 0 0 3px rgba(240,180,41,.15)}",
    "@media (prefers-reduced-motion:reduce){*,*::before,*::after{animation-duration:.01ms!important;animation-iteration-count:1!important;transition-duration:.01ms!important}}",
    "::-webkit-scrollbar{width:8px}::-webkit-scrollbar-thumb{background:rgba(240,180,41,.35);border-radius:99px}::-webkit-scrollbar-track{background:transparent}"
  ].join("\n");

  function artForPage() {
    var page = String(location.pathname || "").toLowerCase();
    if (page.indexOf("/chess/") >= 0 || page.indexOf("/chess2/") >= 0) return "musashi3";
    if (page.endsWith("/bank") || page.endsWith("/bank.html")) return "sunset-samurai";
    if (page.indexOf("/gacha") >= 0) return "musashi1";
    if (page.indexOf("/manga") >= 0) return "img20";
    if (page.indexOf("/chess") >= 0) return "img3";
    var hash = 0;
    for (var i = 0; i < page.length; i++) hash = (hash * 31 + page.charCodeAt(i)) | 0;
    return "img" + (Math.abs(hash) % 20 + 1);
  }

  function brandImage(name, className) {
    var img = document.createElement("img");
    img.className = className;
    img.src = "/assets/musashi/" + name + ".webp";
    img.alt = "";
    img.setAttribute("aria-hidden", "true");
    img.loading = "lazy";
    img.decoding = "async";
    return img;
  }

  function addPageArtwork(aurora) {
    var link = document.createElement("link");
    link.rel = "stylesheet";
    link.href = "/ui/musashi-brand.css";
    document.head.appendChild(link);

    var art = artForPage();
    var page = String(location.pathname || "").toLowerCase();
    var isBankPage = page.endsWith("/bank") || page.endsWith("/bank.html") ||
      page.endsWith("/bank-classic") || page.endsWith("/top");
    // البنك له صورته الذهبية العلوية أصلاً: لا صورة علامة إضافية فوقه —
    // كانت تُحقن كشريط عمودي شفاف (mst-card-image بعرض 76-150px على الطرف)
    // فيفسد الصفحة بخط أبيض على اليسار في RTL.
    if (!isBankPage) aurora.appendChild(brandImage(art, "mst-aurora-art"));
    if (!isBankPage) {
      var host = document.querySelector(".logo, .topbar, #banner");
      if (!host) {
        var title = document.querySelector("h1");
        if (title && title.parentNode) {
          host = document.createElement("div");
          host.className = "mst-brand-title mst-brand-host";
          title.parentNode.insertBefore(host, title);
          host.appendChild(title);
        }
      }
      if (host) {
        host.classList.add("mst-brand-host");
        host.prepend(brandImage(art, "mst-brand-image"));
      }
    }

    var card = isBankPage ? null
      : document.querySelector(".glass:not(.mst-brand-host), .panel:not(.mst-brand-host)");
    if (card && !card.querySelector("img")) {
      card.classList.add("mst-brand-card");
      card.prepend(brandImage(art, "mst-card-image"));
    }
  }

  function injectCss() {
    var style = document.createElement("style");
    style.textContent = CSS;
    document.head.appendChild(style);
    var aurora = document.createElement("div");
    aurora.className = "mst-aurora";
    document.body.appendChild(aurora);
    addPageArtwork(aurora);
    var grain = document.createElement("div");
    grain.className = "mst-grain";
    grain.setAttribute("aria-hidden", "true");
    document.body.appendChild(grain);
    var vig = document.createElement("div");
    vig.className = "mst-vignette";
    vig.setAttribute("aria-hidden", "true");
    document.body.appendChild(vig);
  }

  var ctx = null;
  function audio() {
    if (muted) return null;
    try {
      if (!ctx) {
        var AC = window.AudioContext || window.webkitAudioContext;
        if (!AC) return null;
        ctx = new AC();
      }
      if (ctx.state === "suspended") ctx.resume();
      return ctx;
    } catch (e) { return null; }
  }

  function tone(actx, freq, start, dur, type, gain, sweepTo) {
    duckMusicForEffect();
    var osc = actx.createOscillator();
    var g = actx.createGain();
    osc.type = type || "sine";
    osc.frequency.setValueAtTime(freq, actx.currentTime + start);
    if (sweepTo) osc.frequency.exponentialRampToValueAtTime(sweepTo, actx.currentTime + start + dur);
    g.gain.setValueAtTime(0.0001, actx.currentTime + start);
    g.gain.exponentialRampToValueAtTime(gain || 0.12, actx.currentTime + start + 0.02);
    g.gain.exponentialRampToValueAtTime(0.0001, actx.currentTime + start + dur);
    osc.connect(g); g.connect(actx.destination);
    osc.start(actx.currentTime + start);
    osc.stop(actx.currentTime + start + dur + 0.05);
  }

  var sfx = {
    click: function () {
      var a = audio(); if (!a) return;
      tone(a, 620, 0, 0.06, "square", 0.05);
    },
    move: function () {
      var a = audio(); if (!a) return;
      tone(a, 260, 0, 0.05, "triangle", 0.09);
      tone(a, 180, 0.01, 0.06, "sine", 0.06);
    },
    capture: function () {
      var a = audio(); if (!a) return;
      tone(a, 150, 0, 0.1, "square", 0.08, 90);
      tone(a, 95, 0.02, 0.12, "sawtooth", 0.06, 60);
    },
    check: function () {
      var a = audio(); if (!a) return;
      vibrate(40);
      tone(a, 1046.5, 0, 0.09, "square", 0.08);
      tone(a, 1046.5, 0.14, 0.14, "square", 0.08);
    },
    checkmate: function () {
      var a = audio(); if (!a) return;
      var notes = [440, 554.37, 659.25, 880];
      for (var i = 0; i < notes.length; i++) tone(a, notes[i], i * 0.13, 0.24, "triangle", 0.12);
      tone(a, 220, 0.43, 0.5, "sine", 0.08);
      tone(a, 659.25, 0.48, 0.45, "sine", 0.06);
      vibrate([45, 35, 85]);
    },
    boom: function () {
      var a = audio(); if (!a) return;
      vibrate([60, 40, 80]);
      tone(a, 120, 0, 0.35, "sawtooth", 0.12, 40);
      tone(a, 60, 0.03, 0.4, "sine", 0.1, 30);
    },
    vibrate: function (pattern) { vibrate(pattern); },
    coin: function () {
      var a = audio(); if (!a) return;
      tone(a, 880, 0, 0.09, "sine", 0.1);
      tone(a, 1318, 0.08, 0.14, "sine", 0.1);
    },
    win: function () {
      var a = audio(); if (!a) return;
      var notes = [523.25, 659.25, 783.99, 1046.5];
      for (var i = 0; i < notes.length; i++) {
        tone(a, notes[i], i * 0.11, 0.22, "triangle", 0.14);
        tone(a, notes[i] * 2, i * 0.11, 0.18, "sine", 0.05);
      }
      tone(a, 1318.5, 0.5, 0.55, "triangle", 0.12);
      tone(a, 1567.98, 0.56, 0.5, "sine", 0.07);
    },
    lose: function () {
      var a = audio(); if (!a) return;
      vibrate(60);
      tone(a, 330, 0, 0.25, "sawtooth", 0.07, 260);
      tone(a, 220, 0.22, 0.4, "sawtooth", 0.06, 140);
    },
    levelup: function () {
      var a = audio(); if (!a) return;
      vibrate([40, 30, 40]);
      var notes = [392, 493.88, 587.33, 783.99];
      for (var i = 0; i < notes.length; i++) tone(a, notes[i], i * 0.07, 0.16, "square", 0.07);
    },
    rare: function () {
      var a = audio(); if (!a) return;
      var base = [1046.5, 1318.5, 1567.98, 2093];
      for (var i = 0; i < base.length; i++) {
        tone(a, base[i], i * 0.09, 0.3, "sine", 0.09);
        tone(a, base[i] * 1.5, i * 0.09 + 0.03, 0.2, "triangle", 0.04);
      }
    }
  };

  function confetti(count) {
    var n = count || 130;
    var canvas = document.createElement("canvas");
    canvas.className = "mst-confetti";
    var dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = window.innerWidth * dpr;
    canvas.height = window.innerHeight * dpr;
    document.body.appendChild(canvas);
    var c2d = canvas.getContext("2d");
    if (!c2d) { canvas.remove(); return; }
    c2d.scale(dpr, dpr);
    var colors = ["#f0b429", "#e0455e", "#8b5cf6", "#4ade80", "#60a5fa", "#fbbf24"];
    var parts = [];
    for (var i = 0; i < n; i++) {
      parts.push({
        x: Math.random() * window.innerWidth,
        y: -20 - Math.random() * window.innerHeight * 0.4,
        w: 6 + Math.random() * 7,
        h: 8 + Math.random() * 8,
        vy: 2 + Math.random() * 3.5,
        vx: -1.5 + Math.random() * 3,
        rot: Math.random() * Math.PI,
        vr: -0.12 + Math.random() * 0.24,
        color: colors[Math.floor(Math.random() * colors.length)]
      });
    }
    var started = performance.now();
    function frame(now) {
      c2d.clearRect(0, 0, window.innerWidth, window.innerHeight);
      var alive = false;
      for (var i = 0; i < parts.length; i++) {
        var p = parts[i];
        p.x += p.vx; p.y += p.vy; p.vy += 0.05; p.rot += p.vr;
        if (p.y < window.innerHeight + 30) alive = true;
        c2d.save();
        c2d.translate(p.x, p.y);
        c2d.rotate(p.rot);
        c2d.fillStyle = p.color;
        c2d.globalAlpha = Math.max(0, 1 - (now - started) / 3200);
        c2d.fillRect(-p.w / 2, -p.h / 2, p.w, p.h);
        c2d.restore();
      }
      if (alive && now - started < 3500) requestAnimationFrame(frame);
      else canvas.remove();
    }
    requestAnimationFrame(frame);
  }

  function vibrate(pattern) {
    try { if (navigator.vibrate) navigator.vibrate(pattern); } catch (e) {}
  }

  function flash() {
    var el = document.createElement("div");
    el.className = "mst-flash";
    el.style.animation = "mstFlash .9s ease-out forwards";
    document.body.appendChild(el);
    setTimeout(function () { el.remove(); }, 950);
  }

  var music = {
    tracks: [], index: -1, audio: null, dock: null, panel: null,
    // playing = ما يقوله عنصر الصوت فعلًا (أحداث play/pause).
    // intentPlaying = ما يريده المستخدم — هو وحده مرجع التبديل/التالي،
    // لأن حدث pause يصل غير متزامن وكان يُفسَّر «إيقافًا مقصودًا» عند التبديل.
    playing: false, intentPlaying: false, history: [], failed: {},
    volume: 0.25, maxVolume: 1, muted: false,
    shuffle: false, repeat: "all", status: "اضغط تشغيل لبدء الموسيقى.", site: "games",
  };
  var musicGeneration = 0; // يبطل نتائج play()/أخطاء مقطع سابق عند التبديل السريع
  var musicDuckTimer = null;
  var MUSIC_PREF_KEY = "musashi_music_player_v1";
  var MUSIC_SITE_KEYS = ["install", "games", "gacha", "bank", "chess", "manga", "hub", "clanwars", "panel", "arcade"];

  function musicSite() {
    var path = String(location.pathname || "").toLowerCase();
    if (document.getElementById("root")) return "install";
    if (path.indexOf("gacha") >= 0) return "gacha";
    if (path.indexOf("bank") >= 0) return "bank";
    if (path.indexOf("manga") >= 0) return "manga";
    if (path.indexOf("chess") >= 0) return "chess";
    if (path.indexOf("clanwars") >= 0 || path.indexOf("arena") >= 0 || path.indexOf("weapons") >= 0) return "clanwars";
    if (path.indexOf("panel") >= 0) return "panel";
    if (path.indexOf("arcade") >= 0) return "arcade";
    if (path.indexOf("hub") >= 0 || path.indexOf("games") >= 0) return "hub";
    return "games";
  }

  var musicPrefsSaved = false;
  var musicUserStopped = false;
  function loadMusicPrefs() {
    try {
      var rawPrefs = localStorage.getItem(MUSIC_PREF_KEY);
      musicPrefsSaved = Boolean(rawPrefs);
      var prefs = JSON.parse(rawPrefs || "{}");
      music.volume = Number.isFinite(Number(prefs.volume)) ? Number(prefs.volume) : music.volume;
      music.muted = Boolean(prefs.muted);
      music.shuffle = Boolean(prefs.shuffle);
      music.repeat = ["off", "all", "one"].indexOf(prefs.repeat) >= 0 ? prefs.repeat : "all";
      music.lastId = String(prefs.lastId || "");
    } catch (e) {}
  }

  function saveMusicPrefs() {
    try { localStorage.setItem(MUSIC_PREF_KEY, JSON.stringify({ volume: music.volume, muted: music.muted, shuffle: music.shuffle, repeat: music.repeat, lastId: music.tracks[music.index] && music.tracks[music.index].id || "" })); } catch (e) {}
  }

  function musicButton(selector) { return music.dock && music.dock.querySelector(selector); }
  function musicTime(seconds) {
    if (!Number.isFinite(seconds) || seconds < 0) return "0:00";
    return Math.floor(seconds / 60) + ":" + String(Math.floor(seconds % 60)).padStart(2, "0");
  }


  // أيقونات SVG أصلية موحّدة للمشغل: خط واحد بسماكة ثابتة ولون currentColor،
  // بلا رموز تعبيرية تختلف من جهاز لآخر.
  var MUSIC_ICONS = {
    note: '<path d="M9 18V6l10-2v11"/><circle cx="6.5" cy="18" r="2.5"/><circle cx="16.5" cy="15" r="2.5"/>',
    close: '<path d="M6 6l12 12M18 6L6 18"/>',
    refresh: '<path d="M20 12a8 8 0 1 1-2.34-5.66"/><path d="M20 3v4h-4"/>',
    prev: '<path d="M6 5v14"/><path d="M18 6l-8 6 8 6z" fill="currentColor" stroke="none"/>',
    next: '<path d="M18 5v14"/><path d="M6 6l8 6-8 6z" fill="currentColor" stroke="none"/>',
    play: '<path d="M8 5.5v13l11-6.5z" fill="currentColor" stroke="none"/>',
    pause: '<path d="M8 5v14M16 5v14" stroke-width="2.6"/>',
    stop: '<rect x="7" y="7" width="10" height="10" rx="1.5" fill="currentColor" stroke="none"/>',
    volume: '<path d="M4 10v4h3.5L12 18V6L7.5 10z" fill="currentColor" stroke="none"/><path d="M15.5 9.5a4 4 0 0 1 0 5"/><path d="M18 7a7.5 7.5 0 0 1 0 10"/>',
    mute: '<path d="M4 10v4h3.5L12 18V6L7.5 10z" fill="currentColor" stroke="none"/><path d="M15.5 9.5l5 5M20.5 9.5l-5 5"/>',
    shuffle: '<path d="M4 7h4l8 10h4"/><path d="M17 4l3 3-3 3"/><path d="M4 17h4l2.5-3.1"/><path d="M13.5 10.1L16 7h4"/><path d="M17 14l3 3-3 3"/>',
    repeat: '<path d="M17 3l3 3-3 3"/><path d="M20 6H8a4 4 0 0 0-4 4v1"/><path d="M7 21l-3-3 3-3"/><path d="M4 18h12a4 4 0 0 0 4-4v-1"/>',
    sfx: '<path d="M5 10v4M9 7v10M13 4v16M17 8v8M21 11v2"/>',
    bars: '<path d="M6 18v-6M11 18V6M16 18v-9" stroke-width="2.4"/>'
  };
  function musicIcon(name, cls) {
    return '<svg class="mst-ic' + (cls ? " " + cls : "") + '" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">' + (MUSIC_ICONS[name] || "") + "</svg>";
  }
  function setMusicButton(button, icon, label) {
    if (!button) return;
    var html = musicIcon(icon) + (label ? "<span>" + label + "</span>" : "");
    if (button.innerHTML !== html) button.innerHTML = html;
  }

  function renderMusic() {
    if (!music.dock) return;
    var current = music.tracks[music.index];
    musicButton("[data-mst-track]").textContent = current ? current.name : "لا توجد مقاطع متاحة";
    musicButton("[data-mst-status]").textContent = music.status;
    var play = musicButton("[data-mst-action='play']");
    var showPlaying = music.playing || music.intentPlaying;
    setMusicButton(play, showPlaying ? "pause" : "play");
    play.classList.toggle("is-playing", showPlaying);
    play.setAttribute("aria-label", showPlaying ? "إيقاف الموسيقى مؤقتاً" : "تشغيل الموسيقى");
    play.setAttribute("aria-pressed", String(showPlaying));
    var mute = musicButton("[data-mst-action='mute']");
    setMusicButton(mute, music.muted ? "mute" : "volume");
    mute.classList.toggle("active", music.muted);
    mute.setAttribute("aria-label", music.muted ? "إلغاء كتم الموسيقى" : "كتم الموسيقى");
    mute.setAttribute("aria-pressed", String(music.muted));
    var shuffle = musicButton("[data-mst-action='shuffle']");
    shuffle.setAttribute("aria-pressed", String(music.shuffle));
    shuffle.setAttribute("aria-label", music.shuffle ? "إيقاف التشغيل العشوائي" : "تشغيل العشوائي");
    setMusicButton(shuffle, "shuffle", "عشوائي");
    shuffle.classList.toggle("active", music.shuffle);
    var repeat = musicButton("[data-mst-action='repeat']");
    setMusicButton(repeat, "repeat", music.repeat === "one" ? "تكرار الأغنية" : music.repeat === "all" ? "تكرار القائمة" : "التكرار متوقف");
    repeat.classList.toggle("active", music.repeat !== "off");
    repeat.classList.toggle("repeat-one", music.repeat === "one");
    repeat.setAttribute("aria-label", music.repeat === "off" ? "تشغيل التكرار" : music.repeat === "one" ? "تكرار القائمة" : "إيقاف التكرار");
    repeat.setAttribute("aria-pressed", String(music.repeat !== "off"));
    var vol = musicButton("[data-mst-volume]");
    vol.max = String(Math.round(music.maxVolume * 100));
    vol.value = String(Math.round(Math.min(music.volume, music.maxVolume) * 100));
    musicButton("[data-mst-volume-value]").textContent = vol.value + "%";
    var sfxButton = musicButton("[data-mst-action='sfx']");
    setMusicButton(sfxButton, muted ? "mute" : "sfx", muted ? "تشغيل المؤثرات" : "كتم المؤثرات");
    sfxButton.classList.toggle("active", muted);
    sfxButton.setAttribute("aria-label", muted ? "تشغيل المؤثرات الصوتية" : "كتم المؤثرات الصوتية");
    sfxButton.setAttribute("aria-pressed", String(muted));
    var progress = musicButton("[data-mst-progress]");
    var duration = music.audio && Number.isFinite(music.audio.duration) ? music.audio.duration : 0;
    progress.max = String(Math.max(1, Math.floor(duration)));
    progress.value = String(Math.min(Math.floor(music.audio && music.audio.currentTime || 0), Number(progress.max)));
    progress.disabled = !duration;
    musicButton("[data-mst-time]").textContent = musicTime(music.audio && music.audio.currentTime || 0) + " / " + musicTime(duration);
    var counter = musicButton("[data-mst-counter]");
    if (counter) counter.textContent = music.tracks.length ? (music.index + 1) + " / " + music.tracks.length : "0 / 0";
    var queue = musicButton("[data-mst-queue]");
    if (queue) {
      queue.innerHTML = music.tracks.map(function (t, i) {
        var active = i === music.index;
        return '<button type="button" class="mst-queue-row' + (active ? " active" : "") + '" data-mst-queue-index="' + i + '" aria-current="' + (active ? "true" : "false") + '"><span class="mst-queue-num">' + (active && showPlaying ? musicIcon("bars", "mst-ic-bars") : (i + 1)) + '</span><span class="mst-queue-name"></span><span class="mst-queue-state">' + (active ? (showPlaying ? "يعمل الآن" : "المختار") : "تشغيل") + '</span></button>';
      }).join("") || '<p class="mst-queue-empty">لا توجد أغانٍ بعد — ارفع أغنية من إدارة الموسيقى.</p>';
      Array.prototype.forEach.call(queue.querySelectorAll(".mst-queue-name"), function (el, i) { el.textContent = music.tracks[i].name; });
    }
  }

  function mountMusicPlayer() {
    if (music.dock || !document.body) return;
    var dock = document.createElement("div");
    dock.className = "mst-player-dock";
    dock.setAttribute("role", "group");
    dock.setAttribute("aria-label", "مشغل موسيقى MUSASHI");
    dock.innerHTML = '<button class="mst-player-trigger" type="button" aria-label="فتح مشغل الموسيقى" aria-expanded="false"">' + musicIcon("note") + '</button>' +
      '<section class="mst-player-panel" hidden aria-label="مشغل الموسيقى">' +
      '<div class="mst-player-heading"><b>موسيقى MUSASHI</b><button type="button" data-mst-action="close" aria-label="إغلاق مشغل الموسيقى"">' + musicIcon("close") + '</button></div>' +
      '<strong data-mst-track>جارٍ تحميل المقاطع…</strong><small data-mst-status aria-live="polite">اضغط تشغيل لبدء الموسيقى.</small>' +
      '<div class="mst-player-queue-head"><span>قائمة التشغيل</span><span data-mst-counter>0 / 0</span><button type="button" data-mst-action="refresh" aria-label="تحديث قائمة الأغاني"">' + musicIcon("refresh") + '<span>تحديث</span></button></div><div class="mst-player-queue" data-mst-queue></div>' +
      '<div class="mst-player-controls"><button type="button" data-mst-action="prev" aria-label="المقطع السابق"">' + musicIcon("prev") + '</button><button type="button" data-mst-action="play" aria-label="تشغيل الموسيقى"">' + musicIcon("play") + '</button><button type="button" data-mst-action="next" aria-label="المقطع التالي"">' + musicIcon("next") + '</button><button type="button" data-mst-action="stop" aria-label="إيقاف الموسيقى بالكامل"">' + musicIcon("stop") + '</button><button type="button" data-mst-action="mute" aria-label="كتم الموسيقى"">' + musicIcon("volume") + '</button></div>' +
      '<div class="mst-player-progress"><input type="range" min="0" max="1" value="0" data-mst-progress aria-label="تقدم المقطع"><span data-mst-time>0:00 / 0:00</span></div>' +
      '<div class="mst-player-volume"><span>الصوت</span><input type="range" min="0" max="100" value="25" data-mst-volume aria-label="مستوى صوت الموسيقى"><b data-mst-volume-value>25%</b></div>' +
      '<div class="mst-player-modes"><button type="button" data-mst-action="shuffle" aria-label="تشغيل العشوائي" aria-pressed="false"">' + musicIcon("shuffle") + '<span>عشوائي</span></button><button type="button" data-mst-action="repeat" aria-label="إيقاف التكرار" aria-pressed="true"">' + musicIcon("repeat") + '<span>تكرار القائمة</span></button><button type="button" data-mst-action="sfx" aria-label="كتم المؤثرات الصوتية" aria-pressed="' + String(muted) + '"">' + musicIcon(muted ? "mute" : "sfx") + '<span>المؤثرات</span></button></div>' +
      '</section>';
    music.dock = dock;
    music.panel = dock.querySelector(".mst-player-panel");
    var host = document.querySelector(".mu-top-actions");
    if (host) { dock.classList.add("in-header"); host.appendChild(dock); }
    else { dock.classList.add("floating"); document.body.appendChild(dock); }
    var trigger = dock.querySelector(".mst-player-trigger");
    trigger.addEventListener("click", function () {
      music.panel.hidden = !music.panel.hidden;
      if (!music.panel.hidden) refreshMusicList();
      trigger.setAttribute("aria-expanded", String(!music.panel.hidden));
      trigger.setAttribute("aria-label", music.panel.hidden ? "فتح مشغل الموسيقى" : "إغلاق مشغل الموسيقى");
    });
    dock.addEventListener("click", function (event) {
      var button = event.target.closest("[data-mst-action]");
      if (!button) return;
      var action = button.getAttribute("data-mst-action");
      if (action === "close") { music.panel.hidden = true; trigger.setAttribute("aria-expanded", "false"); }
      if (action === "play") toggleMusicPlayback();
      if (action === "stop") stopMusicPlayback();
      if (action === "refresh") refreshMusicList();
      if (action === "next") stepMusic(1);
      if (action === "prev") stepMusic(-1);
      if (action === "mute") { music.muted = !music.muted; applyMusicVolume(); saveMusicPrefs(); renderMusic(); }
      if (action === "shuffle") { music.shuffle = !music.shuffle; music.history = []; music.status = music.shuffle ? "التشغيل العشوائي مفعّل." : "التشغيل العشوائي متوقف — الترتيب كما في القائمة."; saveMusicPrefs(); renderMusic(); }
      if (action === "repeat") { music.repeat = music.repeat === "all" ? "one" : music.repeat === "one" ? "off" : "all"; music.status = music.repeat === "one" ? "تكرار المقطع الحالي مفعّل." : music.repeat === "all" ? "تكرار القائمة مفعّل." : "التكرار متوقف — تنتهي القائمة عند آخر مقطع."; saveMusicPrefs(); renderMusic(); }
      if (action === "sfx") { muted = !muted; try { localStorage.setItem("musashi_sfx", muted ? "off" : "on"); } catch (e) {} button.setAttribute("aria-pressed", String(muted)); setMusicButton(button, muted ? "mute" : "sfx", muted ? "تشغيل المؤثرات" : "كتم المؤثرات"); button.classList.toggle("active", muted); if (!muted) sfx.click(); }
    });
    dock.addEventListener("click", function (event) {
      var row = event.target.closest("[data-mst-queue-index]");
      if (!row || row.getAttribute("data-mst-queue-index") === null) return;
      var i = Number(row.getAttribute("data-mst-queue-index"));
      if (i === music.index) toggleMusicPlayback(); else goToMusicTrack(i, true);
    });
    dock.addEventListener("input", function (event) {
      var el = event.target;
      if (el.matches("[data-mst-volume]")) { music.volume = Math.min(Number(el.value) / 100, music.maxVolume); applyMusicVolume(); saveMusicPrefs(); renderMusic(); }
      if (el.matches("[data-mst-progress]") && music.audio && Number.isFinite(music.audio.duration)) music.audio.currentTime = Number(el.value);
    });
    var audioElement = document.createElement("audio");
    audioElement.preload = "none";
    audioElement.setAttribute("aria-hidden", "true");
    audioElement.addEventListener("play", function () { var t = music.tracks[music.index]; if (t) delete music.failed[t.id || t.url]; music.playing = true; music.intentPlaying = true; music.status = "تعمل الموسيقى."; renderMusic(); dispatchMusicChange(); });
    // pause حدث وصفي فقط: لا يمسّ intentPlaying ولا musicUserStopped —
    // التبديل/الانتهاء يمرّان به أيضًا وليسا إيقافًا من المستخدم.
    audioElement.addEventListener("pause", function () { music.playing = false; renderMusic(); dispatchMusicChange(); });
    audioElement.addEventListener("waiting", function () { if (music.intentPlaying) { music.status = "جارٍ تحميل الصوت…"; renderMusic(); } });
    audioElement.addEventListener("playing", function () { music.playing = true; music.status = "تعمل الموسيقى."; renderMusic(); });
    audioElement.addEventListener("timeupdate", renderMusic);
    audioElement.addEventListener("loadedmetadata", renderMusic);
    audioElement.addEventListener("durationchange", renderMusic);
    audioElement.addEventListener("ended", function () {
      music.playing = false;
      if (!music.intentPlaying) { renderMusic(); return; }
      if (music.repeat === "one") {
        try { audioElement.currentTime = 0; } catch (e) {}
        playMusic();
      } else if (music.shuffle || music.index < music.tracks.length - 1 || music.repeat === "all") {
        stepMusic(1, true); // انتهاء تلقائي: التالي يُشغَّل صراحة لا عبر toggle
      } else {
        music.intentPlaying = false; musicUserStopped = true;
        music.status = "انتهت قائمة التشغيل — اضغط تشغيل لإعادتها من الأول.";
        music.index = 0; selectMusicTrack(0); loadSelectedMusicFile(); renderMusic(); dispatchMusicChange();
      }
    });
    audioElement.addEventListener("error", function () { handleMusicError(); });
    document.body.appendChild(audioElement);
    music.audio = audioElement;
    renderMusic();
  }

  function dispatchMusicChange() {
    try { window.dispatchEvent(new CustomEvent("musashi-music-change", { detail: { playing: music.playing, volume: music.volume, muted: music.muted, name: music.tracks[music.index] && music.tracks[music.index].name || "" } })); } catch (e) {}
  }

  function applyMusicVolume() {
    if (music.audio) music.audio.volume = music.muted ? 0 : Math.min(music.volume, music.maxVolume);
    dispatchMusicChange();
  }

  function duckMusicForEffect() {
    if (!music || !music.audio || !music.intentPlaying || music.muted) return;
    if (musicDuckTimer) clearTimeout(musicDuckTimer);
    music.audio.volume = Math.min(0.2, music.volume, music.maxVolume);
    musicDuckTimer = setTimeout(function () { musicDuckTimer = null; applyMusicVolume(); }, 650);
  }

  function musicTrackUrl(track) {
    try {
      var url = new URL(track && track.url, location.href);
      if (url.origin !== location.origin) return null;
      if (!(url.pathname.startsWith("/api/music/") || url.pathname.startsWith("/images/musashi/"))) return null;
      return url;
    } catch (e) { return null; }
  }

  function selectMusicTrack(index) {
    if (!music.tracks.length) return false;
    var next = Math.max(0, Math.min(music.tracks.length - 1, index));
    if (!musicTrackUrl(music.tracks[next])) return false;
    music.index = next;
    saveMusicPrefs(); renderMusic();
    return true;
  }

  // تحميل مصدر المقطع المختار فعلًا في العنصر (كان التبديل يغيّر الاسم فقط
  // ويبقى المصدر القديم). يُعيد true إن كان المصدر جاهزًا للتشغيل.
  function loadSelectedMusicFile() {
    var track = music.tracks[music.index];
    if (!track || !music.audio) return false;
    var url = musicTrackUrl(track);
    if (!url) return false;
    if (music.audio.src !== url.href) {
      music.audio.src = url.href;
      music.audio.load();
    }
    return true;
  }

  function musicPlayErrorMessage(e) {
    if (e && e.name === "NotAllowedError") return "المتصفح منع التشغيل التلقائي — اضغط تشغيل لتشغيل الموسيقى.";
    if (e && e.name === "NotSupportedError") return "صيغة هذا المقطع غير مدعومة في متصفحك أو الملف تالف — جرّب المقطع التالي.";
    return "لم يبدأ الصوت — تحقّق من اتصالك ثم اضغط تشغيل مجدداً.";
  }

  // تشغيل صريح للمقطع الحالي — لا toggle: قرار التشغيل/الإيقاف لا يُستنتج
  // من حالة لحظية قديمة. جيل التشغيل يبطل رفض play() لمقطع تم تجاوزه.
  async function playMusic() {
    if (!music.audio) return false;
    if (music.index < 0 && !selectMusicTrack(0)) {
      music.intentPlaying = false;
      music.status = music.tracks.length ? "رابط المقطع غير صالح." : "لا توجد مقاطع مفعّلة لهذا الموقع — فعّل مقطعًا من إدارة الموسيقى.";
      renderMusic(); return false;
    }
    if (!loadSelectedMusicFile()) {
      music.intentPlaying = false;
      music.status = "رابط المقطع غير صالح — اختر مقطعًا آخر أو حدّث الصفحة.";
      renderMusic(); return false;
    }
    musicUserStopped = false;
    music.intentPlaying = true;
    applyMusicVolume();
    var generation = ++musicGeneration;
    music.status = "جارٍ تشغيل «" + (music.tracks[music.index].name || "المقطع") + "»…";
    renderMusic();
    try {
      await music.audio.play();
      if (generation !== musicGeneration) return false; // بُدّل أثناء الانتظار
      music.playing = true;
      music.status = "تعمل الموسيقى.";
      renderMusic(); dispatchMusicChange();
      return true;
    } catch (e) {
      if (generation !== musicGeneration || (e && e.name === "AbortError")) return false;
      music.playing = false;
      music.intentPlaying = false;
      musicUserStopped = true; // لا إعادة محاولة مع كل ضغطة في الصفحة
      music.status = musicPlayErrorMessage(e);
      renderMusic(); dispatchMusicChange();
      return false;
    }
  }

  function pauseMusic() {
    musicGeneration++;
    music.intentPlaying = false;
    musicUserStopped = true;
    if (music.audio) music.audio.pause();
    music.playing = false;
    music.status = "توقفت مؤقتاً — اضغط تشغيل للاستئناف.";
    renderMusic(); dispatchMusicChange();
  }

  function toggleMusicPlayback() {
    if (!music.audio) return Promise.resolve(false);
    if (music.intentPlaying || (music.playing && music.audio && !music.audio.paused && !music.audio.ended)) {
      pauseMusic();
      return Promise.resolve(false);
    }
    return playMusic();
  }

  function stopMusicPlayback() {
    musicGeneration++;
    music.intentPlaying = false;
    musicUserStopped = true;
    if (music.audio) { music.audio.pause(); try { music.audio.currentTime = 0; } catch (e) {} }
    music.playing = false; music.status = "أُوقفت الموسيقى."; renderMusic(); dispatchMusicChange();
  }

  // تلف/شبكة: رسالة عربية واضحة، وتخطٍّ تلقائي لمقطع سليم إن كنا نشغّل —
  // بلا حلقة: كل مقطع فاشل يُعلَّم ولا يُعاد حتى تُستنفد القائمة.
  function handleMusicError() {
    if (!music.audio || !music.audio.src) return;
    var track = music.tracks[music.index];
    var code = music.audio.error && music.audio.error.code;
    music.playing = false;
    if (track) music.failed[track.id || track.url] = true;
    var reason = code === 2
      ? "انقطع تحميل الصوت — تحقّق من اتصالك."
      : "هذا المقطع تالف أو صيغته غير مدعومة في متصفحك.";
    if (music.intentPlaying) {
      var next = -1;
      for (var i = 1; i <= music.tracks.length; i++) {
        var cand = (music.index + i) % music.tracks.length;
        var t = music.tracks[cand];
        if (!music.failed[t.id || t.url]) { next = cand; break; }
      }
      if (next >= 0 && next !== music.index) {
        music.status = reason + " جارٍ تخطّيه للمقطع التالي…";
        renderMusic();
        goToMusicTrack(next, true);
        return;
      }
    }
    music.intentPlaying = false;
    musicUserStopped = true;
    music.status = reason + " اضغط «التالي» أو «تشغيل» للمحاولة مجدداً.";
    renderMusic(); dispatchMusicChange();
  }

  function goToMusicTrack(next, shouldPlay) {
    if (!selectMusicTrack(next)) {
      music.status = "رابط المقطع غير صالح — حدّث الصفحة وحاول مجدداً.";
      renderMusic(); return Promise.resolve(false);
    }
    musicGeneration++; // أي play() معلّق للمقطع السابق لم يعد يخصّنا
    loadSelectedMusicFile(); // المصدر الجديد فورًا حتى لو متوقفًا (المدة/الاسم يطابقان)
    if (shouldPlay) return playMusic();
    music.playing = false;
    music.status = "تم اختيار «" + music.tracks[music.index].name + "» — اضغط تشغيل للتشغيل.";
    renderMusic(); dispatchMusicChange();
    return Promise.resolve(false);
  }

  // التالي/السابق يدويًا يلفّان دائمًا (طلب صريح من المستخدم)؛ repeat يحكم
  // الانتهاء التلقائي فقط. shuffle: التالي عشوائي مختلف، والسابق من سجلّ فعلي.
  function stepMusic(direction, autoAdvance) {
    if (!music.tracks.length) {
      music.status = "لا توجد مقاطع مفعّلة لهذا الموقع — فعّل مقطعًا من إدارة الموسيقى.";
      renderMusic(); return Promise.resolve(false);
    }
    var shouldPlay = Boolean(autoAdvance || music.intentPlaying);
    if (music.tracks.length === 1) {
      if (music.audio) { try { music.audio.currentTime = 0; } catch (e) {} }
      return shouldPlay ? playMusic() : goToMusicTrack(0, false);
    }
    var next;
    if (direction < 0 && music.history.length) {
      next = music.history.pop();
    } else if (music.shuffle && direction > 0) {
      do { next = Math.floor(Math.random() * music.tracks.length); } while (next === music.index);
      music.history.push(music.index);
    } else {
      next = (music.index + direction + music.tracks.length) % music.tracks.length;
      if (direction > 0) music.history.push(music.index);
    }
    if (music.history.length > 50) music.history.splice(0, music.history.length - 50);
    return goToMusicTrack(next, shouldPlay);
  }

  var musicRefreshing = false;
  async function refreshMusicList() {
    if (musicRefreshing) return false;
    musicRefreshing = true;
    var before = music.tracks.length;
    try {
      var ok = await loadMusicList(true);
      if (ok && music.tracks.length > before) music.status = "أُضيفت أغنية جديدة إلى القائمة — اضغطها أو زر التالي للانتقال إليها.";
      else if (ok && music.tracks.length > 1) music.status = "القائمة محدّثة — " + music.tracks.length + " أغانٍ. اضغط أي أغنية لتشغيلها.";
      renderMusic();
      return ok;
    } finally { musicRefreshing = false; }
  }

  async function loadMusicList(preserveCurrent) {
    music.site = musicSite();
    loadMusicPrefs();
    try {
      var response = await fetch("/api/music?site=" + encodeURIComponent(music.site), { cache: "no-store", credentials: "same-origin" });
      if (!response.ok) throw new Error("MUSIC_HTTP_" + response.status);
      var result = await response.json();
      // ترتيب الخادم هو المرجع (order فريد)؛ إزالة أي تكرار id/url دفاعيًا
      var seen = {};
      music.tracks = (Array.isArray(result.tracks) ? result.tracks : [])
        .filter(function (t) { return t && typeof t.name === "string" && typeof t.url === "string" && musicTrackUrl(t); })
        .sort(function (a, b) { return (Number.isFinite(a.order) ? a.order : 0) - (Number.isFinite(b.order) ? b.order : 0); })
        .filter(function (t) { var k = t.id || t.url; if (seen[k]) return false; seen[k] = true; return true; });
      music.history = []; music.failed = {};
      music.maxVolume = Math.max(0, Math.min(1, Number(result.maxVolume ?? 1)));
      // صوت المالك الافتراضي (حفظ الإعدادات) يُطبَّق فعلًا ما لم يغيّره هذا الجهاز
      if (!musicPrefsSaved && Number.isFinite(Number(result.volume))) music.volume = Math.max(0, Math.min(music.maxVolume, Number(result.volume)));
      if (music.volume > music.maxVolume) music.volume = music.maxVolume;
      var wanted = music.tracks.findIndex(function (t) { return t.id === music.lastId; });
      music.index = wanted >= 0 ? wanted : (music.tracks.length ? 0 : -1);
      if (preserveCurrent && music.audio && music.audio.src) {
        var playing = music.tracks.findIndex(function (t) { var u = musicTrackUrl(t); return u && u.href === music.audio.src; });
        if (playing >= 0) music.index = playing;
      }
      music.status = music.tracks.length ? "المتصفح يمنع التشغيل التلقائي — اضغط تشغيل أو أي مكان في الصفحة وتبدأ الموسيقى." : "لا توجد مقاطع مفعّلة لهذا الموقع — فعّل مقطعًا من إدارة الموسيقى.";
      renderMusic();
      return true;
    } catch (e) {
      // لا مشغّل ميت: المقطع الأساسي يبقى قابلًا للتشغيل بزر ▶ حتى لو تعذّرت القائمة
      music.tracks = [{ id: "built-in", name: "موسيقى موساشي الهادئة", url: "/images/musashi/pans-labyrinth-lullaby.mp3" }];
      music.index = 0;
      music.status = "تعذّر تحميل قائمة الموسيقى من الخادم — المقطع الأساسي جاهز، اضغط تشغيل.";
      renderMusic();
      return false;
    }
  }

  function initMusicPlayer() {
    if (document.getElementById("root")) {
      var mo = new MutationObserver(function () {
        var host = document.querySelector(".mu-top-actions");
        if (!host || !music.dock) return;
        if (!host.contains(music.dock)) { music.dock.classList.add("in-header"); music.dock.classList.remove("floating"); host.appendChild(music.dock); }
      });
      mo.observe(document.body, { childList: true, subtree: true });
    }
    mountMusicPlayer();
    loadMusicList();
    // سياسة المتصفح: لا صوت قبل تفاعل. أول ضغطة/لمسة في الصفحة تبدأ الموسيقى
    // (إلا إن أوقفها المستخدم بنفسه)، وزر ▶ يعمل دائمًا.
    var firstGesture = function (ev) {
      if (musicUserStopped || music.intentPlaying || music.playing || !music.tracks.length) return;
      if (ev.target && ev.target.closest && ev.target.closest(".mst-player-dock")) return;
      // الكتابة في حقل/شات ليست طلب تشغيل
      if (ev.type === "keydown" && ev.target && (ev.target.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(ev.target.tagName || ""))) return;
      playMusic();
    };
    document.addEventListener("pointerdown", firstGesture);
    document.addEventListener("keydown", firstGesture);
  }

  function injectMusicCss() {
    if (document.getElementById("mst-shared-music-css")) return;
    var style = document.createElement("style");
    style.id = "mst-shared-music-css";
    style.textContent = ".mst-player-dock{z-index:9999;font-family:'IBM Plex Sans Arabic','Segoe UI',Tahoma,sans-serif;direction:rtl;color:#fbf8ff}.mst-player-dock.floating{position:fixed;top:12px;left:12px}.mst-player-dock.in-header{position:relative;display:inline-flex;align-items:center;margin-inline-start:8px}.mst-player-trigger{width:40px;height:40px;border:1px solid rgba(217,189,120,.6);border-radius:50%;background:rgba(25,18,32,.95);color:#f0cf75;font-size:18px;cursor:pointer;box-shadow:0 5px 18px #0006}.mst-player-panel{position:absolute;top:calc(100% + 8px);left:0;width:min(360px,calc(100vw - 20px));max-height:calc(100dvh - 84px);overflow-y:auto;padding:16px;border:1px solid #8a6a9e;border-radius:20px;background:linear-gradient(180deg,#241631,#150e1e);box-shadow:0 18px 50px #000b;color:#f6f0ff}.mst-player-dock.in-header .mst-player-panel{position:fixed;top:66px;left:10px}.mst-player-panel[hidden]{display:none!important}.mst-player-heading,.mst-player-controls,.mst-player-progress,.mst-player-volume,.mst-player-modes,.mst-player-queue-head{display:flex;align-items:center;gap:8px}.mst-player-heading{justify-content:space-between;margin-bottom:8px;color:#eccf8d;font-size:15px;font-weight:800}.mst-player-panel button{border:1px solid #5d4a6e;border-radius:12px;background:#2a1e38;color:#f6f0ff;font:inherit;cursor:pointer;min-height:44px}.mst-player-panel button:active{transform:scale(.96)}.mst-player-panel [data-mst-track]{display:block;font-size:17px;font-weight:800;line-height:1.5;overflow-wrap:anywhere}.mst-player-panel [data-mst-status]{display:block;min-height:18px;margin-top:2px;color:#d8cde6;font-size:12.5px}.mst-player-queue-head{justify-content:space-between;}.mst-player-queue-head [data-mst-counter]{direction:ltr;font-variant-numeric:tabular-nums}.mst-player-queue-head{margin:12px 0 7px;font-size:13px;font-weight:700;color:#eccf8d}.mst-player-queue-head button{min-height:36px;padding:0 12px;font-size:12.5px}.mst-player-queue{display:grid;gap:6px;max-height:210px;overflow-y:auto}.mst-queue-row{display:flex;align-items:center;gap:10px;width:100%;padding:8px 11px;text-align:right}.mst-queue-row.active{border-color:#dfc37c;background:#3a2a1e;color:#ffe9ad}.mst-queue-num{flex:0 0 28px;height:28px;display:grid;place-items:center;border-radius:50%;background:#ffffff14;font-weight:800}.mst-queue-name{flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-size:14px}.mst-queue-state{font-size:11.5px;color:#cbbd9a;white-space:nowrap}.mst-queue-empty{color:#cdc4da;font-size:13px;margin:4px 0}.mst-player-controls{justify-content:center;margin:13px 0 9px}.mst-player-controls button{width:50px;height:50px;border-radius:50%;font-size:17px}.mst-player-controls [data-mst-action=play]{width:62px;height:62px;background:linear-gradient(135deg,#f0d48a,#c3a65c);color:#261b2d;font-size:22px;font-weight:900;border:0;box-shadow:0 8px 22px #c3a65c55}.mst-player-progress{gap:9px}.mst-player-progress input,.mst-player-volume input{min-width:0;flex:1;accent-color:#dfc37c;height:28px}.mst-player-progress span{min-width:76px;text-align:center;color:#e6dcf2;font-size:12.5px;direction:ltr;font-variant-numeric:tabular-nums}.mst-player-volume{margin-top:4px;font-size:13px}.mst-player-volume b{min-width:40px;text-align:left;color:#f0cf75;font-size:13px}.mst-player-modes{justify-content:space-between;margin-top:9px}.mst-player-modes button{flex:1;padding:0 6px;font-size:12.5px}.mst-player-modes button.active{border-color:#dfc37c;color:#f0cf75;background:#3a2c1c}.mst-ic{width:20px;height:20px;flex:0 0 auto;display:block}.mst-player-trigger{display:grid;place-items:center;transition:transform .15s ease,border-color .15s ease,box-shadow .15s ease,background .15s ease}.mst-player-trigger .mst-ic{width:19px;height:19px}.mst-player-trigger:hover{border-color:#f0cf75;transform:translateY(-1px);box-shadow:0 8px 22px #0008,0 0 0 3px rgba(240,207,117,.14)}.mst-player-trigger[aria-expanded=true]{background:linear-gradient(135deg,#f0d48a,#c3a65c);color:#261b2d;border-color:transparent}.mst-player-panel button{display:inline-flex;align-items:center;justify-content:center;gap:7px;transition:transform .13s ease,border-color .15s ease,background .15s ease,color .15s ease,box-shadow .15s ease}.mst-player-panel button:hover{border-color:rgba(240,207,117,.75);background:#342647;color:#ffe9ad}.mst-player-panel button:focus-visible,.mst-player-trigger:focus-visible{outline:2px solid #f0cf75;outline-offset:2px}.mst-player-panel button:active{transform:scale(.94)}.mst-player-heading button{width:36px;height:36px;min-height:36px;border-radius:50%;padding:0}.mst-player-heading .mst-ic{width:16px;height:16px}.mst-player-queue-head button{border-radius:99px}.mst-player-queue-head .mst-ic{width:15px;height:15px;transition:transform .35s ease}.mst-player-queue-head button:hover .mst-ic{transform:rotate(180deg)}.mst-player-controls{gap:10px}.mst-player-controls button{padding:0;box-shadow:inset 0 1px 0 rgba(255,255,255,.07),0 4px 14px rgba(0,0,0,.35)}.mst-player-controls .mst-ic{width:22px;height:22px}.mst-player-controls [data-mst-action=play]{position:relative}.mst-player-controls [data-mst-action=play] .mst-ic{width:27px;height:27px;margin-inline-start:2px}.mst-player-controls [data-mst-action=play].is-playing .mst-ic{margin-inline-start:0}.mst-player-controls [data-mst-action=play]:hover{background:linear-gradient(135deg,#f7e0a0,#d3b56e);color:#261b2d;transform:translateY(-1px);box-shadow:0 12px 28px #c3a65c66}.mst-player-controls button.active{border-color:#dfc37c;color:#f0cf75;background:#3a2c1c}.mst-player-modes button{border-radius:99px;font-weight:700;position:relative}.mst-player-modes .mst-ic{width:16px;height:16px}.mst-player-modes button.active{border-color:#dfc37c;color:#f0cf75;background:linear-gradient(180deg,#3d2f1d,#332612);box-shadow:inset 0 1px 0 rgba(255,233,173,.18)}.mst-player-modes button.active::after{content:'';position:absolute;bottom:5px;left:50%;transform:translateX(-50%);width:14px;height:2.5px;border-radius:99px;background:#f0cf75}.mst-player-modes button.repeat-one .mst-ic{color:#ffe9ad}.mst-queue-num .mst-ic-bars{width:15px;height:15px;color:#f0cf75}.mst-queue-row:hover{border-color:rgba(240,207,117,.55)}.mst-queue-row:focus-visible{outline:2px solid #f0cf75;outline-offset:1px}@media (prefers-reduced-motion:reduce){.mst-player-panel button,.mst-player-trigger,.mst-player-queue-head .mst-ic{transition:none}}@media(max-width:480px){.mst-player-dock.in-header .mst-player-panel{top:60px;left:8px;right:8px;width:auto}}";
    document.head.appendChild(style);
  }

  function victory() {
    sfx.win();
    confetti(150);
    vibrate([70, 40, 70, 40, 150]);
    flash();
  }

  document.addEventListener("click", function (ev) {
    var el = ev.target;
    if (!el || !el.closest) return;
    if (el.closest(".btn,.go,.chip,.tile,.dbtn,.wbtn,.pad,.back") && !el.closest(".mst-player-dock")) sfx.click();
  }, true);

  function revealOnScroll() {
    var els = null;
    try { els = document.querySelectorAll(".item"); } catch (e) { return; }
    if (!els || !els.length) return;
    var reduce = false;
    try { reduce = typeof window.matchMedia === "function" && window.matchMedia("(prefers-reduced-motion: reduce)").matches; } catch (e) {}
    if (reduce || typeof window.IntersectionObserver !== "function") return;
    try {
      var io = new IntersectionObserver(function (entries) {
        for (var i = 0; i < entries.length; i++) {
          if (entries[i].isIntersecting) {
            entries[i].target.classList.add("mst-in");
            io.unobserve(entries[i].target);
          }
        }
      }, { rootMargin: "0px 0px -6% 0px", threshold: 0.04 });
      Array.prototype.forEach.call(els, function (el) {
        if (el.classList.contains("mst-reveal") || el.classList.contains("mst-in")) return;
        el.classList.add("mst-reveal");
        io.observe(el);
      });
    } catch (e) {}
  }

  function injectHubLink() {
    var path = location.pathname.replace(/\/+$/, "") || "/";
    var skip = ["/", "/hub", "/panel", "/bank", "/top", "/bank-classic", "/dev", "/bankdev", "/music-admin"];
    if (skip.indexOf(path) >= 0 || path.indexOf("/chess") === 0) return;
    if (document.querySelector("[data-mst-hub-link]")) return;
    var src = new URLSearchParams(location.search);
    var keep = new URLSearchParams();
    ["c", "u", "n", "t"].forEach(function (k) { if (src.get(k)) keep.set(k, src.get(k)); });
    var a = document.createElement("a");
    a.setAttribute("data-mst-hub-link", "1");
    a.href = "/hub" + (keep.toString() ? "?" + keep.toString() : "");
    a.textContent = "🎮 مركز الألعاب";
    a.style.cssText = "position:fixed;bottom:calc(14px + env(safe-area-inset-bottom));right:14px;z-index:9998;" +
      "padding:9px 14px;border-radius:99px;border:1px solid rgba(217,189,120,.55);background:rgba(25,18,32,.94);" +
      "color:#f0cf75;font:700 13px system-ui,'Segoe UI',sans-serif;text-decoration:none;box-shadow:0 5px 18px rgba(0,0,0,.35)";
    document.body.appendChild(a);
  }

  function init() {
    var isInstallSite = Boolean(document.getElementById("root"));
    if (!isInstallSite) {
      try { injectCss(); } catch (e) {}
      try { revealOnScroll(); } catch (e) {}
      try { injectHubLink(); } catch (e) {}
    }
    try { injectMusicCss(); initMusicPlayer(); } catch (e) {}
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init);
  else init();

  window.MusashiUI = {
    sfx: sfx,
    confetti: confetti,
    victory: victory,
    isMuted: function () { return muted; },
    startMusic: toggleMusicPlayback,
    stopMusic: stopMusicPlayback,
    isMusicOn: function () { return music.playing; },
  };
  window.MusashiMusic = {
    toggle: toggleMusicPlayback,
    stop: stopMusicPlayback,
    next: function () { return stepMusic(1); },
    refresh: refreshMusicList,
    previous: function () { return stepMusic(-1); },
    play: playMusic,
    pause: pauseMusic,
    setVolume: function (value) { music.volume = Math.max(0, Math.min(music.maxVolume, Number(value) || 0)); applyMusicVolume(); saveMusicPrefs(); renderMusic(); },
    state: function () { return { playing: music.playing, intentPlaying: music.intentPlaying, index: music.index, shuffle: music.shuffle, repeat: music.repeat, volume: music.volume, muted: music.muted, track: music.tracks[music.index] || null, tracks: music.tracks.slice(), status: music.status }; },
  };
})();
