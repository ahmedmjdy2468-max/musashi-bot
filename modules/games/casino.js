/**
 * 🎰 MUSASHI BOT · modules/games/casino.js
 * أوامر الكازينو داخل المحادثة — نفس دوال الويب حرفياً (core/casino.js):
 * - .روليت <مبلغ> <نوع> [قيمة]  ← لفّة روليت (احمر/اسود/زوجي/فردي/رقم 0-36)
 * - .روليت                      ← بطاقة الكازينو (قواعد + رابط الويب)
 * - .الغام <مبلغ>               ← بدء جولة ألغام (5×5، 3 ألغام)
 * - .الغام فك <1-25>            ← كشف خانة (لغم = خسارة، آمن = مضاعف أعلى)
 * - .الغام سحب                  ← سحب الرهان×المضاعف وإغلاق الجولة
 * ملاحظة: «سحب» و«كشف» كأوامر علوية مأخوذتان (غاتشا/peek) — لذلك هي subcommands داخل .الغام.
 * في المجموعات: روابط الويب في الخاص فقط + إشعار نصي بلا روابط (نمط بوابات الأسلحة/البنك).
 */
import { IDENTITY } from "../../core/theme.js";
import { openWebviewButton, ctaUrlButton, sendInteractiveCard } from "../../lib/interactive.js";
import { casinoLink } from "../../lib/gamesWeb.js";
import { sendWebLinkCard } from "../../lib/webLinkCards.js";
import { ensureBankAccount } from "../../lib/bankWeb.js";
import {
  rouletteSpinShared,
  parseRouletteBet,
  minesStartShared,
  minesRevealShared,
  minesCashoutShared,
  getMinesState,
  checkCasinoRate,
  CASINO_MIN_BET,
  CASINO_MAX_BET,
  MINES_SIZE,
  MINES_SAFE,
} from "../../core/casino.js";
import { MENU_BORDER, creditLine } from "../../core/menuStyle.js";

/** تطويع عربي خفيف لأوامر فرعية (فك/سحب/كشف). */
function normWord(s) {
  return String(s || "").trim()
    .replace(/[ًٌٍَُِّْ]/g, "")
    .replace(/[أإآ]/g, "ا")
    .replace(/ة/g, "ه")
    .toLowerCase();
}

function rateBlocked() {
  return "⏳ لفّات كثيرة في دقيقة واحدة — خذ نفساً وعُد بعد لحظات.";
}

function footer(user, res) {
  return `> 👛 المحفظة: *${res.remainingCookies}* كوكيز · 🏦 البنك: *${res.remainingBank}* كوكيز`;
}

function rouletteCard(m, conn, isGroup) {
  const acc = ensureBankAccount(m.sender);
  const user = global.db?.users?.[m.sender] || {};
  const url = casinoLink("roulette", m.chat, m.sender, m.pushName || m.sender.split("@")[0]);
  const body = [
    MENU_BORDER,
    "┃🎰 ❄️ 【 مركز الكازينو — روليت 】",
    MENU_BORDER,
    `> 🎯 *الرهانات:* احمر · اسود · زوجي · فردي (×2) · رقم محدد (×36)`,
    `> 💰 *الحدود:* من ${CASINO_MIN_BET} إلى ${CASINO_MAX_BET} كوكيز`,
    `> 👛 *المحفظة:* ${Number(user.cookies || 0)} · 🏦 *البنك:* ${Number(acc?.balance || 0)}`,
    "",
    `> 📌 الصيغة: *.روليت <مبلغ> <نوع>* — مثال: *.روليت 500 احمر* أو *.روليت 500 رقم 7*`,
    url ? "> ♾️ الرابط مفتوح دائماً — لا تنتهي صلاحيته" : "> ⚙️ خدمة ويب غير مهيأة — اطلب من المالك ضبط GAMES_URL (HTTPS عام)",
    MENU_BORDER,
    `> *${creditLine()}*`,
  ].join("\n");
  const bodyWithLink = url ? `${body}\n> 🔗 ${url}` : body;
  const targetJid = isGroup ? m.sender : m.chat;
  if (url) void sendWebLinkCard(conn, targetJid, "roulette", url, { quoted: isGroup ? null : m }).catch(() => {});
  try {
    return sendInteractiveCard(
      conn,
      targetJid,
      {
        title: "🎰 روليت MUSASHI",
        body: bodyWithLink,
        footer: IDENTITY.signature,
        buttons: [
          ...(url ? [openWebviewButton("🎰 افتح الروليت", url)] : []),
          ...(url ? [ctaUrlButton("🌐 فتح في المتصفح", url)] : []),
        ],
      },
      isGroup ? null : m
    );
  } catch {
    if (!isGroup) return m.reply(body);
    return conn.sendMessage(m.sender, { text: body }).catch(() => {});
  }
}

