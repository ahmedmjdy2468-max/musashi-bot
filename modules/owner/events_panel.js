/**
 * 🎪 MUSASHI BOT · modules/owner/events_panel.js
 * لوحة الفعاليات الديناميكية (RPG Overhaul — إضافي بالكامل).
 *
 * أوامر المطور (صلاحيات من جهة الخادم):
 *   .انشاء_فعالية <النوع> [عنوان] [رسوم:N] [مدة:Nس] [هدف:N] [تلميح:نص] [إجابة:نص] [جائزة:مبلغ:تذاكر]
 *   .انهاء_فعالية <النوع>      → إنهاء + عرض الفائزين حسب الترتيب
 *   .جوائز_الفعالية <النوع> <م1:كوكيز:تذاكر> <م2:...>  → تحديد/توزيع جوائز
 *   .المشاركين <النوع>          → قائمة المشاركين والترتيب
 *
 * أوامر اللاعب:
 *   .الفعاليات                  → الفعاليات النشطة
 *   .مشاركة <النوع>             → الانضمام (مع رسوم الدخول إن وجدت)
 *   .حل_اللغز <نص>              → لكود_سري/كنز
 *   .دخول_فعالية                → لتسجيل دخول فعالية الدخول
 */

import { MENU_BORDER, creditLine } from "../../core/menuStyle.js";
import { isGameDeveloper } from "../../core/devauthority.js";
import {
  DEV_EVENT_TYPES,
  getActiveEvents,
  getActiveEventByKey,
  createDevEvent,
  endDevEvent,
  joinDevEvent,
  solveDevEvent,
  claimEventDailyLogin,
  distributeEventPrizes,
  formatEventStatus,
} from "../../core/devEvents.js";

const HOUR_MS = 3_600_000;

// الاسم المستعار الموحَّد لفحص صلاحيات المطور — نفس فحص جهة الخادم (isGameDeveloper)
const isDeveloper = (jid) => isGameDeveloper(jid);

