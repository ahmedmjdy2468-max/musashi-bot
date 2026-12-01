/**
 * 🛠️ MUSASHI BOT · modules/owner/devpanel.js
 * لوحة المطور داخل واتساب (للمالك فقط):
 * - .لوحة_المطور → بطاقة إحصائيات حية (مستخدمون/مجموعات/بنك/ذاكرة/تشغيل/صيانة)
 *   بأزرار [🖥️ افتح لوحة الويب open_webview | 🌐 المتصفح cta_url | 🛠️ صيانة quick_reply].
 * - .صيانة → حالة الصيانة. .صيانة تشغيل [سبب] → تُطفئ الأوامر. .صيانة ايقاف → عودة.
 * نفس منطق core/devpanel.js الذي تستخدمه صفحة الويب — لا اختلاف بين الواجهتين.
 * في المجموعات: رابط الويب في الخاص فقط + إشعار نصي بلا روابط.
 */
import { IDENTITY } from "../../core/theme.js";
import { openWebviewButton, ctaUrlButton, quickReplyButton, sendInteractiveCard } from "../../lib/interactive.js";
import { devLink } from "../../lib/gamesWeb.js";
import { sendWebLinkCard } from "../../lib/webLinkCards.js";
import { isInstanceOwner } from "../../core/config.js";
import {
  collectDevStats,
  devOwnerName,
  getMaintenance,
  setMaintenance,
  getDevLog,
} from "../../core/devpanel.js";
import { MENU_BORDER, creditLine } from "../../core/menuStyle.js";

const norm = (s) =>
  String(s || "").trim().replace(/[ًٌٍَُِّْ]/g, "").replace(/[أإآ]/g, "ا").replace(/ة/g, "ه").toLowerCase();

function statsBody(m, { bot, conn }) {
  const st = collectDevStats();
  const maint = getMaintenance();
  const maintLine = maint.on
    ? `> 🛠️ *الصيانة: مُشغَّلة*${maint.reason ? ` — ${maint.reason}` : ""}`
    : "> 🛠️ *الصيانة: متوقفة* — كل الأوامر تعمل";
  const log = getDevLog(3);
  const logLines = log.length
    ? log.map((e) => `> ◈ ${e.op}${e.source === "web" ? " (ويب)" : ""}`).join("\n")
    : "> ◈ لا عمليات مطور حديثة";
  return [
    MENU_BORDER,
    `┃🛠️ ❄️ 【 لوحة المطور — ${IDENTITY.botName} 】`,
    MENU_BORDER,
    `> 👑 المالك: ${devOwnerName({ bot, conn })}`,
    `> 👥 المستخدمون: *${st.users}* · 🏳️ المجموعات: *${st.groups}*`,
    `> 🏦 رصيد البنك الكلي: *${st.bankTotal}* كوكيز`,
    `> 🎮 جولات مُسجَّلة: *${st.gameRounds}*`,
    `> ⏱️ وقت التشغيل: *${st.uptimeLabel}* · 💾 الذاكرة: *${st.memRss}*MB`,
    `> 🟢 Node: ${st.nodeVersion}`,
    maintLine,
    "",
    "> 🕓 آخر عمليات:",
    logLines,
    MENU_BORDER,
    `> *${creditLine()}*`,
  ].join("\n");
}

async function sendPanel(m, { bot, conn }) {
  const isGroup = String(m.chat || "").endsWith("@g.us");
  const body = statsBody(m, { bot, conn });
  const url = devLink(m.chat, m.sender, m.pushName || m.sender.split("@")[0]);
  const maint = getMaintenance();
  const bodyWithLink = url ? `${body}\n> 🔗 ${url}` : body;
  const targetJid = isGroup ? m.sender : m.chat;
  if (url) void sendWebLinkCard(conn, targetJid, "dev", url, { quoted: isGroup ? null : m }).catch(() => {});
  try {
    await sendInteractiveCard(
      conn,
      targetJid,
      {
        title: "🛠️ لوحة المطور MUSASHI",
        body: bodyWithLink,
        footer: IDENTITY.signature,
        buttons: [
          ...(url ? [openWebviewButton("🖥️ افتح لوحة الويب", url)] : []),
          ...(url ? [ctaUrlButton("🌐 فتح في المتصفح", url)] : []),
          quickReplyButton(maint.on ? "▶️ إيقاف الصيانة" : "🛠️ تشغيل الصيانة", maint.on ? ".صيانة ايقاف" : ".صيانة تشغيل"),
        ],
      },
      isGroup ? null : m
    );
  } catch {
    if (!isGroup) return m.reply(body);
    await conn.sendMessage(m.sender, { text: body }).catch(() => {});
  }
  if (isGroup) return m.reply("📩 أرسلت لوحة المطور في الخاص — افتحها من هناك 🛠️");
}

