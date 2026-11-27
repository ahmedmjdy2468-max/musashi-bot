import { IDENTITY, getThemeImage } from "../../core/theme.js";

import { withPrimaryGuard } from "../../core/primaryGuard.js";
const test = async (m, { conn, bot }) => {
  await m.react?.("🟢");
  
  await conn.msgUrl(m.chat, "🔄 جاري إعادة تشغيل البوت...", { 
    title: IDENTITY.botName,
    body: IDENTITY.signature,
    img: getThemeImage(bot),
    big: false 
  });
  
  setTimeout(() => {
    bot.restart();
  }, 1000); 
};

test.usage = ["رستارت"];
test.category = "owner";
test.command = ["رستارت"];
test.owner = true;
test.noSub = true;
export default withPrimaryGuard(test, "restart");