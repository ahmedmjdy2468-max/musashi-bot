import { exec } from "child_process";
import { promisify } from "util";
import { SPARK_DIVIDER, plainCreditLine } from "../../core/menuStyle.js";

const execAsync = promisify(exec);

const handler = async (m, { text = "" }) => {
  const cmd = String(text || "").trim();

  if (!cmd) {
    return m.reply(
      `${SPARK_DIVIDER}\n` +
        ` | 🖥️ : تنفيذ أمر ترمينال على الخادم\n` +
        ` | ⌨️ : .شرنق <أمر>\n` +
        ` | ✏️ : مثال: .شرنق node -v\n` +
        `${SPARK_DIVIDER}\n` +
        `> *${plainCreditLine()}*`
    );
  }

  await m.react?.("⏳");
  try {
    const { stdout, stderr } = await execAsync(cmd, {
      timeout: 30000,
      maxBuffer: 1024 * 1024,
      cwd: process.cwd(),
    });
    await m.react?.("✅");
    const out = String(stdout || "").trim() || String(stderr || "").trim() || "تم التنفيذ بدون مخرجات";
    const clipped = out.length > 3500 ? out.slice(0, 3500) + "\n…" : out;
    return m.reply(
      `${SPARK_DIVIDER}\n` +
        ` | 🖥️ : ${cmd.slice(0, 200)}\n` +
        `${SPARK_DIVIDER}\n` +
        "```\n" + clipped + "\n```\n" +
        `> *${plainCreditLine()}*`
    );
  } catch (err) {
    await m.react?.("❌");
    const out = String(err?.stdout || "").trim();
    const errText = String(err?.stderr || err?.message || "").trim();
    const body = (out ? out + "\n" : "") + errText;
    const clipped = body.length > 3500 ? body.slice(0, 3500) + "\n…" : body || "فشل التنفيذ";
    return m.reply(
      `❌ خطأ أثناء التنفيذ:\n` +
        "```\n" + clipped + "\n```\n" +
        `> *${plainCreditLine()}*`
    );
  }
};

handler.command = ["شرنق", "ترمينال", "تنفيذ_امر"];
handler.category = "owner";
handler.usage = ["شرنق <أمر>"];
handler.desc = "تنفيذ أوامر الترمينال على خادم البوت (للمطور فقط)";
handler.owner = true;

export default handler;