function minesCard(m, conn, isGroup) {
  const acc = ensureBankAccount(m.sender);
  const user = global.db?.users?.[m.sender] || {};
  const state = getMinesState(m.sender);
  const url = casinoLink("mines", m.chat, m.sender, m.pushName || m.sender.split("@")[0]);
  const liveLine = state.active
    ? `> ⛏️ *جولة نشطة:* رهان ${state.bet} · مضاعف ×${state.multiplier} · لو سحبت الآن تأخذ *${state.potentialPayout}* كوكيز`
    : "> ⛏️ لا توجد جولة نشطة — ابدأ بـ *.الغام <مبلغ>*";
  const body = [
    MENU_BORDER,
    "┃💣 ❄️ 【 مركز الكازينو — ألغام 】",
    MENU_BORDER,
    liveLine,
    `> 🕸️ *الشبكة:* ${MINES_SIZE} خانة (5×5) · 3 ألغام مخبأة · ${MINES_SAFE} خانة آمنة`,
    `> 📈 كل خانة آمنة ترفع المضاعف ×1.18 — إكمال ${MINES_SAFE} خانة = سحب تلقائي بأقصى مضاعف`,
    `> 👛 *المحفظة:* ${Number(user.cookies || 0)} · 🏦 *البنك:* ${Number(acc?.balance || 0)}`,
    "",
    `> 📌 الصيغ:`,
    `> 　.الغام <مبلغ> — بدء جولة`,
    `> 　.الغام فك <1-${MINES_SIZE}> — كشف خانة`,
    `> 　.الغام سحب — سحب أرباحك وإغلاق الجولة`,
    url ? "> ♾️ الرابط مفتوح دائماً — لا تنتهي صلاحيته" : "> ⚙️ خدمة ويب غير مهيأة — اطلب من المالك ضبط GAMES_URL (HTTPS عام)",
    MENU_BORDER,
    `> *${creditLine()}*`,
  ].join("\n");
  const bodyWithLink = url ? `${body}\n> 🔗 ${url}` : body;
  const targetJid = isGroup ? m.sender : m.chat;
  if (url) void sendWebLinkCard(conn, targetJid, "mines", url, { quoted: isGroup ? null : m }).catch(() => {});
  try {
    return sendInteractiveCard(
      conn,
      targetJid,
      {
        title: "💣 ألغام MUSASHI",
        body: bodyWithLink,
        footer: IDENTITY.signature,
        buttons: [
          ...(url ? [openWebviewButton("💣 افتح الألغام", url)] : []),
          ...(url ? [ctaUrlButton("🌐 فتح في المتصفح", url)] : []),
        ],
      },
      isGroup ? null : m
    );
  } catch {
    if (!isGroup) return m.reply(body);
    return conn.sendMessage(m.sender, { text: body }).catch(() => {});
  }
}

