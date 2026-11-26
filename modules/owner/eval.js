import util from "util";
import { SPARK_DIVIDER, plainCreditLine } from "../../core/menuStyle.js";

const handler = async (m, { text = "" }) => {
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
handler.usage = ["تقييم <كود>"];
handler.desc = "تقييم وتنفيذ كود جافاسكربت مباشرة (للمطور فقط)";
handler.owner = true;

export default handler;
