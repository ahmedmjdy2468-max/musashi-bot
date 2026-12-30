import { EventEmitter } from "node:events";
import { readdirSync, readFileSync, existsSync } from "node:fs";
import { join, resolve } from "node:path";
import { getCommandDoc, COMMAND_DOCS } from "../../../core/commandDocs.js";
import { normalizeArabic } from "../util.js";
import { FEATURE_REGISTRY, CONTROL_SECTIONS, getFeatureMeta } from "../../../core/features.js";
import { getScopedGroup } from "../../../core/botScope.js";
import { isGroupActive, setGroupActive, groupActivityMap } from "../../../core/groupMaster.js";

// كاش صور الجروبات (jid -> {url, ts}) — تُحدَّث كل 30 دقيقة وتُجلب بلا إخفاق (null عند الفشل)
const picCache = new Map();
const PIC_TTL = 30 * 60_000;
// الفشل يُخزَّن مؤقتاً لمُدّة قصيرة فقط حتى تُعاد محاولة جلب الصورة سريعاً في المرة التالية
const PIC_FAIL_TTL = 3 * 60_000;
const digits = (s) => String(s || "").replace(/\D/g, "");

/**
 * المحوّل الحقيقي: يربط الموقع بـ SubBots الفعلية (core/meowsab.js).
 *
 * الحقائق المطابَقة من الشيفرة الفعلية:
 * - الأحداث: ready(uid, sock) · pair(uid, code) · close(uid) · badSession(uid) · error(uid, err)
 * - pariCode(code) — كود إقران ثابت عام (يُضبط في sub.js من SUB_PAIR_CODE).
 * - add(phone) — يُنشئ البوت ويعيد uid؛ إن كان متصلًا يرمي خطأ، وإن كان منفصلًا يعيد تنصيبه (force_) دون فقدان البيانات.
 * - get(uid) — مدخل البوت: { id, phoneNumber, connected, sock, ... }
 * - list() — [{ id, index, name, phone, connected, started, messages, ... }]
 * - removeByPhone(phone) / remove(uid) — حذف كامل (جلسات + تسجيل).
 * - تنظيف الجلسة التالفة يحدث تلقائيًا داخليًا عند badSession وإعادة التنصيب، لذا cleanSession لا تحتاج عملًا.
 *
 * @param {object} deps
 * @param {object} deps.SubBots  مدير البوتات الفرعية (EventEmitter).
 * @param {() => any} deps.mainSock  يُعيد اتصال البوت الرئيسي (Baileys sock).
 * @param {string} [deps.modulesDir]  مجلد الوحدات (افتراضي: ./modules من جذر المشروع).
 */
