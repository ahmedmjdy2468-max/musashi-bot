/**
 * 🔱 MUSASHI BOT — وسائط وأدوات إضافية (Batch 3)
 * .وايفاي_باركود <شبكة> <كلمة_سر|مفتوحة>  رمز QR للاتصال بالوايفاي (لا تُطبع كلمة السر)
 * .قوة_كلمة_السر <كلمة>  فحص قوة فقط — لا تُحفظ ولا تُطبع
 * .كابشن [فخم|مضحك|هادئ|تحفيزي] <موضوع>  تعليق جاهز لصورتك
 * .تقدير_حجم <دقائق> [kbps]  تقدير حجم ملف صوتي قبل التحويل/الرفع
 */
import QRCode from "qrcode";
import { wifiQrPayload, passwordStrength, captionFor, audioSizeEstimate } from "../../core/islamicMediaUtilities.js";

const HELP = [
  "🧰 *أدوات وسائط إضافية*",
  "• *.وايفاي_باركود اسم_الشبكة كلمة_السر* رمز اتصال بالوايفاي (أو *.وايفاي_باركود اسم_الشبكة مفتوحة*)",
  "• *.قوة_كلمة_السر كلمتك* فحص قوة (لا تُحفظ — احذف رسالتك بعدها)",
  "• *.كابشن غروب البحر* تعليق لصورتك · بأسلوب: *.كابشن فخم سيارتي*",
  "• *.تقدير_حجم 60* حجم ملف صوتي ساعة بجودة 128 · *.تقدير_حجم 60 320*",
  "> لرمز QR لأي نص: *.باركود* · لملصق نصي: *.ستيكر_نص*",
].join("\n");

const handler = async (m, { conn, command, text = "" }) => {
  const cmd = String(command || "");
  const words = String(text || "").trim().split(/\s+/).filter(Boolean);

  if (cmd === "qr_وايفاي" || cmd === "وايفاي_باركود") {
    const ssid = words[0] || "";
    const password = words.slice(1).join(" ");
    const r = wifiQrPayload(ssid, password);
    if (!r.ok) return m.reply(`❌ ${r.error}`);
    let png;
    try {
      png = await QRCode.toBuffer(r.payload, { type: "png", width: 720, margin: 2, errorCorrectionLevel: "M" });
    } catch {
      return m.reply("❌ تعذّر توليد الرمز — تحقق من اسم الشبكة وكلمة السر.");
    }
    const caption = `📶 *الاتصال بشبكة ${r.ssid}*\nامسح الرمز بكاميرا الهاتف للاتصال مباشرة${r.open ? " (شبكة مفتوحة)" : ""}.\n> شاركه فقط مع من تثق بهم — الرمز يحمل كلمة السر.`;
    try {
      await conn.sendMessage(m.chat, { image: png, caption }, { quoted: m });
    } catch {
      return m.reply("❌ تعذّر إرسال صورة الرمز — جرّب مرة أخرى.");
    }
    return;
  }

  if (cmd === "قوة_كلمة_السر" || cmd === "قوه_كلمه_السر") {
    const r = passwordStrength(words.join(" "));
    if (!r.ok) return m.reply(`❌ ${r.error}`);
    const tips = r.issues.length ? `\n⚠️ ملاحظات: ${r.issues.join(" · ")}` : "\n✅ بلا ملاحظات واضحة";
    return m.reply(`🔐 قوة كلمة السر: *${r.level}* (نحو ${r.bits} بت تخمين، ${r.length} حرفاً)${tips}\n> لم تُحفظ ولم تُطبع — احذف رسالتك الآن. لتوليد واحدة قوية: *.كلمة_سر*`);
  }

  if (cmd === "كابشن" || cmd === "تعليق_صورة") {
    const styles = ["فخم", "مضحك", "هادئ", "تحفيزي"];
    const style = styles.includes(words[0]) ? words[0] : null;
    const topic = (style ? words.slice(1) : words).join(" ");
    const r = captionFor(topic, style);
    if (!r.ok) return m.reply(`❌ ${r.error}`);
    return m.reply(`📸 *كابشن ${r.style}:*\n${r.caption}\n> آخر بنفس الأسلوب: *.كابشن ${r.style} ${topic}*`);
  }

  if (cmd === "تقدير_حجم" || cmd === "حجم_صوت") {
    const r = audioSizeEstimate(words[0], words[1] || 128);
    if (!r.ok) return m.reply(`❌ ${r.error}`);
    return m.reply(`🎧 ملف صوتي *${r.minutes} دقيقة* بجودة *${r.kbps} kbps* ≈ *${r.mb} MB*${r.gb >= 1 ? ` (${r.gb} GB)` : ""}\n> تقدير تقريبي قبل التحويل أو الرفع. للتحويل: *.لصوت*`);
  }

  return m.reply(HELP);
};

handler.command = ["وايفاي_باركود", "قوة_كلمة_السر", "كابشن", "تقدير_حجم", "أدوات_وسائط"];
handler.aliases = ["qr_وايفاي"];
handler.usage = [".وايفاي_باركود شبكتي كلمة_السر", ".قوة_كلمة_السر مثال123!", ".كابشن فخم غروب البحر", ".تقدير_حجم 60 320"];
handler.category = "tools";
handler.desc = "أدوات وسائط: رمز QR للاتصال بالوايفاي دون طباعة كلمة السر، فحص قوة كلمة السر دون حفظها، كابشن صور بأربعة أساليب، وتقدير حجم ملف صوتي قبل التحويل.";
export default handler;
