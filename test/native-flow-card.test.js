/**
 * 🔴 MUSASHI BOT · test/native-flow-card.test.js
 * التحقيق الجذري في رفض واتساب عرض بطاقة Native Flow رغم نجاح relay:
 * - بنية messageContextInfo (deviceListMetadata v2) داخل viewOnceMessage إلزامية —
 *   غيابها يجعل بعض عملاء واتساب يُسقِطون البطاقة بصرياً.
 * - messageParamsJson يجب أن تكون نصاً فارغاً ("" بدل "{}").
 * - الأزرار الفاسدة (اسم مفقود / JSON غير صالح / params ضخمة) تُسقِط البطاقة كلها — تُنقّى.
 * - حدود الحجم: عنوان 60 / تذييل 60 / متن 1024 حرفاً كحد أقصى.
 * - تصميم «رسالة واحدة»: البطاقة التفاعلية تُرسل منفردة — والنص الاحتياطي فقط عند فشل relay.
 */
import test from "node:test";
import assert from "node:assert/strict";

process.env.WEB_SECRET ||= "musashi-test-secret-0123456789";
process.env.ENABLE_NATIVE_BUTTONS = "true";

import {
  quickReplyButton,
  ctaUrlButton,
  sanitizeNativeButtons,
  buildInteractiveContent,
  sendInteractiveCard,
  sendCarouselCards,
  CARD_MAX_BODY_CHARS,
  CARD_MAX_BUTTONS,
  CARD_MAX_BUTTON_PARAMS_CHARS,
} from "../lib/interactive.js";

// بلا Baileys مثبّتة (نسخة معزولة بلا node_modules) لا يمكن بناء رسالة Native
// Flow أصلًا، والسلوك الصحيح الموثق هو fallback نصي مرئي نظيف (انظر CTA2 في
// test/cta-buttons.test.js). التأكيدات الكاملة للبطاقة تبقى كما هي عند حضورها.
const HAS_BAILEYS = await import("@whiskeysockets/baileys")
  .then((mod) => typeof mod.generateWAMessageFromContent === "function")
  .catch(() => false);

test("NF1) buildInteractiveContent: messageContextInfo + messageParamsJson فارغة (الإصلاح الجذري)", () => {
  const btn = quickReplyButton("القائمة", ".اوامر");
  const content = buildInteractiveContent({
    title: "بنك MUSASHI",
    body: "اختر عملية",
    footer: "التوقيع",
    buttons: [btn],
    mentions: ["966500000001@s.whatsapp.net"],
  });

  const inner = content.viewOnceMessage?.message;
  assert.ok(inner, "بنية viewOnceMessage.message مفقودة");
  assert.equal(inner.messageContextInfo?.deviceListMetadataVersion, 2, "messageContextInfo.deviceListMetadataVersion مفقودة — سبب رفض العرض");
  assert.ok(typeof inner.messageContextInfo?.deviceListMetadata === "object");

  const card = inner.interactiveMessage;
  assert.equal(card.nativeFlowMessage?.messageParamsJson, "", 'messageParamsJson يجب أن تكون "" لا "{}"');
  assert.equal(card.nativeFlowMessage?.buttons?.length, 1);
  assert.equal(card.body?.text, "اختر عملية");
  assert.deepEqual(card.contextInfo?.mentionedJid, ["966500000001@s.whatsapp.net"]);
});

test("NF2) sanitizeNativeButtons: يُسقِط الأزرار الفاسدة ويحدّ العدد وطول الـ params", () => {
  const good = quickReplyButton("صحيح", "ok");
  const broken = [
    null,
    { name: "", buttonParamsJson: "{}" },
    { name: "quick_reply", buttonParamsJson: "ليس-جيسون" },
    { name: "quick_reply", buttonParamsJson: JSON.stringify({ x: "y".repeat(CARD_MAX_BUTTON_PARAMS_CHARS + 10) }) },
    { name: "quick_reply" },
    { buttonParamsJson: "{}" },
  ];
  const out = sanitizeNativeButtons([...broken, good]);
  assert.equal(out.length, 1, "الأزرار الفاسدة يجب أن تُحذف لا أن تُسقِط البطاقة كلها");
  assert.deepEqual(out[0], good);

  const many = Array.from({ length: 25 }, (_, i) => quickReplyButton(`زر ${i}`, `id-${i}`));
  assert.equal(sanitizeNativeButtons(many).length, CARD_MAX_BUTTONS, "تجاوز الحد الأقصى للأزرار يجعل واتساب يرفض البطاقة");
});

