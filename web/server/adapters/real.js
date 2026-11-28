import { EventEmitter } from "node:events";
import { readdirSync, readFileSync, existsSync } from "node:fs";
import { join, resolve } from "node:path";
import { getCommandDoc, COMMAND_DOCS } from "../../../core/commandDocs.js";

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
      if (evt === "ready") states.set(phone, "connected");
      if (evt === "close" || evt === "badSession") states.set(phone, "disconnected");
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

  function commandCategories(dir = modulesDir || resolve(process.cwd(), "modules")) {
    if (!existsSync(dir)) return [];
    const categories = [];
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      if (!entry.isDirectory() || entry.name === "auto") continue;
      const commands = [];
      const seen = new Set();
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
                if (!name || seen.has(name)) continue;
                seen.add(name);
                commands.push({ name, desc: getCommandDoc(name) || COMMAND_DOCS[name] || "" });
              }
            }
          }
        }
      }
      if (commands.length) {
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

    async stop(phone) {
      const entry = listEntry(phone);
      if (!entry?.id) throw new Error("البوت غير موجود.");
      await SubBots.remove?.(entry.id);
      states.set(phone, "stopped");
    },

    async start(phone) {
      states.set(phone, "pairing");
      await SubBots.add(phone);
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
  });
}
