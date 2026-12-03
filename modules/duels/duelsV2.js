/**
 * ⚔️ MUSASHI BOT · modules/duels/duelsV2.js
 * تطوير ساحة المبارزات (نمط Toki بحقوق AHMED MAGDI):
 * - .دوري                → بطولة المجموعة: فتح/انضم/ابدأ/الغاء (أقواس إقصاء فردي)
 * - .رهان @عضو <مبلغ>     → مبارزة رهان بالكوكيز (قبول/الغاء) — الفائز يأخذ الوعاء
 * - .انتقام               → إعادة مباراة فورية ضد آخر خصم
 * مخازن جلسات منفصلة تماماً عن نواة المبارزات — لا تداخل مع أي نظام آخر.
 */
import { IDENTITY } from "../../core/theme.js";
import { checkGroupScopeForFeature } from "../../core/groupRoles.js";
import { normalizeArabic } from "../../core/normalizeArabic.js";
import { MENU_BORDER, circled, creditLine } from "../../core/menuStyle.js";
import {
  buildCombatProfile,
  createDuelChallenge,
  getDuelHistory,
  simulateDuelCombat,
  recordSimulatedDuelResult,
} from "../../core/duels.js";
import { grantReward, unlockAchievement } from "../../core/samurai.js";
import { earnCookies, spendCookies } from "../../core/economy.js";
import { withLock } from "../../core/locks.js";

const TOURNAMENT_SIGNUP_MS = 90 * 1000;
const TOURNAMENT_MAX_PLAYERS = 8;
const STAKE_MIN = 100;
const STAKE_TIMEOUT_MS = 90 * 1000;

function sessionsStore(key) {
  global[key] ??= new Map();
  return global[key];
}

function box(title, rows, mentions = []) {
  return {
    text: [
      MENU_BORDER,
      `┃⌯⚔️︙ 〘 ${title} 〙`,
      MENU_BORDER,
      ...rows,
      MENU_BORDER,
      `> *${IDENTITY.signature}*`,
      `> ${creditLine()}`,
    ].join("\n"),
    mentions,
  };
}

function usageBox(title, rows) {
  return box(title, rows).text;
}

function combatPower(jid, name) {
  const p = buildCombatProfile(jid, name);
  return {
    profile: p,
    power: p.maxHp + p.atk * 3 + p.def * 2 + p.spd,
  };
}

// 🎬 محاكاة قتال كاملة (بديل RNG الصرف power * (0.75 + random*0.5))
// تشمل: تبادل أدوار بالسرعة + مهارات + انفجارات + دفاع + توازن فرق القوى
function resolveMatch(pa, pb) {
  return simulateDuelCombat(pa.profile, pb.profile, { maxRounds: 40 });
}

async function recordSim(winner, loser, rounds, chatId) {
  try {
    await recordSimulatedDuelResult({
      chatId,
      winnerJid: winner.jid,
      winnerName: winner.name,
      winnerChar: winner.profile.charName,
      loserJid: loser.jid,
      loserName: loser.name,
      loserChar: loser.profile.charName,
      rounds,
      source: "duelsV2",
    });
  } catch {}
}

function nameOf(jid) {
  return `@${String(jid || "").split("@")[0]}`;
}

// ─── البطولة ───
function tournamentStatus(session) {
  const names = session.players.map((p) => `@${p.jid.split("@")[0]}`);
  const tPot = (session.entryFee || 0) * session.players.length;
  const tFeeLine = (session.entryFee || 0) > 0
    ? `> 💰 رسوم الدخول: *${session.entryFee}* كوكيز · الوعاء: *${tPot}* كوكيز للفائز 🏅`
    : `> 🆓 مشاركة مجانية`;
  return usageBox("بـطـولـة الـسـاحـة", [
    `> 🏆 *البطولة مفتوحة للتسجيل!*`,
    `> 👑 المضيف: @${session.hostJid.split("@")[0]}`,
    `> 🥋 المشاركون (${session.players.length}/${TOURNAMENT_MAX_PLAYERS}): ${names.join(" · ")}`,
    tFeeLine,
    `> ⏳ تبدأ تلقائياً بعد 90 ثانية أو عند: *.دوري ابدأ*`,
    "",
    `> ✍️ للانضمام: *.دوري انضم*`,
    `> 🛑 للإلغاء (المضيف): *.دوري الغاء*`,
  ], session.players.map((p) => p.jid));
}

