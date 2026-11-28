import { withPrimaryGuard } from "../../core/primaryGuard.js";
const run = async (m, { args, conn, bot }) => {
  const sub = global.subBots;
  if (!sub) return m.reply([
      `╭─┈─┈─⟞ ❌ خطأ ⟝─┈─┈─╮`,
      `┃ نظام البوتات الفرعية غير متاح`,
      `╰─┈─┈─⟞ ⚔️ ⟝─┈─┈─╯`,
    ].join("\n"));

  if (!args[0]) {
    return m.reply(`📝 حذف بوت\n\nمثال:\n${bot.config.prefix[0]}حذف_بوت 1\n${bot.config.prefix[0]}حذف_بوت 201234567890`);
  }

  const input = args[0];
  let deleted = false;

  if (/^\d+$/.test(input) && input.length <= 2) {
    const idx = parseInt(input) 
    try {
      await sub.removeByIndex(idx);
      deleted = true;
    } catch (e) {
        console.error("[MUSASHI][plugins/subs/delete.js] exception", e?.stack || e);
      return m.reply(`╭─┈─┈─⟞ ❌ خطأ ⟝─┈─┈─╮
┃ تعذّر تنفيذ الأمر. حاول مرة أخرى.
╰─┈─┈─⟞ ⚔️ ⟝─┈─┈─╯`);
    }
  } 
  else if (/^\d+$/.test(input)) {
    deleted = await sub.removeByPhone(input);
    if (!deleted) return m.reply([
      `╭─┈─┈─⟞ ❌ خطأ ⟝─┈─┈─╮`,
      `┃ لا يوجد بوت بالرقم ${input}`,
      `╰─┈─┈─⟞ ⚔️ ⟝─┈─┈─╯`,
    ].join("\n"));
  }

  if (deleted) {
    await m.reply(`✅ تم حذف البوت بنجاح`);
  }
};

run.command = ["حذف_بوت"];
run.usage =  ["حذف_بوت"];
run.category = "sub";
run.noSub = true;
run.owner = true;

export default withPrimaryGuard(run, "delete");