/**
 * أمر تحميل موحّد: رابط واحد يكتشف المصدر تلقائياً.
 * .تنزيل <رابط> [صوت|فيديو] [360|480|720|1080]
 * .تنزيل حالة | .تنزيل الغاء — طابور بحد تزامن وتقدم حقيقي وإلغاء.
 * للمحتوى الذي يملك المستخدم حق تنزيله؛ لا تجاوز لخصوصية/تسجيل دخول/DRM.
 */
import { downloadAndSend } from "../../lib/downloaders.js";
import { detectSource, cleanUrl, SOURCE_LABELS, downloadQueue, DEFAULT_MAX_BYTES } from "../../lib/downloads/safeDownload.js";
import { publicArabicFailure } from "../../core/publicCopy.js";
import { officialTiktokPageUrl, sendOfficialTiktokPage } from "./tiktok.js";
import { officialMediaPageUrl, sendOfficialMediaPage } from "../../lib/officialMedia.js";

const jobsByChat = new Map(); // chat -> jobId

async function resolve(source, url, { audio, quality }) {
  switch (source) {
    case "direct": {
      const pathOnly = (() => { try { return new URL(url).pathname; } catch { return url; } })();
      const kind = audio || /\.(mp3|m4a|ogg|opus|wav)$/i.test(pathOnly) ? "audio"
        : /\.(jpg|jpeg|png|webp|gif)$/i.test(pathOnly) ? "image"
        : /\.(pdf|zip)$/i.test(pathOnly) ? "document" : "video";
      return [{ url, kind, filename: (() => { try { return decodeURIComponent(pathOnly.split("/").pop() || "musashi"); } catch { return "musashi"; } })() }];
    }
    default: return [];
  }
}

const handler = async (m, { conn, text = "" }) => {
  const input = String(text || "").trim();
  const [first] = input.split(/\s+/);
  if (first === "حالة" || first === "status") {
    const job = downloadQueue.get(jobsByChat.get(m.chat));
    if (!job) return m.reply("📥 لا يوجد تحميل جارٍ في هذه الدردشة.");
    const pct = job.total ? Math.min(100, Math.round((job.received / job.total) * 100)) : 0;
    const label = { waiting: "في الانتظار", running: "جارٍ التنزيل", done: "اكتمل", failed: "فشل", cancelled: "أُلغي" }[job.status] || job.status;
    return m.reply(`📥 الحالة: ${label}\nالتقدم: ${pct}% (${(job.received / 1048576).toFixed(1)}MB${job.total ? ` / ${(job.total / 1048576).toFixed(1)}MB` : ""})`);
  }
  if (first === "الغاء" || first === "إلغاء" || first === "cancel") {
    return m.reply(downloadQueue.cancel(jobsByChat.get(m.chat)) ? "🛑 جارٍ إلغاء التحميل…" : "لا يوجد تحميل جارٍ للإلغاء.");
  }
  const url = cleanUrl(input.match(/https?:\/\/\S+/)?.[0] || "");
  if (!url) return m.reply(
    `📥 *تحميل موحّد*\n\n> *.تنزيل <رابط>* — يكتشف المصدر تلقائياً\n` +
    `> *.تنزيل <رابط> صوت* — صوت فقط\n> *.تنزيل <رابط> 480* — جودة أقل (أسرع/أصغر)\n` +
    `> *.تنزيل حالة* · *.تنزيل الغاء*\n\nروابط يوتيوب وإنستغرام وفيسبوك وتويتر وثريدز وسبوتيفاي وميديافاير وتيك توك وريديت تُفتح بزر أخضر بلا تنزيل. رابط الملف المباشر يبقى قابلاً للتنزيل إن كنت تملك حقه.\n` +
    `الحد الأقصى: ${Math.round(DEFAULT_MAX_BYTES / 1048576)}MB. حمّل فقط ما تملك حق تنزيله.`);
  const source = detectSource(url);
  if (source === "reddit") {
    const page = officialMediaPageUrl("reddit", url);
    if (!page) return m.reply("أرسل رابط ريديت رسمياً ليُفتح بزر أخضر.");
    await m.react?.("⏳");
    await sendOfficialMediaPage(conn, m, { command: "تنزيل", kind: "reddit", page });
    await m.react?.("✅");
    return;
  }
  if (source === "tiktok") {
    const page = officialTiktokPageUrl(url);
    if (!page) return m.reply("روابط دوين لا تُنزّل. أرسل رابط تيك توك رسمياً ليُفتح بزر أخضر.");
    await m.react?.("⏳");
    await sendOfficialTiktokPage(conn, m, "تيك", page);
    await m.react?.("✅");
    return;
  }
  if (["youtube", "instagram", "facebook", "twitter", "threads", "spotify", "mediafire"].includes(source)) {
    const page = officialMediaPageUrl(source, url);
    if (!page) return m.reply("أرسل رابطاً رسمياً من المصدر نفسه ليُفتح بزر أخضر.");
    await m.react?.("⏳");
    await sendOfficialMediaPage(conn, m, { command: "تنزيل", kind: source, page });
    await m.react?.("✅");
    return;
  }
  if (!source) return m.reply("❌ لم أتعرف على مصدر هذا الرابط. رابط الملف المباشر مدعوم، وصفحات المنصات الرسمية تُفتح بزر أخضر.");
  const rest = input.replace(url, " "); // أرقام/كلمات داخل الرابط ليست خيارات
  const audio = /(^|\s)(صوت|mp3|audio)(\s|$)/i.test(rest);
  const quality = rest.match(/\b(144|240|360|480|720|1080)p?\b/)?.[1];
  const existing = downloadQueue.get(jobsByChat.get(m.chat));
  if (existing && ["waiting", "running"].includes(existing.status))
    return m.reply("📥 يوجد تحميل جارٍ في هذه الدردشة — *.تنزيل حالة* للتقدم أو *.تنزيل الغاء* للإلغاء ثم أعد المحاولة.");
  const jobId = `${m.chat}:${Date.now()}`;
  jobsByChat.set(m.chat, jobId);
  await m.react?.("⏳");
  const { promise } = downloadQueue.enqueue(jobId, async (signal, job) => {
    const items = await resolve(source, url, { audio, quality: quality ? `${quality}p` : undefined });
    if (!items.length) throw new Error(`لم يُعثر على وسائط قابلة للتحميل في هذا الرابط (${SOURCE_LABELS[source]}). قد يكون خاصاً أو محذوفاً.`);
    for (const item of items.slice(0, 10)) {
      if (signal.aborted) throw new Error("تم إلغاء التحميل.");
      await downloadAndSend(conn, m, {
        url: item.url, kind: item.kind, filename: item.filename || item.title || "musashi",
        caption: item.title ? `📥 *${String(item.title).replace(/\s+/g, " ").slice(0, 180)}*\n> ${SOURCE_LABELS[source]}` : "",
        signal, onProgress: (received, total) => { job.received = received; job.total = total; },
      });
    }
  });
  try {
    await promise;
    await m.react?.("✅");
  } catch (err) {
    await m.react?.("❌");
    return m.reply(`❌ فشل التحميل من ${SOURCE_LABELS[source]}: ${publicArabicFailure(err, "حاول لاحقاً")}`);
  } finally {
    if (jobsByChat.get(m.chat) === jobId) jobsByChat.delete(m.chat);
  }
};

handler.usage = ["تنزيل"];
handler.category = "downloads";
handler.command = ["تنزيل", "تحميل_موحد"];
handler.aliases = ["dl"];
handler.desc = "تحميل موحّد من أي رابط مدعوم مع طابور وتقدم وإلغاء";
export default handler;