async function refundTournamentEntries(session) {
  // 🛡️ إضافي (RPG Overhaul): إعادة رسوم الدخول عند الإلغاء أو عدم اكتمال العدد.
  const fee = Number(session?.entryFee || 0);
  if (!fee || !Array.isArray(session?.players)) return;
  for (const p of session.players) {
    try { await withLock(`tournament:fee:${p.jid}`, async () => { earnCookies(p.jid, fee, { type: "tournament_refund", note: "إعادة رسوم بطولة" }); }); } catch {}
  }
}

async function startTournament(conn, chatId, session) {
  if (!session || session.phase !== "signup") return;
  if (session.players.length < 2) {
    sessionsStore("__mstTournaments").delete(chatId);
    await refundTournamentEntries(session);
    await conn.sendMessage(chatId, box("بـطـولـة مُلغاة", [
      `> ❌ لم ينضم عدد كافٍ من المشاركين (يلزم شخصان على الأقل).`,
      `> 💡 أعِد المحاولة: *.دوري*`,
    ])).catch(() => {});
    return;
  }
  session.phase = "running";
  const players = [...session.players];
  let round = 1;
  await conn.sendMessage(chatId, box("انـطـلـاق الـبـطـولـة", [
    `> 🏆 عدد المشاركين: *${players.length}*`,
`> ⚔️ تُحسَم المباريات بمحاكاة قتال كاملة (أدوار بالسرعة + مهارات + انفجارات + موازنة القوى)!`,
    `> 📊 القوة: ${players.map((p) => `${nameOf(p.jid)} (${combatPower(p.jid, p.name).power})`).join(" · ")}`,
  ], players.map((p) => p.jid))).catch(() => {});

  const runRound = async (contenders) => {
    if (contenders.length === 1) {
      const champ = contenders[0];
      session.phase = "done";
      sessionsStore("__mstTournaments").delete(chatId);
      // 💰 الوعاء: رسوم الدخول × عدد المشاركين → للفائز (إضافي — جوائز البطولة القديمة كما هي).
      const tPot = Math.max(0, Math.floor((session.entryFee || 0) * session.players.length));
      if (tPot > 0) {
        try { await withLock(`tournament:fee:${champ.jid}`, async () => { earnCookies(champ.jid, tPot, { type: "tournament_pot", note: "وعاء بطولة المجموعة" }); }); } catch {}
      }
      const grant = grantReward(champ.jid, {
        xp: 250,
        cookies: 150,
        source: "tournament",
        eventId: `tournament:${champ.jid}:${Date.now()}`,
      });
      unlockAchievement(champ.jid, "tournament_champion");
      const runnerUp = (session.finalists || []).find((f) => f.jid !== champ.jid);
      if (runnerUp) {
        grantReward(runnerUp.jid, {
          xp: 90,
          cookies: 45,
          source: "tournament",
          eventId: `tournament:${runnerUp.jid}:${Date.now()}`,
        });
      }
      await conn.sendMessage(chatId, box("نـتـيـجـة الـبـطـولـة", [
        `> 🏆 *بطل البطولة:* ${nameOf(champ.jid)} 🎉`,
        ...(tPot > 0 ? [`> 🏅 *وعاء الرسوم:* +${tPot} 🍪 (إضافة لجائزة البطل)`] : []),
        `> 🥈 الوصيف: ${runnerUp ? nameOf(runnerUp.jid) : "—"}`,
        `> 🎁 *جائزة البطل:* +${grant.xpAdded} XP · +${grant.cookiesAdded} 🍪${grant.leveledUp ? " · 🆙 رفعة مستوى!" : ""}`,
        `> 💡 بطولة جديدة: *.دوري*`,
      ], [champ.jid, runnerUp?.jid].filter(Boolean))).catch(() => {});
      return;
    }
    const next = [];
    const pairs = [];
    for (let i = 0; i < contenders.length - 1; i += 2) pairs.push([contenders[i], contenders[i + 1]]);
    if (contenders.length % 2 === 1) next.push(contenders[contenders.length - 1]);
    const lines = pairs.map(([a, b], i) => `> *${circled(i + 1)} ➥/${nameOf(a.jid)} ⚔️ ${nameOf(b.jid)}*`);
    await conn.sendMessage(chatId, box(`الـجـولـة ${round}`, [
      ...lines,
      ...(next.length ? [`> 🎫 *${nameOf(next[0].jid)}* يمرّ مباشرة في هذه الجولة`] : []),
    ], pairs.flat().map((p) => p.jid).concat(next.map((p) => p.jid)))).catch(() => {});
    for (const [a, b] of pairs) {
      const pa = combatPower(a.jid, a.name);
      const pb = combatPower(b.jid, b.name);
      const sim = resolveMatch(pa, pb);
      const winner = sim.winnerIsA ? a : b;
      const loser = sim.winnerIsA ? b : a;
      await recordSim(winner, loser, sim.rounds, chatId);
      next.push(winner);
    }
    session.finalists = contenders.length === 2 ? [...contenders] : [...next];
    round += 1;
    setTimeout(() => runRound(next), 4000).unref?.();
  };

  runRound(players);
}

