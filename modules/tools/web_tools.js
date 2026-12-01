/**
 * 🔱 MUSASHI BOT · modules/tools/web_tools.js
 * أدوات الويب:
 *   .سكرين <رابط>       — لقطة شاشة لأي موقع
 *   .سكرب <رابط>        — استخراج نص أي صفحة ويب
 *   .باكج <اسم الحزمة>  — معلومات حزمة npm (بديل عربي للأمر npm)
 *   .بروفايل_انستا <معرف> — معلومات حساب إنستقرام
 *   .فحص_رقم <رقم>      — فحص وتحليل رقم واتساب
 *   .رابط_واتس <رقم>    — توليد رابط دردشة واتساب مباشر
 */
import { IDENTITY, normalizeArabic } from "../../core/theme.js";
import { fetchBufferWithRetry, fetchTextWithRetry, fetchJsonWithRetry } from "../../lib/apiHelper.js";

function extractUrl(raw = "") {
  const t = String(raw || "").trim();
  if (!t) return "";
  const m = t.match(/https?:\/\/[^\s<>"']+/i);
  return m ? m[0] : (/^[\w-]+(\.[\w-]+)+(\/\S*)?$/.test(t) ? `https://${t}` : "");
}

function extractDigits(raw = "") {
  const digits = String(raw || "").replace(/[^\d]/g, "");
  return digits;
}

async function fetchInstagramProfile(username) {
  const url = `https://www.instagram.com/${encodeURIComponent(username)}/`;
  const html = await fetchTextWithRetry(url, {
    headers: {
      "User-Agent":
        "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0 Safari/537.36",
      "Accept-Language": "en-US,en;q=0.9",
    },
  }, { timeoutMs: 20000 });

  const ogDesc = html.match(/<meta[^>]+property="og:description"[^>]+content="([^"]+)"/)?.[1] || "";
  const ogTitle = html.match(/<meta[^>]+property="og:title"[^>]+content="([^"]+)"/)?.[1] || "";
  const full = html.match(/<meta[^>]+content="([^"]*(?:Followers|متابع)[^"]*)"/)?.[1] || ogDesc;
  return { ogTitle, full: full.replace(/&quot;/g, '"') };
}

const ERROR_BOX =
  "╭─┈─┈─❰ ❌ خطأ ❱─┈─┈─╮\n│ تعذّر تنفيذ الأمر. حاول مرة أخرى.\n╰─┈─┈─❰ ⚔️ ❱─┈─┈─╯";

