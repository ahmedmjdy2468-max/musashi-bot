/**
 * 🔱 MUSASHI BOT · lib/interactive.js
 * طبقة الرسائل التفاعلية المتقدمة على نواة @whiskeysockets/baileys الرسمية (بدون استبدال Baileys).
 * تدعم:
 *  - أزرار الرد السريع (quick_reply)
 *  - القوائم متعددة الأقسام (single_select)
 *  - أزرار الروابط والنسخ (cta_url / cta_copy)
 *  - بطاقات Carousel القابلة للتمرير الأفقي
 *  - بطاقات الصور والروابط (Rich AdReply Cards)
 *  - ألبومات الصور والفيديو
 * مع آلية Fallback ذكية وتلقائية لضمان وصول الرسالة دائماً حتى إذا قيّدت واتساب صيغة تفاعلية معينة.
 */
import { IDENTITY, OFFICIAL_CHANNEL, createAdReplyContext, getThemeImage } from "../core/theme.js";

async function loadBaileysHelpers() {
  try {
    const mod = await import("@whiskeysockets/baileys");
    return {
      generateWAMessageFromContent: mod.generateWAMessageFromContent,
      prepareWAMessageMedia: mod.prepareWAMessageMedia,
      proto: mod.proto,
    };
  } catch {
    return null;
  }
}

export const quickReplyButton = (displayText, id) => ({
  name: "quick_reply",
  buttonParamsJson: JSON.stringify({ display_text: String(displayText).slice(0, 60), id: String(id) }),
});

export const ctaUrlButton = (displayText, url) => ({
  name: "cta_url",
  // توافق موسّع: webview_interaction + landing_page_url تطلب من الإصدارات الداعمة فتح الرابط
  // داخل متصفح واتساب الداخلي بدل المتصفح الخارجي. المفاتيح الزائدة تُتجاهل بأمان.
  buttonParamsJson: JSON.stringify({
    display_text: String(displayText).slice(0, 60),
    url: String(url),
    merchant_url: String(url),
    landing_page_url: String(url),
    webview_interaction: true,
  }),
});

/**
 * زر «افتح داخل واتساب» — يفتح الصفحة داخل متصفح واتساب الداخلي بدل المتصفح الخارجي.
 * ⚠️ إصلاح «صح دون رد»: اسم الزر `open_webview` مخصص لحسابات WhatsApp Business فقط —
 * عندما يرسله حساب عادي، خوادم واتساب تُسقِط الرسالة كلها بصمت (الـ relay ينجح بلا خطأ
 * فلا يعمل الـ fallback) — وهذا هو سبب استجابة ✅ دون وصول أي رسالة في الألعاب والبنك والمانجا.
 * لذلك يُرسل الزر الآن باسم `cta_url` المقبول من جميع الحسابات، مع مفاتيح
 * webview_interaction + landing_page_url التي تجعل النسخ الحديثة تفتحه داخل واتساب.
 */
export const openWebviewButton = (displayText, url) => ({
  name: "cta_url",
  buttonParamsJson: JSON.stringify({
    display_text: String(displayText).slice(0, 60),
    url: String(url),
    merchant_url: String(url),
    landing_page_url: String(url),
    webview_interaction: true,
  }),
});

/**
 * إخفاء الروابط الموقّعة من نص الرسالة نهائيًا (طلب المستخدم: زر CTA أخضر
 * «زي المانجا» لا رابط خام). أي URL يحمل t=/token=/u=/c= (أو مُرمّزًا %3D)
 * أو أطول من 140 حرفًا يُحذف من النص — مكانه الوحيد buttonParamsJson للزر.
 * الروابط العامة القصيرة (قناة/موقع رسمي) لا تُمس هنا.
 */
