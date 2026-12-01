/**
 * 🔴 MUSASHI BOT · modules/games/leaderboard.js
 * .ترتيب_العاب — لوحة نقاط ألعاب الويب (محفوظة في UltraDB) مع أزرار «العب» لكل لعبة
 * تفتح داخل متصفح واتساب الداخلي برابط موقّع، والجوائز مربوطة بالكوكيز بسقف يومي.
 */
import { IDENTITY } from "../../core/theme.js";
import { openWebviewButton, sendInteractiveCard } from "../../lib/interactive.js";
import { WEB_GAMES, getWebScores, gameLink } from "../../lib/gamesWeb.js";
import { sendWebLinkCard } from "../../lib/webLinkCards.js";
import { MENU_BORDER, creditLine } from "../../core/menuStyle.js";
import { normalizeArabic } from "../../core/normalizeArabic.js";

function boardText(chat) {
  const sections = [];
  for (const [key, meta] of Object.entries(WEB_GAMES)) {
    const rows = getWebScores(key, chat, 3);
    if (!rows.length) continue;
    const medals = ["🥇", "🥈", "🥉"];
    sections.push(
      `${meta.icon} *${meta.title}*`,
      ...rows.map((r, i) => {
        const who = r.player.includes("@") ? `@${r.player.split("@")[0]}` : r.name;
        return `> ${medals[i] || "•"} ${who} — *${r.score}*`;
      })
    );
  }
  return sections;
}

const handler = async (m, { conn, bot, text = "" }) => {
  const chat = m.chat;
  const arg = normalizeArabic(String(text || "").trim());
  const playLine = (key) => gameLink(key, chat, m.sender, m.pushName || m.sender.split("@")[0]);

  const selected = arg
    ? Object.keys(WEB_GAMES).find((k) => k === arg || normalizeArabic(WEB_GAMES[k].title).includes(arg))
    : null;

  if (selected) {
    const meta = WEB_GAMES[selected];
    const rows = getWebScores(selected, chat, 10);
    const body = [
      MENU_BORDER,
      `┃⌯${meta.icon}︙ 〘 لوحة نقاط ${meta.title} 〙`,
      MENU_BORDER,
      ...(rows.length
        ? rows.map((r, i) => {
            const who = r.player.includes("@") ? `@${r.player.split("@")[0]}` : r.name;
            return `> ${["🥇", "🥈", "🥉"][i] || `${i + 1}.`} ${who} — *${r.score}* نقطة`;
          })
        : ["> 🕹️ لا توجد نتائج بعد — كن أول لاعب!"]),
      MENU_BORDER,
      `> *${creditLine()}*`,
    ].join("\n");
    try {
      await sendInteractiveCard(
        conn,
        m.chat,
        {
          title: `${meta.icon} ${meta.title}`,
          body,
          footer: IDENTITY.signature,
          buttons: playLine(selected) ? [openWebviewButton("🎮 العب الآن", playLine(selected))] : [],
        },
        m
      );
      if (playLine(selected)) {
        const lbTarget = String(chat || "").endsWith("@g.us") ? m.sender : chat;
        void sendWebLinkCard(conn, lbTarget, selected, playLine(selected), { quoted: lbTarget === chat ? m : null }).catch(() => {});
      }
      return;
    } catch {
      return m.reply(body);
    }
  }

  const sections = boardText(chat);
  const body = [
    MENU_BORDER,
    `┃⌯🏆︙ 〘 ترتيب ألعاب الويب 〙`,
    MENU_BORDER,
    ...(sections.length ? sections : ["> 🕹️ لا توجد نتائج محفوظة بعد — العب وأنت الأول!"]),
    "",
    `> 🍪 الجوائز: نتيجة قياسية جديدة = كوكيز (سقف يومي 300)`,
    `> 🧩 الألعاب: ${Object.values(WEB_GAMES).map((g) => g.title).join(" · ")}`,
    MENU_BORDER,
    `> *${creditLine()}*`,
  ].join("\n");

  const topGames = ["doom", "xo", "snake"];
  try {
    await sendInteractiveCard(
      conn,
      m.chat,
      {
        title: "🏆 ترتيب ألعاب الويب",
        body,
        footer: IDENTITY.signature,
        buttons: topGames.map((key) => (playLine(key) ? openWebviewButton(`🎮 العب ${WEB_GAMES[key].title}`, playLine(key)) : null)).filter(Boolean),
      },
      m
    );
  } catch {
    return m.reply(body);
  }
};

handler.command = ["ترتيب_العاب"];
handler.usage = ["ترتيب_العاب [اسم اللعبة]"];
handler.category = "games";
handler.desc = "لوحة نقاط ألعاب الويب المحفوظة في قاعدة البيانات مع أزرار العب لكل لعبة — الجوائز كوكيز بسقف يومي.";

export default handler;
