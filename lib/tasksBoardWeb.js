/**
 * 🔱 MUSASHI BOT · lib/tasksBoardWeb.js
 * صفحة «لوحة موساشي الموحدة» على الويب — تُخدَّم من عملية البوت نفسها:
 * - GET  /board                 → صفحة عربية RTL (مهامك + مذاكرة + مهام لعب + تذكيرات)
 * - GET  /api/board/state?t=    → ملخص لوحتك الحقيقي (توكن موقّع)
 * - POST /api/board/action      → { t, op, ... } نفس دوال core/tasksBoard.js
 * بلا بيانات وهمية وبلا أرقام هواتف: الحساب الجديد يرى حالة فارغة صريحة.
 * كل نص مستخدم يُعرض بـ textContent فقط — لا innerHTML لبيانات المستخدم.
 */
import { signWebToken, verifyWebToken, publicWebBase } from "./bankWeb.js";
import { NO_STORE_HEADERS, INLINE_PAGE_CSP } from "./buildVersion.js";
import {
  boardSummary, addBoardTask, completeBoardTask, reopenBoardTask,
  deleteBoardTask, setBoardTaskPriority, setBoardTaskDue, clearDoneBoardTasks,
} from "../core/tasksBoard.js";

function sendJson(res, status, payload) {
  if (res.headersSent) { try { res.end(); } catch {} return; }
  res.writeHead(status, {
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "no-store",
    "X-Content-Type-Options": "nosniff",
  });
  res.end(JSON.stringify(payload));
}

/** رابط صفحة اللوحة الموقّع — null إذا لم يُضبط عنوان HTTPS عام. */
export function boardLink(chatId, sender, pushName = "") {
  const base = publicWebBase();
  if (!base) return null;
  const token = signWebToken({ u: sender, c: chatId, n: pushName });
  const params = new URLSearchParams({ t: token });
  return `${base}/board?${params.toString()}`;
}

function authJid(tokenRaw) {
  const token = verifyWebToken(tokenRaw || "");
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
  add: (jid, p) => addBoardTask(jid, {
    text: p.text, priority: p.priority, category: p.category, due: p.due,
  }),
  complete: (jid, p) => completeBoardTask(jid, p.id),
  reopen: (jid, p) => reopenBoardTask(jid, p.id),
  delete: (jid, p) => deleteBoardTask(jid, p.id),
  priority: (jid, p) => setBoardTaskPriority(jid, p.id, p.priority),
  due: (jid, p) => setBoardTaskDue(jid, p.id, p.due),
  clearDone: (jid) => clearDoneBoardTasks(jid),
};

