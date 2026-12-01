import { IDENTITY, getThemeImage } from "../../core/theme.js";
import settingsHandler from "../admin/settings.js";

import { withPrimaryGuard } from "../../core/primaryGuard.js";
const test = async (m, ctx) => {
  const { conn, bot, args = [], text = "" } = ctx || {};
  // حماية مزدوجة: إذا كتب المستخدم معاملات بعد .إيقاف (مثل ".إيقاف الاستقبال") نحوّلها لنظام إيقاف الميزات ولا نوقف البوت أبداً!
  const argText = String(text || args.join(" ") || "").trim();
  if (argText) {
    return settingsHandler(m, { ...ctx, command: "تعطيل", text: argText, args: argText.split(/\s+/) });
  }

  await m.react?.("🔴");
  
  await conn.msgUrl(m.chat, "🛑 جاري إيقاف تشغيل البوت...", { 
    title: IDENTITY.botName,
    body: IDENTITY.signature,
    img: getThemeImage(bot),
    big: false 
  });
  
  setTimeout(() => {
    bot.stop();
  }, 1000); 
};

test.usage = ["ايقاف"];
test.category = "owner";
test.command = ["ايقاف", "ايقاف_تنصيب"];
test.owner = true;
test.noSub = true;
export default withPrimaryGuard(test, "stop");