/**
 * 🪪 MUSASHI BOT · lib/bank/identityMerge.js
 * توحيد هوية LID/PN لشخص واحد بهجرة آمنة لا تفقد أرصدة:
 * - الأساسي دائماً رقم الهاتف (PN @s.whatsapp.net) والبديل LID (@lid) فقط.
 * - الدمج صريح (لا تلقائي من رسالة): يُستدعى بعد إثبات أن الهويتين لشخص واحد.
 * - المحفظة والبنك والوديعة والخزنة تُجمع، والقروض تُنقل كما هي (لا إسقاط دين)،
 *   وBank ID الأساسي يبقى وبديله يُسجَّل متقاعداً، وعدادات اليوم تُجمع حتى
 *   لا يمنح الدمج حداً يومياً مضاعفاً.
 * - تحقق قبل/بعد: مجموع (محفظة+بنك+وديعة+خزنة−قروض) يجب أن يتساوى، وإلا
 *   تراجع كامل من لقطة. إعادة الاستدعاء آمنة (alreadyMerged)، وdryRun يعرض
 *   الخطة بلا أي تعديل. سجل تدقيق دائم في db.identityMerges.
 */
const PN_RE = /^\d{6,20}@s\.whatsapp\.net$/;
const LID_RE = /^\d{6,20}@lid$/;

const int = (v) => {
  const n = typeof v === "string" && /^-?\d+$/.test(v.trim()) ? Number(v.trim()) : Number(v);
  return Number.isFinite(n) ? Math.trunc(n) : 0;
};
const nonNeg = (v) => Math.max(0, int(v));
const walletOf = (user) => nonNeg(user?.mon) + nonNeg(user?.cookies);
const loanRemaining = (loan) => Math.max(0, int(loan?.total) - int(loan?.paid));

function totalsOf(db, jids) {
  const totals = { wallet: 0, bank: 0, savings: 0, vault: 0, loans: 0, xp: 0 };
  for (const jid of jids) {
    const user = db.users?.[jid];
    const acc = db.bank?.accounts?.[jid];
    totals.wallet += walletOf(user);
    totals.bank += nonNeg(acc?.balance);
    totals.savings += nonNeg(acc?.savings);
    totals.vault += nonNeg(acc?.vault?.amount);
    totals.xp += nonNeg(user?.xp);
    for (const loan of Array.isArray(db.bank?.loans?.[jid]) ? db.bank.loans[jid] : []) {
      if (loan?.status === "active" || loanRemaining(loan) > 0) totals.loans += loanRemaining(loan);
    }
  }
  totals.net = totals.wallet + totals.bank + totals.savings + totals.vault - totals.loans;
  return totals;
}

/** حلّ الهوية الأساسية لأي معرّف بعد الدمج (LID مدموج يعيد PN). */
export function resolveCanonicalJid(db, jid) {
  const target = db?.identityAliases?.[jid];
  return typeof target === "string" && PN_RE.test(target) ? target : jid;
}

/**
 * دمج حساب LID في حساب PN.
 * @returns {{ok:boolean, dryRun?:boolean, alreadyMerged?:boolean, before?:object, after?:object, error?:string}}
 */
