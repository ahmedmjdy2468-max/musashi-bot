/**
 * 👑 MUSASHI BOT · modules/bank/top.js
 * .توب / .الأغنياء — صدارة أغنى المحاربين (ثروة صافية) · .الأقوى — صدارة القوة.
 * يحل محل modules/bank/richlist.js عند الدمج (نفس الأوامر + قوة + موقعك + بطاقة SVG اختيارية).
 * ملاحظة: .توب الفكاهي العشوائي في modules/group/top.js يبقى كما هو إن أراد المالك —
 * عندها احذف "توب" من قائمة هذا الملف واترك الأغنياء/الأقوى/الصدارة (انظر README-MERGE).
 */
import { topWhatsAppText, topCardSvg, buildTop } from "../../lib/bank/leaderboard.js";
import { avatarDataUris } from "../../lib/bank/avatars.js";
import { publicWebBase } from "../../lib/bankWeb.js";
import { scopedWebLink } from "../../lib/bank/webToken.js";
import { IDENTITY } from "../../core/theme.js";
import { openWebviewButton, ctaUrlButton, sendInteractiveCard, webCtaFallback } from "../../lib/interactive.js";
import { buildSectionHtml, sendHtmlAppMessage } from "../../lib/htmlApp.js";

const handler = async (m, { conn, command, args }) => {
  const cmd = String(command || "").trim();
  const kind = (cmd === "الأقوى" || cmd === "الاقوى" || String(args?.[0] || "") === "قوة") ? "power" : "rich";
  const { text, mentions } = topWhatsAppText(global.db, { kind, limit: 10, me: m.sender });

  // بطاقة صورة إن توفّر محوّل SVG→PNG في البوت (اختياري، النص دائماً هو الأساس)
  if (String(args?.[0] || "") === "صورة" || String(args?.[1] || "") === "صورة") {
    try {
      const { svgToPng } = await import("../../lib/svgImage.js").catch(() => ({}));
      if (typeof svgToPng === "function") {
        // صور واتساب مضمّنة data URI (sharp لا يجلب https) بنفس حماية avatars:
        // https بلا رقم كامل أو null فيُرسم حرف الاسم. مهلة إجمالية لا تعلّق الأمر.
        let avatars = new Map();
        try {
          const { rows } = buildTop(global.db, { kind, limit: 10, me: m.sender });
          avatars = await avatarDataUris(rows.map((r) => r.jid), { conn, totalTimeoutMs: 6000 });
        } catch { avatars = new Map(); }
        const svg = topCardSvg(global.db, { kind, limit: 10, me: m.sender, avatars });
        const png = await svgToPng(svg);
        if (png) return conn.sendMessage(m.chat, { image: png, caption: text, mentions }, { quoted: m });
      }
    } catch { /* يسقط للنص */ }
  }
  const htmlOk = await sendHtmlAppMessage(m, conn, {
    title: "صدارة MUSASHI", label: "👑 اضغط لفتح الصدارة",
    html: buildSectionHtml({
      icon: "👑", title: kind === "power" ? "صدارة الأقوى" : "صدارة الأغنياء",
      sections: [{ title: "🏆 الترتيب الحي", lines: text.split("\n").map((l) => l.replace(/\*/g, "").trim()).filter(Boolean) }],
      commands: [{ cmd: ".توب", label: "الأغنياء" }, { cmd: ".الأقوى", label: "الأقوى" }, { cmd: ".بنك", label: "البنك" }],
    }),
  });
  if (htmlOk) return;
  const base = publicWebBase();
  if (!base) return conn.sendMessage(m.chat, { text, mentions }, { quoted: m });
  const url = `${scopedWebLink(base, "/top", { u: m.sender, c: m.chat, scope: "top" })}&kind=${encodeURIComponent(kind)}`;
  const body = `${text}\n\n👇 افتح قائمة top كاملة من الزر الأخضر بالأسفل.`;
  const isGroup = String(m.chat || "").endsWith("@g.us");
  // الرابط الموقّع داخل زر CTA فقط، وفي الخاص عند المجموعات — لا نص خام أبدًا
  await sendInteractiveCard(conn, isGroup ? m.sender : m.chat, {
    title: "👑 قائمة top",
    body,
    fallbackBody: webCtaFallback(body, ".توب"),
    footer: IDENTITY.signature,
    buttons: [openWebviewButton("👑 افتح قائمة top", url), ctaUrlButton("🌐 فتح في المتصفح", url)],
    mentions: isGroup ? [] : mentions,
  }, isGroup ? null : m).catch(() => {});
  if (isGroup) return conn.sendMessage(m.chat, { text: `${text}\n\n📩 أرسلت لك زر قائمة top على الويب في الخاص 👑`, mentions }, { quoted: m });
};

handler.command = ["توب", "الأغنياء", "الاغنياء", "ترتيب_الاغنياء", "الصدارة", "الأقوى", "الاقوى"];
handler.category = "bank";
handler.usage = ["توب", "الأغنياء", "الأقوى", "توب صورة"];
handler.desc = "صدارة الإمبراطورية: أغنى المحاربين بالثروة الصافية وأقواهم، بميداليات وموقعك الحي.";

export default handler;
