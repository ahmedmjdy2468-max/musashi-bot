/**
 * 🔱 MUSASHI BOT · modules/tools/web_tools.js
 * أدوات الويب:
 *   .سكرين <رابط>       — يفتح الصفحة بزر أخضر بلا لقطة من خدمة غير رسمية
 *   .سكرب <رابط>        — لا يكشط الصفحات؛ ويكيبيديا عبر .ويكي
 *   .باكج <اسم الحزمة>  — معلومات حزمة npm من السجل الرسمي
 *   .بروفايل_انستا <معرف> — يفتح الحساب الرسمي بزر أخضر
 *   .فحص_رقم <رقم>      — فحص صلاحية الرقم بلا رقم مكشوف في الرد
 *   .رابط_واتس <رقم>    — زر أخضر لدردشة واتساب بلا رقم أو رابط مكشوف
 */
import { IDENTITY, normalizeArabic } from "../../core/theme.js";
import { fetchJsonWithRetry } from "../../lib/apiHelper.js";
import { ctaUrlButton, sendInteractiveCard, webCtaFallback } from "../../lib/interactive.js";

function extractUrl(raw = "") {
  const t = String(raw || "").trim();
  if (!t) return "";
  const m = t.match(/https?:\/\/[^\s<>"']+/i);
  return m ? m[0] : (/^[\w-]+(\.[\w-]+)+(\/\S*)?$/.test(t) ? `https://${t}` : "");
}

function publicHttpUrl(raw = "") {
  const candidate = extractUrl(raw);
  if (!candidate) return null;
  try {
    const parsed = new URL(candidate);
    if (parsed.protocol !== "https:" && parsed.protocol !== "http:") return null;
    if (parsed.username || parsed.password) return null;
    parsed.protocol = "https:";
    parsed.hash = "";
    return parsed.toString();
  } catch {
    return null;
  }
}

function extractDigits(raw = "") {
  return String(raw || "").replace(/[^\d]/g, "");
}

function officialInstagramProfileUrl(username) {
  if (!/^[A-Za-z0-9._]{1,30}$/.test(username)) return null;
  return `https://www.instagram.com/${encodeURIComponent(username)}/`;
}

function officialNpmPackageUrl(name) {
  return `https://www.npmjs.com/package/${encodeURIComponent(name).replace(/%40/g, "@")}`;
}

function isWikipediaUrl(url) {
  try {
    return /(^|\.)wikipedia\.org$/i.test(new URL(url).hostname);
  } catch {
    return false;
  }
}

async function sendGreenPage(conn, m, { command, title, body, button, page }) {
  const fallback = webCtaFallback(body, `.${command}`);
  const sent = await sendInteractiveCard(
    conn,
    m.chat,
    {
      title,
      body,
      fallbackBody: fallback,
      buttons: [ctaUrlButton(button, page)],
    },
    m,
  );
  if (!sent) await m.reply(fallback);
}

const ERROR_BOX =
  "╭─┈─┈─❰ ❌ خطأ ❱─┈─┈─╮\n│ تعذّر تنفيذ الأمر. حاول مرة أخرى.\n╰─┈─┈─❰ ⚔️ ❱─┈─┈─╯";

const handler = async (m, { conn, command, args = [], text = "" }) => {
  const normCmd = normalizeArabic(command || "");
  const input = String(text || args.join(" ") || "").trim();
  const footer = `> *${IDENTITY.signature}*`;
  const cmd = command || "سكرين";

  if (normCmd === normalizeArabic("سكرين") || normCmd === "screenshot") {
    const url = publicHttpUrl(input || m.quoted?.text || "");
    if (!url) {
      return m.reply("📸 *أرسل رابط الصفحة بعد الأمر ليُفتح بزر أخضر.*\nالبوت لا يلتقط لقطة عبر خدمة غير رسمية.");
    }
    await m.react?.("⏳");
    await sendGreenPage(conn, m, {
      command: cmd,
      title: "الصفحة",
      body:
        `📸 *فتح الصفحة*\n\n` +
        `الفتح من الزر الأخضر. البوت لا يلتقط لقطة عبر خدمة غير رسمية، ولا يعرض رابطاً خاماً.\n` +
        footer,
      button: "افتح الصفحة",
      page: url,
    });
    await m.react?.("✅");
    return;
  }

  if (normCmd === normalizeArabic("سكرب") || normCmd === "scrape") {
    const url = publicHttpUrl(input || m.quoted?.text || "");
    if (!url) {
      return m.reply(
        "🌐 *استخراج النص لا يكشط صفحات الويب.*\n" +
          "لملخص مقالة من ويكيبيديا الرسمية: *.ويكي* ثم كلمات البحث."
      );
    }
    if (isWikipediaUrl(url)) {
      return m.reply(
        "🌐 *ويكيبيديا الرسمية*\n\n" +
          "لا يُكشط نص الصفحة. استخدم *.ويكي* ثم عنوان المقالة لجلب الملخص من الواجهة الرسمية.\n" +
          footer
      );
    }
    return m.reply(
      "🌐 *لا يُكشط نص الصفحات.*\n" +
        "افتح الصفحة بنفسك. لملخص ويكيبيديا الرسمي استخدم *.ويكي*.\n" +
        footer
    );
  }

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
      const body =
        `📦 *حزمة:* ${info.name || pkgName}\n` +
        `🔢 *الإصدار:* ${info.version || "غير معروف"}\n` +
        `📝 *الوصف:* ${info.description || "بدون وصف"}\n` +
        `👤 *المطوّر:* ${typeof info.author === "object" ? info.author?.name || "غير معروف" : info.author || "غير معروف"}\n` +
        `📜 *الترخيص:* ${info.license || "غير معروف"}\n` +
        `صفحة الحزمة تُفتح من الزر الأخضر.\n` +
        footer;
      await sendGreenPage(conn, m, {
        command: cmd,
        title: "npm",
        body,
        button: "افتح الحزمة",
        page: officialNpmPackageUrl(info.name || pkgName),
      });
      return;
    } catch (err) {
      console.error("[MUSASHI][plugins/tools/web_tools.js] باكج exception", err?.stack || err);
      return m.reply(`❌ لم أجد الحزمة \`${pkgName}\` في سجل npm.`);
    }
  }

  if (normCmd === normalizeArabic("بروفايل_انستا") || normCmd === normalizeArabic("بروفايل_انستغرام")) {
    const username = String(input || m.quoted?.text || "").trim().split(/\s+/)[0].replace(/^@/, "");
    if (!username) {
      return m.reply("📸 *أرسل معرّف الحساب بعد الأمر ليُفتح بزر أخضر.*");
    }
    const page = officialInstagramProfileUrl(username);
    if (!page) return m.reply("أرسل معرّف إنستغرام صالحاً ليُفتح الحساب الرسمي بزر أخضر.");
    await m.react?.("⏳");
    await sendGreenPage(conn, m, {
      command: cmd,
      title: "إنستغرام",
      body:
        `📸 *حساب إنستغرام الرسمي*\n\n` +
        `الفتح من الزر الأخضر. البوت لا يكشط صفحة الحساب، ولا يعرض رابطاً خاماً.\n` +
        footer,
      button: "افتح إنستغرام",
      page,
    });
    await m.react?.("✅");
    return;
  }

  if (normCmd === normalizeArabic("فحص_رقم") || normCmd === "check_number") {
    const raw = String(input || m.quoted?.text || "").trim();
    const digits = extractDigits(raw);
    if (!digits) {
      return m.reply("🔎 *أرسل الرقم بعد الأمر مع رمز الدولة لفحصه بلا إعادة طباعة الرقم.*");
    }
    try {
      const { parsePhoneNumber } = await import("awesome-phonenumber");
      const phone = parsePhoneNumber(`+${digits}`);
      if (!phone || !phone.valid) {
        return m.reply("❌ الرقم غير صالح — تأكد من كتابته مع رمز الدولة.");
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
      const body =
        `🔎 *نتيجة فحص الرقم*\n` +
        `🌍 *رمز الدولة:* +${regionCode} (${region})\n` +
        `✅ *الصلاحية:* صالح\n` +
        `🏷️ *النوع:* ${typeMap[phone.type] || "غير محدد"}\n` +
        `دردشة واتساب تُفتح من الزر الأخضر بلا رقم مكشوف.\n` +
        footer;
      await sendGreenPage(conn, m, {
        command: cmd,
        title: "فحص الرقم",
        body,
        button: "افتح واتساب",
        page: `https://wa.me/${digits}`,
      });
      return;
    } catch (err) {
      console.error("[MUSASHI][plugins/tools/web_tools.js] فحص_رقم exception", err?.stack || err);
      return m.reply(ERROR_BOX);
    }
  }

  if (normCmd === normalizeArabic("رابط_واتس") || normCmd === normalizeArabic("رابط_واتساب")) {
    const raw = String(input || m.quoted?.text || "").trim();
    const digits = extractDigits(raw);
    if (!digits || digits.length < 6) {
      return m.reply("🔗 *أرسل الرقم بعد الأمر مع رمز الدولة ليُفتح بزر أخضر بلا رقم مكشوف.*");
    }
    await m.react?.("✅");
    await sendGreenPage(conn, m, {
      command: cmd,
      title: "واتساب",
      body:
        `🔗 *دردشة واتساب*\n\n` +
        `الفتح من الزر الأخضر. الرقم والرابط لا يظهران في نص الرد.\n` +
        footer,
      button: "افتح واتساب",
      page: `https://wa.me/${digits}`,
    });
    return;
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
handler.usage = ["سكرين", "سكرب", "باكج", "بروفايل_انستا", "فحص_رقم", "رابط_واتس"];
handler.desc =
  "أدوات الويب: فتح صفحة أو حساب رسمي بزر أخضر، بلا كشط وبلا رقم أو رابط مكشوف، مع معلومات حزمة npm";

export default handler;
