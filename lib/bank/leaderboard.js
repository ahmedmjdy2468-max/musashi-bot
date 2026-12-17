/**
 * 👑 MUSASHI BOT · lib/bank/leaderboard.js
 * قائمة الصدارة (top): أغنى المحاربين + أقوى المحاربين.
 * - الثروة الصافية = محفظة + حساب + وديعة + خزنة − دين قائم (لا تضخيم بالاقتراض!)
 * - القوة = مستوى×1000 + خبرة + قوة أسلحة + قوة شخصيات + تصنيف عشيرة
 * وحدة نقية: تقرأ db.users / db.bank / db.clans كما هي، لا تعدّل شيئاً.
 */
import { walletOf } from "./bankCore.js";
import { containsFullPhone } from "../../core/privacy.js";

export const MEDALS = ["🥇", "🥈", "🥉"];
const isUserJid = (jid) => typeof jid === "string" && !/@(g\.us|newsletter|broadcast)$/.test(jid);

function loanDebt(db, jid) {
  return (db?.bank?.loans?.[jid] || []).reduce((s, l) =>
    s + (l && l.status !== "closed" ? Math.max(0, (l.total || 0) - (l.paid || 0)) : 0), 0);
}

export function netWorthOf(db, jid) {
  const user = db?.users?.[jid] || {};
  const acc = db?.bank?.accounts?.[jid] || {};
  return walletOf(user) + Math.max(0, acc.balance || 0) + Math.max(0, acc.savings || 0)
    + Math.max(0, acc.vault?.amount || 0) - loanDebt(db, jid);
}

/** قوة المحارب من حقول البوت القائمة بأي شكل وُجدت (دفاعي، لا يفترض مخططاً واحداً). */
export function powerOf(db, jid) {
  const u = db?.users?.[jid] || {};
  let power = Math.max(0, u.level || 0) * 1000 + Math.max(0, u.xp || 0);
  const weapons = u.weapons?.inventory || u.weapons?.owned || u.arsenal?.weapons || [];
  for (const w of Array.isArray(weapons) ? weapons : [])
    power += Math.max(0, (w?.atk ?? w?.baseAtk ?? 0)) * 10 + Math.max(0, (w?.level || 1) - 1) * 40;
  const chars = u.gacha?.characters || u.gacha?.chars || u.characters || [];
  for (const c of Array.isArray(chars) ? chars : [])
    power += Math.max(0, (c?.atk || 0)) * 8 + Math.max(0, (c?.level || 1) - 1) * 30;
  if (Number.isFinite(Number(u.power))) power += Math.max(0, Number(u.power));
  // تصنيف العشيرة إن كان عضواً (db.clans كائن أو مصفوفة)
  const clans = Array.isArray(db?.clans) ? db.clans : Object.values(db?.clans || {});
  for (const clan of clans) {
    const members = clan?.members || [];
    const isMember = Array.isArray(members)
      ? members.some((m) => m === jid || m?.jid === jid)
      : Boolean(members?.[jid]);
    if (isMember) { power += Math.max(0, (clan.rating || 1000) - 1000); break; }
  }
  return Math.round(power);
}

/** اسم الصدارة الآمن: الاسم الحقيقي أو «محارب» — لا رقم ولا جزء رقم أبداً. */
function displayName(db, jid) {
  const u = db?.users?.[jid] || {};
  const raw = String(u.name || u.pushName || u.samurai?.displayName || "").trim();
  if (!raw || /^[+\d][\d\s\-()•]*$/.test(raw)) return "محارب";
  return raw.slice(0, 24);
}

/**
 * بناء الصدارة.
 * @returns {{rows: Array, total: number, me: object|null}}
 * rows: {rank, jid, name, value, medal, level} — me: صفّ الطالب وترتيبه حتى لو خارج القائمة.
 */
export function buildTop(db, { kind = "rich", limit = 10, me = null } = {}) {
  const score = kind === "power" ? powerOf : netWorthOf;
  const all = Object.keys(db?.users || {})
    .filter(isUserJid)
    .map((jid) => ({ jid, name: displayName(db, jid), value: score(db, jid), level: Math.max(0, db.users[jid]?.level || 0) }))
    .filter((r) => r.value > 0)
    .sort((a, b) => b.value - a.value || b.level - a.level || a.jid.localeCompare(b.jid));
  const rows = all.slice(0, limit).map((r, i) => ({ ...r, rank: i + 1, medal: MEDALS[i] || null }));
  let meRow = null;
  if (me) {
    const idx = all.findIndex((r) => r.jid === me);
    meRow = idx >= 0
      ? { ...all[idx], rank: idx + 1, medal: MEDALS[idx] || null, inTop: idx < limit }
      : { jid: me, name: displayName(db, me), value: score(db, me), level: Math.max(0, db?.users?.[me]?.level || 0), rank: null, inTop: false };
  }
  return { kind, rows, total: all.length, totalWealth: kind === "rich" ? all.reduce((s, r) => s + r.value, 0) : null, me: meRow };
}