const handler = async (m, { conn, command, args = [], text = "" }) => {
  const normCmd = normalizeArabic(command || "");
  const input = String(text || args.join(" ") || "").trim();
  const footer = `> *${IDENTITY.signature}*`;

  // .سكرين <رابط> — لقطة شاشة للموقع
  if (normCmd === normalizeArabic("سكرين") || normCmd === "screenshot") {
    const url = extractUrl(input || m.quoted?.text || "");
    if (!url) {
      return m.reply("📸 *يرجى إرسال رابط الموقع بعد الأمر:*\n• `.سكرين https://github.com`");
    }
    try {
      await m.react?.("⏳");
      const shot = await fetchBufferWithRetry(`https://image.thum.io/get/width/1200/${url}`, {}, { timeoutMs: 45000 });
      if (!shot || !Buffer.isBuffer(shot)) throw new Error("bad screenshot buffer");
      await m.react?.("✅");
      return await conn.sendMessage(
        m.chat,
        { image: shot, caption: `📸 *لقطة شاشة:* ${url}\n${footer}` },
        { quoted: m }
      );
    } catch (err) {
      console.error("[MUSASHI][plugins/tools/web_tools.js] سكرين exception", err?.stack || err);
      return m.reply(ERROR_BOX);
    }
  }

  // .سكرب <رابط> — استخراج نص صفحة الويب
  if (normCmd === normalizeArabic("سكرب") || normCmd === "scrape") {
    const url = extractUrl(input || m.quoted?.text || "");
    if (!url) {
      return m.reply("🌐 *يرجى إرسال رابط الصفحة بعد الأمر:*\n• `.سكرب https://ar.wikipedia.org/wiki/اليابان`");
    }
    try {
      await m.react?.("⏳");
      const html = await fetchTextWithRetry(url, {
        headers: {
          "User-Agent":
            "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0 Safari/537.36",
        },
      }, { timeoutMs: 25000 });
      const cheerioMod = await import("cheerio");
      const $ = cheerioMod.load(html);
      $("script, style, noscript, svg").remove();
      const title = ($("title").first().text() || "").trim();
      const body = ($("body").text() || "").replace(/\s+/g, " ").trim().slice(0, 2500);
      if (!body) throw new Error("empty page text");
      await m.react?.("✅");
      return await conn.sendMessage(
        m.chat,
        {
          text:
            `🌐 *نص الصفحة:* ${title || url}\n\n\`\`\`${body}${body.length >= 2500 ? "…" : ""}\`\`\`\n${footer}`,
        },
        { quoted: m }
      );
    } catch (err) {
      console.error("[MUSASHI][plugins/tools/web_tools.js] سكرب exception", err?.stack || err);
      return m.reply(ERROR_BOX);
    }
  }

  // .باكج <اسم الحزمة> — معلومات حزمة npm (بديل عربي)
  if (normCmd === normalizeArabic("باكج") || normCmd === normalizeArabic("حزمة_نود")) {
    const pkgName = String(input || m.quoted?.text || "").trim().split(/\s+/)[0];
    if (!pkgName) {
      return m.reply("📦 *يرجى إرسال اسم الحزمة بعد الأمر:*\n• `.باكج sharp`\n• `.باكج baileys`");
    }
    try {
      await m.react?.("⏳");
      const info = await fetchJsonWithRetry(
        `https://registry.npmjs.org/${encodeURIComponent(pkgName).replace(/%40/, "@")}/latest`,
        {},
        { timeoutMs: 20000 }
      );
      await m.react?.("✅");
      const repo = typeof info.repository === "object" ? info.repository?.url || "" : info.repository || "";
      return await conn.sendMessage(
        m.chat,
        {
          text:
            `📦 *حزمة:* ${info.name || pkgName}\n` +
            `🔢 *الإصدار:* ${info.version || "غير معروف"}\n` +
            `📝 *الوصف:* ${info.description || "بدون وصف"}\n` +
            `👤 *المطوّر:* ${typeof info.author === "object" ? info.author?.name || "غير معروف" : info.author || "غير معروف"}\n` +
            `📜 *الترخيص:* ${info.license || "غير معروف"}\n` +
            (repo ? `🔗 *المستودع:* ${repo}\n` : "") +
            footer,
        },
        { quoted: m }
      );
    } catch (err) {
      console.error("[MUSASHI][plugins/tools/web_tools.js] باكج exception", err?.stack || err);
      return m.reply(`❌ لم أجد الحزمة \`${pkgName}\` في سجل npm.`);
    }
  }

  // .بروفايل_انستا <معرف> — معلومات حساب إنستقرام
  if (normCmd === normalizeArabic("بروفايل_انستا") || normCmd === normalizeArabic("بروفايل_انستغرام")) {
    const username = String(input || m.quoted?.text || "").trim().split(/\s+/)[0].replace(/^@/, "");
    if (!username) {
      return m.reply("📸 *يرجى إرسال معرّف الحساب بعد الأمر:*\n• `.بروفايل_انستا instagram`");
    }
    try {
      await m.react?.("⏳");
      const { ogTitle, full } = await fetchInstagramProfile(username);
      if (!ogTitle && !full) throw new Error("empty profile");
      await m.react?.("✅");
      return await conn.sendMessage(
        m.chat,
        {
          text:
            `📸 *بروفايل إنستقرام:* @${username}\n` +
            (ogTitle ? `👤 *الاسم:* ${ogTitle}\n` : "") +
            (full ? `ℹ️ ${full}\n` : "") +
            `🔗 https://instagram.com/${username}\n` +
            footer,
        },
        { quoted: m }
      );
    } catch (err) {
      console.error("[MUSASHI][plugins/tools/web_tools.js] بروفايل_انستا exception", err?.stack || err);
      return m.reply(`❌ تعذّر جلب بروفايل \`@${username}\` — قد يكون الحساب خاصًا أو غير موجود.`);
    }
  }

  // .فحص_رقم <رقم> — فحص وتحليل رقم
  if (normCmd === normalizeArabic("فحص_رقم") || normCmd === "check_number") {
    const raw = String(input || m.quoted?.text || "").trim();
    const digits = extractDigits(raw);
    if (!digits) {
      return m.reply("🔎 *يرجى إرسال الرقم بعد الأمر مع رمز الدولة:*\n• `.فحص_رقم 966501234567`");
    }
    try {
      const { parsePhoneNumber } = await import("awesome-phonenumber");
      const phone = parsePhoneNumber(`+${digits}`);
      if (!phone || !phone.valid) {
        return m.reply(`❌ الرقم \`${digits}\` غير صالح — تأكد من كتابته مع رمز الدولة.`);
      }
      await m.react?.("✅");
      const regionCode = phone.countryCode || "";
      const region = phone.regionCode || "غير معروف";
      const typeMap = {
        mobile: "📱 جوّال",
        fixed_line: "☎️ هاتف ثابت",
        fixed_line_or_mobile: "📱/☎️ جوّال أو ثابت",
        toll_free: "🆓 رقم مجاني",
        premium_rate: "💰 رقم مدفوع",
        voip: "💻 رقم إنترنت (VoIP)",
      };
      return await conn.sendMessage(
        m.chat,
        {
          text:
            `🔎 *نتيجة فحص الرقم*\n` +
            `📞 *الرقم:* ${phone.number?.international || digits}\n` +
            `🌍 *رمز الدولة:* +${regionCode} (${region})\n` +
            `✅ *الصلاحية:* صالح\n` +
            `🏷️ *النوع:* ${typeMap[phone.type] || "غير محدد"}\n` +
            `💬 *واتساب:* https://wa.me/${digits}\n` +
            footer,
        },
        { quoted: m }
      );
    } catch (err) {
      console.error("[MUSASHI][plugins/tools/web_tools.js] فحص_رقم exception", err?.stack || err);
      return m.reply(ERROR_BOX);
    }
  }

  // .رابط_واتس <رقم> — توليد رابط دردشة مباشر
  if (normCmd === normalizeArabic("رابط_واتس") || normCmd === normalizeArabic("رابط_واتساب")) {
    const raw = String(input || m.quoted?.text || "").trim();
    const digits = extractDigits(raw);
    if (!digits || digits.length < 6) {
      return m.reply("🔗 *يرجى إرسال الرقم بعد الأمر مع رمز الدولة:*\n• `.رابط_واتس 966501234567`");
    }
    await m.react?.("✅");
    return await conn.sendMessage(
      m.chat,
      {
        text:
          `🔗 *رابط دردشة واتساب مباشر:*\n` +
          `💬 https://wa.me/${digits}\n` +
          `📢 رابط الدعوة للجروب:\n` +
          `📱 *الرقم:* +${digits}\n` +
          footer,
      },
      { quoted: m }
    );
  }

  return m.reply("❓ أمر غير معروف في أدوات الويب.");
};

handler.command = [
  "سكرين",
  "سكرب",
  "باكج",
  "حزمة_نود",
  "بروفايل_انستا",
  "بروفايل_انستغرام",
  "فحص_رقم",
  "رابط_واتس",
  "رابط_واتساب",
];
handler.category = "tools";
handler.usage = ["سكرين <رابط>", "سكرب <رابط>", "باكج <اسم_الحزمة>", "بروفايل_انستا <معرف>", "فحص_رقم <رقم>", "رابط_واتس <رقم>"];
handler.desc =
  "أدوات الويب: لقطة شاشة لموقع، استخراج نص صفحة، معلومات حزمة npm، بروفايل إنستقرام، فحص رقم، ورابط واتساب مباشر";

export default handler;
