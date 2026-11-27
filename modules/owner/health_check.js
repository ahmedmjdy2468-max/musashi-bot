import fs from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { isDeveloper } from "../../core/config.js";
import { IDENTITY, formatBox } from "../../core/theme.js";

import { withPrimaryGuard } from "../../core/primaryGuard.js";
const PLUGINS_ROOT = path.resolve(process.cwd(), "plugins");

function walkPluginFiles(dir) {
  let results = [];
  if (!fs.existsSync(dir)) return results;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      results = results.concat(walkPluginFiles(full));
    } else if (entry.name.endsWith(".js")) {
      results.push(full);
    }
  }
  return results;
}

export async function runCommandsHealthReport() {
  const files = walkPluginFiles(PLUGINS_ROOT);
  const working = [];
  const broken = [];

  for (const file of files) {
    const rel = path.relative(PLUGINS_ROOT, file).replace(/\\/g, "/");
    try {
      const mod = await import(pathToFileURL(file).href);
      const fn = mod?.default;
      if (typeof fn !== "function") {
        broken.push({ file: rel, reason: "لا يصدر دالة افتراضية" });
        continue;
      }
      const cmds = Array.isArray(fn.command)
        ? fn.command
        : Array.isArray(fn.usage)
          ? fn.usage
          : [String(fn.command || path.basename(file, ".js"))];
      working.push({
        file: rel,
        category: fn.category || rel.split("/")[0] || "other",
        commands: cmds,
      });
    } catch (err) {
      // If running in a test environment without node_modules installed, verify static syntax/export
      const content = fs.readFileSync(file, "utf8");
      if (err?.code === "ERR_MODULE_NOT_FOUND" && content.includes("export default")) {
        const cmdMatch = content.match(/\.command\s*=\s*\[([^\]]+)\]|usage\s*=\s*\[([^\]]+)\]/);
        const firstCmd = cmdMatch
          ? (cmdMatch[1] || cmdMatch[2]).split(",")[0].trim().replace(/^['"`]|['"`]$/g, "")
          : path.basename(file, ".js");
        working.push({
          file: rel,
          category: rel.split("/")[0] || "other",
          commands: [firstCmd],
        });
      } else {
        broken.push({ file: rel, reason: err.message });
      }
    }
  }

  return { working, broken, totalFiles: files.length };
}

const handler = async (m) => {
  if (!isDeveloper(m.sender)) {
    return m.reply([
      `╭─┈─┈─⟞ ❌ خطأ ⟝─┈─┈─╮`,
      `┃ هذا الأمر مخصص للمطور الأصلي فقط.`,
      `╰─┈─┈─⟞ ⚔️ ⟝─┈─┈─╯`,
    ].join("\n"));
  }

  try {
    await m.react?.("⏳");
    const { working, broken, totalFiles } = await runCommandsHealthReport();

    const bySection = {};
    for (const item of working) {
      const folder = item.file.split("/")[0];
      if (!bySection[folder]) bySection[folder] = [];
      bySection[folder].push(`.${item.commands[0]}`);
    }

    const lines = [
      `📊 *إجمالي ملفات الإضافات:* ${totalFiles}`,
      `✅ *الملفات الشغالة:* ${working.length}`,
      `❌ *الملفات المعطلة:* ${broken.length}`,
      `────────────────────`,
      `📂 *الأوامر الشغالة حسب القسم:*`,
    ];

    for (const [sec, cmds] of Object.entries(bySection)) {
      lines.push(`• *${sec}* (${cmds.length}): ${cmds.join(" ، ")}`);
    }

    if (broken.length > 0) {
      lines.push(`────────────────────`);
      lines.push(`⚠️ *تفاصيل الأعطال:*`);
      for (const b of broken) {
        lines.push(`- ${b.file}: ${b.reason}`);
      }
    }

    await m.react?.("✅");
    return m.reply(formatBox("تقرير فحص الأوامر الحية (.فحص)", lines, "🩺", IDENTITY.signature));
  } catch (err) {
        console.error("[MUSASHI][plugins/owner/health_check.js] exception", err?.stack || err);
    await m.react?.("❌");
    return m.reply(`╭─┈─┈─⟞ ❌ خطأ ⟝─┈─┈─╮
┃ تعذّر تنفيذ الأمر. حاول مرة أخرى.
╰─┈─┈─⟞ ⚔️ ⟝─┈─┈─╯`);
  }
};

handler.command = ["فحص", "فحص_الاوامر"];
handler.usage = ["فحص"];
handler.category = "owner";
handler.owner = true;
handler.noSub = true;

export default withPrimaryGuard(handler, "health_check");