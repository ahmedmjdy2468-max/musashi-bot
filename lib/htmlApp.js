/**
 * 🔱 MUSASHI BOT · lib/htmlApp.js
 * فتح أقسام البوت كتطبيق HTML داخل واتساب (richResponseMessage) مثل الألعاب:
 * sendHtmlApp(sock, jid, html, {title,label,height,trustedSources}) من @yydz/baileys.
 * اللقطة حقيقية وقت الإرسال (لا بيانات وهمية) والعمليات تبقى بأوامر البوت —
 * السيرفر هو المرجع. عند غياب/فشل sendHtmlApp يرجع false فيكمل المستدعي
 * ببطاقته التفاعلية الحالية (زر ويب/نص) بنفس التصميم والمحتوى.
 */
export function escapeHtml(s) {
  return String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
}

async function loadHelpers(deps = {}) {
  if (deps.sendHtmlApp || deps.checkHtmlApp) return deps;
  try {
    const mod = await import("@whiskeysockets/baileys");
    return { sendHtmlApp: mod.sendHtmlApp, checkHtmlApp: mod.checkHtmlApp };
  } catch {
    return {};
  }
}

/** إرسال HTML داخل المحادثة. يعيد true عند النجاح، false ليكمل المستدعي بالبديل. */
export async function sendHtmlAppMessage(m, conn, { html, title, label, height = 640, jid, trustedSources = [] } = {}, deps = {}) {
  const sock = conn?.sock || conn;
  const target = jid || m.chat;
  const helpers = await loadHelpers(deps);
  if (typeof helpers.checkHtmlApp === "function") {
    try {
      const audit = helpers.checkHtmlApp(html);
      if (audit && audit.ok === false) return false;
    } catch {
      return false;
    }
  }
  try {
    if (typeof helpers.sendHtmlApp === "function") {
      await helpers.sendHtmlApp(sock, target, html, { title, label, height, trustedSources });
      return true;
    }
    if (typeof sock?.sendHtmlApp === "function") {
      await sock.sendHtmlApp(target, html, { title, label, height, trustedSources });
      return true;
    }
  } catch {}
  return false;
}

/** بطاقة فتح شفافة لمّاعة: عنوان + زر أخضر يفتح القسم الأصلي كما هو. */
export function buildLauncherHtml({ icon = "🔱", title, url, button = "افتح" }) {
  return `<!DOCTYPE html>
<html lang="ar" dir="rtl"><head><meta charset="UTF-8">
<meta name="viewport" content="width=device-width,initial-scale=1,maximum-scale=1,user-scalable=no">
<title>${escapeHtml(title)} | موساشي</title><style>
*{box-sizing:border-box;-webkit-tap-highlight-color:transparent}
html,body{margin:0;padding:0;background:transparent;overflow:hidden}
body{font-family:system-ui,-apple-system,"Segoe UI",Tahoma,Arial,sans-serif;padding:10px}
.card{position:relative;overflow:hidden;border-radius:22px;padding:22px 18px 18px;text-align:center;background:linear-gradient(135deg,rgba(255,255,255,.16),rgba(255,255,255,.04) 45%,rgba(0,168,132,.14));border:1px solid rgba(255,255,255,.35);backdrop-filter:blur(14px);-webkit-backdrop-filter:blur(14px);box-shadow:0 12px 34px rgba(0,0,0,.28),inset 0 1px 0 rgba(255,255,255,.45)}
.card:before{content:"";position:absolute;inset:-60% -20%;transform:rotate(18deg);background:linear-gradient(90deg,transparent 42%,rgba(255,255,255,.38) 50%,transparent 58%);animation:shine 2.8s ease-in-out infinite;pointer-events:none}
@keyframes shine{0%{translate:-70% 0}55%,100%{translate:70% 0}}
h1{margin:0 0 14px;font-size:24px;color:#fff;text-shadow:0 2px 12px rgba(0,0,0,.45)}
a.btn{display:block;position:relative;background:linear-gradient(180deg,#00c853,#00a884);color:#fff;text-decoration:none;font-size:19px;font-weight:900;border-radius:999px;padding:15px 20px;box-shadow:0 8px 22px rgba(0,168,132,.45),inset 0 1px 0 rgba(255,255,255,.5)}
.footer{margin-top:12px;color:rgba(255,255,255,.85);font-size:13px;font-weight:800}
</style></head><body><div class="card">
<h1>${escapeHtml(icon)} ${escapeHtml(title)}</h1>
<a class="btn" href="${escapeHtml(url)}">${escapeHtml(button)}</a>
<div class="footer">🔱 موساشي</div>
</div></body></html>`;
}

/** إرسال بطاقة الفتح اللمّاعة؛ true عند النجاح، false للبطاقة الأصلية. */
export async function sendShinyLauncher(m, conn, { jid, icon, title, label, url, button } = {}, deps = {}) {
  if (!url) return false;
  let origin = "";
  try { origin = new URL(url).origin; } catch { return false; }
  return sendHtmlAppMessage(m, conn, {
    jid, title, label: label || title, height: 210,
    html: buildLauncherHtml({ icon, title, url, button }),
    trustedSources: [origin],
  }, deps);
}
