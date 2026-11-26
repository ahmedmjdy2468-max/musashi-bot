import { uploadToCatbox } from "../../core/utils.js";
import { IDENTITY, formatBox } from "../../core/theme.js";
import { plainCreditLine } from "../../core/menuStyle.js";
import { downloadWithCache, cleanupFile } from "../../lib/downloadManager.js";

/**
 * 🔱 MUSASHI BOT — أدوات عربية أساسية
 * تحميل رابط مباشر · رفع وسائط · معلومات IP · دليل الأدوات
 */

const UA =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36";

/* ───────────────────────── تحميل رابط مباشر ───────────────────────── */

async function handleDirectDownload(m, { conn, text }) {
  const url = String(text || "").trim();

  if (!url) {
    return m.reply(
      `⬇️ *تحميل من رابط مباشر*\n\n` +
        `> *.تحميل https://example.com/file.mp4*\n\n` +
        `يدعم: فيديو · صوت · صورة · أي ملف آخر\n\n` +
        `> *${IDENTITY.signature}*`
    );
  }

  if (!/^https?:\/\//i.test(url)) {
    return m.reply([
      `╭─┈─┈─⟞ ❌ خطأ ⟝─┈─┈─╮`,
      `┃ أرسل رابطاً يبدأ بـ http أو https.`,
      `╰─┈─┈─⟞ ⚔️ ⟝─┈─┈─╯`,
    ].join("\n"));
  }

  try {
    await m.react?.("⏳");
    await m.reply(`⬇️ *جاري التحميل…*\n> *${IDENTITY.signature}*`);

    // التنزيل أولاً ثم تحديد النوع من الترويسة الحقيقية للملف
    const file = await downloadWithCache(url, { timeoutMs: 300000, maxRetries: 2, useCache: false });
    const mime = String(file.mime || "");
    const sizeMb = file.size / 1024 / 1024;

    if (sizeMb > 200) {
      cleanupFile(file.filepath);
      throw new Error(`❌ الملف كبير جداً (${sizeMb.toFixed(0)}MB) — الحد الأقصى 200MB.`);
    }

    const kind = mime.startsWith("video/")
      ? "video"
      : mime.startsWith("audio/")
        ? "audio"
        : mime.startsWith("image/")
          ? "image"
          : "document";

    const name = decodeURIComponent(url.split("/").pop()?.split("?")[0] || "musashi-file") || "musashi-file";

    const payload =
      kind === "video"
        ? { video: { url: file.filepath }, caption: `🎬 *${name}*\n> *${IDENTITY.signature}*`, mimetype: mime }
        : kind === "audio"
          ? { audio: { url: file.filepath }, mimetype: mime, fileName: name }
          : kind === "image"
            ? { image: { url: file.filepath }, caption: `🖼️ *${name}*\n> *${IDENTITY.signature}*` }
            : {
                document: { url: file.filepath },
                fileName: name,
                mimetype: mime || "application/octet-stream",
                caption: `📄 *${name}* (${sizeMb.toFixed(2)}MB)\n> *${IDENTITY.signature}*`,
              };

    await conn.sendMessage(m.chat, payload, { quoted: m });

    setTimeout(() => cleanupFile(file.filepath), 30000).unref?.();
    await m.react?.("✅");
  } catch (err) {
        console.error("[MUSASHI][plugins/tools/utilities.js] exception", err?.stack || err);
    await m.react?.("❌");
    return m.reply(`╭─┈─┈─⟞ ❌ خطأ ⟝─┈─┈─╮
┃ تعذّر تنفيذ الأمر. حاول مرة أخرى.
╰─┈─┈─⟞ ⚔️ ⟝─┈─┈─╯`);
  }
}

/* ───────────────────────── رفع وسائط ───────────────────────── */

async function getMediaBuffer(m) {
  try {
    if (m.quoted?.download) {
      const buf = await m.quoted.download();
      if (buf) return Buffer.from(buf);
    }
  } catch {}
  try {
    if (typeof m.download === "function") {
      const buf = await m.download();
      if (buf) return Buffer.from(buf);
    }
  } catch {}
  return null;
}

async function handleUpload(m, { command }) {
  const buffer = await getMediaBuffer(m);

  if (!buffer) {
    return m.reply(
      `☁️ *رفع وسائط*\n\n` +
        `أرسل صورة/فيديو/ملف مع الأمر، أو ردّ على وسائط واكتب:\n` +
        `> *.${command}*\n\n` +
        `يُعيد لك رابطاً مباشراً قابلاً للمشاركة.\n\n` +
        `> *${IDENTITY.signature}*`
    );
  }

  try {
    await m.react?.("⏳");
    const url = await uploadToCatbox(buffer);

    if (!url || typeof url !== "string" || !url.startsWith("http")) {
      throw new Error("❌ فشل الرفع، حاول مرة أخرى.");
    }

    await m.reply(formatBox("رفع ناجح", [`🔗 *الرابط:*`, url, `📊 *الحجم:* ${(buffer.length / 1024).toFixed(1)}KB`]));
    await m.react?.("✅");
  } catch (err) {
        console.error("[MUSASHI][plugins/tools/utilities.js] exception", err?.stack || err);
    await m.react?.("❌");
    return m.reply(`╭─┈─┈─⟞ ❌ خطأ ⟝─┈─┈─╮
┃ تعذّر تنفيذ الأمر. حاول مرة أخرى.
╰─┈─┈─⟞ ⚔️ ⟝─┈─┈─╯`);
  }
}

/* ───────────────────────── معلومات IP ───────────────────────── */

