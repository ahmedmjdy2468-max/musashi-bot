import { getRecentErrors } from "../../core/analytics.js";
import { IDENTITY } from "../../core/theme.js";

import { withPrimaryGuard } from "../../core/primaryGuard.js";
const run = async (m, { bot }) => {
  try {
    let items = [];
    if (typeof bot?.errors === "function") {
      try {
        const fromBot = await bot.errors();
        if (Array.isArray(fromBot)) items.push(...fromBot);
      } catch {}
    }
    const recorded = getRecentErrors(15);
    for (const r of recorded) {
      items.push({
        file: r.file,
        command: r.command,
        error: r.error,
        at: r.at,
      });
    }

    if (!items.length) {
      return m.reply(`✅ *سجل الأخطاء نظيف حالياً!*\nلا توجد أخطاء مسجلة.\n> *${IDENTITY.signature}*`);
    }

    const lines = items.slice(0, 15).map((x, i) => [
      `*${i + 1}.* 📂 الملف: \`${x.file || "runtime"}\``,
      `   🌱 الأمر: \`${x.command || "system"}\``,
      `   ❌ الخطأ: ${String(x.error || "غير محدد").slice(0, 180)}`,
    ].join("\n"));

    return m.reply([
      `╭─┈─┈─⟞ 🛠️ سجل الأخطاء (${items.length}) ⟝─┈─┈─╮`,
      ...lines,
      `╰─┈─┈─⟞ ⚔️ ⟝─┈─┈─╯`,
      `> *${IDENTITY.signature}*`,
    ].join("\n"));
  } catch (err) {
    console.error("[MUSASHI][modules/owner/errors.js]", err?.message || err);
    return m.reply("❌ تعذّر قراءة سجل الأخطاء حالياً.");
  }
};

run.command = ["الايرورات"];
run.usage = ["الايرورات"];
run.category = "owner";
run.owner = true;
run.noSub = true;
run.desc = "عرض آخر الأخطاء المسجلة مع اسم الأمر والملف دون كشف الأسرار";
export default withPrimaryGuard(run, "errors");