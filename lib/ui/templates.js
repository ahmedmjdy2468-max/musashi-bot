/**
 * 🔱 MUSASHI BOT · lib/ui/templates.js
 * قوالب رسائل موحّدة الهوية (تنفيذ أصلي): بطاقات، قوائم، أخطاء عربية واضحة،
 * تنسيق أرقام/عملة/مدد، وأزرار رد سريع بصيغة متوافقة مع lib/interactive.js.
 * لا تبعيات خارجية؛ كل الدوال نقية وقابلة للاختبار.
 */

export const UI = Object.freeze({
  top: (title, icon = "⚔️") => `╭─┈─┈─⟞ ${icon} ${title} ⟝─┈─┈─╮`,
  bottom: (icon = "⚔️") => `╰─┈─┈─⟞ ${icon} ⟝─┈─┈─╯`,
  divider: "┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈",
  bullet: "┃",
});

/** أرقام مجمّعة بفواصل آلاف (أرقام غربية لسهولة القراءة في واتساب). */
export function fmtNum(value) {
  const n = Math.trunc(Number(value) || 0);
  const sign = n < 0 ? "-" : "";
  return sign + String(Math.abs(n)).replace(/\B(?=(\d{3})+(?!\d))/g, ",");
}

/** عملة البوت: المون 🪙 文 مع صيغة عربية صحيحة تقريبياً للعدد. */
export function fmtCookies(value) {
  const n = Math.trunc(Number(value) || 0);
  const word = n === 1 ? "مون واحد" : n === 2 ? "مونان" : n <= 10 ? "مونات" : "مون";
  return n === 1 || n === 2 ? `🪙 ${word}` : `🪙 ${fmtNum(n)} ${word}`;
}

export function fmtXp(value) {
  return `⭐ ${fmtNum(value)} XP`;
}

/** مدة بالعربية: «ساعتان و٥ دقائق» بأرقام غربية. */
export function fmtDurationAr(ms) {
  const totalSec = Math.max(0, Math.ceil((Number(ms) || 0) / 1000));
  if (totalSec < 60) return `${totalSec} ثانية`;
  const days = Math.floor(totalSec / 86400);
  const hours = Math.floor((totalSec % 86400) / 3600);
  const minutes = Math.floor((totalSec % 3600) / 60);
  const parts = [];
  if (days) parts.push(days === 1 ? "يوم" : days === 2 ? "يومان" : `${days} أيام`);
  if (hours) parts.push(hours === 1 ? "ساعة" : hours === 2 ? "ساعتان" : `${hours} ساعات`);
  if (minutes && !days) parts.push(minutes === 1 ? "دقيقة" : minutes === 2 ? "دقيقتان" : `${minutes} دقائق`);
  return parts.join(" و") || "أقل من دقيقة";
}

/** شريط تقدم نصي ثابت العرض. */
export function progressBar(ratio, width = 10) {
  const w = Math.max(4, Math.min(20, Math.trunc(width) || 10));
  const r = Math.max(0, Math.min(1, Number(ratio) || 0));
  const filled = Math.round(r * w);
  return `${"▰".repeat(filled)}${"▱".repeat(w - filled)} ${Math.round(r * 100)}%`;
}

/**
 * بطاقة موحّدة. lines: مصفوفة نصوص (null/"" تُتخطى عدا "" الفاصلة الصريحة عبر {gap:true}).
 * footer: سطر ختامي اختياري (مثل توقيع البوت) يُطبع كاقتباس.
 */
export function card({ title, icon = "⚔️", lines = [], footer = "" } = {}) {
  const body = [];
  for (const line of lines) {
    if (line === null || line === undefined || line === false) continue;
    if (typeof line === "object" && line.gap) { body.push("┃"); continue; }
    for (const part of String(line).split("\n")) body.push(`┃ ${part}`);
  }
  const out = [UI.top(title, icon), ...body, UI.bottom(icon)];
  if (footer) out.push(`> *${footer}*`);
  return out.join("\n");
}

/** قائمة مرقّمة داخل بطاقة؛ items: [{title, desc}] */
export function listCard({ title, icon = "📋", items = [], footer = "", emptyText = "لا يوجد شيء هنا بعد." } = {}) {
  if (!items.length) return card({ title, icon, lines: [emptyText], footer });
  const lines = [];
  items.forEach((item, i) => {
    lines.push(`*${i + 1}.* ${item.title}`);
    if (item.desc) lines.push(`    _${item.desc}_`);
  });
  return card({ title, icon, lines, footer });
}

const ERROR_TEXT = Object.freeze({
  not_enough_cookies: "رصيدك من المون لا يكفي لإتمام هذا الطلب.",
  cooldown: "هذا الأمر في فترة انتظار. جرّب بعد قليل.",
  not_found: "لم أجد ما تبحث عنه. تحقق من الاسم أو الرقم وحاول مجدداً.",
  invalid_input: "المدخلات غير صحيحة. راجع صيغة الأمر في المساعدة.",
  group_only: "هذا الأمر يعمل داخل المجموعات فقط.",
  private_only: "هذا الأمر يعمل في المحادثة الخاصة فقط.",
  admin_only: "هذا الأمر للمشرفين فقط.",
  owner_only: "هذا الأمر لمالك البوت فقط.",
  self_target: "لا يمكنك تنفيذ هذا على نفسك.",
  daily_limit: "وصلت إلى الحد اليومي لهذا الأمر. عُد غداً.",
  already_done: "لقد أنجزت هذا من قبل، ولا يمكن تكراره الآن.",
  generic: "تعذّر إتمام الطلب الآن. أعد المحاولة بعد لحظات، وإن تكرر أرسل .شكوى للمطور.",
});

/** رسالة خطأ عربية واضحة مع تلميح اختياري (مثال استخدام). */
export function errorAr(code = "generic", { detail = "", hint = "" } = {}) {
  const base = ERROR_TEXT[code] || ERROR_TEXT.generic;
  const lines = [`❌ *${base}*`];
  if (detail) lines.push(detail);
  if (hint) lines.push(`💡 ${hint}`);
  return lines.join("\n");
}

export function successAr(text, detail = "") {
  return detail ? `✅ *${text}*\n${detail}` : `✅ *${text}*`;
}

export function cooldownAr(remainingMs, what = "هذا الأمر") {
  return `⏳ ${what} متاح بعد *${fmtDurationAr(remainingMs)}*.`;
}

/**
 * أزرار رد سريع بصيغة lib/interactive.js الحالية:
 * quickReplyButton(displayText, id) تنتج نفس الشكل؛ هنا نبني الشكل مباشرة
 * حتى لا تعتمد lib/ui على أي وحدة أخرى. الحد: ٣ أزرار، نص ≤ ٢٥ حرفاً.
 */
export function quickButtons(buttons = []) {
  return buttons
    .filter((b) => b && b.text && b.id)
    .slice(0, 3)
    .map((b) => ({
      name: "quick_reply",
      buttonParamsJson: JSON.stringify({
        display_text: String(b.text).slice(0, 25),
        id: String(b.id).slice(0, 100),
      }),
    }));
}

/** قصّ نص طويل بأمان مع علامة حذف (لمنع تجاوز حدود واتساب). */
export function truncateAr(text, max = 3500) {
  const s = String(text ?? "");
  if (s.length <= max) return s;
  return `${s.slice(0, Math.max(0, max - 1))}…`;
}