// ─── الموجّه الرئيسي ───
const handler = async (m, { conn, bot, command, text = "" }) => {
  const scopeCheck = checkGroupScopeForFeature("duels", m, bot);
  if (!scopeCheck.allowed) return m.reply(scopeCheck.message);

  const cmd = normalizeArabic(String(command || ""));
  const arg = String(text || "").trim();
  const sub = normalizeArabic(arg.split(/\s+/)[0] || "");
  const now = Date.now();
  const pushName = m.pushName || m.sender.split("@")[0];

  // 0) .بطولة
  if (cmd === normalizeArabic("دوري")) {
    if (!m.isGroup) return m.reply("🏆 البطولات تعمل داخل المجموعات فقط.");
    const store = sessionsStore("__mstTournaments");
    const session = store.get(m.chat);

    if (sub === "انضم" || sub === "دخول") {
      if (!session || session.phase !== "signup") return m.reply("🏆 لا توجد بطولة مفتوحة للتسجيل — ابدأ واحدة: *.دوري*");
      if (session.players.some((p) => p.jid === m.sender)) return m.reply("✅ أنت مسجّل في البطولة بالفعل!");
      if (session.players.length >= TOURNAMENT_MAX_PLAYERS) return m.reply(`🥋 البطولة ممتلئة (${TOURNAMENT_MAX_PLAYERS} مشارك).`);
      // 💰 رسوم الدخول (RPG Overhaul): تُخصم عند الانضمام وتُعاد عند الإلغاء.
      if ((session.entryFee || 0) > 0) {
        const paid = await withLock(`tournament:fee:${m.sender}`, () =>
          spendCookies(m.sender, session.entryFee, { type: "tournament_entry", note: "رسوم دخول بطولة المجموعة" })
        );
        if (paid.locked) return m.reply("⏳ جاري معالجة رسوم الدخول، انتظر لحظة.");
        if (!paid.result?.ok) return m.reply(`🍪 رسوم الدخول *${session.entryFee}* كوكيز و${paid.result?.error || "رصيدك غير كافٍ"}.`);
      }
      session.players.push({ jid: m.sender, name: pushName });
      return m.reply(tournamentStatus(session));
    }

    if (sub === normalizeArabic("ابدأ")) {
      if (!session || session.phase !== "signup") return m.reply("🏆 لا توجد بطولة قيد التسجيل الآن.");
      if (session.hostJid !== m.sender) return m.reply("👑 بدء البطولة لمضيفها فقط.");
      await startTournament(conn, m.chat, session);
      return;
    }

    if (sub === "الغاء" || sub === "الغاء_بطولة") {
      if (!session) return m.reply("🏆 لا توجد بطولة نشطة.");
      if (session.hostJid !== m.sender) return m.reply("👑 إلغاء البطولة لمضيفها فقط.");
      clearTimeout(session.signupTimeout);
      await refundTournamentEntries(session);
      store.delete(m.chat);
      return m.reply("🛑 تم إلغاء البطولة" + ((session.entryFee || 0) > 0 ? " وإعادة رسوم الدخول لجميع المسجّلين." : "."));
    }

    if (session && session.phase === "signup") return m.reply(tournamentStatus(session));
    if (session && session.phase === "running") return m.reply("⚔️ بطولة هذه المجموعة جارية حالياً — انتظر النتيجة!");

    // 💰 رسوم اختيارية من المضيف: .دوري 500 → بطولة برسوم دخول 500 كوكيز (وعاء للفائز).
    const feeArg = Math.floor(Number(arg.split(/\s+/)[1]) || 0);
    if (feeArg < 0 || feeArg > 100000) return m.reply("❌ رسوم الدخول يجب أن تكون بين 0 و100,000 كوكيز.");
    const fresh = {
      chatId: m.chat,
      hostJid: m.sender,
      phase: "signup",
      entryFee: feeArg,
      players: [{ jid: m.sender, name: pushName }],
      createdAt: now,
      finalists: [],
    };
    fresh.signupTimeout = setTimeout(() => startTournament(conn, m.chat, fresh), TOURNAMENT_SIGNUP_MS).unref?.();
    store.set(m.chat, fresh);
    return m.reply(tournamentStatus(fresh));
  }

  // 1) .رهان
  if (cmd === normalizeArabic("رهان")) {
    if (!m.isGroup) return m.reply("🎲 مبارزات الرهان تعمل داخل المجموعات فقط.");
    const stakeStore = sessionsStore("__mstStakeDuels");

    if (sub === "قبول" || sub === "موافقه") {
      const pendingForMe = [...stakeStore.values()].find((s) => s.chatId === m.chat && s.targetJid === m.sender);
      if (!pendingForMe) return m.reply("🎲 لا يوجد رهان بانتظارك في هذه المجموعة.");
      if (Date.now() - pendingForMe.createdAt > STAKE_TIMEOUT_MS) {
        stakeStore.delete(`${pendingForMe.chatId}:${pendingForMe.challengerJid}`);
        return m.reply("⏳ انتهت مهلة الرهان — لم يُقبل في الوقت المحدد.");
      }
      stakeStore.delete(`${pendingForMe.chatId}:${pendingForMe.challengerJid}`);
      const { challengerJid, amount, challengerName } = pendingForMe;
      const me = ensureDuelUser(m.sender, pushName);
      const challenger = ensureDuelUser(challengerJid, challengerName);
      if (!me || !challenger) return m.reply("❌ تعذّر تحديد الحسابات.");
      if (Number(me.cookies || 0) < amount) return m.reply(`🍪 رصيدك لا يكفي لقبول الرهان! المطلوب: *${amount}* كوكيز.`);
      if (Number(challenger.cookies || 0) < amount) return m.reply("🍪 رصيد المُتحدّي لم يعد كافياً — أُلغي الرهان.");
      me.cookies = Number(me.cookies) - amount;
      challenger.cookies = Number(challenger.cookies) - amount;

      const a = combatPower(challengerJid, challengerName);
      const b = combatPower(m.sender, pushName);
      const sim = resolveMatch(a, b);
      const challengerWins = sim.winnerIsA;
      const winnerJid = challengerWins ? challengerJid : m.sender;
      const loserJid = challengerWins ? m.sender : challengerJid;
      const winnerProfile = challengerWins ? a.profile : b.profile;
      const loserProfile = challengerWins ? b.profile : a.profile;
      const winnerName = challengerWins ? challengerName : pushName;
      const loserName = challengerWins ? pushName : challengerName;
      await recordSim({ jid: winnerJid, name: winnerName, profile: winnerProfile }, { jid: loserJid, name: loserName, profile: loserProfile }, sim.rounds, m.chat);
      const pot = amount * 2;
      const winnerUser = ensureDuelUser(winnerJid);
      winnerUser.cookies = Number(winnerUser.cookies || 0) + pot;
      global.db?.touch?.();

      return conn.sendMessage(
        m.chat,
        {
          ...box("نـتـيـجـة رهـان الـمـبـارزة", [
            `> 💰 *الوعاء:* ${pot} 🍪 (رهان ${amount} من كل طرف)`,
            `> ⚔️ *محاكاة قتال كاملة:* ${sim.rounds} جولة — تبادل أدوار بالسرعة + مهارات + انفجارات`,
            `> 🥇 *فاز بشخصية:* ${winnerProfile.charName}${winnerProfile.signatureMatched ? " 🤝 توافق سلاح التوقيع!" : ""}`,
            "",
            `> 🏆 *الفائز:* ${nameOf(winnerJid)} — ربح *${pot} 🍪*! 🎉`,
            `> 💀 *الخاسر:* ${nameOf(loserJid)} — خسر رهانه`,
            "",
            `> 🎲 للثأر: *.انتقام*`,
          ], [challengerJid, m.sender]),
          quoted: m,
        }
      );
    }

    if (sub === "الغاء") {
      if (stakeStore.has(`${m.chat}:${m.sender}`)) {
        stakeStore.delete(`${m.chat}:${m.sender}`);
        return m.reply("🛑 تم إلغاء رهانك قبل القبول.");
      }
      return m.reply("🎲 لا يوجد رهان منك بانتظار القبول.");
    }

    const target = m.mentionedJid?.[0] || m.quoted?.sender;
    const amount = Math.floor(Number((arg.match(/\d+/) || [])[0]));
    if (!target || !amount) {
      return m.reply(usageBox("رهـان الـمـبـارزة", [
        `> ✍️ *الاستخدام:* .رهان @عضو <المبلغ>`,
        `> ✅ للقبول: يكتب المدعو *.رهان قبول* خلال 90 ثانية`,
        `> 🛑 للإلغاء: *.رهان الغاء*`,
        `> 💰 الحد الأدنى: *${STAKE_MIN}* كوكيز — الفائز يأخذ الوعاء كاملاً!`,
      ]));
    }
    if (target === m.sender) return m.reply("🪞 لا يمكنك المراهنة ضد نفسك!");
    if (amount < STAKE_MIN) return m.reply(`💰 الحد الأدنى للرهان: *${STAKE_MIN}* كوكيز.`);
    const me0 = ensureDuelUser(m.sender, pushName);
    if (!me0 || Number(me0.cookies || 0) < amount) {
      return m.reply(`🍪 رصيدك لا يكفي لهذا الرهان! رصيدك: *${Number(me0?.cookies || 0)}* كوكيز.`);
    }
    if ([...stakeStore.values()].some((s) => s.chatId === m.chat && (s.targetJid === target || s.challengerJid === target))) {
      return m.reply("⏳ في هذه المجموعة رهان معلّق يشمل أحد الطرفين — انتظر حسمه.");
    }
    const stake = {
      chatId: m.chat,
      challengerJid: m.sender,
      challengerName: pushName,
      targetJid: target,
      amount,
      createdAt: now,
    };
    stakeStore.set(`${m.chat}:${m.sender}`, stake);
    setTimeout(() => {
      const cur = stakeStore.get(`${m.chat}:${m.sender}`);
      if (cur === stake) stakeStore.delete(`${m.chat}:${m.sender}`);
    }, STAKE_TIMEOUT_MS).unref?.();
    return conn.sendMessage(
      m.chat,
      {
        ...box("تـحـدي رهـان!", [
          `> 🎲 ${nameOf(m.sender)} يتحدّى ${nameOf(target)} بمبلغ *${amount} 🍪*!`,
          `> ⏳ للقبول خلال 90 ثانية اكتب: *.رهان قبول*`,
          `> 🛑 للإلغاء: *.رهان الغاء*`,
          `> 💰 الفائز يأخذ الوعاء: *${amount * 2} 🍪*`,
        ], [m.sender, target]),
        quoted: m,
      }
    );
  }

  // 2) .انتقام — إعادة فورية ضد آخر خصم
  if (cmd === normalizeArabic("انتقام")) {
    const hist = getDuelHistory(15, m.sender);
    if (!hist.length) return m.reply("📜 ليس لديك مبارزات سابقة بعد — ابدأ واحدة: *.مبارزة @عضو*");
    const last = hist.find((h) => h.winnerJid === m.sender || h.loserJid === m.sender);
    if (!last) return m.reply("📜 لم أجد مبارزة سابقة لك في السجل.");
    const opponent = last.winnerJid === m.sender ? last.loserJid : last.winnerJid;
    if (!opponent) return m.reply("❌ تعذّر تحديد خصمك الأخير.");
    const res = createDuelChallenge({
      chatId: m.chat,
      challengerJid: m.sender,
      challengerName: pushName,
      targetJid: opponent,
    });
    if (!res.ok) return m.reply(`❌ ${res.error}`);
    const d = res.duel;
    return conn.sendMessage(
      m.chat,
      {
        text: [
          `🔥 *مباراة الثأر!*`,
          `╭─┈┈┈┈┈┈⦿ ⚔️ ⦿┈┈┈┈┈╮`,
          `┃ 🔴 الثأري: @${d.p1.jid.split("@")[0]} (${d.p1.charName})`,
          `┃ 🔵 الخصم: @${d.p2.jid.split("@")[0]} (${d.p2.charName})`,
          `┃ ⏳ مهلة الرد: 90 ثانية`,
          `╰─┈┈┈┈┈┈⦿ ⚔️ ⦿┈┈┈┈┈╯`,
          `✅ القبول: ${nameOf(d.p2.jid)} يكتب *.قبول_مبارزة*`,
          `❌ الرفض: *.رفض_مبارزة*`,
        ].join("\n"),
        mentions: [d.p1.jid, d.p2.jid],
      },
      { quoted: m }
    );
  }

  return m.reply(
    usageBox("سـاحـة الـمـبـارزات الـمـطـورة", [
      `> *${circled(1)} ➥/بطولة* — بطولة المجموعة (فتح/انضم/ابدأ/الغاء)`,
      `> *${circled(2)} ➥/رهان @عضو <مبلغ>* — مبارزة رهان بالكوكيز`,
      `> *${circled(3)} ➥/انتقام* — إعادة فورية ضد آخر خصم`,
      "",
      `> 💡 الأوامر الأصلية: .مبارزة · .قبول_مبارزة · .هجوم · .دفاع · .مهارة`,
    ])
  );
};

function ensureDuelUser(jid, fallbackName = "") {
  if (!global.db) global.db = {};
  if (!global.db.users || typeof global.db.users !== "object") global.db.users = {};
  global.db.users[jid] ??= {};
  const user = global.db.users[jid];
  user.cookies ??= 0;
  user.name ??= fallbackName;
  user.samurai ??= { registered: false, achievements: [], wins: 0, losses: 0 };
  return user;
}

handler.command = ["دوري", "رهان", "انتقام"];
handler.aliases = ["tournament", "bet", "rematch"];
handler.usage = ["دوري", "رهان @عضو <مبلغ>", "انتقام"];
handler.category = "duels";
handler.description = "ساحة المبارزات المطوّرة: بطولات المجموعة بالإقصاء الفردي، مبارزات الرهان بالكوكيز، ومباراة الثأر الفورية.";
handler.register = true;

export default handler;