export function boardPageHtml() {
  return `<!doctype html>
<html lang="ar" dir="rtl">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<title>لوحة موساشي الموحدة ⚔️</title>
<style>
  *{box-sizing:border-box}
  body{margin:0;font-family:system-ui,"Segoe UI",Tahoma,sans-serif;background:#0b1220;color:#e8eef7;line-height:1.7}
  main{max-width:640px;margin:0 auto;padding:20px 16px 48px}
  h1{font-size:28px;margin:8px 0 4px}
  .sub{color:#9fb3c8;margin:0 0 18px}
  section{background:#121c2e;border:1px solid #22314d;border-radius:16px;padding:16px;margin:0 0 14px}
  h2{font-size:19px;margin:0 0 10px}
  .stats{display:flex;gap:10px;flex-wrap:wrap}
  .stat{flex:1 1 100px;background:#0e1728;border-radius:12px;padding:10px;text-align:center}
  .stat b{display:block;font-size:22px;color:#4ade80}
  .stat.alert b{color:#f87171}
  ul{list-style:none;margin:0;padding:0}
  li{display:flex;gap:8px;align-items:center;padding:9px 0;border-bottom:1px solid #1d2a44;overflow-wrap:anywhere}
  li:last-child{border-bottom:0}
  .grow{flex:1;min-width:0}
  .done{color:#7d8fa8;text-decoration:line-through}
  .meta{display:block;font-size:13px;color:#9fb3c8}
  .meta .overdue{color:#f87171;font-weight:700}
  .empty{color:#9fb3c8;margin:6px 0}
  input,select{width:100%;background:#0e1728;color:#e8eef7;border:1px solid #2b3d5f;border-radius:10px;padding:11px;font:inherit;margin:0 0 8px}
  .grid{display:flex;gap:8px;flex-wrap:wrap}
  .grid>*{flex:1 1 140px}
  button{font:inherit;border:0;border-radius:10px;padding:10px 16px;cursor:pointer}
  button:focus-visible,input:focus-visible,select:focus-visible{outline:3px solid #4ade80;outline-offset:2px}
  .cta{background:#16a34a;color:#fff;font-weight:700;width:100%}
  .cta:active{background:#15803d}
  .ghost{background:#1d2a44;color:#e8eef7;padding:7px 12px}
  .danger{background:#3b1d24;color:#fda4af;padding:7px 12px}
  #msg{min-height:28px;color:#fbbf24;margin:0 0 10px}
  .bar{height:10px;background:#0e1728;border-radius:99px;overflow:hidden;margin:8px 0 2px}
  .bar i{display:block;height:100%;background:#16a34a;border-radius:99px;transition:width .4s ease}
  @media (prefers-reduced-motion:reduce){.bar i{transition:none}}
</style>
</head>
<body>
<main>
  <h1>🗂️ لوحة موساشي الموحدة</h1>
  <p class="sub">مهامك الشخصية ومهام مذاكرتك ومهام اللعب وتذكيراتك — في مكان واحد، وتظهر نفسها في واتساب بأمر <b>.لوحتي</b></p>
  <p id="msg" role="status"></p>

  <section>
    <h2>📊 يومك باختصار</h2>
    <div class="stats">
      <div class="stat"><b id="st-active">–</b>مهمة نشطة</div>
      <div class="stat" id="st-overdue-box"><b id="st-overdue">–</b>متأخرة</div>
      <div class="stat"><b id="st-today">–</b>موعدها اليوم</div>
      <div class="stat"><b id="st-done-today">–</b>أنجزتها اليوم ✅</div>
    </div>
    <div class="bar" aria-hidden="true"><i id="rate-bar" style="width:0%"></i></div>
    <p class="empty" id="rate-text"></p>
  </section>

  <section>
    <h2>➕ مهمة جديدة</h2>
    <input id="task-text" maxlength="160" placeholder="نص المهمة…" aria-label="نص المهمة">
    <div class="grid">
      <select id="task-priority" aria-label="الأولوية">
        <option value="normal">🟡 أولوية عادية</option>
        <option value="high">🔴 عاجلة</option>
        <option value="low">🔵 هادئة</option>
      </select>
      <input id="task-category" maxlength="24" placeholder="تصنيف (اختياري)" aria-label="التصنيف">
      <input id="task-due" type="date" aria-label="الموعد">
    </div>
    <button class="cta" id="task-add">➕ أضف إلى لوحتي</button>
  </section>

  <section>
    <h2>✅ مهامي</h2>
    <ul id="tasks"></ul>
    <p class="empty" id="tasks-empty" hidden>لوحتك فارغة بعد — أضف أول مهمة فوق، أو من واتساب: <b>.لوحتي أضف !عاجل #دراسة @غدًا مراجعة الفصل الثالث</b></p>
    <button class="ghost" id="clear-done" hidden>🧹 احذف المنجزة كلها</button>
  </section>

  <section>
    <h2>📚 من مذاكرتك</h2>
    <div id="study-box"></div>
  </section>

  <section>
    <h2>📜 مهام اللعب</h2>
    <div id="quests-box"></div>
  </section>

  <section>
    <h2>⏰ تذكيراتك القادمة</h2>
    <div id="reminders-box"></div>
  </section>
</main>
<script>
"use strict";
var token = new URLSearchParams(location.search).get("t") || "";
var state = null;
function el(id){ return document.getElementById(id); }
function msg(text){ el("msg").textContent = text || ""; }
function api(path, body){
  var opts = body ? { method:"POST", headers:{"Content-Type":"application/json"}, body: JSON.stringify(body) } : {};
  return fetch(path, opts).then(function(r){ return r.json().then(function(j){ return { status:r.status, json:j }; }); });
}
function load(){
  return api("/api/board/state?t=" + encodeURIComponent(token)).then(function(r){
    if (!r.json || !r.json.ok) { msg((r.json && r.json.error) || "تعذّر تحميل لوحتك — اطلب رابطًا جديدًا من البوت بأمر .لوحتي"); return; }
    state = r.json.summary; render();
  }).catch(function(){ msg("تعذّر الاتصال بالبوت — حدّث الصفحة."); });
}
function act(op, extra){
  var body = { t: token, op: op };
  for (var k in (extra || {})) body[k] = extra[k];
  return api("/api/board/action", body).then(function(r){
    if (!r.json || !r.json.ok) { msg((r.json && r.json.error) || "لم يتم الإجراء — حاول مجددًا."); return null; }
    msg("");
    state = r.json.summary; render();
    return r.json.result;
  }).catch(function(){ msg("تعذّر الاتصال بالبوت — حاول مجددًا."); return null; });
}
function btn(label, cls, fn){
  var b = document.createElement("button");
  b.type = "button"; b.className = cls; b.textContent = label;
  b.addEventListener("click", fn);
  return b;
}
function emptyP(text){
  var p = document.createElement("p"); p.className = "empty"; p.textContent = text; return p;
}
var PRIORITY_LABEL = { high:"🔴 عاجلة", normal:"🟡 عادية", low:"🔵 هادئة" };
function render(){
  if (!state) return;
  var s = state.stats;
  el("st-active").textContent = s.active;
  el("st-overdue").textContent = s.overdue;
  el("st-overdue-box").className = "stat" + (s.overdue ? " alert" : "");
  el("st-today").textContent = s.dueToday;
  el("st-done-today").textContent = s.doneToday;
  el("rate-bar").style.width = s.completionRate + "%";
  el("rate-text").textContent = state.tasks.length
    ? "أنجزت " + s.done + " من " + state.tasks.length + " مهمة (" + s.completionRate + "٪)"
    : "";
  renderTasks(); renderStudy(); renderQuests(); renderReminders();
}
function renderTasks(){
  var ul = el("tasks"); ul.textContent = "";
  el("tasks-empty").hidden = state.tasks.length > 0;
  el("clear-done").hidden = state.stats.done === 0;
  state.tasks.forEach(function(t){
    var li = document.createElement("li");
    var span = document.createElement("span");
    span.className = "grow" + (t.doneAt ? " done" : "");
    span.textContent = (t.doneAt ? "✅ " : "⬜ ") + t.text;
    var meta = document.createElement("span"); meta.className = "meta";
    var bits = [PRIORITY_LABEL[t.priority] || PRIORITY_LABEL.normal];
    if (t.category) bits.push("#" + t.category);
    if (t.due) bits.push(t.overdue ? "⚠️ متأخرة — موعدها " + t.due : t.dueToday ? "📅 موعدها اليوم" : "📅 " + t.due);
    meta.textContent = bits.join(" · ");
    if (t.overdue) meta.className = "meta overdue";
    span.appendChild(meta);
    li.appendChild(span);
    if (!t.doneAt) li.appendChild(btn("أنجزت", "ghost", function(){ act("complete", { id: t.id }); }));
    else li.appendChild(btn("أعدها", "ghost", function(){ act("reopen", { id: t.id }); }));
    li.appendChild(btn("حذف", "danger", function(){ act("delete", { id: t.id }); }));
    ul.appendChild(li);
  });
}
function renderStudy(){
  var box = el("study-box"); box.textContent = "";
  var st = state.study;
  if (!st.activeTasks && !st.dueCards) {
    box.appendChild(emptyP("لا مهام مذاكرة نشطة ولا بطاقات مستحقة — ابدأ من واتساب بأمر .مذاكرة"));
    return;
  }
  if (st.dueCards) box.appendChild(emptyP("🔁 لديك " + st.dueCards + " بطاقة مراجعة مستحقة — راجعها بأمر .مذاكرة راجع"));
  var ul = document.createElement("ul");
  st.tasks.forEach(function(t){
    var li = document.createElement("li");
    var span = document.createElement("span"); span.className = "grow";
    span.textContent = "📚 " + t.text;
    li.appendChild(span); ul.appendChild(li);
  });
  box.appendChild(ul);
  if (st.activeTasks > st.tasks.length) {
    box.appendChild(emptyP("و" + (st.activeTasks - st.tasks.length) + " مهمة مذاكرة أخرى — كلها في .مذاكرة مهامي"));
  }
}
function questList(title, list){
  var frag = document.createDocumentFragment();
  var h = document.createElement("p"); h.className = "empty";
  h.textContent = title; frag.appendChild(h);
  var ul = document.createElement("ul");
  list.forEach(function(q){
    var li = document.createElement("li");
    var span = document.createElement("span"); span.className = "grow";
    span.textContent = (q.claimed ? "✅ " : q.claimable ? "🎁 " : "⏳ ") + q.title + " — " + q.progress + "/" + q.target;
    li.appendChild(span); ul.appendChild(li);
  });
  frag.appendChild(ul);
  return frag;
}
function renderQuests(){
  var box = el("quests-box"); box.textContent = "";
  if (state.quests.claimable) {
    box.appendChild(emptyP("🎁 لديك " + state.quests.claimable + " مكافأة جاهزة — استلمها في واتساب بأمر .استلام"));
  }
  box.appendChild(questList("اليومية:", state.quests.daily));
  box.appendChild(questList("الأسبوعية:", state.quests.weekly));
}
function renderReminders(){
  var box = el("reminders-box"); box.textContent = "";
  if (!state.reminders.length) {
    box.appendChild(emptyP("لا تذكيرات قادمة — اضبط واحدًا في واتساب: .ذكرني 2س مراجعة الدرس"));
    return;
  }
  var ul = document.createElement("ul");
  state.reminders.forEach(function(r){
    var li = document.createElement("li");
    var span = document.createElement("span"); span.className = "grow";
    span.textContent = "⏰ " + r.message + " — " + new Date(r.dueAt).toLocaleString("ar");
    li.appendChild(span); ul.appendChild(li);
  });
  box.appendChild(ul);
}
el("task-add").addEventListener("click", function(){
  var text = el("task-text").value.trim();
  if (!text) { msg("اكتب نص المهمة أولًا."); return; }
  act("add", {
    text: text,
    priority: el("task-priority").value,
    category: el("task-category").value.trim(),
    due: el("task-due").value
  }).then(function(r){
    if (r) { el("task-text").value = ""; el("task-category").value = ""; el("task-due").value = ""; }
  });
});
el("clear-done").addEventListener("click", function(){ act("clearDone"); });
if (!token) msg("افتح الصفحة من زر البوت الأخضر — أرسل .لوحتي في واتساب.");
else load();
</script>
</body>
</html>`;
}