const fmt = (n) => Math.round(n).toLocaleString("en");
function bar(value, max, width = 10) {
  if (!max) return "";
  const filled = Math.max(1, Math.round((value / max) * width));
  return "█".repeat(filled) + "░".repeat(width - filled);
}

/** نص واتساب جميل للصدارة (منصة تتويج + أشرطة + موقعك). */
export function topWhatsAppText(db, { kind = "rich", limit = 10, me = null } = {}) {
  const { rows, total, totalWealth, me: meRow } = buildTop(db, { kind, limit, me });
  const isRich = kind === "rich";
  const title = isRich ? "👑 أغنى محاربي الإمبراطورية" : "⚔️ أقوى محاربي الإمبراطورية";
  const unit = isRich ? "مون 🪙" : "قوة";
  if (!rows.length)
    return { text: `╭─┰─┰─╼ ${title} ╾─┰─┰─╮\n│ 📭 لا أحد على المنصة بعد!\n│ ابدأ عبر *.يومي* والمهام والألعاب وكن أول اسم يُنقش هنا.\n╰─┰─┰─╼ MUSASHI ╾─┰─┰─╯`, mentions: [] };
  const max = rows[0].value;
  const lines = [`╭─┰─┰─╼ ${title} ╾─┰─┰─╮`];
  if (isRich) lines.push(`│ 🏦 إجمالي الثروة الصافية: *${fmt(totalWealth)}* مون · ${total} محارب`);
  else lines.push(`│ 🏯 ${total} محارب في ساحة القوة`);
  lines.push("│");
  // خصوصية صارمة: لا منشن @رقم ولا أرقام كاملة — اسم العرض أو الرمز المقنّع فقط.
  const mentions = [];
  for (const r of rows) {
    const badge = r.medal || `*${r.rank}.*`;
    const crown = r.rank === 1 ? " 👑" : "";
    lines.push(`│ ${badge} ${r.name}${crown} — *${fmt(r.value)}* ${unit}`);
    if (r.rank <= 3) lines.push(`│    ${bar(r.value, max)} Lv.${r.level}`);
  }
  lines.push("│");
  if (meRow && !meRow.inTop) {
    lines.push(meRow.rank
      ? `│ 📍 موقعك: *#${meRow.rank}* من ${total} — *${fmt(meRow.value)}* ${unit}`
      : `│ 📍 موقعك: خارج التصنيف بعد — اجمع أول ${unit} وادخل الساحة!`);
  } else if (meRow?.inTop) {
    lines.push(`│ 📍 أنت على المنصة: *#${meRow.rank}* ${meRow.medal || ""} — حافظ على عرشك!`);
  }
  lines.push(isRich
    ? "│ 💡 الثروة الصافية تشمل المحفظة والحساب والوديعة والخزنة ناقص الدين."
    : "│ 💡 القوة = مستوى + خبرة + أسلحة + شخصيات + تصنيف عشيرتك.");
  lines.push("╰─┰─┰─╼ MUSASHI ╾─┰─┰─╯");
  return { text: lines.join("\n"), mentions };
}

/**
 * بطاقة SVG أصلية للصدارة (تُرسل صورة في واتساب عبر محوّل البوت أو تُعرض في الويب).
 * avatars اختيارية: خريطة (Map أو كائن) jid -> رابط صورة https أو data URI مضمّنة
 * (المضمّنة هي ما يرسمه sharp فعلًا). تُرسم صورة دائرية مقصوصة بجانب الاسم،
 * وغيابها/رفضها (رابط فيه رقم كامل مثلًا) = دائرة بحرف أول الاسم. لا رقم أبدًا.
 */
