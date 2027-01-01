/**
 * ⚔️ MUSASHI BOT · modules/clanwars/clanwars.js
 * أوامر ساحة العشائر (قتالات العشائر + الأسلحة) — إضافية بالكامل.
 * الغاتشا رسميًا في /games/gacha وحدها: .غاتشا_ويب يفتحها مباشرة.
 *   .عشيرة ويب                 → رابط موقّع للصفحة الموحّدة (في الخاص بالمجموعات)
 *   .عشيرة انشاء <اسم>         → تأسيس (عبر core/samurai.js القائم بشروطه)
 *   .عشيرة انضمام <اسم>        → انضمام (عبر samurai)
 *   .عشيرة تحدي <اسم> [ساعات]  → تحدٍّ مجدول اختياريًا (قائد/ضابط)
 *   .عشيرة قبول | رفض          → الرد على التحدي
 *   .عشيرة حرب                 → حالة الحرب الحية
 *   .عشيرة هجوم [مهارة]        → هجوم من المحادثة (كاتانا/سهام/نار/درع/علاج)
 *   .عشيرة خزنة | تبرع <مبلغ>  → الخزنة والتبرعات
 *   .عشيرة ترقية <مبنى>        → راية/حصن/خزنة/معبد من الخزنة
 *   .عشيرة ضابط @عضو          → ترقية ضابط (القائد)
 *   .عشيرة صدارة               → صدارة الموسم
 *   .ترسانة                    → ساحة العشائر على تبويب الأسلحة
 *   .غاتشا_ويب                 → بوابة الغاتشا الرسمية /games/gacha
 */
import { createClan, joinClan } from "../../core/samurai.js";
import { formatBox, IDENTITY } from "../../core/theme.js";
import { normalizeArabic } from "../../core/normalizeArabic.js";
import { openWebviewButton, ctaUrlButton, sendInteractiveCard, webCtaFallback } from "../../lib/interactive.js";
import { clanWarsLink } from "../../lib/clanWarsWeb.js";
import { gameLink } from "../../lib/gamesWeb.js";
import { getClanWarsEngine } from "../../lib/clanwars/botStore.js";
import { SKILLS, BUILDINGS } from "../../lib/clanwars/engine.js";

const SKILL_ALIASES = { "كاتانا": "slash", "سيف": "slash", "سهام": "arrow", "سهم": "arrow", "نار": "fire", "تنين": "fire", "درع": "shield", "علاج": "heal", "شفاء": "heal" };
const BUILDING_ALIASES = { "راية": "banner", "حصن": "fort", "خزنة": "vault", "معبد": "temple" };