/**
 * نقطة دخول المسارات — تُستدعى من مُوجِّه lib/gamesWeb.js:
 * parts[0]==="board" أو parts[0]==="api" && parts[1]==="board".
 */
export async function handleBoardWebRequest(req, res, url, parts) {
  if (parts[0] === "board" && (req.method === "GET" || req.method === "HEAD")) {
    res.writeHead(200, {
      "Content-Type": "text/html; charset=utf-8",
      ...NO_STORE_HEADERS,
      "Content-Security-Policy": INLINE_PAGE_CSP,
      "X-Content-Type-Options": "nosniff",
    });
    return res.end(req.method === "HEAD" ? undefined : boardPageHtml());
  }
  if (parts[0] === "api" && parts[1] === "board" && parts[2] === "state" && req.method === "GET") {
    const auth = authJid(url.searchParams.get("t"));
    if (auth.error) return sendJson(res, 401, { ok: false, error: auth.error });
    return sendJson(res, 200, { ok: true, summary: boardSummary(auth.jid) });
  }
  if (parts[0] === "api" && parts[1] === "board" && parts[2] === "action" && req.method === "POST") {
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
    return sendJson(res, 200, { ok: true, result, summary: boardSummary(auth.jid) });
  }
  return sendJson(res, 404, { ok: false, error: "غير موجود" });
}