function flagEmoji(countryCode) {
  if (!countryCode || !/^[A-Za-z]{2}$/.test(countryCode)) return "";
  return String.fromCodePoint(
    ...[...countryCode.toUpperCase()].map((c) => 0x1f1e6 + c.charCodeAt(0) - 65)
  );
}

async function handleIp(m, { text }) {
  const target = String(text || "").trim();

  if (!target) {
    return m.reply(
      formatBox("معلومات IP 🌐", ["✍️ اكتب IP أو دومين", "📌 الاستخدام: `.ip 8.8.8.8`"], "🌐", plainCreditLine())
    );
  }

  try {
    await m.react?.("🌐");
    const res = await fetch(
      `http://ip-api.com/json/${encodeURIComponent(target)}?fields=status,message,country,countryCode,regionName,city,zip,isp,org,as,query,timezone,lat,lon`,
      { signal: AbortSignal.timeout(15000) }
    );
    const data = await res.json();

    if (data.status !== "success") {
      throw new Error(`❌ ${data.message || "تعذّر جلب المعلومات"}`);
    }

    const flag = flagEmoji(data.countryCode);
    const mapLink = `https://maps.google.com/?q=${data.lat ?? ""},${data.lon ?? ""}`;

    await m.reply(
      formatBox(
        "معلومات IP 🌐",
        [
          `↩️ ${data.query || target}`,
          `🔢 العنوان: (IPv4)`,
          `🌍 الدوله: ${data.country || "-"} ${flag}`.trim(),
          `🏙️ المدينه: ${data.city || "-"}${data.regionName ? `, ${data.regionName}` : ""}`,
          `📮 الرمز البريدي: ${data.zip || "-"}`,
          `🕐 منطقه زمنيه: ${data.timezone || "-"}`,
          `🏢 المزود: ${data.isp || "-"}`,
          `🏛️ المنظمه: ${data.org || "-"}`,
          `📡 ASN: ${data.as || "-"}`,
          `🗺️ الخريطه: ${mapLink}`,
        ],
        "🌐",
        plainCreditLine()
      )
    );
    await m.react?.("✅");
  } catch (err) {
        console.error("[MUSASHI][plugins/tools/utilities.js] exception", err?.stack || err);
    await m.react?.("❌");
    return m.reply(`╭─┈─┈─⟞ ❌ خطأ ⟝─┈─┈─╮
┃ تعذّر تنفيذ الأمر. حاول مرة أخرى.
╰─┈─┈─⟞ ⚔️ ⟝─┈─┈─╯`);
  }
}


/* ───────────────────────── دليل الأدوات ───────────────────────── */

function handleToolList(m) {
  return m.reply(
    `🧰 *أدوات MUSASHI*\n\n` +
      `*الأساسيات*\n` +
      `> \`.تحميل <رابط>\` تنزيل من رابط مباشر\n` +
      `> \`.رفع_ملف\` (ردّ على وسائط) → رابط مباشر\n` +
      `> \`.ايبي [عنوان]\` معلومات شبكة/IP\n` +
      `> \`.تقصير <رابط>\` اختصار الروابط · \`.جلب <رابط>\`\n\n` +
      `*صور وفيديو*\n` +
      `> \`.نسخ\` استخراج النص من صورة (OCR)\n` +
      `> \`.لصوره\` ستيكر → صورة · \`.لفيديو\` ستيكر → فيديو\n` +
      `> \`.تحسين\` · \`.ابعاد\` · \`.دائري\` · \`.كرتون\` · \`.تعديل\`\n` +
      `> \`.قص_فيديو\` · \`.ضغط_فيديو\` · \`.سرعة_فيديو\` · \`.لجيف\`\n\n` +
      `*مستندات وصوتيات*\n` +
      `> \`.بي_دي_اف\` صورة أو نص → PDF · \`.عرض\` عرض بوربوينت AI\n` +
      `> \`.لصوت\` فيديو → MP3 · \`.انطق\` نص → صوت\n\n` +
      `*أدوات يومية وذكية*\n` +
      `> \`.حاسبة\` · \`.طقس\` · \`.تحويل_عملات\` · \`.ذكرني\`\n` +
      `> \`.تشفير64\` · \`.هاش\` · \`.مورس\` · \`.كلمة_سر\` · \`.عمر\` · \`.كتلة\`\n\n` +
      `> *${IDENTITY.signature}*`
  );
}

/* ───────────────────────── الموجّه ───────────────────────── */

/** تطبيع الهمزات حتى تعمل الأوامر بأي كتابة */
function normalize(text) {
  return String(text || "")
    .replace(/[أإآٱ]/g, "ا")
    .replace(/ى/g, "ي")
    .replace(/ة/g, "ه")
    .trim()
    .toLowerCase();
}

const handler = async (m, ctx) => {
  const cmd = normalize(ctx.command);

  if (cmd === "تحميل" || cmd === "download") return handleDirectDownload(m, ctx);
  if (cmd === "رفع_ملف" || cmd === "upload") return handleUpload(m, ctx);
  if (cmd === "ايبي" || cmd === "ايب" || cmd === "ip") return handleIp(m, ctx);
  if (cmd === "ادوات" || cmd === "tools") return handleToolList(m);

  return m.reply(`🧰 اكتب *.أدوات* لقائمة الأدوات.\n> *${IDENTITY.signature}*`);
};

handler.usage = ["تحميل", "رفع_ملف", "ايبي", "أدوات"];
handler.category = "tools";
handler.command = ["تحميل", "رفع_ملف", "ايبي", "ايب", "أدوات", "ادوات"];
handler.aliases = ["ip"];

export default handler;
