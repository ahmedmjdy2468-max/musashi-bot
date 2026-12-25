/**
 * 🔱 MUSASHI BOT · lib/studyWeb.js
 * صفحة «مذاكرة موساشي» على الويب — تُخدَّم من عملية البوت نفسها:
 * - GET  /study                 → صفحة عربية RTL (مهام · بطاقات مراجعة · تركيز)
 * - GET  /api/study/state?t=    → ملخص مذاكرتك الحقيقي (توكن موقّع)
 * - POST /api/study/action      → { t, op, ... } نفس دوال core/studySystem.js
 * بلا بيانات وهمية: الحساب الجديد يرى حالات فارغة صريحة وخطوات البدء.
 */
import { verifyWebToken, publicWebBase } from "./bankWeb.js";
import { scopedWebLink, isScopedWebToken, verifyScopedWebToken } from "./bank/webToken.js";
import { NO_STORE_HEADERS, INLINE_PAGE_CSP } from "./buildVersion.js";
import {
  studySummary, addStudyTask, completeStudyTask, deleteStudyTask,
  addStudyCard, reviewStudyCard, deleteStudyCard,
  startFocusSession, finishFocusSession,
} from "../core/studySystem.js";

function sendJson(res, status, payload) {
  if (res.headersSent) { try { res.end(); } catch {} return; }
  res.writeHead(status, {
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "no-store",
    "X-Content-Type-Options": "nosniff",
  });
  res.end(JSON.stringify(payload));
}

/** رابط صفحة المذاكرة الموقّع — null إذا لم يُضبط عنوان HTTPS عام. */
export function studyLink(chatId, sender, pushName = "") {
  return scopedWebLink(publicWebBase(), "/study", { u: sender, c: chatId, scope: "study" });
}

function authJid(tokenRaw) {
  // توكن study المقيّد مباشرة، أو الداخلي بعد تبديل البوابة
  const token = isScopedWebToken(String(tokenRaw || ""))
    ? (() => { const v = verifyScopedWebToken(tokenRaw); return v.ok && v.payload.scope === "study" ? v : { ok: false, reason: "توكّن غير صالح" }; })()
    : verifyWebToken(tokenRaw || "");
  if (!token.ok) return { error: token.reason };
  const jid = token.payload.u;
  if (!jid || !/^(?:\d{6,20})@s\.whatsapp\.net$/.test(jid)) return { error: "توكّن غير صالح" };
  return { jid };
}

function readJsonBody(req) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let size = 0;
    req.on("data", (chunk) => {
      size += chunk.length;
      if (size > 16 * 1024) { reject(new Error("too-large")); return; }
      chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(String(chunk)));
    });
    req.on("end", () => {
      try {
        const raw = Buffer.concat(chunks).toString("utf8");
        resolve(raw ? JSON.parse(raw) : {});
      } catch (err) { reject(err); }
    });
    req.on("error", reject);
  });
}

const OPS = {
  addTask: (jid, p) => addStudyTask(jid, p.text),
  completeTask: (jid, p) => completeStudyTask(jid, p.id),
  deleteTask: (jid, p) => deleteStudyTask(jid, p.id),
  addCard: (jid, p) => addStudyCard(jid, p.front, p.back),
  reviewCard: (jid, p) => reviewStudyCard(jid, p.id, p.grade),
  deleteCard: (jid, p) => deleteStudyCard(jid, p.id),
  startFocus: (jid, p) => startFocusSession(jid, p.minutes),
  finishFocus: (jid) => finishFocusSession(jid),
  cancelFocus: (jid) => finishFocusSession(jid, { cancel: true }),
};

