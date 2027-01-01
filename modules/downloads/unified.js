/**
 * أمر تحميل موحّد: رابط واحد يكتشف المصدر تلقائياً.
 * .تنزيل <رابط> [صوت|فيديو] [360|480|720|1080]
 * .تنزيل حالة | .تنزيل الغاء — طابور بحد تزامن وتقدم حقيقي وإلغاء.
 * للمحتوى الذي يملك المستخدم حق تنزيله؛ لا تجاوز لخصوصية/تسجيل دخول/DRM.
 */
import {
  downloadYoutube, downloadInstagram, downloadFacebook,
  downloadTwitter, downloadThreads, downloadSpotify, downloadMediafire, downloadAndSend,
} from "../../lib/downloaders.js";
import { detectSource, cleanUrl, SOURCE_LABELS, downloadQueue, DEFAULT_MAX_BYTES } from "../../lib/downloads/safeDownload.js";
import { publicArabicFailure } from "../../core/publicCopy.js";
import { officialTiktokPageUrl, sendOfficialTiktokPage } from "./tiktok.js";

const jobsByChat = new Map(); // chat -> jobId

async function resolve(source, url, { audio, quality }) {
  switch (source) {
    case "youtube": { const r = await downloadYoutube(url, { type: audio ? "audio" : "video", quality }); return [{ url: r.url, kind: audio ? "audio" : "video", title: r.title }]; }
    case "instagram": { const r = await downloadInstagram(url);
      return [...(r.videos || []).map((u) => ({ url: u, kind: "video" })), ...(r.images || []).map((u) => ({ url: u, kind: "image" }))]; }
    case "facebook": { const r = await downloadFacebook(url); return [{ url: r.url, kind: "video", title: r.title }]; }
    case "twitter": { const r = await downloadTwitter(url);
      return [...(r.videos || []).map((u) => ({ url: u, kind: "video" })), ...(r.images || []).map((u) => ({ url: u, kind: "image" }))]; }
    case "threads": { const r = await downloadThreads(url);
      return [...(r.videos || []).map((u) => ({ url: u, kind: "video" })), ...(r.images || []).map((u) => ({ url: u, kind: "image" }))]; }
    case "spotify": { const r = await downloadSpotify(url); return [{ url: r.url, kind: "audio", title: r.title }]; }
    case "mediafire": { const r = await downloadMediafire(url); return [{ url: r.url, kind: "document", title: r.filename, filename: r.filename }]; }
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
    `> *.تنزيل حالة* · *.تنزيل الغاء*\n\nالمصادر: يوتيوب، إنستغرام، فيسبوك، تويتر/X، ثريدز، سبوتيفاي، ميديافاير، روابط مباشرة. رابط تيك توك يُفتح بزر أخضر بلا تنزيل.\n` +
    `الحد الأقصى: ${Math.round(DEFAULT_MAX_BYTES / 1048576)}MB. حمّل فقط ما تملك حق تنزيله.`);
  const source = detectSource(url);
  if (source === "reddit") return m.reply("📥 روابط ريديت تُتصفّح بأمر *.رديت* — التحميل الموحّد لا يدعمها بعد، فلا نعدك بما لا يعمل.");
  if (source === "tiktok") {
    const page = officialTiktokPageUrl(url);
    if (!page) return m.reply("روابط دوين لا تُنزّل. أرسل رابط تيك توك رسمياً ليُفتح بزر أخضر.");
    await m.react?.("⏳");
    await sendOfficialTiktokPage(conn, m, "تيك", page);
    await m.react?.("✅");
    return;
  }
  if (!source) return m.reply("❌ لم أتعرف على مصدر هذا الرابط. المصادر المدعومة: يوتيوب/إنستغرام/فيسبوك/تويتر/ثريدز/سبوتيفاي/ميديافاير أو رابط ملف مباشر. تيك توك يُفتح بأمر *.تيك*.");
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