export function stripSignedWebUrls(text) {
  return String(text || "")
    .replace(/https?:\/\/[^\s<>"']+/gi, (url) => {
      const signed = /[?&](t|token|u|c)=/i.test(url) || /%3D/i.test(url) && /(^|[?&%])t%3D/i.test(url);
      return signed || (url.length > 140 && url.includes("?")) ? "" : url;
    })
    .replace(/[ \t]+\n/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

export const WEB_CTA_FALLBACK_HINT =
  "> 👇 الفتح يكون من زر CTA الأخضر بالأسفل — إن لم يظهر الزر في نسختك حدّث واتساب ثم أعد إرسال الأمر، وسيصلك الزر بدل الرابط (لا نعرض رابطك الموقّع نصًا حمايةً لحسابك).";

/** نص احتياطي قصير بلا رابط/توكن/رقم: الجسم منظّفًا + إرشاد إعادة المحاولة. */
export function webCtaFallback(body, retryCommand = "") {
  const clean = stripSignedWebUrls(body);
  const hint = retryCommand
    ? `> 👇 الفتح يكون من زر CTA الأخضر — إن لم يظهر الزر في نسختك حدّث واتساب ثم أعد إرسال *${retryCommand}* وسيصلك الزر بدل الرابط (لا نعرض رابطك الموقّع نصًا حمايةً لحسابك).`
    : WEB_CTA_FALLBACK_HINT;
  return clean.includes("زر CTA") ? clean : `${clean}\n${hint}`;
}

export const ctaCopyButton = (displayText, copyCode) => ({
  name: "cta_copy",
  buttonParamsJson: JSON.stringify({
    display_text: String(displayText).slice(0, 60),
    copy_code: String(copyCode),
  }),
});

export const singleSelectButton = (title, sections) => ({
  name: "single_select",
  buttonParamsJson: JSON.stringify({ title: String(title).slice(0, 40), sections }),
});

/* حدود رسائل Native Flow — تجاوزها سبب رئيسي لرفض واتساب عرض البطاقة بصمت */
export const CARD_MAX_TITLE_CHARS = 60;
export const CARD_MAX_FOOTER_CHARS = 60;
export const CARD_MAX_BODY_CHARS = 1024;
export const CARD_MAX_BUTTONS = 10;
export const CARD_MAX_BUTTON_PARAMS_CHARS = 4096;

function truncateForCard(text, max) {
  const s = String(text || "");
  return s.length > max ? `${s.slice(0, max - 1)}…` : s;
}

/**
 * تنقية الأزرار قبل البناء: زر بدون اسم أو بـ buttonParamsJson غير صالح/ضخم
 * يُسقُط واتساب معه البطاقة كاملة — الأفضل حذفه بدل خسارة البطاقة كلها.
 */
export function sanitizeNativeButtons(buttons = []) {
  const out = [];
  for (const b of Array.isArray(buttons) ? buttons : []) {
    if (!b || typeof b.name !== "string" || !b.name.trim()) continue;
    let name = b.name.trim();
    let paramsJson = b.buttonParamsJson;
    if (name === "open_webview") {
      // دفاع إضافي: أي زر open_webview يصل من أي مسار يُحوَّل إلى cta_url
      // (open_webview يُسقِط الرسالة كلها بصمت من حسابات غير Business).
      let p = null;
      try { p = JSON.parse(paramsJson || "{}"); } catch { continue; }
      const u = p?.link?.url || p?.link_url || p?.url || "";
      if (!u || typeof u !== "string") continue;
      name = "cta_url";
      paramsJson = JSON.stringify({
        display_text: String(p.title || p.display_text || "افتح الرابط").slice(0, 60),
        url: u,
        merchant_url: u,
        landing_page_url: u,
        webview_interaction: true,
      });
    }
    if (typeof paramsJson !== "string" || !paramsJson) continue;
    if (paramsJson.length > CARD_MAX_BUTTON_PARAMS_CHARS) continue;
    try { JSON.parse(paramsJson); } catch { continue; }
    out.push({ name, buttonParamsJson: paramsJson });
    if (out.length >= CARD_MAX_BUTTONS) break;
  }
  return out;
}

/**
 * بنية البطاقة الموحّدة: viewOnceMessage ← messageContextInfo (deviceListMetadata v2)
 * ← interactiveMessage. غياب messageContextInfo داخل الرسالة يُسقِط البطاقة
 * بصرياً عند بعض العملاء حتى لو نجح relay — وهذا هو السبب الجذري لـ«صح بدون رد».
 * messageParamsJson فارغة نصاً ("{}" كانت تُشوّه معالجة الأزرار عند بعض الإصدارات).
 */
export function buildInteractiveContent({ title = "", body = "", footer = "", header = { hasMediaAttachment: false }, buttons = [], mentions = [] }) {
  return {
    viewOnceMessage: {
      message: {
        messageContextInfo: {
          deviceListMetadata: {},
          deviceListMetadataVersion: 2,
        },
        interactiveMessage: {
          header,
          body: { text: truncateForCard(body, CARD_MAX_BODY_CHARS) },
          footer: { text: truncateForCard(footer, CARD_MAX_FOOTER_CHARS) },
          nativeFlowMessage: {
            buttons: sanitizeNativeButtons(buttons),
            messageParamsJson: "",
          },
          contextInfo: mentions.length ? { mentionedJid: mentions } : undefined,
        },
      },
    },
  };
}

async function buildMediaHeader(sock, imageBufferOrUrl, helpers) {
  if (!imageBufferOrUrl || !helpers?.prepareWAMessageMedia || typeof sock?.waUploadToServer !== "function") {
    return { hasMediaAttachment: false };
  }
  try {
    const mediaInput = Buffer.isBuffer(imageBufferOrUrl)
      ? { image: imageBufferOrUrl }
      : { image: { url: imageBufferOrUrl } };
    const media = await helpers.prepareWAMessageMedia(mediaInput, { upload: sock.waUploadToServer });
    if (media?.imageMessage) {
      return { imageMessage: media.imageMessage, hasMediaAttachment: true };
    }
  } catch {}
  return { hasMediaAttachment: false };
}

/**
 * إرسال رسالة تفاعلية موحّدة (أزرار سريعة / قائمة أقسام / روابط / نسخ) مع fallback آمن.
 * تصميم «رسالة واحدة»: البطاقة التفاعلية تُرسل منفردة — والنص الاحتياطي لا يُرسل إلا عند فشل البطاقة.
 */
export async function sendInteractiveCard(
  conn,
  jid,
  { title = IDENTITY.botName, body = "", fallbackBody = null, footer = IDENTITY.signature, image = null, buttons = [], mentions = [] },
  quoted = null
) {
  const sock = conn?.sock || conn;
  const useNativeFlow = !["false", "0", "no", "off"].includes(String(process.env.ENABLE_NATIVE_BUTTONS || "true").toLowerCase()); // افتراضيًا مفعّلة: غياب المتغير كان يُسقط البطاقة لنص خام
  const helpers = useNativeFlow ? await loadBaileysHelpers() : null;
  const canNative =
    useNativeFlow &&
    helpers?.generateWAMessageFromContent &&
    typeof sock?.relayMessage === "function" &&
    buttons.length > 0;
  // دفاع مركزي: لا رابط موقّع/توكن في نص البطاقة ولا في الاحتياطي أبدًا،
  // حتى لو مرّره مستدعٍ قديم — الرابط يعيش داخل زر cta_url فقط.
  body = stripSignedWebUrls(body);
  const hasCtaUrl = (buttons || []).some((b) => b?.name === "cta_url");
  if (fallbackBody != null) {
    fallbackBody = hasCtaUrl ? webCtaFallback(fallbackBody) : stripSignedWebUrls(fallbackBody);
  }

  // رسالة واحدة فقط: نُرسل البطاقة التفاعلية أولاً (هي التي تحمل كل شيء:
  // العنوان + المتن + الصورة + الأزرار). النص الاحتياطي يُرسل فقط إذا تعذّر
  // إرسال البطاقة — وليس معها — حتى لا تصلك رسالتان مكررتان لكل أمر.
  if (canNative) {
    try {
      const header = await buildMediaHeader(sock, image, helpers);
      if (title) header.title = truncateForCard(title, CARD_MAX_TITLE_CHARS);

      const content = buildInteractiveContent({
        title,
        body,
        footer: footer || IDENTITY.signature,
        header,
        buttons,
        mentions,
      });

      const msg = helpers.generateWAMessageFromContent(jid, content, {
        userJid: sock.user?.id || sock.authState?.creds?.me?.id,
        quoted: quoted || undefined,
      });
      await sock.relayMessage(jid, msg.message, {
        messageId: msg.key.id,
        additionalNodes: [
          {
            tag: "biz",
            attrs: {},
            content: [
              {
                tag: "interactive",
                attrs: { type: "native_flow", v: "1" },
                content: [{ tag: "native_flow", attrs: { v: "9", name: "mixed" } }],
              },
            ],
          },
        ],
      });
      return msg;
    } catch {}
  }

  // Fallback — رسالة واحدة نصية فقط عند تعذّر البطاقة التفاعلية.
  // بلا رابط خام/توكن أبدًا: إرشاد قصير لتحديث واتساب وإعادة إرسال الأمر.
  try {
    const opts = quoted ? { quoted } : {};
    const fallbackText = fallbackBody ?? (hasCtaUrl ? webCtaFallback(body) : body);
    if (image && Buffer.isBuffer(image) && !canNative) {
      return await conn.sendMessage(jid, { image, caption: fallbackText, mentions }, opts);
    }
    return await conn.sendMessage(jid, { text: fallbackText, mentions }, opts);
  } catch {}
  return null;
}

/**
 * إرسال قائمة متعددة الأقسام (single_select) مع fallback تلقائي.
 */
export async function sendSectionMenu(
  conn,
  jid,
  { title = IDENTITY.botName, body = "", footer = IDENTITY.signature, buttonText = "📂 اختر القسم", sections = [], image = null },
  quoted = null
) {
  const btn = singleSelectButton(buttonText, sections);
  return sendInteractiveCard(conn, jid, { title, body, footer, image, buttons: [btn] }, quoted);
}

/**
 * إرسال بطاقات Carousel قابلة للتمرير الأفقي (حتى 10 بطاقات) مع fallback آمن.
 */
export async function sendCarouselCards(
  conn,
  jid,
  { body = "", footer = IDENTITY.signature, cards = [] },
  quoted = null
) {
  const sock = conn?.sock || conn;
  const useNativeFlow = !["false", "0", "no", "off"].includes(String(process.env.ENABLE_NATIVE_BUTTONS || "true").toLowerCase()); // افتراضيًا مفعّلة: غياب المتغير كان يُسقط البطاقة لنص خام
  const helpers = useNativeFlow ? await loadBaileysHelpers() : null;

  if (useNativeFlow && helpers?.generateWAMessageFromContent && typeof sock?.relayMessage === "function" && cards.length) {
    try {
      const built = [];
      for (const c of cards.slice(0, 10)) {
        const header = await buildMediaHeader(sock, c.image, helpers);
        if (c.title) header.title = String(c.title);
        built.push({
          header,
          body: { text: String(c.body || "") },
          footer: { text: String(c.footer || footer) },
          nativeFlowMessage: { buttons: c.buttons || [] },
        });
      }

      const content = buildInteractiveContent({
        body,
        footer,
        buttons: [],
        mentions: [],
      });
      content.viewOnceMessage.message.interactiveMessage.carouselMessage = { cards: built };
      delete content.viewOnceMessage.message.interactiveMessage.nativeFlowMessage;

      const msg = helpers.generateWAMessageFromContent(jid, content, {
        userJid: sock.user?.id || sock.authState?.creds?.me?.id,
        quoted: quoted || undefined,
      });
      await sock.relayMessage(jid, msg.message, {
        messageId: msg.key.id,
        additionalNodes: [
          {
            tag: "biz",
            attrs: {},
            content: [
              {
                tag: "interactive",
                attrs: { type: "native_flow", v: "1" },
                content: [{ tag: "native_flow", attrs: { v: "9", name: "mixed" } }],
              },
            ],
          },
        ],
      });
      return msg;
    } catch {}
  }

  // إرسال نصي مرتب ومضمون الوصول
  const fallback = [
    body,
    ...cards.map((c, i) => `\n*${i + 1}. ${c.title || ""}*\n${c.body || ""}`),
  ]
    .filter(Boolean)
    .join("\n");
  return conn.sendMessage(jid, { text: fallback }, quoted ? { quoted } : {});
}

/**
 * إرسال ألبوم صور/فيديو بشكل نظيف ومتوافق مع Baileys v7.
 */
export async function sendMediaAlbum(conn, jid, items = [], quoted = null) {
  if (!Array.isArray(items) || !items.length) return null;
  const results = [];
  for (let i = 0; i < items.length; i++) {
    const it = items[i];
    const payload =
      it.type === "video"
        ? { video: it.media, caption: it.caption || undefined, mimetype: "video/mp4" }
        : { image: it.media, caption: it.caption || undefined };
    results.push(await conn.sendMessage(jid, payload, i === 0 && quoted ? { quoted } : {}));
  }
  return results;
}

/**
 * إرسال بطاقة غنية مع صورة مصغّرة ورابط قناة البوت الرسمية (AdReply).
 */
export async function sendRichLinkCard(
  conn,
  jid,
  { text, title = IDENTITY.botName, body = OFFICIAL_CHANNEL?.name || IDENTITY.signature, image = null, bot = null, mentions = [] },
  quoted = null
) {
  const thumb = image || getThemeImage(bot);
  return conn.sendMessage(
    jid,
    {
      text,
      mentions,
      contextInfo: createAdReplyContext(jid, { bot, title, body, img: thumb }),
    },
    { quoted }
  );
}

export default {
  quickReplyButton,
  ctaUrlButton,
  openWebviewButton,
  ctaCopyButton,
  singleSelectButton,
  sanitizeNativeButtons,
  buildInteractiveContent,
  sendInteractiveCard,
  sendSectionMenu,
  sendCarouselCards,
  sendMediaAlbum,
  sendRichLinkCard,
  stripSignedWebUrls,
  webCtaFallback,
};