export function studyPageHtml() {
  return `<!doctype html>
<html lang="ar" dir="rtl">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<title>مذاكرة موساشي ⚔️</title>
<style>
  *{box-sizing:border-box}
  body{margin:0;font-family:system-ui,"Segoe UI",Tahoma,sans-serif;background:#0b1220;color:#e8eef7;line-height:1.7}
  main{max-width:640px;margin:0 auto;padding:20px 16px 48px}
  h1{font-size:28px;margin:8px 0 4px}
  .sub{color:#9fb3c8;margin:0 0 18px}
  section{background:#121c2e;border:1px solid #22314d;border-radius:16px;padding:16px;margin:0 0 14px}
  h2{font-size:19px;margin:0 0 10px}
  .stats{display:flex;gap:10px;flex-wrap:wrap}
  .stat{flex:1 1 120px;background:#0e1728;border-radius:12px;padding:10px;text-align:center}
  .stat b{display:block;font-size:22px;color:#4ade80}
  ul{list-style:none;margin:0;padding:0}
  li{display:flex;gap:8px;align-items:center;padding:9px 0;border-bottom:1px solid #1d2a44;overflow-wrap:anywhere}
  li:last-child{border-bottom:0}
  .grow{flex:1;min-width:0}
  .done{color:#7d8fa8;text-decoration:line-through}
  .empty{color:#9fb3c8;margin:6px 0}
  input,textarea{width:100%;background:#0e1728;color:#e8eef7;border:1px solid #2b3d5f;border-radius:10px;padding:11px;font:inherit;margin:0 0 8px}
  button{font:inherit;border:0;border-radius:10px;padding:10px 16px;cursor:pointer}
  .cta{background:#16a34a;color:#fff;font-weight:700;width:100%}
  .cta:active{background:#15803d}
  .ghost{background:#1d2a44;color:#e8eef7;padding:7px 12px}
  .danger{background:#3b1d24;color:#fda4af;padding:7px 12px}
  .row{display:flex;gap:8px;flex-wrap:wrap}
  .row button{flex:1}
  .card-front{font-size:20px;font-weight:700}
  .card-back{color:#4ade80;white-space:pre-wrap;overflow-wrap:anywhere}
  #msg{min-height:28px;color:#fbbf24;margin:0 0 10px}
  .timer{font-size:40px;font-weight:800;text-align:center;color:#4ade80;direction:ltr}
</style>
</head>
<body>
<main>
  <h1>📚 مذاكرة موساشي</h1>
  <p class="sub">مهامك وبطاقات مراجعتك وجلسات تركيزك — محفوظة في حسابك، وتظهر نفسها في واتساب بأمر <b>.مذاكرة</b></p>
  <p id="msg" role="status"></p>

  <section>
    <h2>📊 ملخصك</h2>
    <div class="stats">
      <div class="stat"><b id="st-tasks">–</b>مهمة نشطة</div>
      <div class="stat"><b id="st-due">–</b>بطاقة مستحقة</div>
      <div class="stat"><b id="st-min">–</b>دقيقة تركيز</div>
      <div class="stat"><b id="st-streak">–</b>يوم متتالٍ 🔥</div>
    </div>
  </section>

  <section>
    <h2>⏱️ جلسة تركيز</h2>
    <div id="focus-box"></div>
  </section>

  <section>
    <h2>✅ مهام المذاكرة</h2>
    <ul id="tasks"></ul>
    <p class="empty" id="tasks-empty" hidden>لا مهام بعد — أضف أول مهمة تحت، مثل: مراجعة كلمات الوحدة الأولى.</p>
    <input id="task-text" maxlength="120" placeholder="مهمة جديدة…" aria-label="مهمة جديدة">
    <button class="cta" id="task-add">➕ أضف المهمة</button>
  </section>

  <section>
    <h2>🃏 بطاقات المراجعة</h2>
    <div id="review-box"></div>
    <input id="card-front" maxlength="160" placeholder="وجه البطاقة (السؤال أو الكلمة)" aria-label="وجه البطاقة">
    <textarea id="card-back" maxlength="400" rows="2" placeholder="ظهر البطاقة (الإجابة أو المعنى)" aria-label="ظهر البطاقة"></textarea>
    <button class="cta" id="card-add">➕ أضف البطاقة</button>
    <ul id="cards"></ul>
  </section>
</main>
<script>
"use strict";
var token = new URLSearchParams(location.search).get("t") || "";
var state = null;
var shownBack = false;
var timerId = null;
function el(id){ return document.getElementById(id); }
function msg(text){ el("msg").textContent = text || ""; }
function api(path, body){
  var opts = body ? { method:"POST", headers:{"Content-Type":"application/json"}, body: JSON.stringify(body) } : {};
  return fetch(path, opts).then(function(r){ return r.json().then(function(j){ return { status:r.status, json:j }; }); });
}
function load(){
  return api("/api/study/state?t=" + encodeURIComponent(token)).then(function(r){
    if (!r.json || !r.json.ok) { msg((r.json && r.json.error) || "تعذّر تحميل بياناتك — اطلب رابطًا جديدًا من البوت بأمر .مذاكرة"); return; }
    state = r.json.summary; shownBack = false; render();
  }).catch(function(){ msg("تعذّر الاتصال بالبوت — حدّث الصفحة."); });
}
function act(op, extra){
  var body = { t: token, op: op };
  for (var k in (extra || {})) body[k] = extra[k];
  return api("/api/study/action", body).then(function(r){
    if (!r.json || !r.json.ok) { msg((r.json && r.json.error) || "لم يتم الإجراء — حاول مجددًا."); return null; }
    msg("");
    state = r.json.summary; shownBack = false; render();
    return r.json.result;
  }).catch(function(){ msg("تعذّر الاتصال بالبوت — حاول مجددًا."); return null; });
}
function btn(label, cls, fn){
  var b = document.createElement("button");
  b.type = "button"; b.className = cls; b.textContent = label;
  b.addEventListener("click", fn);
  return b;
}
function render(){
  if (!state) return;
  el("st-tasks").textContent = state.activeTasks;
  el("st-due").textContent = state.dueCards;
  el("st-min").textContent = state.focus.totalMinutes;
  el("st-streak").textContent = state.focus.streak;
  renderFocus(); renderTasks(); renderCards();
}
function renderFocus(){
  var box = el("focus-box"); box.textContent = "";
  if (timerId) { clearInterval(timerId); timerId = null; }
  var f = state.focus;
  if (f.active) {
    var timer = document.createElement("div"); timer.className = "timer"; box.appendChild(timer);
    var tick = function(){
      var left = Math.max(0, f.active.endsAt - Date.now());
      var m = Math.floor(left / 60000), s = Math.floor((left % 60000) / 1000);
      timer.textContent = m + ":" + (s < 10 ? "0" : "") + s;
      if (left <= 0 && timerId) { clearInterval(timerId); timerId = null; msg("انتهت جلستك 🎉 اضغط «إنهاء واحتساب»."); }
    };
    tick(); timerId = setInterval(tick, 1000);
    var row = document.createElement("div"); row.className = "row";
    row.appendChild(btn("🏁 إنهاء واحتساب", "cta", function(){ act("finishFocus"); }));
    row.appendChild(btn("إلغاء الجلسة", "danger", function(){ act("cancelFocus"); }));
    box.appendChild(row);
  } else {
    var p = document.createElement("p"); p.className = "empty";
    p.textContent = f.sessions
      ? "أنجزت " + f.sessions + " جلسة حتى الآن. ابدأ جلسة جديدة:"
      : "لا جلسات بعد — ابدأ أول جلسة تركيز (25 دقيقة بداية ممتازة):";
    box.appendChild(p);
    var row2 = document.createElement("div"); row2.className = "row";
    [15, 25, 45, 60].forEach(function(min){
      row2.appendChild(btn(min + " دقيقة", "ghost", function(){ act("startFocus", { minutes: min }); }));
    });
    box.appendChild(row2);
  }
}
function renderTasks(){
  var ul = el("tasks"); ul.textContent = "";
  el("tasks-empty").hidden = state.tasks.length > 0;
  state.tasks.forEach(function(t){
    var li = document.createElement("li");
    var span = document.createElement("span");
    span.className = "grow" + (t.doneAt ? " done" : "");
    span.textContent = (t.doneAt ? "✅ " : "⬜ ") + t.text;
    li.appendChild(span);
    if (!t.doneAt) li.appendChild(btn("أنجزت", "ghost", function(){ act("completeTask", { id: t.id }); }));
    li.appendChild(btn("حذف", "danger", function(){ act("deleteTask", { id: t.id }); }));
    ul.appendChild(li);
  });
}
function renderCards(){
  var box = el("review-box"); box.textContent = "";
  var due = state.cards.filter(function(c){ return c.dueAt <= Date.now(); });
  if (!state.cards.length) {
    var p = document.createElement("p"); p.className = "empty";
    p.textContent = "لا بطاقات بعد — أضف أول بطاقة تحت وستظهر هنا للمراجعة فورًا، ثم تتباعد مراجعاتها كلما تذكّرتها.";
    box.appendChild(p);
  } else if (!due.length) {
    var p2 = document.createElement("p"); p2.className = "empty";
    p2.textContent = "🎉 لا بطاقات مستحقة الآن — كل بطاقاتك مجدولة لمراجعات قادمة.";
    box.appendChild(p2);
  } else {
    var card = due[0];
    var front = document.createElement("p"); front.className = "card-front";
    front.textContent = "🃏 " + card.front;
    box.appendChild(front);
    if (shownBack) {
      var back = document.createElement("p"); back.className = "card-back";
      back.textContent = card.back;
      box.appendChild(back);
      var row = document.createElement("div"); row.className = "row";
      row.appendChild(btn("😖 نسيت", "danger", function(){ act("reviewCard", { id: card.id, grade: "again" }); }));
      row.appendChild(btn("✅ تذكّرت", "ghost", function(){ act("reviewCard", { id: card.id, grade: "good" }); }));
      row.appendChild(btn("⚡ سهلة", "ghost", function(){ act("reviewCard", { id: card.id, grade: "easy" }); }));
      box.appendChild(row);
    } else {
      box.appendChild(btn("👀 أظهر الإجابة", "cta", function(){ shownBack = true; renderCards(); }));
    }
  }
  var ul = el("cards"); ul.textContent = "";
  state.cards.forEach(function(c){
    var li = document.createElement("li");
    var span = document.createElement("span"); span.className = "grow";
    var when = c.dueAt <= Date.now() ? "مستحقة الآن" : "المراجعة القادمة: " + new Date(c.dueAt).toLocaleDateString("ar");
    span.textContent = c.front + " — " + when;
    li.appendChild(span);
    li.appendChild(btn("حذف", "danger", function(){ act("deleteCard", { id: c.id }); }));
    ul.appendChild(li);
  });
}
el("task-add").addEventListener("click", function(){
  var v = el("task-text").value.trim();
  if (!v) { msg("اكتب نص المهمة أولًا."); return; }
  act("addTask", { text: v }).then(function(r){ if (r) el("task-text").value = ""; });
});
el("card-add").addEventListener("click", function(){
  var f = el("card-front").value.trim(), b = el("card-back").value.trim();
  if (!f || !b) { msg("اكتب وجهي البطاقة."); return; }
  act("addCard", { front: f, back: b }).then(function(r){
    if (r) { el("card-front").value = ""; el("card-back").value = ""; }
  });
});
if (!token) msg("افتح الصفحة من زر البوت الأخضر — أرسل .مذاكرة في واتساب.");
else load();
</script>
</body>
</html>`;
}