const handler = async (m, { conn, text = "", command }) => {
  const cmd = String(command || "").trim();
  const args = String(text || "").trim();
  const parts = args.split(/\s+/).filter(Boolean);
  const isDevCmd = ["انشاء_فعالية", "إنشاء_فعالية", "انهاء_فعالية", "إنهاء_فعالية", "جوائز_الفعالية", "المشاركين"].includes(cmd);

  if (isDevCmd && !isDeveloper(m.sender)) {
    return m.reply("🔒 هذا الأمر لمطوّري البوت فقط (التحقق من جهة الخادم).");
  }

  /* ─── .الفعاليات (لاعب) ─── */
  if (cmd === "الفعاليات" || cmd === "الفعاليات_النشطة") {
    const list = getActiveEvents();
    if (!list.length) {
      return m.reply([MENU_BORDER, "┃🎪19 〘 الفعاليات 〙", MENU_BORDER, "> 📭 لا توجد فعاليات نشطة حالياً", "> 💡 تُطلق المطور فعاليات جديدة فور توفرها", MENU_BORDER, `> *${creditLine()}*`].join("\n"));
    }
    const lines = list.map((ev) => formatEventStatus(ev).split("\n").map((l) => (l.startsWith("┃") ? l : "> " + l)).join("\n"));
    return m.reply(
      [MENU_BORDER, "┃🎪19 〘 الفعاليات النشطة 〙", MENU_BORDER, ...lines.map((l, i) => (i ? "\n" + l : l)), "", "> 🎯 للانضمام: *.مشاركة <نوع الفعالية>*", MENU_BORDER, `> *${creditLine()}*`].join("\n")
    );
  }

  /* ─── .مشاركة <النوع> (لاعب) ─── */
  if (cmd === "مشاركة" || cmd === "انضمام_فعالية") {
    const typeKey = DEV_EVENT_TYPES[parts[0]]?.key || null;
    if (!typeKey) {
      return m.reply(`❌ حدد نوع الفعالية. الأنواع:\n${Object.values(DEV_EVENT_TYPES).map((t) => `${t.icon} *${t.key}*`).join(" · ")}\n> اعرض النشطة: *.الفعاليات*`);
    }
    const res = await joinDevEvent(m.sender, typeKey, { chatJid: m.chat });
    if (!res.ok) return m.reply(res.error);
    const ev = res.event;
    return m.reply(
      [
        MENU_BORDER,
        `┃✅ 〘 انضممت: ${ev.title} 〙`,
        MENU_BORDER,
        res.feePaid > 0 ? `> 💰 خُصمت رسوم الدخول: *${res.feePaid}* كوكيز` : "> 🆓 مشاركة مجانية",
        ev.secretHint ? `> 🗝️ التلميح: *${ev.secretHint}*\n> 🔍 للحل: *.حل_اللغز <إجابتك>*` : "",
        ev.type === "دخول" ? "> 📅 سجّل دخولك اليومي: *.دخول_فعالية*" : "",
        MENU_BORDER,
        `> *${creditLine()}*`,
      ].filter(Boolean).join("\n")
    );
  }

  /* ─── .حل_اللغز <نص> (لاعب) ─── */
  if (cmd === "حل_اللغز" || cmd === "اجابة_اللغز") {
    if (!args) return m.reply("اكتب إجابتك: *.حل_اللغز <الإجابة>*");
    const active = getActiveEvents().filter((ev) => ev.secretAnswer);
    if (!active.length) return m.reply("❌ لا يوجد لغز فعّال حالياً.");
    let solved = null;
    let lastError = "";
    for (const ev of active) {
      const res = await solveDevEvent(m.sender, ev.type, args);
      if (res.ok) { solved = res; break; }
      lastError = res.error;
    }
    if (!solved) return m.reply(lastError || "❌ إجابة خاطئة.");
    return m.reply(
      [
        MENU_BORDER,
        "┃🎉 〘 لغز محلول! 〙",
        MENU_BORDER,
        `> 🏆 أحسنت! حللت لغز *${solved.event.title}*`,
        solved.firstSolver ? "> 🥇 *أنت أول من حلّ اللغز!* تواصل مع المطور لاستلام جائزة الكود السري" : "> ✅ تم تسجيل حلّك في الترتيب",
        MENU_BORDER,
        `> *${creditLine()}*`,
      ].join("\n")
    );
  }

  /* ─── .دخول_فعالية (لاعب — فعالية تسجيل الدخول) ─── */
  if (cmd === "دخول_فعالية" || cmd === "تسجيل_دخول_فعالية") {
    const res = await claimEventDailyLogin(m.sender, "دخول");
    if (!res.ok) return m.reply(res.error);
    return m.reply(
      [
        MENU_BORDER,
        `┃📅 〘 تسجيل دخول اليوم ${res.day} 〙`,
        MENU_BORDER,
        `> 🍪 +${res.cookies} كوكيز`,
        res.ticket ? `> 🎫 +${res.ticket} تذكرة سحب (مكافأة كل 3 أيام!)` : "",
        `> 🔥 أيام متتالية: *${res.totalDays}*`,
        MENU_BORDER,
        `> *${creditLine()}*`,
      ].filter(Boolean).join("\n")
    );
  }

  /* ─── .انشاء_فعالية (مطور) ─── */
  if (cmd === "انشاء_فعالية" || cmd === "إنشاء_فعالية") {
    if (!parts.length) {
      return m.reply(
        [
          MENU_BORDER,
          "┃🛠️ 〘 إنشاء فعالية 〙",
          MENU_BORDER,
          "> *.انشاء_فعالية <النوع> [عنوان...] [خيارات]*",
          "> الأنواع: " + Object.values(DEV_EVENT_TYPES).map((t) => `*${t.key}*`).join(" · "),
          "> الخيارات:",
          "> · *رسوم:N* رسوم دخول بالكوكيز",
          "> · *مدة:Nس* مدة الفعالية بالساعات",
          "> · *هدف:N* هدف جماعي (لمهام_جماعية)",
          "> · *تلميح:نص* تلميح اللغز (لكود_سري/كنز)",
          "> · *إجابة:نص* الإجابة السرية",
          "> · *جائزة:كوكيز:تذاكر* لكل مركز (كررها للمراكز)",
          "> مثال:",
          "> *.انشاء_فعالية كود_سري لغز المحارب تلميح:من يحمل ثلاثة سيوف إجابة:زورو جائزة:5000:2 جائزة:2000:1*",
          MENU_BORDER,
          `> *${creditLine()}*`,
        ].join("\n")
      );
    }
    const type = DEV_EVENT_TYPES[parts[0]]?.key;
    if (!type) {
      return m.reply(`❌ نوع غير معروف: *${parts[0]}*. الأنواع: ${Object.keys(DEV_EVENT_TYPES).map((k) => `*${k}*`).join(" · ")}`);
    }
    let rest = parts.slice(1).join(" ");
    const fee = Number(rest.match(/رسوم:(\d+)/)?.[1]) || 0;
    const durH = Number(rest.match(/مدة:(\d+)\s*س/)?.[1]) || 0;
    const target = Number(rest.match(/هدف:(\d+)/)?.[1]) || 0;
    const hint = rest.match(/تلميح:([^إ]+?)(?=إجابة:|جائزة:|$)/)?.[1]?.trim() || "";
    const answer = rest.match(/إجابة:(.+?)(?=جائزة:|$)/)?.[1]?.trim() || "";
    const prizeMatches = [...rest.matchAll(/جائزة:(\d+):(\d+)/g)].map((mm) => ({
      place: 0,
      reward: { cookies: Number(mm[1]), tickets: Number(mm[2]) },
    }));
    const title = rest
      .replace(/رسوم:\d+/g, "")
      .replace(/مدة:\d+\s*س/g, "")
      .replace(/هدف:\d+/g, "")
      .replace(/تلميح:[^إ]+?(?=إجابة:|جائزة:|$)/g, "")
      .replace(/إجابة:(.+?)(?=جائزة:|$)/g, "")
      .replace(/جائزة:\d+:\d+/g, "")
      .trim();
    const res = await createDevEvent({
      type,
      title: title || undefined,
      createdBy: m.sender,
      endsAt: durH ? Date.now() + durH * HOUR_MS : 0,
      entryFee: fee,
      targetCount: target,
      secretHint: hint,
      secretAnswer: answer,
      prizes: prizeMatches.map((p, i) => ({ ...p, place: i + 1 })),
      chatJid: m.chat,
    });
    if (!res.ok) return m.reply(res.error);
    return m.reply(
      [
        MENU_BORDER,
        "┃✅ 〘 أُطلقت الفعالية! 〙",
        MENU_BORDER,
        ...formatEventStatus(res.event).split("\n").map((l) => (l.startsWith("┃") ? l : "> " + l)),
        "",
        "> 📣 انشر في المجموعة: *.الفعاليات* · للانضمام: *.مشاركة " + type + "*",
        MENU_BORDER,
        `> *${creditLine()}*`,
      ].join("\n")
    );
  }

  /* ─── .انهاء_فعالية <النوع> (مطور) ─── */
  if (cmd === "انهاء_فعالية" || cmd === "إنهاء_فعالية") {
    const typeKey = DEV_EVENT_TYPES[parts[0]]?.key;
    if (!typeKey) return m.reply("❌ حدد نوع الفعالية النشطة. اعرضها: *.الفعاليات*");
    const res = await endDevEvent(typeKey, { by: m.sender });
    if (!res.ok) return m.reply(res.error);
    const ev = res.event;
    const winnerLines = res.winners.length
      ? res.winners.map((w, i) => `> ${["🥇", "🥈", "🥉"][i] || `${i + 1}.`} @${w.jid.split("@")[0]} — ${w.contributions} نقطة`)
      : ["> 📭 لا يوجد مشاركون"];
    return m.reply(
      [MENU_BORDER, `┃🏁 〘 انتهت: ${ev.title} 〙`, MENU_BORDER, `> 👥 المشاركون: *${res.participants}*`, "", ...winnerLines, "", "> 💰 لتوزيع الجوائز: *.جوائز_الفعالية " + typeKey + "*", MENU_BORDER, `> *${creditLine()}*`].join("\n"),
      { mentions: res.winners.map((w) => w.jid) }
    );
  }

  /* ─── .جوائز_الفعالية <النوع> [م1:كوكيز:تذاكر] ... (مطور) ─── */
  if (cmd === "جوائز_الفعالية") {
    const typeKey = DEV_EVENT_TYPES[parts[0]]?.key;
    if (!typeKey) return m.reply("❌ حدد نوع الفعالية. مثال: *.جوائز_الفعالية بطولة*");
    const prizeSpecs = [...args.matchAll(/م(\d+):(\d+):(\d+)/g)].map((mm) => ({
      place: Number(mm[1]),
      reward: { cookies: Number(mm[2]), tickets: Number(mm[3]) },
    }));
    if (prizeSpecs.length) {
      const res = await distributeEventPrizes(typeKey, { by: m.sender, rewards: prizeSpecs });
      if (!res.ok) return m.reply(res.error);
      const lines = res.payouts.map((p) => `> ${["🥇", "🥈", "🥉"][p.place - 1] || `${p.place}.`} @${p.jid.split("@")[0]} — ${p.cookies ? `${p.cookies} كوكيز` : ""}${p.tickets ? ` +${p.tickets} تذكرة` : ""}`);
      return m.reply([MENU_BORDER, `┃💰 〘 توزيع جوائز: ${res.event.title} 〙`, MENU_BORDER, ...lines, MENU_BORDER, `> *${creditLine()}*`].join("\n"), { mentions: res.payouts.map((p) => p.jid) });
    }
    // بدون مواصفات: توزيع الجوائز المحددة عند إنشاء الفعالية
    const res = await distributeEventPrizes(typeKey, { by: m.sender });
    if (!res.ok) return m.reply(res.error);
    const lines = res.payouts.map((p) => `> ${["🥇", "🥈", "🥉"][p.place - 1] || `${p.place}.`} @${p.jid.split("@")[0]} — ${p.cookies ? `${p.cookies} كوكيز` : ""}${p.tickets ? ` +${p.tickets} تذكرة` : ""}`);
    return m.reply([MENU_BORDER, `┃💰 〘 توزيع جوائز: ${res.event.title} 〙`, MENU_BORDER, ...lines, MENU_BORDER, `> *${creditLine()}*`].join("\n"), { mentions: res.payouts.map((p) => p.jid) });
  }

  /* ─── .المشاركين <النوع> (مطور) ─── */
  if (cmd === "المشاركين") {
    const typeKey = DEV_EVENT_TYPES[parts[0]]?.key;
    if (!typeKey) return m.reply("❌ حدد نوع الفعالية: *.المشاركين <النوع>*");
    const ev = getActiveEventByKey(typeKey);
    if (!ev) return m.reply(`❌ لا توجد فعالية نشطة من نوع *${typeKey}*.`);
    const ranked = Object.entries(ev.participants)
      .map(([jid, p]) => ({ jid, c: p.contributions || 0, at: p.joinedAt }))
      .sort((a, b) => b.c - a.c || a.at - b.at)
      .slice(0, 20);
    if (!ranked.length) return m.reply("📭 لا يوجد مشاركون بعد.");
    const lines = ranked.map((p, i) => `> ${i + 1}. @${p.jid.split("@")[0]} — *${p.c}* نقطة${ev.participants[p.jid].solved ? " ✅ حلّ اللغز" : ""}`);
    return m.reply(
      [MENU_BORDER, `┃👥 〘 مشاركو ${ev.title} 〙`, MENU_BORDER, `> الإجمالي: *${Object.keys(ev.participants).length}* مشارك`, "", ...lines, MENU_BORDER, `> *${creditLine()}*`].join("\n"),
      { mentions: ranked.map((p) => p.jid) }
    );
  }

  return m.reply("❓ أمر غير معروف في لوحة الفعاليات.");
};

handler.command = [
  "الفعاليات",
  "الفعاليات_النشطة",
  "مشاركة",
  "انضمام_فعالية",
  "حل_اللغز",
  "اجابة_اللغز",
  "دخول_فعالية",
  "تسجيل_دخول_فعالية",
  "انشاء_فعالية",
  "إنشاء_فعالية",
  "انهاء_فعالية",
  "إنهاء_فعالية",
  "جوائز_الفعالية",
  "المشاركين",
];
handler.usage = [".الفعاليات", ".مشاركة <النوع>", ".حل_اللغز <نص>", ".دخول_فعالية", ".انشاء_فعالية <النوع> [خيارات]", ".انهاء_فعالية <النوع>", ".جوائز_الفعالية <النوع>", ".المشاركين <النوع>"];
handler.category = "games";
handler.register = true;
handler.desc = "الفعاليات الديناميكية: عرض النشطة والانضمام وحل الألغاز وتسجيل الدخول (لللاعبين) + إنشاء وإنهاء الفعاليات وتوزيع الجوائز وعرض المشاركين (للمطور، بصلاحيات من الخادم).";
export default handler;
