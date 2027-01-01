/**
 * 🔱 MUSASHI BOT · modules/search/github.js
 * فحص بيانات أي حساب GitHub مع الصورة الشخصية — منقول من ChisatoBOT.
 */
import axios from "axios";
import { IDENTITY } from "../../core/theme.js";
import { publicArabicFailure } from "../../core/publicCopy.js";

const handler = async (m, { text = "", conn }) => {
  const username = String(text || "").trim().replace(/^@/, "");
  if (!username) {
    return m.reply("🐙 الاستخدام: `.جيت_هاب <اسم المستخدم>`\nمثال: `.جيت_هاب torvalds`");
  }

  try {
    const { data: u } = await axios.get(`https://api.github.com/users/${encodeURIComponent(username)}`, {
      headers: { "User-Agent": "Musashi-Bot" },
      timeout: 12000,
    });

    const joined = u.created_at ? new Date(u.created_at).toLocaleDateString("ar-EG") : "غير معروف";
    const caption = [
      `╭─┈─┈─⟞ 🐙 ملف GitHub ⟝─┈─┈─╮`,
      `┃ 👤 *الاسم:* ${u.name || u.login}`,
      `┃ 🔖 *المعرف:* @${u.login}`,
      u.bio ? `┃ 📝 *النبذة:* ${u.bio}` : null,
      u.location ? `┃ 📍 *الموقع:* ${u.location}` : null,
      u.company ? `┃ 🏢 *الشركة:* ${u.company}` : null,
      `┃ 📦 *المستودعات:* ${u.public_repos ?? 0}`,
      `┃ 👥 *المتابعون:* ${u.followers ?? 0} · *يتابع:* ${u.following ?? 0}`,
      `┃ 📅 *تاريخ الانضمام:* ${joined}`,
      `┃ 🔗 ${u.html_url}`,
      `╰─┈─┈─⟞ ⚔️ ⟝─┈─┈─╯`,
      `> *${IDENTITY.signature}*`,
    ]
      .filter(Boolean)
      .join("\n");

    if (u.avatar_url && conn?.sendMessage) {
      return await conn.sendMessage(m.chat, { image: { url: u.avatar_url }, caption }, { quoted: m });
    }
    return m.reply(caption);
  } catch (err) {
    if (err?.response?.status === 404) {
      return m.reply(`❌ لم يتم العثور على مستخدم GitHub باسم *${username}*.`);
    }
    return m.reply(`❌ تعذّر جلب بيانات الحساب: ${publicArabicFailure(err, "حاول لاحقاً")}`);
  }
};

handler.command = ["جيت_هاب", "جيتهاب", "حساب_جيت_هاب"];
handler.category = "search";
handler.usage = ["جيت_هاب <اسم_المستخدم>"];
handler.desc = "عرض معلومات وصورة أي حساب على GitHub";

export default handler;
