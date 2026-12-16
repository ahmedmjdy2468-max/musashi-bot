/**
 * 👑 MUSASHI BOT · modules/bank/top.js
 * .توب / .الأغنياء — صدارة أغنى المحاربين (ثروة صافية) · .الأقوى — صدارة القوة.
 * يحل محل modules/bank/richlist.js عند الدمج (نفس الأوامر + قوة + موقعك + بطاقة SVG اختيارية).
 * ملاحظة: .توب الفكاهي العشوائي في modules/group/top.js يبقى كما هو إن أراد المالك —
 * عندها احذف "توب" من قائمة هذا الملف واترك الأغنياء/الأقوى/الصدارة (انظر README-MERGE).
 */
import { topWhatsAppText, topCardSvg } from "../../lib/bank/leaderboard.js";

const handler = async (m, { conn, command, args }) => {
  const cmd = String(command || "").trim();
  const kind = (cmd === "الأقوى" || cmd === "الاقوى" || String(args?.[0] || "") === "قوة") ? "power" : "rich";
  const { text, mentions } = topWhatsAppText(global.db, { kind, limit: 10, me: m.sender });

  // بطاقة صورة إن توفّر محوّل SVG→PNG في البوت (اختياري، النص دائماً هو الأساس)
  if (String(args?.[0] || "") === "صورة" || String(args?.[1] || "") === "صورة") {
    try {
      const svg = topCardSvg(global.db, { kind, limit: 10, me: m.sender });
      const { svgToPng } = await import("../../lib/svgImage.js").catch(() => ({}));
      if (typeof svgToPng === "function") {
        const png = await svgToPng(svg);
        if (png) return conn.sendMessage(m.chat, { image: png, caption: text, mentions }, { quoted: m });
      }
    } catch { /* يسقط للنص */ }
  }
  return conn.sendMessage(m.chat, { text, mentions }, { quoted: m });
};

handler.command = ["توب", "الأغنياء", "الاغنياء", "ترتيب_الاغنياء", "الصدارة", "الأقوى", "الاقوى"];
handler.category = "bank";
handler.usage = ["توب", "الأغنياء", "الأقوى", "توب صورة"];
handler.desc = "صدارة الإمبراطورية: أغنى المحاربين بالثروة الصافية وأقواهم، بميداليات وموقعك الحي.";

export default handler;