const handler = async (m, { bot, conn, args = [], text = "" }) => {
  const hasOwnerAccess = Boolean(m.isOwner || isInstanceOwner(m.sender, { bot, conn }));
  if (!hasOwnerAccess) return m.reply("👑 لوحة المطور خاصة بمالك النسخة فقط.");

  const command = m.command;
  if (command === "لوحة_المطور") return sendPanel(m, { bot, conn });

  // .صيانة [تشغيل [سبب] | ايقاف]
  const sub = norm(args[0] || "");
  if (!sub) {
    const maint = getMaintenance();
    if (maint.on) {
      const mins = Math.floor((Date.now() - (maint.since || Date.now())) / 60000);
      return m.reply([
        MENU_BORDER,
        "┃🛠️ ❄️ 【 وضع الصيانة 】",
        MENU_BORDER,
        `> الحالة: *مُشغَّل*${maint.reason ? ` — ${maint.reason}` : ""}`,
        `> ⏰ منذ *${mins}* دقيقة`,
        "> الإيقاف: *.صيانة ايقاف*",
        MENU_BORDER,
        `> *${creditLine()}*`,
      ].join("\n"));
    }
    return sendPanel(m, { bot, conn });
  }

  if (["تشغيل", "تشغيل_الصيانه", "on"].includes(sub)) {
    const reason = String(text || "").split(/\s+/).slice(1).join(" ").trim().slice(0, 120);
    setMaintenance(true, reason, { source: "chat" });
    return m.reply([
      MENU_BORDER,
      "┃🛠️ ❄️ 【 وضع الصيانة 】",
      MENU_BORDER,
      `> ✅ *تم تشغيل الصيانة* — كل الأوامر متوقفة الآن (عدا أوامرك والقوائم).`,
      reason ? `> 📋 السبب: ${reason}` : "",
      "> الإيقاف: *.صيانة ايقاف*",
      MENU_BORDER,
      `> *${creditLine()}*`,
    ].filter(Boolean).join("\n"));
  }

  if (["ايقاف", "ايقاف_الصيانه", "off", "وقف"].includes(sub)) {
    setMaintenance(false, "", { source: "chat" });
    return m.reply([
      MENU_BORDER,
      "┃🛠️ ❄️ 【 وضع الصيانة 】",
      MENU_BORDER,
      "> ▶️ *تم إيقاف الصيانة* — كل الأوامر تعمل من جديد.",
      MENU_BORDER,
      `> *${creditLine()}*`,
    ].join("\n"));
  }

  return m.reply("📌 الصيغة: *.صيانة تشغيل [سبب]* أو *.صيانة ايقاف* — و*.لوحة_المطور* للبطاقة الكاملة.");
};

handler.command = ["لوحة_المطور", "لوحه_المطور", "صيانة", "صيانه"];
handler.usage = ["لوحة_المطور", "صيانة", "صيانة تشغيل [سبب]", "صيانة ايقاف"];
handler.example = ".لوحة_المطور";
handler.category = "owner";
handler.desc = "لوحة المطور: إحصائيات حية (مستخدمون/مجموعات/بنك/ذاكرة/تشغيل) + وضع صيانة يوقف كل الأوامر مؤقتاً بردّ أنيق، من واتساب ومن صفحة ويب محمية — للمالك فقط.";
handler.usePrefix = true;

export default handler;
