import fs from "fs";
import path from "path";

import { withPrimaryGuard } from "../../core/primaryGuard.js";
const handler = async (m) => {
  try {
    await m.react?.("🧹");
    await m.reply("*🧹╎ جاري تنظيف ملفات الجلسة المؤقتة وملفات tmp...*");

    const sessionDir = path.join(process.cwd(), "session");
    let count = 0;

    if (fs.existsSync(sessionDir)) {
      const files = fs.readdirSync(sessionDir);
      for (const f of files) {
        if (f.startsWith("pre-key-") || f.startsWith("device-list-") || f.startsWith("sender-key-")) {
          try {
            fs.unlinkSync(path.join(sessionDir, f));
            count++;
          } catch {}
        }
      }
    }

    const tmpDir = path.join(process.cwd(), "tmp");
    if (fs.existsSync(tmpDir)) {
      const tmpFiles = fs.readdirSync(tmpDir);
      for (const f of tmpFiles) {
        try {
          fs.unlinkSync(path.join(tmpDir, f));
          count++;
        } catch {}
      }
    }

    await m.react?.("🟢");
    await m.reply(`*🗑️╎ تم تنظيف [ ${count} ] ملف مؤقت بنجاح (مع الحفاظ الكامل على creds.json وقاعدة البيانات).*`);
  } catch (error) {
    console.error("[MUSASHI][plugins/owner/clean.js] exception", error?.stack || error);
    await m.reply(`╭─┈─┈─⟞ ❌ خطأ ⟝─┈─┈─╮
┃ تعذّر تنفيذ الأمر. حاول مرة أخرى.
╰─┈─┈─⟞ ⚔️ ⟝─┈─┈─╯`);
  }
};

handler.command = ["تنظيف"];
handler.category = "owner";
handler.usage = ["تنظيف"];
handler.owner = true;
handler.noSub = true;
handler.desc = "تنظيف ملفات الجلسة المؤقتة وملفات tmp دون المساس بـ creds.json أو قاعدة البيانات";
export default withPrimaryGuard(handler, "clean");