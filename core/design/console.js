/**
 * 🔱 MUSASHI BOT · core/design/console.js
 * شاشة تشغيل البوت الاحترافية (Chalk · Figlet · Boxen · CLI-Table3 · Ora)
 * متوافقة بالكامل مع بيئة Wispbyte (سواء TTY تفاعلي أو سجلات حاوية غير تفاعلية).
 */
import chalk from "chalk";

async function safeImport(name) {
  try {
    const mod = await import(name);
    return mod.default || mod;
  } catch {
    return null;
  }
}

const cPurple = chalk.hex("#A855F7");
const cGold = chalk.hex("#F5C542");
const cCyan = chalk.hex("#22D3EE");
const cGreen = chalk.hex("#10B981");
const cRed = chalk.hex("#EF4444");
const cAmber = chalk.hex("#F59E0B");
const cMuted = chalk.hex("#94A3B8");

function ts() {
  const now = new Date();
  return cMuted(`[${now.toTimeString().slice(0, 8)}]`);
}

export function logInfo(scope, msg) {
  console.log(`${ts()} ${cCyan("ℹ")} ${cPurple.bold(`[${scope}]`)} ${msg}`);
}

export function logSuccess(scope, msg) {
  console.log(`${ts()} ${cGreen("✔")} ${cGold.bold(`[${scope}]`)} ${cGreen(msg)}`);
}

export function logWarn(scope, msg) {
  console.warn(`${ts()} ${cAmber("▲")} ${cAmber.bold(`[${scope}]`)} ${msg}`);
}

export function logError(scope, err) {
  const text = err?.message || String(err);
  console.error(`${ts()} ${cRed("✖")} ${cRed.bold(`[${scope}]`)} ${cRed(text)}`);
}

export async function createSpinner(text) {
  // نتجنب استخدام تسلسلات مسح الأسطر التفاعلية (ESC[1A) لأنها تشوّه طرفيات الويب في Spaceify و Wispbyte وتُخفي كود الربط
  logInfo("BOOT", text);
  return {
    succeed: (m) => logSuccess("BOOT", m || text),
    fail: (m) => logError("BOOT", m || text),
    warn: (m) => logWarn("BOOT", m || text),
    stop: () => {},
  };
}

/**
 * طباعة شاشة التشغيل الاحترافية الكاملة (شعار MUSASHI + جدول الحالة المباشرة)
 */
export async function renderStartupScreen({
  botName = "MUSASHI BOT",
  version = "5.0.0",
  connectionStatus = "جاري الاتصال بواتساب...",
  dbStatus = "متصلة ✅",
  usersCount = 0,
  groupsCount = 0,
  modulesCount = 0,
  ownerPhone = "-",
  botPhone = "-",
} = {}) {
  const figlet = await safeImport("figlet");
  const boxen = await safeImport("boxen");
  const Table = await safeImport("cli-table3");

  let banner = "  ⚔️  M U S A S H I   B O T  ⚔️";
  if (figlet?.textSync) {
    try {
      banner = figlet.textSync("MUSASHI", { font: "Standard", horizontalLayout: "fitted" });
    } catch {}
  }

  // تلوين خطوط الشعار بتدرج بنفسجي → ذهبي
  const coloredBanner = banner
    .split("\n")
    .map((line, i) => (i % 2 === 0 ? cPurple.bold(line) : cGold.bold(line)))
    .join("\n");

  const subtitle = cGold(`  🔱 ${botName} v${version} — Cyber-Samurai Edition  |  Node ${process.version}`);

  if (boxen) {
    console.log(
      boxen(`${coloredBanner}\n${subtitle}`, {
        padding: { top: 0, bottom: 0, left: 2, right: 2 },
        margin: { top: 1, bottom: 0, left: 0, right: 0 },
        borderStyle: "double",
        borderColor: "magenta",
      })
    );
  } else {
    console.log(`\n${coloredBanner}\n${subtitle}\n`);
  }

  const ramMB = Math.round(process.memoryUsage().rss / 1024 / 1024);
  const rows = [
    [cGold("حالة الاتصال"), cCyan(connectionStatus)],
    [cGold("قاعدة البيانات"), cGreen(dbStatus)],
    [cGold("المستخدمون / المجموعات"), cPurple(`${usersCount} مستخدم  ·  ${groupsCount} مجموعة`)],
    [cGold("الوحدات المحمّلة"), cCyan(`${modulesCount} وحدة فعّالة`)],
    [cGold("رقم البوت / المالك"), cMuted(`${botPhone}  /  ${ownerPhone}`)],
    [cGold("الذاكرة / البيئة"), cGreen(`${ramMB} MB RAM  ·  Wispbyte Ready`)],
  ];

  if (Table) {
    const table = new Table({
      head: [cGold.bold("العنصر"), cPurple.bold("الحالة الحالية")],
      style: { head: [], border: ["magenta"] },
      colWidths: [28, 44],
    });
    for (const r of rows) table.push(r);
    console.log(table.toString());
  } else {
    for (const [k, v] of rows) console.log(`  ${k}: ${v}`);
  }
}

export default {
  logInfo,
  logSuccess,
  logWarn,
  logError,
  createSpinner,
  renderStartupScreen,
};
