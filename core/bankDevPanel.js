/**
 * 🔱 MUSASHI BOT · core/bankDevPanel.js
 * لوحة تحكم المطور للبنك: إحصاءات مجمّعة من UltraDB الحقيقية (بلا أرقام وهمية وبلا أسرار).
 * يقرأ global.db.bank.accounts و global.db.users — للمالك فقط عبر مسار محمي بالتوكّن.
 * إضافي بالكامل — لا يعدّل core/devpanel.js ولا أي ملف قديم.
 */

const BANK_LOG_LIMIT = 5;
const TOP_HOLDERS_LIMIT = 10;

function num(v) {
  return Number(v) || 0;
}

function maskJid(jid) {
  const raw = String(jid || "").split("@")[0];
  if (raw.length <= 4) return `****`;
  return `${raw.slice(0, 3)}****${raw.slice(-3)}`;
}

/**
 * ملخص البنك الكامل للمطور:
 * accounts, totals, topHolders, features (شهادات/تأمين/حوالات مجدولة/أهداف ادخار/قروض),
 * recentOps (أحدث العمليات عبر كل الحسابات).
 */
export function collectBankDevStats({ now = Date.now() } = {}) {
  const bank = global.db?.bank || {};
  const accounts = bank.accounts && typeof bank.accounts === "object" ? bank.accounts : {};
  const users = global.db?.users && typeof global.db.users === "object" ? global.db.users : {};
  const certificatesStore = bank.certificates && typeof bank.certificates === "object" ? bank.certificates : {};
  const insuranceStore = bank.insurance && typeof bank.insurance === "object" ? bank.insurance : {};
  const scheduledStore = bank.scheduled && typeof bank.scheduled === "object" ? bank.scheduled : {};

  let balance = 0;
  let savings = 0;
  let wallet = 0;
  let goalsActive = 0;
  let goalsSaved = 0;
  let goalsTarget = 0;
  let certificatesActive = 0;
  let certificatesValue = 0;
  let insuranceActive = 0;
  let scheduledTransfers = 0;
  let accountsCount = 0;
  const holders = [];
  const recentOps = [];

  for (const [jid, acc] of Object.entries(accounts)) {
    if (!acc || typeof acc !== "object") continue;
    accountsCount += 1;
    balance += num(acc.balance);
    savings += num(acc.savings);
    wallet += num(users[jid]?.cookies);
    holders.push({ jid: maskJid(jid), balance: num(acc.balance), savings: num(acc.savings), wallet: num(users[jid]?.cookies) });

    for (const g of Array.isArray(acc.goals) ? acc.goals : []) {
      if (!g?.completedAt) goalsActive += 1;
      goalsSaved += num(g?.saved);
      goalsTarget += num(g?.target);
    }
    const log = Array.isArray(acc.log) ? acc.log : [];
    for (const entry of log.slice(-BANK_LOG_LIMIT)) {
      recentOps.push({ jid: maskJid(jid), at: num(entry?.at), type: String(entry?.type || "op"), amount: num(entry?.amount), note: String(entry?.note || "").slice(0, 40) });
    }
  }

  for (const list of Object.values(certificatesStore)) {
    for (const c of Array.isArray(list) ? list : []) {
      certificatesActive += 1;
      certificatesValue += num(c?.amount);
    }
  }
  for (const rec of Object.values(insuranceStore)) {
    if (num(rec?.until) > now) insuranceActive += 1;
  }
  for (const list of Object.values(scheduledStore)) {
    for (const t of Array.isArray(list) ? list : []) {
      if (String(t?.lastStatus || "") === "pending") scheduledTransfers += 1;
    }
  }

  const loans = bank.loans && typeof bank.loans === "object" ? bank.loans : {};
  let loansActive = 0;
  let loansOutstanding = 0;
  for (const list of Object.values(loans)) {
    for (const l of Array.isArray(list) ? list : []) {
      const remaining = num(l?.total) - num(l?.paid);
      if (remaining > 0) { loansActive += 1; loansOutstanding += remaining; }
    }
  }

  holders.sort((a, b) => (b.balance + b.savings) - (a.balance + a.savings));

  return {
    now,
    accountsCount,
    totals: {
      balance, savings, wallet,
      assets: balance + savings + wallet,
      goalsActive, goalsSaved, goalsTarget,
      certificatesActive, certificatesValue,
      insuranceActive, scheduledTransfers,
      loansActive, loansOutstanding,
      transfersAllTime: num(bank.stats?.transfers),
      transferredAllTime: num(bank.stats?.transferred),
    },
    topHolders: holders.slice(0, TOP_HOLDERS_LIMIT),
    recentOps: recentOps.sort((a, b) => b.at - a.at).slice(0, 12),
  };
}

/** إعادة ضبط حالة الاختبار. */
export function resetBankDevPanelForTests() {
  if (global.db?.bank) delete global.db.bank;
  if (global.db?.users) delete global.db.users;
}