export function topCardSvg(db, { kind = "rich", limit = 10, me = null, avatars = null } = {}) {
  const { rows, me: meRow } = buildTop(db, { kind, limit, me });
  const isRich = kind === "rich";
  const esc = (s) => String(s).replace(/[<>&"]/g, (c) => ({ "<": "&lt;", ">": "&gt;", "&": "&amp;", '"': "&quot;" }[c]));
  const avatarOf = (jid) => {
    const raw = avatars instanceof Map ? avatars.get(jid) : avatars?.[jid];
    if (typeof raw !== "string" || !raw) return null;
    if (/^data:image\/(jpeg|png|webp|gif);base64,[A-Za-z0-9+/=]+$/.test(raw)) return raw;
    if (/^https:\/\//.test(raw) && !containsFullPhone(raw, [jid])) return raw;
    return null;
  };
  const W = 880, rowH = 64, H = 210 + rows.length * rowH + 70;
  const max = rows[0]?.value || 1;
  const medalFill = ["url(#gold)", "url(#silver)", "url(#bronze)"];
  const clips = rows.map((r, i) =>
    `<clipPath id="avclip${i}"><circle cx="736" cy="${190 + i * rowH + 26}" r="20"/></clipPath>`).join("");
  const rowsSvg = rows.map((r, i) => {
    const y = 190 + i * rowH;
    const w = Math.max(60, Math.round((r.value / max) * 380));
    const medal = i < 3
      ? `<circle cx="812" cy="${y + 26}" r="24" fill="${medalFill[i]}" stroke="rgba(0,0,0,.35)"/><text x="812" y="${y + 34}" text-anchor="middle" font-size="22" font-weight="900" fill="#1a1206">${i + 1}</text>`
      : `<text x="812" y="${y + 34}" text-anchor="middle" font-size="20" font-weight="700" fill="#b3ab98">${r.rank}</text>`;
    const avatar = avatarOf(r.jid);
    const initial = esc(Array.from(String(r.name || "م").trim())[0] || "م");
    const avatarSvg = avatar
      ? `<image href="${esc(avatar)}" x="716" y="${y + 6}" width="40" height="40" preserveAspectRatio="xMidYMid slice" clip-path="url(#avclip${i})"/><circle cx="736" cy="${y + 26}" r="20" fill="none" stroke="rgba(212,175,55,.65)" stroke-width="2"/>`
      : `<circle cx="736" cy="${y + 26}" r="20" fill="rgba(212,175,55,.16)" stroke="rgba(212,175,55,.5)" stroke-width="2"/><text x="736" y="${y + 33}" text-anchor="middle" font-size="19" font-weight="900" fill="#f0d27a">${initial}</text>`;
    return `<g>
      <rect x="40" y="${y}" width="800" height="52" rx="14" fill="${i === 0 ? "rgba(212,175,55,.14)" : "rgba(255,255,255,.04)"}" stroke="${i === 0 ? "rgba(212,175,55,.55)" : "rgba(255,255,255,.08)"}"/>
      ${medal}
      ${avatarSvg}
      <text x="706" y="${y + 34}" text-anchor="end" font-size="21" font-weight="800" fill="#f5f1e6">${esc(r.name)}${i === 0 ? " 👑" : ""}</text>
      <rect x="${420 - w}" y="${y + 20}" width="${w}" height="12" rx="6" fill="url(#bar)"/>
      <text x="70" y="${y + 34}" font-size="20" font-weight="900" fill="#f0d27a">${fmt(r.value)}${isRich ? " مون" : ""}</text>
    </g>`;
  }).join("\n");
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" font-family="'Noto Kufi Arabic','Segoe UI',Tahoma,sans-serif">
  <defs>
    <linearGradient id="bg" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#12101e"/><stop offset="1" stop-color="#07080d"/></linearGradient>
    <linearGradient id="gold" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#ffe9a8"/><stop offset=".55" stop-color="#d4af37"/><stop offset="1" stop-color="#8a6d1f"/></linearGradient>
    <linearGradient id="silver" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#ffffff"/><stop offset=".55" stop-color="#c9ced6"/><stop offset="1" stop-color="#7d8590"/></linearGradient>
    <linearGradient id="bronze" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#f2c49b"/><stop offset=".55" stop-color="#cd7f32"/><stop offset="1" stop-color="#7a4a1e"/></linearGradient>
    <linearGradient id="bar" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#8a6d1f"/><stop offset="1" stop-color="#f0d27a"/></linearGradient>
    <radialGradient id="sun" cx=".5" cy=".5" r=".5"><stop offset="0" stop-color="rgba(200,16,46,.55)"/><stop offset="1" stop-color="rgba(200,16,46,0)"/></radialGradient>
    ${clips}
  </defs>
  <rect width="${W}" height="${H}" fill="url(#bg)"/>
  <circle cx="440" cy="86" r="130" fill="url(#sun)"/>
  <rect x="18" y="18" width="${W - 36}" height="${H - 36}" rx="24" fill="none" stroke="rgba(212,175,55,.4)" stroke-width="2"/>
  <text x="440" y="82" text-anchor="middle" font-size="38" font-weight="900" fill="#f0d27a">${isRich ? "👑 أغنى المحاربين" : "⚔️ أقوى المحاربين"}</text>
  <text x="440" y="122" text-anchor="middle" font-size="16" letter-spacing="6" fill="#b3ab98">MUSASHI · ${isRich ? "RICHEST" : "STRONGEST"}</text>
  <line x1="240" y1="146" x2="640" y2="146" stroke="rgba(212,175,55,.5)"/>
  ${rowsSvg}
  ${meRow && !meRow.inTop && meRow.rank ? `<text x="440" y="${H - 34}" text-anchor="middle" font-size="17" fill="#b3ab98">موقعك #${meRow.rank} — ${fmt(meRow.value)}${isRich ? " مون" : " قوة"}</text>` : ""}
</svg>`;
}

export default { MEDALS, netWorthOf, powerOf, buildTop, topWhatsAppText, topCardSvg };