async function sendWebCard(m, conn, tab = "clans") {
  // الغاتشا لها صفحة رسمية واحدة — لا تبويب غاتشا داخل ساحة العشائر بعد الآن
  const isGacha = tab === "gacha";
  let url = isGacha
    ? gameLink("gacha", m.chat, m.sender, m.pushName || m.sender.split("@")[0])
    : clanWarsLink(m.chat, m.sender, m.pushName || m.sender.split("@")[0]);
  if (url && !isGacha && tab !== "clans") url += `&tab=${tab}`;
  const body = isGacha ? [
    "🎴 *بوابة الغاتشا الرسمية*",
    "> 🎴 سحب بنسب معلنة · أشرطة ضمان pity · سجل سحوبات · تعيين المفضلة",
    "> 🛠️ تطوير وأبراج وآثار — كل الغاتشا في صفحة واحدة",
    url ? "> 👇 افتح الصفحة من الزر الأخضر بالأسفل." : "> ⚙️ خدمة الموقع غير جاهزة بعد. اطلب من المالك تهيئتها ثم أعد المحاولة.",
  ].join("\n") : [
    "⚔️ *ساحة موساشي — العشائر والأسلحة*",
    "> 🏯 قتالات عشائر حية: تحديات · حروب · خزنة · صدارة موسم",
    "> 🗡️ أسلحة: مخزون · تجهيز · ترقية · تفكيك — والمجهّز يرفع ضررك في حرب العشائر",
    "> 🎴 الغاتشا في بوابتها الرسمية: اكتب .غاتشا",
    url ? "> 👇 افتح الصفحة من الزر الأخضر بالأسفل." : "> ⚙️ خدمة الموقع غير جاهزة بعد. اطلب من المالك تهيئتها ثم أعد المحاولة.",
  ].join("\n");
  const isGroup = String(m.chat || "").endsWith("@g.us");
  const target = isGroup ? m.sender : m.chat; // لا روابط موقّعة في المجموعات
  const fallbackText = url ? webCtaFallback(body, isGacha ? ".غاتشا_ويب" : ".عشيرة ويب") : body;
  try {
    await sendInteractiveCard(conn, target, {
      title: isGacha ? "🎴 بوابة الغاتشا الرسمية" : "⚔️ العشائر والأسلحة",
      body, fallbackBody: fallbackText, footer: IDENTITY.signature,
      buttons: url ? [openWebviewButton(isGacha ? "🎴 افتح الغاتشا" : "⚔️ افتح الساحة", url), ctaUrlButton("🌐 فتح في المتصفح", url)] : [],
    }, isGroup ? null : m);
  } catch {
    if (!isGroup) return m.reply(fallbackText);
    await conn.sendMessage(m.sender, { text: fallbackText }).catch(() => {});
  }
  if (isGroup) return m.reply(isGacha ? "📩 أرسلت لك رابط بوابة الغاتشا الرسمية في الخاص 🎴" : "📩 أرسلت لك رابط ساحة العشائر والأسلحة في الخاص ⚔️");
}

