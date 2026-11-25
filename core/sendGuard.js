/**
 * 🔱 MUSASHI BOT — حاجز الإرسال (منع الرد المكرر)
 * ------------------------------------------------------------
 * يلفّ sock.sendMessage فلا يسمح بإرسال **نفس الحمولة** إلى نفس المحادثة
 * أكثر من مرة خلال نافذة زمنية قصيرة.
 *
 * لماذا؟ بعض الإضافات (خاصة المنقولة) تنادي الإرسال مرتين بنفس النص:
 * مرة من m.reply ومرة من sock.sendMessage، أو تعيد المحاولة بعد نجاحها.
 * الحاجز يمنع التكرار الحرفي فقط، ولا يمسّ:
 *   • الرسائل المختلفة (تعليمات ثم نتيجة)
 *   • الوسائط المرسلة مع نص توضيحي
 *   • إرسال ملفّين مختلفين في نفس الأمر
 *
 * لا يسجّل أي محتوى أو مفاتيح — فقط عدّاد للرسائل المحجوبة.
 */

const DEFAULT_WINDOW_MS = 5000;

/** توقيع الحمولة: نص/كابشن/نوع الوسائط — بدون أي بيانات حساسة */
function payloadSignature(payload = {}) {
  const parts = [];

  if (typeof payload.text === "string") parts.push("text:" + payload.text.trim());
  if (typeof payload.caption === "string") parts.push("cap:" + payload.caption.trim());

  for (const key of ["image", "video", "audio", "document", "sticker"]) {
    if (payload[key] === undefined) continue;
    const node = payload[key];
    const ref =
      typeof node === "string"
        ? node
        : node?.url
          ? String(node.url)
          : Buffer.isBuffer(node)
            ? "buf:" + node.length
            : "obj";
    parts.push(key + ":" + ref.slice(0, 200));
  }

  if (payload.react) parts.push("react:" + JSON.stringify(payload.react?.text || ""));
  if (payload.delete) parts.push("delete:" + JSON.stringify(payload.delete?.id || ""));

  return parts.join("|");
}

/**
 * يثبّت الحاجز على عميل موساشي.
 * @param {object} client عميل Client
 * @param {object} options { windowMs, logger }
 * @returns {{ stats: object, uninstall: Function }}
 */
export function installSendGuard(client, { windowMs = DEFAULT_WINDOW_MS, logger = console } = {}) {
  const lastSent = new Map(); // signature -> timestamp
  const stats = { blocked: 0, passed: 0 };

  const sock = client?.sock;
  if (!sock || typeof sock.sendMessage !== "function") {
    logger.warn?.("[MUSASHI] حاجز الإرسال: لا يوجد sock.sendMessage — تم التخطي.");
    return { stats, uninstall: () => {} };
  }
  if (sock.__musashiSendGuard) {
    return sock.__musashiSendGuard;
  }

  const originalSend = sock.sendMessage.bind(sock);

  sock.sendMessage = async function guardedSend(chatId, payload = {}, options = {}) {
    try {
      const signature = `${chatId}::${payloadSignature(payload)}`;
      const now = Date.now();
      const previous = lastSent.get(signature);

      if (previous && now - previous < windowMs) {
        stats.blocked += 1;
        logger.log?.(`[MUSASHI] حاجز الإرسال: منع ردف مكرر (${stats.blocked})`);
        return { key: { id: "suppressed" }, suppressed: true };
      }

      lastSent.set(signature, now);
      stats.passed += 1;

      // تنظيف دوري بسيط
      if (lastSent.size > 400) {
        for (const [sig, ts] of lastSent) {
          if (now - ts > windowMs) lastSent.delete(sig);
        }
      }
    } catch {
      // أي خطأ في الحاجز لا يجب أن يمنع الإرسال
    }

    return originalSend(chatId, payload, options);
  };

  const handle = {
    stats,
    uninstall() {
      try {
        sock.sendMessage = originalSend;
        delete sock.__musashiSendGuard;
      } catch {}
    },
  };

  sock.__musashiSendGuard = handle;
  logger.log?.(`[MUSASHI] حاجز الإرسال مُثبَّت (نافذة ${windowMs}ms)`);
  return handle;
}

export default { installSendGuard };
