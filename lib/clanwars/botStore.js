/**
 * ⚔️ MUSASHI BOT · lib/clanwars/botStore.js
 * ربط محرك قتالات العشائر ببيانات البوت الحقيقية:
 * - العشائر/الأعضاء: global.db.clans (core/samurai.js) — تُزامَن قبل كل قراءة.
 * - حالة الحرب: global.db.clanWarsWeb (JSON دائم عبر UltraDB + touch).
 * - العملة: core/economy.js (مون + دفتر معاملات) — لا كتابة مباشرة.
 * - الإشعارات: lib/webNotify.js (notifyWhatsapp) لقادة/ضباط العشائر المعنية.
 */
import { ClanWarsEngine, emptyState } from "./engine.js";
import { earnCookies, spendCookies, getCookies } from "../../core/economy.js";
import { notifyWhatsapp } from "../webNotify.js";
import { botArsenal } from "./botArsenal.js";

let engine = null;

function notify(jids, text) {
  for (const jid of [...new Set((jids || []).filter(Boolean))]) {
    try { notifyWhatsapp(jid, text); } catch {}
  }
}

export function getClanWarsEngine() {
  if (!global.db) global.db = {};
  if (!global.db.clanWarsWeb || typeof global.db.clanWarsWeb !== "object") {
    global.db.clanWarsWeb = emptyState();
  }
  if (!engine || engine.s !== global.db.clanWarsWeb) {
    engine = new ClanWarsEngine({
      state: global.db.clanWarsWeb,
      currency: {
        getBalance: (jid) => getCookies(jid),
        spend: (jid, amt, opts) => spendCookies(jid, amt, opts),
        earn: (jid, amt, opts) => earnCookies(jid, amt, opts),
      },
      persist: () => { try { global.db?.touch?.(); } catch {} },
      // عرض الأعضاء: اسم/صورة من سجل المستخدم فقط — المحرك يحجب الرقم دائمًا
      profileProvider: (jid) => {
        const u = global.db?.users?.[jid];
        if (!u || typeof u !== "object") return null;
        return {
          name: u.name || u.pushName || u.samurai?.displayName || "",
          avatar: u.avatarUrl || u.avatar || u.profilePic || null,
        };
      },
      combatProvider: (jid) => botArsenal.combatBonus(jid), // السلاح/الشخصية المجهّزة تدخل ضرر الحرب
      onEvent: (ev) => {
        if (ev.type === "challenge") notify(ev.notify, "⚔️ تحدّتكم عشيرة في قتالات العشائر! اكتبوا `.عشيرة قبول` أو افتحوا `.عشيرة ويب`.");
        if (ev.type === "war_accepted") notify(ev.notify, "🔥 بدأت حرب العشائر! اهجموا من `.عشيرة ويب` أو `.عشيرة هجوم`.");
        if (ev.type === "war_end") notify(ev.notify, ev.winnerId ? `🏆 حُسمت حرب العشائر! الغنيمة للخزنة: ${ev.loot} مون. التفاصيل: \`.عشيرة ويب\`` : "🤝 انتهت حرب العشائر بالتعادل.");
      },
    });
  }
  syncAllClans(engine);
  return engine;
}

/** مزامنة عشائر samurai الحالية إلى سجل الحرب (هوية/أعضاء فقط). */
export function syncAllClans(eng = engine) {
  if (!eng) return;
  const clans = global.db?.clans || {};
  for (const c of Object.values(clans)) {
    if (c?.id && c?.name) eng.syncClan({ id: c.id, name: c.name, leader: c.leader, members: c.members || [] });
  }
}

/** تصفير للاختبارات فقط. */
export function resetClanWarsRuntime() { engine = null; }