const handler = async (m, { conn, args = [], command }) => {
  const cmd = normalizeArabic(command || "");
  if (cmd === normalizeArabic("غاتشا_ويب")) return sendWebCard(m, conn, "gacha");
  if (cmd === normalizeArabic("ترسانة")) return sendWebCard(m, conn, "weapons");
  if (cmd === normalizeArabic("اسلحة_ويب")) return sendWebCard(m, conn, "weapons");

  const sub = normalizeArabic(args[0] || "");
  const rest = args.slice(1).join(" ").trim();
  const eng = getClanWarsEngine();
  const idem = `wa:${m.key?.id || `${m.sender}:${Date.now()}`}`; // منع تكرار تنفيذ نفس الرسالة

  if (!sub || sub === normalizeArabic("ويب") || sub === normalizeArabic("ساحة")) return sendWebCard(m, conn);
  if (sub === normalizeArabic("انشاء") || sub === normalizeArabic("إنشاء")) {
    if (!rest) return m.reply("✍️ `.عشيرة انشاء <اسم العشيرة>`");
    const res = await createClan(m.sender, rest);
    if (!res.ok) return m.reply(`❌ ${res.error}`);
    getClanWarsEngine();
    return m.reply(formatBox("🏯 تأسست العشيرة!", [`*${res.clan.name}* جاهزة للحرب ⚔️`, "تحدَّ غيرك: `.عشيرة تحدي <اسم>` أو افتح `.عشيرة ويب`"], "🏯"));
  }
  if (sub === normalizeArabic("انضمام")) {
    if (!rest) return m.reply("✍️ `.عشيرة انضمام <اسم العشيرة>`");
    const res = await joinClan(m.sender, rest);
    if (!res.ok) return m.reply(`❌ ${res.error}`);
    getClanWarsEngine();
    return m.reply(`✅ انضممت إلى *${res.clan.name}* 🏯 — افتح \`.عشيرة ويب\` لخوض الحروب.`);
  }
  if (sub === normalizeArabic("تحدي")) {
    const parts = rest.split(/\s+/);
    const hours = Number(parts[parts.length - 1]);
    const hasHours = Number.isFinite(hours) && hours > 0 && parts.length > 1;
    const target = hasHours ? parts.slice(0, -1).join(" ") : rest;
    if (!target) return m.reply("✍️ `.عشيرة تحدي <اسم العشيرة> [بعد كم ساعة]`");
    const res = eng.challenge(m.sender, target, { startsInMs: hasHours ? hours * 3600 * 1000 : 0, idempotencyKey: idem });
    if (!res.ok) return m.reply(`❌ ${res.error}`);
    return m.reply(formatBox("🗡️ تحدٍّ معلن!", [
      `*${res.challenge.fromName}* ⚔️ *${res.challenge.toName}*`,
      hasHours ? `⏳ الحرب تبدأ بعد القبول بـ${hours} ساعة` : "🔥 الحرب تبدأ فور القبول",
      "يا قادة/ضباط الخصم: `.عشيرة قبول` أو `.عشيرة رفض`",
    ], "⚔️"));
  }
  if (sub === normalizeArabic("قبول") || sub === normalizeArabic("رفض")) {
    const res = eng.respondChallenge(m.sender, sub === normalizeArabic("قبول"), { idempotencyKey: idem });
    if (!res.ok) return m.reply(`❌ ${res.error}`);
    if (res.war) return m.reply(formatBox("🔥 بدأت الحرب!", [`*${res.war.a.name}* ❤️${res.war.a.hp} ⚔️ *${res.war.b.name}* ❤️${res.war.b.hp}`, "اهجم: `.عشيرة هجوم نار` أو من `.عشيرة ويب`"], "🔥"));
    return m.reply("🚫 رُفض التحدي. لا مكافآت ولا خسارة.");
  }
  if (sub === normalizeArabic("حرب") || sub === normalizeArabic("حالة")) {
    const st = eng.stateFor(m.sender);
    if (!st.clan) return m.reply("🏯 لست في عشيرة. `.عشيرة انضمام <اسم>` أو `.عشيرة انشاء <اسم>`");
    if (!st.war) return m.reply(`🏯 *${st.clan.name}* — لا حرب قائمة.\n🏦 الخزنة ${st.clan.treasury} · 🏅 تصنيف ${st.clan.rating} · ⭐ نقاط الموسم ${st.clan.seasonPoints}\nتحدَّ: \`.عشيرة تحدي <اسم>\``);
    const w = st.war;
    return m.reply(formatBox("⚔️ الحرب الحية", [
      `*${w.a.name}* ❤️ ${w.a.hp}/${w.a.maxHp}${w.a.shield ? " 🛡️" : ""}`,
      `*${w.b.name}* ❤️ ${w.b.hp}/${w.b.maxHp}${w.b.shield ? " 🛡️" : ""}`,
      `🔁 الجولة ${w.round} · ⚡ طاقتك ${st.me.energy ?? "—"}/100`,
      "اهجم: `.عشيرة هجوم` (كاتانا/سهام/نار/درع/علاج)",
    ], "⚔️"));
  }
  if (sub === normalizeArabic("هجوم")) {
    const skill = SKILL_ALIASES[normalizeArabic(rest)] || "slash";
    const res = eng.attack(m.sender, skill, { idempotencyKey: idem });
    if (!res.ok) return m.reply(`❌ ${res.error}`);
    const lines = [res.event.text, `⚡ طاقتك المتبقية: ${res.energy}/100`];
    if (res.finished) lines.push(res.finished.winnerName ? `🏆 حُسمت الحرب لصالح *${res.finished.winnerName}* — غنيمة خزنة ${res.finished.loot} 🪙` : "🤝 انتهت الحرب بالتعادل");
    return m.reply(lines.join("\n"));
  }
  if (sub === normalizeArabic("خزنة")) {
    const st = eng.stateFor(m.sender);
    if (!st.clan) return m.reply("🏯 لست في عشيرة.");
    return m.reply(formatBox(`🏦 خزنة ${st.clan.name}`, [
      `💰 الرصيد: *${st.clan.treasury}* / ${st.clan.treasuryCap} 🪙`,
      ...Object.values(BUILDINGS).map((b) => `${b.icon} ${b.name}: Lv.${st.clan.buildings[b.id] || 0} — ${b.desc}`),
      "💝 تبرّع: `.عشيرة تبرع <مبلغ>` · ⬆️ ترقية: `.عشيرة ترقية حصن`",
    ], "🏦"));
  }
  if (sub === normalizeArabic("تبرع")) {
    const res = eng.donate(m.sender, Number(rest), { idempotencyKey: idem });
    return m.reply(res.ok ? `💝 تبرعت بـ*${res.amount}* 🪙 — خزنة عشيرتك الآن *${res.treasury}*` : `❌ ${res.error}`);
  }
  if (sub === normalizeArabic("ترقية")) {
    const building = BUILDING_ALIASES[normalizeArabic(rest)];
    if (!building) return m.reply("✍️ `.عشيرة ترقية <راية|حصن|خزنة|معبد>`");
    const res = eng.upgrade(m.sender, building, { idempotencyKey: idem });
    return m.reply(res.ok ? `⬆️ ${BUILDINGS[building].icon} ${BUILDINGS[building].name} أصبح Lv.${res.level} (خصم ${res.cost} من الخزنة)` : `❌ ${res.error}`);
  }
  if (sub === normalizeArabic("ضابط")) {
    const target = (m.mentionedJid || [])[0] || (rest.replace(/\D/g, "") ? `${rest.replace(/\D/g, "")}@s.whatsapp.net` : "");
    if (!target) return m.reply("✍️ `.عشيرة ضابط @عضو`");
    const res = eng.setOfficer(m.sender, target, true);
    return m.reply(res.ok ? "🎖️ تمت ترقية العضو إلى ضابط — يستطيع إعلان/قبول التحديات وترقية المباني." : `❌ ${res.error}`);
  }
  if (sub === normalizeArabic("صدارة")) {
    const board = eng.leaderboard(10);
    if (!board.length) return m.reply("🏆 الصدارة فارغة بعد — أسّس عشيرة وابدأ الحرب!");
    return m.reply(formatBox(`🏆 صدارة موسم ${eng.stateFor(m.sender).season}`,
      board.map((e, i) => `${["🥇", "🥈", "🥉"][i] || `${i + 1}.`} *${e.name}* — ⭐${e.seasonPoints} · 🏅${e.rating} · 🏆${e.wins}/${e.losses}`), "🏆"));
  }
  return m.reply([
    "⚔️ *أوامر العشائر والترسانة*",
    "`.عشيرة ويب` — ساحة العشائر والأسلحة · `.غاتشا_ويب` — بوابة الغاتشا الرسمية",
    "`.عشيرة انشاء/انضمام <اسم>` · `.عشيرة تحدي <اسم> [ساعات]`",
    "`.عشيرة قبول/رفض` · `.عشيرة حرب` · `.عشيرة هجوم [مهارة]`",
    "`.عشيرة خزنة/تبرع/ترقية/ضابط/صدارة` · `.ترسانة` للأسلحة",
    `المهارات: ${Object.values(SKILLS).map((s) => `${s.icon}${s.name}`).join(" · ")}`,
  ].join("\n"));
};

handler.command = ["عشيرة", "ترسانة", "غاتشا_ويب", "اسلحة_ويب"];
handler.usage = [".عشيرة ويب", ".عشيرة تحدي <اسم>", ".عشيرة هجوم", ".ترسانة"];
handler.category = "samurai";
handler.desc = "ساحة العشائر والأسلحة: قتالات عشائر حية + أسلحة تؤثر في ضرر الحرب. الغاتشا في بوابتها الرسمية (.غاتشا_ويب).";
export default handler;
