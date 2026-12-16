/**
 * 🔱 MUSASHI BOT · modules/games/leaderboard.js
 * لوحة ترتيب ألعاب المحادثة: يعرض أبطال هذه المحادثة في كل الألعاب أو لعبة محددة (نتائج محفوظة في UltraDB).
 */
import { IDENTITY, formatBox } from "../../core/theme.js";
import {
  GAME_NAMES,
  getChatGameLeaderboard,
  getUserGameSummary,
  peekGamePlays,
  GAME_DAILY_LIMIT,
} from "../../core/gamestats.js";
import { normalizeArabic } from "../../core/normalizeArabic.js";
import { safeUserName } from "../../core/privacy.js";

const MEDALS = ["🥇", "🥈", "🥉"];

function resolveGame(raw) {
  const q = normalizeArabic(String(raw || "").trim());
  if (!q) return null;
  for (const [gid, name] of Object.entries(GAME_NAMES)) {
    if (gid === q || normalizeArabic(gid) === q) return gid;
  }
  for (const [gid, name] of Object.entries(GAME_NAMES)) {
    if (normalizeArabic(name).includes(q)) return gid;
  }
  return null;
}

const handler = async (m, { conn, text = "", prefix = "." }) => {
  const chatId = m.chat;
  const wanted = resolveGame(text);

  if (wanted === null && String(text || "").trim()) {
    return m.reply(
      formatBox(
        "🎮 لعبة غير معروفة",
        [
          "لا توجد لعبة بهذا الاسم في سجل الإحصاءات.",
          "الألعاب المتتبعة: " + Object.values(GAME_NAMES).join(" · "),
          `مثال: *${prefix}ترتيب_الألعاب xo* أو *${prefix}ترتيب_الألعاب* لكل الألعاب.`,
        ]
      )
    );
  }

  const rows = getChatGameLeaderboard(chatId, { gameId: wanted, limit: 10 });
  const scope = wanted ? GAME_NAMES[wanted] : "كل الألعاب";

  if (!rows.length) {
    return m.reply(
      formatBox("🎮 لوحة أبطال الألعاب", [
        `المحادثة: ${scope}`,
        "",
        "لا توجد نتائج محفوظة بعد في هذه المحادثة!",
        "العب أي لعبة (مسابقه، اكس، سلم، شطرنج، لغز...) وسيتسجل فوزك تلقائيًا هنا.",
      ])
    );
  }

  const lines = [`🏆 أبطال ${scope} في هذه المحادثة:`, ""];
  const mentions = []; // خصوصية: لا منشن برقم كامل في الصدارة
  rows.forEach((row, i) => {
    const medal = MEDALS[i] || `▪️ ${i + 1}.`;
    const handle = safeUserName(global.db, row.jid);
    const rate = row.plays > 0 ? Math.round((row.wins / row.plays) * 100) : 0;
    const perGame = wanted
      ? ""
      : ` · الأكثر: ${GAME_NAMES[Object.entries(row.games).sort((a, b) => b[1] - a[1])[0]?.[0]] || "—"}`;
    lines.push(`${medal} ${handle} — 🏆 *${row.wins}* فوز / ${row.plays} جولة (${rate}%)${perGame}`);
  });
  const mySummary = getUserGameSummary(chatId, m.sender).slice(0, 4);
  lines.push(
    "",
    `📌 سجلّك في هذه المحادثة:`,
    ...(mySummary.length
      ? mySummary.map((s) => `• ${s.name}: 🏆 ${s.wins} فوز من ${s.plays}`)
      : ["• لم تلعب هنا بعد — ابدأ بأي لعبة!"]),
    "",
    `🎲 حد الجوائز اليومي لكل لعبة: ${GAME_DAILY_LIMIT} جولة (المتبقي لسؤال وجواب: *${peekGamePlays(m.sender, "quiz").remaining}*)`,
    `> *${IDENTITY.signature}*`
  );

  await conn.sendMessage(chatId, { text: lines.join("\n"), mentions }, { quoted: m });
};

handler.usage = ["ترتيب_الألعاب"];
handler.command = ["ترتيب_الألعاب", "ترتيب_الالعاب"];
handler.category = "games";
handler.desc =
  "يعرض لوحة ترتيب أبطال الألعاب لهذه المحادثة من السجل الدائم (أو لعبة محددة مثل: .ترتيب_الألعاب xo).";
export default handler;
