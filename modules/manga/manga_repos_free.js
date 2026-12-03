/**
 * 🏪 MUSASHI BOT · modules/manga/manga_repos_free.js
 * أوامر مستودعات موساشي الحرة — إضافي بالكامل (لا يلمس أي أمر قديم):
 * .مستودع / .مستودعات
 *   .مستودع قائمة            → قائمة مستودعاتك الحرة
 *   .مستودع اضافة <رابط>     → فحص المستودع ثم إضافته
 *   .مستودع حذف <رقم|رابط>   → إزالة مستودع من قائمتك
 *   .مستودع فحص <رابط>       → فحص مستودع دون إضافته (الاسم + عدد الأعمال)
 * المستودع الحر = ملف JSON بصيغة موساشي يُستضاف في أي مكان (HTTPS) — قراءة عربية مباشرة
 * بلا مانجادكس ولا قيود تاتشيومي. الروابط هنا ليست موقّعة — مسموح عرضها في المجموعات.
 */
import { MENU_BORDER, creditLine } from "../../core/menuStyle.js";
import {
  listFreeRepos, addFreeRepo, removeFreeRepo, testFreeRepo,
  FREE_REPOS_MAX, FREE_MANGA_MAX,
} from "../../core/mangaFreeRepos.js";

const USAGE = [
  "> 🏪 *مستودعات موساشي الحرة* — أضف أي مستودع مانجا خاص بك",
  "> • `.مستودع قائمة` — عرض مستودعاتك",
  "> • `.مستودع اضافة <رابط>` — فحص ثم إضافة",
  "> • `.مستودع حذف <رقم|رابط>` — إزالة",
  "> • `.مستودع فحص <رابط>` — فحص دون إضافة",
  `> ℹ️ الحد: ${FREE_REPOS_MAX} مستودعات · حتى ${FREE_MANGA_MAX} عمل لكل مستودع`,
].join("\n");

const handler = async (m, { conn, args }) => {
  const argv = (args || []).filter(Boolean);
  const sub = String(argv[0] || "").trim();
  const rest = argv.slice(1).join(" ").trim();
  const jid = m.sender;

  // ── قائمة ──
  if (!sub || /^(?:قائمة|كل|list)$/i.test(sub)) {
    const repos = listFreeRepos(jid);
    if (!repos.length) {
      return m.reply(
        `${MENU_BORDER}\n┃🏪 مستودعاتك الحرة\n${MENU_BORDER}\n` +
        "> لا توجد مستودعات حرة بعد.\n" +
        USAGE +
        `\n\n> *${creditLine()}*`
      );
    }
    const lines = repos.map((r, i) => `> ${i + 1}. 📚 *${r.name}*\n>    ${r.url}`);
    return m.reply(
      `${MENU_BORDER}\n┃🏪 مستودعاتك الحرة (${repos.length}/${FREE_REPOS_MAX})\n${MENU_BORDER}\n` +
      lines.join("\n") +
      `\n\n${USAGE}\n${MENU_BORDER}\n> *${creditLine()}*`
    );
  }

  // ── إضافة ──
  if (/^(?:اضافة|إضافة|أضف|add)$/i.test(sub)) {
    if (!rest) return m.reply("⚠️ اكتب رابط المستودع بعد الأمر:\n> `.مستودع اضافة https://.../repo.json`");
    try { await conn.sendPresenceUpdate?.("composing", m.chat); } catch {}
    const r = await addFreeRepo(jid, rest);
    if (!r.ok) return m.reply(`⛔ فشلت الإضافة:\n> ${r.error}`);
    return m.reply(
      `${MENU_BORDER}\n✅ أُضيف المستودع الحر\n${MENU_BORDER}\n` +
      `> 📚 *${r.repo.name}*\n> ${r.repo.url}` +
      (r.count ? `\n> 📖 عدد الأعمال: ${r.count}` : "") +
      `\n> 🌐 افتح قارئ المانها ← تبويب «📦 مستودعاتي» للقراءة\n${MENU_BORDER}\n> *${creditLine()}*`
    );
  }

  // ── حذف ──
  if (/^(?:حذف|ازالة|إزالة|remove|rm)$/i.test(sub)) {
    const repos = listFreeRepos(jid);
    let ref = rest;
    const num = Number(rest);
    if (Number.isInteger(num) && num >= 1 && num <= repos.length) ref = repos[num - 1].id;
    if (!ref) return m.reply("⚠️ اكتب رقم المستودع من `.مستودع قائمة` أو رابطه.");
    const r = removeFreeRepo(jid, ref);
    if (!r.ok) return m.reply(`⛔ ${r.error}`);
    return m.reply(`🗑️ أُزيل المستودع «${r.removed?.name || ""}» — المتبقي: ${r.repos.length}`);
  }

  // ── فحص ──
  if (/^(?:فحص|اختبار|test)$/i.test(sub)) {
    if (!rest) return m.reply("⚠️ اكتب رابط المستودع بعد الأمر.");
    try { await conn.sendPresenceUpdate?.("composing", m.chat); } catch {}
    const t = await testFreeRepo(rest);
    if (!t.ok) return m.reply(`⛔ فشل الفحص:\n> ${t.error}`);
    return m.reply(
      `${MENU_BORDER}\n✅ المستودع صالح وجاهز\n${MENU_BORDER}\n` +
      `> 📚 *${t.name}*\n> 📖 عدد الأعمال: ${t.count}\n\n> لإضافته: \`.مستودع اضافة ${t.url}\`\n${MENU_BORDER}\n> *${creditLine()}*`
    );
  }

  return m.reply(USAGE);
};

handler.command = ["مستودع", "مستودعات"];
handler.usage = [".مستودع قائمة", ".مستودع اضافة <رابط>", ".مستودع حذف <رقم>", ".مستودع فحص <رابط>"];
handler.category = "manga";
handler.desc = "مستودعات موساشي الحرة: أضف أي مستودع مانجا خاص بك بصيغة JSON بسيطة يُستضاف في أي مكان، واقرأ أعمالك العربية مباشرة بلا مانجادكس.";
export default handler;
