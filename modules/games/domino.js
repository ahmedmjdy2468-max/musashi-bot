/**
 * 🔱 MUSASHI BOT · modules/games/domino.js
 * لعبة دومينو تفاعلية ضد الكمبيوتر داخل واتساب (.دومينو / .domino).
 *
 * الإرسال بأقل تغيير آمن على اتصال Musashi الحالي
 * (@yydz/baileys عبر core/meowsab):
 *  1) إن وفّر الاتصال sendHtmlApp (نسخة @yydz/baileys الموثقة:
 *     sendHtmlApp(sock, jid, html, { title, label, height, trustedSources })
 *     — richResponseMessage / HTML Mini App) تُرسل اللعبة به.
 *  2) غير ذلك بطاقة تفاعلية بزر «افتح للعب» (cta_url + webview_interaction)
 *     تفتح lib/webgames/domino.html داخل متصفح واتساب الداخلي،
 *     مثل لعبة DOOM الحالية — مع بديل نصي عند الفشل (ويب/iOS).
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { openWebviewButton, sendInteractiveCard } from "../../lib/interactive.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
export const DOMINO_HTML_PATH = path.join(__dirname, "../../lib/webgames/domino.html");

let cachedHtml = null;
export function loadDominoHtml() {
  if (!cachedHtml) cachedHtml = fs.readFileSync(DOMINO_HTML_PATH, "utf8");
  return cachedHtml;
}

export const DOMINO_BODY = [
  "🁢 *دومينو MUSASHI* 🁢",
  "🎴 لعبة دومينو كاملة ضد الكمبيوتر تفتح داخل واتساب نفسه!",
  "",
  "🃏 7 قطع لك و7 للكمبيوتر وقطعة على الطاولة",
  "✨ القطع القابلة للعب مضيئة — طابِق الرقم المفتوح والعب قطعتك",
  "🏆 عدّاد نقاط ودور • زر «تمرير الكرت» • زر «لعبة جديدة»",
].join("\n");

/**
 * إرسال اللعبة: richResponseMessage عبر sendHtmlApp إن توفرت في الاتصال،
 * وإلا بطاقة زر الويب، وإلا نص. deps قابلة للحقن للاختبار.
 */
export async function sendDomino(m, conn, deps = {}) {
  const html = deps.html ?? loadDominoHtml();
  const sock = conn?.sock || conn;
  const opts = { title: "دومينو MUSASHI", label: "🁢 اضغط للعب • دومينو MUSASHI", height: 640, trustedSources: [] };
  try {
    // توقيع موثق في @yydz/baileys: sendHtmlApp(sock, jid, html, options)
    // وحقن الاختبار conn.sendHtmlApp بنفس التوقيع.
    if (typeof deps.sendHtmlApp === "function") { await deps.sendHtmlApp(sock, m.chat, html, opts); return "rich"; }
    if (typeof conn?.sendHtmlApp === "function" && conn !== sock) { await conn.sendHtmlApp(sock, m.chat, html, opts); return "rich"; }
    const mod = await import("@whiskeysockets/baileys").catch(() => null);
    if (typeof mod?.sendHtmlApp === "function") { await mod.sendHtmlApp(sock, m.chat, html, opts); return "rich"; }
    // shim موثق على السوكت: sock.sendHtmlApp(jid, html, options)
    if (typeof sock?.sendHtmlApp === "function") { await sock.sendHtmlApp(m.chat, html, opts); return "rich"; }
  } catch {}

  let link = deps.link ?? null;
  if (link === null && !deps.skipLink) {
    try {
      const { gameLink } = await import("../../lib/gamesWeb.js");
      link = gameLink("domino", m.chat, m.sender, m.pushName);
    } catch {}
  }

  try {
    await sendInteractiveCard(
      conn,
      m.chat,
      {
        title: "🁢 دومينو MUSASHI",
        body: DOMINO_BODY,
        footer: "MUSASHI BOT • BY AHMED MAGDI",
        buttons: link ? [openWebviewButton("🎮 افتح للعب", link)] : [],
        fallbackBody: `${DOMINO_BODY}\n\n👇 إن لم يظهر زر اللعب في نسختك حدّث واتساب ثم أعد إرسال *.دومينو*`,
      },
      m
    );
    return link ? "webview" : "text";
  } catch {
    await m.reply(DOMINO_BODY);
    return "text";
  }
}

const handler = async (m, { conn }) => {
  await m.react?.("🁢").catch(() => {});
  return sendDomino(m, conn);
};

handler.usage = ["دومينو"];
handler.category = "games";
handler.command = ["دومينو"];
handler.aliases = ["domino"];
handler.desc =
  "لعبة دومينو تفاعلية ضد الكمبيوتر تُفتح داخل واتساب بزر «افتح للعب» — 7 قطع لكل لاعب وقطعة على الطاولة، إبراز القطع القابلة للعب، تمرير ولعبة جديدة (.domino أيضًا)";
export default handler;
