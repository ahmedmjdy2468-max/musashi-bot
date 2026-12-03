/**
 * ✨ MUSASHI BOT · lib/webgames/musashi-ui.js
 * طبقة واجهة موحّدة لكل صفحات الويب الداخلية:
 * - تحسين بصري موحّد: خلفية شفق متحركة، بطاقات زجاجية أعمق، دخول متدرج، توهج الأزرار.
 * - مؤثرات صوتية مُصنَّعة بـ WebAudio (بدون ملفات خارجية): نقرة، كوكيز، فوز، خسارة، ترقية، سحبة نادرة.
 * - موسيقى خلفية هادئة (وسطاء synth) مع زر مستقل يُحفظ محلياً ويتوقف عند إخفاء التبويب.
 * - اهتزاز الفوز/الخسارة على الجوال + وميض احتفالي عند الفوز.
 * - قصاصات احتفال (Confetti) عند الفوز + زر كتم الصوت يُحفظ محلياً.
 * يُحمَّل من /ui/musashi-ui.js — لا تبعيات خارجية.
 */
(function () {
  "use strict";
  if (window.MusashiUI) return;

  var muted = false;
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
    "html{scroll-behavior:smooth}",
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
    ".mst-mute{position:fixed;top:12px;left:12px;z-index:60;width:38px;height:38px;border-radius:50%;border:1px solid rgba(255,255,255,.18);background:rgba(10,12,24,.72);color:#eef1f8;font-size:16px;cursor:pointer;backdrop-filter:blur(8px);-webkit-backdrop-filter:blur(8px);display:flex;align-items:center;justify-content:center;transition:transform .15s ease,background .2s ease}",
    ".mst-music{left:58px}",
    ".mst-music.on{color:#f0b429;border-color:rgba(240,180,41,.5);animation:mstPulse 2.6s ease-in-out infinite}",
    ".mst-mute:hover{transform:scale(1.1);background:rgba(20,24,48,.85)}",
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

  function injectCss() {
    var style = document.createElement("style");
    style.textContent = CSS;
    document.head.appendChild(style);
    var aurora = document.createElement("div");
    aurora.className = "mst-aurora";
    document.body.appendChild(aurora);
    var grain = document.createElement("div");
    grain.className = "mst-grain";
    grain.setAttribute("aria-hidden", "true");
    document.body.appendChild(grain);
    var vig = document.createElement("div");
    vig.className = "mst-vignette";
    vig.setAttribute("aria-hidden", "true");
    document.body.appendChild(vig);
    var btn = document.createElement("button");
    btn.className = "mst-mute";
    btn.type = "button";
    btn.setAttribute("aria-label", "المؤثرات الصوتية");
    btn.textContent = muted ? "🔇" : "🔊";
    btn.addEventListener("click", function () {
      muted = !muted;
      try { localStorage.setItem("musashi_sfx", muted ? "off" : "on"); } catch (e) {}
      btn.textContent = muted ? "🔇" : "🔊";
      if (!muted) sfx.click();
    });
    document.body.appendChild(btn);

    var mbtn = document.createElement("button");
    mbtn.className = "mst-mute mst-music" + (musicOn ? " on" : "");
    mbtn.type = "button";
    mbtn.setAttribute("aria-label", "الموسيقى الخلفية");
    mbtn.textContent = musicOn ? "🎵" : "🎵̶";
    mbtn.addEventListener("click", function () {
      musicOn = !musicOn;
      try { localStorage.setItem("musashi_music", musicOn ? "on" : "off"); } catch (e) {}
      mbtn.classList.toggle("on", musicOn);
      mbtn.textContent = musicOn ? "🎵" : "🎵̶";
      if (musicOn) startAmbient();
      else stopAmbient();
    });
    document.body.appendChild(mbtn);
    document.addEventListener("pointerdown", function once() {
      document.removeEventListener("pointerdown", once);
      if (musicOn) startAmbient();
    });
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

  var musicOn = true;
  try { musicOn = localStorage.getItem("musashi_music") !== "off"; } catch (e) {}
  var musicTimer = null;
  var CHORDS = [
    [261.63, 329.63, 392.0],
    [220.0, 261.63, 329.63],
    [174.61, 261.63, 349.23],
    [196.0, 246.94, 293.66],
  ];
  var chordIdx = 0;

  function playChord() {
    var a = audio();
    if (!a || document.hidden) return;
    var chord = CHORDS[chordIdx % CHORDS.length];
    chordIdx++;
    for (var i = 0; i < chord.length; i++) {
      var osc = a.createOscillator();
      var g = a.createGain();
      osc.type = "sine";
      osc.frequency.value = chord[i];
      var t0 = a.currentTime;
      g.gain.setValueAtTime(0.0001, t0);
      g.gain.linearRampToValueAtTime(0.022, t0 + 1.6);
      g.gain.linearRampToValueAtTime(0.0001, t0 + 3.8);
      osc.connect(g); g.connect(a.destination);
      osc.start(t0); osc.stop(t0 + 4);
    }
    tone(a, chord[0] * 2, 0.2, 1.2, "triangle", 0.012);
  }

  function startAmbient() {
    if (musicTimer || !musicOn) return;
    playChord();
    musicTimer = setInterval(playChord, 4200);
  }

  function stopAmbient() {
    if (musicTimer) { clearInterval(musicTimer); musicTimer = null; }
  }

  document.addEventListener("visibilitychange", function () {
    if (document.hidden) stopAmbient();
    else if (musicOn) startAmbient();
  });

  function victory() {
    sfx.win();
    confetti(150);
    vibrate([70, 40, 70, 40, 150]);
    flash();
  }

  document.addEventListener("click", function (ev) {
    var el = ev.target;
    if (!el || !el.closest) return;
    if (el.closest(".btn,.go,.chip,.tile,.dbtn,.wbtn,.pad,.back") && !el.closest(".mst-mute")) sfx.click();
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

  function init() {
    try { injectCss(); } catch (e) {}
    try { revealOnScroll(); } catch (e) {}
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init);
  else init();

  window.MusashiUI = {
    sfx: sfx,
    confetti: confetti,
    victory: victory,
    isMuted: function () { return muted; },
    startMusic: startAmbient,
    stopMusic: stopAmbient,
    isMusicOn: function () { return musicOn; },
  };
})();
