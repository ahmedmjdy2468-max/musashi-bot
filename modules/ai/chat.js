import os from "os";
import { askAiWithFallback } from "../../lib/apiHelper.js";
import { IDENTITY } from "../../core/theme.js";
import { MENU_BORDER, creditLine } from "../../core/menuStyle.js";
import { addToMemory, buildContext, checkAiRateLimit } from "../../lib/aiMemory.js";
import { getSmartErrorMessage } from "./assistant.js";

function formatUptime() {
  const up = process.uptime();
  const days = Math.floor(up / 86400);
  const hours = Math.floor((up % 86400) / 3600);
  const mins = Math.floor((up % 3600) / 60);
  return days > 0 ? `${days} \u064a\u0648\u0645 ${hours} \u0633\u0627\u0639\u0629` : `${hours} \u0633\u0627\u0639\u0629 ${mins} \u062f\u0642\u064a\u0642\u0629`;
}

function botInfoCard() {
  const ram = (process.memoryUsage().rss / 1024 / 1024).toFixed(0);
  return [
    MENU_BORDER,
    `> \u2503 \u232f\u2139\ufe19 *${IDENTITY.officialBotName || IDENTITY.botName}*`,
    `> \u2503 \u232f\ud83c\udff7\ufe19 \u0627\u0644\u0625\u0635\u062f\u0627\u0631: *5.0.0*`,
    `> \u2503 \u232f\u23f1\ufe19 \u064a\u0639\u0645\u0644 \u0645\u0646\u0630: *${formatUptime()}*`,
    `> \u2503 \u232f\ud83e\udde0\ufe19 \u0627\u0644\u0630\u0627\u0643\u0631\u0629: *${ram} MB*`,
    `> \u2503 \u232f\ud83d\udcbb\ufe19 Node *${process.version}* \u2022 ${os.platform()}`,
    `> \u2503 \u232f\ud83d\udc51\ufe19 \u0627\u0644\u0645\u0637\u0648\u0631: *AHMED MAGDI*`,
    `> \u2503 \u232f\ud83d\udca1\ufe19 \u0634\u0627\u062a \u0630\u0643\u064a: \u0627\u0643\u062a\u0628 \`.\u0628\u0648\u062a \u0633\u0624\u0627\u0644\u0643\``,
    `> *\ud835\udc0c\ud835\udc14\ud835\udc12\ud835\udc00\ud835\udc12\ud835\udc07\ud835\udc08 \ud835\udc01\ud835\udc0e\ud835\udc13*`,
    MENU_BORDER,
    `> ${creditLine()}`,
  ].join("\n");
}

const handler = async (m, { text }) => {
  if (!text) return m.reply(botInfoCard());

  const rate = checkAiRateLimit({
    userId: m.sender,
    chatId: m.chat,
    isGroup: Boolean(m.isGroup),
    isOwner: Boolean(m.isOwner),
    msgId: m?.key?.id || m?.id || "",
  });
  if (!rate.allowed) {
    if (rate.duplicate) return;
    return m.reply(rate.reason);
  }
  try {
    await m.react?.("⏳");

    const senderId = m.sender || "";
    addToMemory(senderId, "user", text.trim());

    const context = buildContext(senderId, 6);
    const fullPrompt = context
        ? `سياق المحادثة السابقة:\n${context}\n\nسؤال المستخدم الحالي: ${text.trim()}`
        : text.trim();

    const res = await askAiWithFallback(fullPrompt);
    addToMemory(senderId, "assistant", res);

    await m.reply(res);
    await m.react?.("✅");
  } catch (err) {
        console.error("[MUSASHI][plugins/ai/chat.js] exception", err?.stack || err);
    await m.react?.("❌");
    return m.reply(/[\u0600-\u06FF]/.test(String(err?.message || "")) ? err.message :
      "❌ تعذّر الوصول إلى المساعد موساشي من خادم الاستضافة — افحص اتصال الخادم بالإنترنت، وإن كانت الاستضافة تتطلب بروكسي فاضبط HTTPS_PROXY في ملف البيئة (.env) ثم أعد التشغيل.");
  }
};

handler.usage = ["بوت"];
handler.category = "ai";
handler.command = ["بوت"];


handler.desc = "محادثة مع المساعد موساشي";
export default handler;