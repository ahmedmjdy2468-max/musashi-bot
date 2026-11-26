import { getRecentErrors } from "../../core/analytics.js";

const handler = async (m, { command, conn }) => {
  const isOwner = m.isOwner;
  const isAdmin = m.isAdmin || isOwner;

  if (command === "تشخيص") {
    if (!isOwner) return m.reply("هذا التشخيص متاح لمالك البوت فقط.");
    const sock = conn || (typeof m.client === "function" ? await m.client() : null);
    const connected = Boolean(sock?.user);
    const dbOk = Boolean(global.db);
    const groups = Object.keys(global.db?.groups || {}).length;
    const main = global.db?.settings?.receptionMainGroupJid || "غير معيّن";
    const recentErrorCount = dbOk ? getRecentErrors().length : 0;
    const receptionGroups = Object.entries(global.db?.groups || {})
      .filter(([, g]) => g?.receptionEnabled)
      .map(([id]) => id);
    return m.reply(
      `🩺 *تشخيص MUSASHI*\n\n` +
      `• الاتصال: ${connected ? "🟢 متصل" : "🔴 غير متصل"}\n` +
      `• قاعدة البيانات: ${dbOk ? "🟢 جاهزة" : "🔴 غير محمّلة"}\n` +
      `• عدد الجروبات المحفوظة: ${groups}\n` +
      `• الجروب الأساسي: ${main}\n` +
      `• جروبات الاستقبال المفعّلة: ${receptionGroups.length || 0}\n` +
      `• الأخطاء المسجّلة مؤخرًا: ${recentErrorCount}\n` +
      `• Node: ${process.version}\n` +
      `• الذاكرة: ${Math.round(process.memoryUsage().rss / 1024 / 1024)} MB`
    );
  }

  if (command === "تشخيص_الاستقبال") {
    if (!isAdmin) return m.reply("هذا التشخيص لمشرفي المجموعة فقط.");
    if (!m.isGroup) return m.reply("استخدم الأمر داخل جروب الاستقبال.");
    const settings = global.db?.groups?.[m.chat] || {};
    const pending = Object.values(settings.receptionPending || {});
    const uniquePending = new Set(pending.map((r) => r?.userJid).filter(Boolean));
    const registered = Object.keys(settings.receptionRegistrations || {}).length;
    return m.reply(
      `📋 *تشخيص الاستقبال*\n\n` +
      `• الحالة: ${settings.receptionEnabled ? "🟢 يعمل" : "🔴 متوقف"}\n` +
      `• طلبات قيد التسجيل: ${uniquePending.size}\n` +
      `• المسجّلون هنا: ${registered}\n` +
      `• المجموعة الأساسية: ${global.db?.settings?.receptionMainGroupJid === m.chat ? "نعم" : "لا"}`
    );
  }

  if (command === "تشخيص_الطلبات") {
    if (!isAdmin) return m.reply("هذا الأمر للمشرفين فقط.");
    const settings = global.db?.groups?.[m.chat] || {};
    const pending = [...new Map(
      Object.values(settings.receptionPending || {})
        .filter((r) => r?.userJid)
        .map((r) => [r.userJid, r])
    ).values()];
    if (!pending.length) return m.reply("لا توجد طلبات تسجيل معلّقة.");
    const lines = pending.map((r, i) =>
      `${i + 1}. @${String(r.userJid).split("@")[0]} — خطوة: ${r.step || "?"} — لقب: ${r.nickname || "—"}`
    );
    return conn.sendMessage(m.chat, {
      text: `⏳ *طلبات التسجيل المعلّقة* (${pending.length})\n\n${lines.join("\n")}`,
      mentions: pending.map((r) => r.userJid),
    });
  }

  if (command === "إعادة_محاولة_الطلبات") {
    if (!isOwner && !isAdmin) return m.reply("هذا الأمر للمشرفين فقط.");
    return m.reply(
      "♻️ طلبات الانضمام تُعالَج تلقائياً عند وصول حدث group.join-request.\n" +
      "تأكد أن الاستقبال مفعّل وأن البوت مشرف في الجروب.\n" +
      "إذا فشل قبول سابق، اطلب من العضو إعادة طلب الانضمام من الرابط."
    );
  }
};

handler.command = ["تشخيص", "تشخيص_الاستقبال", "تشخيص_الطلبات", "إعادة_محاولة_الطلبات"];
handler.category = "info";
handler.usage = ["تشخيص", "تشخيص_الاستقبال", "تشخيص_الطلبات", "إعادة_محاولة_الطلبات"];

export default handler;
