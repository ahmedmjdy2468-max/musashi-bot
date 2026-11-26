import util from "util";
import { SPARK_DIVIDER, plainCreditLine } from "../../core/menuStyle.js";
import { isDeveloper, isPrimaryBotOwner } from "../../core/config.js";
import { recordSecurityEvent } from "../../core/securityLog.js";

const handler = async (m, { text = "", bot }) => {
  const allowed = isDeveloper(m.sender) || isPrimaryBotOwner(m.sender, { bot });
  if (!allowed) {
    recordSecurityEvent({ chatId: m.chat, sender: m.sender, type: "system_command_denied", reason: "eval", action: "block" });
    return m.reply("⛔ أوامر النظام متاحة للمالك الأساسي فقط.");
  }

  if (global.db?.settings?.systemCommandsEnabled !== true) {
    recordSecurityEvent({ chatId: m.chat, sender: m.sender, type: "system_command_disabled", reason: "eval", action: "block" });
    return m.reply("⛔ تنفيذ الكود معطّل افتراضياً. المالك الأساسي يمكنه تفعيله بأمر: *.تشغيل_تنفيذ*");
  }

  const code = String(text || "").trim();

  if (!code) {
    return m.reply(
      `${SPARK_DIVIDER}\n` +
        ` | ⚡ : تقييم كود جافاسكربت مباشرة\n` +
        ` | ⌨️ : .تقييم <كود>\n` +
        ` | ✏️ : مثال: .تقييم 2 + 2\n` +
        `${SPARK_DIVIDER}\n` +
        `> *${plainCreditLine()}*`
    );
  }

    recordSecurityEvent({ chatId: m.chat, sender: m.sender, type: "system_command_exec", reason: code.slice(0, 200), action: "exec" });

await m.react?.("⏳");
  try {
    const AsyncFunction = Object.getPrototypeOf(async function () {}).constructor;
    let result;
    try {
      result = await new AsyncFunction("m", "conn", `"use strict"; return (${code})`)(m, m.conn);
    } catch {
      result = await new AsyncFunction("m", "conn", `"use strict"; ${code}`)(m, m.conn);
    }
    await m.react?.("✅");
    let out = typeof result === "string" ? result : util.inspect(result, { depth: 2, maxArrayLength: 30 });
    out = out.trim() || "undefined";
    if (out.length > 3500) out = out.slice(0, 3500) + "\n…";
    return m.reply(
      `${SPARK_DIVIDER}\n` +
        "```\n" + out + "\n```\n" +
        `> *${plainCreditLine()}*`
    );
  } catch (err) {
    await m.react?.("❌");
    const msg = String(err?.message || err).slice(0, 1500);
    return m.reply(`❌ خطأ في التقييم:\n` + "```\n" + msg + "\n```\n" + `> *${plainCreditLine()}*`);
  }
};

handler.command = ["تقييم", "ايفال", "جافا_سكربت"];
handler.category = "owner";
handler.noSub = true;
handler.usage = ["تقييم <كود>"];
handler.desc = "تقييم وتنفيذ كود جافاسكربت مباشرة (للمطور فقط)";
handler.owner = true;

export default handler;
