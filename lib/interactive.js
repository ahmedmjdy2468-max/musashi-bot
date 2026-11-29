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
  buttonParamsJson: JSON.stringify({
    display_text: String(displayText).slice(0, 60),
    url: String(url),
    merchant_url: String(url),
  }),
});

/**
 * زر «فتح داخل واتساب» — Native Flow open_webview مع in_app_webview: true
 * لفتح الصفحة داخل متصفح واتساب الداخلي بدل المتصفح الخارجي.
 * الاسم يُمرَّر كنص حر عبر nativeFlowMessage، لذا لا يتطلب حقولاً معرَّفة في Baileys rc14؛
 * سلوك الفتح الداخلي يعتمد على إصدار واتساب لدى المستقبِل (قد يفتح خارجياً في إصدارات قديمة).
 */
export const openWebviewButton = (displayText, url) => ({
  name: "open_webview",
  buttonParamsJson: JSON.stringify({
    title: String(displayText).slice(0, 60),
    link: { in_app_webview: true, url: String(url) },
  }),
});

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
 */
export async function sendInteractiveCard(
  conn,
  jid,
  { title = IDENTITY.botName, body = "", footer = IDENTITY.signature, image = null, buttons = [], mentions = [] },
  quoted = null
) {
  const sock = conn?.sock || conn;
  const useNativeFlow = process.env.ENABLE_NATIVE_BUTTONS === "true";
  const helpers = useNativeFlow ? await loadBaileysHelpers() : null;

  let baseSent = null;
  try {
    const opts = quoted ? { quoted } : {};
    if (image && Buffer.isBuffer(image)) {
      baseSent = await conn.sendMessage(jid, { image, caption: body, mentions }, opts);
    } else {
      baseSent = await conn.sendMessage(jid, { text: body, mentions }, opts);
    }
  } catch {}

  if (useNativeFlow && helpers?.generateWAMessageFromContent && typeof sock?.relayMessage === "function" && buttons.length) {
    try {
      const header = await buildMediaHeader(sock, image, helpers);
      if (title) header.title = String(title);

      const content = {
        viewOnceMessage: {
          message: {
            interactiveMessage: {
              header,
              body: { text: String(body || "") },
              footer: { text: String(footer || IDENTITY.signature) },
              nativeFlowMessage: {
                buttons,
                messageParamsJson: JSON.stringify({}),
              },
              contextInfo: mentions.length ? { mentionedJid: mentions } : undefined,
            },
          },
        },
      };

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

  return baseSent;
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
  const useNativeFlow = process.env.ENABLE_NATIVE_BUTTONS === "true";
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

      const content = {
        viewOnceMessage: {
          message: {
            interactiveMessage: {
              body: { text: String(body) },
              footer: { text: String(footer) },
              header: { hasMediaAttachment: false },
              carouselMessage: { cards: built },
            },
          },
        },
      };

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
  sendInteractiveCard,
  sendSectionMenu,
  sendCarouselCards,
  sendMediaAlbum,
  sendRichLinkCard,
};