/**
 * نقطة دخول المسارات — تُستدعى من مُوجِّه lib/gamesWeb.js:
 * parts[0]==="study" أو parts[0]==="api" && parts[1]==="study".
 */
export async function handleStudyWebRequest(req, res, url, parts) {
  if (parts[0] === "study" && (req.method === "GET" || req.method === "HEAD")) {
    res.writeHead(200, {
      "Content-Type": "text/html; charset=utf-8",
      ...NO_STORE_HEADERS,
      "Content-Security-Policy": INLINE_PAGE_CSP,
      "X-Content-Type-Options": "nosniff",
    });
    return res.end(req.method === "HEAD" ? undefined : studyPageHtml());
  }
  if (parts[0] === "api" && parts[1] === "study" && parts[2] === "state" && req.method === "GET") {
    const auth = authJid(url.searchParams.get("t"));
    if (auth.error) return sendJson(res, 401, { ok: false, error: auth.error });
    return sendJson(res, 200, { ok: true, summary: studySummary(auth.jid) });
  }
  if (parts[0] === "api" && parts[1] === "study" && parts[2] === "action" && req.method === "POST") {
    let payload;
    try {
      payload = await readJsonBody(req);
    } catch (err) {
      return sendJson(res, err?.message === "too-large" ? 413 : 400, { ok: false, error: "طلب غير صالح" });
    }
    const auth = authJid(payload?.t);
    if (auth.error) return sendJson(res, 401, { ok: false, error: auth.error });
    const op = OPS[String(payload?.op || "")];
    if (!op) return sendJson(res, 400, { ok: false, error: "إجراء غير معروف" });
    const result = op(auth.jid, payload);
    if (!result?.ok) return sendJson(res, 400, { ok: false, error: result?.error || "لم يتم الإجراء" });
    return sendJson(res, 200, { ok: true, result, summary: studySummary(auth.jid) });
  }
  return sendJson(res, 404, { ok: false, error: "غير موجود" });
}
