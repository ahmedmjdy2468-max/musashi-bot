/**
 * 🔱 MUSASHI BOT · lib/polish/welcome.js
 * ترحيب ذكي يكمّل core/welcome.js الحالي دون استبداله: يميّز العضو
 * العائد من الجديد، يقترح أول خطوات حقيقية، ويكشف موجات الانضمام
 * المفاجئة (raid) ليُعلم المشرفين بدل إغراق المجموعة بالترحيبات.
 * تنفيذ أصلي؛ النصوص قابلة للاستبدال بقوالب المجموعة الحالية.
 */
import { polishStore, touch } from "./store.js";
import { card } from "../ui/templates.js";

/**
 * نص ترحيب ذكي.
 * @param {object} o {name, groupName, joinCount, rules, seasonName, prefix, footer}
 * joinCount: كم مرة انضم هذا العضو لهذه المجموعة (١ = أول مرة).
 */
export function smartWelcome({ name = "عضو جديد", groupName = "المجموعة", joinCount = 1, rules = "", seasonName = "", prefix = ".", footer = "" } = {}) {
  const returning = Number(joinCount) > 1;
  const lines = returning
    ? [
        `عودة حميدة يا *${name}* 🌸`,
        `اشتقنا لك في *${groupName}*؛ مكانك محفوظ بيننا.`,
        `اكتب *${prefix}مهامي* لترى ما فاتك من مهام اليوم.`,
      ]
    : [
        `أهلاً بك يا *${name}* في *${groupName}* 🌸`,
        `خطواتك الأولى في الدوجو:`,
        `١) عرّف بنفسك بجملة قصيرة.`,
        `٢) اكتب *${prefix}اوامر* لاكتشاف قدرات البوت.`,
        `٣) اكتب *${prefix}يومي* لاستلام هديتك الأولى.`,
      ];
  if (seasonName) lines.push(`🏮 فعالية جارية: *${seasonName}* — اكتب *${prefix}موسم* للمشاركة.`);
  if (rules) lines.push({ gap: true }, `📜 *قوانين المجموعة:*`, rules);
  return card({ title: returning ? "عودة إلى الدوجو" : "عضو جديد في الدوجو", icon: "🌸", lines, footer });
}

/* ── تتبّع انضمامات: عدّاد عودة + كشف موجة (raid) ── */
function welcomeRoot(db) {
  const root = polishStore(db);
  if (!root.welcome || typeof root.welcome !== "object") root.welcome = { joins: {}, bursts: {} };
  if (!root.welcome.joins) root.welcome.joins = {};
  if (!root.welcome.bursts) root.welcome.bursts = {};
  return root.welcome;
}

/**
 * تسجيل انضمام عضو. يعيد {joinCount, isRaid, burstCount}.
 * isRaid=true عند ≥٥ انضمامات خلال دقيقتين لنفس المجموعة.
 */
export function noteJoin(chatId, jid, { db, now = Date.now(), raidWindowMs = 120_000, raidThreshold = 5 } = {}) {
  if (!chatId || !jid) return { joinCount: 1, isRaid: false, burstCount: 0 };
  const root = welcomeRoot(db);
  const key = `${chatId}|${jid}`;
  root.joins[key] = (Number(root.joins[key]) || 0) + 1;
  const burst = (root.bursts[chatId] || []).filter((t) => now - t < raidWindowMs);
  burst.push(now);
  root.bursts[chatId] = burst;
  touch(db);
  return { joinCount: root.joins[key], isRaid: burst.length >= raidThreshold, burstCount: burst.length };
}

export function joinCountOf(chatId, jid, { db } = {}) {
  return Number(welcomeRoot(db).joins[`${chatId}|${jid}`]) || 0;
}

/** رسالة تنبيه مشرفين عند موجة انضمام (بدل ترحيب فردي مكرر). */
export function raidAlert({ groupName = "المجموعة", burstCount = 0, footer = "" } = {}) {
  return card({
    title: "تنبيه حماية",
    icon: "🛡️",
    footer,
    lines: [
      `رُصدت موجة انضمام مفاجئة إلى *${groupName}*: ${burstCount} أعضاء خلال دقيقتين.`,
      `أوقفنا الترحيب الفردي مؤقتاً لمنع الإغراق.`,
      `يُنصح المشرفون بمراجعة الأعضاء الجدد وتفعيل *الحماية الذكية* عند الحاجة.`,
    ],
  });
}