export function mergeBankIdentities(db, { canonicalJid, aliasJid, now = Date.now(), dryRun = false } = {}) {
  if (!db || typeof db !== "object") return { ok: false, error: "قاعدة بيانات غير صالحة." };
  if (!PN_RE.test(String(canonicalJid || ""))) return { ok: false, error: "الهوية الأساسية يجب أن تكون رقم هاتف (PN)." };
  if (!LID_RE.test(String(aliasJid || ""))) return { ok: false, error: "الهوية البديلة يجب أن تكون LID." };
  if (canonicalJid === aliasJid) return { ok: false, error: "الهويتان متطابقتان." };

  const prior = db.identityMerges?.[aliasJid];
  if (prior) {
    return prior.canonical === canonicalJid
      ? { ok: true, alreadyMerged: true, before: prior.totals, after: prior.totals }
      : { ok: false, error: "هذا LID مدموج مسبقاً في هوية أساسية أخرى — رفض حمايةً للأرصدة." };
  }
  if (db.identityAliases?.[canonicalJid]) return { ok: false, error: "الهوية الأساسية نفسها بديل مدموج — رفض." };
  if (!db.users[aliasJid] && !db.bank.accounts[aliasJid]) {
    return { ok: false, error: "لا حساب للهوية البديلة — لا شيء لدمجه." };
  }

  const before = totalsOf(db, [canonicalJid, aliasJid]);
  if (dryRun) return { ok: true, dryRun: true, before, after: { ...before } };

  db.users ??= {};
  db.bank ??= { accounts: {}, loans: {}, stats: { transfers: 0, transferred: 0 } };
  db.bank.accounts ??= {};
  db.bank.loans ??= {};
  db.identityMerges ??= {};
  db.identityAliases ??= {};

  // لقطة تراجع للشرائح المتأثرة فقط
  const snapshot = structuredClone({
    users: { [canonicalJid]: db.users[canonicalJid], [aliasJid]: db.users[aliasJid] },
    accounts: { [canonicalJid]: db.bank.accounts[canonicalJid], [aliasJid]: db.bank.accounts[aliasJid] },
    loans: { [canonicalJid]: db.bank.loans[canonicalJid], [aliasJid]: db.bank.loans[aliasJid] },
    transactions: db.transactions ? { [canonicalJid]: db.transactions[canonicalJid], [aliasJid]: db.transactions[aliasJid] } : undefined,
  });

  try {
    const user = db.users[canonicalJid] ??= { mon: 0, xp: 0, level: 0 };
    const aliasUser = db.users[aliasJid] || {};
    const acc = db.bank.accounts[canonicalJid] ??= { balance: 0, savings: 0, createdAt: now, job: null, loanId: null };
    const aliasAcc = db.bank.accounts[aliasJid] || {};

    const walletSum = walletOf(user) + walletOf(aliasUser);
    const balanceSum = nonNeg(acc.balance) + nonNeg(aliasAcc.balance);
    const savingsSum = nonNeg(acc.savings) + nonNeg(aliasAcc.savings);
    const xpSum = nonNeg(user.xp) + nonNeg(aliasUser.xp);
    // حقول بديلة لا يملكها الأساسي تُنسخ كما هي (لا فقد صامت)
    for (const [k, v] of Object.entries(aliasUser)) if (!(k in user)) user[k] = v;
    for (const [k, v] of Object.entries(aliasAcc)) if (!(k in acc)) acc[k] = v;

    user.mon = walletSum;
    delete user.cookies;
    user.xp = xpSum;
    user.level = Math.max(nonNeg(user.level), nonNeg(aliasUser.level));
    if (aliasUser.inventory && typeof aliasUser.inventory === "object") {
      user.inventory ??= {};
      for (const [item, count] of Object.entries(aliasUser.inventory)) {
        user.inventory[item] = nonNeg(user.inventory[item]) + nonNeg(count);
      }
    }

    acc.balance = balanceSum;
    acc.savings = savingsSum;
    acc.vault = {
      amount: nonNeg(acc.vault?.amount) + nonNeg(aliasAcc.vault?.amount),
      lockedUntil: Math.max(int(acc.vault?.lockedUntil), int(aliasAcc.vault?.lockedUntil)),
      lockedAt: Math.min(int(acc.vault?.lockedAt) || now, int(aliasAcc.vault?.lockedAt) || now),
    };
    acc.log = [...(Array.isArray(acc.log) ? acc.log : []), ...(Array.isArray(aliasAcc.log) ? aliasAcc.log : [])]
      .sort((a, b) => int(a?.at) - int(b?.at)).slice(-100);
    acc.idem = { ...(aliasAcc.idem || {}), ...(acc.idem || {}) };
    if (acc.daily && aliasAcc.daily && acc.daily.day === aliasAcc.daily.day) {
      for (const field of ["deposit", "withdraw", "transferOut"]) {
        acc.daily[field] = nonNeg(acc.daily[field]) + nonNeg(aliasAcc.daily[field]);
      }
      acc.daily.ops = [...(acc.daily.ops || []), ...(aliasAcc.daily.ops || [])].sort((a, b) => a - b);
    }
    if (acc.credit || aliasAcc.credit) {
      acc.credit = {
        score: Math.max(int(acc.credit?.score), int(aliasAcc.credit?.score)),
        taken: nonNeg(acc.credit?.taken) + nonNeg(aliasAcc.credit?.taken),
        repaid: nonNeg(acc.credit?.repaid) + nonNeg(aliasAcc.credit?.repaid),
        late: nonNeg(acc.credit?.late) + nonNeg(aliasAcc.credit?.late),
        lastRepaidAt: Math.max(int(acc.credit?.lastRepaidAt), int(aliasAcc.credit?.lastRepaidAt)),
      };
    }
    acc.createdAt = Math.min(int(acc.createdAt) || now, int(aliasAcc.createdAt) || now);
    if (aliasAcc.bankId && aliasAcc.bankId !== acc.bankId) {
      acc.retiredBankIds = [...new Set([...(acc.retiredBankIds || []), aliasAcc.bankId])];
    }

    const loans = [
      ...(Array.isArray(db.bank.loans[canonicalJid]) ? db.bank.loans[canonicalJid] : []),
      ...(Array.isArray(db.bank.loans[aliasJid]) ? db.bank.loans[aliasJid] : []),
    ];
    if (loans.length) db.bank.loans[canonicalJid] = loans;

    if (db.transactions && Array.isArray(db.transactions[aliasJid])) {
      db.transactions[canonicalJid] = [
        ...(Array.isArray(db.transactions[canonicalJid]) ? db.transactions[canonicalJid] : []),
        ...db.transactions[aliasJid],
      ].sort((a, b) => int(a?.at) - int(b?.at)).slice(-50);
    }

    const after = totalsOf(db, [canonicalJid, aliasJid]);
    // قبل حذف البديل يجب أن يبقى المجموع كما هو تماماً (البديل ما يزال محسوباً
    // في totalsOf، لذا نتحقق من الأساسي وحده بعد النقل)
    const canonicalAfter = totalsOf(db, [canonicalJid]);
    if (canonicalAfter.net !== before.net || canonicalAfter.wallet !== before.wallet
      || canonicalAfter.bank !== before.bank || canonicalAfter.savings !== before.savings
      || canonicalAfter.vault !== before.vault || canonicalAfter.loans !== before.loans
      || canonicalAfter.xp !== before.xp) {
      throw new Error("identity_merge_total_mismatch");
    }
    void after;

    delete db.users[aliasJid];
    delete db.bank.accounts[aliasJid];
    delete db.bank.loans[aliasJid];
    if (db.transactions) delete db.transactions[aliasJid];

    db.identityAliases[aliasJid] = canonicalJid;
    db.identityMerges[aliasJid] = { canonical: canonicalJid, at: now, totals: before };
    db.touch?.();
    return { ok: true, before, after: canonicalAfter };
  } catch (error) {
    // تراجع كامل: لا نصف دمج أبداً
    for (const [jid, value] of Object.entries(snapshot.users)) {
      if (value === undefined) delete db.users[jid]; else db.users[jid] = value;
    }
    for (const [jid, value] of Object.entries(snapshot.accounts)) {
      if (value === undefined) delete db.bank.accounts[jid]; else db.bank.accounts[jid] = value;
    }
    for (const [jid, value] of Object.entries(snapshot.loans)) {
      if (value === undefined) delete db.bank.loans[jid]; else db.bank.loans[jid] = value;
    }
    if (snapshot.transactions && db.transactions) {
      for (const [jid, value] of Object.entries(snapshot.transactions)) {
        if (value === undefined) delete db.transactions[jid]; else db.transactions[jid] = value;
      }
    }
    return { ok: false, error: `تعذّر الدمج بأمان وتُراجع عنه كاملاً — لم يتغير أي رصيد. (${String(error?.message || error).slice(0, 80)})` };
  }
}
