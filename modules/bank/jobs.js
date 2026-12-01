/**
 * 🔱 MUSASHI BOT · modules/bank/jobs.js
 * نظام الوظائف والرواتب اليومية: اختر وظيفة حسب مستواك واستلم راتبك كل 24 ساعة.
 * كل العمليات على السيرفر (UltraDB) مع قفل ضد السبق وسجل معاملات وحدود يومية.
 */
import { IDENTITY } from "../../core/theme.js";
import { withLock } from "../../core/locks.js";
import { ensureUserRecord, syncUserRank, grantReward, formatRewardBadges } from "../../core/samurai.js";
import { recordTransaction } from "../../core/transactions.js";

export const SALARY_COOLDOWN_MS = 24 * 60 * 60 * 1000;

export const JOBS = Object.freeze([
  { id: "courier",   icon: "🛴", name: "عامل توصيل",          salary: 60,  minLevel: 0, desc: "توصيل الطرود في أسواق الإمبراطورية." },
  { id: "vendor",    icon: "🏪", name: "بائع في السوق",        salary: 100, minLevel: 0, desc: "بيع الحاجيات اليومية للمحاربين." },
  { id: "guard",     icon: "🛡️", name: "حارس البوابة",         salary: 160, minLevel: 1, desc: "حراسة أسوار المدينة ليلاً ونهاراً." },
  { id: "smith",     icon: "⚒️", name: "حداد السيوف",          salary: 240, minLevel: 2, desc: "تطريق سيوف الساموراي." },
  { id: "merchant",  icon: "🐋", name: "تاجر الحرير",          salary: 350, minLevel: 3, desc: "قوافل الحرير بين المقاطعات." },
  { id: "engineer",  icon: "🏯", name: "مهندس القلاع",         salary: 500, minLevel: 4, desc: "تصميم حصون لا تسقط." },
  { id: "general",   icon: "⚔️", name: "قائد الجيش",           salary: 700, minLevel: 5, desc: "قيادة جيوش الإمبراطورية." },
  { id: "advisor",   icon: "👑", name: "مستشار الإمبراطورية",  salary: 1000, minLevel: 7, desc: "أقرب المستشارين إلى العرش." },
]);

const jobById = new Map(JOBS.map((j) => [j.id, j]));

function parseSlot(raw) {
  const n = Number(String(raw || "").replace(/[٠-٩]/g, (d) => "٠١٢٣٤٥٦٧٨٩".indexOf(d)).trim());
  return Number.isInteger(n) ? n : null;
}

function getJob(user) {
  return jobById.get(user?.job) || null;
}

export function listJobs() {
  return JOBS.map((j, i) => ({ slot: i + 1, ...j }));
}

export async function applyJob(jid, selector, { now = Date.now() } = {}) {
  const raw = String(selector || "").trim();
  if (!raw) {
    return { ok: false, error: "🧰 اكتب رقم الوظيفة. مثال: *.وظيفة 3* — ولمراجعة القائمة: *.وظائف*" };
  }

  const num = parseSlot(raw);
  const chosen = (num !== null ? JOBS[num - 1] : null) || JOBS.find((j) => j.id === raw || j.name.includes(raw));
  if (!chosen) {
    return { ok: false, error: `❌ لا توجد وظيفة بهذا الاسم أو الرقم. اكتب *.وظائف* لعرض الوظائف المتاحة.` };
  }

  const { locked, result } = await withLock(`jobs:apply:${jid}`, () => {
    const user = ensureUserRecord(jid);
    if (!user) return { ok: false, error: "تعذّر تحديد حسابك." };
    const rank = syncUserRank(user);
    if (rank.level < chosen.minLevel) {
      return {
        ok: false,
        error: `🔒 وظيفة *${chosen.icon} ${chosen.name}* تتطلب مستوى *Lv.${chosen.minLevel}* فأعلى (مستواك: Lv.${rank.level}). اكسب الخبرة من الألعاب والمهام.`,
      };
    }
    const previous = getJob(user);
    user.job = chosen.id;
    user.jobSince = now;
    global.db?.touch?.();
    return { ok: true, job: chosen, previous };
  });

  return locked ? { ok: false, error: "⏳ جاري تحديث وظيفتك، انتظر لحظة." } : result;
}

