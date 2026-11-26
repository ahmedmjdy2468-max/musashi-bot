import { createSticker } from "../../core/utils.js";
import { IDENTITY, getThemeImage, createAdReplyContext } from "../../core/theme.js";

const test = async (m, { conn, bot, args }) => {
  if (!m.quoted) return m.reply("🎨 ~ *يرجى الرد على ملصق لتغيير حقوقه* ~ 🔱");
  
  let [pack, author] = args.join(" ").split("|").map(s => s?.trim());
  
  if (!args.length) {
    return m.reply(`📝 *الاستخدام الصحيح:*\n\n.حقوق اسم الحزمة | اسم المؤلف\n\n*مثال:*\n\`.حقوق ${IDENTITY.shortName} | ${IDENTITY.developerName}\``);
  }
  
  if (!pack) pack = IDENTITY.botName;
  if (author === undefined) author = IDENTITY.developerName;
  
  const q = await m.quoted;
  const buffer = await createSticker(await q.download(), { mime: q.mimetype, pack, author });

  await conn.sendMessage(
    m.chat,
    {
      sticker: buffer,
      contextInfo: createAdReplyContext(m.sender, { bot, img: getThemeImage(bot) })
    },
    { quoted: global.reply_status || m }
  );
};

test.usage = ["حقوق نص | نص"];
test.command = ["حقوق", "سرقة_ملصق", "استيك", "استيكرلي"];
test.category = "sticker";

test.desc = "تغيير حقوق حزمة الملصق";
export default test;
