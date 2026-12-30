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
export async function sendHtmlAppMessage(m, conn, { html, title, label, height = 640, jid } = {}, deps = {}) {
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
      await helpers.sendHtmlApp(sock, target, html, { title, label, height, trustedSources: [] });
      return true;
    }
    if (typeof sock?.sendHtmlApp === "function") {
      await sock.sendHtmlApp(target, html, { title, label, height, trustedSources: [] });
      return true;
    }
  } catch {}
  return false;
}

/**
 * صفحة قسم بنفس هوية موساشي (أحمر غامق/ذهبي، عربي RTL، لمس):
 * stats بطاقات أرقام حقيقية، sections قوائم، commands أوامر تُكتب في المحادثة.
 */
export function buildSectionHtml({ icon = "🔱", title, subtitle = "", stats = [], sections = [], commands = [], note = "" }) {
  const statCards = stats
    .map((s) => `<div class="stat"><div class="v">${escapeHtml(s.value)}</div><div class="l">${escapeHtml(s.label)}</div></div>`)
    .join("");
  const sectionHtml = sections
    .map(
      (sec) => `<div class="card"><h2>${escapeHtml(sec.title)}</h2>${(sec.lines || [])
        .map((l) => `<div class="line">${escapeHtml(l)}</div>`)
        .join("")}</div>`
    )
    .join("");
  const cmdHtml = commands.length
    ? `<div class="card"><h2>⚡ أوامر سريعة — اكتبها في المحادثة</h2><div class="cmds">${commands
        .map((c) => `<span class="cmd">${escapeHtml(c.cmd)}<small>${escapeHtml(c.label || "")}</small></span>`)
        .join("")}</div></div>`
    : "";
  return `<!DOCTYPE html>
<html lang="ar" dir="rtl"><head><meta charset="UTF-8">
<meta name="viewport" content="width=device-width,initial-scale=1,maximum-scale=1,user-scalable=no">
<title>${escapeHtml(title)} | موساشي</title><style>
*{box-sizing:border-box;-webkit-tap-highlight-color:transparent}
html,body{margin:0;padding:0;overflow-x:hidden}
body{font-family:system-ui,-apple-system,"Segoe UI",Tahoma,Arial,sans-serif;background:radial-gradient(120% 90% at 50% 0%,#4a0d0d 0%,#2b0606 45%,#160202 100%);color:#f7e7c3;min-height:100vh;padding:16px 12px 30px}
.wrap{width:100%;max-width:480px;margin:0 auto}
h1{margin:4px 0 2px;font-size:27px;color:#e9c766;text-align:center;text-shadow:0 2px 10px rgba(0,0,0,.6)}
.sub{color:#d8b98a;font-size:14px;text-align:center;margin:0 0 14px;line-height:1.7}
.stats{display:grid;grid-template-columns:repeat(auto-fit,minmax(100px,1fr));gap:8px;margin-bottom:12px}
.stat{background:linear-gradient(180deg,rgba(90,16,16,.85),rgba(45,7,7,.92));border:1px solid #8a6a1f;border-radius:16px;padding:13px 6px;text-align:center}
.stat .v{font-size:21px;font-weight:900;color:#ffd76f;word-break:break-word}
.stat .l{font-size:12.5px;color:#d8b98a;margin-top:3px}
.card{background:linear-gradient(180deg,rgba(90,16,16,.85),rgba(45,7,7,.92));border:1px solid #8a6a1f;border-radius:18px;padding:14px 14px 10px;margin-bottom:12px;box-shadow:0 10px 30px rgba(0,0,0,.5)}
.card h2{margin:0 0 9px;font-size:17px;color:#e9c766}
.line{font-size:15px;line-height:1.9;border-bottom:1px solid rgba(201,162,39,.18);padding:3px 0;word-break:break-word}
.line:last-child{border-bottom:0}
.cmds{display:flex;flex-wrap:wrap;gap:8px;padding-bottom:6px}
.cmd{background:#430a0a;border:1px solid #c9a227;color:#ffe9b0;border-radius:999px;padding:8px 14px;font-size:15px;font-weight:800}
.cmd small{display:block;font-size:11px;color:#d8b98a;font-weight:600;text-align:center}
.note{color:#d8b98a;font-size:13px;text-align:center;line-height:1.8}
.footer{margin-top:14px;text-align:center;color:#d8b98a;font-weight:800}
</style></head><body><div class="wrap">
<h1>${escapeHtml(icon)} ${escapeHtml(title)}</h1>
${subtitle ? `<p class="sub">${escapeHtml(subtitle)}</p>` : ""}
${statCards ? `<div class="stats">${statCards}</div>` : ""}
${sectionHtml}${cmdHtml}
<p class="note">${escapeHtml(note || "لقطة حية وقت الإرسال — أعد إرسال الأمر لتحديثها. العمليات تتم بأوامر البوت والسيرفر هو المرجع.")}</p>
<div class="footer">🔱 موساشي</div>
</div></body></html>`;
}