export async function claimSalary(jid, { now = Date.now() } = {}) {
  const { locked, result } = await withLock(`jobs:salary:${jid}`, () => {
    const user = ensureUserRecord(jid);
    if (!user) return { ok: false, error: "تعذّر تحديد حسابك." };

    const job = getJob(user);
    if (!job) {
      return { ok: false, error: "💼 لا تملك وظيفة بعد! اختر وظيفتك عبر *.وظائف* ثم *.وظيفة <رقم>*." };
    }

    const last = Number(user.jobSalaryAt || 0);
    if (last && now - last < SALARY_COOLDOWN_MS) {
      const left = SALARY_COOLDOWN_MS - (now - last);
      const hours = Math.floor(left / 3600000);
      const minutes = Math.floor((left % 3600000) / 60000);
      return {
        ok: false,
        cooldown: true,
        error: `⏳ استلمت راتبك بالفعل! عد بعد *${hours} ساعة و${minutes} دقيقة* لراتب اليوم التالي.`,
      };
    }

    user.jobSalaryAt = now;
    const grant = grantReward(jid, {
      xp: 40,
      cookies: job.salary,
      source: `job:salary:${job.id}`,
      bypassCap: true,
      bypassCookieCap: true,
      eventId: `job:salary:${jid}:${now}`,
      now,
    });
    if (!grant?.ok) {
      user.jobSalaryAt = last;
      return { ok: false, error: grant?.error || "تعذّر صرف الراتب، أعد المحاولة." };
    }
    global.db?.touch?.();
    return { ok: true, job, grant };
  });

  return locked ? { ok: false, error: "⏳ جاري صرف الراتب، انتظر لحظة." } : result;
}

function formatJobsList(prefix = ".") {
  const lines = [
    "╭─┰─┰─╼ 🧰 وظائف الإمبراطورية ╾─┰─┰─╮",
    "│ اختر وظيفتك ثم استلم راتباً يومياً:",
    "│",
  ];
  for (const j of listJobs()) {
    lines.push(
      `│ *${j.slot}.* ${j.icon} *${j.name}* — 🍪 *${j.salary}*/يوم${j.minLevel > 0 ? ` · 🔒 Lv.${j.minLevel}+` : ""}`
    );
    lines.push(`│    > ${j.desc}`);
  }
  lines.push(
    "│",
    `│ 📌 التقديم: *${prefix}وظيفة <رقم>* · الاستلام اليومي: *${prefix}راتب*`,
    `╰─┰─┰─╼ ${IDENTITY.signature} ╾─┰─┰─╯`
  );
  return lines.join("\n");
}

const handler = async (m, { command, text = "", prefix = "." }) => {
  const cmd = String(command || "").trim();

  if (cmd === "وظائف") {
    return m.reply(formatJobsList(prefix));
  }

  if (cmd === "وظيفة") {
    const res = await applyJob(m.sender, text);
    if (!res.ok) return m.reply(res.error);
    const prev = res.previous ? `\n│ ⤴️ تركت وظيفة: ${res.previous.icon} ${res.previous.name}` : "";
    return m.reply([
      "╭─┰─┰─╼ 🎉 تم التعيين بنجاح ╾─┰─┰─╮",
      `│ 💼 وظيفتك الجديدة: ${res.job.icon} *${res.job.name}*`,
      `│ 🍪 الراتب اليومي: *${res.job.salary}* كوكيز${prev}`,
      `│ ✅ استلم راتبك الآن عبر: *${prefix}راتب*`,
      `╰─┰─┰─╼ ${IDENTITY.signature} ╾─┰─┰─╯`,
    ].join("\n"));
  }

  if (cmd === "راتب") {
    const res = await claimSalary(m.sender);
    if (!res.ok) return m.reply(res.error);
    const badges = formatRewardBadges(res.grant);
    return m.reply([
      "╭─┰─┰─╼ 💰 راتبك اليومي ╾─┰─┰─╮",
      `│ 💼 ${res.job.icon} *${res.job.name}*`,
      `│ ✨ حصلت على:${badges}`,
      `│ 🍪 +${res.grant.cookiesAdded} كوكيز · 🌟 +${res.grant.xpAdded} نقطة خبرة`,
      `│ ⏳ الراتب القادم بعد 24 ساعة`,
      `╰─┰─┰─╼ ${IDENTITY.signature} ╾─┰─┰─╯`,
    ].join("\n"));
  }
};

handler.command = ["وظائف", "وظيفة", "راتب"];
handler.category = "bank";
handler.usage = ["وظائف", "وظيفة <رقم>", "راتب"];
handler.desc = "نظام الوظائف والرواتب اليومية: اختر وظيفة حسب مستواك واستلم راتبك كل 24 ساعة";

export default handler;