test("NF3) حدود الحجم: متن البطاقة يُقتطع عند 1024 حرفاً", () => {
  const long = "ا".repeat(3000);
  const content = buildInteractiveContent({ body: long, buttons: [quickReplyButton("قائمة", ".اوامر")] });
  const text = content.viewOnceMessage.message.interactiveMessage.body.text;
  assert.ok(text.length <= CARD_MAX_BODY_CHARS, "متن أطول من الحد يُسقِط البطاقة عند بعض العملاء");
  assert.ok(text.endsWith("…"));
});

function makeConn({ relayThrows = false } = {}) {
  const conn = {
    sent: [],
    relayed: [],
    sendMessage: async (chat, payload) => {
      conn.sent.push({ chat, payload });
      return { key: { id: `m${conn.sent.length}` } };
    },
    relayMessage: async (jid, message, opts) => {
      if (relayThrows) throw new Error("relay down");
      conn.relayed.push({ jid, message, opts });
      return { key: { id: `r${conn.relayed.length}` } };
    },
    user: { id: "966500000000@s.whatsapp.net" },
  };
  return conn;
}

test("NF4) sendInteractiveCard: رسالة واحدة فقط — بطاقة Native بلا نص مكرر", async () => {
  const conn = makeConn();
  await sendInteractiveCard(conn, "966500000002@s.whatsapp.net", {
    body: "بطاقة اختبار",
    buttons: [quickReplyButton("القائمة", ".اوامر")],
  });

  if (!HAS_BAILEYS) {
    assert.equal(conn.relayed.length, 0, "بلا Baileys لا relay");
    assert.equal(conn.sent.length, 1, "fallback نصي واحد مرئي");
    assert.match(JSON.stringify(conn.sent), /بطاقة اختبار/u);
    return;
  }
  assert.equal(conn.relayed.length, 1, "بطاقة Native لم تُرسَل");
  assert.equal(conn.sent.length, 0, "لا يجوز إرسال رسالة نصية مكررة مع البطاقة — الأمر الواحد = رسالة واحدة");
  const dumped = JSON.stringify(conn.relayed[0].message);
  assert.match(dumped, /"deviceListMetadataVersion":2/, "البطاقة المُرسَلة بلا messageContextInfo — قد تُسقَط بصرياً");
  assert.match(dumped, /"messageParamsJson":""/, "messageParamsJson فارغة مطلوبة");
  // نص البطاقة يحمل كل المحتوى — لا حاجة لرسالة نصية إضافية
  assert.match(dumped, /بطاقة اختبار/u);
});

test("NF5) حتى لو انهار relay تماماً: النص المرئي وصل (لا ✅ بدون رد)", async () => {
  const conn = makeConn({ relayThrows: true });
  await sendInteractiveCard(conn, "966500000002@s.whatsapp.net", {
    body: "بطاقة تسقط",
    buttons: [quickReplyButton("القائمة", ".اوامر")],
  });
  assert.equal(conn.relayed.length, 0);
  assert.ok(conn.sent.length >= 1);
  assert.match(JSON.stringify(conn.sent), /بطاقة تسقط/u);
});

test("NF6) sendCarouselCards: نفس messageContextInfo داخل الـ carousel", async () => {
  const conn = makeConn();
  await sendCarouselCards(conn, "966500000002@s.whatsapp.net", {
    body: "أفضل الأنمي",
    cards: [{ title: "ناروتو", body: "تقييم 9.0" }],
  });
  if (!HAS_BAILEYS) {
    assert.equal(conn.relayed.length, 0, "بلا Baileys لا relay");
    assert.equal(conn.sent.length, 1, "fallback نصي واحد مرئي");
    assert.match(JSON.stringify(conn.sent), /ناروتو/u);
    return;
  }
  assert.equal(conn.relayed.length, 1);
  const dumped = JSON.stringify(conn.relayed[0].message);
  assert.match(dumped, /carouselMessage/u);
  assert.match(dumped, /"deviceListMetadataVersion":2/, "carousel بلا messageContextInfo يُسقَط عند بعض العملاء");
});