export function createRealAdapter({ SubBots, mainSock, modulesDir } = {}) {
  if (!SubBots) throw new Error("createRealAdapter: SubBots مطلوب.");

  const ee = new EventEmitter();
  const states = new Map();
  // بوتات أوقفها المالك/المطوّر عمداً من اللوحة — لا نُخرج مالكها ولا نُغيّر حالتها عند أحداث close/badSession
  // (الإيقاف المؤقت يجب أن يبقى إيقافاً مؤقتاً: جلسة واتساب وتسجيل البوت محفوظان)
  const intentionalStop = new Set();

  const phoneOfUid = (uid) => {
    try {
      const bot = SubBots.get?.(uid);
      return String(bot?.phoneNumber || bot?.phone || "").replace(/\D/g, "") || String(uid || "").replace(/\D/g, "");
    } catch {
      return "";
    }
  };

  for (const evt of ["pair", "ready", "close", "badSession"]) {
    SubBots.on?.(evt, (uid, extra) => {
      const phone = phoneOfUid(uid);
      if (!phone) return;
      if (evt === "ready") { intentionalStop.delete(phone); states.set(phone, "connected"); }
      if (evt === "close" || evt === "badSession") {
        // إيقاف مقصود من اللوحة: نتجاهل الحدث تماماً حتى لا يُطرد المالك من لوحته
        if (intentionalStop.has(phone)) return;
        states.set(phone, "disconnected");
      }
      ee.emit(evt, { phone, code: typeof extra === "string" ? extra : extra?.code });
    });
  }

  const listEntry = (phone) =>
    (SubBots.list?.() || []).find((b) => String(b?.phone || "").replace(/\D/g, "") === phone) || null;

  const CATEGORY_ICONS = {
    admin: "👑", ai: "🤖", auto: "♻️", bank: "💰", documents: "📄", downloads: "📥",
    duels: "⚔️", gacha: "🎴", games: "🎮", group: "⚙️", islamic: "🕌", manga: "📚",
    movies: "🎬", owner: "🛡️", quests: "🗺️", samurai: "⚜️", search: "🔍",
    stealth: "🥷", sticker: "✂️", subs: "🤖",
  };

  // قائمة أوامر الموقع: تُعرض كل أمر مرة واحدة فقط — الأوامر متشابهة إملائياً بعد
  // التوحيد العربي (همزات/ة-ه/شرطة) هي أمر واحد فعلياً، وتُفضَّل الصيغة صاحبة الشرح.
  function commandCategories(dir = modulesDir || resolve(process.cwd(), "modules")) {
    if (!existsSync(dir)) return [];
    const categories = [];
    const globalSeen = new Set();
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      if (!entry.isDirectory() || entry.name === "auto") continue;
      const byKey = new Map(); // مفتاح موحّد -> {name, desc}
      const stack = [join(dir, entry.name)];
      while (stack.length) {
        const current = stack.pop();
        for (const item of readdirSync(current, { withFileTypes: true })) {
          const full = join(current, item.name);
          if (item.isDirectory()) stack.push(full);
          else if (item.isFile() && item.name.endsWith(".js")) {
            const src = readFileSync(full, "utf8");
            for (const m of src.matchAll(/\.command\s*=\s*\[([^\]]*)\]/g)) {
              for (const q of m[1].matchAll(/['"`]([^'"`]+)['"`]/g)) {
                const name = q[1].trim();
                const key = normalizeArabic(name).trim();
                if (!name || !key || globalSeen.has(key)) continue;
                const desc = getCommandDoc(name) || COMMAND_DOCS[name] || "";
                const prev = byKey.get(key);
                if (!prev) byKey.set(key, { name, desc });
                else if (!prev.desc && desc) byKey.set(key, { name, desc });
              }
            }
          }
        }
      }
      if (byKey.size) {
        const commands = [...byKey.values()];
        for (const v of commands) globalSeen.add(normalizeArabic(v.name).trim());
        categories.push({
          id: entry.name,
          icon: CATEGORY_ICONS[entry.name] || "📦",
          title: entry.name,
          commands,
        });
      }
    }
    return categories;
  }

  return Object.assign(ee, {
    state: (phone) => {
      const explicit = states.get(phone);
      if (explicit) return explicit;
      const entry = listEntry(phone);
      if (!entry) return "none";
      return entry.connected ? "connected" : "disconnected";
    },

    async requestPair(phone, _code) {
      states.set(phone, "pairing");
      try {
        await SubBots.add(phone);
      } catch (err) {
        states.delete(phone);
        throw err;
      }
    },

    async cleanSession(_phone) {
      // التنظيف تلقائي داخليًا في meowsab (force_ عند إعادة التنصيب) — لا شيء هنا.
    },

    async sendMain(phone, text) {
      const sock = mainSock?.();
      if (!sock?.user?.id || typeof sock.sendMessage !== "function") {
        throw new Error("البوت الرئيسي غير متصل حاليًا.");
      }
      await sock.sendMessage(`${phone}@s.whatsapp.net`, { text });
    },

    // إيقاف مؤقت رحيم: فصل الاتصال فقط (bot.cleanup) مع الحفاظ على جلسة واتساب
    // وتسجيل البوت — كان يستدعي SubBots.remove الذي يمسح الجلسة (auth.remove) وحقل
    // الهاتف (K/uid::phone) فلا يُحمَّل البوت بعد إعادة تشغيل السيرفر ويطلب الموقع
    // «إعادة التنصيب».
    async stop(phone) {
      const entry = listEntry(phone);
      if (!entry?.id) throw new Error("البوت غير موجود.");
      const bot = SubBots.get?.(entry.id);
      intentionalStop.add(phone);
      try {
        if (bot && typeof bot.cleanup === "function") await bot.cleanup();
        else await SubBots.remove?.(entry.id); // احتياط فقط إن لم تتوفر cleanup
      } catch (err) {
        intentionalStop.delete(phone);
        throw err;
      }
      states.set(phone, "stopped");
    },

    // تشغيل بنفس الجلسة إن وُجدت نسخة البوت (بلا إقران جديد)، وإلا يُضاف كالمعتاد
    async start(phone) {
      const entry = listEntry(phone);
      const bot = entry?.id ? SubBots.get?.(entry.id) : null;
      intentionalStop.delete(phone);
      states.set(phone, "pairing");
      try {
        if (bot && typeof bot.start === "function") {
          // meowsab يتوقع مصفوفة إصدار Baileys ([major,minor,patch]) — تمرير true كان
          // يجعل الإصدار [undefined,undefined,undefined] فيفشل الاتصال وتعلق الحالة
          // على «pairing» للأبد: لا تُحسب مفعّلة ولا منفصلة في عدادات الموقع (0 و0).
          const ver = typeof SubBots.ver_ === "function" ? await SubBots.ver_() : undefined;
          await bot.start(ver);
        } else {
          await SubBots.add(phone);
        }
      } catch (err) {
        // لا نترك الحالة معلقة على «pairing» إن فشل التشغيل — تظهر ضمن المنفصلة
        if (states.get(phone) === "pairing") states.set(phone, "disconnected");
        throw err;
      }
    },

    async remove(phone) {
      const entry = listEntry(phone);
      if (entry?.id) await SubBots.remove?.(entry.id);
      else await SubBots.removeByPhone?.(phone);
      states.delete(phone);
    },

    stats: (phone) => {
      const entry = listEntry(phone);
      if (!entry) return null;
      return {
        name: entry.name || "",
        connected: Boolean(entry.connected),
        messages: Number(entry.messages || 0),
        startedAt: entry.started || null,
      };
    },

    commands: () => commandCategories(),

    // لوحة الأكثر تفاعلاً: بوتات فرعية بعدد رسائلها (الإخفاء/التقنيع في طبقة API)
    leaderboard: () => (SubBots.list?.() || [])
      .map((b) => ({ name: String(b?.name || ""), phone: digits(b?.phone), messages: Number(b?.messages || 0), connected: Boolean(b?.connected) }))
      .filter((b) => b.phone)
      .sort((a, b) => b.messages - a.messages)
      .slice(0, 50),

    // ── إدارة جروبات واتساب من لوحة الويب (بيانات حقيقية من Baileys) ──

    // يعيد {sock, bot} لرقم بوت معين: البوتات الفرعية من SubBots، والرئيسي من mainSock()
    sockForPhone(phone) {
      const want = digits(phone);
      const entry = listEntry(phone);
      if (entry?.id) {
        const bot = SubBots.get?.(entry.id);
        if (bot?.sock) return { sock: bot.sock, bot };
      }
      const main = mainSock?.();
      if (main?.user?.id) {
        const mainPhone = digits(String(main.user.id).split("@")[0].split(":")[0]);
        if (!want || mainPhone === want) return { sock: main, bot: null };
      }
      return null;
    },

    // كتالوج الميزات المتاحة لكل جروب (من سجل الميزات الحقيقي — بلا بيانات وهمية)
    groupCatalog() {
      const sectionTitle = (id) => CONTROL_SECTIONS.find((s) => s.id === id)?.title || "";
      return FEATURE_REGISTRY
        .filter((f) => f.scope === "group")
        .map((f) => ({ key: f.key, label: f.label, sectionId: f.sectionId, section: sectionTitle(f.sectionId), defaultEnabled: f.defaultEnabled !== false }));
    },

    // قائمة الجروبات الحقيقية للبوت مع حالتها وميزاتها وآخر نشاط
    async groups(phone) {
      const ctx = this.sockForPhone(phone);
      if (!ctx?.sock) throw new Error("البوت غير متصل حالياً.");
      const { sock, bot } = ctx;
      const fetched = await sock.groupFetchAllParticipating();
      const list = Array.isArray(fetched) ? fetched : Object.values(fetched || {});
      const activity = groupActivityMap();

      const items = [];
      const picJobs = [];
      for (const meta of list) {
        const jid = String(meta?.id || "");
        if (!jid.endsWith("@g.us")) continue;
        const participants = Array.isArray(meta?.participants) ? meta.participants : [];
        const selfJid = String(sock.user?.id || "").split("@")[0].split(":")[0];
        const self = participants.find((p) => String(p?.id || "").split("@")[0].split(":")[0] === selfJid);
        const settings = getScopedGroup(jid, bot, { create: false }) || {};
        const features = {};
        for (const f of FEATURE_REGISTRY) {
          if (f.scope !== "group") continue;
          features[f.key] = Object.prototype.hasOwnProperty.call(settings.features || {}, f.key)
            ? settings.features[f.key] === true
            : f.defaultEnabled !== false;
        }
        items.push({
          id: jid,
          name: meta.subject || jid,
          size: meta.size ?? participants.length,
          botAdmin: self?.admin === "admin" || self?.admin === "superadmin",
          createdAt: Number(meta.creation) > 0 ? Number(meta.creation) * 1000 : null,
          active: isGroupActive(jid, bot),
          features,
          lastActivity: activity.get(jid) || null,
          picUrl: picCache.get(jid)?.url || null,
        });
        const cached = picCache.get(jid);
        const ttl = cached?.url ? PIC_TTL : PIC_FAIL_TTL;
        if (!cached || Date.now() - cached.ts > ttl) picJobs.push(jid);
      }

      // صور الجروبات: جلب متوازٍ بصبر (بمهلة قصيرة) وتخزين مؤقت — الفشل يعني null فقط
      if (picJobs.length) {
        await Promise.allSettled(picJobs.map(async (jid) => {
          let url = null;
          try {
            url = await Promise.race([
              sock.profilePictureUrl(jid, "image"),
              new Promise((_, rej) => setTimeout(() => rej(new Error("pic timeout")), 4_000)),
            ]);
          } catch { url = null; }
          picCache.set(jid, { url: url || null, ts: Date.now() });
        }));
        for (const it of items) it.picUrl = picCache.get(it.id)?.url || null;
      }

      return { items, catalog: this.groupCatalog() };
    },

    async ownerStats(phone) {
      const entry = listEntry(phone);
      let groups = null, adminGroups = null;
      try {
        const data = await this.groups(phone);
        groups = data.items.length;
        adminGroups = data.items.filter((g) => g.botAdmin).length;
      } catch { /* غير متصل: أرقام صادقة null لا وهمية */ }
      return { groups, adminGroups, messages: entry ? Number(entry.messages || 0) : null,
        connectedBots: (SubBots.list?.() || []).filter((b) => b?.connected).length };
    },

    // نشر ستوري حقيقي على حالة البوت موجّهاً لأعضاء المجموعات المختارة فقط
    async publishStory(phone, { text, background, groupJids, media }) {
      const ctx = this.sockForPhone(phone);
      if (!ctx?.sock) throw new Error("البوت غير متصل حالياً.");
      const fetched = await ctx.sock.groupFetchAllParticipating();
      const all = Array.isArray(fetched) ? fetched : Object.values(fetched || {});
      const byId = new Map(all.map((g) => [String(g?.id || ""), g]));
      const recipients = new Set([`${digits(phone)}@s.whatsapp.net`]);
      for (const jid of groupJids) {
        const meta = byId.get(jid);
        if (!meta) { const e = new Error("مجموعة مختارة ليست من مجموعات بوتك."); e.code = "BAD_JID"; throw e; }
        for (const part of meta.participants || []) if (part?.id) recipients.add(String(part.id));
      }
      const statusJidList = [...recipients].slice(0, 500);
      const payload = media
        ? media.kind === "image" ? { image: media.buffer, caption: text || undefined }
          : media.kind === "video" ? { video: media.buffer, caption: text || undefined }
          : { audio: media.buffer, mimetype: media.mime, ptt: false }
        : { text, backgroundColor: background, font: 1 };
      await ctx.sock.sendMessage("status@broadcast", payload, { statusJidList });
      return { groups: groupJids.length, recipients: statusJidList.length };
    },

    // تشغيل/إيقاف البوت في جروب محدد (لا يخرجه من واتساب)
    async setGroupState(phone, jid, enabled) {
      const ctx = this.sockForPhone(phone);
      if (!ctx) throw new Error("البوت غير متصل حالياً.");
      const result = setGroupActive(jid, Boolean(enabled), ctx.bot);
      if (!result?.ok) { const err = new Error(result?.error || "فشل التبديل"); err.code = "BAD_JID"; throw err; }
      return { id: String(jid), active: Boolean(enabled) };
    },

    // تشغيل/إيقاف ميزة معينة في جروب محدد (مفاتيح النظام الحقيقية فقط)
    async setGroupFeature(phone, jid, key, enabled) {
      const meta = getFeatureMeta(key);
      if (!meta || meta.scope !== "group") { const err = new Error("ميزة غير معروفة"); err.code = "BAD_KEY"; throw err; }
      const ctx = this.sockForPhone(phone);
      if (!ctx) throw new Error("البوت غير متصل حالياً.");
      const { setFeatureEnabled } = await import("../../../core/features.js");
      const result = setFeatureEnabled(key, Boolean(enabled), { chatId: String(jid), isGroup: true, bot: ctx.bot });
      if (!result?.ok) { const err = new Error(result?.error || "فشل التبديل"); err.code = "BAD_KEY"; throw err; }
      return { id: String(jid), key: meta.key, enabled: Boolean(enabled), label: meta.label };
    },
  });
}
