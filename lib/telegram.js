/**
 * 🔱 MUSASHI BOT · lib/telegram.js
 * محوّل تيليجرام رسمي (Telegram Bot API) بدون أي مكتبات خارجية.
 * - معطّل تمامًا بدون TELEGRAM_BOT_TOKEN في بيئة الاستضافة.
 * - التوكن لا يُطبع ولا يُسجَّل أبدًا، ويُقرأ من process.env فقط.
 * - الاستقبال بالاستطلاع الطويل (getUpdates) افتراضيًا؛ لا يحتاج منفذًا عامًا.
 * - أوامر أساسية: /start /help /menu /ping وبالعربي .بينق .القائمة .مساعدة
 */
const API_BASE = "https://api.telegram.org";
const MAX_TEXT = 4096;

export function telegramEnabled(env = process.env) {
  return Boolean(String(env.TELEGRAM_BOT_TOKEN || "").trim());
}

export function createTelegramClient({ env = process.env, fetchImpl = fetch } = {}) {
  const token = String(env.TELEGRAM_BOT_TOKEN || "").trim();
  async function call(method, payload = {}) {
    if (!token) throw Object.assign(new Error("تيليجرام غير مهيأ: TELEGRAM_BOT_TOKEN فارغ"), { status: 503, code: "telegram_not_configured" });
    const res = await fetchImpl(`${API_BASE}/bot${token}/${method}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
      signal: AbortSignal.timeout(35000),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok || data.ok === false) {
      throw Object.assign(new Error(`Telegram ${method} فشل (${res.status})`), { status: 502, code: "telegram_api_error" });
    }
    return data.result;
  }
  return {
    enabled: Boolean(token),
    call,
    getMe: () => call("getMe"),
    sendMessage: (chatId, text, extra = {}) =>
      call("sendMessage", { chat_id: chatId, text: String(text).slice(0, MAX_TEXT), ...extra }),
    getUpdates: (offset, timeout = 25) =>
      call("getUpdates", { offset, timeout, allowed_updates: ["message", "callback_query"] }),
    answerCallbackQuery: (id, text) => call("answerCallbackQuery", { callback_query_id: id, text }),
  };
}

export const TELEGRAM_MENU_TEXT = [
  "🔱 موساشي على تيليجرام",
  "",
  "/ping — فحص السرعة والحالة",
  "/menu — هذه القائمة",
  "/help — المساعدة",
  "",
  "وبالعربي: .بينق · .القائمة · .مساعدة",
].join("\n");

export function telegramCommandOf(text) {
  const t = String(text || "").trim().toLowerCase().replace(/@\w+$/, "");
  if (["/start", "/menu", ".القائمة", "القائمة"].includes(t)) return "menu";
  if (["/help", ".مساعدة", "مساعدة"].includes(t)) return "help";
  if (["/ping", ".بينق", ".بنج", "بينق"].includes(t)) return "ping";
  return null;
}

/** معالجة تحديث واحد؛ تُعيد ما أُرسل أو null إن لم يكن أمرًا معروفًا. */
export async function handleTelegramUpdate(update, { client, startedAt = Date.now(), now = Date.now } = {}) {
  const msg = update?.message;
  const cb = update?.callback_query;
  const chatId = msg?.chat?.id ?? cb?.message?.chat?.id;
  const text = msg?.text ?? cb?.data;
  if (chatId == null || !text) return null;
  const cmd = telegramCommandOf(text);
  if (!cmd) return null;
  if (cb?.id) await client.answerCallbackQuery(cb.id).catch(() => {});
  if (cmd === "ping") {
    const up = Math.max(0, Math.floor((now() - startedAt) / 1000));
    const h = Math.floor(up / 3600), m = Math.floor((up % 3600) / 60), s = up % 60;
    const sent = await client.sendMessage(chatId,
      `⚡ MUSASHI PING\nالحالة: نشط 🟢\nمدة التشغيل: ${h}h ${m}m ${s}s`,
      { reply_markup: { inline_keyboard: [[{ text: "🔄 إعادة فحص السرعة", callback_data: "/ping" }]] } });
    return { cmd, chatId, messageId: sent?.message_id ?? null };
  }
  const sent = await client.sendMessage(chatId, TELEGRAM_MENU_TEXT,
    { reply_markup: { inline_keyboard: [[{ text: "⚡ بينق", callback_data: "/ping" }]] } });
  return { cmd, chatId, messageId: sent?.message_id ?? null };
}

let running = null;
/** بدء الاستطلاع إن وُجد توكن؛ بدونه لا يفعل شيئًا ويعيد {enabled:false}. */
export function startTelegramBot({ env = process.env, fetchImpl = fetch, logger = console } = {}) {
  if (!telegramEnabled(env)) return { enabled: false, stop() {} };
  if (running) return running;
  const client = createTelegramClient({ env, fetchImpl });
  const startedAt = Date.now();
  let stopped = false, offset = 0;
  (async () => {
    try {
      const me = await client.getMe();
      logger.log?.(`[telegram] متصل كـ @${me?.username || "bot"}`);
    } catch { logger.error?.("[telegram] فشل getMe — تحقق من التوكن في الاستضافة"); }
    while (!stopped) {
      try {
        const updates = await client.getUpdates(offset);
        for (const u of updates || []) {
          offset = Math.max(offset, (u.update_id || 0) + 1);
          await handleTelegramUpdate(u, { client, startedAt }).catch(() => {});
        }
      } catch {
        if (!stopped) await new Promise((r) => setTimeout(r, 5000));
      }
    }
  })();
  running = { enabled: true, client, stop() { stopped = true; running = null; } };
  return running;
}
export function telegramStatus(env = process.env) {
  return { enabled: telegramEnabled(env), configured: telegramEnabled(env), running: Boolean(running) };
}
