import os from "os";
import { readFileSync } from "fs";
import { fileURLToPath } from "url";
import { dirname, join } from "path";
import { IDENTITY } from "../../core/theme.js";
import { SPARK_DIVIDER, plainCreditLine } from "../../core/menuStyle.js";

let pkgVersion = "5.0.0";
try {
  const here = dirname(fileURLToPath(import.meta.url));
  pkgVersion = JSON.parse(readFileSync(join(here, "..", "..", "package.json"), "utf8")).version || pkgVersion;
} catch {}

const handler = async (m) => {
  const uptime = process.uptime();
  const days = Math.floor(uptime / 86400);
  const hours = Math.floor((uptime % 86400) / 3600);
  const mins = Math.floor((uptime % 3600) / 60);
  const uptimeStr = days > 0 ? `${days} يوم ${hours} ساعة` : `${hours} ساعة ${mins} دقيقة`;

  return m.reply(
    `${SPARK_DIVIDER}\n` +
      ` | 🗡️ : ${IDENTITY.officialBotName}\n` +
      ` | 🏷️ : النسخة ${pkgVersion}\n` +
      ` | ⏱️ : يعمل منذ ${uptimeStr}\n` +
      ` | 🟩 : Node ${process.version}\n` +
      ` | 💻 : ${os.platform()} (${os.arch()})\n` +
      ` | 👑 : المطوّر ${IDENTITY.developerName}\n` +
      `${SPARK_DIVIDER}\n` +
      `> *${plainCreditLine()}*`
  );
};

handler.command = ["نسخه_البوت", "النسخه", "نسخة_البوت", "الإصدار"];
handler.category = "system";
handler.usage = ["نسخه_البوت"];
handler.desc = "عرض نسخة البوت ومدة التشغيل";

export default handler;
