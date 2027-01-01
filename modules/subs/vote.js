/**
 * 🔴 MUSASHI BOT · modules/subs/vote.js
 * .تصويت — ينشئ استفتاء (Poll) حقيقيًا في الدردشة:
 *   .تصويت السؤال | خيار1 | خيار2 | خيار3
 * يصل حتى 12 خيارًا، ويصلح في الجروب والخاص، ومن أي بوت أساسي أو فرعي.
 */
import { MENU_BORDER, creditLine } from "../../core/menuStyle.js";
import { publicArabicFailure } from "../../core/publicCopy.js";

const MAX_OPTIONS = 12;

const usageBox = (cmd) => [
  MENU_BORDER,
  "> ┃ ⌯🗳️︙ *صـنـع سـتـفـتـاء*",
  `> ┃ ⌯✎︙ \`.${cmd} السؤال | خيار1 | خيار2 | خيار3\``,
  "> ┃ ⌯💡︙ افصل بين الخيارات بعلامة |",
  "> *𝐌𝐔𝐒𝐀𝐒𝐇𝐈 𝐁𝐎𝐓*",
  MENU_BORDER,
  `> ${creditLine()}`,
].join("\n");

const run = async (m, { conn, text = "", command }) => {
  if (!text.trim()) return m.reply(usageBox(command));

  const parts = text.split("|").map((s) => s.trim()).filter(Boolean);
  if (parts.length < 3) {
    return m.reply("⚠️ تحتاج سؤالًا وخيارين على الأقل:\n`.تصويت السؤال | خيار1 | خيار2 | خيار3`");
  }

  const [name, ...options] = parts;
  const values = options.slice(0, MAX_OPTIONS);

  try {
    await conn.sendMessage(m.chat, {
      poll: {
        name: name.slice(0, 255),
        values: values.map((v) => v.slice(0, 100)),
        selectableCount: 1,
      },
    }, { quoted: m });
  } catch (err) {
    return m.reply(`❌ تعذّر إنشاء الاستفتاء: ${publicArabicFailure(err, "حاول مرة أخرى")}`);
  }
};

run.command = ["تصويت"];
run.usage = ["تصويت"];
run.category = "sub";
run.desc = "ينشئ استفتاء (تصويت) حقيقيًا في الدردشة — اكتب: .تصويت السؤال | خيار1 | خيار2 | خيار3";
export default run;