const handler = async (m, { command, text = "", conn }) => {
  const isGroup = String(m.chat || "").endsWith("@g.us");

  /* ═══════════ روليت ═══════════ */
  if (command === "روليت") {
    const raw = String(text || "").trim();
    if (!raw) {
      await rouletteCard(m, conn, isGroup);
      if (isGroup) return m.reply("🎰 أرسلت لك بطاقة الروليت في الخاص — العب من هناك أو اكتب *.روليت <مبلغ> <نوع>* هنا.");
      return;
    }
    const tokens = raw.split(/\s+/);
    const amountRaw = tokens.shift();
    const bet = parseRouletteBet(tokens.join(" "));
    if (!bet.ok) return m.reply(bet.error);
    const rate = checkCasinoRate(m.sender);
    if (!rate.allowed) return m.reply(rateBlocked());
    const res = await rouletteSpinShared(m.sender, bet, amountRaw);
    if (!res.ok) return m.reply(res.error);
    const wheel = res.color === "red" ? "🔴" : res.color === "black" ? "⚫" : "🟢";
    return m.reply([
      MENU_BORDER,
      "┃🎰 ❄️ 【 روليت MUSASHI 】",
      MENU_BORDER,
      `> ${wheel} خرج الرقم *${res.number}* (${res.color === "red" ? "أحمر" : res.color === "black" ? "أسود" : "أخضر"})`,
      `> 🎯 رهانك: ${res.betLabel} · المبلغ: *${res.amount}* كوكيز`,
      `> ${res.won ? `🏆 ${res.message}` : `💀 ${res.message}`}`,
      footer(m.sender, res),
      MENU_BORDER,
      `> *${creditLine()}*`,
    ].join("\n"));
  }

  /* ═══════════ ألغام ═══════════ */
  if (command === "الغام") {
    const raw = String(text || "").trim();
    const tokens = raw ? raw.split(/\s+/) : [];
    const first = normWord(tokens[0]);

    // بدون معطيات → بطاقة الحالة + التعليمات
    if (!raw) {
      await minesCard(m, conn, isGroup);
      if (isGroup) return m.reply("💣 أرسلت لك بطاقة الألغام في الخاص — العب من هناك أو اكتب *.الغام <مبلغ>* هنا.");
      return;
    }

    const rate = checkCasinoRate(m.sender);
    if (!rate.allowed) return m.reply("⏳ عمليات كثيرة في دقيقة واحدة — انتظر لحظة.");

    // .الغام سحب
    if (["سحب", "اسحب", "انهاء", "انهي"].includes(first)) {
      const res = await minesCashoutShared(m.sender);
      if (!res.ok) return m.reply(res.error);
      return m.reply([
        MENU_BORDER,
        "┃💣 ❄️ 【 ألغام MUSASHI 】",
        MENU_BORDER,
        `> 🏆 سحبت *${res.payout}* كوكيز (مضاعف ×${res.multiplier} — ربح صافي +${res.net})`,
        footer(m.sender, res),
        MENU_BORDER,
        `> *${creditLine()}*`,
      ].join("\n"));
    }

    // .الغام فك <رقم>
    if (["فك", "كشف", "افتح"].includes(first)) {
      const tile = Number(tokens[1]);
      if (!Number.isInteger(tile)) {
        return m.reply(`💣 حدّد رقم الخانة: *.الغام فك <1-${MINES_SIZE}>*`);
      }
      const res = await minesRevealShared(m.sender, tile);
      if (!res.ok) return m.reply(res.error);
      if (res.exploded) {
        return m.reply([
          MENU_BORDER,
          "┃💣 ❄️ 【 ألغام MUSASHI 】",
          MENU_BORDER,
          `> 💥 ${res.message}`,
          `> 🕸️ كانت الألغام في خانات أخرى — حظ أوفر.`,
          footer(m.sender, res),
          MENU_BORDER,
          `> *${creditLine()}*`,
        ].join("\n"));
      }
      const auto = res.autoCashout
        ? `> 🏆 ${res.message}`
        : `> ✅ ${res.message}`;
      return m.reply([
        MENU_BORDER,
        "┃💣 ❄️ 【 ألغام MUSASHI 】",
        MENU_BORDER,
        auto,
        res.autoCashout ? "" : `> 🔎 كشفت *${res.revealedCount}* خانة آمنة — بقيت *${res.safeLeft}*`,
        footer(m.sender, res),
        MENU_BORDER,
        `> *${creditLine()}*`,
      ].filter(Boolean).join("\n"));
    }

    // .الغام <مبلغ> — بدء جولة
    const res = await minesStartShared(m.sender, raw);
    if (!res.ok) return m.reply(res.error);
    return m.reply([
      MENU_BORDER,
      "┃💣 ❄️ 【 ألغام MUSASHI 】",
      MENU_BORDER,
      `> ⛏️ ${res.message}`,
      `> 🎯 الرهان: *${res.bet}* كوكيز · اكتب *.الغام فك <1-${MINES_SIZE}>* للكشف و*.الغام سحب* لجني أرباحك`,
      footer(m.sender, res),
      MENU_BORDER,
      `> *${creditLine()}*`,
    ].join("\n"));
  }
};

handler.command = ["روليت", "الغام"];
handler.usage = [
  "روليت <مبلغ> <احمر|اسود|زوجي|فردي>",
  "روليت <مبلغ> رقم <0-36>",
  "الغام <مبلغ>",
  `الغام فك <1-${MINES_SIZE}>`,
  "الغام سحب",
];
handler.example = ".روليت 500 احمر";
handler.category = "games";
handler.desc = "كازينو MUSASHI — روليت (أحمر/أسود ×2، رقم محدد ×36) وألغام 5×5 بمضاعف يكبر مع كل خانة آمنة وسحب قبل اللغم. نفس منطق الويب حرفياً: حدها 50–20,000 كوكيز و20 لفّة بالدقيقة.";
handler.usePrefix = true;

export default handler;
